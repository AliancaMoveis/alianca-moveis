-- Bucket próprio para os arquivos do projeto trazidos do Exact.
-- Não usa o "anexos" porque lá a lista de tipos permitidos é só imagem/vídeo/PDF — de propósito,
-- é o bucket que a operação usa no dia a dia — e o Exact também guarda XML do Promob e outros
-- formatos. Era exatamente isso que fazia dois arquivos de cada venda falharem no primeiro teste.
-- Privado: o acesso é sempre por URL assinada, criada pela edge function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('montagem', 'montagem', false, 52428800, null)
on conflict (id) do update set file_size_limit = 52428800, allowed_mime_types = null, public = false;

comment on table public.mt_arquivo is
  'Arquivos do projeto trazidos do Exact (attachments-legacy da venda), guardados no bucket "montagem" e servidos por URL assinada.';
