-- Jornada do cliente: o que o cliente comprou (itens da venda) e acesso às imagens e ao 3D pela venda.
-- Mesma permissão da Jornada (jornada_cliente_guarda: Gestão, gerente de loja e supervisão do marketing).
create or replace function public.jornada_produtos(p_vendas text[])
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.jornada_cliente_guarda() then raise exception 'Sem acesso à Jornada do cliente'; end if;
  return coalesce((select jsonb_object_agg(v.venda, jsonb_build_object('itens', v.itens, 'obs', v.obs)) from (
    select g.venda, (array_agg(g.obs) filter (where g.obs is not null))[1] obs,
           jsonb_agg(jsonb_build_object('nome', g.item, 'codigo', g.codigo, 'foto', g.foto,
             -- o relatório de vendas não traz quantidade; quando o item vai para montagem, a O.S. traz
             'qtd', coalesce(nullif(g.linhas, 1), (select max((x->>'quantity')::numeric) from public.mt_os o
                cross join lateral jsonb_array_elements(case when jsonb_typeof(o.bruto->'products') = 'array' then o.bruto->'products' else '[]'::jsonb end) x
                where o.venda = g.venda and g.codigo is not null and x->'product'->>'externalId' = g.codigo)),
             'cor', nullif(p.cor, ''), 'fabricante', nullif(p.fabricante, ''), 'imagem', nullif(p.imagem_url, '')) order by g.ordem) itens
      from (select i.venda, i.item, i.codigo, count(*) linhas, min(i.item_id) ordem, max(i.obs) obs,
                   min(i.item_id) filter (where i.tem_foto) foto
              from public.exact_venda_item i where i.venda = any(p_vendas[1:20]) group by i.venda, i.item, i.codigo) g
      left join public.produtos p on p.codigo = g.codigo
     group by g.venda) v), '{}'::jsonb);
end $$;
revoke all on function public.jornada_produtos(text[]) from public, anon;
grant execute on function public.jornada_produtos(text[]) to authenticated;

-- quais destas vendas a pessoa pode abrir pela Jornada (usada pela função venda-projeto)
create or replace function public.jornada_vendas_ok(p_vendas text[])
returns text[] language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.jornada_cliente_guarda() then raise exception 'Sem acesso à Jornada do cliente'; end if;
  return array(select distinct v from unnest(p_vendas[1:8]) v where v ~ '^\d{3,10}$'
    and (exists (select 1 from public.base_clientes_vendas b where b.num_venda = v) or exists (select 1 from public.exact_vendas_rel r where r.numero = v)));
end $$;
revoke all on function public.jornada_vendas_ok(text[]) from public, anon;
grant execute on function public.jornada_vendas_ok(text[]) to authenticated;

-- 3D aberto pela Jornada: "venda:<número>" no lugar do atendimento
create or replace function public.promob_venda_do_chamado(p_id text)
returns text language plpgsql stable security definer set search_path to '' as $$
declare v text;
begin
  if p_id ~ '^venda:\d{3,10}$' then
    v := (public.jornada_vendas_ok(array[substr(p_id, 7)]))[1];
    if v is null then raise exception 'Venda não encontrada'; end if;
    return v;
  end if;
  if not public.pode_ver_id(p_id) then raise exception 'Você não tem acesso a este atendimento'; end if;
  select nullif(btrim(c.pedido), '') into v from public.chamados c where c.id = p_id;
  if v is null then raise exception 'Este atendimento não tem número de venda'; end if;
  return v;
end $$;
