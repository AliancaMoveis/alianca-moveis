# 0341 — Regiões dos montadores = Zonas do Exact (04/12/2026)

- Exact: GET /routing-zones?includeInactive=true (tela Regiões › Zonas). ATENÇÃO: a API devolve o cadastro inteiro
  de cada usuário, inclusive o hash da senha — a edge exact-montagem-avulso (ação "zonas") filtra e só grava id/nome.
- Tabela mt_exact_zona (id, nome, ativa, montadores [{id,nome}], municipios[], bairros[], lido_em) — RLS só leitura.
- _mt_zonas_aplicar(p) (service role) grava e liga montadores.exact_id por nome quando faltava.
- cron `montagem-zonas-exact` 09:43 UTC (6h43) + botão "↻ Atualizar do Exact" (mt_zonas_atualizar).
- _mt_zonas(montador), _mt_atende(montador, cidade, bairro) → 2/1/0/null, _mt_zonas_local(cidade, bairro).
- mt_montadores: + zonas, regioes ("CIDADE" ou "CIDADE / BAIRRO").
- mt_distribuir: -40 bairro/cidade da região, -20 cidade, +80 fora da região; devolve naRegiao. Motivo >10 h.
- mt_disponiveis: + naRegiao por montador (ordena região primeiro), zonasCliente; capacidade padrão 8 → 10 h.

## Senioridade (mesma data)
- Exact: GET /users?moduleName=ASSEMBLE_APP&permission=USER → seniorityId (1 Sênior, 2 Pleno, 3 Júnior); GET /seniority.
- montadores.senioridade (ação "senioridade" da edge + _mt_senioridade_aplicar; cron 6h45; botão "Atualizar do Exact").
- _mt_os_nivel(bruto, classe): menor seniorityId dos produtos; projetado/misto = 1 (regra da loja).
- Regra do Exact (tela de agenda): recusa montador com seniorityId > nível do ticket. Aplicado em mt_disponiveis,
  mt_distribuir (_mt_nivel_ok), Agenda dos montadores e aviso no agendamento em massa. mt_fila/mt_ficha devolvem 'nivel'.
