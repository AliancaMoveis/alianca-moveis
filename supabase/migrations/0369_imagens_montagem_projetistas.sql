-- 17/12/2026 — Imagens da montagem liberada para todo o checklist (pedido do Bruno).
-- O setor "checklist" (Suporte Checklist: Jaqueline, Vânia, Mariana…) já tinha; entram os projetistas. Antes, só o Wagner, por pessoa.
insert into public.setor_acessos (setor_id, acesso) values ('projetista_checklist', 'imagens_montagem') on conflict do nothing;
