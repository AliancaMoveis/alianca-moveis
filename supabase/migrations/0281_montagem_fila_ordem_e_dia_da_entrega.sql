-- FILA A AGENDAR · ordem e filtro pelo dia da entrega.
-- O "dia da entrega" é o dia em que a O.S. entrou na coluna do Exact (criado_exact);
-- "dias parados" é quanto tempo faz desde então, contado no horário de São Paulo.
-- Corrige também o limite: antes cortava as linhas ANTES de ordenar, então a lista de 300
-- podia não trazer as mais antigas. Agora filtra, ordena e só então corta.
drop function if exists public.mt_fila(text, text, text, int);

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
        'id', o.id, 'venda', o.venda, 'titulo', o.titulo, 'tipo', o.tipo, 'classe', o.classe,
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
           or coalesce(o.entrega->>'neighbor','') ilike '%' || btrim(p_q) || '%' or o.id::text = btrim(p_q))
    order by n
    limit greatest(1, least(p_limite, 600))) s;
$$;
revoke all on function public.mt_fila(text, text, text, int, text, date, date) from public, anon;
grant execute on function public.mt_fila(text, text, text, int, text, date, date) to authenticated, service_role;
