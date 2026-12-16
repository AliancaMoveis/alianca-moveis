-- Chat dos leads: quem responde uma conversa da fila passa a ser o dono dela, sem clicar em "Assumir".
-- Antes isso só acontecia com o chat no modo fechado. Conversa que já tem dona (pega antes, roleta ou
-- pessoa definida pela supervisão no Controle do chat) continua com ela.
do $m$
declare d text := pg_get_functiondef('public.lc_pode_enviar(uuid,uuid)'::regprocedure);
  a text := '  select ultima_entrada_em into ult from public.lc_conversa where id = p_id;';
  n text := $n$  if coalesce(aberto, false) and c.atendente_id is null then
    select u.nome into v_nome from public.usuarios u where u.id = p_uid;
    update public.lc_conversa set atendente_id = p_uid, estado = 'aberta', atribuida_em = now(), redist = 0 where id = p_id and atendente_id is null;
    if found then perform public._lc_sys(p_id, v_nome || ' assumiu a conversa'); end if;
  end if;
$n$;
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'trecho não encontrado'; end if;
  execute replace(d, a, n || a);
end $m$;
