-- Suporte à montagem: ajuda imediata que o montador pede na obra, ligada à O.S. e ao cliente.
-- É separado da assistência (mt_assist_pedido) e do pós-venda do cliente (chamados): nada aqui abre ticket, pede peça ou vai ao Exact.
create table public.mt_suporte (
  id bigint generated always as identity primary key,
  os_id bigint not null,
  montador_id uuid not null references public.montadores(id),
  estado text not null default 'aberto' check (estado in ('aberto', 'atendendo', 'resolvido')),
  descricao text not null,
  atendente_id uuid references public.usuarios(id),
  solucao text,
  criado_em timestamptz not null default now(),
  atendido_em timestamptz,
  resolvido_em timestamptz,
  ultima_em timestamptz not null default now(),
  lido_montador timestamptz not null default now(),
  lido_equipe timestamptz,
  whats_em timestamptz
);
create unique index mt_suporte_um_aberto on public.mt_suporte (os_id, montador_id) where estado <> 'resolvido';
create index mt_suporte_os on public.mt_suporte (os_id);
create index mt_suporte_fila on public.mt_suporte (estado, criado_em desc);
create table public.mt_suporte_msg (
  id bigint generated always as identity primary key,
  suporte_id bigint not null references public.mt_suporte(id) on delete cascade,
  autor_id uuid,
  autor_nome text not null default '',
  do_montador boolean not null,
  sistema boolean not null default false,
  texto text not null default '',
  arquivos text[] not null default '{}',
  criado_em timestamptz not null default now()
);
create index mt_suporte_msg_s on public.mt_suporte_msg (suporte_id, id);
-- sem políticas: só as funções abaixo leem e gravam
alter table public.mt_suporte enable row level security;
alter table public.mt_suporte_msg enable row level security;
revoke all on public.mt_suporte, public.mt_suporte_msg from anon, authenticated;

insert into public.montagem_cfg (chave, valor)
select 'mt_suporte', jsonb_build_object('telefone', '', 'nome', 'Vânia', 'avisar',
  coalesce((select jsonb_agg(u.id) from public.usuarios u join public.usuario_setores s on s.usuario_id = u.id and s.setor_id = 'posvenda' where u.ativo and u.nome = 'Vânia'), '[]'::jsonb))
on conflict (chave) do nothing;

-- quem atende: pós-venda projetados e Gestão (dono só olha)
create or replace function public._suporte_ve() returns boolean language sql stable security definer set search_path to '' as $$
  select public.usuario_ativo() and (public.eh_gestao() or 'posvenda' = any(public.meus_setores()) or 'proprietario' = any(public.meus_setores())) $$;
create or replace function public._suporte_atende() returns boolean language sql stable security definer set search_path to '' as $$
  select public._suporte_ve() and not public._dono_so_olha() $$;
create or replace function public._suporte_avisar(p_atendente uuid) returns uuid[] language plpgsql stable security definer set search_path to '' as $$
declare r uuid[];
begin
  select array_agg(distinct u.id) into r from public.usuarios u where u.ativo and (u.id = p_atendente
    or u.id::text in (select jsonb_array_elements_text(coalesce(valor->'avisar', '[]'::jsonb)) from public.montagem_cfg where chave = 'mt_suporte'));
  return coalesce(r, public._usuarios_setor(array['posvenda']));
end $$;

create or replace function public._suporte_arquivos_ok(p_arqs text[]) returns void language plpgsql stable security definer set search_path to '' as $$
declare f text;
begin
  if coalesce(array_length(p_arqs, 1), 0) > 15 then raise exception 'Mande até 15 arquivos por vez'; end if;
  foreach f in array coalesce(p_arqs, '{}') loop
    if not (f like 'campo/' || auth.uid()::text || '/%' or f like 'suporte/' || auth.uid()::text || '/%') or f like '%..%' then raise exception 'Arquivo inválido'; end if;
  end loop;
end $$;

-- montador: pede ajuda. Se já existe pedido em aberto nesta O.S., a mensagem entra nele.
create or replace function public.mt_suporte_abrir(p_os bigint, p_texto text, p_arquivos text[] default '{}') returns bigint
language plpgsql security definer set search_path to '' as $$
declare m public.montadores; s public.mt_suporte; o public.mt_os; t text := btrim(coalesce(p_texto, '')); mid bigint;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  if length(t) < 3 then raise exception 'Escreva o que está acontecendo'; end if;
  perform public._suporte_arquivos_ok(p_arquivos);
  select * into s from public.mt_suporte where os_id = p_os and montador_id = m.id and estado <> 'resolvido' for update;
  if not found then
    insert into public.mt_suporte (os_id, montador_id, descricao) values (p_os, m.id, left(t, 2000)) returning * into s;
  else
    update public.mt_suporte set ultima_em = now(), lido_montador = now() where id = s.id;
  end if;
  insert into public.mt_suporte_msg (suporte_id, autor_id, autor_nome, do_montador, texto, arquivos) values (s.id, auth.uid(), m.nome, true, left(t, 2000), coalesce(p_arquivos, '{}')) returning id into mid;
  select * into o from public.mt_os where id = p_os;
  perform public._notificar(public._suporte_avisar(s.atendente_id), '🆘 ' || split_part(m.nome, ' ', 1) || ' precisa de ajuda na obra',
    coalesce(o.cliente, '') || ' · O.S. ' || coalesce(o.externo, p_os)::text || ' — ' || left(t, 140), null, 'suporte:' || s.id || ':' || mid);
  return s.id;
end $$;

-- conversa: os dois lados escrevem
create or replace function public.mt_suporte_responder(p_id bigint, p_texto text, p_arquivos text[] default '{}') returns void
language plpgsql security definer set search_path to '' as $$
declare m public.montadores; s public.mt_suporte; o public.mt_os; t text := btrim(coalesce(p_texto, '')); mid bigint; nome text; meu boolean; uid_m uuid;
begin
  select * into s from public.mt_suporte where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  m := public._meu_montador(); meu := m.id is not null and m.id = s.montador_id;
  if not meu and not public._suporte_atende() then raise exception 'Sem permissão'; end if;
  if t = '' and coalesce(array_length(p_arquivos, 1), 0) = 0 then raise exception 'Escreva a mensagem ou anexe um arquivo'; end if;
  perform public._suporte_arquivos_ok(p_arquivos);
  if s.estado = 'resolvido' then raise exception 'Este pedido já foi resolvido. Abra um novo pela O.S.'; end if;
  nome := case when meu then m.nome else public._nome(auth.uid()) end;
  insert into public.mt_suporte_msg (suporte_id, autor_id, autor_nome, do_montador, texto, arquivos) values (p_id, auth.uid(), nome, meu, left(t, 2000), coalesce(p_arquivos, '{}')) returning id into mid;
  select * into o from public.mt_os where id = s.os_id;
  if meu then
    update public.mt_suporte set ultima_em = now(), lido_montador = now() where id = p_id;
    perform public._notificar(public._suporte_avisar(s.atendente_id), '🆘 ' || split_part(m.nome, ' ', 1) || ' · suporte na obra', coalesce(o.cliente, '') || ' — ' || coalesce(nullif(left(t, 140), ''), 'enviou arquivos'), null, 'suporte:' || p_id || ':' || mid);
  else
    update public.mt_suporte set ultima_em = now(), lido_equipe = now(), estado = 'atendendo', atendente_id = coalesce(atendente_id, auth.uid()), atendido_em = coalesce(atendido_em, now()) where id = p_id;
    select usuario_id into uid_m from public.montadores where id = s.montador_id;
    perform public._notificar(array[uid_m], '💬 Suporte respondeu', coalesce(o.cliente, '') || ' — ' || coalesce(nullif(left(t, 140), ''), 'enviou arquivos'), null, 'suporte:' || p_id || ':' || mid);
  end if;
end $$;

-- atendimento: assumir, resolver e reabrir
create or replace function public.mt_suporte_estado(p_id bigint, p_estado text, p_solucao text default '') returns void
language plpgsql security definer set search_path to '' as $$
declare s public.mt_suporte; uid_m uuid; nome text; sol text := btrim(coalesce(p_solucao, '')); cli text; mid bigint; txt text;
begin
  if not public._suporte_atende() then raise exception 'Sem permissão'; end if;
  select * into s from public.mt_suporte where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  nome := public._nome(auth.uid());
  if p_estado = 'atendendo' then
    if s.estado = 'resolvido' and exists (select 1 from public.mt_suporte x where x.os_id = s.os_id and x.montador_id = s.montador_id and x.estado <> 'resolvido') then
      raise exception 'Este montador já tem outro pedido em aberto nesta O.S.'; end if;
    txt := case when s.estado = 'resolvido' then nome || ' reabriu o pedido' else nome || ' está atendendo' end;
    update public.mt_suporte set estado = 'atendendo', atendente_id = auth.uid(), atendido_em = coalesce(atendido_em, now()), resolvido_em = null, ultima_em = now(), lido_equipe = now() where id = p_id;
  elsif p_estado = 'resolvido' then
    if length(sol) < 3 then raise exception 'Escreva como foi resolvido'; end if;
    txt := 'Resolvido por ' || nome || ': ' || left(sol, 600);
    update public.mt_suporte set estado = 'resolvido', solucao = left(sol, 600), atendente_id = coalesce(atendente_id, auth.uid()), atendido_em = coalesce(atendido_em, now()), resolvido_em = now(), ultima_em = now(), lido_equipe = now() where id = p_id;
  else raise exception 'Situação inválida'; end if;
  insert into public.mt_suporte_msg (suporte_id, autor_id, autor_nome, do_montador, sistema, texto) values (p_id, auth.uid(), nome, false, true, txt) returning id into mid;
  select usuario_id into uid_m from public.montadores where id = s.montador_id;
  select cliente into cli from public.mt_os where id = s.os_id;
  perform public._notificar(array[uid_m], case p_estado when 'resolvido' then '✅ Suporte resolvido' else '💬 Suporte em atendimento' end, coalesce(cli, '') || ' — ' || txt, null, 'suporte:' || p_id || ':' || mid);
end $$;

create or replace function public._suporte_json(s public.mt_suporte) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'os', s.os_id, 'numero', coalesce(o.externo, s.os_id), 'venda', o.venda, 'cliente', coalesce(o.cliente, ''), 'endereco', coalesce(public._mt_endereco(o.entrega), ''),
    'montador', m.nome, 'telMontador', coalesce(m.telefone, ''), 'estado', s.estado, 'descricao', s.descricao, 'solucao', s.solucao, 'atendente', case when s.atendente_id is null then null else public._nome(s.atendente_id) end,
    'criado', s.criado_em, 'atendido', s.atendido_em, 'resolvido', s.resolvido_em, 'ultima', s.ultima_em, 'whats', s.whats_em,
    'arquivos', coalesce((select sum(coalesce(array_length(x.arquivos, 1), 0)) from public.mt_suporte_msg x where x.suporte_id = s.id), 0),
    'novasEquipe', (select count(*) from public.mt_suporte_msg x where x.suporte_id = s.id and x.do_montador and x.criado_em > coalesce(s.lido_equipe, '-infinity')),
    'novasMontador', (select count(*) from public.mt_suporte_msg x where x.suporte_id = s.id and not x.do_montador and x.criado_em > s.lido_montador))
  from public.montadores m left join public.mt_os o on o.id = s.os_id where m.id = s.montador_id $$;

-- abre a conversa e marca como lida por quem abriu (equipe da montagem só lê)
create or replace function public.mt_suporte_ver(p_id bigint) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.mt_suporte; m public.montadores; meu boolean; r jsonb;
begin
  select * into s from public.mt_suporte where id = p_id;
  if not found then raise exception 'Pedido não encontrado'; end if;
  m := public._meu_montador(); meu := m.id is not null and m.id = s.montador_id;
  if not meu and not public._suporte_ve() and not public.pode_mt_agendar() then raise exception 'Sem permissão'; end if;
  r := public._suporte_json(s) || jsonb_build_object('meu', meu, 'atende', public._suporte_atende(),
    'msgs', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'autor', x.autor_nome, 'montador', x.do_montador, 'sistema', x.sistema, 'texto', x.texto, 'arquivos', to_jsonb(x.arquivos), 'em', x.criado_em) order by x.id) from public.mt_suporte_msg x where x.suporte_id = p_id), '[]'::jsonb));
  if meu then update public.mt_suporte set lido_montador = now() where id = p_id;
  elsif public._suporte_atende() then update public.mt_suporte set lido_equipe = now() where id = p_id; end if;
  return r;
end $$;

create or replace function public.mt_suporte_lista(p_estado text default 'abertos', p_q text default '') returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare q text := btrim(regexp_replace(coalesce(p_q, ''), '[%_\\]', '', 'g'));
begin
  if not public._suporte_ve() then raise exception 'Sem permissão'; end if;
  return coalesce((select jsonb_agg(public._suporte_json(z.s) order by (z.s).estado = 'aberto' desc, case when (z.s).estado = 'resolvido' then null else (z.s).criado_em end, (z.s).resolvido_em desc nulls last) from (
    select s from public.mt_suporte s left join public.mt_os o on o.id = s.os_id join public.montadores m on m.id = s.montador_id
    where (case p_estado when 'resolvidos' then s.estado = 'resolvido' else s.estado <> 'resolvido' end)
      and (q = '' or o.cliente ilike '%' || q || '%' or m.nome ilike '%' || q || '%' or coalesce(o.externo, s.os_id)::text like '%' || q || '%' or o.venda ilike '%' || q || '%')
    order by s.ultima_em desc limit 300) z), '[]'::jsonb);
end $$;

-- selo do menu e faixa de aviso: quantos esperam e o mais antigo sem resposta
create or replace function public.mt_suporte_contagem() returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public._suporte_ve() then jsonb_build_object('abertos', 0, 'novos', 0) else jsonb_build_object(
    'abertos', (select count(*) from public.mt_suporte where estado <> 'resolvido'),
    'novos', (select count(*) from public.mt_suporte s where s.estado = 'aberto' or (s.estado = 'atendendo' and exists (select 1 from public.mt_suporte_msg x where x.suporte_id = s.id and x.do_montador and x.criado_em > coalesce(s.lido_equipe, '-infinity')))),
    'primeiro', (select public._suporte_json(s) from public.mt_suporte s where s.estado = 'aberto' order by s.criado_em limit 1)) end $$;

create or replace function public.mt_suporte_meus() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores;
begin
  m := public._meu_montador();
  if m.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(public._suporte_json(z.s) order by (z.s).estado = 'resolvido', (z.s).ultima_em desc) from (select s from public.mt_suporte s where s.montador_id = m.id order by s.ultima_em desc limit 60) z), '[]'::jsonb);
end $$;

-- histórico na ficha da O.S. (montagem, pós-venda e Gestão)
create or replace function public.mt_suporte_da_os(p_os bigint) returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not (public._suporte_ve() or public.pode_mt_agendar()) then '[]'::jsonb else
    coalesce((select jsonb_agg(public._suporte_json(s) order by s.criado_em desc) from public.mt_suporte s where s.os_id = p_os), '[]'::jsonb) end $$;

-- telefone do suporte: o montador recebe só o número e o nome; a Gestão altera
create or replace function public.mt_suporte_contato(p_id bigint default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; c jsonb;
begin
  m := public._meu_montador();
  if m.id is null and not public._suporte_ve() then raise exception 'Sem permissão'; end if;
  select valor into c from public.montagem_cfg where chave = 'mt_suporte';
  if p_id is not null and m.id is not null then update public.mt_suporte set whats_em = now() where id = p_id and montador_id = m.id; end if;
  return jsonb_build_object('telefone', coalesce(c->>'telefone', ''), 'nome', coalesce(c->>'nome', 'Suporte')) || case when public._suporte_ve() then jsonb_build_object('avisar', coalesce(c->'avisar', '[]'::jsonb)) else '{}'::jsonb end;
end $$;
create or replace function public.mt_suporte_cfg_salvar(p_telefone text, p_nome text, p_avisar uuid[]) returns void language plpgsql security definer set search_path to '' as $$
declare t text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
begin
  if not public._so_gestao_setor() then raise exception 'Só a Gestão altera o telefone do suporte'; end if;
  if t <> '' and length(t) not between 10 and 13 then raise exception 'Telefone incompleto: informe com DDD'; end if;
  if length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome de quem atende'; end if;
  update public.montagem_cfg set valor = jsonb_build_object('telefone', t, 'nome', btrim(p_nome), 'avisar', to_jsonb(coalesce(p_avisar, '{}'::uuid[]))), atualizado_em = now(), atualizado_por = public._nome(auth.uid()) where chave = 'mt_suporte';
end $$;

-- arquivos: o montador já sobe em campo/<ele>; a equipe sobe em suporte/<ela>; cada um lê só o que está na conversa
create or replace function public._suporte_pode_ler(p_path text) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.mt_suporte_msg x join public.mt_suporte s on s.id = x.suporte_id
    where x.arquivos @> array[p_path] and (public._suporte_ve() or public.pode_mt_agendar() or s.montador_id = (select m.id from public.montadores m where m.usuario_id = auth.uid() and m.ativo limit 1))) $$;
create index mt_suporte_msg_arq on public.mt_suporte_msg using gin (arquivos);
create policy montagem_suporte_subir on storage.objects for insert to authenticated with check (bucket_id = 'montagem' and name like 'suporte/' || auth.uid()::text || '/%' and public._suporte_atende());
create policy montagem_suporte_ler on storage.objects for select to authenticated using (bucket_id = 'montagem' and (name like 'suporte/' || auth.uid()::text || '/%' or ((name like 'suporte/%' or name like 'campo/%/suporte/%') and public._suporte_pode_ler(name))));

do $$ declare f record; begin
  for f in select oid::regprocedure p, proname from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'mt\_suporte%' or proname like '\_suporte%') loop
    execute 'revoke all on function ' || f.p || ' from public, anon';
    if f.proname like 'mt\_suporte%' or f.proname in ('_suporte_atende', '_suporte_pode_ler') then execute 'grant execute on function ' || f.p || ' to authenticated';
    else execute 'revoke all on function ' || f.p || ' from authenticated'; end if;
  end loop;
end $$;
