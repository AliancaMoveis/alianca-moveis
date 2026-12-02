-- MONTAGEM · 02/12/2026 — o montador marca no app "iniciei" e "finalizei" a montagem.
-- Grava hora e (se o celular deixar) a localização; avisa quem acompanha a montagem no 360 (acesso montagem_360)
-- e o calendário / a agenda mostram a montagem em andamento ou finalizada.
-- AINDA NÃO muda nada no Exact: a finalização com fotos (que manda a O.S. para análise lá) é a próxima etapa.

create table if not exists public.mt_execucao (
  id            bigserial primary key,
  os_id         bigint not null,
  dia           date not null,
  montador_id   uuid not null references public.montadores(id),
  iniciado_em   timestamptz,
  inicio_lat    double precision, inicio_lng double precision, inicio_prec double precision,
  finalizado_em timestamptz,
  fim_lat       double precision, fim_lng double precision, fim_prec double precision,
  obs           text,
  criado_em     timestamptz not null default now(),
  unique (os_id, dia, montador_id)
);
create index if not exists mt_execucao_dia on public.mt_execucao (dia);
alter table public.mt_execucao enable row level security;
do $$ begin
  create policy mt_execucao_ver on public.mt_execucao for select to authenticated using (public.pode_mt_agendar());
exception when duplicate_object then null; end $$;

/** a O.S. é do montador logado (no Exact ou no 360)? */
create or replace function public._mt_os_do_montador(p_os bigint, m public.montadores) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.mt_evento e where e.os_id = p_os and m.exact_id is not null and e.assembler_id = m.exact_id)
      or exists (select 1 from public.mt_agendamento a where a.os_id = p_os and a.montador_id = m.id and a.etapa in ('agendado', 'realizado'));
$$;

create or replace function public._mt_avisar_execucao(p_os bigint, p_txt text, p_chave text) returns void
language plpgsql security definer set search_path to '' as $$
declare dest uuid[]; o public.mt_os;
begin
  select array_agg(distinct a.usuario_id) into dest from public.usuario_acessos a join public.usuarios u on u.id = a.usuario_id
   where a.acesso = 'montagem_360' and u.ativo;
  if dest is null then return; end if;
  select * into o from public.mt_os where id = p_os;
  perform public._notificar(dest, p_txt, coalesce(o.cliente, '') || ' · O.S. ' || coalesce(o.externo, p_os)::text
    || coalesce(' · ' || nullif(btrim(coalesce(o.entrega->>'city', '')), ''), ''), null, p_chave);
end $$;
revoke all on function public._mt_avisar_execucao(bigint, text, text) from public, anon, authenticated;

create or replace function public.mt_iniciar_montagem(p_os bigint, p_lat double precision default null, p_lng double precision default null, p_prec double precision default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; hoje date := (now() at time zone 'America/Sao_Paulo')::date; x public.mt_execucao;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  select * into x from public.mt_execucao where os_id = p_os and dia = hoje and montador_id = m.id;
  if x.iniciado_em is not null then return jsonb_build_object('ok', true, 'ja', true, 'iniciado_em', x.iniciado_em); end if;
  insert into public.mt_execucao (os_id, dia, montador_id, iniciado_em, inicio_lat, inicio_lng, inicio_prec)
  values (p_os, hoje, m.id, now(), p_lat, p_lng, p_prec)
  on conflict (os_id, dia, montador_id) do update set iniciado_em = now(), inicio_lat = excluded.inicio_lat, inicio_lng = excluded.inicio_lng, inicio_prec = excluded.inicio_prec;
  perform public._mt_avisar_execucao(p_os, '▶ ' || split_part(m.nome, ' ', 1) || ' iniciou uma montagem', 'mt-ini-' || p_os || '-' || hoje);
  return jsonb_build_object('ok', true, 'iniciado_em', now());
end $$;
revoke all on function public.mt_iniciar_montagem(bigint, double precision, double precision, double precision) from public, anon;
grant execute on function public.mt_iniciar_montagem(bigint, double precision, double precision, double precision) to authenticated;

create or replace function public.mt_finalizar_montagem(p_os bigint, p_lat double precision default null, p_lng double precision default null, p_prec double precision default null, p_obs text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; hoje date := (now() at time zone 'America/Sao_Paulo')::date; x public.mt_execucao;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  select * into x from public.mt_execucao where os_id = p_os and dia = hoje and montador_id = m.id;
  if x.id is null or x.iniciado_em is null then raise exception 'Toque primeiro em "Iniciar montagem"'; end if;
  if x.finalizado_em is not null then return jsonb_build_object('ok', true, 'ja', true, 'finalizado_em', x.finalizado_em); end if;
  update public.mt_execucao set finalizado_em = now(), fim_lat = p_lat, fim_lng = p_lng, fim_prec = p_prec, obs = nullif(btrim(p_obs), '') where id = x.id;
  perform public._mt_avisar_execucao(p_os, '✅ ' || split_part(m.nome, ' ', 1) || ' finalizou uma montagem', 'mt-fim-' || p_os || '-' || hoje);
  return jsonb_build_object('ok', true, 'finalizado_em', now());
end $$;
revoke all on function public.mt_finalizar_montagem(bigint, double precision, double precision, double precision, text) from public, anon;
grant execute on function public.mt_finalizar_montagem(bigint, double precision, double precision, double precision, text) to authenticated;

/** o estado de hoje de uma O.S. para o próprio montador */
create or replace function public.mt_minha_execucao(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select (select jsonb_build_object('iniciado_em', x.iniciado_em, 'finalizado_em', x.finalizado_em, 'dia', x.dia)
            from public.mt_execucao x, lateral (select (public._meu_montador()).id mid) mm
           where x.os_id = p_os and x.montador_id = mm.mid order by x.dia desc limit 1);
$$;
revoke all on function public.mt_minha_execucao(bigint) from public, anon;
grant execute on function public.mt_minha_execucao(bigint) to authenticated;

/** para o escritório: o que foi iniciado/finalizado no período (calendário e agenda da montagem) */
create or replace function public.mt_execucoes(p_de date, p_ate date) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('os', x.os_id, 'dia', x.dia, 'montador', m.nome, 'exactId', m.exact_id,
      'iniciado', x.iniciado_em, 'finalizado', x.finalizado_em,
      'estado', case when x.finalizado_em is not null then 'finalizada' when x.iniciado_em is not null then 'andamento' else null end,
      'gpsIni', case when x.inicio_lat is not null then jsonb_build_object('lat', x.inicio_lat, 'lng', x.inicio_lng, 'prec', x.inicio_prec) end,
      'gpsFim', case when x.fim_lat is not null then jsonb_build_object('lat', x.fim_lat, 'lng', x.fim_lng, 'prec', x.fim_prec) end,
      'obs', x.obs) order by x.dia, x.iniciado_em)
    from public.mt_execucao x join public.montadores m on m.id = x.montador_id
    where x.dia between p_de and p_ate), '[]'::jsonb) end;
$$;
revoke all on function public.mt_execucoes(date, date) from public, anon;
grant execute on function public.mt_execucoes(date, date) to authenticated;

-- a lista do app passa a trazer se aquela montagem (O.S. + dia) já foi iniciada/finalizada
do $$
declare d text := pg_get_functiondef('public.mt_minhas_montagens(date, date)'::regprocedure);
begin
  if position('''iniciado''' in d) = 0 then
    d := replace(d, '''temFicha'', o.id is not null',
      '''temFicha'', o.id is not null, ''iniciado'', (select x.iniciado_em from public.mt_execucao x where x.os_id = t.os and x.dia = t.dia and x.montador_id = m.id), ''finalizado'', (select x.finalizado_em from public.mt_execucao x where x.os_id = t.os and x.dia = t.dia and x.montador_id = m.id)');
    execute d;
  end if;
end $$;
