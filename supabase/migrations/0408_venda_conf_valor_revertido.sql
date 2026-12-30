-- Confirmação de vendas: o valor da fila já é o Total Revertido da tela 162 (com frete), não o recebido do relatório (sem frete).
-- Vale para as novas e para as pendentes cujos itens chegam depois. Só sobe: revertido menor, zero ou ausente fica como estava, a Gestão decide.
-- Valor mudado na mão (valor <> valor_exact) não é tocado, nem venda já decidida.
create or replace function public._venda_conf_sync_relatorio(p_numero text default null)
returns integer language plpgsql security definer set search_path to '' as $function$
declare n integer;
begin
  with novo as (
    select r.numero, r.linha, r.data_situacao, r.incluido_por, q.rec,
           round(case when q.rec > 0 then greatest(q.rec, coalesce(q.rev, 0)) end, 2) v
      from public.exact_vendas_rel r
      join public.venda_confirmacao c on c.numero = r.numero and c.status = 'pendente'
      cross join lateral (select nullif(r.linha->>'ValorTotaRecebido','')::numeric rec, (select max(i.valor_revertido) from public.exact_venda_item i where i.venda = r.numero) rev) q
     where p_numero is null or r.numero = p_numero)
  update public.venda_confirmacao vc set
    data = r.data_situacao,
    ex_situacao = coalesce(nullif(r.linha->>'SituaçãoVenda',''), vc.ex_situacao),
    ex_total = coalesce(nullif(r.linha->>'ValorTotal','')::numeric, vc.ex_total),
    ex_desc = coalesce(nullif(r.linha->>'ValorDesc','')::numeric, vc.ex_desc),
    ex_recebido = coalesce(r.rec, vc.ex_recebido),
    incluido_por = coalesce(nullif(r.incluido_por,''), vc.incluido_por),
    ex_vendedor = coalesce(nullif(r.linha->>'Vendedor',''), vc.ex_vendedor),
    valor = case when vc.valor = vc.valor_exact then coalesce(r.v, vc.valor) else vc.valor end,
    valor_exact = coalesce(r.v, vc.valor_exact)
  from novo r
  where r.numero = vc.numero and vc.status = 'pendente'
    and (vc.data is distinct from r.data_situacao or vc.ex_situacao is distinct from coalesce(nullif(r.linha->>'SituaçãoVenda',''), vc.ex_situacao)
         or vc.incluido_por is distinct from coalesce(nullif(r.incluido_por,''), vc.incluido_por)
         or vc.ex_desc is distinct from coalesce(nullif(r.linha->>'ValorDesc','')::numeric, vc.ex_desc)
         or vc.ex_recebido is distinct from coalesce(r.rec, vc.ex_recebido)
         or vc.valor_exact is distinct from coalesce(r.v, vc.valor_exact));
  get diagnostics n = row_count;
  return n;
end $function$;

-- chama a regra também quando os itens do Exact chegam e quando a venda entra na fila; o resto dessas funções não muda
do $do$
declare d text; x record;
begin
  for x in select * from (values
    ('public._exact_venda_itens_aplicar(jsonb)', E'  return jsonb_build_object(''linhas'', n,', E'  perform public._venda_conf_sync_relatorio(null);\n  return jsonb_build_object(''linhas'', n,'),
    ('public.venda_conf_enviar(jsonb)', 'n := n + k;', E'n := n + k;\n    if k > 0 then perform public._venda_conf_sync_relatorio(num); end if;'),
    ('public.venda_conf_das_medidas()', E'get diagnostics n = row_count;\n', E'get diagnostics n = row_count;\n  if n > 0 then perform public._venda_conf_sync_relatorio(null); end if;\n')) t(f, de, para) loop
    d := pg_get_functiondef(x.f::regprocedure);
    if position('_venda_conf_sync_relatorio' in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, x.de, ''))) <> length(x.de) then raise exception 'trecho não encontrado em %', x.f; end if;
    execute replace(d, x.de, x.para);
  end loop;
end $do$;

select public._venda_conf_sync_relatorio(null);
