-- Chat dos leads: modo aberto (qualquer atendente responde qualquer conversa, sem assumir) e talk_id da Kommo.
-- Aplicada no banco como "lead_chat_g_modo_aberto_talk" (lc_config.aberto, lc_conversa.talk_id, lc_pode_ver/lc_pode_enviar/lc_config_set/lc_modo_aberto/_lc_ingerir atualizadas).
alter table public.lc_config add column if not exists aberto boolean not null default true;
alter table public.lc_conversa add column if not exists talk_id bigint;
