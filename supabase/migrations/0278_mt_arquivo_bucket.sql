-- de qual bucket cada arquivo veio: os primeiros testes foram para "anexos" e continuam válidos
alter table public.mt_arquivo add column if not exists bucket text not null default 'montagem';
update public.mt_arquivo set bucket = 'anexos' where em < now() - interval '1 minute' and bucket = 'montagem';

create or replace function public.mt_arquivos(p_os bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when not public.pode_mt_agendar() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', a.legacy_id, 'nome', a.nome, 'mime', a.mime,
             'bucket', a.bucket, 'path', a.path, 'bytes', a.bytes, 'em', a.em) order by a.nome)
    from public.mt_arquivo a where a.os_id = p_os), '[]'::jsonb) end;
$$;
revoke all on function public.mt_arquivos(bigint) from public, anon;
grant execute on function public.mt_arquivos(bigint) to authenticated, service_role;
