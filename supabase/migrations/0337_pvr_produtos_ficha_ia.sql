-- 0337 (aplicado via apply_migration em 07/12/2026) · Pós-venda rápido: produtos da venda + ficha técnica com IA.
--
-- Ideia do Washington: mandar ao cliente foto, descrição, medida e cor de cada produto e VALIDAR com ele
-- (foto, medida, cor, altura do guarda-roupa, "vai caber no seu espaço?"). As informações de muitos produtos
-- (guarda-roupas principalmente) estão na internet: a IA faz a varredura, alguém do setor valida UMA vez e a
-- ficha fica guardada para sempre (produto_ficha) — separada da tabela produtos, que é reimportada do Tático.
--
-- · produto_ficha       1 por código de produto: medidas (cm), cor, descrição, foto, fonte; status sugerida → validada
-- · pvr_venda.produtos  os produtos desta venda (o relatório do Exact não traz os itens) com a validação do cliente:
--                       [{codigo, nome, qtd, v:{foto,descricao,medida,cor,altura,espaco: ok|div|na}, espaco:{altura,largura}, oque, solucao}]

create table if not exists public.produto_ficha (
  codigo        text primary key,
  nome          text,
  descricao     text,
  altura        numeric,
  largura       numeric,
  profundidade  numeric,
  peso          numeric,
  cor           text,
  foto_url      text,
  fonte_url     text,
  fontes        jsonb,
  status        text not null default 'sugerida' check (status in ('sugerida', 'validada')),
  ia_em         timestamptz,
  ia_modelo     text,
  ia_bruto      jsonb,
  validado_por  text,
  validado_em   timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.produto_ficha enable row level security;
do $$ begin create policy produto_ficha_ver on public.produto_ficha for select to authenticated using (public.usuario_ativo()); exception when duplicate_object then null; end $$;

alter table public.pvr_venda add column if not exists produtos jsonb not null default '[]'::jsonb;

/** busca no cadastro de produtos (código ou partes do nome), com a ficha se houver — para montar os produtos da venda */
create or replace function public.pvr_produto_buscar(p_q text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q text := btrim(coalesce(p_q, '')); toks text[];
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  if length(q) < 2 then return '[]'::jsonb; end if;
  toks := regexp_split_to_array(upper(q), '\s+');
  return coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('codigo', p.codigo, 'nome', p.nome, 'fabricante', p.fabricante, 'cor', p.cor,
             'ficha', (select f.status from public.produto_ficha f where f.codigo = p.codigo)) x
      from public.produtos p
     where p.codigo = q or (select bool_and(upper(p.nome) like '%' || t || '%') from unnest(toks) t)
     order by (p.codigo = q) desc, p.nome limit 30) s), '[]'::jsonb);
end $$;
revoke all on function public.pvr_produto_buscar(text) from public, anon;
grant execute on function public.pvr_produto_buscar(text) to authenticated;

/** fichas dos códigos pedidos; sem ficha no código, devolve a ficha VALIDADA de outro código com o mesmo nome (reaproveita) */
create or replace function public.produto_fichas(p_codigos text[]) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(c, f), '{}'::jsonb) from (
    select c, coalesce(
      (select to_jsonb(x) - 'ia_bruto' from public.produto_ficha x where x.codigo = c),
      (select to_jsonb(x) - 'ia_bruto' || jsonb_build_object('herdada_de', x.codigo, 'status', 'sugerida') from public.produto_ficha x
         join public.produtos p on p.codigo = c where x.status = 'validada' and upper(x.nome) = upper(p.nome) limit 1)) f
    from unnest(p_codigos) c) s where f is not null and public.usuario_ativo();
$$;
revoke all on function public.produto_fichas(text[]) from public, anon;
grant execute on function public.produto_fichas(text[]) to authenticated;

/** dados do produto para a IA pesquisar (chamada pela api/produto-ficha com o login da pessoa) */
create or replace function public.produto_para_ia(p_codigo text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when public.pode_pvr() then (select jsonb_build_object('codigo', p.codigo, 'nome', p.nome, 'fabricante', p.fabricante, 'cor', p.cor,
           'tamanho', p.tamanho, 'altura', p.altura, 'largura', p.largura, 'profundidade', p.profundidade, 'ref', p.ref) from public.produtos p where p.codigo = p_codigo) end;
$$;
revoke all on function public.produto_para_ia(text) from public, anon;
grant execute on function public.produto_para_ia(text) to authenticated;

/** grava a ficha. p_validar = true: confirmada por uma pessoa (fica para sempre); false: sugestão da IA (não apaga uma validada) */
create or replace function public.produto_ficha_salvar(p_codigo text, p jsonb, p_validar boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare eu text := (select nome from public.usuarios where id = auth.uid()); atual public.produto_ficha; n numeric;
  num text[] := array['altura', 'largura', 'profundidade', 'peso'];
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  select * into atual from public.produto_ficha where codigo = p_codigo;
  if not p_validar and atual.status = 'validada' then
    update public.produto_ficha set ia_bruto = p->'bruto', ia_em = now(), ia_modelo = p->>'modelo' where codigo = p_codigo;
    return jsonb_build_object('ok', true, 'mantida', 'validada');
  end if;
  insert into public.produto_ficha as f (codigo, nome, descricao, altura, largura, profundidade, peso, cor, foto_url, fonte_url, fontes, status,
                                         ia_em, ia_modelo, ia_bruto, validado_por, validado_em, atualizado_em)
  values (p_codigo, coalesce(p->>'nome', (select nome from public.produtos where codigo = p_codigo)), nullif(btrim(p->>'descricao'), ''),
          nullif(regexp_replace(coalesce(p->>'altura', ''), '[^0-9.]', '', 'g'), '')::numeric,
          nullif(regexp_replace(coalesce(p->>'largura', ''), '[^0-9.]', '', 'g'), '')::numeric,
          nullif(regexp_replace(coalesce(p->>'profundidade', ''), '[^0-9.]', '', 'g'), '')::numeric,
          nullif(regexp_replace(coalesce(p->>'peso', ''), '[^0-9.]', '', 'g'), '')::numeric,
          nullif(btrim(p->>'cor'), ''), nullif(btrim(p->>'foto_url'), ''), nullif(btrim(p->>'fonte_url'), ''), p->'fontes',
          case when p_validar then 'validada' else 'sugerida' end,
          case when p ? 'bruto' then now() end, p->>'modelo', p->'bruto',
          case when p_validar then eu end, case when p_validar then now() end, now())
  on conflict (codigo) do update set nome = excluded.nome, descricao = excluded.descricao, altura = excluded.altura, largura = excluded.largura,
         profundidade = excluded.profundidade, peso = excluded.peso, cor = excluded.cor, foto_url = excluded.foto_url, fonte_url = excluded.fonte_url,
         fontes = coalesce(excluded.fontes, f.fontes), status = excluded.status,
         ia_em = coalesce(excluded.ia_em, f.ia_em), ia_modelo = coalesce(excluded.ia_modelo, f.ia_modelo), ia_bruto = coalesce(excluded.ia_bruto, f.ia_bruto),
         validado_por = coalesce(excluded.validado_por, f.validado_por), validado_em = coalesce(excluded.validado_em, f.validado_em), atualizado_em = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.produto_ficha_salvar(text, jsonb, boolean) from public, anon;
grant execute on function public.produto_ficha_salvar(text, jsonb, boolean) to authenticated;

/** produtos desta venda + a validação do cliente */
create or replace function public.pvr_produtos_salvar(p_numero text, p_produtos jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  if jsonb_typeof(coalesce(p_produtos, '[]'::jsonb)) <> 'array' then raise exception 'Lista de produtos inválida'; end if;
  update public.pvr_venda set produtos = coalesce(p_produtos, '[]'::jsonb), atualizado_em = now() where numero = p_numero;
end $$;
revoke all on function public.pvr_produtos_salvar(text, jsonb) from public, anon;
grant execute on function public.pvr_produtos_salvar(text, jsonb) to authenticated;

-- novos itens do roteiro (pedido do Washington): "vai caber no seu espaço?" e o prazo de 45 dias para peça avariada
update public.pvr_cfg set valor = (
  select jsonb_agg(i order by o) from (
    select i, o from jsonb_array_elements(valor) with ordinality e(i, o)
    union all select '{"id":"espaco","tipo":"conferir","titulo":"Vai caber no seu espaço?","fala":"Você mediu o espaço onde o móvel vai ficar? Confira a altura (pé-direito, viga, janela, tomada) e a largura. No caso do guarda-roupa, a altura do móvel precisa de uma folga para ser montado em pé."}'::jsonb, 8.5
    union all select '{"id":"peca_45","tipo":"informar","titulo":"Peça avariada: até 45 dias após a montagem","fala":"Se alguma peça vier avariada ou precisar ser trocada, a loja precisa de até 45 dias depois da montagem para a reposição com a fábrica."}'::jsonb, 4.5
  ) z where not (valor @> '[{"id":"espaco"}]'::jsonb)), atualizado_em = now(), atualizado_por = 'Claude (ideias do Washington)'
where chave = 'roteiro' and not (valor @> '[{"id":"espaco"}]'::jsonb);

-- ficha devolve os produtos com as fichas; números contam os erros de produto como itens
create or replace function public.pvr_ficha_produtos(p_numero text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when public.pode_pvr() then (
    select public.produto_fichas(coalesce(array_agg(e->>'codigo'), '{}'))
      from public.pvr_venda p, jsonb_array_elements(p.produtos) e where p.numero = p_numero) end;
$$;
revoke all on function public.pvr_ficha_produtos(text) from public, anon;
grant execute on function public.pvr_ficha_produtos(text) to authenticated;

create or replace function public.pvr_numeros(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  if not public.pode_pvr() then raise exception 'Sem acesso ao pós-venda rápido'; end if;
  with b as (select * from public.pvr_venda where dia_venda between p_de and p_ate and etapa <> 'fora'),
  it as (select b.numero, b.vendedor, e.key item, e.value->>'r' r from b, jsonb_each(b.respostas) e where b.etapa = 'concluido'
         union all
         select b.numero, b.vendedor, 'produto_' || k.key, k.value #>> '{}' from b, jsonb_array_elements(b.produtos) pr, jsonb_each(coalesce(pr->'v', '{}'::jsonb)) k
          where b.etapa = 'concluido'),
  rec as (select b.numero, b.etapa,
            (select count(*) from public.chamados c where trim(c.pedido) = b.numero and c.criado_em > coalesce(b.concluido_em, b.incluida_em)) n
          from b)
  select jsonb_build_object(
    'total', (select count(*) from b),
    'concluidos', (select count(*) from b where etapa = 'concluido'),
    'a_contatar', (select count(*) from b where etapa in ('a_contatar', 'tentando', 'aguardando')),
    'sem_contato', (select count(*) from b where etapa = 'sem_contato'),
    'com_erro', (select count(distinct numero) from it where r = 'div'),
    'por_item', coalesce((select jsonb_agg(jsonb_build_object('item', item, 'div', d, 'tot', t) order by d desc) from (select item, count(*) filter (where r = 'div') d, count(*) filter (where r in ('ok','div')) t from it group by item) z), '[]'::jsonb),
    'por_vendedor', coalesce((select jsonb_agg(jsonb_build_object('vendedor', vendedor, 'vendas', v, 'com_erro', e, 'erros', d) order by e desc, v desc) from (
        select coalesce(b.vendedor, '—') vendedor, count(distinct b.numero) filter (where b.etapa = 'concluido') v,
               count(distinct it.numero) filter (where it.r = 'div') e, count(*) filter (where it.r = 'div') d
          from b left join it on it.numero = b.numero group by 1) z where v > 0), '[]'::jsonb),
    'por_pessoa', coalesce((select jsonb_agg(jsonb_build_object('nome', concluido_por, 'n', n) order by n desc) from (select concluido_por, count(*) n from b where etapa = 'concluido' group by 1) z), '[]'::jsonb),
    'reclam_contatados', (select jsonb_build_object('vendas', count(*), 'com_chamado', count(*) filter (where n > 0)) from rec where etapa = 'concluido'),
    'reclam_nao_contatados', (select jsonb_build_object('vendas', count(*), 'com_chamado', count(*) filter (where n > 0)) from rec where etapa <> 'concluido'),
    'fichas_validadas', (select count(*) from public.produto_ficha where status = 'validada')
  ) into r;
  return r;
end $$;

-- (aplicado como 0337b) resumo na ficha do chamado: também os produtos com divergência (o que o cliente esperava e a solução)
create or replace function public.pvr_resumo(p_pedido text, p_doc text default '') returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare d text := regexp_replace(coalesce(p_doc, ''), '\D', '', 'g');
begin
  if not public.usuario_ativo() then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('numero', p.numero, 'dia_venda', p.dia_venda, 'etapa', p.etapa, 'vendedor', p.vendedor,
        'concluido_em', p.concluido_em, 'concluido_por', p.concluido_por, 'prazo_prometido', p.prazo_prometido, 'obs', p.obs, 'tentativas', p.tentativas,
        'divergencias', (select coalesce(jsonb_agg(jsonb_build_object('item', e.key, 'oque', e.value->>'oque', 'solucao', e.value->>'solucao')), '[]'::jsonb)
                           from jsonb_each(p.respostas) e where e.value->>'r' = 'div')
                        || (select coalesce(jsonb_agg(jsonb_build_object('item', 'produto', 'produto', pr->>'nome', 'oque', pr->>'oque', 'solucao', pr->>'solucao')), '[]'::jsonb)
                           from jsonb_array_elements(p.produtos) pr where coalesce(pr->'v', '{}'::jsonb) @> '{}'::jsonb and exists (select 1 from jsonb_each_text(coalesce(pr->'v', '{}'::jsonb)) k where k.value = 'div')),
        'produtos', (select coalesce(jsonb_agg(pr->>'nome'), '[]'::jsonb) from jsonb_array_elements(p.produtos) pr),
        'titulos', (select jsonb_object_agg(i->>'id', i->>'titulo') from jsonb_array_elements(public.pvr_cfg_valor('roteiro')) i)) order by p.dia_venda desc)
      from public.pvr_venda p
     where p.etapa <> 'fora' and (p.numero = trim(coalesce(p_pedido, '')) or (d <> '' and p.doc = d))), '[]'::jsonb);
end $$;
