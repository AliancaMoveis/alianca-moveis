# 0332 — carregar_principal: no máximo 3 cargas completas ao mesmo tempo (03/12/2026)
Aplicado direto (DO block com replace no corpo da função). Antes da linha
`select array_agg(c.id) into ids ...` entrou:

    if p_desde is null and not (pg_try_advisory_xact_lock(73600, 1) or pg_try_advisory_xact_lock(73600, 2) or pg_try_advisory_xact_lock(73600, 3)) then
      raise exception 'ocupado: carregando para outras pessoas, tentando de novo' using errcode = 'P0001';
    end if;

Motivo: a carga completa monta ~24 MB de JSON. Depois de uma queda, todos recarregam juntos e o banco
(4 GB) caía de novo — 03/12 18:04 travou e reiniciou 18:11. A tela trata "ocupado" esperando a vez (até 12 tentativas).
