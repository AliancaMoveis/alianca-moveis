-- JORNADA · 17/12/2026 — o motivo da assistência, quem montou e quando, revertido de verdade da venda final.
-- 1) cada O.S. passa a levar: o que foi montado, o dia em que foi finalizada, a peça pedida, o motivo escrito pelo montador
-- 2) as S.A. (abertas no Exact com a venda 1111111) entram na compra pelo CPF do cliente
-- 3) revertido do Exact (exact_venda_item) para quando o relatório do Tático repete o bruto
-- O texto do motivo é lido do Exact pela função assist-motivo, que guarda em mt_consulta (chave 'motivo').
create or replace function public._jornada_os(o public.mt_os) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('os', o.id, 'externo', o.externo, 'titulo', split_part(o.titulo, ' |', 1), 'status', o.status::text, 'montador', o.owner_nome,
    'horas', o.horas, 'valor', round(coalesce(o.valor, 0), 2), 'criado', o.criado_exact, 'saiu', o.saiu_em, 'pai', o.pai_id,
    'assist', (o.pai_id is not null or o.assist_tec is not null or o.titulo ilike 'S.A.%' or o.titulo ilike '%(Assist%'),
    'assist_tec', o.assist_tec,
    'dia', (select min(e.inicio) from public.mt_evento e where e.os_id = o.id),
    -- na assistência o Exact copia a data da O.S. de origem: só vale a lida do histórico
    'finalizada', coalesce((select x.finalizado_em::text from public.mt_execucao x where x.os_id = o.id and x.finalizado_em is not null limit 1),
        m.dados->>'finalizadoPeloMontador', case when o.pai_id is null and o.assist_tec is null then o.bruto->>'finishedAt' end),
    'adicionais', (select jsonb_agg(jsonb_build_object('o', ad.descricao, 'v', ad.valor)) from public.mt_adicional ad where ad.os_id = o.id and ad.status = 'aprovado'),
    'produtos', (select jsonb_agg(p->'product'->>'description') from jsonb_array_elements(case when jsonb_typeof(o.bruto->'products') = 'array' then o.bruto->'products' else '[]'::jsonb end) p),
    'notas', o.bruto->>'notes',
    'comentarios', (select jsonb_agg(c->>'content') from jsonb_array_elements(case when jsonb_typeof(o.bruto->'Comment') = 'array' then o.bruto->'Comment' else '[]'::jsonb end) c),
    'peca', (select to_jsonb(p) - 'quem' from public.mt_assist_peca p where p.os = o.id),
    -- S.A. não tem valor na O.S.: o Exact paga pelo adicional aprovado
    'pago_exact', (select sum((a->>'value')::numeric) from jsonb_array_elements(case when jsonb_typeof(o.bruto->'PaymentAdditions') = 'array' then o.bruto->'PaymentAdditions' else '[]'::jsonb end) a where a->>'status' = 'APPROVED'),
    -- o que a assistência escreveu ao pedir a peça à fábrica
    'tatico', (select jsonb_agg(jsonb_build_object('nome', t->>'Nome', 'texto', t->>'Descri')) from jsonb_array_elements(case when jsonb_typeof(m.dados->'assistProdutos') = 'array' then m.dados->'assistProdutos' else '[]'::jsonb end) t),
    'lido', m.dados is not null,
    'pedidos', coalesce(
        (select jsonb_agg(jsonb_build_object('motivo', i->>'motivo', 'peca', i->>'peca', 'fotos', i->'fotos'))
           from jsonb_array_elements(coalesce(m.dados->'pecas', '[]'::jsonb)) pc, jsonb_array_elements(coalesce(pc->'itens', '[]'::jsonb)) i),
        (select jsonb_agg(jsonb_build_object('motivo', ap.tipo, 'peca', concat_ws(' · ', ap.produto, ap.descricao)))
           from public.mt_assist_pedido ap where ap.exact_assist_os = o.id)),
    'classe', (select ac.classe from public.mt_assist_classe ac where ac.os = o.id))
  from (select 1) u
  left join lateral (select d.dados from public.mt_consulta d where d.venda = o.id::text and d.chave in ('motivo', 'assist') order by (d.chave = 'motivo') desc limit 1) m on true;
$$;
revoke all on function public._jornada_os(public.mt_os) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.jornada_compra(p_busca text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb; cf record; doc text;
begin
  r := public.jornada_cliente(p_busca);   -- já confere o acesso
  if coalesce((r->>'achou')::boolean, false) is not true then return r; end if;
  select comissao_pct, pagamento_visita into cf from public.config where id = 1;
  doc := regexp_replace(coalesce(r->'cliente'->>'cpf', ''), '\D', '', 'g');
  return r || jsonb_build_object('valor_medida', cf.pagamento_visita, 'comissao_pct', cf.comissao_pct, 'pode_lancar_peca', public.eh_gestao(),
    -- S.A. (regulagem, vistoria, retorno) o Exact abre com o número 1111111: entram pelo CPF do cliente
    'avulsas', case when length(doc) >= 11 then (select jsonb_agg(public._jornada_os(o) || jsonb_build_object('assist', true, 'avulsa', true) order by o.criado_exact)
        from public.mt_os o where btrim(o.cliente_doc) = doc and o.titulo ilike 'S.A%'
          and not exists (select 1 from jsonb_array_elements(r->'vendas') w where w->>'numero' = o.venda)) end,
    -- o que o cliente reclamou no call center
    'relatos', (select jsonb_agg(jsonb_build_object('chamado', c.id, 'tipo', c.tipo::text, 'em', c.criado_em, 'texto', left(c.motivo, 900), 'pedido', c.pedido, 'resposta', c.resposta_texto) order by c.criado_em)
        from public.chamados c where c.tipo::text in ('assistencia', 'retorno_montador')
          and exists (select 1 from jsonb_array_elements(r->'vendas') w where position(w->>'numero' in coalesce(c.pedido, '')) > 0)), 'vendas', coalesce((
    select jsonb_agg(v || jsonb_build_object('x', jsonb_build_object(
      'rev_exact', (select max(i.valor_revertido) from public.exact_venda_item i where i.venda = v->>'numero'),
      'linha_pronta', (select coalesce(bool_or(i.item !~* '^(promob|#cupom)'), false) from public.exact_venda_item i where i.venda = v->>'numero'),
      'incluido_por', (select e.incluido_por from public.exact_vendas_rel e where e.numero = v->>'numero' limit 1),

      -- visita do consultor: só conta quando a visita foi feita (venda importada sem visita não paga)
      'visita_feita', (select coalesce((c.tratativa->>'realizada')::boolean, false) and coalesce((c.tratativa->>'semVisita')::boolean, false) is not true
          from public.vendas vd join public.chamados c on c.id = vd.chamado_id where vd.numero = v->>'numero' limit 1),
      -- valores que o financeiro conferiu para o consultor (base da comissão dele)
      'confirmado', (select jsonb_agg(jsonb_build_object('tipo', i.tipo, 'valor', i.valor, 'status', i.status, 'data', i.data_venda,
                'consultor', (select u.nome from public.chamados c join public.usuarios u on u.id = c.consultor_id where c.id = i.chamado_id)))
          from public.venda_itens i where i.numero = v->>'numero' and i.status::text <> 'cancelada'),

      -- toda medida desta venda: quem mediu e quanto custou
      'medidas', (select jsonb_agg(jsonb_build_object('chamado', c.id, 'criado', c.criado_em,
                'etapa', m->>'etapa', 'realizada', m->>'realizadaEm', 'liberada', m->>'liberadaEm', 'liberada_por', m->>'liberadaPor',
                'quem', coalesce(u.nome, nullif(m->>'medidorExact', '')),
                'papel', case when u.id is null then null
                              when exists (select 1 from public.usuario_setores s where s.usuario_id = u.id and s.setor_id = 'medidas') then 'medidor'
                              when exists (select 1 from public.usuario_setores s where s.usuario_id = u.id and s.setor_id = 'consultor_externo') then 'consultor'
                              else 'outro' end,
                'ambientes', m->>'qtdAmbientes', 'fotos', m->>'fotosExact', 'obs', nullif(btrim(coalesce(m->>'obs', '')), ''),
                'fora_do_pagamento', coalesce((m->>'semPagamento')::boolean, false) and coalesce(left(m->>'realizadaEm', 10), '') < '2026-11-29')
              order by c.criado_em)
          from public.chamados c
          cross join lateral (select coalesce(c.tratativa->'medida', '{}'::jsonb) m) mm
          left join public.usuarios u on u.id = c.medidor_id
          where c.pedido = v->>'numero' and c.tipo::text = 'medidas'),

      -- checklist: andamento, economia informada e o histórico inteiro
      'checklist', (select jsonb_build_object('chamado', c.id, 'cupom', public._ck_cupom(k), 'etapa', k->>'etapa', 'projetista', k->>'projetista', 'contatos', k->'contatos',
                'agendado', k->>'agendadoPara', 'confirmou', k->>'presencaConfirmadaEm', 'realizado', k->>'realizadoEm',
                'iniciado', k->'termo'->>'iniciadoEm', 'finalizado', k->'termo'->>'finalizadoEm',
                'ambientes', (select jsonb_agg(a->>'nome') from jsonb_array_elements(case when jsonb_typeof(k->'termo'->'ambientes') = 'array' then k->'termo'->'ambientes' else '[]'::jsonb end) a),
                'assinado', k->'termo'->'contrato'->>'em',
                'rec', (select to_jsonb(q) from (select rc.projetista, rc.valor_inicial, rc.desconto_pct, rc.valor_final, rc.diferenca, rc.recuperado, rc.faixa,
                            rc.comissao, rc.obs, rc.status, rc.informado_por, rc.informado_em, rc.decidido_por, rc.decidido_em, rc.motivo, rc.pago_em, rc.venda_tatico, rc.manual
                          from public.ck_recuperacao rc where rc.chamado_id = c.id) q),
                'historico', (select jsonb_agg(jsonb_build_object('em', h.quando, 'quem', h.quem_nome, 'texto', h.texto) order by h.quando desc)
                          from (select h.quando, h.quem_nome, left(h.texto, 400) texto from public.historico h where h.chamado_id = c.id order by h.quando desc limit 60) h))
          from public.chamados c cross join lateral (select coalesce(c.tratativa->'checklist', '{}'::jsonb) k) kk
          where c.pedido = v->>'numero' and c.tipo::text = 'checklist'
          order by (exists (select 1 from public.ck_recuperacao rc where rc.chamado_id = c.id)) desc, c.criado_em limit 1),

      'frete_tabela', (select sum(coalesce(f.valor_freteiro, f.valor_tabela)) from public.frete_entregas f where f.venda = v->>'numero'),

      -- todas as O.S.; "assist" separa a assistência (filha, reincidente S.A.A. ou aberta pela assistência técnica)
      'os', (select jsonb_agg(public._jornada_os(o) order by o.criado_exact)
          from public.mt_os o where o.venda = v->>'numero')
    )) order by v->>'data' desc)
    from jsonb_array_elements(r->'vendas') v), '[]'::jsonb));
end $function$;
revoke all on function public.jornada_compra(text) from public, anon;
grant execute on function public.jornada_compra(text) to authenticated;

-- quais O.S. a função assist-motivo pode ler para quem está pedindo
create or replace function public.jornada_os_ok(p_os bigint[]) returns table (os bigint, lido_em timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.jornada_cliente_guarda() then raise exception 'Sem acesso à jornada do cliente'; end if;
  return query select o.id, (select d.criado_em from public.mt_consulta d where d.chave = 'motivo' and d.venda = o.id::text)
    from public.mt_os o where o.id = any(p_os[1:30]) and (o.pai_id is not null or o.assist_tec is not null or o.titulo ilike 'S.A.%' or o.titulo ilike '%(Assist%');
end $$;
revoke all on function public.jornada_os_ok(bigint[]) from public, anon;
grant execute on function public.jornada_os_ok(bigint[]) to authenticated;
