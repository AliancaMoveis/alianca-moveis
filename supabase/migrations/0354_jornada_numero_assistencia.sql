-- Jornada do cliente: cada O.S. de assistência passa a levar o número da assistência no Tático (mt_os.assist_tec).
-- É a chave para ligar, depois, o pedido de peça lançado no Tático.
do $m$
declare d text := pg_get_functiondef('public.jornada_compra(text)'::regprocedure); a text := '''externo'', o.externo, ''titulo''';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'trecho não encontrado'; end if;
  execute replace(d, a, '''externo'', o.externo, ''assist_tec'', o.assist_tec, ''titulo''');
end $m$;
