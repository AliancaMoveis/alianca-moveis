-- MONTAGEM · 02/12/2026 — a fila e a agenda mostram o nº da O.S. que o Exact mostra (externalId, ex.: 755701),
-- não o número interno do ticket (fieldReportId, ex.: 95431). A agenda também traz o estado do envio ao Exact.
create or replace function public.mt_fila(
  p_tipo text default '', p_classe text default '', p_q text default '', p_limite int default 200,
  p_ordem text default 'antigas', p_de date default null, p_ate date default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(s.x order by s.n), '[]'::jsonb) from (
    select row_number() over (order by
        case when p_ordem = 'novas' then o.criado_exact end desc nulls last,
        case when p_ordem <> 'novas' then o.criado_exact end asc nulls last,
        o.id) as n,
      jsonb_build_object(
        'id', o.id, 'externo', o.externo, 'venda', o.venda, 'titulo', o.titulo, 'tipo', o.tipo, 'classe', o.classe,
        'cliente', o.cliente, 'doc', o.cliente_doc, 'tel1', o.telefone1, 'tel2', o.telefone2,
        'endereco', public._mt_endereco(o.entrega), 'cidade', btrim(coalesce(o.entrega->>'city','')),
        'bairro', btrim(coalesce(o.entrega->>'neighbor','')), 'horas', o.horas, 'valor', o.valor,
        'conflito', o.conflito_end, 'pai', o.pai_id, 'prioridade', o.prioridade,
        'idade', greatest(0, (now() at time zone 'America/Sao_Paulo')::date - (o.criado_exact at time zone 'America/Sao_Paulo')::date),
        'entrega', (o.criado_exact at time zone 'America/Sao_Paulo')::date,
        'criado', o.criado_exact, 'montador', o.owner_nome, 'indisponivel', o.indisponivel) as x
    from public.mt_os o
    left join public.mt_agendamento a on a.os_id = o.id
    where public.pode_mt_agendar()
      and o.status = 'ASSEMBLE_PENDING_SCHEDULE'
      and coalesce(a.etapa, 'a_agendar') in ('a_agendar', 'outra_data', 'local_nao_pronto')
      and (p_tipo = '' or o.tipo = p_tipo)
      and (p_classe = '' or coalesce(o.classe, '') = p_classe)
      and (p_de is null or (o.criado_exact at time zone 'America/Sao_Paulo')::date >= p_de)
      and (p_ate is null or (o.criado_exact at time zone 'America/Sao_Paulo')::date <= p_ate)
      and (btrim(p_q) = '' or o.cliente ilike '%' || btrim(p_q) || '%' or coalesce(o.venda,'') ilike '%' || btrim(p_q) || '%'
           or o.titulo ilike '%' || btrim(p_q) || '%' or coalesce(o.entrega->>'city','') ilike '%' || btrim(p_q) || '%'
           or coalesce(o.entrega->>'neighbor','') ilike '%' || btrim(p_q) || '%' or o.id::text = btrim(p_q) or o.externo::text = btrim(p_q))
    order by n
    limit greatest(1, least(p_limite, 600))) s;
$$;

create or replace function public.mt_agenda(p_de date, p_ate date, p_montador uuid default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'os', a.os_id, 'externo', o.externo, 'etapa', a.etapa, 'montador', a.montador_id, 'montadorNome', a.montador_nome,
      'dias', a.dias, 'inicio', a.agendado_para, 'proposta', a.proposta, 'horas', a.horas,
      'canal', a.canal, 'resposta', a.resposta_tipo, 'obs', a.obs,
      'cliente', o.cliente, 'venda', o.venda, 'tipo', o.tipo, 'classe', o.classe,
      'endereco', public._mt_endereco(o.entrega), 'cidade', btrim(coalesce(o.entrega->>'city','')),
      'tel1', o.telefone1, 'tel2', o.telefone2, 'valor', o.valor, 'conflito', o.conflito_end,
      'exact', a.exact_estado, 'exactErro', a.exact_erro, 'exactEm', a.exact_em, 'exactEventos', a.exact_eventos,
      'exactLiberado', public._mt_exact_liberado(a.os_id)
    ) order by a.dias[1], a.montador_nome), '[]'::jsonb)
    from public.mt_agendamento a join public.mt_os o on o.id = a.os_id
    where a.etapa in ('aguardando','agendado','realizado')
      and a.dias && (select array_agg(d::date) from generate_series(p_de, p_ate, interval '1 day') d)
      and (p_montador is null or a.montador_id = p_montador)) end;
$$;
