-- 0342 · CHAT DOS LEADS (marketing) — as meninas conversam com os clientes do WhatsApp do marketing dentro do 360.
-- Entra TUDO que chega no número do marketing (anúncio ou não). O que é de outro número (checklist, montagem)
-- fica guardado com numero <> 'marketing' e nunca aparece aqui.
-- Distribuição por campanha (regra da Haisla): roleta | todas veem e pegam | uma pessoa.
-- A escrita é só por funções (RPC) e pelas funções de borda (chave de serviço). O cliente do navegador só lê (RLS).

create table if not exists public.lc_config (
  id int primary key default 1 check (id = 1),
  sla_min int not null default 10,                -- minutos sem resposta antes de redistribuir (só modo roleta)
  redistribui boolean not null default true,
  fonte_marketing bigint not null default 23070996, -- origem (source_id) do número 3316-9018 na Kommo
  funil_marketing bigint not null default 13398119, -- funil VENDAS E AGENDAMENTO
  funis_outros bigint[] not null default '{13550523,14858467}', -- checklist e montagem: nunca entram
  campos jsonb not null default '{}'::jsonb,      -- ids dos campos "Meta Ads ID ..." na Kommo (preenchido sozinho)
  eventos_desde timestamptz not null default now()
);
insert into public.lc_config (id) values (1) on conflict do nothing;

create table if not exists public.lc_atendente (
  usuario_id uuid primary key references public.usuarios(id) on delete cascade,
  ativo boolean not null default true,            -- participa do chat
  ve_tudo boolean not null default false,         -- vê todas as conversas (supervisão)
  autonomo boolean not null default false,        -- pode pegar qualquer conversa da fila, de qualquer campanha
  pode_transferir boolean not null default true,
  na_roleta boolean not null default true,
  kommo_user_id bigint,                           -- para gravar o responsável de volta na Kommo
  ultima_atrib timestamptz
);

create table if not exists public.lc_regra (
  campanha_id text primary key,                   -- id da campanha no Meta; '*' = padrão (demais campanhas e sem campanha)
  campanha_nome text,
  modo text not null default 'todas' check (modo in ('roleta', 'todas', 'pessoa')),
  pessoa_id uuid references public.usuarios(id) on delete set null,
  atualizado_em timestamptz not null default now()
);
insert into public.lc_regra (campanha_id, campanha_nome, modo) values ('*', 'Demais campanhas / sem campanha', 'todas') on conflict do nothing;

create table if not exists public.lc_conversa (
  id uuid primary key default gen_random_uuid(),
  chat_id text not null unique,                   -- chat da Kommo (um por cliente e canal)
  lead_id bigint, contato_id bigint,
  nome text, telefone text, canal text,           -- canal: waba | facebook | instagram_business
  numero text,                                    -- null = ainda não identificado | 'marketing' | 'outro'
  funil_id bigint, etapa_id bigint, fonte_id bigint,
  campanha_id text, conjunto_id text, anuncio_id text,
  atendente_id uuid references public.usuarios(id) on delete set null,
  estado text not null default 'fila' check (estado in ('fila', 'aberta', 'encerrada')),
  nao_lidas int not null default 0,
  ultima_em timestamptz, ultima_texto text, ultima_dir text,
  ultima_entrada_em timestamptz,                  -- última mensagem DO CLIENTE (abre a janela de 24h)
  atribuida_em timestamptz, redist int not null default 0,
  enriquecida_em timestamptz,
  criada_em timestamptz not null default now()
);
create index if not exists lc_conversa_lista on public.lc_conversa (numero, ultima_em desc);
create index if not exists lc_conversa_atend on public.lc_conversa (atendente_id) where numero = 'marketing';
create index if not exists lc_conversa_lead on public.lc_conversa (lead_id);
create index if not exists lc_conversa_pend on public.lc_conversa (enriquecida_em) where numero is null;

create table if not exists public.lc_mensagem (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.lc_conversa(id) on delete cascade,
  kommo_id text unique,
  dir text not null check (dir in ('in', 'out', 'sys')),  -- sys = aviso do sistema (assumiu, transferiu…)
  tipo text not null default 'text',              -- text | picture | voice | audio | video | file | sticker | location | contact
  texto text,
  anexo jsonb,                                    -- {path,nome,mime,tamanho} | {link} | {erro}
  autor_id uuid references public.usuarios(id) on delete set null,
  autor_nome text,
  status text not null default 'ok',              -- ok | enviando | falhou
  erro text,
  criada_em timestamptz not null default now()
);
create index if not exists lc_mensagem_conv on public.lc_mensagem (conversa_id, criada_em);

-- ---------- quem pode o quê ----------
create or replace function public.lc_gerencia() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.eh_gestao() or 'marketing_supervisao' = any(public.meus_setores()), false);
$$;

create or replace function public.lc_pode_ver(p_numero text, p_atendente uuid, p_campanha text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_numero = 'marketing' and auth.uid() is not null and (
    public.lc_gerencia()
    or exists (
      select 1 from public.lc_atendente a
       where a.usuario_id = auth.uid() and a.ativo
         and (a.ve_tudo or p_atendente = auth.uid()
              or (p_atendente is null and (a.autonomo or coalesce(
                    (select r.modo from public.lc_regra r where r.campanha_id = coalesce(p_campanha, '*')),
                    (select r.modo from public.lc_regra r where r.campanha_id = '*')) = 'todas')))));
$$;

create or replace function public.lc_pode_ver_id(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lc_conversa c where c.id = p_id and public.lc_pode_ver(c.numero, c.atendente_id, c.campanha_id));
$$;

alter table public.lc_config enable row level security;
alter table public.lc_atendente enable row level security;
alter table public.lc_regra enable row level security;
alter table public.lc_conversa enable row level security;
alter table public.lc_mensagem enable row level security;

drop policy if exists lc_conversa_ler on public.lc_conversa;
create policy lc_conversa_ler on public.lc_conversa for select to authenticated
  using (public.lc_pode_ver(numero, atendente_id, campanha_id));
drop policy if exists lc_mensagem_ler on public.lc_mensagem;
create policy lc_mensagem_ler on public.lc_mensagem for select to authenticated
  using (public.lc_pode_ver_id(conversa_id));
drop policy if exists lc_atendente_ler on public.lc_atendente;
create policy lc_atendente_ler on public.lc_atendente for select to authenticated
  using (public.lc_gerencia() or exists (select 1 from public.lc_atendente x where x.usuario_id = auth.uid() and x.ativo));
drop policy if exists lc_regra_ler on public.lc_regra;
create policy lc_regra_ler on public.lc_regra for select to authenticated
  using (public.lc_gerencia() or exists (select 1 from public.lc_atendente x where x.usuario_id = auth.uid() and x.ativo));
drop policy if exists lc_config_ler on public.lc_config;
create policy lc_config_ler on public.lc_config for select to authenticated using (public.lc_gerencia());

-- ---------- distribuição ----------
create or replace function public._lc_proximo(p_excluir uuid default null) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.usuario_id from public.lc_atendente a join public.usuarios u on u.id = a.usuario_id
   where a.ativo and a.na_roleta and u.ativo
     and (u.ferias_de is null or u.ferias_ate is null or current_date not between u.ferias_de and u.ferias_ate)
     and (p_excluir is null or a.usuario_id <> p_excluir)
   order by coalesce(a.ultima_atrib, 'epoch'::timestamptz), a.usuario_id limit 1;
$$;

create or replace function public._lc_rotear(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; r public.lc_regra; alvo uuid;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found or c.numero is distinct from 'marketing' then return; end if;
  select * into r from public.lc_regra where campanha_id = coalesce(c.campanha_id, '*');
  if not found then select * into r from public.lc_regra where campanha_id = '*'; end if;
  if r.modo = 'roleta' then alvo := public._lc_proximo(null);
  elsif r.modo = 'pessoa' and exists (select 1 from public.lc_atendente a join public.usuarios u on u.id = a.usuario_id where a.usuario_id = r.pessoa_id and a.ativo and u.ativo) then alvo := r.pessoa_id;
  end if;
  if alvo is not null then
    update public.lc_conversa set atendente_id = alvo, estado = 'aberta', atribuida_em = now() where id = p_id;
    update public.lc_atendente set ultima_atrib = now() where usuario_id = alvo;
  else
    update public.lc_conversa set atendente_id = null, estado = 'fila' where id = p_id and estado <> 'encerrada';
  end if;
end $$;

-- ---------- entrada (chamada pelas funções de borda, com a chave de serviço) ----------
create or replace function public.lc_entrada(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; mid uuid; dir text := coalesce(p->>'dir', 'in'); em timestamptz := coalesce((p->>'em')::timestamptz, now());
        novo boolean := false; txt text;
begin
  if coalesce(p->>'chat_id', '') = '' then return jsonb_build_object('erro', 'sem chat_id'); end if;
  insert into public.lc_conversa (chat_id, lead_id, contato_id, canal, nome, criada_em)
  values (p->>'chat_id', nullif(p->>'lead_id', '')::bigint, nullif(p->>'contato_id', '')::bigint, p->>'canal', nullif(p->>'nome', ''), em)
  on conflict (chat_id) do update
     set lead_id = coalesce(excluded.lead_id, public.lc_conversa.lead_id),
         contato_id = coalesce(excluded.contato_id, public.lc_conversa.contato_id),
         canal = coalesce(excluded.canal, public.lc_conversa.canal),
         nome = coalesce(public.lc_conversa.nome, excluded.nome)
  returning * into c;
  novo := c.numero is null;
  insert into public.lc_mensagem (conversa_id, kommo_id, dir, tipo, texto, anexo, autor_nome, criada_em)
  values (c.id, nullif(p->>'kommo_id', ''), dir, coalesce(nullif(p->>'tipo', ''), 'text'), p->>'texto', p->'anexo', nullif(p->>'autor_nome', ''), em)
  on conflict (kommo_id) do nothing returning id into mid;
  if mid is null then return jsonb_build_object('conversa_id', c.id, 'repetida', true, 'numero', c.numero); end if;
  txt := coalesce(nullif(p->>'texto', ''), case coalesce(p->>'tipo', 'text')
           when 'picture' then '📷 Foto' when 'voice' then '🎤 Áudio' when 'audio' then '🎤 Áudio' when 'video' then '🎥 Vídeo'
           when 'file' then '📎 Arquivo' when 'sticker' then 'Figurinha' when 'location' then '📍 Localização' else 'Mensagem' end);
  update public.lc_conversa set
     ultima_em = greatest(coalesce(ultima_em, em), em), ultima_texto = left(txt, 140), ultima_dir = dir,
     ultima_entrada_em = case when dir = 'in' then greatest(coalesce(ultima_entrada_em, em), em) else ultima_entrada_em end,
     nao_lidas = case when dir = 'in' then nao_lidas + 1 else 0 end,
     estado = case when dir = 'in' and estado = 'encerrada' then 'aberta' else estado end
   where id = c.id returning * into c;
  -- dono que saiu do chat (ou está de férias): a conversa volta para a distribuição
  if dir = 'in' and c.numero = 'marketing' and c.atendente_id is not null
     and not exists (select 1 from public.lc_atendente a where a.usuario_id = c.atendente_id and a.ativo) then
    update public.lc_conversa set atendente_id = null where id = c.id;
    c.atendente_id := null;
  end if;
  if c.numero = 'marketing' and c.atendente_id is null and dir = 'in' then perform public._lc_rotear(c.id); end if;
  return jsonb_build_object('conversa_id', c.id, 'numero', c.numero, 'novo', novo, 'mensagem_id', mid);
end $$;

-- dados que a Kommo devolveu sobre o lead (consulta feita pela função de borda)
create or replace function public.lc_enriquecido(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg public.lc_config; c public.lc_conversa; num text; fu bigint := nullif(p->>'funil_id', '')::bigint; fo bigint := nullif(p->>'fonte_id', '')::bigint;
begin
  select * into cfg from public.lc_config where id = 1;
  select * into c from public.lc_conversa where chat_id = p->>'chat_id';
  if not found then return jsonb_build_object('erro', 'conversa não existe'); end if;
  -- número de marketing: origem do lead OU funil de vendas; funis do checklist/montagem só valem se a origem for a do marketing
  num := case when fo = cfg.fonte_marketing then 'marketing'
              when fu = any(cfg.funis_outros) then 'outro'
              when fu = cfg.funil_marketing then 'marketing'
              else 'outro' end;
  update public.lc_conversa set
     numero = num, funil_id = fu, etapa_id = nullif(p->>'etapa_id', '')::bigint, fonte_id = fo,
     nome = coalesce(nullif(p->>'nome', ''), nome), telefone = coalesce(nullif(p->>'telefone', ''), telefone),
     campanha_id = nullif(p->>'campanha_id', ''), conjunto_id = nullif(p->>'conjunto_id', ''), anuncio_id = nullif(p->>'anuncio_id', ''),
     enriquecida_em = now()
   where id = c.id returning * into c;
  if c.campanha_id is not null then
    insert into public.lc_regra (campanha_id, campanha_nome, modo)
    select c.campanha_id, nullif(p->>'campanha_nome', ''), coalesce((select modo from public.lc_regra where campanha_id = '*'), 'todas')
    where num = 'marketing' on conflict (campanha_id) do nothing;
  end if;
  if num = 'marketing' and c.atendente_id is null and c.estado <> 'encerrada' then perform public._lc_rotear(c.id); end if;
  return jsonb_build_object('conversa_id', c.id, 'numero', num);
end $$;

-- ---------- ações das atendentes ----------
create or replace function public._lc_sys(p_id uuid, p_texto text) returns void
language sql security definer set search_path = '' as $$
  insert into public.lc_mensagem (conversa_id, dir, tipo, texto) values (p_id, 'sys', 'text', p_texto);
$$;

create or replace function public.lc_assumir(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; eu uuid := auth.uid(); v_nome text;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found or not public.lc_pode_ver(c.numero, c.atendente_id, c.campanha_id) then raise exception 'Conversa não disponível'; end if;
  if c.atendente_id is not null and c.atendente_id <> eu and not public.lc_gerencia() then raise exception 'Esta conversa já está com outra pessoa'; end if;
  if c.atendente_id = eu then return jsonb_build_object('ok', true, 'igual', true); end if;
  if not exists (select 1 from public.lc_atendente where usuario_id = eu and ativo) and not public.lc_gerencia() then raise exception 'Você não participa do chat'; end if;
  select u.nome into v_nome from public.usuarios u where u.id = eu;
  update public.lc_conversa set atendente_id = eu, estado = 'aberta', atribuida_em = now(), redist = 0 where id = p_id;
  perform public._lc_sys(p_id, v_nome || ' assumiu a conversa');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_transferir(p_id uuid, p_para uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; eu uuid := auth.uid(); de text; para text;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found or not public.lc_pode_ver(c.numero, c.atendente_id, c.campanha_id) then raise exception 'Conversa não disponível'; end if;
  if not (public.lc_gerencia() or (c.atendente_id = eu and exists (select 1 from public.lc_atendente where usuario_id = eu and ativo and pode_transferir)))
    then raise exception 'Você não pode transferir esta conversa'; end if;
  if not exists (select 1 from public.lc_atendente where usuario_id = p_para and ativo) then raise exception 'Essa pessoa não participa do chat'; end if;
  select nome into de from public.usuarios where id = eu; select nome into para from public.usuarios where id = p_para;
  update public.lc_conversa set atendente_id = p_para, estado = 'aberta', atribuida_em = now(), redist = 0, nao_lidas = case when atendente_id is distinct from p_para then greatest(nao_lidas, 1) else nao_lidas end where id = p_id;
  perform public._lc_sys(p_id, de || ' passou a conversa para ' || para);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_devolver(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; eu uuid := auth.uid(); v_nome text;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found or not (public.lc_gerencia() or c.atendente_id = eu) then raise exception 'Você não pode devolver esta conversa'; end if;
  select u.nome into v_nome from public.usuarios u where u.id = eu;
  update public.lc_conversa set atendente_id = null, estado = 'fila', atribuida_em = null where id = p_id;
  perform public._lc_sys(p_id, v_nome || ' devolveu a conversa para a fila');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_encerrar(p_id uuid, p_reabrir boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; eu uuid := auth.uid(); v_nome text;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found or not (public.lc_gerencia() or c.atendente_id = eu) then raise exception 'Você não pode mudar esta conversa'; end if;
  select u.nome into v_nome from public.usuarios u where u.id = eu;
  update public.lc_conversa set estado = case when p_reabrir then 'aberta' else 'encerrada' end where id = p_id;
  perform public._lc_sys(p_id, v_nome || case when p_reabrir then ' reabriu a conversa' else ' encerrou a conversa' end);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_lida(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.lc_conversa set nao_lidas = 0
   where id = p_id and nao_lidas > 0 and public.lc_pode_ver(numero, atendente_id, campanha_id);
$$;

-- equipe do chat (nomes para transferir e para o controle)
create or replace function public.lc_equipe() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.usuario_id, 'nome', u.nome, 'ativo', a.ativo, 've_tudo', a.ve_tudo, 'autonomo', a.autonomo,
           'pode_transferir', a.pode_transferir, 'na_roleta', a.na_roleta, 'kommo_user_id', a.kommo_user_id) order by u.nome), '[]'::jsonb)
    from public.lc_atendente a join public.usuarios u on u.id = a.usuario_id
   where public.lc_gerencia() or exists (select 1 from public.lc_atendente x where x.usuario_id = auth.uid() and x.ativo);
$$;

-- ---------- controle da Haisla ----------
create or replace function public.lc_campanhas() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.lc_gerencia() then raise exception 'Só a supervisão do marketing'; end if;
  return coalesce((
    select jsonb_agg(x order by (x->>'total30')::int desc nulls last) from (
      select jsonb_build_object('campanha_id', r.campanha_id, 'nome', r.campanha_nome, 'modo', r.modo, 'pessoa_id', r.pessoa_id,
               'total30', (select count(*) from public.lc_conversa c where c.numero = 'marketing' and coalesce(c.campanha_id, '*') = r.campanha_id and c.criada_em > now() - interval '30 days'),
               'abertas', (select count(*) from public.lc_conversa c where c.numero = 'marketing' and coalesce(c.campanha_id, '*') = r.campanha_id and c.estado <> 'encerrada')) x
        from public.lc_regra r) t), '[]'::jsonb);
end $$;

create or replace function public.lc_regra_set(p_campanha text, p_nome text, p_modo text, p_pessoa uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.lc_gerencia() then raise exception 'Só a supervisão do marketing'; end if;
  if p_modo not in ('roleta', 'todas', 'pessoa') then raise exception 'Modo inválido'; end if;
  if p_modo = 'pessoa' and p_pessoa is null then raise exception 'Escolha a pessoa'; end if;
  insert into public.lc_regra (campanha_id, campanha_nome, modo, pessoa_id, atualizado_em)
  values (p_campanha, nullif(p_nome, ''), p_modo, case when p_modo = 'pessoa' then p_pessoa end, now())
  on conflict (campanha_id) do update set campanha_nome = coalesce(nullif(p_nome, ''), public.lc_regra.campanha_nome), modo = excluded.modo, pessoa_id = excluded.pessoa_id, atualizado_em = now();
  -- o que está na fila (ninguém pegou) passa a seguir a regra nova
  perform public._lc_rotear(c.id) from public.lc_conversa c
   where c.numero = 'marketing' and c.estado = 'fila' and c.atendente_id is null and coalesce(c.campanha_id, '*') = p_campanha;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_atendente_set(p_usuario uuid, p_ativo boolean, p_ve_tudo boolean, p_autonomo boolean, p_transferir boolean, p_roleta boolean, p_kommo_user bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.lc_gerencia() then raise exception 'Só a supervisão do marketing'; end if;
  insert into public.lc_atendente (usuario_id, ativo, ve_tudo, autonomo, pode_transferir, na_roleta, kommo_user_id)
  values (p_usuario, p_ativo, p_ve_tudo, p_autonomo, p_transferir, p_roleta, p_kommo_user)
  on conflict (usuario_id) do update set ativo = excluded.ativo, ve_tudo = excluded.ve_tudo, autonomo = excluded.autonomo,
     pode_transferir = excluded.pode_transferir, na_roleta = excluded.na_roleta, kommo_user_id = coalesce(excluded.kommo_user_id, public.lc_atendente.kommo_user_id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_config_set(p_sla int, p_redistribui boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.lc_gerencia() then raise exception 'Só a supervisão do marketing'; end if;
  update public.lc_config set sla_min = greatest(1, least(240, coalesce(p_sla, 10))), redistribui = coalesce(p_redistribui, true) where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lc_config_ler() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.lc_gerencia() then to_jsonb(c) - 'campos' else null end from public.lc_config c where id = 1;
$$;

-- ---------- envio (função de borda com a chave de serviço) ----------
-- confere se QUEM mandou pode responder; conversa da fila vira da pessoa que respondeu primeiro
create or replace function public.lc_pode_enviar(p_id uuid, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lc_conversa; a public.lc_atendente; ger boolean; v_nome text; ult timestamptz;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found or c.numero is distinct from 'marketing' then return jsonb_build_object('erro', 'Conversa não encontrada'); end if;
  select * into a from public.lc_atendente where usuario_id = p_uid and ativo;
  select exists (select 1 from public.usuario_setores s where s.usuario_id = p_uid and s.setor_id = 'marketing_supervisao')
      or exists (select 1 from public.usuario_setores s join public.setores t on t.id = s.setor_id where s.usuario_id = p_uid and t.lib_admin)
    into ger;
  if a.usuario_id is null and not ger then return jsonb_build_object('erro', 'Você não participa do chat'); end if;
  if c.atendente_id is not null and c.atendente_id <> p_uid and not ger then return jsonb_build_object('erro', 'Esta conversa está com outra pessoa'); end if;
  if c.atendente_id is null and not ger and not (a.autonomo or coalesce(
       (select modo from public.lc_regra where campanha_id = coalesce(c.campanha_id, '*')), (select modo from public.lc_regra where campanha_id = '*')) = 'todas')
    then return jsonb_build_object('erro', 'Esta conversa não está disponível para você'); end if;
  if c.atendente_id is distinct from p_uid then
    select u.nome into v_nome from public.usuarios u where u.id = p_uid;
    update public.lc_conversa set atendente_id = p_uid, estado = 'aberta', atribuida_em = now(), redist = 0 where id = p_id;
    perform public._lc_sys(p_id, v_nome || ' assumiu a conversa');
  end if;
  select ultima_entrada_em into ult from public.lc_conversa where id = p_id;
  return jsonb_build_object('ok', true, 'lead_id', c.lead_id, 'contato_id', c.contato_id, 'chat_id', c.chat_id, 'canal', c.canal,
     'janela_ok', ult is not null and ult > now() - interval '24 hours', 'kommo_user_id', a.kommo_user_id);
end $$;

create or replace function public.lc_saida(p_id uuid, p_uid uuid, p_tipo text, p_texto text, p_anexo jsonb, p_status text, p_erro text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare mid uuid; v_nome text;
begin
  select u.nome into v_nome from public.usuarios u where u.id = p_uid;
  insert into public.lc_mensagem (conversa_id, dir, tipo, texto, anexo, autor_id, autor_nome, status, erro)
  values (p_id, 'out', coalesce(p_tipo, 'text'), p_texto, p_anexo, p_uid, v_nome, coalesce(p_status, 'ok'), p_erro) returning id into mid;
  if coalesce(p_status, 'ok') = 'ok' then
    update public.lc_conversa set ultima_em = now(), ultima_dir = 'out', nao_lidas = 0, estado = 'aberta',
       ultima_texto = left(coalesce(nullif(p_texto, ''), case p_tipo when 'picture' then '📷 Foto' when 'voice' then '🎤 Áudio' when 'audio' then '🎤 Áudio' when 'video' then '🎥 Vídeo' else '📎 Arquivo' end), 140)
     where id = p_id;
  end if;
  return mid;
end $$;

-- ---------- redistribuição por falta de resposta (roda a cada minuto, só em horário comercial) ----------
create or replace function public.lc_sla() returns int
language plpgsql security definer set search_path = '' as $$
declare cfg public.lc_config; c record; novo uuid; n int := 0; hora int := extract(hour from (now() at time zone 'America/Sao_Paulo'));
begin
  select * into cfg from public.lc_config where id = 1;
  if not cfg.redistribui or hora < 7 or hora >= 20 then return 0; end if;
  for c in
    select x.id, x.atendente_id from public.lc_conversa x
     where x.numero = 'marketing' and x.estado = 'aberta' and x.atendente_id is not null and x.ultima_dir = 'in' and x.redist < 3
       and x.ultima_entrada_em < now() - make_interval(mins => cfg.sla_min)
       and coalesce(x.atribuida_em, 'epoch') < now() - make_interval(mins => cfg.sla_min)
       and coalesce((select r.modo from public.lc_regra r where r.campanha_id = coalesce(x.campanha_id, '*')), (select r.modo from public.lc_regra r where r.campanha_id = '*')) = 'roleta'
  loop
    novo := public._lc_proximo(c.atendente_id);
    if novo is null then continue; end if;
    update public.lc_conversa set atendente_id = novo, atribuida_em = now(), redist = redist + 1 where id = c.id;
    update public.lc_atendente set ultima_atrib = now() where usuario_id = novo;
    perform public._lc_sys(c.id, 'Sem resposta em ' || cfg.sla_min || ' min — conversa passada para ' || (select nome from public.usuarios where id = novo));
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- permissões das funções ----------
revoke all on function public.lc_entrada(jsonb), public.lc_enriquecido(jsonb), public.lc_pode_enviar(uuid, uuid),
  public.lc_saida(uuid, uuid, text, text, jsonb, text, text), public.lc_sla(), public._lc_rotear(uuid), public._lc_proximo(uuid), public._lc_sys(uuid, text) from public, anon, authenticated;
grant execute on function public.lc_entrada(jsonb), public.lc_enriquecido(jsonb), public.lc_pode_enviar(uuid, uuid),
  public.lc_saida(uuid, uuid, text, text, jsonb, text, text), public.lc_sla() to service_role;
grant execute on function public.lc_assumir(uuid), public.lc_transferir(uuid, uuid), public.lc_devolver(uuid), public.lc_encerrar(uuid, boolean),
  public.lc_lida(uuid), public.lc_equipe(), public.lc_campanhas(), public.lc_regra_set(text, text, text, uuid),
  public.lc_atendente_set(uuid, boolean, boolean, boolean, boolean, boolean, bigint), public.lc_config_set(int, boolean), public.lc_config_ler(),
  public.lc_gerencia(), public.lc_pode_ver_id(uuid) to authenticated;

-- ---------- arquivos (fotos, áudios, documentos): pasta = id da conversa ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('lead-chat', 'lead-chat', false, 52428800) on conflict (id) do nothing;
drop policy if exists lc_arq_ler on storage.objects;
create policy lc_arq_ler on storage.objects for select to authenticated
  using (bucket_id = 'lead-chat' and public.lc_pode_ver_id(((storage.foldername(name))[1])::uuid));
drop policy if exists lc_arq_enviar on storage.objects;
create policy lc_arq_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'lead-chat' and public.lc_pode_ver_id(((storage.foldername(name))[1])::uuid));

-- ---------- tempo real ----------
do $$ begin
  begin alter publication supabase_realtime add table public.lc_conversa; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.lc_mensagem; exception when duplicate_object then null; end;
end $$;

-- ---------- quem participa no começo: as operadoras do marketing; a supervisão vê tudo ----------
insert into public.lc_atendente (usuario_id, ativo, ve_tudo, na_roleta)
select s.usuario_id, true, false, true from public.usuario_setores s join public.usuarios u on u.id = s.usuario_id
 where s.setor_id = 'marketing_operadora' and u.ativo on conflict do nothing;
insert into public.lc_atendente (usuario_id, ativo, ve_tudo, autonomo, na_roleta)
select s.usuario_id, true, true, true, false from public.usuario_setores s join public.usuarios u on u.id = s.usuario_id
 where s.setor_id = 'marketing_supervisao' and u.ativo on conflict do nothing;

-- ---------- o que já chegou nos últimos 14 dias (webhook da Kommo) vira histórico do chat ----------
-- Mensagens de montagem / conversa 360 já foram resolvidas por outra via: ficam marcadas como "outro".
with base as (
  select r.mensagem_id, r.recebida_em, r.lead_id, r.contato_id, r.texto, r.decisao, r.bruto,
         r.bruto->>'message[add][0][chat_id]' chat,
         coalesce(nullif(r.bruto->>'message[add][0][message_type]', ''), 'text') tipo,
         r.bruto->>'message[add][0][origin]' canal,
         r.bruto->>'message[add][0][author][name]' autor,
         (select v from jsonb_each_text(r.bruto) e(k, v) where k like 'message[add]%[link]' limit 1) link,
         (select v from jsonb_each_text(r.bruto) e(k, v) where k like 'message[add]%[file_name]' limit 1) arq
    from public.kommo_resposta r
   where r.recebida_em > now() - interval '14 days' and coalesce(r.bruto->>'message[add][0][chat_id]', '') <> ''
), conv as (
  select distinct on (chat) chat, lead_id, contato_id, canal, autor, recebida_em
    from base order by chat, recebida_em desc
)
insert into public.lc_conversa (chat_id, lead_id, contato_id, canal, nome, criada_em)
select chat, lead_id, contato_id, canal, nullif(autor, ''), recebida_em from conv on conflict (chat_id) do nothing;

insert into public.lc_mensagem (conversa_id, kommo_id, dir, tipo, texto, anexo, criada_em)
select c.id, r.mensagem_id, 'in', coalesce(nullif(r.bruto->>'message[add][0][message_type]', ''), 'text'), nullif(r.texto, ''),
       case when (select v from jsonb_each_text(r.bruto) e(k, v) where k like 'message[add]%[link]' limit 1) is not null
            then jsonb_build_object('link', (select v from jsonb_each_text(r.bruto) e(k, v) where k like 'message[add]%[link]' limit 1),
                                    'nome', (select v from jsonb_each_text(r.bruto) e(k, v) where k like 'message[add]%[file_name]' limit 1)) end,
       r.recebida_em
  from public.kommo_resposta r join public.lc_conversa c on c.chat_id = r.bruto->>'message[add][0][chat_id]'
 where r.recebida_em > now() - interval '14 days'
on conflict (kommo_id) do nothing;

update public.lc_conversa c set
   ultima_em = x.em, ultima_entrada_em = x.em, ultima_dir = 'in', ultima_texto = left(coalesce(nullif(x.texto, ''), case x.tipo when 'picture' then '📷 Foto' when 'voice' then '🎤 Áudio' when 'audio' then '🎤 Áudio' when 'video' then '🎥 Vídeo' else '📎 Arquivo' end), 140)
  from (select distinct on (conversa_id) conversa_id, criada_em em, texto, tipo from public.lc_mensagem where dir = 'in' order by conversa_id, criada_em desc) x
 where x.conversa_id = c.id;

update public.lc_conversa c set numero = 'outro', enriquecida_em = now()
 where exists (select 1 from public.kommo_resposta r where r.bruto->>'message[add][0][chat_id]' = c.chat_id and (r.decisao ilike 'montagem%' or r.decisao ilike 'conversa 360%'));
