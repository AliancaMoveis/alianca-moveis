-- 17/12/2026 — Confirmação de vendas: travas para não pagar comissão errada.
-- Pedido do Bruno: venda que subiu do checklist não vale (não paga comissão); venda de promissória não pode ser
-- paga como se o dinheiro tivesse entrado (a Regina, do caixa, barrou casos assim em novembro).
-- 1) guarda o desconto do Exact (ValorDesc) para saber quanto de fato falta receber: total − desconto − recebido;
-- 2) "Validar" recusa, com um código que a tela entende, os casos de risco — a Gestão pode confirmar e forçar.
alter table public.venda_confirmacao add column if not exists ex_desc numeric;
update public.venda_confirmacao vc set ex_desc = nullif(r.linha->>'ValorDesc','')::numeric
  from public.exact_vendas_rel r where r.numero = vc.numero and vc.ex_desc is distinct from nullif(r.linha->>'ValorDesc','')::numeric;

create or replace function public._venda_conf_sync_relatorio(p_numero text default null) returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  update public.venda_confirmacao vc set
    data = r.data_situacao,
    ex_situacao = coalesce(nullif(r.linha->>'SituaçãoVenda',''), vc.ex_situacao),
    ex_total = coalesce(nullif(r.linha->>'ValorTotal','')::numeric, vc.ex_total),
    ex_desc = coalesce(nullif(r.linha->>'ValorDesc','')::numeric, vc.ex_desc),
    ex_recebido = coalesce(nullif(r.linha->>'ValorTotaRecebido','')::numeric, vc.ex_recebido),
    incluido_por = coalesce(nullif(r.incluido_por,''), vc.incluido_por),
    ex_vendedor = coalesce(nullif(r.linha->>'Vendedor',''), vc.ex_vendedor),
    -- o valor só acompanha o Exact se ninguém o corrigiu à mão
    valor = case when vc.valor = vc.valor_exact and coalesce(nullif(r.linha->>'ValorTotaRecebido','')::numeric, 0) > 0 then round((r.linha->>'ValorTotaRecebido')::numeric, 2) else vc.valor end,
    valor_exact = case when coalesce(nullif(r.linha->>'ValorTotaRecebido','')::numeric, 0) > 0 then round((r.linha->>'ValorTotaRecebido')::numeric, 2) else vc.valor_exact end
  from public.exact_vendas_rel r
  where r.numero = vc.numero and vc.status = 'pendente' and (p_numero is null or vc.numero = p_numero)
    and (vc.data is distinct from r.data_situacao or vc.ex_situacao is distinct from coalesce(nullif(r.linha->>'SituaçãoVenda',''), vc.ex_situacao)
         or vc.incluido_por is distinct from coalesce(nullif(r.incluido_por,''), vc.incluido_por)
         or vc.ex_desc is distinct from coalesce(nullif(r.linha->>'ValorDesc','')::numeric, vc.ex_desc)
         or vc.valor_exact is distinct from round(coalesce(nullif(r.linha->>'ValorTotaRecebido','')::numeric, vc.valor_exact), 2));
  get diagnostics n = row_count;
  return n;
end $$;

-- riscos de uma venda pendente (o que a tela mostra e o que o Validar recusa sem confirmação)
create or replace function public._venda_conf_riscos(r public.venda_confirmacao) returns text[]
language sql stable security definer set search_path to '' as $$
  select array_remove(array[
    case when r.incluido_por ~* '^\s*checklist' or exists (select 1 from public.exact_venda_checklist x where x.numero = r.numero)
      then 'CHECKLIST: venda incluída pelo checklist (' || coalesce(nullif(r.incluido_por,''), 'pedido da fábrica') || ') — não é venda, não paga comissão' end,
    case when r.ex_situacao ~* 'promiss' then 'PROMISSORIA: no Exact está "' || r.ex_situacao || '" — use 💳 Promissória para registrar o que ainda não foi pago' end,
    case when r.ex_situacao ~* 'aguard' then 'AGUARDANDO: no Exact está "' || r.ex_situacao || '" — a venda ainda não foi efetivada no caixa' end,
    case when r.ex_total is not null and r.ex_recebido is not null and r.ex_desc is not null and r.ex_total - r.ex_desc - r.ex_recebido > 0.5
      then 'FALTA: faltam ' || public._moeda(r.ex_total - r.ex_desc - r.ex_recebido) || ' a receber no Exact — se for promissória, use 💳 Promissória' end,
    case when r.ex_recebido is not null and r.valor > r.ex_recebido + 0.5
      then 'VALOR: o valor a validar (' || public._moeda(r.valor) || ') é maior que o recebido no Exact (' || public._moeda(r.ex_recebido) || ')' end,
    case when r.ex_recebido is null then 'SEMREL: venda sem o relatório do Exact — confira valor e situação' end
  ], null) $$;

-- sem apagar a antiga: a versão de 2 argumentos passa a chamar a nova sem forçar (fim do arquivo)
create or replace function public.venda_conf_decidir(p_numero text, p_acao text, p_forcar boolean) returns text
language plpgsql security definer set search_path to '' as $$
declare r public.venda_confirmacao; cid text; tels text[]; nome text; tel text; res text := ''; rk text[];
begin
  if not public.eh_gestao() or public._dono_so_olha() then raise exception 'Só a Gestão confirma vendas'; end if;
  select * into r from public.venda_confirmacao where numero = p_numero for update;
  if not found then raise exception 'Venda % não está na confirmação', p_numero; end if;
  if p_acao = 'reabrir' then
    if r.status = 'validada' then raise exception 'Venda já validada — para desfazer, abra a ficha do cliente'; end if;
    if r.status = 'checklist' then perform public.exact_checklist_marcar(r.numero, r.chamado_id, '{}'::jsonb, true); end if;
    update public.venda_confirmacao set status = 'pendente', decidido_por = null, decidido_em = null where numero = p_numero;
    return 'reaberta';
  end if;
  if r.status <> 'pendente' then raise exception 'Venda % já foi decidida (%)', p_numero, r.status; end if;
  if p_acao = 'negar' then
    update public.venda_confirmacao set status = 'negada', decidido_por = auth.uid(), decidido_em = now() where numero = p_numero;
    return 'negada';
  elsif p_acao = 'checklist' then
    perform public.exact_checklist_marcar(r.numero, r.chamado_id, jsonb_build_object('cliente', r.ex_cliente, 'telefone', r.ex_tel1, 'valor', r.valor, 'data', coalesce(r.data::text,''), 'vendedor', r.ex_vendedor, 'situacao', r.ex_situacao));
    update public.venda_confirmacao set status = 'checklist', decidido_por = auth.uid(), decidido_em = now() where numero = p_numero;
    return 'checklist';
  elsif p_acao <> 'validar' then raise exception 'Ação inválida';
  end if;
  if r.valor <= 0 then raise exception 'Venda % sem valor', p_numero; end if;
  -- travas: checklist, promissória, aguardando aprovação, falta receber, valor acima do recebido
  rk := public._venda_conf_riscos(r);
  if cardinality(rk) > 0 and not coalesce(p_forcar, false) then raise exception 'RISCO|%', array_to_string(rk, '|'); end if;
  cid := r.chamado_id;
  if cid is null then
    -- cliente do Minha Visita que ainda não está no 360: procura pelo telefone; se não achar, cadastra no consultor
    tels := array(select right(regexp_replace(t,'\D','','g'), 8) from unnest(array[r.mv->>'telefone', r.ex_tel1, r.ex_tel2]) t where length(regexp_replace(coalesce(t,''),'\D','','g')) >= 8);
    select c.id into cid from public.chamados c where c.tipo = 'visita_consultor' and cardinality(tels) > 0
       and right(regexp_replace(c.telefone,'\D','','g'), 8) = any(tels) and (r.consultor_id is null or c.consultor_id = r.consultor_id)
     order by c.criado_em desc limit 1;
    if cid is null then
      if r.consultor_id is null then raise exception 'Venda %: escolha o consultor antes de validar (não achei o consultor do Minha Visita no 360)', p_numero; end if;
      nome := coalesce(nullif(btrim(r.mv->>'nome'),''), nullif(r.cliente_ref,''), r.ex_cliente);
      tel := coalesce(nullif(regexp_replace(coalesce(r.mv->>'telefone',''),'\D','','g'),''), regexp_replace(r.ex_tel1,'\D','','g'), '');
      perform set_config('alianca.sistema', '1', true);
      insert into public.chamados (tipo, setor_destino, status, status_cliente, sla_resposta, solicitante_id, solicitante_nome, solicitante_setor, cliente, telefone, endereco, motivo, consultor_id, atendente_id, data_visita, tratativa)
      values ('visita_consultor', 'atendente_cliente', 'concluida', 'vendido', now(), auth.uid(), 'Confirmação de vendas (Minha Visita)', 'Gestão', nome, tel,
              coalesce(nullif(r.mv->>'endereco',''), r.ex_end, ''), 'Venda encontrada no Exact × Minha Visita — cliente cadastrado na confirmação',
              r.consultor_id, r.vendedor_id, case when r.data is not null then r.data + time '10:00' end,
              jsonb_build_object('realizada', true, 'contatoIniciado', true, 'confirmacaoVendas', true))
      returning id into cid;
      perform set_config('alianca.sistema', '0', true);
      perform public._reg(cid, '📥 Cliente do Minha Visita cadastrado na confirmação de vendas (visita do consultor já realizada) — ' || public._nome(auth.uid()));
      res := 'cliente cadastrado ' || cid || '; ';
    end if;
  end if;
  res := res || public.exact_confirmar_venda(cid, r.numero, r.valor, case when r.motivo ~ 'Encontrada nas medidas' then (now() at time zone 'America/Sao_Paulo')::date else r.data end, r.ex_vendedor, 'Efetivada', r.vendedor_id);
  update public.venda_itens set valor = r.valor, status = 'efetivada', decidido_por = coalesce(decidido_por, auth.uid()), decidido_em = coalesce(decidido_em, now())
   where chamado_id = cid and numero = r.numero and tipo <> 'pagamento' and status <> 'cancelada' and (valor <> r.valor or status <> 'efetivada');
  perform public._recalc_venda(cid);
  if btrim(r.ex_cliente) <> '' then
    perform public.cliente_pagador_salvar(cid, r.numero, jsonb_build_object('nome', btrim(r.ex_cliente), 'telefone1', r.ex_tel1, 'telefone2', r.ex_tel2, 'endereco', r.ex_end, 'idTatico', r.ex_idpessoa));
  end if;
  if cardinality(rk) > 0 and coalesce(current_setting('alianca.prom', true), '') <> '1' then
    perform public._reg(cid, '⚠️ Venda ' || r.numero || ' validada mesmo com alerta: ' || array_to_string(rk, ' / ') || ' — ' || public._nome(auth.uid()));
  end if;
  update public.venda_confirmacao set status = 'validada', chamado_id = cid, decidido_por = auth.uid(), decidido_em = now(),
    obs = case when cardinality(rk) > 0 and coalesce(current_setting('alianca.prom', true), '') <> '1' then btrim(obs || ' [validada com alerta: ' || array_to_string(rk, ' / ') || ']') else obs end
   where numero = p_numero;
  return res;
end $$;
revoke all on function public.venda_conf_decidir(text, text, boolean) from public, anon;
grant execute on function public.venda_conf_decidir(text, text, boolean) to authenticated;
revoke all on function public._venda_conf_riscos(public.venda_confirmacao) from public, anon;
grant execute on function public._venda_conf_riscos(public.venda_confirmacao) to authenticated;

-- promissória: é justamente o caminho certo para venda com promissória — passa pelas travas, menos a do checklist
create or replace function public.venda_conf_promissoria(p_numero text, p_total numeric, p_entrada numeric) returns text
language plpgsql security definer set search_path to '' as $$
declare r public.venda_confirmacao; tot numeric := round(coalesce(p_total,0), 2); ent numeric := round(coalesce(p_entrada,0), 2); res text; cid text; i1 uuid; i2 uuid; rk text[];
begin
  if not public.eh_gestao() then raise exception 'Só a Gestão confirma vendas'; end if;
  select * into r from public.venda_confirmacao where numero = p_numero for update;
  if not found or r.status <> 'pendente' then raise exception 'Venda % não está pendente', p_numero; end if;
  if tot <= 0 then raise exception 'Informe o valor total da venda'; end if;
  if ent < 0 or ent >= tot then raise exception 'A entrada (à vista) tem que ser menor que o total — sem promissória, use Validar'; end if;
  rk := array(select x from unnest(public._venda_conf_riscos(r)) x where x like 'CHECKLIST:%');
  if cardinality(rk) > 0 then raise exception 'RISCO|%', array_to_string(rk, '|'); end if;
  -- valida como as outras (cliente, vendedor, comprador) e depois divide em entrada paga + promissória
  update public.venda_confirmacao set valor = case when ent > 0 then ent else tot end where numero = p_numero;
  perform set_config('alianca.prom', '1', true);
  res := public.venda_conf_decidir(p_numero, 'validar', true);
  perform set_config('alianca.prom', '0', true);
  select chamado_id into cid from public.venda_confirmacao where numero = p_numero;
  select id into i1 from public.venda_itens where chamado_id = cid and numero = p_numero and tipo <> 'pagamento' and status <> 'cancelada' order by registrado_em limit 1;
  select id into i2 from public.venda_itens where chamado_id = cid and numero = p_numero and tipo <> 'pagamento' and status <> 'cancelada' and id <> i1 order by registrado_em limit 1;
  if ent > 0 then
    update public.venda_itens set tipo = 'pago', valor = ent, status = 'efetivada' where id = i1;
    if i2 is not null then
      update public.venda_itens set tipo = 'promissoria', valor = tot - ent, status = 'efetivada', decidido_por = auth.uid(), decidido_em = now() where id = i2;
    else
      insert into public.venda_itens (chamado_id, tipo, numero, valor, data_venda, status, registrado_por, decidido_por, decidido_em)
      values (cid, 'promissoria', p_numero, tot - ent, r.data, 'efetivada', auth.uid(), auth.uid(), now());
    end if;
  else
    update public.venda_itens set tipo = 'promissoria', valor = tot, status = 'efetivada' where id = i1;
    if i2 is not null then update public.venda_itens set status = 'cancelada' where id = i2; end if;
  end if;
  perform public._recalc_venda(cid);
  update public.venda_confirmacao set forma = case when ent > 0 then 'entrada' else 'promissoria' end, entrada = ent, valor = tot where numero = p_numero;
  perform public._reg(cid, '💳 Venda ' || p_numero || case when ent > 0 then ': entrada ' || public._moeda(ent) || ' + promissória ' || public._moeda(tot - ent) else ': 100% promissória ' || public._moeda(tot) end || ' — ' || public._nome(auth.uid()));
  return case when ent > 0 then 'entrada + promissória' else '100% promissória' end;
end $$;

create or replace function public.venda_conf_decidir(p_numero text, p_acao text) returns text
language sql security definer set search_path to '' as $$ select public.venda_conf_decidir(p_numero, p_acao, false) $$;
