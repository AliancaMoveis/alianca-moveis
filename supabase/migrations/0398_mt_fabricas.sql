-- Agendamento da montagem: de qual fábrica é o projetado (Casa Brasileira, Luciane, Vitta, Robel, Telasul).
-- A O.S. do Exact só traz "Promob 2237730"; o item da venda traz "Promob2237730 LUCIANE" (exact_venda_item).
-- Cruza venda + número do Promob. Só leitura. Devolve { "<os>": ["Luciane", ...] }; O.S. sem fábrica achada não vem.
create or replace function public.mt_fabricas(p_oss bigint[])
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '{}'::jsonb else (
    select coalesce(jsonb_object_agg(t.id::text, t.fabs), '{}'::jsonb) from (
      select s.id, jsonb_agg(distinct s.fab) as fabs from (
        select o.id, case when m.marca ~* 'casa brasileira' then 'Casa Brasileira' when m.marca ~* 'luciane' then 'Luciane'
                          when m.marca ~* 'vitta' then 'Vitta' when m.marca ~* 'robel' then 'Robel'
                          else initcap(btrim(m.marca)) end as fab
          from public.mt_os o
          cross join lateral jsonb_array_elements(case when jsonb_typeof(o.bruto->'products') = 'array' then o.bruto->'products' else '[]'::jsonb end) p
          join public.exact_venda_item i on i.venda = regexp_replace(coalesce(o.venda, ''), '\D', '', 'g')
          cross join lateral (select (regexp_match(i.item, '^\s*promob\s*([0-9]+)\s+(\S.*)$', 'i'))[1] as num,
                                     (regexp_match(i.item, '^\s*promob\s*([0-9]+)\s+(\S.*)$', 'i'))[2] as marca) m
         where o.id = any(p_oss) and p->'product'->>'type' = 'COMPOSED_PRODUCT'
           and m.num = substring(p->'product'->>'description' from '[0-9]+')) s
      group by s.id) t) end;
$$;
revoke all on function public.mt_fabricas(bigint[]) from public, anon;
grant execute on function public.mt_fabricas(bigint[]) to authenticated, service_role;
