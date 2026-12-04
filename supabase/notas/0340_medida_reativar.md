# 0340 — medidas abertas no 360 não saem mais sozinhas + reativar (04/12/2026)
- exact_medidas_aplicar: a limpeza que manda para "fora" medida sem cartão no Exact agora pula origem manual/cc, medida com solicitacaoCC e medida com manterNo360
- medida_reativar(p_id) (sup. medidas ou gestão): etapa fora → volta para a etapa anterior (pendente se não houver), status aberta, manterNo360 = true
- ALM-12327 (Sthefani, venda 1324621) reativada: saiu às 10h09 de 04/12 pela limpeza; veio da solicitação ALM-12320
