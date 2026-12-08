# 0342 — Aprovação em massa travada (07/12/2026)

- 471 aprovações num clique → um único envio para exact-montagem-valores; a função passou do tempo
  (~4m45s) e 76 ficaram "enviando" (o 360 já mostrava aprovada, o Exact ainda em análise).
- mt_analise_decidir agora manda em lotes de 15 por chamada.
- _mt_analise_reenviar(min) reenvia o que ficou "enviando" (lotes de 15). Reenviadas as 76 → todas ok.
  (cron automático para isso foi bloqueado pelo classificador — pendente de aprovação do Bruno)
- mt_analise_fila: limite 900 → 5000 (a tela pede 3000 e filtra o período no navegador).
- Exact: GET tickets/assemble/analysis-approval?startDate&endDate (Conclusão inicial/final) — ação "analise"
  da edge exact-montagem-avulso (só leitura). Conferido 09–25/11: Exact 39 = 360 39, mesmas O.S.

## 08/12 — data de finalização ajustada à mão
- montagem_efet.data_manual_obs: quando preenchida, a leitura do relatório do Exact (_montagem_efet_aplicar) não volta a
  data_finalizacao. Usado nas 4 O.S. do Rafael Lucas finalizadas à meia-noite de 25/11 → 24/11 (pagamento de 10/12).
