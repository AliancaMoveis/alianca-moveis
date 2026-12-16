-- 16/12/2026 — Assistente da montagem/frete/financeiro (só leitura, com o Exact ao vivo) — liberado só para a Patrícia Santos (acesso próprio) e a Gestão.
create or replace function public.pode_assistente_montagem() returns boolean
language sql stable security definer set search_path to '' as $$
  select public.tem_acesso('assistente_montagem') or public.eh_gestao();
$$;
revoke all on function public.pode_assistente_montagem() from public, anon;
grant execute on function public.pode_assistente_montagem() to authenticated;

-- romaneios pelo nome do cliente / texto dos itens (usado pela função assistente-montagem com a chave de serviço)
create or replace function public._asst_rom_por_texto(p text) returns setof public.frete_tat_rom
language sql stable security definer set search_path to '' as $$
  select * from public.frete_tat_rom where itens::text ilike '%' || p || '%' or transportadora ilike '%' || p || '%' order by data desc limit 15;
$$;
revoke all on function public._asst_rom_por_texto(text) from public, anon, authenticated;

insert into public.usuario_acessos (usuario_id, acesso)
select '8deec897-0155-4c8b-b083-35235e1d2da9', 'assistente_montagem'
where not exists (select 1 from public.usuario_acessos where usuario_id = '8deec897-0155-4c8b-b083-35235e1d2da9' and acesso = 'assistente_montagem');
