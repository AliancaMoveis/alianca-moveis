-- Confirmação de vendas: valores e situação ATUAIS do Exact, para a tela dizer "conferido" sem abrir o Tático.

-- 1) O relatório do Exact não traz as canceladas: a venda some dele e a cópia daqui ficava "Efetivada" para sempre (ex.: 1328970).
--    visto_em = última leitura em que a venda veio. era_promissoria = já foi "Reserva com Promissória" antes de ser efetivada.
alter table public.exact_vendas_rel add column if not exists visto_em timestamptz, add column if not exists era_promissoria boolean not null default false;

CREATE OR REPLACE FUNCTION public._exact_vendas_rel_aplicar(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb; n_novo int := 0; n_at int := 0; num text; ds date; novo boolean;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]'::jsonb)) loop
    num := regexp_replace(coalesce(r->>'ID', ''), '\D', '', 'g');
    if num = '' then continue; end if;
    ds := case when (r->>'DataSituação') ~ '^\d{2}/\d{2}/\d{4}' then to_date(substr(r->>'DataSituação', 1, 10), 'DD/MM/YYYY') end;
    novo := null;
    insert into public.exact_vendas_rel as t (numero, linha, data_situacao, incluido_por)
    values (num, r, ds, coalesce(r->>'Incluído por', ''))
    on conflict (numero) do update set linha = excluded.linha, data_situacao = excluded.data_situacao, incluido_por = excluded.incluido_por, atualizado_em = now(),
        era_promissoria = t.era_promissoria or coalesce(t.linha->>'SituaçãoVenda', '') ~* 'promiss'
      where t.linha is distinct from excluded.linha
    returning (xmax = 0) into novo;
    if novo is true then n_novo := n_novo + 1; elsif novo is false then n_at := n_at + 1; end if;
  end loop;
  update public.exact_vendas_rel set visto_em = now()
   where numero in (select regexp_replace(coalesce(x->>'ID', ''), '\D', '', 'g') from jsonb_array_elements(coalesce(p, '[]'::jsonb)) x);
  perform public._venda_conf_sync_relatorio(null);
  return jsonb_build_object('novos', n_novo, 'atualizados', n_at);
end $function$;

-- 2) Só leitura. rec = recebido do relatório (sem frete); rev = Total Revertido da tela 162 do Tático, com frete (repete o total em
--    cada item: max, não soma); vista = veio na última leitura completa (null = ainda não houve uma depois desta mudança);
--    irmas = as outras vendas do mesmo CPF/CNPJ, para achar a entrada e a promissória.
create or replace function public.venda_conf_valores() returns jsonb
language sql stable security definer set search_path to '' as $$
  with leitura as (  -- a leitura completa vai do começo do mês passado até hoje (a outra, automática, é só de 15 dias)
    select (select max(l.em) from public.exact_log l where l.tipo = 'vendas' and l.ok and l.em > now() - interval '7 days'
              and substring(l.detalhe from '"de":"([0-9-]{10})"')::date <= current_date - 28) ult,
           (select min(visto_em) from public.exact_vendas_rel) prim
  ), base as materialized (
    select r.numero, nullif(regexp_replace(coalesce(r.linha->>'CPFCNPJCli', ''), '\D', '', 'g'), '') doc,
           jsonb_build_object('n', r.numero, 'rec', nullif(r.linha->>'ValorTotaRecebido', '')::numeric, 'rev', i.rev, 'sit', r.linha->>'SituaçãoVenda',
             'data', case when r.linha->>'IncluidaEm' ~ '^\d{2}/\d{2}/\d{4}' then to_date(left(r.linha->>'IncluidaEm', 10), 'DD/MM/YYYY') end,
             'era', r.era_promissoria,
             'vista', case when l.ult > l.prim then coalesce(r.visto_em >= l.ult - interval '10 minutes', false) end) j
      from public.exact_vendas_rel r cross join leitura l
      left join (select venda, max(valor_revertido) rev from public.exact_venda_item group by venda) i on i.venda = r.numero
     where public.eh_gestao()
  ), pend as (select b.* from base b where b.numero in (select v.numero from public.venda_confirmacao v where v.status = 'pendente'
                 union select i.numero from public.venda_itens i where i.status = 'registrada')),
  irmas as (select p.numero, jsonb_agg(o.j order by o.j->>'data', o.numero) l from pend p join base o on o.doc = p.doc and o.numero <> p.numero where length(p.doc) >= 11 group by p.numero)
  select coalesce(jsonb_object_agg(p.numero, p.j || jsonb_build_object('irmas', coalesce(i.l, '[]'::jsonb))), '{}'::jsonb)
    from pend p left join irmas i on i.numero = p.numero $$;
revoke all on function public.venda_conf_valores() from public, anon;
grant execute on function public.venda_conf_valores() to authenticated;

-- 3) A trava VALOR comparava só com o recebido do relatório, que não traz o frete: a 1331933 (Total Revertido 6.000,00, recebido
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

-- 4) Vendas e transferências: lançamento do vendedor ainda a confirmar vira entrada efetivada + promissória, ou 100% promissória.
create or replace function public.venda_item_promissoria(p_item uuid, p_total numeric, p_entrada numeric) returns text
language plpgsql security definer set search_path to '' as $$
declare i public.venda_itens; tot numeric := round(coalesce(p_total, 0), 2); ent numeric := round(coalesce(p_entrada, 0), 2); cid text;
begin
  if not public.eh_gestao() or public._dono_so_olha() then raise exception 'Só a Gestão valida a venda'; end if;
  select chamado_id into cid from public.venda_itens where id = p_item;
  if cid is null then raise exception 'Lançamento não encontrado, atualize a tela'; end if;
  perform 1 from public.vendas where chamado_id = cid for update; -- mesma ordem de trava de decidir_itens_venda
  select * into i from public.venda_itens where id = p_item for update;
  if not found or i.status <> 'registrada' or i.tipo not in ('pago', 'promissoria') then raise exception 'Este lançamento já foi decidido, atualize a tela'; end if;
  if tot <= 0 then raise exception 'Informe o valor total da venda'; end if;
  if ent < 0 or ent >= tot then raise exception 'A entrada tem que ser menor que o total. Sem promissória, use Validar'; end if;
  update public.venda_itens set tipo = case when ent > 0 then 'pago' else 'promissoria' end, valor = case when ent > 0 then ent else tot end,
         vencimento = case when ent > 0 then null else vencimento end, status = 'efetivada', decidido_por = auth.uid(), decidido_em = now() where id = i.id;
  if ent > 0 then
    insert into public.venda_itens (chamado_id, tipo, numero, valor, data_venda, vencimento, status, registrado_por, decidido_por, decidido_em)
    values (cid, 'promissoria', i.numero, tot - ent, i.data_venda, i.vencimento, 'efetivada', auth.uid(), auth.uid(), now());
  end if;
  perform public._recalc_venda(cid);
  perform public._reg(cid, '💳 Venda ' || i.numero || case when ent > 0 then ': entrada ' || public._moeda(ent) || ' + promissória ' || public._moeda(tot - ent) else ': 100% promissória ' || public._moeda(tot) end || ' — ' || public._nome(auth.uid()));
  return case when ent > 0 then 'entrada + promissória' else '100% promissória' end;
end $$;
revoke all on function public.venda_item_promissoria(uuid, numeric, numeric) from public, anon;
grant execute on function public.venda_item_promissoria(uuid, numeric, numeric) to authenticated;
