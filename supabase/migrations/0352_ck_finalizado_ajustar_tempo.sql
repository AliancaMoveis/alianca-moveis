-- O projetista terminou antes da hora: o setor Checklist encurta o atendimento já finalizado na agenda
-- para colocar outro cliente. Só a duração muda: dia, horário e projetista ficam, porque a recuperação
-- usa esses dados e a sincronia com o Exact reconhece a ficha pelo dia (mudar o dia abriria uma duplicada).
create or replace function public.ck_finalizado_tempo(p_id text, p_dur int)
returns void language plpgsql security definer set search_path to '' as $$
declare c public.chamados; k jsonb; v_ini timestamp; v_ant int;
begin
  if not public.pode_checklist() then raise exception 'Só o setor Checklist ou a Gestão alteram a agenda'; end if;
  select * into c from public.chamados where id = p_id for update;
  if not found or c.tipo <> 'checklist' then raise exception 'Checklist não encontrado'; end if;
  k := coalesce(c.tratativa->'checklist', '{}'::jsonb);
  if coalesce(k->>'etapa', '') <> 'realizado' then raise exception 'Este ajuste é só para checklist já finalizado'; end if;
  v_ini := nullif(k->>'agendadoPara', '')::timestamp;
  if v_ini is null then raise exception 'Este checklist não tem horário na agenda'; end if;
  if p_dur is null or p_dur < 30 or p_dur > 660 then raise exception 'Duração inválida'; end if;
  v_ant := coalesce(nullif(k->>'duracaoMin', '')::int, 120);
  if v_ant = p_dur then raise exception 'Nada foi alterado'; end if;
  perform set_config('alianca.exact', '1', true);
  update public.chamados set tratativa = jsonb_set(tratativa, '{checklist}', k || jsonb_build_object(
    'duracaoMin', p_dur, 'duracaoAgendada', coalesce(nullif(k->>'duracaoAgendada', '')::int, v_ant))) where id = p_id;
  perform public._reg(p_id, '🔓 Agenda ajustada depois de finalizado: ' || to_char(v_ini, 'DD/MM HH24:MI') || ' até '
    || to_char(v_ini + make_interval(mins => v_ant), 'HH24:MI') || ' → até ' || to_char(v_ini + make_interval(mins => p_dur), 'HH24:MI'));
  perform set_config('alianca.exact', '', true);
end $$;
revoke all on function public.ck_finalizado_tempo(text, int) from public, anon;
grant execute on function public.ck_finalizado_tempo(text, int) to authenticated;
