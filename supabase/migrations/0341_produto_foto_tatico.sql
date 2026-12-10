-- 0341 (aplicado via apply_migration em 10/12/2026) · Foto do cadastro do Tático por código de produto.
-- Os itens vendidos (exact_venda_item, relatório "Venda" do Exact) trazem a foto do cadastro do Tático. Histórico
-- carregado desde 12/2024. Para um código, acha um item vendido com foto; a foto sai pela função exact-vendas ("foto").
create index if not exists exact_venda_item_codigo_foto on public.exact_venda_item (codigo) where tem_foto;

create or replace function public.produto_foto_tatico(p_codigos text[]) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when public.usuario_ativo() then coalesce((select jsonb_object_agg(c, i) from (
    select c, (select x.item_id from public.exact_venda_item x where x.codigo = c and x.tem_foto
                order by (x.foto_path is not null) desc, x.data_venda desc nulls last limit 1) i
      from unnest(p_codigos) c) s where i is not null), '{}'::jsonb) else '{}'::jsonb end $$;
revoke all on function public.produto_foto_tatico(text[]) from public, anon;
grant execute on function public.produto_foto_tatico(text[]) to authenticated;
