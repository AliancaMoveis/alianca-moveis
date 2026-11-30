-- Medidas · a observação da medição (o que o vendedor escreveu no Exact, ou o que a Supervisão
-- de Medidas acrescenta) passa a ter dono, aprovação e leitura — para chegar em quem vai medir.
--
-- O que acontecia: o cartão do Exact traz em `notes` coisas como
--   "Qual é a quantidade de ambientes que serão medidos?: 1 - REMEDIR A COZINHA COMPLETA POR FALTA DE INFORMAÇÕES"
-- e o 360 guardava só o número ("1"). O recado — justamente o que o medidor precisa saber — se perdia.
--
-- Agora cada medida tem uma lista de observações em tratativa.medida.observacoes:
--   { texto, origem: exact|360, por, em, status: pendente|aprovada|recusada, decididoPor, decididoEm, motivo, lidoPor, lidoEm }
-- · quem escreve: Supervisão de Medidas / Gestão (entra já aprovada), Checklist, quem vai medir, quem abriu a medida
-- · quem aprova: só a Supervisão de Medidas / Gestão — é ela que decide o que vai para o campo
-- · quem lê: quem está medindo marca "li" e isso fica registrado
--
-- Nada aqui mexe em permissão existente: usa eh_sup_medidas(), eh_gestao() e pode_checklist() como estão.

-- ---------------------------------------------------------------- escrever
create or replace function public.medida_obs_add(p_id text, p_texto text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.chamados := public._medida(p_id); eu uuid := auth.uid(); quem text := public._nome(auth.uid());
        t text := btrim(coalesce(p_texto, '')); m jsonb; lst jsonb; sup boolean := public.eh_sup_medidas(); idx int;
begin
  if t = '' then raise exception 'Escreva a observação'; end if;
  if length(t) > 1000 then t := left(t, 1000); end if;
  if not (sup or public.pode_checklist() or coalesce(c.medidor_id = eu, false) or coalesce(c.solicitante_id = eu, false)) then
    raise exception 'Só a Supervisão de Medidas, o Checklist ou quem está medindo escrevem observação nesta medida';
  end if;
  m := coalesce(c.tratativa->'medida', '{}'::jsonb);
  lst := coalesce(m->'observacoes', '[]'::jsonb);
  -- mesma observação de novo não vira item novo
  if exists (select 1 from jsonb_array_elements(lst) o
             where lower(btrim(o->>'texto')) = lower(t) and coalesce(o->>'status','') <> 'recusada') then
    return jsonb_build_object('ok', true, 'repetida', true);
  end if;
  lst := lst || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'texto', t, 'origem', '360', 'por', quem, 'porId', eu, 'em', now(),
    'status', case when sup then 'aprovada' else 'pendente' end,
    'decididoPor', case when sup then quem else null end,
    'decididoEm', case when sup then to_jsonb(now()) else null end)));
  idx := jsonb_array_length(lst) - 1;
  update public.chamados set tratativa = jsonb_set(coalesce(tratativa, '{}'::jsonb), '{medida}', m || jsonb_build_object('observacoes', lst)) where id = p_id;

  if sup then
    perform public._reg(p_id, '📝 Observação para quem vai medir (' || quem || '): ' || t);
    if c.medidor_id is not null then
      perform public._notificar(array[c.medidor_id], '📝 Observação na medida — ' || c.cliente, t, p_id, 'medobs:' || p_id || ':' || idx);
    end if;
  else
    perform public._reg(p_id, '📝 Observação enviada para a Supervisão de Medidas aprovar (' || quem || '): ' || t);
    perform public._notificar(public._usuarios_setor(array['medidas_supervisao']), '📝 Observação de medida para aprovar',
      c.cliente || coalesce(' · venda ' || nullif(btrim(coalesce(c.pedido, '')), ''), '') || ' — ' || t, p_id, 'medobsap:' || p_id || ':' || idx);
  end if;
  return jsonb_build_object('ok', true, 'idx', idx, 'status', case when sup then 'aprovada' else 'pendente' end);
end $$;

-- ---------------------------------------------------------------- aprovar / recusar
create or replace function public.medida_obs_decidir(p_id text, p_idx int, p_ok boolean, p_motivo text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.chamados := public._medida(p_id); quem text := public._nome(auth.uid());
        m jsonb; lst jsonb; o jsonb; t text; mot text := btrim(coalesce(p_motivo, ''));
begin
  if not public.eh_sup_medidas() then raise exception 'Só a Supervisão de Medidas ou a Gestão aprovam a observação'; end if;
  m := coalesce(c.tratativa->'medida', '{}'::jsonb);
  lst := coalesce(m->'observacoes', '[]'::jsonb);
  if p_idx < 0 or p_idx >= jsonb_array_length(lst) then raise exception 'Observação não encontrada'; end if;
  o := lst->p_idx;
  if coalesce(o->>'status', 'pendente') <> 'pendente' then raise exception 'Esta observação já foi decidida'; end if;
  t := btrim(coalesce(o->>'texto', ''));
  o := o || jsonb_strip_nulls(jsonb_build_object('status', case when p_ok then 'aprovada' else 'recusada' end,
         'decididoPor', quem, 'decididoEm', to_jsonb(now()), 'motivo', nullif(mot, '')));
  lst := jsonb_set(lst, array[p_idx::text], o);
  update public.chamados set tratativa = jsonb_set(coalesce(tratativa, '{}'::jsonb), '{medida}', m || jsonb_build_object('observacoes', lst)) where id = p_id;

  if p_ok then
    perform public._reg(p_id, '✅ Observação liberada para quem vai medir por ' || quem || ': ' || t);
    if c.medidor_id is not null then
      perform public._notificar(array[c.medidor_id], '📝 Observação na medida — ' || c.cliente, t, p_id, 'medobs:' || p_id || ':' || p_idx);
    end if;
  else
    perform public._reg(p_id, '🚫 Observação recusada por ' || quem || case when mot <> '' then ' — ' || mot else '' end || ' (' || t || ')');
  end if;
  return jsonb_build_object('ok', true, 'status', o->>'status');
end $$;

-- ---------------------------------------------------------------- quem mede confirma que leu
create or replace function public.medida_obs_lida(p_id text, p_idx int)
returns void language plpgsql security definer set search_path to '' as $$
declare c public.chamados := public._medida(p_id); quem text := public._nome(auth.uid());
        m jsonb; lst jsonb; o jsonb;
begin
  if not (coalesce(c.medidor_id = auth.uid(), false) or public.eh_sup_medidas()) then raise exception 'Só quem está medindo marca a observação como lida'; end if;
  m := coalesce(c.tratativa->'medida', '{}'::jsonb);
  lst := coalesce(m->'observacoes', '[]'::jsonb);
  if p_idx < 0 or p_idx >= jsonb_array_length(lst) then raise exception 'Observação não encontrada'; end if;
  o := lst->p_idx;
  if coalesce(o->>'status', '') <> 'aprovada' then raise exception 'Esta observação ainda não foi liberada'; end if;
  if nullif(o->>'lidoEm', '') is not null then return; end if;
  lst := jsonb_set(lst, array[p_idx::text], o || jsonb_build_object('lidoPor', quem, 'lidoEm', to_jsonb(now())));
  update public.chamados set tratativa = jsonb_set(coalesce(tratativa, '{}'::jsonb), '{medida}', m || jsonb_build_object('observacoes', lst)) where id = p_id;
  perform public._reg(p_id, '👀 Observação lida por ' || quem || ': ' || btrim(coalesce(o->>'texto', '')));
end $$;

revoke all on function public.medida_obs_add(text, text) from public, anon;
revoke all on function public.medida_obs_decidir(text, int, boolean, text) from public, anon;
revoke all on function public.medida_obs_lida(text, int) from public, anon;
grant execute on function public.medida_obs_add(text, text) to authenticated, service_role;
grant execute on function public.medida_obs_decidir(text, int, boolean, text) to authenticated, service_role;
grant execute on function public.medida_obs_lida(text, int) to authenticated, service_role;
