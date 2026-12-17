-- FOTOS DA MONTAGEM POR ETAPA · 17/12/2026 — o padrão da loja, na ordem:
-- 1 caixas fechadas · 2 caixas abertas · 3 móvel montado · 4 cliente segurando a plaquinha (feliz ou não feliz).
-- Assistência e entrega não têm caixa para mostrar: começam no móvel montado.
alter table public.mt_execucao_foto add column if not exists etapa text check (etapa in ('fechada', 'aberta', 'montado', 'plaquinha')),
  add column if not exists aprovado boolean, add column if not exists motivo text;

create or replace function public._mt_etapas(p_os bigint) returns text[] language sql stable security definer set search_path to '' as $$
  select case when exists (select 1 from public.mt_os o where o.id = p_os and (o.pai_id is not null or o.assist_tec is not null or o.tipo::text in ('assistencia', 'avulsa')))
    then array['montado', 'plaquinha'] else array['fechada', 'aberta', 'montado', 'plaquinha'] end;
$$;
revoke all on function public._mt_etapas(bigint) from public, anon, authenticated;

-- primeira etapa que ainda não tem foto (montagem de vários dias soma as fotos dos dias anteriores)
create or replace function public._mt_etapa_falta(p_os bigint, p_mid uuid) returns text language sql stable security definer set search_path to '' as $$
  select e.e from unnest(public._mt_etapas(p_os)) with ordinality e(e, n)
  where not exists (select 1 from public.mt_execucao_foto f where f.os_id = p_os and f.montador_id = p_mid and f.etapa = e.e) order by e.n limit 1;
$$;
revoke all on function public._mt_etapa_falta(bigint, uuid) from public, anon, authenticated;

create or replace function public.mt_minhas_etapas(p_os bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores;
begin
  m := public._meu_montador();
  if m.id is null or not public._mt_os_do_montador(p_os, m) then return null; end if;
  return jsonb_build_object('etapas', to_jsonb(public._mt_etapas(p_os)), 'falta', public._mt_etapa_falta(p_os, m.id),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'etapa', coalesce(f.etapa, 'outras'), 'aprovado', f.aprovado, 'motivo', f.motivo, 'em', f.criado_em, 'enviada', f.exact_id is not null) order by f.id)
      from public.mt_execucao_foto f where f.os_id = p_os and f.montador_id = m.id), '[]'::jsonb));
end $$;
revoke all on function public.mt_minhas_etapas(bigint) from public, anon; grant execute on function public.mt_minhas_etapas(bigint) to authenticated;

create or replace function public.mt_foto_etapa(p_os bigint, p_path text, p_etapa text, p_aprovado boolean default null, p_motivo text default null) returns void language plpgsql security definer set search_path to '' as $$
declare m public.montadores; d date; et text[]; pos int; ant text;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  if coalesce(p_path, '') not like 'campo/' || auth.uid()::text || '/%' then raise exception 'Caminho de foto inválido'; end if;
  et := public._mt_etapas(p_os); pos := array_position(et, p_etapa);
  if pos is null then raise exception 'Etapa inválida'; end if;
  if pos > 1 then
    ant := et[pos - 1];
    if not exists (select 1 from public.mt_execucao_foto f where f.os_id = p_os and f.montador_id = m.id and f.etapa = ant) then raise exception 'Faça a etapa anterior primeiro'; end if;
  end if;
  d := public._mt_foto_dia(p_os, m.id);
  if exists (select 1 from public.mt_execucao x where x.os_id = p_os and x.montador_id = m.id and x.dia = d and x.finalizado_em is not null and x.analise_estado <> 'devolvida') then raise exception 'Esta montagem já foi finalizada'; end if;
  if p_etapa = 'plaquinha' then
    if p_aprovado is null then raise exception 'Marque qual plaquinha o cliente segurou'; end if;
    if not p_aprovado and length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escreva o que o cliente reclamou'; end if;
    delete from public.mt_execucao_foto f where f.os_id = p_os and f.montador_id = m.id and f.etapa = 'plaquinha' and f.exact_id is null and f.path <> p_path;
  end if;
  insert into public.mt_execucao_foto (os_id, dia, montador_id, path, nome, etapa, aprovado, motivo)
  values (p_os, d, m.id, p_path, case p_etapa when 'fechada' then '1-caixas-fechadas.jpg' when 'aberta' then '2-caixas-abertas.jpg' when 'montado' then '3-movel-montado.jpg'
      else case when p_aprovado then '4-plaquinha-cliente-feliz.jpg' else '4-plaquinha-cliente-nao-feliz.jpg' end end,
    p_etapa, case when p_etapa = 'plaquinha' then p_aprovado end, case when p_etapa = 'plaquinha' and not p_aprovado then left(btrim(p_motivo), 500) end)
  on conflict (path) do nothing;
end $$;
revoke all on function public.mt_foto_etapa(bigint, text, text, boolean, text) from public, anon; grant execute on function public.mt_foto_etapa(bigint, text, text, boolean, text) to authenticated;

-- quem analisa: as fotos do aplicativo separadas por etapa
create or replace function public.mt_analise_etapas(p_os bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.pode_mt_analise() then raise exception 'Sem acesso à análise da montagem'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'etapa', f.etapa, 'aprovado', f.aprovado, 'motivo', f.motivo, 'em', f.criado_em) order by (f.etapa = 'plaquinha') desc, f.id desc)
    from public.mt_execucao_foto f where f.os_id = p_os and f.etapa is not null), '[]'::jsonb);
end $$;
revoke all on function public.mt_analise_etapas(bigint) from public, anon; grant execute on function public.mt_analise_etapas(bigint) to authenticated;

-- vai para o Exact: a plaquinha primeiro, e também as caixas fotografadas nos dias anteriores
create or replace function public._mt_exec_fotos(p_exec bigint) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'nome', f.nome, 'exact', f.exact_id) order by (f.etapa = 'plaquinha') desc nulls last, f.id), '[]'::jsonb)
  from public.mt_execucao x join public.mt_execucao_foto f on f.os_id = x.os_id and f.montador_id = x.montador_id and (f.dia = x.dia or (f.etapa is not null and f.dia < x.dia))
  where x.id = p_exec;
$$;
