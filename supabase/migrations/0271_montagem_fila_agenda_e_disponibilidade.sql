-- MONTAGEM · o que a tela lê: a fila a agendar, os montadores com capacidade e a agenda.
-- Tudo por RPC, sob demanda. Nada entra no estado global do 360 — a tela carrega só o que mostra.

alter table public.mt_capacidade alter column dias set default '{1,2,3,4,5,6}'::int[];

create or replace function public._mt_cap_horas(p_montador uuid)
returns numeric language sql stable set search_path to '' as $$
  select coalesce((select horas_dia from public.mt_capacidade where montador_id = p_montador), 8);
$$;
create or replace function public._mt_cap_dias(p_montador uuid)
returns int[] language sql stable set search_path to '' as $$
  select coalesce((select dias from public.mt_capacidade where montador_id = p_montador), '{1,2,3,4,5,6}'::int[]);
$$;
create or replace function public._mt_util(p_montador uuid, p_dia date)
returns boolean language sql stable set search_path to '' as $$
  select extract(dow from p_dia)::int = any(public._mt_cap_dias(p_montador));
$$;
create or replace function public._mt_bloqueado(p_montador uuid, p_dia date)
returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from public.mt_bloqueio b
    where (b.montador_id is null or b.montador_id = p_montador)
      and p_dia >= b.inicio::date and p_dia <= b.fim::date);
$$;
/** horas já reservadas do montador naquele dia. Numa montagem de vários dias cada dia
 *  consome a capacidade cheia, menos o último, que fica com o resto. */
create or replace function public._mt_ocupado(p_montador uuid, p_dia date, p_menos_os bigint default null)
returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(least(public._mt_cap_horas(p_montador),
                            greatest(a.horas - public._mt_cap_horas(p_montador) * (d.i - 1), 0))), 0)
  from public.mt_agendamento a
  cross join lateral (select i from generate_subscripts(a.dias, 1) i where a.dias[i] = p_dia) d
  where a.montador_id = p_montador and a.etapa in ('aguardando', 'agendado')
    and (p_menos_os is null or a.os_id <> p_menos_os);
$$;
create or replace function public.mt_livre(p_montador uuid, p_dia date, p_menos_os bigint default null)
returns numeric language sql stable security definer set search_path to '' as $$
  select case when not public._mt_util(p_montador, p_dia) or public._mt_bloqueado(p_montador, p_dia) then 0
              else greatest(public._mt_cap_horas(p_montador) - public._mt_ocupado(p_montador, p_dia, p_menos_os), 0) end;
$$;

create or replace function public._mt_endereco(p_ent jsonb)
returns text language sql immutable set search_path to '' as $$
  select nullif(btrim(concat_ws(' · ',
    nullif(btrim(concat_ws(' - ', nullif(btrim(coalesce(p_ent->>'street','')), ''), nullif(btrim(coalesce(p_ent->>'add','')), ''))), ''),
    nullif(btrim(concat_ws(', ', nullif(btrim(coalesce(p_ent->>'neighbor','')), ''),
      nullif(btrim(coalesce(p_ent->>'city','')) || case when btrim(coalesce(p_ent->>'state','')) <> '' then '-' || btrim(p_ent->>'state') else '' end, ''))), ''),
    nullif(btrim(coalesce(p_ent->>'zipCode','')), ''))), '');
$$;

create or replace function public.mt_fila(p_tipo text default '', p_classe text default '', p_q text default '', p_limite int default 200)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by x->>'prioridade' desc nulls last, (x->>'idade')::int desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', o.id, 'venda', o.venda, 'titulo', o.titulo, 'tipo', o.tipo, 'classe', o.classe,
      'cliente', o.cliente, 'doc', o.cliente_doc, 'tel1', o.telefone1, 'tel2', o.telefone2,
      'endereco', public._mt_endereco(o.entrega), 'cidade', btrim(coalesce(o.entrega->>'city','')),
      'bairro', btrim(coalesce(o.entrega->>'neighbor','')), 'horas', o.horas, 'valor', o.valor,
      'conflito', o.conflito_end, 'pai', o.pai_id, 'prioridade', o.prioridade,
      'idade', greatest(0, (current_date - o.criado_exact::date)),
      'criado', o.criado_exact, 'montador', o.owner_nome, 'indisponivel', o.indisponivel) as x
    from public.mt_os o
    left join public.mt_agendamento a on a.os_id = o.id
    where public.pode_mt_agendar()
      and o.status = 'ASSEMBLE_PENDING_SCHEDULE'
      and coalesce(a.etapa, 'a_agendar') in ('a_agendar', 'outra_data', 'local_nao_pronto')
      and (p_tipo = '' or o.tipo = p_tipo)
      and (p_classe = '' or coalesce(o.classe, '') = p_classe)
      and (btrim(p_q) = '' or o.cliente ilike '%' || btrim(p_q) || '%' or coalesce(o.venda,'') ilike '%' || btrim(p_q) || '%'
           or o.titulo ilike '%' || btrim(p_q) || '%' or coalesce(o.entrega->>'city','') ilike '%' || btrim(p_q) || '%'
           or coalesce(o.entrega->>'neighbor','') ilike '%' || btrim(p_q) || '%' or o.id::text = btrim(p_q))
    limit greatest(1, least(p_limite, 500))) s;
$$;

create or replace function public.mt_fila_resumo()
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '{}'::jsonb else (
    select jsonb_build_object(
      'total', count(*),
      'normal', count(*) filter (where o.tipo = 'normal'),
      'assistencia', count(*) filter (where o.tipo = 'assistencia'),
      'avulsa', count(*) filter (where o.tipo = 'avulsa'),
      'projetado', count(*) filter (where o.classe = 'projetado'),
      'pronta', count(*) filter (where o.classe = 'pronta'),
      'misto', count(*) filter (where o.classe = 'misto'),
      'conflito', count(*) filter (where o.conflito_end),
      'varios_dias', count(*) filter (where o.horas > 8),
      'velhas', count(*) filter (where o.criado_exact < now() - interval '90 days'),
      'espelho', (select max(visto_em) from public.mt_os))
    from public.mt_os o left join public.mt_agendamento a on a.os_id = o.id
    where o.status = 'ASSEMBLE_PENDING_SCHEDULE' and coalesce(a.etapa,'a_agendar') in ('a_agendar','outra_data','local_nao_pronto')) end;
$$;

create or replace function public.mt_montadores(p_de date default null, p_ate date default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'nome', m.nome, 'telefone', m.telefone, 'regiao', m.regiao,
      'horasDia', public._mt_cap_horas(m.id), 'dias', public._mt_cap_dias(m.id),
      'temCap', exists (select 1 from public.mt_capacidade c where c.montador_id = m.id),
      'agendadas', (select count(*) from public.mt_agendamento a where a.montador_id = m.id and a.etapa in ('aguardando','agendado')),
      'horasPeriodo', (select coalesce(sum(a.horas), 0) from public.mt_agendamento a
         where a.montador_id = m.id and a.etapa in ('aguardando','agendado')
           and (p_de is null or a.dias[1] >= p_de) and (p_ate is null or a.dias[1] <= p_ate)),
      'bloqueios', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'de', b.inicio::date, 'ate', b.fim::date, 'motivo', b.motivo) order by b.inicio), '[]'::jsonb)
         from public.mt_bloqueio b where (b.montador_id = m.id or b.montador_id is null) and b.fim >= now() - interval '7 days')
    ) order by m.nome), '[]'::jsonb)
    from public.montadores m where m.ativo) end;
$$;

create or replace function public.mt_agenda(p_de date, p_ate date, p_montador uuid default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'os', a.os_id, 'etapa', a.etapa, 'montador', a.montador_id, 'montadorNome', a.montador_nome,
      'dias', a.dias, 'inicio', a.agendado_para, 'proposta', a.proposta, 'horas', a.horas,
      'canal', a.canal, 'resposta', a.resposta_tipo, 'obs', a.obs,
      'cliente', o.cliente, 'venda', o.venda, 'tipo', o.tipo, 'classe', o.classe,
      'endereco', public._mt_endereco(o.entrega), 'cidade', btrim(coalesce(o.entrega->>'city','')),
      'tel1', o.telefone1, 'tel2', o.telefone2, 'valor', o.valor, 'conflito', o.conflito_end
    ) order by a.dias[1], a.montador_nome), '[]'::jsonb)
    from public.mt_agendamento a join public.mt_os o on o.id = a.os_id
    where a.etapa in ('aguardando','agendado','realizado')
      and a.dias && (select array_agg(d::date) from generate_series(p_de, p_ate, interval '1 day') d)
      and (p_montador is null or a.montador_id = p_montador)) end;
$$;

revoke all on function public.mt_fila(text, text, text, int) from public, anon;
revoke all on function public.mt_fila_resumo() from public, anon;
revoke all on function public.mt_montadores(date, date) from public, anon;
revoke all on function public.mt_agenda(date, date, uuid) from public, anon;
revoke all on function public.mt_livre(uuid, date, bigint) from public, anon;
grant execute on function public.mt_fila(text, text, text, int) to authenticated, service_role;
grant execute on function public.mt_fila_resumo() to authenticated, service_role;
grant execute on function public.mt_montadores(date, date) to authenticated, service_role;
grant execute on function public.mt_agenda(date, date, uuid) to authenticated, service_role;
grant execute on function public.mt_livre(uuid, date, bigint) to authenticated, service_role;
