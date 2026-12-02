-- MONTAGEM · 02/12/2026 — app do montador: histórico e assistências (só leitura, só o que é dele).

/** histórico: as montagens dele que já entraram no relatório de pagamento do Exact (montagem_efet) */
create or replace function public.mt_meu_historico(p_dias int default 90) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; nomes text[];
begin
  m := public._meu_montador();
  if m.id is null then return '[]'::jsonb; end if;
  nomes := array(select distinct x from (select m.nome x union select v.nome_exact from public.montagem_vinculo v where v.montador_id = m.id) s where x is not null);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'os', e.os, 'montagem', e.data_montagem, 'finalizada', e.data_finalizacao, 'total', e.total,
      'status', e.status, 'tipo', coalesce(e.tipo, e.origem), 'desc', e.descricao,
      'cliente', (select a.cliente from public.montagem_agend a where a.os = e.os and a.cliente is not null order by a.atualizado_em desc nulls last limit 1))
    order by coalesce(e.data_finalizacao, e.data_montagem) desc)
    from public.montagem_efet e
    where e.montador = any(nomes) and e.excluido_em is null
      and coalesce(e.data_finalizacao, e.data_montagem) >= (now() at time zone 'America/Sao_Paulo')::date - greatest(7, least(p_dias, 400))), '[]'::jsonb);
end $$;
revoke all on function public.mt_meu_historico(int) from public, anon;
grant execute on function public.mt_meu_historico(int) to authenticated;

/** assistências: (1) as que estão na agenda dele; (2) as abertas a partir de montagens que ele fez */
create or replace function public.mt_minhas_assistencias() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores;
begin
  m := public._meu_montador();
  if m.id is null then return jsonb_build_object('agenda', '[]'::jsonb, 'abertas', '[]'::jsonb); end if;
  return jsonb_build_object(
    'agenda', coalesce((select jsonb_agg(jsonb_build_object(
        'os', e.os_id, 'numero', coalesce(e.externo, o.externo, e.os_id), 'dia', (e.inicio at time zone 'America/Sao_Paulo')::date,
        'inicio', e.inicio at time zone 'America/Sao_Paulo', 'cliente', coalesce(o.cliente, e.cliente), 'tipo', e.tipo,
        'endereco', coalesce(public._mt_endereco(o.entrega), ''), 'status', e.status, 'temFicha', o.id is not null)
      order by e.inicio)
      from public.mt_evento e left join public.mt_os o on o.id = e.os_id
      where m.exact_id is not null and e.assembler_id = m.exact_id and e.tipo in ('assistencia', 'avulsa')
        and e.inicio >= now() - interval '30 days' and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'), '[]'::jsonb),
    'abertas', coalesce((select jsonb_agg(jsonb_build_object(
        'os', f.id, 'numero', coalesce(f.externo, f.id), 'cliente', f.cliente, 'titulo', f.titulo, 'status', f.status,
        'criada', f.criado_exact, 'pai', f.pai_id, 'motivo', nullif(btrim(coalesce(f.bruto->>'reasonAssistTec', '')), ''))
      order by f.criado_exact desc)
      from public.mt_os f
      where f.pai_id in (select distinct e.os_id from public.mt_evento e where m.exact_id is not null and e.assembler_id = m.exact_id and e.os_id is not null)
        and f.status not in ('ASSEMBLE_FINALIZED', 'ASSEMBLE_CANCELLED', 'ASSEMBLE_SAIU')), '[]'::jsonb));
end $$;
revoke all on function public.mt_minhas_assistencias() from public, anon;
grant execute on function public.mt_minhas_assistencias() to authenticated;
