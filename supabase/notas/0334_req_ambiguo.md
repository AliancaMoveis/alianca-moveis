# 0334 — "column reference req is ambiguous" (03/12/2026)
mt_avulso_clientes e mt_cc_pedir: variável `req` com o mesmo nome da coluna em `on conflict (req)`.
Corrigido com `#variable_conflict use_column` no início do corpo das duas funções.
