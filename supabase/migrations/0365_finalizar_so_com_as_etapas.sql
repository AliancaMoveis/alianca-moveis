-- Só finaliza com todas as etapas de foto (aplicada depois de o aplicativo novo entrar no ar).
create or replace function public.mt_finalizar_montagem(p_os bigint, p_lat double precision default null, p_lng double precision default null, p_prec double precision default null, p_obs text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; hoje date := (now() at time zone 'America/Sao_Paulo')::date; x public.mt_execucao; nf int; lib boolean; fa text; pl record;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  select * into x from public.mt_execucao where os_id = p_os and dia = hoje and montador_id = m.id;
  if x.id is null or x.iniciado_em is null then raise exception 'Toque primeiro em "Iniciar montagem"'; end if;
  if x.finalizado_em is not null then return jsonb_build_object('ok', true, 'ja', true, 'finalizado_em', x.finalizado_em); end if;
  fa := public._mt_etapa_falta(p_os, m.id);
  if fa is not null then raise exception 'Falta a foto: %. Se não aparecer o botão, feche e abra o aplicativo.', case fa when 'fechada' then 'caixas fechadas' when 'aberta' then 'caixas abertas' when 'montado' then 'móvel montado' else 'cliente com a plaquinha' end; end if;
  select count(*) into nf from public.mt_execucao_foto where os_id = p_os and montador_id = m.id and etapa is not null;
  if not exists (select 1 from public.mt_conclusao where os_id = p_os and dia = hoje and montador_id = m.id) then
    raise exception 'Falta o checklist de conclusão assinado pelo cliente'; end if;
  select aprovado, motivo into pl from public.mt_execucao_foto where os_id = p_os and montador_id = m.id and etapa = 'plaquinha' order by id desc limit 1;
  lib := public._mt_exact_liberado(p_os);
  update public.mt_execucao set finalizado_em = now(), fim_lat = p_lat, fim_lng = p_lng, fim_prec = p_prec, obs = nullif(btrim(p_obs), ''),
         exact_estado = case when lib then 'enviando' else 'desligado' end, exact_em = now()
   where id = x.id;
  perform public._mt_exec_realizada(p_os, hoje);
  perform public._mt_avisar_execucao(p_os, case when pl.aprovado then '✅ ' || split_part(m.nome, ' ', 1) || ' finalizou uma montagem (cliente feliz, ' else '🔴 Cliente NÃO está feliz: ' || split_part(m.nome, ' ', 1) || ' finalizou (' || left(coalesce(pl.motivo, ''), 80) || ', ' end
    || nf || ' foto' || case when nf > 1 then 's' else '' end || ', checklist assinado)', 'mt-fim-' || p_os || '-' || hoje);
  if lib then perform public._mt_exact_chamar(jsonb_build_object('os', p_os, 'acao', 'concluir', 'execucao', x.id)); end if;
  return jsonb_build_object('ok', true, 'finalizado_em', now(), 'fotos', nf, 'exact', lib);
end $$;
