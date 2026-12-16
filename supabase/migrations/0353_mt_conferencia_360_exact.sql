-- MONTAGEM · 16/12/2026 — conferência: todo agendamento do 360 (de hoje em diante) tem que estar no calendário do Exact,
-- no mesmo montador e no mesmo dia. O que não bate aparece em vermelho na agenda/fila da montagem.
create or replace function public.mt_conferencia_exact() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not (public.pode_mt_agendar() or public.eh_gestao()) then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('os', x.os_id, 'cliente', x.cliente, 'titulo', x.titulo, 'montador', x.montador, 'dia', x.dia,
             'motivo', x.motivo, 'no_exact', x.no_exact) order by x.dia)
    from (
      select ag.*, (select string_agg(coalesce(e.montador,'?') || ' ' || to_char(e.inicio at time zone 'America/Sao_Paulo','DD/MM HH24:MI'), ', ' order by e.inicio)
                    from public.mt_evento e where e.os_id = ag.os_id and e.inicio >= current_date and coalesce(e.status,'') <> 'ASSEMBLE_CANCELLED') no_exact,
             case when ag.exact_id is null then 'montador não ligado ao Exact'
                  when ag.exact_estado = 'erro' then 'o Exact recusou: ' || left(coalesce(ag.exact_erro,''), 160)
                  else 'não está no calendário do Exact neste dia/montador' end motivo
      from (
        select a.os_id, o.cliente, o.titulo, m.nome montador, m.exact_id, d::date dia, a.exact_estado, a.exact_erro
        from public.mt_agendamento a join public.montadores m on m.id = a.montador_id join public.mt_os o on o.id = a.os_id, unnest(a.dias) d
        where a.etapa = 'agendado' and d::date >= current_date
          and coalesce(a.exact_estado,'') <> 'enviando'
      ) ag
      where not exists (select 1 from public.mt_evento e where e.os_id = ag.os_id and e.assembler_id = ag.exact_id
                          and (e.inicio at time zone 'America/Sao_Paulo')::date = ag.dia and coalesce(e.status,'') <> 'ASSEMBLE_CANCELLED')
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.mt_conferencia_exact() from public, anon;
grant execute on function public.mt_conferencia_exact() to authenticated;
