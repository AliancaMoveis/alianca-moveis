-- MONTAGEM · 02/12/2026 — finalizar com fotos e abrir assistência pelo app do montador.
--
-- FINALIZAR: as fotos sobem para o bucket "montagem" (campo/<usuário>/<O.S.>/<dia>/…), ficam em mt_execucao_foto
-- e sem foto não finaliza (mesma regra que o Exact já pratica: O.S. sem foto é rejeitada na análise).
-- Ao finalizar, se a O.S. estiver liberada para escrever no Exact (mt_exact_escrever / mt_exact_teste_os),
-- exact-montagem-push { acao: "concluir" } sobe as fotos como anexo da O.S. e muda o status para
-- ASSEMBLE_WAITING_ANALYSIS (Aguardando análise) — o mesmo caminho do app de montador do Exact.
-- Depois: análise → aguardando pagamento → pagamento, que continuam sendo feitos no Exact.
--
-- ASSISTÊNCIA: o montador registra o pedido (assistência, peça faltando ou avaria), o produto, o que aconteceu e fotos.
-- Fica em mt_assist_pedido e avisa o setor de Assistência e quem acompanha a montagem.
-- NO EXACT o pedido de peça (PartsRequest) é criado pelo app de montador de lá, por uma rota que o site do Exact
-- não usa — por isso ainda não é enviado; a assistência abre o ticket no Exact como hoje (ver documento).

alter table public.mt_execucao
  add column if not exists exact_estado text, add column if not exists exact_erro text, add column if not exists exact_em timestamptz,
  add column if not exists exact_status text;

create table if not exists public.mt_execucao_foto (
  id         bigserial primary key,
  os_id      bigint not null,
  dia        date not null,
  montador_id uuid not null references public.montadores(id),
  path       text not null unique,
  nome       text,
  exact_id   bigint,
  criado_em  timestamptz not null default now()
);
create index if not exists mt_execucao_foto_os on public.mt_execucao_foto (os_id, dia);
alter table public.mt_execucao_foto enable row level security;
do $$ begin
  create policy mt_execucao_foto_ver on public.mt_execucao_foto for select to authenticated using (public.pode_mt_agendar());
exception when duplicate_object then null; end $$;

create table if not exists public.mt_assist_pedido (
  id          bigserial primary key,
  os_id       bigint not null,
  montador_id uuid not null references public.montadores(id),
  tipo        text not null check (tipo in ('assistencia', 'peca', 'avaria')),
  produto     text,
  descricao   text not null,
  fotos       text[] not null default '{}',
  estado      text not null default 'aberto',     -- aberto · no_exact · resolvido · cancelado
  tratado_por text, tratado_em timestamptz, obs text,
  criado_em   timestamptz not null default now()
);
create index if not exists mt_assist_pedido_os on public.mt_assist_pedido (os_id);
alter table public.mt_assist_pedido enable row level security;
do $$ begin
  create policy mt_assist_pedido_ver on public.mt_assist_pedido for select to authenticated using (public.pode_mt_agendar());
exception when duplicate_object then null; end $$;

-- o montador sobe e lê só as fotos dele (campo/<id do usuário>/…); quem acompanha a montagem lê todas
do $$ begin
  create policy montagem_campo_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'montagem' and name like 'campo/' || auth.uid()::text || '/%'
                and exists (select 1 from public.montadores m where m.usuario_id = auth.uid() and m.ativo));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy montagem_campo_ler on storage.objects for select to authenticated
    using (bucket_id = 'montagem' and (name like 'campo/' || auth.uid()::text || '/%' or (name like 'campo/%' and public.pode_mt_agendar())));
exception when duplicate_object then null; end $$;

/** registra uma foto que o app acabou de subir */
create or replace function public.mt_foto_add(p_os bigint, p_path text, p_nome text default '') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.montadores; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  if p_path not like 'campo/' || auth.uid()::text || '/%' then raise exception 'Caminho de foto inválido'; end if;
  insert into public.mt_execucao_foto (os_id, dia, montador_id, path, nome) values (p_os, hoje, m.id, p_path, nullif(btrim(p_nome), ''))
  on conflict (path) do nothing;
  return jsonb_build_object('ok', true, 'n', (select count(*) from public.mt_execucao_foto where os_id = p_os and dia = hoje and montador_id = m.id));
end $$;
revoke all on function public.mt_foto_add(bigint, text, text) from public, anon;
grant execute on function public.mt_foto_add(bigint, text, text) to authenticated;

create or replace function public.mt_foto_remover(p_path text) returns void
language sql security definer set search_path to '' as $$
  delete from public.mt_execucao_foto f using public.montadores m
   where f.path = p_path and m.id = f.montador_id and m.usuario_id = auth.uid()
     and not exists (select 1 from public.mt_execucao x where x.os_id = f.os_id and x.dia = f.dia and x.montador_id = f.montador_id and x.finalizado_em is not null);
$$;
revoke all on function public.mt_foto_remover(text) from public, anon;
grant execute on function public.mt_foto_remover(text) to authenticated;

/** fotos de hoje desta O.S. (para o próprio montador) */
create or replace function public.mt_minhas_fotos(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', f.path, 'nome', f.nome) order by f.id), '[]'::jsonb)
  from public.mt_execucao_foto f join public.montadores m on m.id = f.montador_id
  where f.os_id = p_os and m.usuario_id = auth.uid() and f.dia = (now() at time zone 'America/Sao_Paulo')::date;
$$;
revoke all on function public.mt_minhas_fotos(bigint) from public, anon;
grant execute on function public.mt_minhas_fotos(bigint) to authenticated;

/* finalizar passa a exigir foto e a mandar para o Exact */
create or replace function public.mt_finalizar_montagem(p_os bigint, p_lat double precision default null, p_lng double precision default null, p_prec double precision default null, p_obs text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; hoje date := (now() at time zone 'America/Sao_Paulo')::date; x public.mt_execucao; nf int; lib boolean; cfg record;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  select * into x from public.mt_execucao where os_id = p_os and dia = hoje and montador_id = m.id;
  if x.id is null or x.iniciado_em is null then raise exception 'Toque primeiro em "Iniciar montagem"'; end if;
  if x.finalizado_em is not null then return jsonb_build_object('ok', true, 'ja', true, 'finalizado_em', x.finalizado_em); end if;
  select count(*) into nf from public.mt_execucao_foto where os_id = p_os and dia = hoje and montador_id = m.id;
  if nf = 0 then raise exception 'Tire as fotos da montagem pronta antes de finalizar'; end if;
  lib := public._mt_exact_liberado(p_os);
  update public.mt_execucao set finalizado_em = now(), fim_lat = p_lat, fim_lng = p_lng, fim_prec = p_prec, obs = nullif(btrim(p_obs), ''),
         exact_estado = case when lib then 'enviando' else 'desligado' end, exact_em = now()
   where id = x.id;
  perform public._mt_avisar_execucao(p_os, '✅ ' || split_part(m.nome, ' ', 1) || ' finalizou uma montagem (' || nf || ' foto' || case when nf > 1 then 's' else '' end || ')', 'mt-fim-' || p_os || '-' || hoje);
  if lib then
    select * into cfg from public.exact_config where id = 1;
    perform net.http_post(url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-push',
      headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', cfg.segredo),
      body := jsonb_build_object('os', p_os, 'acao', 'concluir', 'execucao', x.id), timeout_milliseconds := 150000);
  end if;
  return jsonb_build_object('ok', true, 'finalizado_em', now(), 'fotos', nf, 'exact', lib);
end $$;

/** para a função de borda: as fotos e o retorno */
create or replace function public._mt_exec_fotos(p_exec bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'nome', f.nome, 'exact', f.exact_id) order by f.id), '[]'::jsonb)
  from public.mt_execucao x join public.mt_execucao_foto f on f.os_id = x.os_id and f.dia = x.dia and f.montador_id = x.montador_id
  where x.id = p_exec;
$$;
revoke all on function public._mt_exec_fotos(bigint) from public, anon, authenticated;
create or replace function public._mt_exec_foto_ok(p_foto bigint, p_exact bigint) returns void
language sql security definer set search_path to '' as $$ update public.mt_execucao_foto set exact_id = p_exact where id = p_foto; $$;
revoke all on function public._mt_exec_foto_ok(bigint, bigint) from public, anon, authenticated;
create or replace function public._mt_exec_ok(p_exec bigint, p jsonb) returns void
language sql security definer set search_path to '' as $$
  update public.mt_execucao set exact_estado = case when coalesce(p->>'erro', '') <> '' then 'erro' else 'ok' end,
    exact_erro = nullif(left(coalesce(p->>'erro', ''), 1000), ''), exact_status = coalesce(p->>'status', exact_status), exact_em = now()
  where id = p_exec;
$$;
revoke all on function public._mt_exec_ok(bigint, jsonb) from public, anon, authenticated;

/* assistência pedida pelo montador */
create or replace function public.mt_assist_abrir(p_os bigint, p_tipo text, p_produto text, p_descricao text, p_fotos text[] default '{}')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; idp bigint; dest uuid[]; o public.mt_os; f text;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  if coalesce(btrim(p_descricao), '') = '' then raise exception 'Escreva o que aconteceu'; end if;
  foreach f in array coalesce(p_fotos, '{}') loop
    if f not like 'campo/' || auth.uid()::text || '/%' then raise exception 'Foto inválida'; end if;
  end loop;
  insert into public.mt_assist_pedido (os_id, montador_id, tipo, produto, descricao, fotos)
  values (p_os, m.id, p_tipo, nullif(btrim(p_produto), ''), btrim(p_descricao), coalesce(p_fotos, '{}')) returning id into idp;
  select * into o from public.mt_os where id = p_os;
  select array_agg(distinct uid) into dest from (
    select us.usuario_id uid from public.usuario_setores us join public.usuarios u on u.id = us.usuario_id where us.setor_id = 'assistencia' and u.ativo
    union select a.usuario_id from public.usuario_acessos a join public.usuarios u on u.id = a.usuario_id where a.acesso = 'montagem_360' and u.ativo) s;
  if dest is not null then
    perform public._notificar(dest, '🛠 ' || split_part(m.nome, ' ', 1) || ' pediu ' || case p_tipo when 'peca' then 'peça' when 'avaria' then 'assistência (avaria)' else 'assistência' end,
      coalesce(o.cliente, '') || ' · O.S. ' || coalesce(o.externo, p_os)::text || coalesce(' · ' || nullif(btrim(p_produto), ''), '') || ' — ' || left(btrim(p_descricao), 120),
      null, 'mt-assist-' || idp);
  end if;
  return jsonb_build_object('ok', true, 'id', idp);
end $$;
revoke all on function public.mt_assist_abrir(bigint, text, text, text, text[]) from public, anon;
grant execute on function public.mt_assist_abrir(bigint, text, text, text, text[]) to authenticated;

/** o que foi feito no campo para uma O.S. (escritório: ficha da O.S.) */
create or replace function public.mt_campo_os(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then null else jsonb_build_object(
    'execucoes', coalesce((select jsonb_agg(jsonb_build_object('dia', x.dia, 'montador', m.nome, 'iniciado', x.iniciado_em, 'finalizado', x.finalizado_em, 'obs', x.obs,
        'exact', x.exact_estado, 'exactErro', x.exact_erro, 'exactStatus', x.exact_status,
        'gpsIni', case when x.inicio_lat is not null then jsonb_build_object('lat', x.inicio_lat, 'lng', x.inicio_lng) end,
        'gpsFim', case when x.fim_lat is not null then jsonb_build_object('lat', x.fim_lat, 'lng', x.fim_lng) end,
        'fotos', coalesce((select jsonb_agg(f.path order by f.id) from public.mt_execucao_foto f where f.os_id = x.os_id and f.dia = x.dia and f.montador_id = x.montador_id), '[]'::jsonb))
      order by x.dia desc) from public.mt_execucao x join public.montadores m on m.id = x.montador_id where x.os_id = p_os), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'produto', p.produto, 'descricao', p.descricao, 'fotos', to_jsonb(p.fotos),
        'estado', p.estado, 'montador', m.nome, 'em', p.criado_em) order by p.criado_em desc)
      from public.mt_assist_pedido p join public.montadores m on m.id = p.montador_id where p.os_id = p_os), '[]'::jsonb)) end;
$$;
revoke all on function public.mt_campo_os(bigint) from public, anon;
grant execute on function public.mt_campo_os(bigint) to authenticated;

create or replace function public.mt_assist_marcar(p_id bigint, p_estado text, p_obs text default '') returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso'; end if;
  if p_estado not in ('aberto', 'no_exact', 'resolvido', 'cancelado') then raise exception 'Estado inválido'; end if;
  update public.mt_assist_pedido set estado = p_estado, obs = nullif(btrim(p_obs), ''), tratado_por = public._nome(auth.uid()), tratado_em = now() where id = p_id;
end $$;
revoke all on function public.mt_assist_marcar(bigint, text, text) from public, anon;
grant execute on function public.mt_assist_marcar(bigint, text, text) to authenticated;
