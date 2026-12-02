-- MONTAGEM · 02/12/2026 — ANÁLISE DA MONTAGEM NO 360
-- Montador finaliza no app → "Aguardando análise" no 360 (fotos na tela) → Aprovar ou Devolver com justificativa.
-- Devolvida: o montador é avisado, ajusta (mais fotos / volta no cliente) e reenvia → volta para a análise.
-- Espelho no Exact: aprovar = ASSEMBLE_APPROVED · devolver = ASSEMBLE_REJECTED (+ comentário) · reenviar = fotos + ASSEMBLE_WAITING_ANALYSIS.

alter table public.mt_execucao
  add column if not exists analise_estado text not null default 'pendente' check (analise_estado in ('pendente', 'aprovada', 'devolvida')),
  add column if not exists analise_por text,
  add column if not exists analise_em timestamptz,
  add column if not exists analise_motivo text,
  add column if not exists reenvios int not null default 0,
  add column if not exists analise_hist jsonb not null default '[]'::jsonb;

create or replace function public._mt_exact_chamar(p_body jsonb) returns bigint
language sql security definer set search_path to '' as $$
  select net.http_post(url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-push',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', (select segredo from public.exact_config where id = 1)),
    body := p_body, timeout_milliseconds := 150000);
$$;
revoke all on function public._mt_exact_chamar(jsonb) from public, anon, authenticated;

/* ── fotos: depois de devolvida, as fotos novas entram na mesma execução (mesmo dia de referência) ── */
create or replace function public._mt_foto_dia(p_os bigint, p_mid uuid) returns date
language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select x.dia from public.mt_execucao x where x.os_id = p_os and x.montador_id = p_mid and x.analise_estado = 'devolvida' order by x.dia desc limit 1),
    (now() at time zone 'America/Sao_Paulo')::date);
$$;
revoke all on function public._mt_foto_dia(bigint, uuid) from public, anon, authenticated;

create or replace function public.mt_foto_add(p_os bigint, p_path text, p_nome text DEFAULT '') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.montadores; d date;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  if p_path not like 'campo/' || auth.uid()::text || '/%' then raise exception 'Caminho de foto inválido'; end if;
  d := public._mt_foto_dia(p_os, m.id);
  insert into public.mt_execucao_foto (os_id, dia, montador_id, path, nome) values (p_os, d, m.id, p_path, nullif(btrim(p_nome), ''))
  on conflict (path) do nothing;
  return jsonb_build_object('ok', true, 'n', (select count(*) from public.mt_execucao_foto where os_id = p_os and dia = d and montador_id = m.id));
end $$;

-- as fotos da execução que está "aberta" para ele: devolvida > hoje > a última finalizada
create or replace function public.mt_minhas_fotos(p_os bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; hoje date := (now() at time zone 'America/Sao_Paulo')::date; d date;
begin
  m := public._meu_montador();
  if m.id is null then return '[]'::jsonb; end if;
  d := coalesce(
    (select x.dia from public.mt_execucao x where x.os_id = p_os and x.montador_id = m.id and x.analise_estado = 'devolvida' order by x.dia desc limit 1),
    (select x.dia from public.mt_execucao x where x.os_id = p_os and x.montador_id = m.id and x.dia = hoje),
    (select x.dia from public.mt_execucao x where x.os_id = p_os and x.montador_id = m.id and x.finalizado_em is not null order by x.dia desc limit 1),
    hoje);
  return coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'nome', f.nome, 'enviada', f.exact_id is not null) order by f.id)
    from public.mt_execucao_foto f where f.os_id = p_os and f.montador_id = m.id and f.dia = d), '[]'::jsonb);
end $$;

-- tirar foto: só a que ainda não foi para o Exact, e só com a execução aberta (não finalizada, ou devolvida)
create or replace function public.mt_foto_remover(p_path text) returns void
language sql security definer set search_path to '' as $$
  delete from public.mt_execucao_foto f using public.montadores m
   where f.path = p_path and m.id = f.montador_id and m.usuario_id = auth.uid() and f.exact_id is null
     and not exists (select 1 from public.mt_execucao x where x.os_id = f.os_id and x.dia = f.dia and x.montador_id = f.montador_id
                      and x.finalizado_em is not null and x.analise_estado <> 'devolvida');
$$;

create or replace function public.mt_minha_execucao(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select (select jsonb_build_object('id', x.id, 'iniciado_em', x.iniciado_em, 'finalizado_em', x.finalizado_em, 'dia', x.dia,
                  'exact', x.exact_estado, 'exactErro', x.exact_erro, 'exactStatus', x.exact_status,
                  'analise', x.analise_estado, 'motivo', x.analise_motivo, 'analisePor', x.analise_por, 'analiseEm', x.analise_em, 'reenvios', x.reenvios)
            from public.mt_execucao x, lateral (select (public._meu_montador()).id mid) mm
           where x.os_id = p_os and x.montador_id = mm.mid
           order by (x.analise_estado = 'devolvida') desc, x.dia desc limit 1);
$$;

/* ── montador: o que voltou para ele ── */
create or replace function public.mt_minhas_devolvidas() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores;
begin
  m := public._meu_montador();
  if m.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('os', x.os_id, 'numero', coalesce(o.externo, o.id), 'cliente', o.cliente,
      'endereco', public._mt_endereco(o.entrega), 'dia', x.dia, 'motivo', x.analise_motivo, 'por', x.analise_por, 'em', x.analise_em, 'reenvios', x.reenvios)
    order by x.analise_em desc)
    from public.mt_execucao x join public.mt_os o on o.id = x.os_id
    where x.montador_id = m.id and x.analise_estado = 'devolvida'), '[]'::jsonb);
end $$;
revoke all on function public.mt_minhas_devolvidas() from public, anon;
grant execute on function public.mt_minhas_devolvidas() to authenticated;

create or replace function public.mt_reenviar_analise(p_os bigint, p_obs text default '') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.montadores; x public.mt_execucao; nf int; lib boolean;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  select * into x from public.mt_execucao where os_id = p_os and montador_id = m.id and analise_estado = 'devolvida' order by dia desc limit 1;
  if x.id is null then raise exception 'Esta montagem não está devolvida para você'; end if;
  select count(*) into nf from public.mt_execucao_foto where os_id = p_os and dia = x.dia and montador_id = m.id and exact_id is null;
  if nf = 0 and btrim(coalesce(p_obs, '')) = '' then raise exception 'Mande as fotos do ajuste (ou explique o que foi feito) antes de reenviar'; end if;
  lib := public._mt_exact_liberado(p_os);
  update public.mt_execucao set analise_estado = 'pendente', reenvios = reenvios + 1,
         obs = concat_ws(E'\n', obs, nullif('Ajuste: ' || btrim(coalesce(p_obs, '')), 'Ajuste: ')),
         analise_hist = analise_hist || jsonb_build_array(jsonb_build_object('em', now(), 'o_que', 'reenviada', 'por', m.nome, 'obs', nullif(btrim(coalesce(p_obs, '')), ''), 'fotos', nf)),
         exact_estado = case when lib then 'enviando' else 'desligado' end, exact_em = now()
   where id = x.id;
  perform public._mt_avisar_execucao(p_os, '🔁 ' || split_part(m.nome, ' ', 1) || ' reenviou uma montagem para análise' || case when nf > 0 then ' (+' || nf || ' foto' || case when nf > 1 then 's' else '' end || ')' else '' end,
    'mt-reenvio-' || x.id || '-' || (x.reenvios + 1));
  if lib then perform public._mt_exact_chamar(jsonb_build_object('os', p_os, 'acao', 'concluir', 'execucao', x.id)); end if;
  return jsonb_build_object('ok', true, 'fotos', nf);
end $$;
revoke all on function public.mt_reenviar_analise(bigint, text) from public, anon;
grant execute on function public.mt_reenviar_analise(bigint, text) to authenticated;

/* ── escritório: a fila de análise ── */
create or replace function public.mt_analise_lista(p_estado text default 'pendente', p_lim int default 100) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso à análise da montagem'; end if;
  return coalesce((select jsonb_agg(z.j order by z.ord desc) from (
    select jsonb_build_object(
      'exec', x.id, 'os', x.os_id, 'numero', coalesce(o.externo, o.id), 'venda', o.venda, 'cliente', o.cliente, 'classe', o.classe, 'tipo', o.tipo,
      'endereco', public._mt_endereco(o.entrega), 'valor', o.valor, 'horas', o.horas, 'montador', m.nome, 'montadorId', m.id,
      'dia', x.dia, 'iniciado', x.iniciado_em, 'finalizado', x.finalizado_em, 'obs', x.obs,
      'gpsIni', case when x.inicio_lat is not null then jsonb_build_object('lat', x.inicio_lat, 'lng', x.inicio_lng, 'prec', x.inicio_prec) end,
      'gpsFim', case when x.fim_lat is not null then jsonb_build_object('lat', x.fim_lat, 'lng', x.fim_lng, 'prec', x.fim_prec) end,
      'analise', x.analise_estado, 'motivo', x.analise_motivo, 'analisePor', x.analise_por, 'analiseEm', x.analise_em, 'reenvios', x.reenvios, 'hist', x.analise_hist,
      'exact', x.exact_estado, 'exactErro', x.exact_erro, 'exactStatus', x.exact_status,
      'produtos', coalesce((select jsonb_agg(btrim(coalesce(p->'product'->>'description', '')))
        from jsonb_array_elements(case when jsonb_typeof(o.bruto->'products') = 'array' then o.bruto->'products' else '[]'::jsonb end) p), '[]'::jsonb),
      'fotos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'em', f.criado_em) order by f.id) from public.mt_execucao_foto f
        where f.os_id = x.os_id and f.dia = x.dia and f.montador_id = x.montador_id), '[]'::jsonb)) j,
      coalesce(x.analise_em, x.finalizado_em) ord
    from public.mt_execucao x join public.montadores m on m.id = x.montador_id left join public.mt_os o on o.id = x.os_id
    where x.finalizado_em is not null and (coalesce(p_estado, 'todas') = 'todas' or x.analise_estado = p_estado)
    order by coalesce(x.analise_em, x.finalizado_em) desc
    limit greatest(1, least(coalesce(p_lim, 100), 300))) z), '[]'::jsonb);
end $$;
revoke all on function public.mt_analise_lista(text, int) from public, anon;
grant execute on function public.mt_analise_lista(text, int) to authenticated;

create or replace function public.mt_analise_contagem() returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then null else
    (select jsonb_build_object('pendente', count(*) filter (where analise_estado = 'pendente'), 'devolvida', count(*) filter (where analise_estado = 'devolvida'),
       'aprovada', count(*) filter (where analise_estado = 'aprovada')) from public.mt_execucao where finalizado_em is not null) end;
$$;
revoke all on function public.mt_analise_contagem() from public, anon;
grant execute on function public.mt_analise_contagem() to authenticated;

create or replace function public.mt_analise_aprovar(p_exec bigint, p_obs text default '') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare x public.mt_execucao; quem text; lib boolean;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso à análise da montagem'; end if;
  select * into x from public.mt_execucao where id = p_exec;
  if x.id is null or x.finalizado_em is null then raise exception 'Montagem não encontrada'; end if;
  if x.analise_estado <> 'pendente' then raise exception 'Esta montagem já foi analisada'; end if;
  select coalesce(nome, email) into quem from public.usuarios where id = auth.uid();
  lib := public._mt_exact_liberado(x.os_id);
  update public.mt_execucao set analise_estado = 'aprovada', analise_por = quem, analise_em = now(), analise_motivo = nullif(btrim(coalesce(p_obs, '')), ''),
         analise_hist = analise_hist || jsonb_build_array(jsonb_build_object('em', now(), 'o_que', 'aprovada', 'por', quem, 'obs', nullif(btrim(coalesce(p_obs, '')), ''))),
         exact_estado = case when lib then 'enviando' else exact_estado end
   where id = x.id;
  perform public._mt_avisar_montador(x.montador_id, '✅ Montagem aprovada', coalesce((select cliente from public.mt_os where id = x.os_id), 'O.S. ' || x.os_id) || ' — segue para pagamento.', 'mt-aprov-' || x.id);
  if lib then perform public._mt_exact_chamar(jsonb_build_object('os', x.os_id, 'acao', 'aprovar', 'execucao', x.id)); end if;
  return jsonb_build_object('ok', true, 'exact', lib);
end $$;
revoke all on function public.mt_analise_aprovar(bigint, text) from public, anon;
grant execute on function public.mt_analise_aprovar(bigint, text) to authenticated;

create or replace function public.mt_analise_devolver(p_exec bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare x public.mt_execucao; quem text; lib boolean; mot text := btrim(coalesce(p_motivo, ''));
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso à análise da montagem'; end if;
  if length(mot) < 5 then raise exception 'Escreva o motivo da devolução — é o que o montador vai ler'; end if;
  select * into x from public.mt_execucao where id = p_exec;
  if x.id is null or x.finalizado_em is null then raise exception 'Montagem não encontrada'; end if;
  if x.analise_estado <> 'pendente' then raise exception 'Esta montagem já foi analisada'; end if;
  select coalesce(nome, email) into quem from public.usuarios where id = auth.uid();
  lib := public._mt_exact_liberado(x.os_id);
  update public.mt_execucao set analise_estado = 'devolvida', analise_por = quem, analise_em = now(), analise_motivo = mot,
         analise_hist = analise_hist || jsonb_build_array(jsonb_build_object('em', now(), 'o_que', 'devolvida', 'por', quem, 'motivo', mot)),
         exact_estado = case when lib then 'enviando' else exact_estado end
   where id = x.id;
  perform public._mt_avisar_montador(x.montador_id, '↩️ Montagem devolvida para ajuste',
    coalesce((select cliente from public.mt_os where id = x.os_id), 'O.S. ' || x.os_id) || ': ' || left(mot, 140), 'mt-devol-' || x.id || '-' || x.reenvios);
  if lib then perform public._mt_exact_chamar(jsonb_build_object('os', x.os_id, 'acao', 'devolver', 'execucao', x.id, 'motivo', mot, 'por', quem)); end if;
  return jsonb_build_object('ok', true, 'exact', lib);
end $$;
revoke all on function public.mt_analise_devolver(bigint, text) from public, anon;
grant execute on function public.mt_analise_devolver(bigint, text) to authenticated;
