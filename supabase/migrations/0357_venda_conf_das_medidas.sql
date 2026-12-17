-- 17/12/2026 — Confirmação de vendas: vendas achadas pelas MEDIDAS entram sozinhas para validar.
-- Regra (Bruno): se a medida de uma venda é de um cliente que o consultor VISITOU ANTES da venda, a venda é do consultor
-- e tem que aparecer na Confirmação de vendas — sem depender do cruzamento por telefone/nome do Encontrar vendas.
-- Fica de fora: venda que o checklist incluiu (pedido da fábrica, não paga comissão), venda já efetivada no 360, já na
-- confirmação, visita DEPOIS da venda (aí a medida é pós-venda) e números de teste.
-- Valor: o recebido no relatório do Exact (o que vale para comissão); sem relatório, o revertido dos itens da venda.
-- A data da venda na validação vira a data em que a Gestão valida (regra de 18/11: entra no mês em que é aprovada).
create or replace function public.venda_conf_das_medidas() returns integer
language plpgsql security definer set search_path to '' as $$
declare n int := 0;
begin
  if auth.uid() is not null and not public.eh_gestao() then raise exception 'Só a Gestão'; end if;
  with med as (
    select m.id mid, btrim(m.pedido) venda, m.telefone, m.data_venda,
      coalesce(nullif(m.tratativa->'medida'->>'visita360',''), nullif(m.tratativa->'medida'->>'ja360','')) vis_id
    from public.chamados m where m.tipo = 'medidas' and coalesce(btrim(m.pedido),'') ~ '^\d{7,8}$'),
  lig as (
    select distinct on (med.venda) med.venda, med.mid, coalesce(v1.id, v2.id) visita, coalesce(v1.consultor_id, v2.consultor_id) consultor,
      coalesce(v1.data_visita::date, (v1.criado_em at time zone 'America/Sao_Paulo')::date, v2.data_visita::date, (v2.criado_em at time zone 'America/Sao_Paulo')::date) quando, med.data_venda
    from med
    left join public.chamados v1 on v1.id = med.vis_id and v1.tipo = 'visita_consultor'
    left join lateral (select v.* from public.chamados v where v.tipo = 'visita_consultor' and v1.id is null
        and length(regexp_replace(coalesce(med.telefone,''),'\D','','g')) >= 8
        and right(regexp_replace(coalesce(v.telefone,''),'\D','','g'), 8) = right(regexp_replace(med.telefone,'\D','','g'), 8)
        order by v.criado_em limit 1) v2 on true
    order by med.venda, (v1.id is null), med.mid),
  dados as (
    select l.*, r.linha, r.incluido_por, r.data_situacao,
      (select min(i.data_venda)::date from public.exact_venda_item i where i.venda = l.venda) dv_item,
      (select max(i.valor_revertido) from public.exact_venda_item i where i.venda = l.venda) revertido,
      (select max(i.cliente) from public.exact_venda_item i where i.venda = l.venda) icli,
      (select max(i.vendedor) from public.exact_venda_item i where i.venda = l.venda) ivend
    from lig l left join public.exact_vendas_rel r on r.numero = l.venda
    where l.visita is not null and l.consultor is not null),
  ok as (
    select d.*, coalesce(d.data_situacao, d.dv_item, d.data_venda::date) dvenda,
      round(coalesce(nullif(d.linha->>'ValorTotaRecebido','')::numeric, d.revertido, 0), 2) valor
    from dados d
    where coalesce(d.incluido_por, '') !~* '^\s*checklist'
      and not exists (select 1 from public.exact_venda_checklist x where x.numero = d.venda)
      and not exists (select 1 from public.venda_confirmacao vc where vc.numero = d.venda)
      and not exists (select 1 from public.venda_itens vi where vi.numero = d.venda and vi.status = 'efetivada' and vi.tipo <> 'pagamento'))
  insert into public.venda_confirmacao (numero, fonte, tipo, chamado_id, cands, cliente_ref, consultor_id, consultor_nome, mv, ex_cliente, ex_tel1, ex_tel2, ex_end, ex_idpessoa,
    ex_vendedor, vendedor_id, ex_situacao, valor, valor_exact, data, como, motivo, ex_total, ex_recebido, incluido_por)
  select o.venda, '360', 'consultor', o.visita, '[]'::jsonb, coalesce(v.cliente, ''), o.consultor, coalesce(public._nome(o.consultor), ''), '{}'::jsonb,
    coalesce(o.linha->>'Cliente', o.icli, ''), coalesce(o.linha->>'ClienteTel1', ''), coalesce(o.linha->>'ClienteTel2', ''), coalesce(o.linha->>'Orçamento', ''), coalesce(o.linha->>'IDPessoaCli', ''),
    coalesce(o.linha->>'Vendedor', o.ivend, ''), null, coalesce(o.linha->>'SituaçãoVenda', 'sem relatório do Exact — valor dos itens'),
    o.valor, o.valor, o.dvenda, 'medida',
    'Encontrada nas medidas: medida ' || o.mid || ' desta venda; ' || coalesce(public._nome(o.consultor), 'consultor') || ' visitou o cliente em ' || to_char(o.quando, 'DD/MM/YYYY') || ' (antes da venda)'
      || coalesce(' · já existe venda no nome: ' || (select string_agg(distinct vi.numero, ', ') from public.venda_itens vi where vi.chamado_id = o.visita and vi.status = 'efetivada' and vi.tipo <> 'pagamento'), ''),
    nullif(o.linha->>'ValorTotal','')::numeric, nullif(o.linha->>'ValorTotaRecebido','')::numeric, coalesce(o.incluido_por, '')
  from ok o join public.chamados v on v.id = o.visita
  where o.valor > 0 and o.dvenda is not null and o.quando <= o.dvenda
  on conflict (numero) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.venda_conf_das_medidas() from public, anon;
grant execute on function public.venda_conf_das_medidas() to authenticated;

-- sem rotina agendada: a tela Confirmação de vendas chama esta função ao abrir (só a Gestão abre)
