-- Acesso pela FUNÇÃO (setor), não pela pessoa (decisões do Bruno, 16/12/2026).
-- setor_acessos diz o que cada função abre; usuario_acessos continua sendo o que todo o sistema confere,
-- e as linhas que vêm da função são mantidas sozinhas (origem = 'funcao'). Exceção por pessoa: origem = 'pessoa'.

insert into public.setores (id, nome, lib_criar, lib_ver_tudo, lib_cadastros, lib_admin, lib_ver_marketing, ordem, via_callcenter) values
  ('rh', 'RH', false, false, false, false, false, 23, false),
  ('posvenda_rapido', 'Pós-venda rápido', false, false, false, false, false, 7, false),
  ('fretes_escritorio', 'Escritório de fretes (lançamento)', false, false, false, false, false, 24, false)
on conflict (id) do nothing;

alter table public.usuario_acessos add column if not exists origem text not null default 'pessoa' check (origem in ('pessoa','funcao'));

create table if not exists public.setor_acessos (
  setor_id text not null references public.setores(id) on delete cascade,
  acesso text not null,
  criado_em timestamptz not null default now(),
  primary key (setor_id, acesso));
alter table public.setor_acessos enable row level security;
create policy setor_acessos_ler on public.setor_acessos for select to authenticated using ((select public.usuario_ativo()));
create policy setor_acessos_gestao on public.setor_acessos for all to authenticated using (public._so_gestao_setor()) with check (public._so_gestao_setor());
revoke all on public.setor_acessos from anon;
grant select, insert, update, delete on public.setor_acessos to authenticated;

-- refaz o que vem da função para uma pessoa (null = todo mundo); nunca mexe na exceção por pessoa
create or replace function public._acessos_sincronizar(p_usuario uuid default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.usuario_acessos a
   where a.origem = 'funcao' and (p_usuario is null or a.usuario_id = p_usuario)
     and not exists (select 1 from public.usuario_setores us join public.setor_acessos sa on sa.setor_id = us.setor_id
                      where us.usuario_id = a.usuario_id and sa.acesso = a.acesso);
  insert into public.usuario_acessos (usuario_id, acesso, origem)
  select distinct us.usuario_id, sa.acesso, 'funcao'
    from public.usuario_setores us join public.setor_acessos sa on sa.setor_id = us.setor_id
   where p_usuario is null or us.usuario_id = p_usuario
  on conflict (usuario_id, acesso) do nothing;
end $$;
revoke all on function public._acessos_sincronizar(uuid) from public, anon, authenticated;

create or replace function public._trg_acessos_pessoa() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_op <> 'INSERT' then perform public._acessos_sincronizar(old.usuario_id); end if;
  if tg_op <> 'DELETE' then perform public._acessos_sincronizar(new.usuario_id); end if;
  return null;
end $$;
create or replace function public._trg_acessos_funcao() returns trigger
language plpgsql security definer set search_path to '' as $$
begin perform public._acessos_sincronizar(null); return null; end $$;
revoke all on function public._trg_acessos_pessoa() from public, anon, authenticated;
revoke all on function public._trg_acessos_funcao() from public, anon, authenticated;

drop trigger if exists setor_projetista_ck on public.usuario_setores;  -- a regra geral abaixo cobre o projetista
create trigger acessos_da_funcao after insert or update or delete on public.usuario_setores for each row execute function public._trg_acessos_pessoa();
create trigger acessos_da_funcao after insert or update or delete on public.setor_acessos for each statement execute function public._trg_acessos_funcao();

insert into public.setor_acessos (setor_id, acesso) values
  ('gestao','montagem_360'), ('gestao','painel_geral'), ('gestao','rh'), ('gestao','fretes'), ('gestao','fretes_lancar'), ('gestao','encontrar_vendas'), ('gestao','posvenda_rapido'), ('gestao','consulta_produto'),
  ('proprietario','painel_geral'), ('proprietario','consulta_produto'),
  ('rh','rh'), ('controle','montagem'), ('controle','fretes'), ('controle','fretes_lancar'), ('fretes_escritorio','fretes_lancar'),
  ('posvenda_rapido','posvenda_rapido'), ('projetista_checklist','projetista_checklist'),
  ('produtos','consulta_produto'), ('gerente_loja','consulta_produto'), ('atendente_cliente','consulta_produto'), ('callcenter','consulta_produto'),
  ('marketing_operadora','consulta_produto'), ('marketing_supervisao','consulta_produto'), ('anuncios','consulta_produto'),
  ('supervisao','consulta_produto'), ('assistencia','consulta_produto'), ('montagem','consulta_produto')
on conflict do nothing;

-- quem já tinha o acesso e agora o recebe pela função deixa de ser exceção
update public.usuario_acessos a set origem = 'funcao'
 where exists (select 1 from public.usuario_setores us join public.setor_acessos sa on sa.setor_id = us.setor_id where us.usuario_id = a.usuario_id and sa.acesso = a.acesso);

create or replace function public.tem_acesso(k text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.usuario_ativo() and exists (select 1 from public.usuario_acessos a where a.usuario_id = auth.uid() and a.acesso = k) $$;
revoke all on function public.tem_acesso(text) from public, anon;
grant execute on function public.tem_acesso(text) to authenticated, service_role;

-- RH: quem tem a função RH (antes: duas pessoas escritas na regra)
insert into public.usuario_setores (usuario_id, setor_id, ordem)
select us.usuario_id, 'rh', max(us.ordem) + 1 from public.usuario_setores us
 where us.usuario_id = '7443a59e-91ae-4428-baa4-aa159f0bdf0b' and not exists (select 1 from public.usuario_setores x where x.usuario_id = us.usuario_id and x.setor_id = 'rh')
 group by us.usuario_id;
do $$ declare p record; begin
  for p in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' and tablename like 'rh\_%' and qual like '%7443a59e%' loop
    execute format('alter policy %I on %I.%I using ((select public.tem_acesso(''rh''))) with check ((select public.tem_acesso(''rh'')))', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;
alter policy rh_storage_rw on storage.objects using (bucket_id = 'rh' and (select public.tem_acesso('rh'))) with check (bucket_id = 'rh' and (select public.tem_acesso('rh')));

-- Fretes: o escritório lança, o controle (Patrícia) ou a Gestão aprova; quem lançou não aprova o próprio lançamento
alter policy frete_lanc_so_bruno on public.frete_lancamentos using ((select public.tem_acesso('fretes_lancar'))) with check ((select public.tem_acesso('fretes_lancar')));
create or replace function public._trg_frete_lanc() returns trigger
language plpgsql security definer set search_path to '' as $$
declare eu text := public._nome(auth.uid()); aprova boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  aprova := public.tem_acesso('fretes');
  if tg_op = 'INSERT' then new.lancado_por := eu; if new.status <> 'lancado' and not aprova then raise exception 'O lançamento entra em digitação e depois vai para aprovação'; end if; return new; end if;
  if not aprova and old.status in ('enviado', 'aprovado') then raise exception 'Já foi enviado para aprovação: só o controle ou a Gestão mexe'; end if;
  if tg_op = 'DELETE' then return old; end if;
  new.lancado_por := old.lancado_por;
  if new.status = 'aprovado' and old.status is distinct from 'aprovado' then
    if not aprova then raise exception 'Só o controle ou a Gestão aprova o frete'; end if;
    if old.lancado_por = eu and not public._so_gestao_setor() then raise exception 'Quem lançou o frete não pode aprovar o próprio lançamento'; end if;
    new.aprovado_por := eu; new.aprovado_em := now();
  end if;
  return new;
end $$;
revoke all on function public._trg_frete_lanc() from public, anon, authenticated;
create trigger frete_lanc_regra before insert or update or delete on public.frete_lancamentos for each row execute function public._trg_frete_lanc();

-- Busca do cliente pelo CPF: só para quem cadastra solicitação (antes: qualquer usuário ativo)
do $$ declare f text; begin
  f := pg_get_functiondef('public.base_cliente_por_doc(text)'::regprocedure);
  if position('if not public.usuario_ativo() then' in f) = 0 then raise exception 'base_cliente_por_doc mudou'; end if;
  execute replace(f, 'if not public.usuario_ativo() then', 'if not (public.usuario_ativo() and public.tem_lib(''criar'')) then');
end $$;

-- Donos só olham: vendas, reembolsos e fechamentos são decisão do setor Gestão
create or replace function public._dono_so_olha() returns boolean
language sql stable security definer set search_path to '' as $$
  select 'proprietario' = any(public.meus_setores()) and not public._so_gestao_setor() $$;
revoke all on function public._dono_so_olha() from public, anon;
grant execute on function public._dono_so_olha() to authenticated, service_role;
do $$ declare r record; f text; n text; begin
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('aprovar_reembolsos_lote','decidir_itens_venda','decidir_reembolso','desfazer_fechamento_campo','exact_confirmar_venda','fechar_mes_campo','validar_venda','validar_vendas_lote','venda_conf_decidir',
                       'aprovar_pagamento_mkt','cancelar_aprovacao_mkt','ck_recuperacao_decidir','litoral_decidir') loop
    f := pg_get_functiondef(r.oid);
    n := f;
    n := replace(n, 'if not public.eh_gestao() then', 'if not public.eh_gestao() or public._dono_so_olha() then');
    n := replace(n, 'if not public.gere_mkt() then', 'if not public.gere_mkt() or public._dono_so_olha() then');
    n := replace(n, 'if not public.pode_recuperacao_decidir() then', 'if not public.pode_recuperacao_decidir() or public._dono_so_olha() then');
    n := replace(n, 'if not (public.eh_gestao() or ''marketing_supervisao'' = any(public.meus_setores())) then', 'if public._dono_so_olha() or not (public.eh_gestao() or ''marketing_supervisao'' = any(public.meus_setores())) then');
    if n = f then raise exception 'trava não encontrada em %', r.proname; end if;
    execute n;
  end loop;
end $$;

select public._acessos_sincronizar(null);

-- Só a Gestão dá ou tira as funções que abrem dinheiro e dados de funcionário (o TI cadastra o resto)
create or replace function public._setor_restrito(p_setor text) returns boolean
language sql stable security definer set search_path to '' as $$
  -- setores que só a Gestão pode dar ou tirar: Administração, visão global, valores do marketing, Proprietário, dinheiro e RH
  select exists (select 1 from public.setores s where s.id = p_setor and (s.lib_admin or s.lib_ver_tudo or s.lib_ver_marketing or s.id in ('proprietario', 'financeiro')))
      or exists (select 1 from public.setor_acessos a where a.setor_id = p_setor and a.acesso in ('rh', 'montagem', 'fretes', 'fretes_lancar', 'encontrar_vendas', 'painel_geral', 'montagem_360', 'montagem_equipe')) $$;
