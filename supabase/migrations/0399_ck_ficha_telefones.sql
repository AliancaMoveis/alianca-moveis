-- Checklist · enviar o contrato: a caixa "Enviar o link por WhatsApp" lista todos os números do cliente.
-- A ficha do projetista passa a trazer também os telefones incluídos (tratativa.checklist.telefones),
-- que ck_telefone_incluir já grava. Só acrescenta um campo na resposta; permissões e o resto não mudam.
CREATE OR REPLACE FUNCTION public.ck_projetista_ficha(p_chamado text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.chamados; eu text := public._ck_meu_projetista();
begin
  if not public.pode_checklist() and eu is null then
    raise exception 'Só o projetista do checklist (ou o setor Checklist / Gestão) abre esta área';
  end if;
  select * into c from public.chamados where id = p_chamado and tipo = 'checklist';
  if not found then raise exception 'Checklist não encontrado'; end if;
  return jsonb_build_object(
    'id', c.id,
    'termo', c.tratativa->'checklist'->'termo',
    'telefones', case when jsonb_typeof(c.tratativa->'checklist'->'telefones') = 'array'
                      then c.tratativa->'checklist'->'telefones' else '[]'::jsonb end,
    'historico', (select coalesce(jsonb_agg(jsonb_build_object('quando', h.quando, 'quem', h.quem_nome, 'texto', h.texto) order by h.quando desc), '[]'::jsonb)
                  from (select * from public.historico h0 where h0.chamado_id = c.id order by h0.quando desc limit 40) h));
end $function$;
