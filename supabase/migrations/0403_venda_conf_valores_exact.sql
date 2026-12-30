-- Confirmação de vendas: valores ATUAIS do Exact das vendas pendentes, para a tela dizer "conferido" sem abrir o Tático.
-- Só leitura. rec = recebido no relatório de vendas; rev = revertido dos itens (repete o total em cada linha: max, não soma).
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
