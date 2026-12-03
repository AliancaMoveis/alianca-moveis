# 0333 — regiões que cada montador atende (03/12/2026)
- tabela `mt_montador_regiao (montador_id, regiao)` — "CIDADE" ou "CIDADE / BAIRRO", tudo maiúsculo
- `_mt_regioes(uuid)`, `_mt_atende(uuid, cidade, bairro)` → 0 não atende · 1 cidade/sem cadastro · 2 bairro exato
- `mt_montador_regioes_salvar(p_montador, p_regioes text[])` (pode_mt_agendar)
- `mt_montadores` devolve `regioes`
- `mt_distribuir`: pula montador que não atende a região; bairro exato −15, região cadastrada −6 na pontuação;
  motivo "nenhum montador escolhido atende <cidade / bairro>"
