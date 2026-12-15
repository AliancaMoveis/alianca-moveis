-- Visualizador 3D: liga a venda do checklist à venda do vendedor também pelo cliente (nome/telefone) e pela data
-- do checklist (até 90 dias), não só por IDPessoaCli + "Incluído por Checklist.x". Ex.: 1310073 (vendedor, checklist
-- ALM-1105 do Giovanni) → 1312058 (lançada por VENDAS01 em 07/10). Aplicada no banco em 15/12/2026.
create or replace function public.promob_vendas(p_pedido text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with rel as (
    select r.numero, r.incluido_por quem, r.linha->>'IDPessoaCli' cli,
           upper(regexp_replace(trim(coalesce(r.linha->>'Cliente','')), '\s+', ' ', 'g')) nome,
           right(regexp_replace(coalesce(r.linha->>'ClienteTel1',''), '\D', '', 'g'), 8) t1,
           right(regexp_replace(coalesce(r.linha->>'ClienteTel2',''), '\D', '', 'g'), 8) t2,
           coalesce(to_timestamp(nullif(r.linha->>'IncluidaEm',''), 'DD/MM/YYYY HH24:MI'), '1900-01-01'::timestamptz) inc
    from public.exact_vendas_rel r
  ),
  base as (select * from rel where numero = p_pedido limit 1),
  ck as (
    select c.pedido, coalesce(nullif(c.tratativa->'checklist'->>'projetista',''), 'projetista') proj,
           coalesce((c.tratativa->'checklist'->>'agendadoPara')::timestamptz, c.criado_em) quando,
           upper(regexp_replace(trim(coalesce(c.cliente,'')), '\s+', ' ', 'g')) nome,
           right(regexp_replace(coalesce(c.telefone,''), '\D', '', 'g'), 8) tel,
           right(regexp_replace(coalesce(c.tratativa->'checklist'->>'telefone2',''), '\D', '', 'g'), 8) tel2
    from public.chamados c
    where c.tipo = 'checklist' and c.pedido is not null
  ),
  ck_cli as (
    select k.* from ck k where k.pedido = p_pedido
      or exists (select 1 from base b where (b.nome <> '' and k.nome = b.nome)
                 or (length(k.tel) = 8 and k.tel in (b.t1, b.t2)) or (length(k.tel2) = 8 and k.tel2 in (b.t1, b.t2)))
  ),
  pos as (
    select k.* from ck_cli k, base b
    where k.pedido <> p_pedido and b.inc >= date_trunc('day', k.quando) and b.inc <= k.quando + interval '90 days'
    order by k.quando desc limit 1
  ),
  ck_aqui as (select * from ck where pedido = p_pedido order by quando desc limit 1),
  vendas as (
    select p_pedido numero,
           (coalesce((select quem ilike 'checklist%' from base), false) or exists (select 1 from pos)) checklist,
           coalesce((select 'Checklist.' || proj from pos), (select quem from base), '') quem,
           coalesce((select to_char(inc, 'YYYY-MM-DD"T"HH24:MI') from base), '') inc
    union all
    select p.pedido, false, 'vendedor', '' from pos p
    union all
    select r.numero, true, r.quem, to_char(r.inc, 'YYYY-MM-DD"T"HH24:MI')
    from rel r, base b
    where r.numero <> p_pedido and b.cli is not null and b.cli <> '' and r.cli = b.cli and r.quem ilike 'checklist%' and r.inc >= b.inc
    union all
    select r.numero, true, case when r.quem ilike 'checklist%' then r.quem else 'Checklist.' || k.proj end, to_char(r.inc, 'YYYY-MM-DD"T"HH24:MI')
    from rel r, ck_aqui k
    where r.numero <> p_pedido and r.inc >= date_trunc('day', k.quando) and r.inc <= k.quando + interval '90 days'
      and ((k.nome <> '' and r.nome = k.nome) or (length(k.tel) = 8 and k.tel in (r.t1, r.t2)) or (length(k.tel2) = 8 and k.tel2 in (r.t1, r.t2)))
  )
  select coalesce(jsonb_agg(distinct jsonb_build_object('numero', numero, 'checklist', checklist, 'quem', quem, 'inc', inc)), '[]'::jsonb)
  from vendas;
$function$;
revoke all on function public.promob_vendas(text) from public, anon, authenticated;
