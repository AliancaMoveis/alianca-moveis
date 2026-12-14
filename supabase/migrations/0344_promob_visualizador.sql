-- Visualizador 3D do Promob (função promob-ler) — já aplicada no Supabase em 13/12/2026
-- O .promob que vale para a montagem é o que o projetista sobe na venda que o checklist lança (outro número, mesmo cliente).

-- a venda e as vendas que o checklist lançou para o mesmo cliente depois dela (só a função promob-ler usa)
create or replace function public.promob_vendas(p_pedido text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select r.linha->>'IDPessoaCli' cli, r.incluido_por quem,
           coalesce(to_timestamp(nullif(r.linha->>'IncluidaEm',''), 'DD/MM/YYYY HH24:MI'), '1900-01-01'::timestamptz) inc
    from public.exact_vendas_rel r where r.numero = p_pedido limit 1
  )
  select coalesce(jsonb_agg(x order by x->>'inc'), '[]'::jsonb) from (
    select jsonb_build_object('numero', p_pedido, 'checklist', coalesce((select quem ilike 'checklist%' from base), false),
                              'quem', coalesce((select quem from base), ''),
                              'inc', coalesce((select to_char(inc, 'YYYY-MM-DD"T"HH24:MI') from base), '')) x
    union all
    select jsonb_build_object('numero', r.numero, 'checklist', true, 'quem', r.incluido_por,
                              'inc', to_char(to_timestamp(nullif(r.linha->>'IncluidaEm',''), 'DD/MM/YYYY HH24:MI'), 'YYYY-MM-DD"T"HH24:MI'))
    from public.exact_vendas_rel r, base b
    where b.cli is not null and b.cli <> '' and r.linha->>'IDPessoaCli' = b.cli and r.numero <> p_pedido
      and r.incluido_por ilike 'checklist%'
      and coalesce(to_timestamp(nullif(r.linha->>'IncluidaEm',''), 'DD/MM/YYYY HH24:MI'), now()) >= b.inc
  ) t;
$$;
revoke all on function public.promob_vendas(text) from public, anon, authenticated;

-- app do montador: de qual venda é a O.S. (montador da O.S., quem agenda montagem ou Gestão)
create or replace function public.promob_venda_da_os(p_os bigint)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if not (public.pode_montagem() or public.pode_mt_agendar() or public._mt_os_e_minha(p_os)) then
    raise exception 'Esta O.S. não está na sua agenda';
  end if;
  select nullif(o.venda::text, '') into v from public.mt_os o where o.id = p_os;
  if v is null then raise exception 'O 360 ainda não tem os dados desta O.S.'; end if;
  return v;
end $$;
revoke all on function public.promob_venda_da_os(bigint) from public, anon;
grant execute on function public.promob_venda_da_os(bigint) to authenticated;

-- qualquer atendimento com número de venda (pós-venda, gerência, call center…): quem vê o atendimento vê o projeto
create or replace function public.promob_venda_do_chamado(p_id text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if not public.pode_ver_id(p_id) then raise exception 'Você não tem acesso a este atendimento'; end if;
  select nullif(btrim(c.pedido), '') into v from public.chamados c where c.id = p_id;
  if v is null then raise exception 'Este atendimento não tem número de venda'; end if;
  return v;
end $$;
revoke all on function public.promob_venda_do_chamado(text) from public, anon;
grant execute on function public.promob_venda_do_chamado(text) to authenticated;
