-- 0403 Troca obrigatória da senha inicial no login.
-- Quem ainda usa a senha padrão do cadastro só entra no 360 depois de criar uma senha nova (tela em src/telas/Login.tsx).
-- A senha NÃO fica escrita aqui: é copiada do valor padrão já existente em vendedor_cadastrar para a tabela fechada public.segredos.
-- Se a senha padrão mudar um dia, inclua outra linha com chave começando por 'senha_inicial' (a antiga continua valendo para o aviso).
insert into public.segredos (chave, valor, nota)
select 'senha_inicial_1', s.pw, 'Senha padrão do cadastro: quem ainda a usa é obrigado a trocar no login (0403)'
from (select substring(pg_get_functiondef('public.vendedor_cadastrar'::regproc) from 'p_senha text DEFAULT ''([^'']+)''') pw) s
where s.pw is not null
on conflict (chave) do nothing;

-- true = quem está logado ainda usa a senha inicial. Compara com a senha de verdade, então vale para qualquer forma de cadastro
-- ou redefinição, e passa a false sozinha assim que a pessoa troca. Só responde sobre a própria pessoa.
-- Sessão que não entrou por senha (a Gestão em "entrar como") não é cobrada: quem troca é o dono da conta.
create or replace function public.minha_senha_inicial()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(auth.jwt()->'amr', '[]'::jsonb) @> '[{"method":"password"}]'::jsonb
    and exists (
      select 1 from auth.users a join public.segredos s on s.chave like 'senha\_inicial%'
      where a.id = auth.uid() and coalesce(a.encrypted_password, '') <> ''
        and a.encrypted_password = extensions.crypt(s.valor, a.encrypted_password));
$$;
revoke all on function public.minha_senha_inicial() from public, anon;
grant execute on function public.minha_senha_inicial() to authenticated;
