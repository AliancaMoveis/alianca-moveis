-- Agendar a vinda à loja passa a fechar a visita junto.
--
-- Quem agenda a loja visitou: na prática não existe agendar sem ter ido. Mas a função só
-- gravava a data da loja, e marcar a visita era um passo separado na tela do celular que
-- ninguém era obrigado a fazer antes. Resultado em 30/11/2026: 300 clientes com loja agendada
-- e visita eternamente pendente — poluindo a agenda do consultor e, pior, sem pagar a visita a
-- ele, porque o pagamento exige 'realizada' E data_loja (ver visitasPagas em regras.ts).
--
-- Só marca quando ainda não está marcada: quem já registrou a visita na mão mantém a data, o
-- autor e a observação originais. Fica o sinal visitaRealizadaAuto para separar das manuais.
--
-- Os 300 do passado NÃO são tocados aqui: viraria pagamento retroativo em massa e pode haver
-- caso legítimo no meio (cliente que foi direto à loja). Isso é decisão da gestão, caso a caso.
create or replace function public.agendar_loja(p_id text, p_data_loja timestamp without time zone, p_medidas text, p_obs text, p_quer_projeto text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  c public.chamados := public._chamado(p_id, true);
  qp text := nullif(btrim(coalesce(p_quer_projeto,'')), '');
  ja boolean := coalesce((c.tratativa->>'realizada')::boolean, false);
  eu text := public._nome(auth.uid());
begin
  if not public.tipo_presale(c.tipo) or c.setor_destino <> 'consultor_externo' then
    raise exception 'Ação não disponível nesta etapa';
  end if;
  if p_data_loja is null then raise exception 'Informe a data e o horário da vinda à loja'; end if;
  if qp is not null and qp not in ('sim','nao') then raise exception 'Informe se o cliente quer projeto pronto'; end if;

  update public.chamados set
    tratativa = c.tratativa || jsonb_build_object('medidas', btrim(coalesce(p_medidas,'')), 'obs', btrim(coalesce(p_obs,'')))
      || case when qp is not null then jsonb_build_object('querProjeto', qp) else '{}'::jsonb end
      -- a visita fecha junto com o agendamento da loja
      || case when ja then '{}'::jsonb else jsonb_build_object(
           'realizada', true,
           'visitaRealizadaEm', now(),
           'visitaRealizadaPor', eu,
           'visitaRealizadaPorId', auth.uid(),
           'visitaRealizadaAuto', true,
           'visitaRealizadaObs', 'fechada junto com o agendamento da vinda à loja') end,
    data_loja = p_data_loja, setor_destino = 'suporte_consultores', status = 'respondida', status_cliente = 'agendado_loja'
  where id = p_id;

  perform public._reg(p_id, 'Vinda à loja agendada para ' || to_char(p_data_loja, 'DD/MM/YYYY "às" HH24:MI')
    || case qp when 'sim' then ' · cliente QUER projeto pronto' when 'nao' then ' · cliente não quer projeto pronto' else '' end
    || ' — encaminhado ao Suporte Consultores para definir o vendedor');
  if not ja then
    perform public._reg(p_id, '✅ VISITA REALIZADA — marcada automaticamente ao agendar a vinda à loja (consultor '
      || coalesce(public._nome(c.consultor_id), '—') || ', por ' || eu || ')');
  end if;
end $function$;
