-- JORNADA · 17/12/2026 — a entrega vem dos romaneios do Tático (frete_tat_rom), que a tela ainda não lia.
-- p_vendas: vendas da compra; p_assist: números de assistência no Tático (a peça que saiu para o cliente).
create or replace function public.jornada_romaneios(p_vendas text[], p_assist text[] default '{}')
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.jornada_cliente_guarda() then raise exception 'Sem acesso à jornada do cliente'; end if;
  return coalesce((select jsonb_agg(distinct jsonb_build_object('venda', nullif(x->>'venda', ''), 'assist', nullif(x->>'assist', ''), 'data', r.data, 'romaneio', r.romaneio,
      'freteiro', btrim(regexp_replace(coalesce(r.transportadora, ''), '\s*\(.*$', '')), 'nf', nullif(x->>'nf', '')))
    from public.frete_tat_rom r, jsonb_array_elements(case when jsonb_typeof(r.itens) = 'array' then r.itens else '[]'::jsonb end) x
    where (coalesce(x->>'assist', '') = '' and x->>'venda' = any(p_vendas[1:60])) or (x->>'assist' <> '' and x->>'assist' = any(p_assist[1:60]))), '[]'::jsonb);
end $$;
revoke all on function public.jornada_romaneios(text[], text[]) from public, anon;
grant execute on function public.jornada_romaneios(text[], text[]) to authenticated;
