-- 28/12/2026 — a venda entra no CICLO (dia 29 ao dia 28) em que é aprovada, não no mês do calendário.
-- Antes: data de mês anterior ao da aprovação virava dia 1º do mês da aprovação. Isso deixava a venda aprovada em 29–31
-- cair num ciclo já fechado. Agora, para aprovações a partir de 29/12/2026: data de conta = maior entre a data da venda
-- e o início (dia 29) do ciclo em que ela foi aprovada. Aprovações até 28/12/2026 seguem a regra antiga (ciclos já pagos não mudam).
create or replace function public._comp_item(p_d date, p_dec timestamp with time zone, p_reg timestamp with time zone)
 returns date language sql stable set search_path to '' as $$
  select case
    when b < date '2026-12-29' then
      case when date_trunc('month', dd) < date_trunc('month', b) then date_trunc('month', b)::date else dd end
    else greatest(dd, case when extract(day from b) >= 29 then date_trunc('month', b)::date + 28
                           else (date_trunc('month', b) - interval '1 month')::date + 28 end)
  end
  from (select coalesce(p_d, (p_reg at time zone 'America/Sao_Paulo')::date) dd,
               (coalesce(p_dec, p_reg) at time zone 'America/Sao_Paulo')::date b) x;
$$;
