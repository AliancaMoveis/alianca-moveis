-- Financeiro (Salete) vê só NOME e TOTAL A PAGAR dos consultores e medidores de cada ciclo fechado.
create or replace function public.fin_consultores_a_pagar()
returns table(ciclo text, nome text, total numeric, gerado_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.eh_gestao() or 'financeiro' = any(public.meus_setores())) then
    raise exception 'Sem acesso';
  end if;
  return query
    select f.ciclo, f.dados->>'nome', round((f.dados->>'total')::numeric, 2), f.gerado_em
      from public.fechamento_campo f
     order by f.ciclo desc, f.dados->>'nome';
end $$;
revoke all on function public.fin_consultores_a_pagar() from public, anon;
grant execute on function public.fin_consultores_a_pagar() to authenticated;
