-- Jornada do cliente: o cliente chamou no WhatsApp do marketing (anúncio)? Quando, e quanto custou uma conversa naquele dia.
-- O gasto existe por campanha e por dia (anuncios_dia); não existe por pessoa. O custo é a média do dia
-- (gasto das campanhas de mensagem da Meta ÷ conversas iniciadas), ou a da campanha quando o nome dela é conhecido.
-- jornada_cliente() já confere o acesso e devolve o cliente certo da busca.
create or replace function public.jornada_anuncio(p_busca text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r jsonb; f text[];
begin
  r := public.jornada_cliente(p_busca);
  if coalesce((r->>'achou')::boolean, false) is not true then return '[]'::jsonb; end if;
  select array_agg(distinct t) into f from (
    select right(regexp_replace(coalesce(x, ''), '\D', '', 'g'), 8) t from unnest(array[r->'cliente'->>'telefone1', r->'cliente'->>'telefone2']) x) z where length(t) = 8;
  if f is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.em desc) from (
    select l.em, l.fonte, l.campanha, l.campanha_id, coalesce(cc.custo, cd.custo) custo, (cc.custo is not null) da_campanha
    from (
      select le.criado em, 'lead' fonte, null::text campanha_id, null::text campanha
        from public.kommo_contato kc join public.kommo_lead le on le.contatos @> array[kc.id]
       where le.funil_id = 13398119 and kc.tels8 && f
      union all
      select lc.criada_em, 'chat', lc.campanha_id, (select nullif(btrim(g.campanha_nome), '') from public.lc_regra g where g.campanha_id = lc.campanha_id limit 1)
        from public.lc_conversa lc where lc.numero = 'marketing' and right(regexp_replace(coalesce(lc.telefone, ''), '\D', '', 'g'), 8) = any(f)
    ) l
    left join lateral (select round(sum(a.gasto) / nullif(sum(a.conversas), 0), 2) custo from public.anuncios_dia a
        where a.plataforma = 'meta' and a.tipo ilike 'messaging%' and a.dia = (l.em at time zone 'America/Sao_Paulo')::date) cd on true
    left join lateral (select round(sum(a.gasto) / nullif(sum(a.conversas), 0), 2) custo from public.anuncios_dia a
        where l.campanha is not null and a.plataforma = 'meta' and lower(a.campanha) = lower(l.campanha) and a.dia = (l.em at time zone 'America/Sao_Paulo')::date) cc on true
    order by l.em desc limit 30) q), '[]'::jsonb);
end $$;
revoke all on function public.jornada_anuncio(text) from public, anon;
grant execute on function public.jornada_anuncio(text) to authenticated;
