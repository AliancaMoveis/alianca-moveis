-- "Enviar ao cliente" (contrato assinado): escolher para qual número vai, pelo WhatsApp da montagem.
-- Trocar o número leva a Conversa 360 inteira deste cliente para ele: o lead e a janela de 24 h eram do
-- número anterior e são zerados, senão o contrato sairia para a pessoa errada.
-- ORDEM: publicar a função kommo-montagem ANTES desta migração e a tela DEPOIS dela.
alter table public.conversa_mt add column if not exists telefone_envio text;
comment on column public.conversa_mt.telefone_envio is 'Número escolhido em "Enviar ao cliente"; nulo = telefone da ficha.';

-- a assinatura muda: sem o drop ficariam duas versões e a chamada com 1 argumento seria ambígua
drop function if exists public.conversa_mt_contrato(text);
create function public.conversa_mt_contrato(p_chamado text, p_telefone text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare c public.chamados; v public.conversa_mt; j jsonb; n int; quem text := public._nome(auth.uid());
        novo text; atual text; para text;
begin
  if not public._pode_conversa_mt() then raise exception 'Sem acesso'; end if;
  select * into c from public.chamados where id = p_chamado;
  if not found then raise exception 'Cliente não encontrado'; end if;
  select count(*) into n from jsonb_array_elements(coalesce(c.tratativa->'checklist'->'termo'->'docsCliente', '[]'::jsonb)) d where coalesce(d->>'path', '') like p_chamado || '/%';
  if n = 0 then raise exception 'Gere o contrato em PDF (e o detalhamento das imagens) antes de enviar'; end if;

  insert into public.conversa_mt (chamado_id, cliente, telefone) values (p_chamado, c.cliente, c.telefone) on conflict (chamado_id) do nothing;
  select * into v from public.conversa_mt where chamado_id = p_chamado for update;
  if nullif(btrim(coalesce(p_telefone, '')), '') is not null then
    novo := regexp_replace(p_telefone, '\D', '', 'g');
    if length(novo) in (12, 13) and left(novo, 2) = '55' then novo := substr(novo, 3); end if;
    if length(novo) not in (10, 11) then raise exception 'Telefone inválido — use DDD + número'; end if;
    atual := regexp_replace(coalesce(v.telefone_envio, c.telefone, ''), '\D', '', 'g');
    if length(atual) in (12, 13) and left(atual, 2) = '55' then atual := substr(atual, 3); end if;
    -- DDD + 8 últimos dígitos: a Kommo guarda números com e sem o nono dígito
    if length(atual) not in (10, 11) or left(atual, 2) || right(atual, 8) <> left(novo, 2) || right(novo, 8) then
      if not public.pode_ck_falar() then raise exception 'Só o setor Checklist, o projetista ou a Gestão escolhem outro número'; end if;
      update public.conversa_mt set telefone_envio = novo, lead_id = null, contato_id = null, abriu_em = null, abriu_por = null, ultima_resposta = null
       where chamado_id = p_chamado returning * into v;
      perform public._reg(p_chamado, '📱 WhatsApp da montagem: a conversa passou para o número ' || public._ex_fone(novo));
    end if;
  end if;
  update public.conversa_mt set docs_pendentes = true, docs_pedido_por = quem, docs_pedido_em = now() where chamado_id = p_chamado;
  para := case when v.telefone_envio is null then coalesce(c.telefone, '') else public._ex_fone(v.telefone_envio) end;

  j := public.conversa_mt_ler(p_chamado);
  if (j->'janela'->>'aberta')::boolean then
    perform public._mt_chamar_kommo(jsonb_build_object('acao', 'cc_docs', 'chamado', p_chamado, 'por', quem));
    perform public._reg(p_chamado, '📨 Documentos enviados pelo WhatsApp da montagem (' || n || ') para ' || para);
    return jsonb_build_object('ok', true, 'agora', true, 'docs', n);
  end if;
  perform public._mt_chamar_kommo(jsonb_build_object('acao', 'cc_abrir', 'chamado', p_chamado, 'por', quem));
  perform public._reg(p_chamado, '📨 Iniciar conversa enviado pelo WhatsApp da montagem para ' || para || ' — os documentos (' || n || ') saem quando o cliente responder');
  return jsonb_build_object('ok', true, 'agora', false, 'docs', n);
end $function$;
grant execute on function public.conversa_mt_contrato(text, text) to authenticated, service_role;

-- iniciar conversa: vale o número escolhido, mesmo que a ficha esteja sem telefone
CREATE OR REPLACE FUNCTION public.conversa_mt_abrir(p_chamado text)
 RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare c public.chamados; quem text := public._nome(auth.uid()); fone text;
begin
  if not public._pode_conversa_mt() then raise exception 'Sem acesso'; end if;
  select * into c from public.chamados where id = p_chamado;
  if not found then raise exception 'Cliente não encontrado'; end if;
  select coalesce((select v.telefone_envio from public.conversa_mt v where v.chamado_id = p_chamado), c.telefone, '') into fone;
  if length(regexp_replace(fone, '\D', '', 'g')) < 10 then raise exception 'Este cliente está sem telefone válido na ficha'; end if;
  return public._mt_chamar_kommo(jsonb_build_object('acao', 'cc_abrir', 'chamado', p_chamado, 'por', quem));
end $function$;

-- o painel da conversa mostra o número para onde ela vai de verdade
CREATE OR REPLACE FUNCTION public.conversa_mt_ler(p_chamado text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.chamados; v public.conversa_mt; msgs jsonb; ultima timestamptz;
begin
  if not public._pode_conversa_mt() then raise exception 'Sem acesso'; end if;
  select * into c from public.chamados where id = p_chamado;
  if not found then raise exception 'Cliente não encontrado'; end if;
  select * into v from public.conversa_mt where chamado_id = p_chamado;
  select coalesce(jsonb_agg(x order by x->>'em'), '[]'::jsonb) into msgs from (
    select jsonb_build_object('de', 'loja', 'por', nullif(e.por, ''),
      'texto', case when e.tipo = 'falhou' then '⚠️ Não saiu: ' || coalesce(e.erro, '')
                    when e.modelo = 'abrir' then '📨 Iniciar conversa (modelo aprovado): ' || coalesce(e.texto, '')
                    else coalesce(e.texto, '') end,
      'em', to_char(e.em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) x
      from public.kommo_eventos e where e.chamado_id = p_chamado and e.canal = 'montagem'
    union all
    select jsonb_build_object('de', 'cliente', 'texto', coalesce(r.texto, ''), 'anexo', r.anexo,
      'em', to_char(r.recebida_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'))
      from public.kommo_resposta r where r.chamado_id = p_chamado and r.decisao like 'conversa 360%') t;
  ultima := v.ultima_resposta;
  return jsonb_build_object('cliente', c.cliente, 'telefone', case when v.telefone_envio is null then c.telefone else public._ex_fone(v.telefone_envio) end,
    'telefoneEnvio', v.telefone_envio, 'pedido', nullif(c.pedido, ''),
    'mensagens', msgs, 'temLead', v.lead_id is not null, 'abriuEm', v.abriu_em, 'docsPendentes', coalesce(v.docs_pendentes, false),
    'janela', jsonb_build_object('aberta', ultima is not null and ultima > now() - interval '24 hours',
      'ultimaDoCliente', case when ultima is null then null else to_char(ultima at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') end,
      'fechaEm', case when ultima is null or ultima <= now() - interval '24 hours' then null
                      else to_char((ultima + interval '24 hours') at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') end));
end $function$;

-- o registro de "enviado para" guarda o número escolhido
CREATE OR REPLACE FUNCTION public._conversa_mt_ok(p_chamado text, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.chamados; para text;
begin
  select * into c from public.chamados where id = p_chamado;
  insert into public.conversa_mt (chamado_id, cliente, telefone) values (p_chamado, c.cliente, c.telefone) on conflict (chamado_id) do nothing;
  update public.conversa_mt set
    lead_id = coalesce(nullif(p->>'lead', '')::bigint, lead_id), contato_id = coalesce(nullif(p->>'contato', '')::bigint, contato_id),
    abriu_em = case when p->>'abriu' = 'true' then now() else abriu_em end, abriu_por = case when p->>'abriu' = 'true' then p->>'por' else abriu_por end,
    docs_pendentes = case when p->>'docs_enviados' = 'true' then false else docs_pendentes end,
    telefone = c.telefone, cliente = c.cliente
  where chamado_id = p_chamado returning coalesce(telefone_envio, c.telefone) into para;
  if p->>'docs_enviados' = 'true' then
    update public.chamados x set tratativa = jsonb_set(x.tratativa, '{checklist,termo,docsCliente}',
      (select coalesce(jsonb_agg(case when coalesce(d->>'path','') like p_chamado || '/%'
          then d || jsonb_build_object('enviado', coalesce(d->'enviado','[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', now(), 'por', coalesce(p->>'por', 'automático'), 'via', 'montagem', 'para', para)))
          else d end), '[]'::jsonb) from jsonb_array_elements(coalesce(x.tratativa->'checklist'->'termo'->'docsCliente','[]'::jsonb)) d)),
      atualizado_em = now()
    where x.id = p_chamado and x.tratativa->'checklist'->'termo' ? 'docsCliente';
  end if;
end $function$;
