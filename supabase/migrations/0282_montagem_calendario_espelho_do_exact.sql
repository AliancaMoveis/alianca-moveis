-- MONTAGEM · calendário do Exact espelhado no 360 (SÓ LEITURA).
-- O Exact guarda a agenda da montagem em /events/assemble: um evento por montador por dia, com a O.S.
-- inteira dentro. A rota devolve TODOS os eventos desde 2025 (~72 MB) e ignora filtro de data, então
-- a função exact-montagem-agenda lê em fluxo e só manda para cá o que cai na janela útil.
-- Nada daqui escreve no Exact. O que o 360 agendar (mt_agendamento) continua separado e aparece
-- no mesmo calendário com outra marca; só depois da virada da chave é que vai para o Exact.
--
-- NUNCA guardamos o objeto do usuário que vem junto do evento: nele o Exact manda o hash da senha.

create table if not exists public.mt_evento (
  id           bigint primary key,            -- id do evento no Exact
  assembler_id bigint not null,               -- usuário/montador no Exact (assemblerId)
  montador     text,
  manutencao   boolean not null default false, -- montador de assistência ("(Assistência)")
  os_id        bigint,                         -- fieldReportId
  externo      bigint,                         -- nº da O.S. que o cliente conhece
  venda        text,
  cliente      text,
  descricao    text,
  notas        text,
  status       text,                           -- status da O.S. no Exact
  tipo         text,                           -- normal · assistencia · avulsa
  classe       text,                           -- projetado · pronta · misto
  inicio       timestamptz not null,
  fim          timestamptz not null,
  visto_em     timestamptz not null default now()
);
create index if not exists mt_evento_inicio on public.mt_evento (inicio);
create index if not exists mt_evento_montador on public.mt_evento (assembler_id, inicio);
alter table public.mt_evento enable row level security;
do $$ begin
  create policy mt_evento_ver on public.mt_evento for select to authenticated using (public.pode_mt_agendar());
exception when duplicate_object then null; end $$;

/** recebe um lote de eventos já enxutos pela edge function */
create or replace function public._mt_evento_aplicar(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  insert into public.mt_evento (id, assembler_id, montador, manutencao, os_id, externo, venda, cliente, descricao, notas, status, tipo, classe, inicio, fim, visto_em)
  select (x->>'id')::bigint, (x->>'assembler_id')::bigint, x->>'montador', coalesce((x->>'manutencao')::boolean, false),
         nullif(x->>'os_id','')::bigint, nullif(x->>'externo','')::bigint, x->>'venda', x->>'cliente', x->>'descricao', x->>'notas',
         x->>'status', x->>'tipo', nullif(x->>'classe',''), (x->>'inicio')::timestamptz, (x->>'fim')::timestamptz, now()
  from jsonb_array_elements(p) x
  on conflict (id) do update set assembler_id = excluded.assembler_id, montador = excluded.montador, manutencao = excluded.manutencao,
    os_id = excluded.os_id, externo = excluded.externo, venda = excluded.venda, cliente = excluded.cliente, descricao = excluded.descricao,
    notas = excluded.notas, status = excluded.status, tipo = excluded.tipo, classe = excluded.classe,
    inicio = excluded.inicio, fim = excluded.fim, visto_em = now();
  get diagnostics n = row_count;
  return jsonb_build_object('gravados', n);
end $$;

/** só chamada quando a leitura chegou ao fim: o que sumiu do Exact dentro da janela some daqui também */
create or replace function public._mt_evento_fechar(p_desde timestamptz, p_janela timestamptz)
returns int language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  delete from public.mt_evento where fim >= p_janela and visto_em < p_desde;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public._mt_evento_aplicar(jsonb) from public, anon, authenticated;
revoke all on function public._mt_evento_fechar(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public._mt_evento_aplicar(jsonb), public._mt_evento_fechar(timestamptz, timestamptz) to service_role;

/** o que a tela lê: eventos do Exact que tocam o período (dia no horário de São Paulo) */
create or replace function public.mt_calendario(p_de date, p_ate date, p_montador bigint default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'montador', e.assembler_id, 'montadorNome', e.montador, 'manutencao', e.manutencao,
      'os', e.os_id, 'externo', e.externo, 'venda', e.venda, 'cliente', e.cliente, 'descricao', e.descricao, 'notas', e.notas,
      'status', e.status, 'tipo', e.tipo, 'classe', e.classe,
      'de', (e.inicio at time zone 'America/Sao_Paulo')::date,
      'ate', ((e.fim - interval '1 minute') at time zone 'America/Sao_Paulo')::date,
      'inicio', e.inicio, 'fim', e.fim,
      'ficha', exists (select 1 from public.mt_os o where o.id = e.os_id)
    ) order by e.inicio, e.montador), '[]'::jsonb)
    from public.mt_evento e
    where (e.inicio at time zone 'America/Sao_Paulo')::date <= p_ate
      and ((e.fim - interval '1 minute') at time zone 'America/Sao_Paulo')::date >= p_de
      and (p_montador is null or e.assembler_id = p_montador)
      and e.status is distinct from 'ASSEMBLE_CANCELLED') end;
$$;

create or replace function public.mt_calendario_resumo()
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '{}'::jsonb else (
    select jsonb_build_object('eventos', count(*), 'espelho', max(visto_em),
      'de', min(inicio), 'ate', max(fim)) from public.mt_evento) end;
$$;

/** dispara a leitura do calendário (pg_net, como as outras telas); a resposta se lê depois por mt_exact_resultado */
create or replace function public.mt_exact_calendario()
returns bigint language plpgsql security definer set search_path to '' as $$
declare req bigint;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-agenda',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo',(select segredo from public.exact_config where id = 1)),
    body := jsonb_build_object('acao','calendario'),
    timeout_milliseconds := 170000) into req;
  return req;
end $$;

revoke all on function public.mt_calendario(date, date, bigint) from public, anon;
revoke all on function public.mt_calendario_resumo() from public, anon;
revoke all on function public.mt_exact_calendario() from public, anon;
grant execute on function public.mt_calendario(date, date, bigint) to authenticated, service_role;
grant execute on function public.mt_calendario_resumo() to authenticated, service_role;
grant execute on function public.mt_exact_calendario() to authenticated, service_role;
