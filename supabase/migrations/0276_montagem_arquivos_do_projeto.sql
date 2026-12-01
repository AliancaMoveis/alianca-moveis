-- MONTAGEM · os arquivos do projeto (o que o montador precisa ver antes de ir).
--
-- ONDE ESTAVAM. O 360 dizia "nenhuma imagem" porque procurava uma URL que não existe nesse lugar.
-- O Exact guarda os arquivos da VENDA em duas rotas, descobertas no próprio front dele:
--   1) GET /api/attachments-legacy/{venda}        → [{id, originalFileName, createdAt, pdfOrientation}]  (SEM url)
--   2) GET /api/attachment/download-legacy/{id}   → {type:"Buffer", data:[bytes]}  (o arquivo)
-- O código antigo filtrava por `url` e jogava tudo fora. Os arquivos sempre estiveram lá:
-- venda 1317491 tem 9 (6 fotos do projeto + lista.pdf), venda 1308624 tem 13.
--
-- Como o Exact só entrega os bytes, o 360 baixa uma vez, guarda no bucket próprio "montagem"
-- (ver 0277) e serve por URL assinada. Depois disso não depende mais do Exact para abrir.

create table if not exists public.mt_arquivo (
  os_id        bigint not null references public.mt_os(id) on delete cascade,
  legacy_id    bigint not null,
  venda        text,
  nome         text not null,
  mime         text,
  path         text not null,
  bytes        bigint,
  criado_exact timestamptz,
  em           timestamptz not null default now(),
  primary key (os_id, legacy_id)
);
create index if not exists mt_arquivo_os on public.mt_arquivo (os_id);
alter table public.mt_arquivo enable row level security;
do $$ begin
  create policy mt_arquivo_ver on public.mt_arquivo for select to authenticated using (public.pode_mt_agendar());
exception when duplicate_object then null; end $$;

/** o que já foi trazido para esta O.S. — a URL assinada vem da edge function */
create or replace function public.mt_arquivos(p_os bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', a.legacy_id, 'nome', a.nome, 'mime', a.mime,
             'path', a.path, 'bytes', a.bytes, 'em', a.em) order by a.nome)
    from public.mt_arquivo a where a.os_id = p_os), '[]'::jsonb) end;
$$;
revoke all on function public.mt_arquivos(bigint) from public, anon;
grant execute on function public.mt_arquivos(bigint) to authenticated, service_role;

-- o botão da tela agora manda a O.S., não a venda: a função resolve a venda e guarda os arquivos
create or replace function public.mt_exact_arquivos(p_os bigint)
returns bigint language plpgsql security definer set search_path to '' as $$
declare req bigint;
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso ao agendamento da montagem'; end if;
  if not exists (select 1 from public.mt_os where id = p_os) then raise exception 'O.S. não encontrada'; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-assemble',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo',(select segredo from public.exact_config where id = 1)),
    body := jsonb_build_object('acao','arquivos','os', p_os),
    timeout_milliseconds := 170000) into req;
  return req;
end $$;
revoke all on function public.mt_exact_arquivos(bigint) from public, anon;
grant execute on function public.mt_exact_arquivos(bigint) to authenticated, service_role;
drop function if exists public.mt_exact_arquivos(text);
