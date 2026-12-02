-- MONTAGEM · 02/12/2026 — painel do montador no app (mês, hoje, assistências) e o estado do envio ao Exact na ficha.

create or replace function public.mt_minha_execucao(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select (select jsonb_build_object('iniciado_em', x.iniciado_em, 'finalizado_em', x.finalizado_em, 'dia', x.dia,
                  'exact', x.exact_estado, 'exactErro', x.exact_erro, 'exactStatus', x.exact_status)
            from public.mt_execucao x, lateral (select (public._meu_montador()).id mid) mm
           where x.os_id = p_os and x.montador_id = mm.mid order by x.dia desc limit 1);
$$;

create or replace function public.mt_meu_painel() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; nomes text[]; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        ini date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date; meus bigint[];
begin
  m := public._meu_montador();
  if m.id is null then return jsonb_build_object('montador', null); end if;
  nomes := array(select distinct x from (select m.nome x union select v.nome_exact from public.montagem_vinculo v where v.montador_id = m.id) s where x is not null);
  -- O.S. que passaram pela agenda dele (para achar as assistências que nasceram delas)
  meus := array(select distinct e.os_id from public.mt_evento e where m.exact_id is not null and e.assembler_id = m.exact_id and e.os_id is not null
                union select a.os_id from public.mt_agendamento a where a.montador_id = m.id);
  return jsonb_build_object(
    'montador', jsonb_build_object('id', m.id, 'nome', m.nome),
    'hoje', (select jsonb_build_object(
        'total', count(distinct e.os_id),
        'andamento', count(distinct e.os_id) filter (where x.iniciado_em is not null and x.finalizado_em is null),
        'finalizadas', count(distinct e.os_id) filter (where x.finalizado_em is not null))
      from public.mt_evento e left join public.mt_execucao x on x.os_id = e.os_id and x.dia = hoje and x.montador_id = m.id
      where m.exact_id is not null and e.assembler_id = m.exact_id and e.os_id is not null
        and (e.inicio at time zone 'America/Sao_Paulo')::date = hoje and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'),
    'mes', (select jsonb_build_object('n', count(*), 'valor', coalesce(sum(total), 0),
        'pagas', count(*) filter (where status ilike 'PAGAMENTO EFETUADO%'),
        'aguardando', count(*) filter (where status not ilike 'PAGAMENTO EFETUADO%'))
      from public.montagem_efet where montador = any(nomes) and excluido_em is null and nao_pagar_em is null and data_finalizacao >= ini),
    'mesAnterior', (select jsonb_build_object('n', count(*), 'valor', coalesce(sum(total), 0))
      from public.montagem_efet where montador = any(nomes) and excluido_em is null and nao_pagar_em is null
        and data_finalizacao >= (ini - interval '1 month')::date and data_finalizacao < ini),
    'aFazer', (select jsonb_build_object('os', count(distinct e.os_id), 'valor', coalesce(sum(distinct_os.valor), 0))
      from (select distinct e.os_id from public.mt_evento e where m.exact_id is not null and e.assembler_id = m.exact_id and e.inicio >= now()
              and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED' and e.os_id is not null) e
      left join lateral (select o.valor from public.mt_os o where o.id = e.os_id) distinct_os on true),
    'campoMes', (select jsonb_build_object('iniciadas', count(*) filter (where iniciado_em is not null), 'finalizadas', count(*) filter (where finalizado_em is not null))
      from public.mt_execucao where montador_id = m.id and dia >= ini),
    'pedidos', (select jsonb_build_object('total', count(*), 'abertos', count(*) filter (where estado = 'aberto'),
        'noExact', count(*) filter (where estado = 'no_exact'), 'resolvidos', count(*) filter (where estado = 'resolvido'))
      from public.mt_assist_pedido where montador_id = m.id),
    'assist', (select jsonb_build_object(
        'total', count(*),
        'tecnica', count(*) filter (where f.status = 'ASSEMBLE_TECHNICAL_ASSISTANCE'),
        'peca', count(*) filter (where f.status = 'ASSEMBLE_WAITING_PARTS'),
        'voltaram', count(*) filter (where f.status = 'ASSEMBLE_PENDING_SCHEDULE'),
        'agendadas', count(*) filter (where f.status = 'ASSEMBLE_PENDING'),
        'lista', coalesce(jsonb_agg(jsonb_build_object('os', f.id, 'numero', coalesce(f.externo, f.id), 'cliente', f.cliente,
            'status', f.status, 'criada', f.criado_exact) order by f.criado_exact desc)
          filter (where f.status in ('ASSEMBLE_PENDING_SCHEDULE', 'ASSEMBLE_WAITING_PARTS', 'ASSEMBLE_TECHNICAL_ASSISTANCE', 'ASSEMBLE_PENDING')), '[]'::jsonb))
      from public.mt_os f
      where f.pai_id = any(meus) and f.status not in ('ASSEMBLE_CANCELLED', 'ASSEMBLE_SAIU')
        and f.status in ('ASSEMBLE_PENDING_SCHEDULE', 'ASSEMBLE_WAITING_PARTS', 'ASSEMBLE_TECHNICAL_ASSISTANCE', 'ASSEMBLE_PENDING')));
end $$;
revoke all on function public.mt_meu_painel() from public, anon;
grant execute on function public.mt_meu_painel() to authenticated;
