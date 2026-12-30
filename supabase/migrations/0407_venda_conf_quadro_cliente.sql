-- Confirmação de vendas: quadro do cliente igual à tela 162 (todas as vendas do CPF, vendedor e o que já está no 360).
-- Só leitura. O documento sai só para a Gestão (a base é vazia para os outros perfis).
-- pago/prom = efetivado no 360 com este número; reg = lançado na ficha, a confirmar; canc = lançamento cancelado; fila = situação na Confirmação.
-- p_numeros = também estas vendas, já decididas (abas Validadas, Negadas e Todas).
drop function if exists public.venda_conf_valores();
create function public.venda_conf_valores(p_numeros text[] default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  with leitura as (  -- a leitura completa vai do começo do mês passado até hoje (a outra, automática, é só de 15 dias)
    select (select max(l.em) from public.exact_log l where l.tipo = 'vendas' and l.ok and l.em > now() - interval '7 days'
              and substring(l.detalhe from '"de":"([0-9-]{10})"')::date <= current_date - 28) ult,
           (select min(visto_em) from public.exact_vendas_rel) prim
  ), item as (  -- o que já está lançado no 360 com o mesmo número; repetido em duas fichas não soma
    select numero, max(pago) pago, max(prom) prom, max(reg) reg, bool_or(canc) canc from (
      select numero, chamado_id, sum(valor) filter (where status = 'efetivada' and tipo = 'pago') pago, sum(valor) filter (where status = 'efetivada' and tipo = 'promissoria') prom,
             sum(valor) filter (where status = 'registrada') reg, bool_or(status = 'cancelada') canc
        from public.venda_itens where tipo <> 'pagamento' and coalesce(numero, '') <> '' group by numero, chamado_id) q group by numero
  ), base as materialized (
    select r.numero, nullif(regexp_replace(coalesce(r.linha->>'CPFCNPJCli', ''), '\D', '', 'g'), '') doc,
           jsonb_build_object('n', r.numero, 'rec', nullif(r.linha->>'ValorTotaRecebido', '')::numeric, 'rev', i.rev, 'sit', r.linha->>'SituaçãoVenda',
             'data', case when r.linha->>'IncluidaEm' ~ '^\d{2}/\d{2}/\d{4}' then to_date(left(r.linha->>'IncluidaEm', 10), 'DD/MM/YYYY') end,
             'era', r.era_promissoria, 'vend', nullif(trim(r.linha->>'Vendedor'), ''),
             'pago', t.pago, 'prom', t.prom, 'reg', t.reg, 'canc', t.canc, 'fila', c.status,
             'vista', case when l.ult > l.prim then coalesce(r.visto_em >= l.ult - interval '10 minutes', false) end) j
      from public.exact_vendas_rel r cross join leitura l
      left join (select venda, max(valor_revertido) rev from public.exact_venda_item group by venda) i on i.venda = r.numero
      left join item t on t.numero = r.numero
      left join public.venda_confirmacao c on c.numero = r.numero
     where public.eh_gestao()
  ), pend as (select b.* from base b where b.numero in (select v.numero from public.venda_confirmacao v where v.status = 'pendente'
                 union select i.numero from public.venda_itens i where i.status = 'registrada'
                 union select unnest(p_numeros))),
  irmas as (select p.numero, jsonb_agg(o.j order by o.j->>'data', o.numero) l from pend p join base o on o.doc = p.doc and o.numero <> p.numero where length(p.doc) >= 11 group by p.numero)
  select coalesce(jsonb_object_agg(p.numero, p.j || jsonb_build_object('doc', p.doc, 'irmas', coalesce(i.l, '[]'::jsonb))), '{}'::jsonb)
    from pend p left join irmas i on i.numero = p.numero $$;
revoke all on function public.venda_conf_valores(text[]) from public, anon;
grant execute on function public.venda_conf_valores(text[]) to authenticated;
