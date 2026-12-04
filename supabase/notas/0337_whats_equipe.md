# 0337 — WhatsApp da montagem liberado para a equipe (04/12/2026)
- montagem_cfg.mt_whats_equipe = true → _mt_pode_whats() = pode_mt_agendar() e (mt_whats_equipe ou uid em mt_whats_uids)
- novo _mt_pode_massa() = pode_mt_agendar() e uid em mt_whats_uids — usado por mt_distribuir (agendamento em massa continua só gestão)
- Para desligar o WhatsApp da equipe: update montagem_cfg set valor = false where chave = mt_whats_equipe
