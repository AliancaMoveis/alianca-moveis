-- 17/12/2026 — Imagens da montagem: o suporte sobe imagens que faltaram no checklist e tira as erradas.
-- Pedido do Bruno: depois do checklist pronto, o Suporte Checklist (inclui a Vânia) sobe imagens extras no ticket de
-- montagem; elas aparecem junto das imagens da venda no app do montador e no PDF da ficha. Imagem (JPEG/PNG) errada
-- pode ser tirada da montagem; PDF não. Tirar = esconder do montador (o arquivo original continua no checklist/Exact).
-- Quem pode: Gestão, função "Suporte Checklist" e quem tiver o acesso "imagens_montagem" (teste: Wagner).

alter table public.mt_arquivo add column if not exists origem text not null default 'exact';
alter table public.mt_arquivo add column if not exists oculto boolean not null default false;
alter table public.mt_arquivo add column if not exists oculto_por uuid;
alter table public.mt_arquivo add column if not exists oculto_em timestamptz;
alter table public.mt_arquivo add column if not exists enviado_por uuid;
create sequence if not exists public.mt_arquivo_extra_seq;

-- anexos da própria O.S. no Exact (vêm no bruto da O.S.): o que foi tirado da montagem
create table if not exists public.mt_anexo_oculto (
  os_id bigint not null, chave text not null, nome text not null default '', por uuid, em timestamptz not null default now(),
  primary key (os_id, chave));
alter table public.mt_anexo_oculto enable row level security;

create or replace function public.pode_imagens_montagem() returns boolean
language sql stable security definer set search_path to '' as $$
  select public.usuario_ativo() and (public.eh_gestao() or public.tem_acesso('imagens_montagem')
    or exists (select 1 from public.usuario_setores us where us.usuario_id = auth.uid() and us.setor_id = 'checklist')) $$;
grant execute on function public.pode_imagens_montagem() to authenticated;

insert into public.setor_acessos (setor_id, acesso) values ('checklist', 'imagens_montagem') on conflict do nothing;
insert into public.usuario_acessos (usuario_id, origem, acesso)
  select u.id, 'pessoa', 'imagens_montagem' from public.usuarios u where u.email = 'wagner@alianca360.com.br'
  and not exists (select 1 from public.usuario_acessos a where a.usuario_id = u.id and a.acesso = 'imagens_montagem');

-- arquivos: sobe em montagem/extra/<os>/..., e lê os arquivos das O.S. (para a tela do suporte)
create policy montagem_extra_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'montagem' and name like 'extra/%' and public.pode_imagens_montagem());
create policy montagem_extra_ler on storage.objects for select to authenticated
  using (bucket_id = 'montagem' and (name like 'extra/%' or name ~ '^[0-9]+/') and public.pode_imagens_montagem());

create policy montagem_extra_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'montagem' and name like 'extra/%' and public.pode_imagens_montagem());

-- procurar a O.S. pelo nº da O.S., nº da venda, nome ou telefone do cliente
create or replace function public.mt_img_buscar(p_q text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q text := btrim(coalesce(p_q, '')); d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if not public.pode_imagens_montagem() then raise exception 'Sem acesso às imagens da montagem'; end if;
  if length(q) < 3 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x->>'ordem' desc) from (
    select jsonb_build_object('os', o.id, 'venda', o.venda, 'cliente', o.cliente, 'status', o.status, 'tipo', o.tipo, 'titulo', o.titulo,
      'classe', o.classe, 'ordem', coalesce(o.criado_exact, o.visto_em)::text,
      'extras', (select count(*) from public.mt_arquivo a where a.os_id = o.id and a.origem = '360' and not a.oculto),
      'ocultas', (select count(*) from public.mt_arquivo a where a.os_id = o.id and a.oculto)
        + (select count(*) from public.mt_anexo_oculto x where x.os_id = o.id)) x
    from public.mt_os o
    where o.id::text = d or btrim(o.venda) = d or (length(d) >= 8 and (right(regexp_replace(coalesce(o.telefone1,''),'\D','','g'), 8) = right(d, 8) or right(regexp_replace(coalesce(o.telefone2,''),'\D','','g'), 8) = right(d, 8)))
       or (d = '' and o.cliente ilike '%' || q || '%')
    order by coalesce(o.criado_exact, o.visto_em) desc nulls last limit 40) s), '[]'::jsonb);
end $$;

-- traz (do Exact) os arquivos da venda desta O.S., como faz o app do montador
create or replace function public.mt_img_carregar(p_os bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare req bigint;
begin
  if not public.pode_imagens_montagem() then raise exception 'Sem acesso às imagens da montagem'; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-assemble',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo',(select segredo from public.exact_config where id = 1)),
    body := jsonb_build_object('acao','arquivos','os', p_os),
    timeout_milliseconds := 170000) into req;
  insert into public.mt_req_dono(req, uid, os_id) values (req, auth.uid(), p_os);
  return req;
end $$;

-- tudo o que o montador vê desta O.S. (inclusive o que foi tirado, para poder devolver)
create or replace function public.mt_img_lista(p_os bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare o public.mt_os;
begin
  if not public.pode_imagens_montagem() then raise exception 'Sem acesso às imagens da montagem'; end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O.S. % não encontrada', p_os; end if;
  return jsonb_build_object('os', o.id, 'venda', o.venda, 'cliente', o.cliente, 'status', o.status, 'titulo', o.titulo,
    'arquivos', coalesce((select jsonb_agg(jsonb_build_object('id', a.legacy_id, 'nome', a.nome, 'mime', a.mime, 'bucket', coalesce(a.bucket, 'montagem'), 'path', a.path,
        'origem', a.origem, 'oculto', a.oculto, 'por', public._nome(coalesce(a.oculto_por, a.enviado_por)), 'em', coalesce(a.oculto_em, a.em))
        order by (a.origem = '360') desc, a.nome) from public.mt_arquivo a where a.os_id = o.id), '[]'::jsonb),
    'anexos', coalesce((select jsonb_agg(jsonb_build_object('nome', coalesce(x->>'originalFileName', x->>'fileName', 'anexo'), 'url', x->>'url', 'mime', x->>'mimeType',
        'chave', split_part(x->>'url', '?', 1),
        'oculto', exists (select 1 from public.mt_anexo_oculto h where h.os_id = o.id and h.chave = split_part(x->>'url', '?', 1))))
      from jsonb_array_elements(case when jsonb_typeof(o.bruto->'attachments') = 'array' then o.bruto->'attachments' else '[]'::jsonb end) x
      where coalesce(x->>'url', '') like 'http%'), '[]'::jsonb));
end $$;

-- imagem nova: o arquivo já subiu para montagem/extra/<os>/...
create or replace function public.mt_img_add(p_os bigint, p_path text, p_nome text, p_mime text, p_bytes bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare v text; lid bigint;
begin
  if not public.pode_imagens_montagem() then raise exception 'Sem acesso às imagens da montagem'; end if;
  if p_path not like 'extra/' || p_os || '/%' then raise exception 'Caminho inválido'; end if;
  if coalesce(p_mime, '') !~* '^image/(jpeg|jpg|png|webp)$' then raise exception 'Só imagem (JPEG ou PNG)'; end if;
  select venda into v from public.mt_os where id = p_os;
  if not found then raise exception 'O.S. % não encontrada', p_os; end if;
  lid := -nextval('public.mt_arquivo_extra_seq');
  insert into public.mt_arquivo (os_id, legacy_id, venda, nome, mime, bucket, path, bytes, em, origem, enviado_por)
  values (p_os, lid, coalesce(v, ''), left(coalesce(nullif(btrim(p_nome), ''), 'imagem'), 160), lower(p_mime), 'montagem', p_path, p_bytes, now(), '360', auth.uid());
  return lid;
end $$;

-- tirar / devolver uma imagem da montagem (só imagem; PDF não). A extra do 360 é apagada de vez.
create or replace function public.mt_img_ocultar(p_os bigint, p_id bigint, p_ocultar boolean) returns text
language plpgsql security definer set search_path to '' as $$
declare a public.mt_arquivo;
begin
  if not public.pode_imagens_montagem() then raise exception 'Sem acesso às imagens da montagem'; end if;
  select * into a from public.mt_arquivo where os_id = p_os and legacy_id = p_id;
  if not found then raise exception 'Arquivo não encontrado'; end if;
  if coalesce(a.mime, '') !~* '^image/' then raise exception 'Só dá para tirar imagem — PDF continua'; end if;
  if a.origem = '360' and p_ocultar then
    delete from public.mt_arquivo where os_id = p_os and legacy_id = p_id;
    return 'apagada';
  end if;
  update public.mt_arquivo set oculto = p_ocultar, oculto_por = case when p_ocultar then auth.uid() end, oculto_em = case when p_ocultar then now() end
   where os_id = p_os and legacy_id = p_id;
  return case when p_ocultar then 'tirada' else 'devolvida' end;
end $$;

create or replace function public.mt_anexo_ocultar(p_os bigint, p_chave text, p_nome text, p_ocultar boolean) returns text
language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_imagens_montagem() then raise exception 'Sem acesso às imagens da montagem'; end if;
  if p_ocultar then
    if coalesce(p_nome, '') ~* '\.pdf$' then raise exception 'Só dá para tirar imagem — PDF continua'; end if;
    insert into public.mt_anexo_oculto (os_id, chave, nome, por) values (p_os, p_chave, coalesce(p_nome, ''), auth.uid()) on conflict do nothing;
    return 'tirada';
  end if;
  delete from public.mt_anexo_oculto where os_id = p_os and chave = p_chave;
  return 'devolvida';
end $$;

revoke all on function public.mt_img_buscar(text), public.mt_img_carregar(bigint), public.mt_img_lista(bigint),
  public.mt_img_add(bigint, text, text, text, bigint), public.mt_img_ocultar(bigint, bigint, boolean), public.mt_anexo_ocultar(bigint, text, text, boolean) from public, anon;
grant execute on function public.mt_img_buscar(text), public.mt_img_carregar(bigint), public.mt_img_lista(bigint),
  public.mt_img_add(bigint, text, text, text, bigint), public.mt_img_ocultar(bigint, bigint, boolean), public.mt_anexo_ocultar(bigint, text, text, boolean) to authenticated;

-- app do montador: os anexos tirados da O.S. não aparecem mais
do $$
declare d text; alvo text := $a$where coalesce(a->>'url', '') like 'http%'), '[]'::jsonb),$a$;
begin
  d := pg_get_functiondef('public.mt_minha_os'::regproc);
  if position('mt_anexo_oculto' in d) = 0 then
    if position(alvo in d) = 0 then raise exception 'mt_minha_os mudou — trecho dos anexos não encontrado'; end if;
    d := replace(d, alvo, $b$where coalesce(a->>'url', '') like 'http%' and not exists (select 1 from public.mt_anexo_oculto h where h.os_id = o.id and h.chave = split_part(a->>'url', '?', 1))), '[]'::jsonb),$b$);
    execute d;
  end if;
end $$;

-- telas do escritório (pode_mt_agendar): sem as imagens tiradas; extras primeiro
create or replace function public.mt_arquivos(p_os bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', a.legacy_id, 'nome', a.nome, 'mime', a.mime,
             'bucket', a.bucket, 'path', a.path, 'bytes', a.bytes, 'orient', a.orient, 'em', a.em, 'extra', a.origem = '360') order by (a.origem = '360') desc, a.nome)
    from public.mt_arquivo a
    where a.os_id = p_os and not a.oculto
      and not (a.mime = 'application/pdf' and coalesce(a.orient, 'portrait') <> 'landscape')
    ), '[]'::jsonb) end;
$$;
