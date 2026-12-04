# 0338 — jornada 10 h e tempo de montagem ajustável (04/12/2026)
- _mt_cap_horas: padrão 10 h/dia (era 8); quem tem mt_capacidade continua com o seu (hoje ninguém tem)
- mt_os: horas_manual, horas_exact, horas_manual_por, horas_manual_em + trigger mt_os_horas_manual (before insert/update): com horas_manual, horas = horas_manual mesmo depois da sincronização; o valor do Exact fica em horas_exact
- mt_os_horas(p_os, p_horas) — ajusta; null/0 volta ao do Exact
- mt_ficha devolve horas_manual e horas_exact
