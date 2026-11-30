-- MONTAGEM · agendar. Fase de teste: grava só no 360. Nada vai para o Exact nem para a Kommo.
--
-- Regras que ficaram definidas e estão aqui dentro:
--  · a O.S. que não cabe num dia ocupa DIAS SEGUIDOS (os dias úteis do montador) e sempre o MESMO montador;
--  · o dia só é oferecido se o montador tiver as horas livres — capacidade menos o que já está marcado;
--  · férias/atestado/feriado (mt_bloqueio) tiram o dia da conta.

create or replace function public.mt_sugerir(p_os bigint, p_montador uuid, p_de date default null, p_quantos int default 8)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare o public.mt_os; hd numeric; n int; saida jsonb := '[]'::jsonb;
        d0 date := coalesce(p_de, (now() at time zone 'America/Sao_Paulo')::date + 1);
        passo int; dia date; cur date; arr date[]; ok boolean; precisa numeric; i int;
begin
  if not public.pode_mt_agendar() then return '[]'::jsonb; end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O.S. não encontrada'; end if;
  hd := public._mt_cap_horas(p_montador);
  if hd <= 0 then return '[]'::jsonb; end if;
  n := greatest(1, ceil(coalesce(o.horas, 0) / hd)::int);
  for passo in 0..120 loop
    dia := d0 + passo;
    if not public._mt_util(p_montador, dia) then continue; end if;
    arr := '{}'::date[]; cur := dia; ok := true; i := 0;
    while coalesce(array_length(arr, 1), 0) < n loop
      if cur > dia + 45 then ok := false; exit; end if;
      if not public._mt_util(p_montador, cur) then cur := cur + 1; continue; end if;
      if public._mt_bloqueado(p_montador, cur) then ok := false; exit; end if;
      precisa := least(hd, coalesce(o.horas, 0) - hd * i);
      if public.mt_livre(p_montador, cur, p_os) < precisa then ok := false; exit; end if;
      arr := arr || cur; i := i + 1; cur := cur + 1;
    end loop;
    if ok then
      saida := saida || jsonb_build_array(jsonb_build_object(
        'inicio', arr[1], 'dias', to_jsonb(arr), 'n', n, 'horas', o.horas, 'horasDia', hd));
      if jsonb_array_length(saida) >= greatest(1, least(p_quantos, 30)) then exit; end if;
    end if;
  end loop;
  return saida;
end $$;

create or replace function public.mt_agendar(p_os bigint, p_montador uuid, p_dias date[], p_hora text default '08:00',
  p_aguardando boolean default false, p_canal text default 'telefone', p_obs text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.mt_os; m public.montadores; hd numeric; n int; i int; d date; precisa numeric;
        quem text := public._nome(auth.uid()); ini timestamp; et text; ant public.mt_agendamento;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O.S. não encontrada'; end if;
  select * into m from public.montadores where id = p_montador and ativo;
  if not found then raise exception 'Escolha um montador ativo'; end if;
  if p_dias is null or array_length(p_dias, 1) is null then raise exception 'Escolha pelo menos um dia'; end if;
  if array_length(p_dias, 1) > 15 then raise exception 'Mais de 15 dias seguidos não é agendamento, é mudança de plano'; end if;

  hd := public._mt_cap_horas(p_montador);
  n := greatest(1, ceil(coalesce(o.horas, 0) / hd)::int);
  if array_length(p_dias, 1) < n then
    raise exception 'Esta O.S. tem % h e o montador faz % h por dia: precisa de % dia(s)', o.horas, hd, n;
  end if;

  for i in 1 .. array_length(p_dias, 1) loop
    d := p_dias[i];
    if not public._mt_util(p_montador, d) then raise exception '% não é dia de trabalho de %', to_char(d, 'DD/MM'), m.nome; end if;
    if public._mt_bloqueado(p_montador, d) then raise exception '% está bloqueado (férias, atestado ou feriado)', to_char(d, 'DD/MM'); end if;
    precisa := least(hd, coalesce(o.horas, 0) - hd * (i - 1));
    if precisa > 0 and public.mt_livre(p_montador, d, p_os) < precisa then
      raise exception '% não tem % h livres com % (livre: % h)', to_char(d, 'DD/MM'), precisa, m.nome, public.mt_livre(p_montador, d, p_os);
    end if;
    if i > 1 then
      d := p_dias[i - 1] + 1;
      while d < p_dias[i] loop
        if public._mt_util(p_montador, d) and not public._mt_bloqueado(p_montador, d) then
          raise exception 'Os dias precisam ser seguidos — % ficou de fora', to_char(d, 'DD/MM');
        end if;
        d := d + 1;
      end loop;
    end if;
  end loop;

  ini := (p_dias[1]::text || ' ' || coalesce(nullif(btrim(p_hora), ''), '08:00'))::timestamp;
  et := case when p_aguardando then 'aguardando' else 'agendado' end;
  select * into ant from public.mt_agendamento where os_id = p_os;

  insert into public.mt_agendamento as a (os_id, etapa, montador_id, montador_nome, proposta, agendado_para,
      dias, horas, canal, contatos, obs, agendado_por, historico)
  values (p_os, et, p_montador, m.nome, ini, case when p_aguardando then null else ini end,
      p_dias, coalesce(o.horas, 0), nullif(btrim(p_canal), ''), 1, nullif(btrim(p_obs), ''), quem,
      jsonb_build_array(jsonb_build_object('em', now(), 'por', quem, 'o_que', et, 'dias', to_jsonb(p_dias), 'montador', m.nome)))
  on conflict (os_id) do update set
    etapa = excluded.etapa, montador_id = excluded.montador_id, montador_nome = excluded.montador_nome,
    proposta = excluded.proposta, agendado_para = excluded.agendado_para, dias = excluded.dias,
    horas = excluded.horas, canal = coalesce(excluded.canal, a.canal), contatos = a.contatos + 1,
    obs = coalesce(excluded.obs, a.obs), agendado_por = excluded.agendado_por,
    resposta_tipo = null, resposta_texto = null, resposta_em = null,
    historico = a.historico || excluded.historico, atualizado_em = now();

  return jsonb_build_object('ok', true, 'etapa', et, 'dias', to_jsonb(p_dias), 'montador', m.nome,
    'remarcado', ant.os_id is not null);
end $$;

create or replace function public.mt_resposta(p_os bigint, p_tipo text, p_texto text default '')
returns void language plpgsql security definer set search_path to '' as $$
declare quem text := public._nome(auth.uid()); et text;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  if p_tipo not in ('confirmou', 'outra_data', 'em_obra', 'outro') then raise exception 'Resposta inválida'; end if;
  et := case p_tipo when 'confirmou' then 'agendado' when 'outra_data' then 'outra_data'
                    when 'em_obra' then 'local_nao_pronto' else 'aguardando' end;
  update public.mt_agendamento set
    etapa = et,
    agendado_para = case when p_tipo = 'confirmou' then coalesce(agendado_para, proposta) else null end,
    dias = case when p_tipo in ('outra_data', 'em_obra') then null else dias end,
    resposta_tipo = p_tipo, resposta_texto = nullif(btrim(p_texto), ''), resposta_em = now(),
    historico = historico || jsonb_build_array(jsonb_build_object('em', now(), 'por', quem, 'o_que', 'resposta: ' || p_tipo, 'texto', nullif(btrim(p_texto), ''))),
    atualizado_em = now()
  where os_id = p_os;
  if not found then raise exception 'Esta O.S. não está agendada'; end if;
end $$;

create or replace function public.mt_desagendar(p_os bigint, p_motivo text default '')
returns void language plpgsql security definer set search_path to '' as $$
declare quem text := public._nome(auth.uid());
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  update public.mt_agendamento set etapa = 'a_agendar', dias = null, agendado_para = null, proposta = null,
    resposta_tipo = null, resposta_texto = null, resposta_em = null,
    historico = historico || jsonb_build_array(jsonb_build_object('em', now(), 'por', quem, 'o_que', 'desagendado', 'motivo', nullif(btrim(p_motivo), ''))),
    atualizado_em = now()
  where os_id = p_os;
  if not found then raise exception 'Esta O.S. não está agendada'; end if;
end $$;

create or replace function public.mt_capacidade_set(p_montador uuid, p_horas numeric, p_dias int[])
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  if p_horas is null or p_horas <= 0 or p_horas > 16 then raise exception 'Horas por dia entre 1 e 16'; end if;
  insert into public.mt_capacidade (montador_id, horas_dia, dias, atualizado_por, atualizado_em)
  values (p_montador, p_horas, coalesce(p_dias, '{1,2,3,4,5,6}'::int[]), public._nome(auth.uid()), now())
  on conflict (montador_id) do update set horas_dia = excluded.horas_dia, dias = excluded.dias,
    atualizado_por = excluded.atualizado_por, atualizado_em = now();
end $$;

create or replace function public.mt_bloqueio_add(p_montador uuid, p_de date, p_ate date, p_motivo text, p_obs text default '')
returns bigint language plpgsql security definer set search_path to '' as $$
declare novo bigint;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Período inválido'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Diga o motivo do bloqueio'; end if;
  insert into public.mt_bloqueio (montador_id, inicio, fim, motivo, obs, criado_por)
  values (p_montador, p_de::timestamp, (p_ate::text || ' 23:59')::timestamp, btrim(p_motivo), nullif(btrim(p_obs), ''), public._nome(auth.uid()))
  returning id into novo;
  return novo;
end $$;

create or replace function public.mt_bloqueio_remover(p_id bigint)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  delete from public.mt_bloqueio where id = p_id;
end $$;

revoke all on function public.mt_sugerir(bigint, uuid, date, int) from public, anon;
revoke all on function public.mt_agendar(bigint, uuid, date[], text, boolean, text, text) from public, anon;
revoke all on function public.mt_resposta(bigint, text, text) from public, anon;
revoke all on function public.mt_desagendar(bigint, text) from public, anon;
revoke all on function public.mt_capacidade_set(uuid, numeric, int[]) from public, anon;
revoke all on function public.mt_bloqueio_add(uuid, date, date, text, text) from public, anon;
revoke all on function public.mt_bloqueio_remover(bigint) from public, anon;
grant execute on function public.mt_sugerir(bigint, uuid, date, int) to authenticated, service_role;
grant execute on function public.mt_agendar(bigint, uuid, date[], text, boolean, text, text) to authenticated, service_role;
grant execute on function public.mt_resposta(bigint, text, text) to authenticated, service_role;
grant execute on function public.mt_desagendar(bigint, text) to authenticated, service_role;
grant execute on function public.mt_capacidade_set(uuid, numeric, int[]) to authenticated, service_role;
grant execute on function public.mt_bloqueio_add(uuid, date, date, text, text) to authenticated, service_role;
grant execute on function public.mt_bloqueio_remover(bigint) to authenticated, service_role;
