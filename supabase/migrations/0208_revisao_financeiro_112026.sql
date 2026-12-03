-- Revisão do financeiro (planilha VENDAS_CONSULTORES_112026_CORRIGIDA): cancelamentos, valores e promissória x paga.
-- Guarda o antes/depois de cada alteração em revisao_financeiro_log (dá para desfazer).
create table if not exists public.revisao_financeiro_log (
  id bigserial primary key, numero text not null, chamado_id text, item_id uuid, acao text not null, motivo text,
  antes jsonb, depois jsonb, em timestamptz not null default now());
alter table public.revisao_financeiro_log enable row level security;

do $$
declare r record; it public.venda_itens; ch text[] := '{}'; novo numeric;
begin
  -- 1) saem da venda (cancelada / já recebida em outro nº / não existe / checklist / promissória duplicada)
  for r in select * from (values
    ('1308593','Cancelada pelo financeiro'), ('1325652','Cancelada pelo financeiro'), ('1325653','Cancelada pelo financeiro'), ('1325024','Cancelada pelo financeiro'),
    ('1316100','Já recebido na venda 1315926'), ('1322232','Venda não existe'), ('1323276','Checklist.Rafael — não é venda'),
    ('1323920','Valor pago 25.000 já está na venda 1323804')) t(numero, motivo) loop
    for it in select * from public.venda_itens where numero = r.numero and tipo in ('pago','promissoria') and status <> 'cancelada' loop
      if it.tipo = 'promissoria' and exists (select 1 from public.venda_itens x where x.promissoria_id = it.id and x.status = 'efetivada') then continue; end if;
      insert into public.revisao_financeiro_log (numero, chamado_id, item_id, acao, motivo, antes, depois)
        values (it.numero, it.chamado_id, it.id, 'cancelar', r.motivo, jsonb_build_object('status', it.status, 'tipo', it.tipo, 'valor', it.valor), jsonb_build_object('status','cancelada'));
      update public.venda_itens set status = 'cancelada', decidido_em = now() where id = it.id;
      ch := ch || it.chamado_id;
    end loop;
    update public.venda_confirmacao set status = 'negada', obs = trim(coalesce(obs,'') || ' [Financeiro: ' || r.motivo || ']') where numero = r.numero and status <> 'negada';
  end loop;

  -- 2) valor certo (observação do financeiro)
  for r in select * from (values
    ('1308357', 2000.00), ('1311322', 3000.00), ('1308996', 10000.00), ('1307685', 5000.00),
    ('1313102', 10000.00), ('1311679', 10000.00), ('1313436', 9000.00), ('1316377', 1000.00)) t(numero, valor) loop
    for it in select * from public.venda_itens where numero = r.numero and tipo in ('pago','promissoria') and status <> 'cancelada' loop
      if it.valor = r.valor then continue; end if;
      insert into public.revisao_financeiro_log (numero, chamado_id, item_id, acao, motivo, antes, depois)
        values (it.numero, it.chamado_id, it.id, 'valor', 'Valor corrigido pelo financeiro', jsonb_build_object('valor', it.valor), jsonb_build_object('valor', r.valor));
      update public.venda_itens set valor = r.valor where id = it.id;
      ch := ch || it.chamado_id;
    end loop;
    update public.venda_confirmacao set valor = r.valor, obs = trim(coalesce(obs,'') || ' [Financeiro: valor corrigido para ' || r.valor || ']') where numero = r.numero and valor <> r.valor;
  end loop;

  -- 3) Reserva com Promissória no Exact, mas lançada como paga → promissória
  for it in select * from public.venda_itens where numero = '1323013' and tipo = 'pago' and status = 'efetivada' loop
    insert into public.revisao_financeiro_log (numero, chamado_id, item_id, acao, motivo, antes, depois)
      values (it.numero, it.chamado_id, it.id, 'tipo', 'Reserva com Promissória', jsonb_build_object('tipo','pago'), jsonb_build_object('tipo','promissoria'));
    update public.venda_itens set tipo = 'promissoria' where id = it.id;
    ch := ch || it.chamado_id;
  end loop;

  -- 4) Efetivada no Exact (dinheiro recebido), mas lançada como promissória sem pagamento → paga
  for it in select * from public.venda_itens where numero in ('1324456','1325231','1326182') and tipo = 'promissoria' and status = 'efetivada'
     and not exists (select 1 from public.venda_itens x where x.promissoria_id = public.venda_itens.id) loop
    insert into public.revisao_financeiro_log (numero, chamado_id, item_id, acao, motivo, antes, depois)
      values (it.numero, it.chamado_id, it.id, 'tipo', 'Efetivada no Exact', jsonb_build_object('tipo','promissoria'), jsonb_build_object('tipo','pago'));
    update public.venda_itens set tipo = 'pago' where id = it.id;
    ch := ch || it.chamado_id;
  end loop;

  -- recalcula as vendas tocadas e registra no histórico do cliente
  for r in select distinct c as chamado_id from unnest(ch) c loop
    perform public._recalc_venda(r.chamado_id);
    begin perform public._reg(r.chamado_id, 'Revisão do financeiro (planilha de vendas 11/2026) ajustou esta venda'); exception when others then null; end;
  end loop;
end $$;
