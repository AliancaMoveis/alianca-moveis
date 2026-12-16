-- 16/12/2026 — decisão do Bruno: pedido de assistência feito pelo montador no app do 360 abre a assistência no Exact na hora,
-- do mesmo jeito que o Exact faz (exact-montagem-avulso v13, acao gerar_assist):
--   ticket com valor > 0 → "Solicitação automática" (AUTOMATIC_REQUEST): abre ticket NOVO em Aguardando Peça e o original segue para pagamento
--   ticket com valor 0   → "Assistência integral" (INTEGRAL_SUPPORT): o próprio ticket vai para a assistência (regra do Exact)
insert into public.montagem_cfg (chave, valor, atualizado_em, atualizado_por) values ('mt_assist_envio', '"automatico"'::jsonb, now(), 'Bruno Fiaron')
on conflict (chave) do update set valor = excluded.valor, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
