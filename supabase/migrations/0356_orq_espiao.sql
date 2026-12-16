-- Espião: agente do Orquestrador que pesquisa o mercado na internet (concorrentes, formatos, ofertas) e relata o que funciona e o que não.
-- Fica ao lado do Diretor; recebe ordem direta da pessoa ou tarefa do Diretor.
update public.orq_agentes set ordem = ordem + 1 where ordem >= 1 and not exists (select 1 from public.orq_agentes where id = 'espiao');
insert into public.orq_agentes (id, nome, emoji, papel, missao, ordem, ativo, status)
values ('espiao', 'Espião', '🕵️', 'Olho no mercado',
  'Pesquisa na internet o que está acontecendo no mercado de móveis: concorrentes, ofertas, formatos de anúncio, datas e tendências. Diz o que está funcionando, o que não está e o que a Aliança pode aproveitar, sempre com a fonte.', 1, true, 'parado')
on conflict (id) do nothing;
