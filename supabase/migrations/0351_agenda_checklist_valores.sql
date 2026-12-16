-- Agenda do checklist: cupom, revertido e tempo sugerido de cada cliente do dia.
-- Só para o setor Checklist, Gestão e projetista. A supervisão de medidas também lê a agenda, mas sem valores.
-- Vendas unificadas (mesma visita) somam cupom, revertido e tempo, como no ck_unificar.
create or replace function public.ck_agenda_valores(p_ids text[])
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not (public.pode_checklist() or public.eh_gestao() or public._ck_meu_projetista() is not null) then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(z.id, jsonb_build_object('cupom', z.cupom, 'revertido', z.revertido, 'sugerido', z.sugerido))
    from (
      select c.id, nullif(sum(x.cupom), 0) cupom, nullif(sum(x.revertido), 0) revertido, nullif(sum(x.minutos), 0) sugerido
      from public.chamados c
      cross join lateral (select coalesce(c.tratativa->'checklist', '{}'::jsonb) k) kk
      cross join lateral (
        select p.cupom, p.revertido, public._ck_dur_valor(p.cupom) minutos from (
          select coalesce(nullif(public._ck_cupom(k), 0), b.valor_total) cupom,
                 coalesce(case when b.valor_recebido > 1 then b.valor_recebido end,
                          case when (k->'planilha'->>'exact') is null then nullif(public._valor_num(k->'planilha'->>'valor'), 0) end) revertido
          from (select 1) u left join lateral (select v.valor_total, v.valor_recebido from public.base_clientes_vendas v where v.num_venda = c.pedido limit 1) b on true) p
        union all
        select public._valor_num(un->>'cupom'), (select case when v.valor_recebido > 1 then v.valor_recebido end from public.base_clientes_vendas v where v.num_venda = un->>'pedido' limit 1), (un->>'minutos')::int
        from jsonb_array_elements(case when jsonb_typeof(k->'unificados') = 'array' then k->'unificados' else '[]'::jsonb end) un
      ) x
      where c.tipo = 'checklist' and c.id = any(p_ids[1:200])
      group by c.id) z), '{}'::jsonb);
end $$;
revoke all on function public.ck_agenda_valores(text[]) from public, anon;
grant execute on function public.ck_agenda_valores(text[]) to authenticated;
