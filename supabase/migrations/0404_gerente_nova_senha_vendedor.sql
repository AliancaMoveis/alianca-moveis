-- 0404 Gerentes de loja e Gestão criam uma senha nova para o vendedor (Controle dos vendedores).
-- Só quem tem apenas a função de vendedor: gerente não mexe na senha de outro gerente, da Gestão etc.
-- A senha inicial não é aceita como senha nova. As sessões abertas do vendedor caem: ele entra de novo com a senha nova.
create or replace function public.vendedor_nova_senha(p_id uuid, p_senha text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public._cadastra_vendedores() then raise exception 'Só os gerentes e a Gestão criam senha nova para o vendedor'; end if;
  if p_id is null or p_id = auth.uid() then raise exception 'Para a sua própria senha, use "Alterar minha senha"'; end if;
  if not public._eh_so_vendedor(p_id) then raise exception 'Os gerentes só trocam a senha de vendedores (este usuário tem outras funções — fale com a Gestão)'; end if;
  if not exists (select 1 from public.usuarios where id = p_id and ativo) then raise exception 'Este vendedor está descadastrado — reative antes'; end if;
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres'; end if;
  if octet_length(p_senha) > 72 then raise exception 'A senha é longa demais'; end if;
  if exists (select 1 from public.segredos s where s.chave like 'senha\_inicial%' and s.valor = p_senha) then raise exception 'Essa é a senha inicial — escolha outra'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_id;
  if not found then raise exception 'Usuário não encontrado'; end if;
  delete from auth.sessions where user_id = p_id;
end $$;
revoke all on function public.vendedor_nova_senha(uuid, text) from public, anon;
grant execute on function public.vendedor_nova_senha(uuid, text) to authenticated;
