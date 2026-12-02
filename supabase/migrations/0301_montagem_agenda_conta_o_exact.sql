-- MONTAGEM · 01/12/2026 — Exact → 360 (já aplicada no banco como 0280_mt_agenda_exact_para_360 e 0281_mt_exact_calendario_separar).
-- A agenda da montagem do 360 passa a contar o que está marcado no calendário do Exact (mt_evento).
-- Montador amarrado pelo assemblerId do Exact (montadores.exact_id), não pelo nome.

create or replace function public._mt_norm(t text) returns text language sql immutable set search_path to '' as $$
  select btrim(regexp_replace(lower(translate(coalesce(t,''), 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ.', 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc ')), '\s+', ' ', 'g'));
$$;

alter table public.montadores add column if not exists exact_id bigint;
create unique index if not exists montadores_exact_id_uk on public.montadores(exact_id) where exact_id is not null;
create index if not exists mt_evento_assembler_inicio on public.mt_evento(assembler_id, inicio);

create table if not exists public.mt_montador_alias (
  nome_norm text primary key,
  montador_id uuid not null references public.montadores(id) on delete cascade,
  criado_em timestamptz default now()
);
alter table public.mt_montador_alias enable row level security;
insert into public.mt_montador_alias (nome_norm, montador_id)
select public._mt_norm('Maycon Antonio Domingues'), id from public.montadores where nome = 'Maycon Antônio'
on conflict do nothing;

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
  return jsonb_build_object('amarrados', n, 'sem_exact', (select count(*) from public.montadores where ativo and exact_id is null));
end $$;
select public.mt_amarrar_montadores();

create or replace function public._mt_ocupado_exact(p_montador uuid, p_dia date, p_menos_os bigint default null)
returns numeric language sql stable set search_path to '' as $$
  with m as (select exact_id, public._mt_cap_horas(id) cap from public.montadores where id = p_montador),
  j as (select (p_dia::timestamp at time zone 'America/Sao_Paulo') ini, ((p_dia + 1)::timestamp at time zone 'America/Sao_Paulo') fim)
  select coalesce(sum(least(m.cap, greatest(extract(epoch from (least(e.fim, j.fim) - greatest(e.inicio, j.ini))) / 3600.0, 0))), 0)
  from m, j, public.mt_evento e
  where m.exact_id is not null and e.assembler_id = m.exact_id
    and e.inicio < j.fim and e.fim > j.ini
    and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'
    and (p_menos_os is null or e.os_id is distinct from p_menos_os)
    and not exists (select 1 from public.mt_agendamento a where a.os_id = e.os_id and a.etapa in ('aguardando','agendado'));
$$;

create or replace function public._mt_ocupado(p_montador uuid, p_dia date, p_menos_os bigint default null)
returns numeric language sql stable set search_path to '' as $$
  select coalesce((
    select sum(least(public._mt_cap_horas(p_montador),
                     greatest(a.horas - public._mt_cap_horas(p_montador) * (d.i - 1), 0)))
    from public.mt_agendamento a
    cross join lateral (select i from generate_subscripts(a.dias, 1) i where a.dias[i] = p_dia) d
    where a.montador_id = p_montador and a.etapa in ('aguardando', 'agendado')
      and (p_menos_os is null or a.os_id <> p_menos_os)), 0)
  + public._mt_ocupado_exact(p_montador, p_dia, p_menos_os);
$$;

create or replace function public.mt_agenda_exact(p_de date, p_ate date, p_montador uuid default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'evento', e.id, 'os', e.os_id, 'externo', e.externo, 'montador', m.id, 'montadorNome', coalesce(m.nome, e.montador),
      'dia', (e.inicio at time zone 'America/Sao_Paulo')::date,
      'inicio', e.inicio at time zone 'America/Sao_Paulo', 'fim', e.fim at time zone 'America/Sao_Paulo',
      'horas', round((extract(epoch from (e.fim - e.inicio)) / 3600.0)::numeric, 1),
      'cliente', e.cliente, 'descricao', e.descricao, 'status', e.status, 'tipo', e.tipo, 'classe', e.classe,
      'do360', exists (select 1 from public.mt_agendamento a where a.os_id = e.os_id and a.etapa in ('aguardando','agendado'))
    ) order by e.inicio), '[]'::jsonb)
    from public.mt_evento e left join public.montadores m on m.exact_id = e.assembler_id
    where e.inicio < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
      and e.fim > (p_de::timestamp at time zone 'America/Sao_Paulo')
      and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'
      and (p_montador is null or m.id = p_montador)) end;
$$;
grant execute on function public.mt_agenda_exact(date, date, uuid) to authenticated;

-- a da tela (sem argumento) também roda pelo cron, sem usuário
create or replace function public.mt_exact_calendario() returns bigint
language plpgsql security definer set search_path to '' as $$
declare req bigint; cfg record;
begin
  if auth.uid() is not null and not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  select * into cfg from public.exact_config where id = 1;
  if not found or not cfg.ler_ativo then return null; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-agenda',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', cfg.segredo),
    body := jsonb_build_object('acao','calendario'),
    timeout_milliseconds := 170000) into req;
  return req;
end $$;

create or replace function public.mt_exact_calendario_montador(p_montador uuid) returns bigint
language plpgsql security definer set search_path to '' as $$
declare cfg record; aid bigint; rid bigint;
begin
  if auth.uid() is not null and not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  select * into cfg from public.exact_config where id = 1;
  if not found or not cfg.ler_ativo then return null; end if;
  select exact_id into aid from public.montadores where id = p_montador;
  if aid is null then return null; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-agenda',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', cfg.segredo),
    body := jsonb_build_object('acao','calendario','dias_atras',7,'montador',aid),
    timeout_milliseconds := 120000) into rid;
  return rid;
end $$;
revoke all on function public.mt_exact_calendario_montador(uuid) from public;
grant execute on function public.mt_exact_calendario_montador(uuid) to authenticated;

-- calendário inteiro a cada 2 h, das 7h às 21h de Curitiba
select cron.unschedule('montagem-calendario-exact') where exists (select 1 from cron.job where jobname = 'montagem-calendario-exact');
select cron.schedule('montagem-calendario-exact', '7 10-23/2 * * *', $c$select public.mt_exact_calendario(); select public.mt_amarrar_montadores();$c$);
