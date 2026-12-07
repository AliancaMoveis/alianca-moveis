-- 0336 (aplicado via apply_migration em 07/12/2026) · Pós-venda rápido × Kommo (4º número, só do pós-venda).
-- Nasce desligado (pvr_cfg.kommo.ativo = false). Quando o número existir: preencher funil, fonte, etapas
-- (a_contatar, aguardando), bots.mensagem (robô que manda o modelo UTILITY) e campos.pedido, e ligar "ativo".
create or replace function public._pvr_chamar_kommo(p jsonb) returns bigint
language sql security definer set search_path to '' as $$
  select net.http_post(url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/kommo-posvenda',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo', (select segredo from public.exact_config where id = 1)),
    body := p, timeout_milliseconds := 60000);
$$;
revoke all on function public._pvr_chamar_kommo(jsonb) from public, anon, authenticated;

/** resultado do envio (chamada pela função kommo-posvenda com service role) */
create or replace function public._pvr_kommo_ok(p_numero text, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.pvr_venda set envio_em = now(), envio_status = case when p ? 'erro' then 'erro' else 'enviado' end, envio_erro = p->>'erro',
         kommo_lead = coalesce((p->>'lead')::bigint, kommo_lead), kommo_contato = coalesce((p->>'contato')::bigint, kommo_contato),
         etapa = case when p ? 'erro' or etapa = 'concluido' then etapa else 'aguardando' end, atualizado_em = now()
   where numero = p_numero;
  insert into public.pvr_evento (numero, quem_nome, tipo, texto) values (p_numero, nullif(p->>'por', ''), case when p ? 'erro' then 'whats_erro' else 'whats' end,
    case when p ? 'erro' then '⚠ WhatsApp do pós-venda não enviado: ' || (p->>'erro') else '💬 Mensagem do pós-venda enviada pela Kommo (aguardando o cliente)' end);
end $$;
revoke all on function public._pvr_kommo_ok(text, jsonb) from public, anon, authenticated;
grant execute on function public._pvr_kommo_ok(text, jsonb) to service_role;

/** botão "Enviar pelo WhatsApp do pós-venda" */
create or replace function public.pvr_whats_enviar(p_numero text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  if not coalesce((public.pvr_cfg_valor('kommo')->>'ativo')::boolean, false) then raise exception 'O número do pós-venda na Kommo ainda não está ligado'; end if;
  update public.pvr_venda set envio_status = 'enviando', envio_em = now(), envio_erro = null where numero = p_numero;
  perform public._pvr_chamar_kommo(jsonb_build_object('acao', 'enviar', 'numero', p_numero, 'por', (select nome from public.usuarios where id = auth.uid())));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.pvr_whats_enviar(text) from public, anon;
grant execute on function public.pvr_whats_enviar(text) to authenticated;
