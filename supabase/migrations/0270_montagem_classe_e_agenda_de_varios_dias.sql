-- MONTAGEM · o que falta na estrutura para agendar de verdade (fase de teste, só no 360).
-- Nada é enviado ao Exact e nada é enviado pela Kommo. Nenhuma tela existente muda.
--
-- 1) classe da O.S.: projetado, linha pronta ou misto — o Bruno precisa distinguir, porque
--    muda quem pode montar e quanto tempo leva. A regra veio do próprio Exact:
--    product.type = COMPOSED_PRODUCT (descrição "Promob NNNNNN") é projetado; o resto é linha pronta.
-- 2) agendamento de vários dias: a O.S. de 44 h não cabe num dia. Os dias ficam gravados
--    como lista, SEMPRE SEGUIDOS e com o MESMO MONTADOR — foi o que ficou definido.

create or replace function public._mt_classe(p_bruto jsonb)
returns text language sql immutable set search_path to '' as $$
  select case when n_proj > 0 and n_pron > 0 then 'misto'
              when n_proj > 0 then 'projetado'
              when n_pron > 0 then 'pronta'
              else null end
  from (select
    count(*) filter (where x->'product'->>'type' = 'COMPOSED_PRODUCT') as n_proj,
    count(*) filter (where coalesce(x->'product'->>'type','') not in ('', 'COMPOSED_PRODUCT')) as n_pron
    from jsonb_array_elements(case when jsonb_typeof(p_bruto->'products') = 'array' then p_bruto->'products' else '[]'::jsonb end) x) s;
$$;

alter table public.mt_os add column if not exists classe text;
update public.mt_os set classe = public._mt_classe(bruto) where classe is distinct from public._mt_classe(bruto);
create index if not exists mt_os_fila on public.mt_os (status, tipo, classe);

-- o espelho passa a gravar a classe junto (mesma função de antes, só com a coluna a mais).
-- O corpo completo está no banco; aqui fica o registro da mudança:
--   insert/update de mt_os agora inclui  classe = public._mt_classe(r)

alter table public.mt_agendamento add column if not exists dias date[];
comment on column public.mt_agendamento.dias is
  'Dias reservados, em ordem. Mais de um = montagem de vários dias, seguidos e com o mesmo montador.';

-- porta própria do piloto: só quem tem o acesso "montagem_360".
-- Não mexe em pode_montagem(), que continua valendo para pagamento e agendamentos do Exact.
create or replace function public.pode_mt_agendar()
returns boolean language sql stable security definer set search_path to '' as $$
  select public.usuario_ativo() and exists (
    select 1 from public.usuario_acessos a where a.usuario_id = auth.uid() and a.acesso = 'montagem_360');
$$;
revoke all on function public.pode_mt_agendar() from public, anon;
grant execute on function public.pode_mt_agendar() to authenticated, service_role;

insert into public.usuario_acessos (usuario_id, acesso)
values ('00000000-0000-4000-a000-000000000007', 'montagem_360')
on conflict do nothing;
