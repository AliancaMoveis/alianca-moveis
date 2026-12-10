-- 0340 (aplicado via apply_migration em 10/12/2026) · Pós-venda rápido usa os itens do relatório "Venda" do Exact.
-- Os itens já chegam em exact_venda_item (função exact-vendas, ação "itens", junto com a leitura de vendas de 2 em 2 h)
-- e preenchem pvr_venda.produtos (_exact_venda_itens_aplicar). Aqui: a fila passa a usar os itens para separar
-- projetado de linha pronta — venda só com #Cupom / Promob é projetado e sai da fila; venda com item de linha
-- pronta entra mesmo que tenha ticket de checklist (venda mista).

alter table public.pvr_venda add column if not exists classe text not null default 'pronta';

create or replace function public._pvr_item_projetado(p_nome text) returns boolean
language sql immutable set search_path to '' as $$ select coalesce(p_nome, '') ~* '^\s*(#cupom|promob)' $$;

create or replace function public.pvr_sincronizar() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare ini date := coalesce((public.pvr_cfg_valor('inicio') #>> '{}'::text[])::date, current_date - 1); n_novos int; n_fora int; n_volta int;
begin
  with v as (
    select r.numero, r.linha,
           (to_timestamp(r.linha->>'IncluidaEm', 'DD/MM/YYYY HH24:MI')::timestamp) at time zone 'America/Sao_Paulo' as incl
      from public.exact_vendas_rel r
     where coalesce(r.linha->>'Incluído por', '') = 'VENDAS01'
       and coalesce(r.linha->>'IncluidaEm', '') ~ '^\d{2}/\d{2}/\d{4}'
       and to_date(left(r.linha->>'IncluidaEm', 10), 'DD/MM/YYYY') >= ini
       and coalesce(r.linha->>'SituaçãoVenda', '') !~* 'cancel'
       and (not exists (select 1 from public.exact_ticket t where t.sale_id = r.numero)
            or exists (select 1 from public.exact_venda_item i where i.venda = r.numero and not public._pvr_item_projetado(i.item)))
       and not (exists (select 1 from public.exact_venda_item i where i.venda = r.numero)
                and not exists (select 1 from public.exact_venda_item i where i.venda = r.numero and not public._pvr_item_projetado(i.item)))
  ), ins as (
    insert into public.pvr_venda (numero, cliente, doc, telefone, vendedor, endereco, valor, situacao, incluida_em, dia_venda)
    select v.numero, v.linha->>'Cliente', regexp_replace(coalesce(v.linha->>'CPFCNPJCli', ''), '\D', '', 'g'),
           nullif(concat_ws(' / ', nullif(v.linha->>'ClienteTel1', ''), nullif(v.linha->>'ClienteTel2', '')), ''),
           v.linha->>'Vendedor', nullif(v.linha->>'Orçamento', ''),
           nullif(v.linha->>'ValorTotal', '')::numeric, v.linha->>'SituaçãoVenda', v.incl, (v.incl at time zone 'America/Sao_Paulo')::date
      from v
    on conflict (numero) do update set situacao = excluded.situacao, valor = excluded.valor,
           telefone = coalesce(excluded.telefone, public.pvr_venda.telefone), endereco = coalesce(excluded.endereco, public.pvr_venda.endereco)
    returning (xmax = 0) as novo
  )
  select count(*) filter (where novo) into n_novos from ins;

  -- venda mista que tinha saído da fila só por ter ticket de checklist volta (o setor cuida dos itens de linha pronta)
  with v as (
    update public.pvr_venda p set etapa = case when p.tentativas > 0 then 'tentando' else 'a_contatar' end, fora_motivo = null, atualizado_em = now()
     where p.etapa = 'fora' and p.fora_motivo = 'projetado (tem ticket de checklist)'
       and exists (select 1 from public.exact_venda_item i where i.venda = p.numero and not public._pvr_item_projetado(i.item))
    returning p.numero)
  select count(*) into n_volta from (select public._pvr_ev(v.numero, 'reabrir', '↩ Voltou para a fila: venda mista, tem itens de linha pronta') from v) x;

  update public.pvr_venda p set classe = 'misto'
   where p.classe <> 'misto' and exists (select 1 from public.exact_venda_item i where i.venda = p.numero and public._pvr_item_projetado(i.item))
     and exists (select 1 from public.exact_venda_item i where i.venda = p.numero and not public._pvr_item_projetado(i.item));

  with f as (
    update public.pvr_venda p set etapa = 'fora', atualizado_em = now(),
           fora_motivo = case when exists (select 1 from public.exact_vendas_rel r where r.numero = p.numero and coalesce(r.linha->>'SituaçãoVenda', '') ~* 'cancel') then 'venda cancelada'
                              when exists (select 1 from public.exact_venda_item i where i.venda = p.numero) then 'projetado (só itens de projetado na venda)'
                              else 'projetado (tem ticket de checklist)' end
     where p.etapa in ('a_contatar', 'tentando', 'aguardando')
       and ((exists (select 1 from public.exact_venda_item i where i.venda = p.numero)
             and not exists (select 1 from public.exact_venda_item i where i.venda = p.numero and not public._pvr_item_projetado(i.item)))
            or (exists (select 1 from public.exact_ticket t where t.sale_id = p.numero)
                and not exists (select 1 from public.exact_venda_item i where i.venda = p.numero and not public._pvr_item_projetado(i.item)))
            or exists (select 1 from public.exact_vendas_rel r where r.numero = p.numero and coalesce(r.linha->>'SituaçãoVenda', '') ~* 'cancel'))
    returning p.numero, p.fora_motivo)
  select count(*) into n_fora from (select public._pvr_ev(f.numero, 'fora', 'Saiu da fila: ' || f.fora_motivo) from f) x;

  return jsonb_build_object('novos', n_novos, 'fora', n_fora, 'voltaram_mistas', n_volta);
end $$;
revoke all on function public.pvr_sincronizar() from public, anon;
grant execute on function public.pvr_sincronizar() to authenticated;
