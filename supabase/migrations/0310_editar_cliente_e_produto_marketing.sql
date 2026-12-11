-- 1) Dados do cliente (nome, CPF, telefone, e-mail, endereço) — toda alteração vai para o histórico.
--    Antes: só Gestão e as supervisões. Quem cadastrava a ficha e errava ao digitar ficava sem saída.
--    Agora: quem CADASTROU corrige a ficha dela, e as equipes de marketing, checklist e medidas
--    editam dentro do que enxergam (pode_ver_chamado continua valendo por cima).
create or replace function public.pode_editar_cliente()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.usuario_ativo() and (public.eh_gestao() or public.meus_setores() &&
    array['supervisao','marketing_supervisao','marketing_operadora','checklist','medidas','medidas_supervisao']);
$function$;
-- a conferência de "quem cadastrou" fica em editar_cliente, que é onde a ficha é conhecida:
--   if not (pode_editar_cliente() or c.solicitante_id = auth.uid()) then raise ...

-- 2) Consulta de produto para o marketing inteiro (só consulta: buscar pelo nome, ler o código de
--    barras, ver imagens e fichas). Pelo SETOR, e não por lista de nomes: quem entrar no marketing
--    já nasce com o acesso, e quem sair perde junto.
create or replace function public.pode_produtos()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.pode_liberar_mostruario()
    or exists (select 1 from public.usuario_acessos a join public.usuarios u on u.id = a.usuario_id
                where a.usuario_id = auth.uid() and a.acesso = 'consulta_produto' and u.ativo)
    or auth.uid() = any(array['00000000-0000-4000-a000-000000000006','77248fc5-ae30-4e94-9cdd-528d02ce66d6','89bf0975-5c78-4de2-bf17-fe0b6986a638','3b2766ca-cd6f-4377-a65e-e33d9c7082cc']::uuid[])
    or exists (select 1 from public.usuario_setores s join public.usuarios u on u.id = s.usuario_id
      where s.usuario_id = auth.uid() and u.ativo
        and s.setor_id in ('atendente_cliente', 'callcenter', 'marketing_operadora', 'marketing_supervisao'))
$function$;
-- o setor cobre a Haisla, então o acesso individual dela sai (se mudar de setor, o acesso sai junto)
delete from public.usuario_acessos where usuario_id = '679b081f-b4ea-4062-9151-f1a4b897216f' and acesso = 'consulta_produto';
