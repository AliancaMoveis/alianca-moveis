-- MONTAGEM · 02/12/2026
-- 1) "Dias disponíveis" como no checklist: para a O.S. aberta, os próximos dias com quem pode ir em cada um
--    (só quem monta a classe, com hora livre já descontando 360 + Exact, bloqueios e dias de trabalho).
-- 2) "Montagem realizada pelo cliente": finaliza o ticket sem montador e sem pagamento — no 360 e no Exact
--    (PUT /ticket/assemble/{id} { status: ASSEMBLE_FINALIZED }, a mesma mudança que a tela do Exact faz).
--    O envio ao Exact segue a mesma chave do agendamento: mt_exact_escrever ou a O.S. em mt_exact_teste_os.
-- 3) Lista dos tickets finalizados pelo 360.

/* ───────────────────────────── 1 · dias disponíveis ───────────────────────────── */
create or replace function public.mt_disponiveis(p_os bigint, p_de date default null, p_dias int default 21)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
-- Tudo calculado de uma vez (conjunto), e não montador por montador, dia por dia: a primeira versão,
-- chamando mt_livre ~3 mil vezes, levava 6 s. Mesmas regras de mt_sugerir / mt_livre.
declare o public.mt_os; m record; n int; k int; j int; arr date[]; ok boolean; i int; precisa numeric;
        d0 date; dn int; saida jsonb; linhas jsonb[] := '{}';
begin
  if not public.pode_mt_agendar() then return '[]'::jsonb; end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O.S. não encontrada'; end if;
  d0 := coalesce(p_de, (now() at time zone 'America/Sao_Paulo')::date + 1);
  dn := least(greatest(p_dias, 1), 45);
  for m in
    with mm as (
      select mo.id, mo.nome, mo.regiao, mo.exact_id,
             coalesce(c.horas_dia, 8) cap, coalesce(c.dias, '{1,2,3,4,5,6}'::int[]) dws
      from public.montadores mo left join public.mt_capacidade c on c.montador_id = mo.id
      where mo.ativo and public._mt_serve(mo.monta, o.classe) and coalesce(c.horas_dia, 8) > 0),
    dd as (select g::date d from generate_series(d0, d0 + dn + 45, interval '1 day') g),
    ativos as (select a.* from public.mt_agendamento a where a.etapa in ('aguardando', 'agendado')),
    o360 as (
      select a.montador_id mid, a.dias[x.i] d, sum(least(mm.cap, greatest(a.horas - mm.cap * (x.i - 1), 0))) h
      from ativos a join mm on mm.id = a.montador_id
      cross join lateral generate_subscripts(a.dias, 1) x(i)
      where a.os_id <> p_os and a.dias[x.i] between d0 and d0 + dn + 45
      group by 1, 2),
    ev as (
      select e.* from public.mt_evento e
      where e.fim > (d0::timestamp at time zone 'America/Sao_Paulo')
        and e.inicio < ((d0 + dn + 46)::timestamp at time zone 'America/Sao_Paulo')
        and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED' and e.os_id is distinct from p_os),
    oex as (
      select mm.id mid, dd.d, sum(least(mm.cap, greatest(extract(epoch from (
               least(e.fim, (dd.d + 1)::timestamp at time zone 'America/Sao_Paulo')
             - greatest(e.inicio, dd.d::timestamp at time zone 'America/Sao_Paulo'))) / 3600.0, 0))) h
      from mm join ev e on e.assembler_id = mm.exact_id
      join dd on e.inicio < ((dd.d + 1)::timestamp at time zone 'America/Sao_Paulo') and e.fim > (dd.d::timestamp at time zone 'America/Sao_Paulo')
      where not exists (select 1 from ativos a where a.os_id = e.os_id)
      group by 1, 2)
    select mm.id, mm.nome, mm.regiao, mm.cap,
      array_agg(dd.d order by dd.d) ds,
      array_agg(extract(dow from dd.d)::int = any(mm.dws) order by dd.d) ut,
      array_agg(exists (select 1 from public.mt_bloqueio b where (b.montador_id is null or b.montador_id = mm.id)
                        and dd.d between b.inicio::date and b.fim::date) order by dd.d) bq,
      array_agg(greatest(mm.cap - coalesce(a.h, 0) - coalesce(x.h, 0), 0) order by dd.d) lv
    from mm cross join dd
    left join o360 a on a.mid = mm.id and a.d = dd.d
    left join oex x on x.mid = mm.id and x.d = dd.d
    group by mm.id, mm.nome, mm.regiao, mm.cap
  loop
    n := greatest(1, ceil(coalesce(o.horas, 0) / m.cap)::int);
    for k in 1 .. dn loop
      if not m.ut[k] then continue; end if;
      arr := '{}'::date[]; j := k; ok := true; i := 0;
      while coalesce(array_length(arr, 1), 0) < n loop
        if j > array_length(m.ds, 1) or j > k + 45 then ok := false; exit; end if;
        if not m.ut[j] then j := j + 1; continue; end if;            -- domingo no meio não quebra a sequência
        if m.bq[j] then ok := false; exit; end if;
        precisa := least(m.cap, coalesce(o.horas, 0) - m.cap * i);
        if m.lv[j] < greatest(precisa, 0.5) then ok := false; exit; end if;
        arr := arr || m.ds[j]; i := i + 1; j := j + 1;
      end loop;
      if ok then
        linhas := array_append(linhas, jsonb_build_object('dia', m.ds[k], 'id', m.id, 'nome', m.nome,
          'regiao', m.regiao, 'livre', m.lv[k], 'dias', to_jsonb(arr)));
      end if;
    end loop;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('dia', x.dia, 'montadores', x.ms) order by x.dia), '[]'::jsonb) into saida
  from (select l->>'dia' dia, jsonb_agg(l - 'dia' order by (l->>'livre')::numeric desc, l->>'nome') ms
        from unnest(linhas) l group by l->>'dia') x;
  return jsonb_build_object('horas', o.horas, 'classe', o.classe, 'de', d0, 'dias', saida);
end $$;
revoke all on function public.mt_disponiveis(bigint, date, int) from public, anon;
grant execute on function public.mt_disponiveis(bigint, date, int) to authenticated;

/* ───────────────────────────── 2 · montagem realizada pelo cliente ───────────────────────────── */
create table if not exists public.mt_finalizacao (
  os_id        bigint primary key references public.mt_os(id) on delete cascade,
  motivo       text not null default 'cliente_montou',
  obs          text,
  status_antes text,
  por          text,
  em           timestamptz not null default now(),
  exact_estado text,        -- desligado · enviando · ok · erro
  exact_erro   text,
  exact_status text,        -- status que o Exact devolveu depois
  exact_em     timestamptz
);
alter table public.mt_finalizacao enable row level security;
do $$ begin
  create policy mt_finalizacao_ver on public.mt_finalizacao for select to authenticated using (public.pode_mt_agendar());
exception when duplicate_object then null; end $$;

create or replace function public.mt_finalizar_cliente(p_os bigint, p_obs text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.mt_os; a public.mt_agendamento; quem text := public._nome(auth.uid()); lib boolean; cfg record;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O.S. não encontrada'; end if;
  if exists (select 1 from public.mt_finalizacao where os_id = p_os) then raise exception 'Esta O.S. já foi finalizada no 360'; end if;
  select * into a from public.mt_agendamento where os_id = p_os;
  if found and a.etapa in ('aguardando', 'agendado') then
    raise exception 'Esta O.S. está % com %. Desagende antes de finalizar.', case a.etapa when 'agendado' then 'agendada' else 'reservada' end, a.montador_nome;
  end if;
  if o.status not in ('ASSEMBLE_PENDING_SCHEDULE', 'ASSEMBLE_PENDING') then
    raise exception 'No Exact esta O.S. está em %: só finalizo O.S. pendente de agendamento ou aguardando montagem', o.status;
  end if;
  lib := public._mt_exact_liberado(p_os);
  insert into public.mt_finalizacao (os_id, motivo, obs, status_antes, por, exact_estado)
  values (p_os, 'cliente_montou', nullif(btrim(p_obs), ''), o.status, quem, case when lib then 'enviando' else 'desligado' end);
  update public.mt_os set status = 'ASSEMBLE_FINALIZED', saiu_em = now() where id = p_os;
  if lib then
    select * into cfg from public.exact_config where id = 1;
    perform net.http_post(url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-push',
      headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', cfg.segredo),
      body := jsonb_build_object('os', p_os, 'acao', 'finalizar'), timeout_milliseconds := 60000);
  end if;
  return jsonb_build_object('ok', true, 'exact', lib);
end $$;
revoke all on function public.mt_finalizar_cliente(bigint, text) from public, anon;
grant execute on function public.mt_finalizar_cliente(bigint, text) to authenticated;

-- retorno da função de borda
create or replace function public._mt_finalizacao_ok(p_os bigint, p jsonb) returns void
language sql security definer set search_path to '' as $$
  update public.mt_finalizacao set
    exact_estado = case when coalesce(p->>'erro', '') <> '' then 'erro' else 'ok' end,
    exact_erro = nullif(left(coalesce(p->>'erro', ''), 1000), ''),
    exact_status = coalesce(p->>'status', exact_status),
    exact_em = now()
  where os_id = p_os;
$$;
revoke all on function public._mt_finalizacao_ok(bigint, jsonb) from public, anon, authenticated;

-- tentar de novo o envio ao Exact (quando deu erro, ou quando a chave foi ligada depois)
create or replace function public.mt_finalizar_reenviar(p_os bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare cfg record;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  if not exists (select 1 from public.mt_finalizacao where os_id = p_os) then raise exception 'Esta O.S. não foi finalizada no 360'; end if;
  if not public._mt_exact_liberado(p_os) then raise exception 'O envio ao Exact está desligado para esta O.S.'; end if;
  update public.mt_finalizacao set exact_estado = 'enviando', exact_erro = null, exact_em = now() where os_id = p_os;
  select * into cfg from public.exact_config where id = 1;
  perform net.http_post(url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-push',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', cfg.segredo),
    body := jsonb_build_object('os', p_os, 'acao', 'finalizar'), timeout_milliseconds := 60000);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.mt_finalizar_reenviar(bigint) from public, anon;
grant execute on function public.mt_finalizar_reenviar(bigint) to authenticated;

create or replace function public.mt_finalizacao_get(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then null else (
    select jsonb_build_object('motivo', f.motivo, 'obs', f.obs, 'por', f.por, 'em', f.em, 'statusAntes', f.status_antes,
      'exact', f.exact_estado, 'exactErro', f.exact_erro, 'exactStatus', f.exact_status, 'exactEm', f.exact_em,
      'liberado', public._mt_exact_liberado(f.os_id))
    from public.mt_finalizacao f where f.os_id = p_os) end;
$$;
revoke all on function public.mt_finalizacao_get(bigint) from public, anon;
grant execute on function public.mt_finalizacao_get(bigint) to authenticated;

/* ───────────────────────────── 3 · lista dos finalizados ───────────────────────────── */
create or replace function public.mt_finalizados(p_q text default '', p_limite int default 300)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(x.j order by x.em desc), '[]'::jsonb) from (
      select f.em, jsonb_build_object('os', o.id, 'externo', o.externo, 'venda', o.venda, 'cliente', o.cliente,
        'tipo', o.tipo, 'classe', o.classe, 'horas', o.horas, 'valor', o.valor,
        'endereco', public._mt_endereco(o.entrega), 'cidade', btrim(coalesce(o.entrega->>'city', '')),
        'motivo', f.motivo, 'obs', f.obs, 'por', f.por, 'em', f.em, 'statusAntes', f.status_antes,
        'exact', f.exact_estado, 'exactErro', f.exact_erro, 'exactStatus', f.exact_status, 'exactEm', f.exact_em) j
      from public.mt_finalizacao f join public.mt_os o on o.id = f.os_id
      where coalesce(btrim(p_q), '') = ''
         or o.cliente ilike '%' || btrim(p_q) || '%' or o.venda = btrim(p_q)
         or o.id::text = btrim(p_q) or o.externo::text = btrim(p_q)
      order by f.em desc limit greatest(1, least(p_limite, 1000))) x) end;
$$;
revoke all on function public.mt_finalizados(text, int) from public, anon;
grant execute on function public.mt_finalizados(text, int) to authenticated;

-- teste pedido em 02/12: O.S. 737760 (Jheniffer Schupel de Jesus, id interno 88635) liberada para escrever no Exact
update public.montagem_cfg set valor = (
  select to_jsonb(array(select distinct v from (select jsonb_array_elements(coalesce(valor, '[]'::jsonb)) v union select to_jsonb(88635)) s)))
where chave = 'mt_exact_teste_os';

-- desfazer a finalização no 360 (só enquanto o Exact NÃO finalizou): a O.S. volta para a fila como estava
create or replace function public.mt_finalizacao_desfazer(p_os bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare f public.mt_finalizacao;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  select * into f from public.mt_finalizacao where os_id = p_os;
  if not found then raise exception 'Esta O.S. não foi finalizada no 360'; end if;
  if f.exact_estado = 'ok' then raise exception 'O Exact já finalizou esta O.S.: desfazer aqui deixaria os dois sistemas diferentes'; end if;
  if f.exact_estado = 'enviando' and f.exact_em > now() - interval '2 minutes' then raise exception 'O envio ao Exact ainda está em andamento — espere um minuto'; end if;
  update public.mt_os set status = coalesce(f.status_antes, 'ASSEMBLE_PENDING_SCHEDULE'), saiu_em = null where id = p_os;
  delete from public.mt_finalizacao where os_id = p_os;
  return jsonb_build_object('ok', true, 'status', coalesce(f.status_antes, 'ASSEMBLE_PENDING_SCHEDULE'));
end $$;
revoke all on function public.mt_finalizacao_desfazer(bigint) from public, anon;
grant execute on function public.mt_finalizacao_desfazer(bigint) to authenticated;
