-- MONTAGEM · 02/12/2026 — app do montador (fase de teste, começando pelo Nilson Soares).
-- Setor "montador": quem entra com ele cai direto no app "Minhas montagens" (src/movel/Montador.tsx).
-- O montador vê SÓ o que é dele: o que está no calendário do Exact no nome dele (mt_evento pelo assemblerId)
-- e o que o 360 agendou para ele (mt_agendamento, etapa agendado). Finalizar com fotos e abrir assistência
-- ficam para a próxima etapa.

insert into public.setores (id, nome, ordem) values ('montador', 'Montador', 30)
on conflict (id) do nothing;

alter table public.montadores add column if not exists usuario_id uuid references public.usuarios(id) on delete set null;
create unique index if not exists montadores_usuario_uk on public.montadores(usuario_id) where usuario_id is not null;

/** o montador do usuário logado (ou nada) */
create or replace function public._meu_montador() returns public.montadores
language sql stable security definer set search_path to '' as $$
  select m.* from public.montadores m where m.usuario_id = auth.uid() and m.ativo and public.usuario_ativo() limit 1;
$$;
revoke all on function public._meu_montador() from public, anon;

/** a lista do app: um item por O.S. por dia, do Exact e do 360, sem repetir */
create or replace function public.mt_minhas_montagens(p_de date default null, p_ate date default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; d0 date; d1 date; saida jsonb;
begin
  m := public._meu_montador();
  if m.id is null then return jsonb_build_object('montador', null, 'itens', '[]'::jsonb); end if;
  d0 := coalesce(p_de, (now() at time zone 'America/Sao_Paulo')::date);
  d1 := coalesce(p_ate, d0 + 14);
  with ex as (
    select (e.inicio at time zone 'America/Sao_Paulo')::date dia, e.os_id os, e.externo, e.venda, e.cliente nome_ev, e.descricao,
           e.inicio at time zone 'America/Sao_Paulo' ini, e.fim at time zone 'America/Sao_Paulo' fim, e.status, e.tipo, e.classe, 'exact'::text origem, null::text etapa, e.notas obs
    from public.mt_evento e
    where m.exact_id is not null and e.assembler_id = m.exact_id
      and e.inicio < ((d1 + 1)::timestamp at time zone 'America/Sao_Paulo') and e.fim > (d0::timestamp at time zone 'America/Sao_Paulo')
      and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'),
  ag as (
    select x.d dia, a.os_id os, o.externo, o.venda, o.cliente nome_ev, o.titulo descricao,
           (x.d + coalesce(a.agendado_para::time, '08:00'::time))::timestamp ini, null::timestamp fim, o.status, o.tipo, o.classe, '360'::text origem, a.etapa, a.obs
    from public.mt_agendamento a join public.mt_os o on o.id = a.os_id
    cross join lateral unnest(a.dias) x(d)
    where a.montador_id = m.id and a.etapa = 'agendado' and x.d between d0 and d1
      and not exists (select 1 from ex where ex.os = a.os_id and ex.dia = x.d)),
  tudo as (select * from ex union all select * from ag)
  select coalesce(jsonb_agg(jsonb_build_object(
      'dia', t.dia, 'inicio', t.ini, 'fim', t.fim, 'os', t.os, 'numero', coalesce(t.externo, o.externo, t.os), 'venda', coalesce(t.venda, o.venda),
      'cliente', coalesce(nullif(o.cliente, ''), t.nome_ev, '—'),
      'endereco', coalesce(nullif(public._mt_endereco(o.entrega), ''), btrim(split_part(coalesce(t.descricao, ''), '|', 3))),
      'cidade', btrim(coalesce(o.entrega->>'city', '')), 'cep', btrim(coalesce(o.entrega->>'zipCode', o.entrega->>'cep', '')),
      'tel1', o.telefone1, 'tel2', o.telefone2, 'horas', o.horas, 'valor', o.valor,
      'tipo', coalesce(t.tipo, o.tipo), 'classe', coalesce(t.classe, o.classe), 'status', coalesce(t.status, o.status),
      'origem', t.origem, 'obs', nullif(btrim(coalesce(t.obs, '')), ''), 'temFicha', o.id is not null
    ) order by t.ini, t.os), '[]'::jsonb) into saida
  from tudo t left join public.mt_os o on o.id = t.os;
  return jsonb_build_object('montador', jsonb_build_object('id', m.id, 'nome', m.nome), 'de', d0, 'ate', d1, 'itens', saida);
end $$;
revoke all on function public.mt_minhas_montagens(date, date) from public, anon;
grant execute on function public.mt_minhas_montagens(date, date) to authenticated;

/** a O.S. aberta no app — só se for dele (no Exact ou no 360) */
create or replace function public.mt_minha_os(p_os bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; o public.mt_os;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not (exists (select 1 from public.mt_evento e where e.os_id = p_os and m.exact_id is not null and e.assembler_id = m.exact_id)
       or exists (select 1 from public.mt_agendamento a where a.os_id = p_os and a.montador_id = m.id and a.etapa in ('agendado', 'realizado'))) then
    raise exception 'Esta O.S. não está na sua agenda';
  end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O 360 ainda não tem os dados desta O.S.'; end if;
  return jsonb_build_object(
    'os', o.id, 'numero', coalesce(o.externo, o.id), 'venda', o.venda, 'cliente', o.cliente, 'tipo', o.tipo, 'classe', o.classe,
    'tel1', o.telefone1, 'tel2', o.telefone2, 'horas', o.horas, 'valor', o.valor,
    'endereco', public._mt_endereco(o.entrega), 'cidade', btrim(coalesce(o.entrega->>'city', '')),
    'obsExact', nullif(btrim(coalesce(o.bruto->>'notes', '')), ''),
    'obs360', (select nullif(btrim(coalesce(a.obs, '')), '') from public.mt_agendamento a where a.os_id = o.id),
    'produtos', coalesce((select jsonb_agg(jsonb_build_object(
        'nome', btrim(coalesce(p->'product'->>'description', '')), 'qtd', coalesce((p->>'quantity')::numeric, 1),
        'horas', coalesce((p->'product'->>'assemblyTime')::numeric, 0),
        'classe', case when p->'product'->>'type' = 'COMPOSED_PRODUCT' then 'projetado' else 'pronta' end)
      order by p->'product'->>'description')
      from jsonb_array_elements(case when jsonb_typeof(o.bruto->'products') = 'array' then o.bruto->'products' else '[]'::jsonb end) p), '[]'::jsonb),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('nome', coalesce(a->>'originalFileName', a->>'fileName', 'anexo'), 'url', a->>'url', 'mime', a->>'mimeType'))
      from jsonb_array_elements(case when jsonb_typeof(o.bruto->'attachments') = 'array' then o.bruto->'attachments' else '[]'::jsonb end) a
      where coalesce(a->>'url', '') like 'http%'), '[]'::jsonb),
    'dias', coalesce((select jsonb_agg(distinct (e.inicio at time zone 'America/Sao_Paulo')::date) from public.mt_evento e
      where e.os_id = o.id and e.assembler_id = m.exact_id), '[]'::jsonb));
end $$;
revoke all on function public.mt_minha_os(bigint) from public, anon;
grant execute on function public.mt_minha_os(bigint) to authenticated;
