-- MONTAGEM · 16/12/2026 — montador cadastrado no 360 aparece na agenda de montagem sem esperar evento no Exact.
-- Antes só ligava (montadores.exact_id) quando ele já tinha montagem no calendário do Exact; montador novo ficava de fora.
-- Agora liga também pelo cadastro de usuários do Exact: login igual ao do 360, ou nome igual (único e livre).

create or replace function public.mt_amarrar_por_usuarios(p_usuarios jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare n int := 0; r record;
begin
  for r in
    with u as (select (x->>'id')::bigint id, x->>'nome' nome, lower(coalesce(x->>'login','')) login, coalesce((x->>'ativo')::bool, true) ativo
               from jsonb_array_elements(coalesce(p_usuarios,'[]'::jsonb)) x where (x->>'id') ~ '^\d+$'),
    m as (select mo.id, mo.nome, lower(split_part(coalesce(au.email,''),'@',1)) login
          from public.montadores mo left join auth.users au on au.id = mo.usuario_id
          where mo.ativo and mo.exact_id is null),
    cand as (
      select m.id mid, u.id uid,
             count(*) over (partition by m.id) qm, count(*) over (partition by u.id) qu
      from m join u on u.ativo and (
           (m.login <> '' and u.login = m.login)
        or ((m.login = '' or not exists (select 1 from u u2 where u2.login = m.login)) and public._mt_norm(u.nome) = public._mt_norm(m.nome)))
      where not exists (select 1 from public.montadores x where x.exact_id = u.id))
    select mid, uid from cand where qm = 1 and qu = 1
  loop
    update public.montadores set exact_id = r.uid where id = r.mid and exact_id is null;
    n := n + 1;
  end loop;
  return jsonb_build_object('amarrados', n, 'sem_exact', (select coalesce(jsonb_agg(nome order by nome), '[]'::jsonb) from public.montadores where ativo and exact_id is null));
end $$;
revoke all on function public.mt_amarrar_por_usuarios(jsonb) from public, anon, authenticated;

-- dispara a ligação pelo cadastro do Exact (assíncrono, via função exact-montagem-agenda)
create or replace function public._mt_pedir_amarrar_usuarios() returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-agenda',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo',(select segredo from public.exact_config where id = 1)),
    body := '{"acao":"amarrar_usuarios"}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function public._mt_pedir_amarrar_usuarios() from public, anon, authenticated;

-- a rotina que já roda (montagem-calendario-exact) chama mt_amarrar_montadores(): ela passa a pedir também a ligação pelo cadastro
create or replace function public.mt_amarrar_montadores() returns jsonb language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  with ex as (
    select distinct on (assembler_id) assembler_id, montador from public.mt_evento
    where assembler_id is not null and montador is not null order by assembler_id, visto_em desc
  ), alvo as (
    select ex.assembler_id, coalesce(al.montador_id, m.id) mid
    from ex
    left join public.mt_montador_alias al on al.nome_norm = public._mt_norm(ex.montador)
    left join public.montadores m on m.ativo and public._mt_norm(m.nome) = public._mt_norm(ex.montador)
  )
  update public.montadores mo set exact_id = a.assembler_id
  from alvo a
  where a.mid = mo.id and mo.exact_id is null
    and not exists (select 1 from public.montadores x where x.exact_id = a.assembler_id);
  get diagnostics n = row_count;
  if exists (select 1 from public.montadores where ativo and exact_id is null) then perform public._mt_pedir_amarrar_usuarios(); end if;
  return jsonb_build_object('amarrados', n, 'sem_exact', (select count(*) from public.montadores where ativo and exact_id is null));
end $$;

-- montador novo (ou reativado) no 360: liga na hora
create or replace function public._mt_montador_novo_tg() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.ativo and new.exact_id is null then perform public._mt_pedir_amarrar_usuarios(); end if;
  return new;
end $$;
drop trigger if exists mt_montador_novo_amarra on public.montadores;
create trigger mt_montador_novo_amarra after insert or update of ativo, nome, usuario_id on public.montadores
  for each row execute function public._mt_montador_novo_tg();
