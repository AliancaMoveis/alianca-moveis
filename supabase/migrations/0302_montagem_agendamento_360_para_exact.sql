-- MONTAGEM · 01/12/2026 — 360 → Exact (já aplicada no banco como 0282_mt_agendamento_360_para_exact).
-- O agendamento confirmado no 360 vira evento na agenda da montagem do Exact (POST/PUT/DELETE /events/assemble,
-- as mesmas rotas da tela do Exact). DESLIGADO: só envia quando mt_exact_escrever = true, ou para as O.S.
-- listadas em mt_exact_teste_os. A função de borda é exact-montagem-push.

alter table public.mt_agendamento
  add column if not exists exact_eventos jsonb not null default '[]'::jsonb,
  add column if not exists exact_estado text,
  add column if not exists exact_erro text,
  add column if not exists exact_em timestamptz;

insert into public.montagem_cfg (chave, valor) values ('mt_exact_escrever', 'false'::jsonb), ('mt_exact_teste_os', '[]'::jsonb)
on conflict (chave) do nothing;

create or replace function public._mt_exact_liberado(p_os bigint) returns boolean language sql stable set search_path to '' as $$
  select coalesce((select valor = 'true'::jsonb from public.montagem_cfg where chave = 'mt_exact_escrever'), false)
      or coalesce((select valor @> to_jsonb(p_os) from public.montagem_cfg where chave = 'mt_exact_teste_os'), false);
$$;

create or replace function public._mt_exact_plano(p_os bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare a public.mt_agendamento; o public.mt_os; m public.montadores; hd numeric; hora time; i int; precisa numeric;
        ini timestamptz; des jsonb := '[]'::jsonb;
begin
  if not public._mt_exact_liberado(p_os) then return jsonb_build_object('pular', true, 'motivo', 'envio ao Exact desligado'); end if;
  select * into o from public.mt_os where id = p_os;
  if not found then return jsonb_build_object('pular', true, 'motivo', 'O.S. não está no 360'); end if;
  select * into a from public.mt_agendamento where os_id = p_os;
  if not found then return jsonb_build_object('pular', true, 'motivo', 'sem agendamento no 360'); end if;
  if a.etapa = 'realizado' then return jsonb_build_object('pular', true, 'motivo', 'montagem já realizada'); end if;
  if a.etapa = 'agendado' and a.dias is not null then
    select * into m from public.montadores where id = a.montador_id;
    if m.exact_id is null then return jsonb_build_object('pular', true, 'erro', true, 'motivo', coalesce(m.nome, 'montador') || ' não está ligado a um montador do Exact'); end if;
    hd := public._mt_cap_horas(a.montador_id);
    hora := coalesce(a.agendado_para::time, '08:00'::time);
    for i in 1 .. array_length(a.dias, 1) loop
      precisa := least(hd, greatest(coalesce(a.horas, 0) - hd * (i - 1), 0));
      if precisa <= 0 then precisa := least(hd, 1); end if;
      ini := (a.dias[i] + hora) at time zone 'America/Sao_Paulo';
      des := des || jsonb_build_array(jsonb_build_object('dia', a.dias[i], 'start', ini, 'end', ini + make_interval(mins => (precisa * 60)::int)));
    end loop;
  end if;
  return jsonb_build_object('pular', false, 'fieldReportId', o.id, 'assemblerId', m.exact_id, 'statusOS', o.status,
    'description', coalesce(nullif(btrim(o.titulo), ''), 'O.S. ' || coalesce(o.externo::text, o.id::text)),
    'notes', coalesce(a.obs, ''), 'etapa', a.etapa, 'desejados', des, 'existentes', a.exact_eventos);
end $$;
revoke all on function public._mt_exact_plano(bigint) from public, anon, authenticated;

create or replace function public._mt_exact_ok(p_os bigint, p jsonb) returns void
language sql security definer set search_path to '' as $$
  update public.mt_agendamento set
    exact_eventos = coalesce(p->'eventos', exact_eventos),
    exact_estado = case when jsonb_array_length(coalesce(p->'erros','[]'::jsonb)) > 0 then 'erro' else 'ok' end,
    exact_erro = nullif(left(coalesce((p->'erros')::text, ''), 1000), '[]'),
    exact_em = now(),
    historico = historico || jsonb_build_array(jsonb_build_object('em', now(), 'por', 'Exact', 'o_que', 'exact', 'feitos', p->'feitos', 'erros', p->'erros'))
  where os_id = p_os;
$$;
revoke all on function public._mt_exact_ok(bigint, jsonb) from public, anon, authenticated;

create or replace function public.mt_exact_enviar(p_os bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare cfg record; rid bigint;
begin
  if auth.uid() is not null and not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  if not public._mt_exact_liberado(p_os) then return null; end if;
  select * into cfg from public.exact_config where id = 1;
  if not found then return null; end if;
  update public.mt_agendamento set exact_estado = 'enviando', exact_em = now() where os_id = p_os;
  select net.http_post(url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-montagem-push',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', cfg.segredo),
    body := jsonb_build_object('os', p_os), timeout_milliseconds := 60000) into rid;
  return rid;
end $$;
revoke all on function public.mt_exact_enviar(bigint) from public;
grant execute on function public.mt_exact_enviar(bigint) to authenticated;

create or replace function public._mt_agendamento_exact_trg() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if public._mt_exact_liberado(new.os_id) then perform public.mt_exact_enviar(new.os_id); end if;
  return new;
end $$;

drop trigger if exists mt_agendamento_exact on public.mt_agendamento;
create trigger mt_agendamento_exact
  after insert or update of etapa, dias, montador_id, agendado_para, horas on public.mt_agendamento
  for each row execute function public._mt_agendamento_exact_trg();
