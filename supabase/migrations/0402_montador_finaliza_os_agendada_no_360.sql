-- App do montador: "Sem acesso ao agendamento da montagem" ao tocar em Finalizar (O.S. 768126, 29/12/2026).
-- Finalizar marca o agendamento como "realizado"; o gatilho chamava mt_exact_enviar, que só aceita quem
-- agenda (pode_mt_agendar), e a finalização inteira era desfeita. Pegava toda O.S. agendada pelo 360.
-- Em "realizado" não há agenda para enviar (_mt_exact_plano já pula): quem avisa o Exact é o "concluir".
CREATE OR REPLACE FUNCTION public._mt_agendamento_exact_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.etapa is distinct from 'realizado' and public._mt_exact_liberado(new.os_id) then perform public.mt_exact_enviar(new.os_id); end if;
  return new;
end $function$;
