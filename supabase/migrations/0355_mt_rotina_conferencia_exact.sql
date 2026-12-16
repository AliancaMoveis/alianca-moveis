-- MONTAGEM · 16/12/2026 — rotina diária (15h15 e 18h15): tudo que está agendado no 360 de hoje em diante tem que estar no Exact.
--  • não está no Exact e o Exact não mexeu nele → reenvia do 360 para o Exact
--  • o Exact recusou por conflito de horário → aperta: procura o primeiro horário livre do mesmo montador no mesmo dia e reenvia
--  • a O.S. está no Exact em outro dia/montador (alguém mudou lá) → NÃO desfaz a mudança: só registra para a equipe olhar
-- Tudo fica em mt_conferencia_log e aparece no alerta da agenda.
create table if not exists public.mt_conferencia_log (
  id bigserial primary key, em timestamptz default now(), rodada uuid, os_id bigint, cliente text, montador text, dia date,
  acao text, detalhe text);
alter table public.mt_conferencia_log enable row level security;

create or replace function public._mt_divergencias() returns table (os_id bigint, cliente text, montador_id uuid, montador text, exact_id bigint, dia date,
  exact_estado text, exact_erro text, no_exact text, n_dias int, horas numeric)
language sql stable security definer set search_path to '' as $$
  select ag.os_id, ag.cliente, ag.mid, ag.nome, ag.exact_id, ag.dia, ag.exact_estado, ag.exact_erro, (select string_agg(coalesce(e.montador,'?') || ' ' || to_char(e.inicio at time zone 'America/Sao_Paulo','DD/MM HH24:MI'), ', ' order by e.inicio)
                from public.mt_evento e where e.os_id = ag.os_id and e.inicio >= current_date and coalesce(e.status,'') <> 'ASSEMBLE_CANCELLED'), ag.nd, ag.hr
  from (select a.os_id, o.cliente, m.id mid, m.nome, m.exact_id, d::date dia, a.exact_estado, a.exact_erro, array_length(a.dias,1) nd, a.horas hr
        from public.mt_agendamento a join public.montadores m on m.id = a.montador_id join public.mt_os o on o.id = a.os_id, unnest(a.dias) d
        where a.etapa = 'agendado' and d::date >= current_date and coalesce(a.exact_estado,'') <> 'enviando') ag
  where not exists (select 1 from public.mt_evento e where e.os_id = ag.os_id and e.assembler_id = ag.exact_id
                      and (e.inicio at time zone 'America/Sao_Paulo')::date = ag.dia and coalesce(e.status,'') <> 'ASSEMBLE_CANCELLED')
$$;
revoke all on function public._mt_divergencias() from public, anon, authenticated;

create or replace function public.mt_rotina_conferencia() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r record; rod uuid := gen_random_uuid(); cap numeric; dur numeric; ini timestamp; achou timestamp; t time; feitos int := 0; ajust int := 0; olhar int := 0; vistos bigint[] := '{}';
begin
  for r in select * from public._mt_divergencias() order by dia loop
    if r.os_id = any(vistos) then continue; end if; vistos := vistos || r.os_id;
    if r.exact_id is null then
      insert into public.mt_conferencia_log (rodada, os_id, cliente, montador, dia, acao, detalhe) values (rod, r.os_id, r.cliente, r.montador, r.dia, 'olhar', 'Montador sem ligação com o Exact');
      olhar := olhar + 1; continue;
    end if;
    if r.no_exact is not null then
      insert into public.mt_conferencia_log (rodada, os_id, cliente, montador, dia, acao, detalhe) values (rod, r.os_id, r.cliente, r.montador, r.dia, 'olhar', 'Mudaram no Exact: ' || r.no_exact || ' — o 360 não desfaz; confirmar e acertar');
      olhar := olhar + 1; continue;
    end if;
    if coalesce(r.exact_erro,'') ilike '%conflita%' then
      if r.n_dias > 1 then
        insert into public.mt_conferencia_log (rodada, os_id, cliente, montador, dia, acao, detalhe) values (rod, r.os_id, r.cliente, r.montador, r.dia, 'olhar', 'Conflito de horário numa montagem de vários dias — reagendar à mão');
        olhar := olhar + 1; continue;
      end if;
      cap := public._mt_cap_horas(r.montador_id); dur := least(cap, greatest(coalesce(r.horas, 1), 1));
      achou := null; t := '07:00';
      while t <= '18:00'::time loop
        ini := r.dia + t;
        if not exists (select 1 from public.mt_evento e where e.assembler_id = r.exact_id and coalesce(e.status,'') <> 'ASSEMBLE_CANCELLED'
                         and e.os_id is distinct from r.os_id
                         and e.inicio < (ini + make_interval(mins => (dur * 60)::int)) at time zone 'America/Sao_Paulo'
                         and e.fim > ini at time zone 'America/Sao_Paulo') then achou := ini; exit; end if;
        t := t + interval '30 minutes';
      end loop;
      if achou is null then
        insert into public.mt_conferencia_log (rodada, os_id, cliente, montador, dia, acao, detalhe) values (rod, r.os_id, r.cliente, r.montador, r.dia, 'olhar', 'Conflito de horário e o dia do montador está cheio — trocar dia ou montador');
        olhar := olhar + 1; continue;
      end if;
      update public.mt_agendamento set agendado_para = achou,
        historico = historico || jsonb_build_array(jsonb_build_object('em', now(), 'por', 'Rotina 360 × Exact', 'o_que', 'ajuste', 'texto', 'O Exact recusou por conflito; horário apertado para ' || to_char(achou, 'DD/MM HH24:MI')))
      where os_id = r.os_id;  -- o gatilho do agendamento reenvia ao Exact
      insert into public.mt_conferencia_log (rodada, os_id, cliente, montador, dia, acao, detalhe) values (rod, r.os_id, r.cliente, r.montador, r.dia, 'ajustado', 'Conflito: novo início ' || to_char(achou, 'HH24:MI') || ' e reenviado ao Exact');
      ajust := ajust + 1; continue;
    end if;
    perform public.mt_exact_enviar(r.os_id);
    insert into public.mt_conferencia_log (rodada, os_id, cliente, montador, dia, acao, detalhe) values (rod, r.os_id, r.cliente, r.montador, r.dia, 'reenviado', coalesce('Antes: ' || left(r.exact_erro, 200), 'Não estava no Exact') || ' — reenviado');
    feitos := feitos + 1;
  end loop;
  insert into public.mt_conferencia_log (rodada, acao, detalhe) values (rod, 'resumo', jsonb_build_object('reenviados', feitos, 'ajustados', ajust, 'olhar', olhar)::text);
  return jsonb_build_object('rodada', rod, 'reenviados', feitos, 'ajustados', ajust, 'olhar', olhar);
end $$;
revoke all on function public.mt_rotina_conferencia() from public, anon, authenticated;

-- a conferência da tela usa a mesma regra
create or replace function public.mt_conferencia_exact() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not (public.pode_mt_agendar() or public.eh_gestao()) then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  return jsonb_build_object(
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object('os', d.os_id, 'cliente', d.cliente, 'montador', d.montador, 'dia', d.dia, 'no_exact', d.no_exact,
        'motivo', case when d.exact_id is null then 'montador não ligado ao Exact' when d.no_exact is not null then 'mudaram no Exact' when d.exact_estado = 'erro' then 'o Exact recusou: ' || left(coalesce(d.exact_erro,''), 160) else 'não está no calendário do Exact' end) order by d.dia)
      from public._mt_divergencias() d), '[]'::jsonb),
    'ultima', (select jsonb_build_object('em', l.em, 'resumo', l.detalhe::jsonb, 'itens', (select coalesce(jsonb_agg(jsonb_build_object('cliente', x.cliente, 'montador', x.montador, 'dia', x.dia, 'acao', x.acao, 'detalhe', x.detalhe)), '[]'::jsonb)
                from public.mt_conferencia_log x where x.rodada = l.rodada and x.acao <> 'resumo'))
               from public.mt_conferencia_log l where l.acao = 'resumo' order by l.em desc limit 1));
end $$;
grant execute on function public.mt_conferencia_exact() to authenticated;

-- 15h15 e 18h15 (Brasília) — 15 min depois da leitura do calendário do Exact que roda às :07 e :37
select cron.unschedule(jobid) from cron.job where jobname = 'montagem-conferencia-360-exact';
select cron.schedule('montagem-conferencia-360-exact', '15 18,21 * * *', $$select public.mt_rotina_conferencia();$$);

-- (ajuste) _mt_divergencias ignora o que foi enviado com sucesso depois da última leitura do calendário do Exact
