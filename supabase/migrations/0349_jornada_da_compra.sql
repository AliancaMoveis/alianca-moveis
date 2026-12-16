-- JORNADA DO CLIENTE por COMPRA: a venda inicial, o checklist e a venda final contados juntos.
-- A ligação inicial → final vem do número que o projetista informa na recuperação (ck_recuperacao.venda_tatico).
-- jornada_cliente() continua igual; jornada_compra() acrescenta em cada venda o bloco "x" com o que cada etapa custou.

-- valor da peça pedida em cada assistência (lançado pela Gestão na própria jornada)
create table public.mt_assist_peca (
  os bigint primary key,
  valor numeric(12,2) not null check (valor >= 0),
  obs text,
  quem uuid,
  quem_nome text,
  em timestamptz not null default now()
);
-- sem políticas: só as funções abaixo leem e gravam
alter table public.mt_assist_peca enable row level security;
revoke all on public.mt_assist_peca from anon, authenticated;

create or replace function public.mt_assist_peca_salvar(p_os bigint, p_valor numeric, p_obs text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare quem text;
begin
  if not public.eh_gestao() then raise exception 'Só a Gestão lança o valor da peça'; end if;
  if not exists (select 1 from public.mt_os o where o.id = p_os) then raise exception 'O.S. não encontrada'; end if;
  if p_valor is null then
    delete from public.mt_assist_peca where os = p_os;
    return jsonb_build_object('ok', true, 'valor', null);
  end if;
  if p_valor < 0 or p_valor > 999999 then raise exception 'Valor fora do esperado'; end if;
  select nome into quem from public.usuarios where id = auth.uid();
  insert into public.mt_assist_peca (os, valor, obs, quem, quem_nome)
  values (p_os, round(p_valor, 2), nullif(btrim(coalesce(p_obs, '')), ''), auth.uid(), quem)
  on conflict (os) do update set valor = excluded.valor, obs = excluded.obs, quem = excluded.quem, quem_nome = excluded.quem_nome, em = now();
  return jsonb_build_object('ok', true, 'valor', round(p_valor, 2));
end $$;
revoke all on function public.mt_assist_peca_salvar(bigint, numeric, text) from public, anon;
grant execute on function public.mt_assist_peca_salvar(bigint, numeric, text) to authenticated;

create or replace function public.jornada_compra(p_busca text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r jsonb; cf record;
begin
  r := public.jornada_cliente(p_busca);   -- já confere o acesso
  if coalesce((r->>'achou')::boolean, false) is not true then return r; end if;
  select comissao_pct, pagamento_visita into cf from public.config where id = 1;
  return r || jsonb_build_object('valor_medida', cf.pagamento_visita, 'comissao_pct', cf.comissao_pct, 'pode_lancar_peca', public.eh_gestao(), 'vendas', coalesce((
    select jsonb_agg(v || jsonb_build_object('x', jsonb_build_object(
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
      'checklist', (select jsonb_build_object('chamado', c.id, 'etapa', k->>'etapa', 'projetista', k->>'projetista', 'contatos', k->'contatos',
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
      'os', (select jsonb_agg(jsonb_build_object('os', o.id, 'externo', o.externo, 'titulo', split_part(o.titulo, ' |', 1), 'status', o.status::text, 'montador', o.owner_nome,
                'horas', o.horas, 'valor', round(coalesce(o.valor, 0), 2), 'criado', o.criado_exact, 'saiu', o.saiu_em,
                'assist', (o.pai_id is not null or o.assist_tec is not null or o.titulo ilike 'S.A.A%' or o.titulo ilike '%(Assist%'),
                'dia', (select min(e.inicio) from public.mt_evento e where e.os_id = o.id),
                'adicionais', (select jsonb_agg(jsonb_build_object('o', ad.descricao, 'v', ad.valor)) from public.mt_adicional ad where ad.os_id = o.id and ad.status = 'aprovado'),
                'peca', (select to_jsonb(p) - 'quem' from public.mt_assist_peca p where p.os = o.id),
                'pedidos', coalesce(
                    (select jsonb_agg(jsonb_build_object('motivo', i->>'motivo', 'peca', i->>'peca'))
                       from public.mt_consulta d, jsonb_array_elements(coalesce(d.dados->'pecas', '[]'::jsonb)) pc, jsonb_array_elements(coalesce(pc->'itens', '[]'::jsonb)) i
                      where d.chave = 'assist' and d.dados->>'os' = o.id::text),
                    (select jsonb_agg(jsonb_build_object('motivo', ap.tipo, 'peca', concat_ws(' · ', ap.produto, ap.descricao)))
                       from public.mt_assist_pedido ap where ap.exact_assist_os = o.id)),
                'classe', (select ac.classe from public.mt_assist_classe ac where ac.os = o.id))
              order by o.criado_exact)
          from public.mt_os o where o.venda = v->>'numero')
    )) order by v->>'data' desc)
    from jsonb_array_elements(r->'vendas') v), '[]'::jsonb));
end $$;
revoke all on function public.jornada_compra(text) from public, anon;
grant execute on function public.jornada_compra(text) to authenticated;
