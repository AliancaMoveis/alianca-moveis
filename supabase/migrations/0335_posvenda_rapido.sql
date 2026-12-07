-- 0335 (aplicado via apply_migration em 07/12/2026, em duas partes: 0335a tabelas e 0335b funções) · PÓS-VENDA RÁPIDO (Checklist Linha Pronta) — novo setor, 07/12/2026.
--
-- Objetivo: falar com o cliente vendido no dia anterior, antes de ele ligar no call center.
-- O maior erro está na informação passada na venda (prazo prometido, entrega junto com montagem,
-- horário de entrega, canal de atendimento). O setor corrige na hora ("solução imediata pelo setor")
-- e registra o que estava errado, por item e por vendedor.
--
-- · pvr_venda    1 linha por venda (ID do Exact = "pedido" nos chamados). Entra sozinha:
--                venda da loja (Incluído por VENDAS01) SEM ticket de checklist = linha pronta.
--                Se depois aparecer ticket de checklist, a venda sai da fila (era projetado).
-- · pvr_evento   tudo o que aconteceu com a venda no setor (tentativas, conclusão, mensagens).
-- · pvr_cfg      roteiro (itens do checklist, editável pela Gestão), início da fila e canal Kommo.
--                O canal Kommo nasce DESLIGADO: é um 4º número, só do pós-venda — não mistura com
--                anúncios, checklist e montagem.
-- Acesso: Gestão ou o acesso "posvenda_rapido" (usuario_acessos). Resumo da venda (sem valores)
-- fica visível para qualquer usuário ativo, para aparecer na ficha do chamado do call center.

create table if not exists public.pvr_venda (
  numero         text primary key,
  cliente        text,
  doc            text,
  telefone       text,
  vendedor       text,
  endereco       text,
  valor          numeric,
  situacao       text,
  incluida_em    timestamptz,
  dia_venda      date,
  etapa          text not null default 'a_contatar'
                 check (etapa in ('a_contatar','tentando','aguardando','concluido','sem_contato','fora')),
  fora_motivo    text,
  tentativas     int not null default 0,
  ultima_tentativa timestamptz,
  respostas      jsonb not null default '{}'::jsonb,   -- { item: { r: ok|div|na, oque, solucao, resolvido } }
  prazo_prometido text,
  obs            text,
  resp_id        uuid,
  resp_nome      text,
  concluido_em   timestamptz,
  concluido_por  text,
  kommo_lead     bigint,
  kommo_contato  bigint,
  envio_status   text,
  envio_em       timestamptz,
  envio_erro     text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists pvr_venda_dia on public.pvr_venda (dia_venda);
create index if not exists pvr_venda_etapa on public.pvr_venda (etapa);
create index if not exists pvr_venda_doc on public.pvr_venda (doc);

create table if not exists public.pvr_evento (
  id        bigserial primary key,
  numero    text not null,
  quando    timestamptz not null default now(),
  quem_id   uuid,
  quem_nome text,
  tipo      text not null,
  texto     text,
  dados     jsonb
);
create index if not exists pvr_evento_num on public.pvr_evento (numero, quando);

create table if not exists public.pvr_cfg (
  chave         text primary key,
  valor         jsonb,
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);

alter table public.pvr_venda  enable row level security;
alter table public.pvr_evento enable row level security;
alter table public.pvr_cfg    enable row level security;

create or replace function public.pode_pvr() returns boolean
language sql stable security definer set search_path to '' as $$
  select public.usuario_ativo() and (
    exists (select 1 from public.usuario_setores s where s.usuario_id = auth.uid() and s.setor_id = 'gestao')
    or exists (select 1 from public.usuario_acessos a where a.usuario_id = auth.uid() and a.acesso = 'posvenda_rapido'));
$$;
revoke all on function public.pode_pvr() from public, anon;
grant execute on function public.pode_pvr() to authenticated;

do $$ begin create policy pvr_venda_ver  on public.pvr_venda  for select to authenticated using (public.pode_pvr()); exception when duplicate_object then null; end $$;
do $$ begin create policy pvr_evento_ver on public.pvr_evento for select to authenticated using (public.pode_pvr()); exception when duplicate_object then null; end $$;
do $$ begin create policy pvr_cfg_ver    on public.pvr_cfg    for select to authenticated using (public.pode_pvr()); exception when duplicate_object then null; end $$;

-- ───────────────────────────── configuração inicial
insert into public.pvr_cfg (chave, valor) values
 ('inicio', '"2026-12-06"'::jsonb),
 ('max_tentativas', '3'::jsonb),
 ('sac', '"(41) 3316-9080"'::jsonb),
 ('kommo', '{"ativo": false, "funil": null, "fonte": null, "waba": null, "etapas": {}, "bots": {}, "campos": {}}'::jsonb),
 ('roteiro', $j$[
  {"id":"prazo","tipo":"prazo","titulo":"Prazo de entrega","fala":"O vendedor te passou algum prazo de entrega? Os produtos de linha pronta dependem do prazo do fornecedor, que não nos passa uma data fechada. Assim que o seu pedido chegar ao nosso depósito, nós entramos em contato para agendar a entrega."},
  {"id":"entrega_montagem","tipo":"informar","titulo":"Entrega e montagem são separadas","fala":"A entrega e a montagem acontecem em dias diferentes: primeiro entregamos os móveis e depois o montador vai até você."},
  {"id":"horario","tipo":"informar","titulo":"Entrega sem horário marcado","fala":"A entrega é feita no dia agendado, mas não tem horário marcado. É importante ter um maior de idade no endereço durante o dia."},
  {"id":"prazo_montagem","tipo":"informar","titulo":"Agendamento da montagem (até 5 dias)","fala":"Depois da entrega, temos até 5 dias para agendar o montador. Nós entramos em contato para combinar o dia."},
  {"id":"canal","tipo":"informar","titulo":"Canal oficial: SAC","fala":"Para qualquer dúvida sobre o seu pedido, o nosso canal oficial é o SAC: (41) 3316-9080. Guarde esse número."},
  {"id":"endereco","tipo":"conferir","titulo":"Endereço de entrega","fala":"Vamos confirmar o endereço de entrega: {endereco}. Está certo? Tem algum ponto de referência, escada ou elevador?"},
  {"id":"telefone","tipo":"conferir","titulo":"Telefones de contato","fala":"Os telefones para contato são {telefone}. Estão certos?"},
  {"id":"produtos","tipo":"conferir","titulo":"Produtos, cores e quantidades","fala":"Vamos conferir o que você comprou: produtos, cores e quantidades estão de acordo com o que você combinou com o vendedor?"},
  {"id":"montagem","tipo":"conferir","titulo":"Montagem combinada na venda","fala":"O que foi combinado sobre a montagem dos móveis? (incluída ou não)"},
  {"id":"duvidas","tipo":"conferir","titulo":"Outras dúvidas ou reclamação","fala":"Ficou alguma dúvida ou tem algo que não ficou claro na compra?"}
 ]$j$::jsonb)
on conflict (chave) do nothing;

-- obs.: o nome não pode ser "_pvr_cfg" — o Postgres já usa esse nome para o tipo array da tabela pvr_cfg.
create or replace function public.pvr_cfg_valor(p_chave text) returns jsonb
language sql stable security definer set search_path to '' as $$ select c.valor from public.pvr_cfg c where c.chave = p_chave $$;
revoke all on function public.pvr_cfg_valor(text) from public, anon, authenticated;

create or replace function public._pvr_ev(p_num text, p_tipo text, p_texto text, p_dados jsonb default null) returns void
language sql security definer set search_path to '' as $$
  insert into public.pvr_evento (numero, quem_id, quem_nome, tipo, texto, dados)
  values (p_num, auth.uid(), (select nome from public.usuarios where id = auth.uid()), p_tipo, p_texto, p_dados);
$$;
revoke all on function public._pvr_ev(text, text, text, jsonb) from public, anon, authenticated;

-- ───────────────────────────── fila automática (relatório de vendas do Exact)
create or replace function public.pvr_sincronizar() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare ini date := coalesce((public.pvr_cfg_valor('inicio') #>> '{}'::text[])::date, current_date - 1); n_novos int; n_fora int;
begin
  with v as (
    select r.numero, r.linha,
           (to_timestamp(r.linha->>'IncluidaEm', 'DD/MM/YYYY HH24:MI')::timestamp) at time zone 'America/Sao_Paulo' as incl
      from public.exact_vendas_rel r
     where coalesce(r.linha->>'Incluído por', '') = 'VENDAS01'
       and coalesce(r.linha->>'IncluidaEm', '') ~ '^\d{2}/\d{2}/\d{4}'
       and to_date(left(r.linha->>'IncluidaEm', 10), 'DD/MM/YYYY') >= ini
       and coalesce(r.linha->>'SituaçãoVenda', '') !~* 'cancel'
       and not exists (select 1 from public.exact_ticket t where t.sale_id = r.numero)
  ), ins as (
    insert into public.pvr_venda (numero, cliente, doc, telefone, vendedor, endereco, valor, situacao, incluida_em, dia_venda)
    select v.numero, v.linha->>'Cliente', regexp_replace(coalesce(v.linha->>'CPFCNPJCli', ''), '\D', '', 'g'),
           nullif(concat_ws(' / ', nullif(v.linha->>'ClienteTel1', ''), nullif(v.linha->>'ClienteTel2', '')), ''),
           v.linha->>'Vendedor', nullif(v.linha->>'Orçamento', ''),
           nullif(v.linha->>'ValorTotal', '')::numeric, v.linha->>'SituaçãoVenda', v.incl, (v.incl at time zone 'America/Sao_Paulo')::date
      from v
    on conflict (numero) do update set situacao = excluded.situacao, valor = excluded.valor,
           telefone = coalesce(excluded.telefone, public.pvr_venda.telefone), endereco = coalesce(excluded.endereco, public.pvr_venda.endereco)
    returning (xmax = 0) as novo
  )
  select count(*) filter (where novo) into n_novos from ins;

  -- ganhou ticket de checklist depois (era projetado) ou foi cancelada: sai da fila se ninguém concluiu
  with f as (
    update public.pvr_venda p set etapa = 'fora', atualizado_em = now(),
           fora_motivo = case when exists (select 1 from public.exact_ticket t where t.sale_id = p.numero) then 'projetado (tem ticket de checklist)' else 'venda cancelada' end
     where p.etapa in ('a_contatar', 'tentando', 'aguardando')
       and (exists (select 1 from public.exact_ticket t where t.sale_id = p.numero)
            or exists (select 1 from public.exact_vendas_rel r where r.numero = p.numero and coalesce(r.linha->>'SituaçãoVenda', '') ~* 'cancel'))
    returning p.numero, p.fora_motivo)
  select count(*) into n_fora from (select public._pvr_ev(f.numero, 'fora', 'Saiu da fila: ' || f.fora_motivo) from f) x;

  return jsonb_build_object('novos', n_novos, 'fora', n_fora);
end $$;
revoke all on function public.pvr_sincronizar() from public, anon;
grant execute on function public.pvr_sincronizar() to authenticated;

do $$ begin perform cron.unschedule('pvr-sincronizar'); exception when others then null; end $$;
select cron.schedule('pvr-sincronizar', '55 10-23 * * *', 'select public.pvr_sincronizar()');

-- ───────────────────────────── telas
create or replace function public.pvr_lista(p_de date, p_ate date, p_etapas text[] default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  return coalesce((select jsonb_agg(x order by x->>'incluida_em') from (
    select to_jsonb(p) - 'respostas' || jsonb_build_object(
      'divergencias', (select count(*) from jsonb_each(p.respostas) e where e.value->>'r' = 'div'),
      'respondidos', (select count(*) from jsonb_each(p.respostas) e where e.value->>'r' in ('ok','div','na')),
      'chamados', (select count(*) from public.chamados c where trim(c.pedido) = p.numero
                     or (p.doc <> '' and regexp_replace(coalesce(c.cliente_doc, ''), '\D', '', 'g') = p.doc)),
      'outras_vendas', (select count(*) from public.exact_vendas_rel r where r.numero <> p.numero and p.doc <> ''
                     and regexp_replace(coalesce(r.linha->>'CPFCNPJCli', ''), '\D', '', 'g') = p.doc)) as x
      from public.pvr_venda p
     where p.dia_venda between p_de and p_ate and (p_etapas is null or p.etapa = any(p_etapas))) s), '[]'::jsonb);
end $$;
revoke all on function public.pvr_lista(date, date, text[]) from public, anon;
grant execute on function public.pvr_lista(date, date, text[]) to authenticated;

/** ficha: a venda + tudo o que o 360 sabe do cliente (chamados, outras vendas, checklist, montagem, eventos) */
create or replace function public.pvr_ficha(p_numero text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare p public.pvr_venda; tels text[];
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  select * into p from public.pvr_venda where numero = p_numero;
  if p.numero is null then raise exception 'Venda % não está no pós-venda rápido', p_numero; end if;
  select array_agg(distinct right(d, 8)) into tels from (select regexp_replace(t, '\D', '', 'g') d from unnest(string_to_array(coalesce(p.telefone, ''), '/')) t) z where length(d) >= 8;
  return jsonb_build_object(
    'venda', to_jsonb(p),
    'roteiro', public.pvr_cfg_valor('roteiro'),
    'sac', public.pvr_cfg_valor('sac') #>> '{}'::text[],
    'max_tentativas', public.pvr_cfg_valor('max_tentativas'),
    'kommo_ativo', coalesce((public.pvr_cfg_valor('kommo')->>'ativo')::boolean, false),
    'chamados', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'setor', c.setor_destino, 'status', c.status,
          'criado_em', c.criado_em, 'motivo', left(coalesce(c.motivo, ''), 300), 'pedido', c.pedido, 'solicitante', c.solicitante_nome,
          'mesma_venda', trim(c.pedido) = p.numero) order by c.criado_em desc)
        from public.chamados c
       where trim(c.pedido) = p.numero
          or (p.doc <> '' and regexp_replace(coalesce(c.cliente_doc, ''), '\D', '', 'g') = p.doc)
          or (tels is not null and exists (select 1 from unnest(tels) t where regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g') like '%' || t || '%'))), '[]'::jsonb),
    'outras_vendas', coalesce((select jsonb_agg(jsonb_build_object('numero', r.numero, 'incluida', r.linha->>'IncluidaEm', 'situacao', r.linha->>'SituaçãoVenda',
          'vendedor', r.linha->>'Vendedor', 'valor', r.linha->>'ValorTotal', 'checklist', t.status, 'incluido_por', r.linha->>'Incluído por') order by r.numero desc)
        from public.exact_vendas_rel r left join public.exact_ticket t on t.sale_id = r.numero
       where r.numero <> p.numero and p.doc <> '' and regexp_replace(coalesce(r.linha->>'CPFCNPJCli', ''), '\D', '', 'g') = p.doc), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(to_jsonb(e) order by e.quando desc) from public.pvr_evento e where e.numero = p.numero), '[]'::jsonb),
    'anteriores', coalesce((select jsonb_agg(jsonb_build_object('numero', o.numero, 'dia', o.dia_venda, 'etapa', o.etapa)) from public.pvr_venda o
       where o.numero <> p.numero and p.doc <> '' and o.doc = p.doc), '[]'::jsonb));
end $$;
revoke all on function public.pvr_ficha(text) from public, anon;
grant execute on function public.pvr_ficha(text) to authenticated;

/** grava o checklist (respostas, prazo prometido, observação). p_concluir = fecha o contato. */
create or replace function public.pvr_salvar(p_numero text, p_respostas jsonb, p_prazo text, p_obs text, p_concluir boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.pvr_venda; eu text := (select nome from public.usuarios where id = auth.uid()); ndiv int;
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  select * into p from public.pvr_venda where numero = p_numero for update;
  if p.numero is null then raise exception 'Venda não encontrada'; end if;
  update public.pvr_venda set respostas = coalesce(p_respostas, '{}'::jsonb), prazo_prometido = nullif(btrim(coalesce(p_prazo, '')), ''),
         obs = nullif(btrim(coalesce(p_obs, '')), ''), resp_id = coalesce(resp_id, auth.uid()), resp_nome = coalesce(resp_nome, eu),
         etapa = case when p_concluir then 'concluido' when etapa in ('a_contatar', 'sem_contato') then 'tentando' else etapa end,
         concluido_em = case when p_concluir then now() else concluido_em end,
         concluido_por = case when p_concluir then eu else concluido_por end,
         atualizado_em = now()
   where numero = p_numero;
  select count(*) into ndiv from jsonb_each(coalesce(p_respostas, '{}'::jsonb)) e where e.value->>'r' = 'div';
  if p_concluir then
    perform public._pvr_ev(p_numero, 'concluido', '✅ Checklist pós-venda concluído' || case when ndiv > 0 then ' · ' || ndiv || ' erro(s) de venda corrigido(s)' else ' · tudo certo' end,
      jsonb_build_object('respostas', p_respostas, 'prazo', p_prazo));
  else
    perform public._pvr_ev(p_numero, 'salvo', '📝 Checklist salvo (em andamento)');
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.pvr_salvar(text, jsonb, text, text, boolean) from public, anon;
grant execute on function public.pvr_salvar(text, jsonb, text, text, boolean) to authenticated;

/** tentativa de contato / mudança de etapa: sem_resposta · whats_manual · fora · reabrir */
create or replace function public.pvr_tentativa(p_numero text, p_tipo text, p_obs text default '') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.pvr_venda; mx int := coalesce((public.pvr_cfg_valor('max_tentativas') #>> '{}'::text[])::int, 3);
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  select * into p from public.pvr_venda where numero = p_numero for update;
  if p.numero is null then raise exception 'Venda não encontrada'; end if;
  if p_tipo = 'sem_resposta' then
    update public.pvr_venda set tentativas = tentativas + 1, ultima_tentativa = now(), atualizado_em = now(),
      etapa = case when tentativas + 1 >= mx then 'sem_contato' else 'tentando' end where numero = p_numero;
    perform public._pvr_ev(p_numero, 'tentativa', '📵 Tentativa ' || (p.tentativas + 1) || ' sem contato' || coalesce(' — ' || nullif(btrim(p_obs), ''), ''));
  elsif p_tipo = 'whats_manual' then
    update public.pvr_venda set etapa = 'aguardando', ultima_tentativa = now(), atualizado_em = now() where numero = p_numero and etapa <> 'concluido';
    perform public._pvr_ev(p_numero, 'mensagem', '💬 Mensagem do pós-venda enviada (aguardando o cliente)' || coalesce(' — ' || nullif(btrim(p_obs), ''), ''));
  elsif p_tipo = 'fora' then
    update public.pvr_venda set etapa = 'fora', fora_motivo = coalesce(nullif(btrim(p_obs), ''), 'não se aplica'), atualizado_em = now() where numero = p_numero;
    perform public._pvr_ev(p_numero, 'fora', '🚫 Tirado da fila: ' || coalesce(nullif(btrim(p_obs), ''), 'não se aplica'));
  elsif p_tipo = 'reabrir' then
    update public.pvr_venda set etapa = case when tentativas > 0 then 'tentando' else 'a_contatar' end, fora_motivo = null, concluido_em = null, concluido_por = null, atualizado_em = now() where numero = p_numero;
    perform public._pvr_ev(p_numero, 'reabrir', '↩ Voltou para a fila' || coalesce(' — ' || nullif(btrim(p_obs), ''), ''));
  else raise exception 'Tipo inválido'; end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.pvr_tentativa(text, text, text) from public, anon;
grant execute on function public.pvr_tentativa(text, text, text) to authenticated;

/** números do setor no período (pela data da venda) */
create or replace function public.pvr_numeros(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  with b as (select * from public.pvr_venda where dia_venda between p_de and p_ate and etapa <> 'fora'),
  it as (select b.numero, b.vendedor, e.key item, e.value->>'r' r from b, jsonb_each(b.respostas) e where b.etapa = 'concluido'),
  -- reclamação no call center DEPOIS da venda, pela mesma venda: contatados × não contatados
  rec as (select b.numero, b.etapa,
            (select count(*) from public.chamados c where trim(c.pedido) = b.numero and c.criado_em > coalesce(b.concluido_em, b.incluida_em)) n
          from b)
  select jsonb_build_object(
    'total', (select count(*) from b),
    'concluidos', (select count(*) from b where etapa = 'concluido'),
    'a_contatar', (select count(*) from b where etapa in ('a_contatar', 'tentando', 'aguardando')),
    'sem_contato', (select count(*) from b where etapa = 'sem_contato'),
    'com_erro', (select count(distinct numero) from it where r = 'div'),
    'por_item', coalesce((select jsonb_agg(jsonb_build_object('item', item, 'div', d, 'tot', t) order by d desc) from (select item, count(*) filter (where r = 'div') d, count(*) filter (where r in ('ok','div')) t from it group by item) z), '[]'::jsonb),
    'por_vendedor', coalesce((select jsonb_agg(jsonb_build_object('vendedor', vendedor, 'vendas', v, 'com_erro', e, 'erros', d) order by e desc, v desc) from (
        select coalesce(b.vendedor, '—') vendedor, count(distinct b.numero) filter (where b.etapa = 'concluido') v,
               count(distinct it.numero) filter (where it.r = 'div') e, count(*) filter (where it.r = 'div') d
          from b left join it on it.numero = b.numero group by 1) z where v > 0), '[]'::jsonb),
    'por_pessoa', coalesce((select jsonb_agg(jsonb_build_object('nome', concluido_por, 'n', n) order by n desc) from (select concluido_por, count(*) n from b where etapa = 'concluido' group by 1) z), '[]'::jsonb),
    'reclam_contatados', (select jsonb_build_object('vendas', count(*), 'com_chamado', count(*) filter (where n > 0)) from rec where etapa = 'concluido'),
    'reclam_nao_contatados', (select jsonb_build_object('vendas', count(*), 'com_chamado', count(*) filter (where n > 0)) from rec where etapa <> 'concluido')
  ) into r;
  return r;
end $$;
revoke all on function public.pvr_numeros(date, date) from public, anon;
grant execute on function public.pvr_numeros(date, date) to authenticated;

/** roteiro / configuração — só a Gestão altera */
create or replace function public.pvr_cfg_salvar(p_chave text, p_valor jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.usuario_setores s where s.usuario_id = auth.uid() and s.setor_id = 'gestao') then raise exception 'Só a Gestão altera o roteiro'; end if;
  if p_chave not in ('roteiro', 'inicio', 'max_tentativas', 'sac') then raise exception 'Configuração inválida'; end if;
  insert into public.pvr_cfg (chave, valor, atualizado_em, atualizado_por) values (p_chave, p_valor, now(), (select nome from public.usuarios where id = auth.uid()))
  on conflict (chave) do update set valor = excluded.valor, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
end $$;
revoke all on function public.pvr_cfg_salvar(text, jsonb) from public, anon;
grant execute on function public.pvr_cfg_salvar(text, jsonb) to authenticated;

/** resumo para a ficha do chamado (call center, checklist, montagem): o que foi falado com o cliente. Sem valores. */
create or replace function public.pvr_resumo(p_pedido text, p_doc text default '') returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare d text := regexp_replace(coalesce(p_doc, ''), '\D', '', 'g');
begin
  if not public.usuario_ativo() then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('numero', p.numero, 'dia_venda', p.dia_venda, 'etapa', p.etapa, 'vendedor', p.vendedor,
        'concluido_em', p.concluido_em, 'concluido_por', p.concluido_por, 'prazo_prometido', p.prazo_prometido, 'obs', p.obs, 'tentativas', p.tentativas,
        'divergencias', (select coalesce(jsonb_agg(jsonb_build_object('item', e.key, 'oque', e.value->>'oque', 'solucao', e.value->>'solucao')), '[]'::jsonb)
                           from jsonb_each(p.respostas) e where e.value->>'r' = 'div'),
        'titulos', (select jsonb_object_agg(i->>'id', i->>'titulo') from jsonb_array_elements(public.pvr_cfg_valor('roteiro')) i)) order by p.dia_venda desc)
      from public.pvr_venda p
     where p.etapa <> 'fora' and (p.numero = trim(coalesce(p_pedido, '')) or (d <> '' and p.doc = d))), '[]'::jsonb);
end $$;
revoke all on function public.pvr_resumo(text, text) from public, anon;
grant execute on function public.pvr_resumo(text, text) to authenticated;

-- carga inicial
select public.pvr_sincronizar();
