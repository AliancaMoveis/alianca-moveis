-- Checklist agendado para os próximos 3 dias sem medida aprovada: lista única para o alerta de tela e para a rotina de avisos.
-- Conta 3 dias sem o domingo (na sexta, vai até a terça). Medida reaberta volta a contar como não aprovada.
create or replace function public._ck_sem_medida(p_agora timestamp)
returns table (id text, cliente text, pedido text, quando timestamp, projetista text, medida text, etapa text, medidor text, data_medida timestamp, limite date, cobrada timestamptz, reaberta text)
language sql stable security definer set search_path to '' as $$
  with j as (select p_agora::date hoje, p_agora::date + 3 + (case when exists (select 1 from generate_series(1, 3) g where extract(isodow from p_agora::date + g) = 7) then 1 else 0 end) ate)
  select c.id, c.cliente, c.pedido, x.ag, x.k->>'projetista', m.id,
         case when m.id is null then 'sem_ficha' else coalesce(nullif(m.tratativa->'medida'->>'etapa', ''), 'pendente') end,
         coalesce(u.nome, nullif(m.tratativa->'medida'->>'medidorExact', '')), m.data_medida, nullif(left(m.tratativa->'medida'->>'dataLimite', 10), '')::date,
         (m.tratativa->'medida'->>'cobradaEm')::timestamptz, x.k->'medidaReaberta'->>'motivo'
    from j, public.chamados c
    cross join lateral (select c.tratativa->'checklist' k, nullif(c.tratativa->'checklist'->>'agendadoPara', '')::timestamp ag) x
    left join lateral (select d.* from public.chamados d where d.tipo = 'medidas' and (d.id = c.vinculado_a or (nullif(c.pedido, '') is not null and d.pedido = c.pedido))
        and coalesce(d.tratativa->'medida'->>'etapa', '') not in ('liberada', 'cancelada')
        order by (d.id = x.k->'medidaReaberta'->>'medida') desc nulls last,
                 array_position(array['realizada','validar','agendada','em_obra'], d.tratativa->'medida'->>'etapa') nulls last, d.criado_em desc limit 1) m on true
    left join public.usuarios u on u.id = m.medidor_id
   where c.tipo = 'checklist' and c.status <> 'concluida' and x.k->>'etapa' = 'agendado'
     and x.ag >= p_agora - interval '2 hours' and x.ag::date <= j.ate
     and not coalesce((x.k->>'medidaOk')::boolean, false)
     and (x.k ? 'medidaReaberta' or not exists (select 1 from public.chamados l where l.tipo = 'medidas' and (l.id = c.vinculado_a or l.pedido = nullif(c.pedido, '')) and l.tratativa->'medida'->>'etapa' = 'liberada'))
   order by x.ag;
$$;
revoke all on function public._ck_sem_medida(timestamp) from public, anon, authenticated;

create or replace function public.ck_sem_medida()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.eh_sup_medidas() then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.quando) from public._ck_sem_medida((now() at time zone 'America/Sao_Paulo')::timestamp) t), '[]'::jsonb);
end $$;
revoke all on function public.ck_sem_medida() from public, anon;
grant execute on function public.ck_sem_medida() to authenticated;

-- rotina: 08:30, 13:00 e 16:30, menos domingo (antes: só às 9h)
create or replace function public.ck_sem_medida_avisar(p_agora timestamp)
returns void language plpgsql security definer set search_path to '' as $$
declare s text; n int; hj int; txt text; um text;
begin
  if extract(isodow from p_agora) = 7 then return; end if;
  foreach s in array array['08:30', '13:00', '16:30'] loop
    if public._hm(p_agora, s) then
      select count(*), count(*) filter (where t.quando::date <= p_agora::date + 1), string_agg(split_part(t.cliente, ' ', 1) || ' ' || to_char(t.quando, 'DD/MM HH24:MI'), ' · ' order by t.quando), min(t.id)
        into n, hj, txt, um from public._ck_sem_medida(p_agora) t;
      if n > 0 then
        perform public._notificar(public._usuarios_setor(array['medidas_supervisao']),
          '🚨 ' || n || case when n = 1 then ' checklist sem medida aprovada' else ' checklists sem medida aprovada' end || case when hj > 0 then ' · ' || hj || ' até amanhã' else '' end,
          left(txt, 180), case when n = 1 then um end, 'medckalerta:' || p_agora::date || ':' || s);
      end if;
    end if;
  end loop;
end $$;
revoke all on function public.ck_sem_medida_avisar(timestamp) from public, anon, authenticated;

do $do$ declare d text; i int; f int; begin
  d := pg_get_functiondef('public.avisos_rotina_em(timestamp without time zone)'::regprocedure);
  if d like '%ck_sem_medida_avisar%' then return; end if;
  i := position($x$  if public._hm(agora, '09:00') then
    select count(*), string_agg(c.cliente || ' (' ||$x$ in d);
  f := position('  slots := case' in d);
  if i = 0 or f <= i or f - i > 1500 then raise exception 'anchor avisos'; end if;
  execute left(d, i - 1) || E'  perform public.ck_sem_medida_avisar(agora);\n' || substr(d, f);
end $do$;
