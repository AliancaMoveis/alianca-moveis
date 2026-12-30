-- Confirmação de vendas: valores ATUAIS do Exact das vendas pendentes, para a tela dizer "conferido" sem abrir o Tático.
-- Só leitura. rec = recebido no relatório de vendas; rev = Total Revertido da tela 162 do Tático, com frete (repete o total em cada item: max, não soma).
create or replace function public.venda_conf_valores() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(v.numero, jsonb_build_object(
           'rec', nullif(r.linha->>'ValorTotaRecebido', '')::numeric,
           'rev', (select max(i.valor_revertido) from public.exact_venda_item i where i.venda = v.numero),
           'sit', r.linha->>'SituaçãoVenda')), '{}'::jsonb)
    from public.venda_confirmacao v join public.exact_vendas_rel r on r.numero = v.numero
   where v.status = 'pendente' and public.eh_gestao() $$;
revoke all on function public.venda_conf_valores() from public, anon;
grant execute on function public.venda_conf_valores() to authenticated;

-- A trava VALOR comparava só com o recebido do relatório, que não traz o frete: a 1331933 (Total Revertido 6.000,00, recebido
-- 5.940,00) seria recusada com o valor certo. Agora vale o maior entre os dois. O resto da função é igual ao que estava no ar.
CREATE OR REPLACE FUNCTION public._venda_conf_riscos(r venda_confirmacao)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select array_remove(array[
    case when r.incluido_por ~* '^\s*checklist' or exists (select 1 from public.exact_venda_checklist x where x.numero = r.numero)
      then 'CHECKLIST: venda incluída pelo checklist (' || coalesce(nullif(r.incluido_por,''), 'pedido da fábrica') || ') — não é venda, não paga comissão' end,
    case when r.ex_situacao ~* 'promiss' then 'PROMISSORIA: no Exact está "' || r.ex_situacao || '" — use 💳 Promissória para registrar o que ainda não foi pago' end,
    case when r.ex_situacao ~* 'aguard' then 'AGUARDANDO: no Exact está "' || r.ex_situacao || '" — a venda ainda não foi efetivada no caixa' end,
    case when r.ex_total is not null and r.ex_recebido is not null and r.ex_desc is not null and r.ex_total - r.ex_desc - r.ex_recebido > 0.5
      then 'FALTA: faltam ' || public._moeda(r.ex_total - r.ex_desc - r.ex_recebido) || ' a receber no Exact — se for promissória, use 💳 Promissória' end,
    case when r.ex_recebido is not null and r.valor > greatest(r.ex_recebido, (select max(i.valor_revertido) from public.exact_venda_item i where i.venda = r.numero)) + 0.5
      then 'VALOR: o valor a validar (' || public._moeda(r.valor) || ') é maior que o do Exact (' || public._moeda(greatest(r.ex_recebido, (select max(i.valor_revertido) from public.exact_venda_item i where i.venda = r.numero))) || ')' end,
    case when r.ex_recebido is null then 'SEMREL: venda sem o relatório do Exact — confira valor e situação' end
  ], null) $function$;
