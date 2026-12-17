-- ASSISTÊNCIAS POR PROJETISTA · 17/12/2026 — todas as assistências do período, não só as lidas à mão.
-- Só leitura: não cria tabela, não mexe em dado e não agenda rotina.

-- nome do projetista a partir do login "Checklist.Fulano" / "CHECKLIST.FULANO"
create or replace function public._ck_do_login(p text) returns text language sql immutable set search_path to '' as $$
  select case when p ~* '^checklist[. ]' then nullif(initcap(btrim(regexp_replace(p, '^checklist[. ]+', '', 'i'))), '') end;
$$;

create or replace function public.mt_assist_painel(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not (public.eh_gestao() or public.pode_mt_agendar()) then raise exception 'Sem acesso'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then raise exception 'Escolha um período de até 400 dias'; end if;
  return (
    with a as materialized (
      select os.id, os.titulo, os.venda, os.cliente, os.owner_nome, os.status::text st, os.saiu_em, os.criado_exact, os.valor, os.bruto->'products' prod,
             coalesce((os.bruto->'products')::text ~* '"Promob ', false) planejado
      from public.mt_os os
      where (os.pai_id is not null or os.assist_tec is not null or os.titulo ilike 'S.A.A%' or os.titulo ilike '%(Assist%')
        and os.status::text !~ 'CANCEL'
        and os.criado_exact >= p_de::timestamp at time zone 'America/Sao_Paulo'
        and os.criado_exact < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo'
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'os', a.id, 'titulo', split_part(a.titulo, ' |', 1), 'venda', a.venda, 'cliente', a.cliente, 'montador', a.owner_nome,
        'status', a.st, 'saiu', a.saiu_em, 'criado', a.criado_exact, 'valor', round(coalesce(a.valor, 0), 2),
        -- 1º quem incluiu a venda no Tático; 2º a ficha do checklist do mesmo cliente (só vale para planejado)
        'projetista', coalesce(inc.nome, case when a.planejado then fi.projetista end),
        'fonte', case when inc.nome is not null then 'venda' when a.planejado and fi.projetista is not null then 'ficha' end,
        'planejado', a.planejado or inc.nome is not null,
        'vendedor', bv.vendedor, 'lido', d.dados is not null,
        'itens', coalesce((select jsonb_agg(jsonb_build_object('motivo', i->>'motivo', 'peca', i->>'peca'))
              from jsonb_array_elements(case when jsonb_typeof(d.dados->'pecas') = 'array' then d.dados->'pecas' else '[]'::jsonb end) p,
                   jsonb_array_elements(case when jsonb_typeof(p->'itens') = 'array' then p->'itens' else '[]'::jsonb end) i), '[]'::jsonb),
        'tatico', (select jsonb_agg(jsonb_build_object('nome', t->>'Nome', 'texto', t->>'Descri'))
              from jsonb_array_elements(case when jsonb_typeof(d.dados->'assistProdutos') = 'array' then d.dados->'assistProdutos' else '[]'::jsonb end) t),
        'pecas', (select jsonb_agg(distinct regexp_replace(p->'product'->>'description', '^item assist[êe]ncia\s*-\s*', '', 'i'))
              from jsonb_array_elements(case when jsonb_typeof(a.prod) = 'array' then a.prod else '[]'::jsonb end) p
              where p->'product'->>'description' ~* '^item assist'),
        'classe', c.classe, 'classe_obs', c.obs, 'classe_quem', c.quem_nome, 'classe_em', c.em) order by a.criado_exact desc), '[]'::jsonb)
    from a
    left join public.mt_assist_classe c on c.os = a.id
    left join lateral (select v.cliente_id, v.vendedor, v.incluido_por from public.base_clientes_vendas v where v.num_venda = a.venda limit 1) bv on true
    left join lateral (select r.incluido_por from public.exact_vendas_rel r where r.numero = a.venda limit 1) er on true
    left join lateral (select coalesce(public._ck_do_login(bv.incluido_por), public._ck_do_login(er.incluido_por)) nome) inc on true
    left join lateral (select ch.tratativa->'checklist'->>'projetista' projetista from public.chamados ch
        where ch.tipo::text = 'checklist' and ch.pedido in (select v2.num_venda from public.base_clientes_vendas v2 where v2.cliente_id = bv.cliente_id)
          and ch.tratativa->'checklist'->>'projetista' is not null order by ch.criado_em desc limit 1) fi on a.planejado and inc.nome is null
    left join lateral (select x.dados from public.mt_consulta x where x.venda = a.id::text and x.chave in ('motivo', 'assist') order by (x.chave = 'motivo') desc limit 1) d on true
  );
end $$;
revoke all on function public.mt_assist_painel(date, date) from public, anon;
grant execute on function public.mt_assist_painel(date, date) to authenticated;
