-- MONTAGEM · 02/12/2026 — avisos (push + sino) no app do montador.
-- 1) Montagem nova na agenda dele: quando o 360 agenda para ele, ou quando aparece no calendário do Exact uma O.S. nova no nome dele.
-- 2) Perto da hora: resumo do dia às 7h e lembrete ~1 hora antes de cada montagem com horário de expediente.
-- 3) Fechamento dele enviado ao financeiro.
-- 4) Nota fiscal solicitada (valor e e-mail para onde mandar).
-- Só para montador com login no 360 (montadores.usuario_id). A chave de cada aviso evita repetir.

create or replace function public._brl(v numeric) returns text language sql immutable set search_path to '' as $$
  select 'R$ ' || translate(to_char(coalesce(v, 0), 'FM999,999,990.00'), ',.', '.,');
$$;

create or replace function public._mt_avisar_montador(p_montador uuid, p_titulo text, p_corpo text, p_chave text) returns void
language plpgsql security definer set search_path to '' as $$
declare u uuid;
begin
  select usuario_id into u from public.montadores where id = p_montador and ativo;
  if u is null then return; end if;
  perform public._notificar(array[u], p_titulo, p_corpo, null, p_chave);
end $$;
revoke all on function public._mt_avisar_montador(uuid, text, text, text) from public, anon, authenticated;

/* 1a) agendado no 360 */
create or replace function public._trg_mt_agend_avisa() returns trigger
language plpgsql security definer set search_path to '' as $$
declare o public.mt_os;
begin
  if new.etapa = 'agendado' and new.dias is not null and (tg_op = 'INSERT' or old.etapa is distinct from 'agendado'
      or old.montador_id is distinct from new.montador_id or old.dias is distinct from new.dias) then
    select * into o from public.mt_os where id = new.os_id;
    perform public._mt_avisar_montador(new.montador_id, '🔧 Nova montagem na sua agenda',
      coalesce(o.cliente, '') || ' · ' || to_char(new.dias[1], 'DD/MM') || case when array_length(new.dias, 1) > 1 then ' (' || array_length(new.dias, 1) || ' dias)' else '' end
      || coalesce(' · ' || nullif(btrim(coalesce(o.entrega->>'city', '')), ''), ''),
      'mt-novo-' || new.os_id || '-' || new.dias[1]);
  end if;
  return new;
end $$;
drop trigger if exists mt_agendamento_avisa_montador on public.mt_agendamento;
create trigger mt_agendamento_avisa_montador after insert or update of etapa, montador_id, dias on public.mt_agendamento
  for each row execute function public._trg_mt_agend_avisa();

/* 1b) O.S. nova no calendário do Exact no nome dele (só eventos que acabaram de aparecer, de hoje em diante) */
create or replace function public._trg_mt_evento_avisa() returns trigger
language plpgsql security definer set search_path to '' as $$
declare m public.montadores; dia date := (new.inicio at time zone 'America/Sao_Paulo')::date;
begin
  if new.os_id is null or new.inicio < now() - interval '1 hour' then return new; end if;
  select * into m from public.montadores where exact_id = new.assembler_id and usuario_id is not null and ativo;
  if m.id is null then return new; end if;
  perform public._mt_avisar_montador(m.id, '🔧 Nova montagem na sua agenda',
    coalesce(nullif(btrim(new.cliente), ''), 'O.S. ' || coalesce(new.externo, new.os_id)) || ' · ' || to_char(dia, 'DD/MM'),
    'mt-novo-' || new.os_id || '-' || dia);
  return new;
end $$;
drop trigger if exists mt_evento_avisa_montador on public.mt_evento;
create trigger mt_evento_avisa_montador after insert on public.mt_evento
  for each row execute function public._trg_mt_evento_avisa();

/* 2) resumo do dia (7h) e lembrete ~1 h antes — roda a cada 15 min */
create or replace function public.mt_avisos_rotina() returns int
language plpgsql security definer set search_path to '' as $$
declare agora timestamp := (now() at time zone 'America/Sao_Paulo'); hoje date := agora::date; n int := 0; r record;
begin
  -- resumo do dia, a partir das 7h
  if agora::time >= '07:00' then
    for r in
      with itens as (
        select m.id mid, e.os_id os from public.montadores m join public.mt_evento e on e.assembler_id = m.exact_id
         where m.usuario_id is not null and m.ativo and (e.inicio at time zone 'America/Sao_Paulo')::date = hoje
           and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED' and e.os_id is not null
        union
        select a.montador_id, a.os_id from public.mt_agendamento a join public.montadores m on m.id = a.montador_id
         where m.usuario_id is not null and a.etapa = 'agendado' and hoje = any(a.dias))
      select mid, count(distinct os) q from itens group by mid
    loop
      perform public._mt_avisar_montador(r.mid, '📅 Suas montagens de hoje',
        r.q || case when r.q = 1 then ' montagem marcada' else ' montagens marcadas' end || ' para hoje. Abra o app para ver endereços e horários.',
        'mt-dia-' || hoje);
      n := n + 1;
    end loop;
  end if;
  -- lembrete: começa entre 45 e 75 minutos daqui, só com horário de expediente (o Exact tem horários "de mentira" de madrugada)
  for r in
    select m.id mid, e.os_id os, e.cliente, (e.inicio at time zone 'America/Sao_Paulo') ini
      from public.montadores m join public.mt_evento e on e.assembler_id = m.exact_id
     where m.usuario_id is not null and m.ativo and e.os_id is not null and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'
       and (e.inicio at time zone 'America/Sao_Paulo') between agora + interval '45 minutes' and agora + interval '75 minutes'
       and (e.inicio at time zone 'America/Sao_Paulo')::time between '07:00' and '19:00'
  loop
    perform public._mt_avisar_montador(r.mid, '⏰ Montagem daqui a 1 hora',
      coalesce(nullif(btrim(r.cliente), ''), 'O.S. ' || r.os) || ' · ' || to_char(r.ini, 'HH24:MI') || '. Toque para ver o endereço.',
      'mt-1h-' || r.os || '-' || r.ini::date);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.mt_avisos_rotina() from public, anon, authenticated;
select cron.unschedule('montagem-avisos-montador') where exists (select 1 from cron.job where jobname = 'montagem-avisos-montador');
select cron.schedule('montagem-avisos-montador', '*/15 * * * *', $c$select public.mt_avisos_rotina();$c$);

/* 3) fechamento enviado ao financeiro */
create or replace function public._trg_mt_fech_enviado() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r record; pag text;
begin
  if new.enviado_fin_em is not null and (old.enviado_fin_em is null) and new.ativo then
    pag := to_char((public._mt_quinzena(new.de)->>'pagar')::date, 'DD/MM');
    for r in select it.montador_id, coalesce(it.a_pagar, it.total - coalesce(it.descontos, 0)) v from public.montagem_fech_itens it where it.fechamento_id = new.id and it.montador_id is not null loop
      perform public._mt_avisar_montador(r.montador_id, '💰 Seu fechamento foi enviado ao financeiro',
        'De ' || to_char(new.de, 'DD/MM') || ' a ' || to_char(new.ate, 'DD/MM') || ': ' || public._brl(r.v) || '. Pagamento previsto em ' || pag || '.',
        'mt-fech-' || new.id || '-' || r.montador_id);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists montagem_fech_enviado_avisa on public.montagem_fechamentos;
create trigger montagem_fech_enviado_avisa after update of enviado_fin_em on public.montagem_fechamentos
  for each row execute function public._trg_mt_fech_enviado();

/* 4) nota fiscal solicitada */
create or replace function public._trg_mt_nf_solicitada() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.solicitada_em is not null and new.montador_id is not null and (tg_op = 'INSERT' or old.solicitada_em is null) and new.recebida_em is null then
    perform public._mt_avisar_montador(new.montador_id, '🧾 Envie sua nota fiscal',
      'Fechamento de ' || to_char(new.de, 'DD/MM') || ' a ' || to_char(new.ate, 'DD/MM') || ': emita a nota de ' || public._brl(new.valor)
      || ' (só o valor total) e envie para contasapagar@aliancamoveis.com.br.',
      'mt-nf-' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists montagem_nf_avisa on public.montagem_nf;
create trigger montagem_nf_avisa after insert or update of solicitada_em on public.montagem_nf
  for each row execute function public._trg_mt_nf_solicitada();
