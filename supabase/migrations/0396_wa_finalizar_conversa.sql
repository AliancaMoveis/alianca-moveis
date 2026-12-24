-- WhatsApp da montagem e do checklist: "Finalizar conversa" tira a conversa da lista de atendimento.
-- Se o cliente escrever de novo depois, ela volta sozinha. As finalizadas ficam no filtro "Finalizadas".
alter table public.lc_conversa add column if not exists finalizada_em timestamptz, add column if not exists finalizada_por text;

create or replace function public.wa_finalizar(p_conversa uuid, p_finalizar boolean default true)
returns void language plpgsql security definer set search_path to '' as $$
declare c public.lc_conversa; quem text := public._nome(auth.uid());
begin
  select * into c from public.lc_conversa where id = p_conversa;
  if not found then raise exception 'Conversa não encontrada'; end if;
  if not ((c.funil_id = 14858467 and public._mt_wa_pode()) or (c.funil_id = 13550523 and public._ck_wa_pode())) then raise exception 'Sem acesso'; end if;
  if p_finalizar then
    update public.lc_conversa set finalizada_em = now(), finalizada_por = quem, nao_lidas = 0 where id = p_conversa;
    perform public._lc_sys(p_conversa, '✅ ' || coalesce(quem, '—') || ' finalizou a conversa');
  else
    update public.lc_conversa set finalizada_em = null, finalizada_por = null where id = p_conversa;
    perform public._lc_sys(p_conversa, '↩ ' || coalesce(quem, '—') || ' reabriu a conversa');
  end if;
end $$;
grant execute on function public.wa_finalizar(uuid, boolean) to authenticated;

do $$ declare f text; d text; begin
  foreach f in array array['mt_wa_lista', 'ck_wa_lista'] loop
    d := pg_get_functiondef(('public.' || f || '(text)')::regprocedure);
    d := replace(d, f || '(p_busca text DEFAULT ''''::text)', f || '(p_busca text DEFAULT ''''::text, p_finalizadas boolean DEFAULT false)');
    d := replace(d, '''ultima_entrada_em'', c.ultima_entrada_em,', '''ultima_entrada_em'', c.ultima_entrada_em, ''finalizada_em'', c.finalizada_em, ''finalizada_por'', c.finalizada_por,');
    d := replace(d, 'and (coalesce(btrim(p_busca), '''') = ''''',
      'and ((c.finalizada_em is not null and c.finalizada_em >= coalesce(c.ultima_entrada_em, ''-infinity'')) = p_finalizadas)' || chr(10) || '        and (coalesce(btrim(p_busca), '''') = ''''');
    if d not like '%p_finalizadas boolean%' or d not like '%= p_finalizadas)%' or d not like '%''finalizada_em''%' then raise exception 'troca falhou em %', f; end if;
    execute 'drop function public.' || f || '(text)';
    execute d;
    execute 'grant execute on function public.' || f || '(text, boolean) to authenticated';
  end loop;
end $$;
