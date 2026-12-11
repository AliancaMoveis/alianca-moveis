-- A consulta de produto (buscar pelo nome, ler o código de barras, ver imagens e fichas) estava
-- presa a uma lista de ids de usuário dentro do código, nos dois lados: pode_produtos() no banco
-- e podeConsultaProduto() na tela. Liberar para alguém novo exigia publicar uma versão.
--
-- Agora existe o acesso extra "consulta_produto", que a Gestão marca no cadastro do usuário —
-- liberar virou um clique. Continua sendo SÓ CONSULTA: editar, importar e tirar de venda seguem
-- com a Gestão e o TI (pode_editar_produto), e liberar o mostruário com os gerentes da loja.
create or replace function public.pode_produtos()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.pode_liberar_mostruario()
    or exists (select 1 from public.usuario_acessos a join public.usuarios u on u.id = a.usuario_id
                where a.usuario_id = auth.uid() and a.acesso = 'consulta_produto' and u.ativo)
    or auth.uid() = any(array['00000000-0000-4000-a000-000000000006','77248fc5-ae30-4e94-9cdd-528d02ce66d6','89bf0975-5c78-4de2-bf17-fe0b6986a638','3b2766ca-cd6f-4377-a65e-e33d9c7082cc']::uuid[])
    or exists (select 1 from public.usuario_setores s join public.usuarios u on u.id = s.usuario_id
      where s.usuario_id = auth.uid() and s.setor_id in ('atendente_cliente', 'callcenter') and u.ativo)
$function$;

-- Haisla (supervisão de marketing), a pedido do Bruno em 11/12/2026, para testar a leitura de
-- código de barras e as imagens dos produtos.
insert into public.usuario_acessos (usuario_id, acesso)
values ('679b081f-b4ea-4062-9151-f1a4b897216f', 'consulta_produto') on conflict do nothing;
