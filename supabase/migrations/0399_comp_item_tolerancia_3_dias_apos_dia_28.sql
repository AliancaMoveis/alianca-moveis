-- (já aplicada no banco em 29/12/2026 como comp_item_tolerancia_3_dias_apos_dia_28; na tela: competenciaItem em src/lib/regras.ts)
-- 29/12/2026 (pedido do Bruno): venda com data dentro do ciclo (29 a 28), aprovada ate 3 dias depois do dia 28
-- (29, 30, 31), conta no ciclo da venda. Venda com data de 29 em diante continua no ciclo seguinte.
-- Unica mudanca: o inicio do ciclo e calculado com a data da aprovacao menos 3 dias.
CREATE OR REPLACE FUNCTION public._comp_item(p_d date, p_dec timestamp with time zone, p_reg timestamp with time zone)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case
    when b < date '2026-12-29' then
      case when date_trunc('month', dd) < date_trunc('month', b) then date_trunc('month', b)::date else dd end
    else greatest(dd, case when extract(day from b - 3) >= 29 then date_trunc('month', b - 3)::date + 28
                           else (date_trunc('month', b - 3) - interval '1 month')::date + 28 end)
  end
  from (select coalesce(p_d, (p_reg at time zone 'America/Sao_Paulo')::date) dd,
               (coalesce(p_dec, p_reg) at time zone 'America/Sao_Paulo')::date b) x;
$function$;
