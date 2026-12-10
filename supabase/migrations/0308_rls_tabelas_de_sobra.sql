-- Alerta do Supabase em 06/12/2026: "Table publicly accessible — rls_disabled_in_public".
--
-- Nove tabelas de SOBRA (backups e temporárias de operações antigas) tinham ficado sem a trava
-- de acesso por linha. Em tabela do schema public sem essa trava, quem tiver a chave pública do
-- site — que vai no próprio código do 360 e portanto é conhecida — consegue ler e alterar tudo.
--
-- A pior delas: _dup_tmp, com 106.765 linhas de nome e telefone, da limpeza de duplicados do
-- funil do marketing. _dup_lead tinha 47.552 ids de lead; kommo_resposta_replay, 6 mensagens.
-- As outras seis só guardavam estado interno (chave, valor, status), sem dado de pessoa.
--
-- Nenhuma das nove é lida pelo 360 (conferido em todo o src/ e nas edge functions), então ligar
-- a trava e tirar o direito de leitura fecha o acesso de fora sem mexer em nada que funciona.
-- As funções do servidor seguem enxergando tudo: service_role e SECURITY DEFINER passam por cima.
--
-- Ficam de pé, para decisão do Bruno: essas tabelas não servem mais para nada e o certo seria
-- apagá-las. Apagar é definitivo, então não foi feito sem a palavra dele.
alter table public.ck_reset_backup            enable row level security;
alter table public.ck_resposta_lida_backup    enable row level security;
alter table public.ck_teste_liberacao_backup  enable row level security;
alter table public.montagem_lider_backup      enable row level security;
alter table public.kommo_resposta_replay      enable row level security;
alter table public.venda_conf_ck_backup       enable row level security;
alter table public.correcao_data_backup       enable row level security;
alter table public._dup_tmp                   enable row level security;
alter table public._dup_lead                  enable row level security;
revoke all on public.ck_reset_backup, public.ck_resposta_lida_backup, public.ck_teste_liberacao_backup,
             public.montagem_lider_backup, public.kommo_resposta_replay, public.venda_conf_ck_backup,
             public.correcao_data_backup, public._dup_tmp, public._dup_lead from anon, authenticated;
