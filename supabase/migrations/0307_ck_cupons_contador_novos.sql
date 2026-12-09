-- "novos" vinha sempre 0 no resultado da importação do relatório de cupons: depois de um
-- INSERT ... ON CONFLICT, o FOUND é verdadeiro tanto na inserção quanto na atualização, então
-- tudo caía em "atualizados". Quem sabe a diferença é xmax = 0, verdadeiro só na inserção.
-- Só afeta o número mostrado na tela; as linhas sempre foram gravadas certo.
create or replace function public._ck_cupons_aplicar(p_regs jsonb, p_de date, p_ate date)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r jsonb; novos int := 0; atualizados int := 0; total int := 0; eh_novo boolean;
begin
  for r in select jsonb_array_elements(coalesce(p_regs, '[]'::jsonb)) loop
    if coalesce(btrim(r->>'ID'), '') = '' then continue; end if;
    total := total + 1;
    insert into public.ck_cupom as k (venda, incluido_em, cliente, doc, tel1, tel2, vendedor, valor,
                                      tem_medicao, tem_anexo, sit_tatico, produtos, bruto, lido_em)
    values (btrim(r->>'ID'), public._ck_data(r->>'DtaHrInc'), btrim(coalesce(r->>'RazSocCli','')),
            regexp_replace(coalesce(r->>'CPFCNPJCli',''), '\D', '', 'g'),
            btrim(coalesce(r->>'Telefone1','')), btrim(coalesce(r->>'Telefone2','')),
            btrim(coalesce(r->>'Vendedor','')), public._valor_num(r->>'ValorCupons'),
            public._ck_sim(r->>'PossuiMedicao'), public._ck_sim(r->>'PossuiAnexo'),
            btrim(coalesce(r->>'SitTatico','')), btrim(coalesce(r->>'Produtos','')), r, now())
    on conflict (venda) do update set
      incluido_em = excluded.incluido_em, cliente = excluded.cliente, doc = excluded.doc,
      tel1 = excluded.tel1, tel2 = excluded.tel2, vendedor = excluded.vendedor, valor = excluded.valor,
      tem_medicao = excluded.tem_medicao, tem_anexo = excluded.tem_anexo,
      sit_tatico = excluded.sit_tatico, produtos = excluded.produtos, bruto = excluded.bruto, lido_em = now()
    returning (xmax = 0) into eh_novo;
    if eh_novo then novos := novos + 1; else atualizados := atualizados + 1; end if;
  end loop;
  return jsonb_build_object('total', total, 'novos', novos, 'atualizados', atualizados, 'de', p_de, 'ate', p_ate);
end $$;

-- função de teste usada na verificação de 09/12
drop function if exists public._t_cupons();
