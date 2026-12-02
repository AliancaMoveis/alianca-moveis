-- MONTAGEM · 02/12/2026
-- 1) Buscar cliente: todas as O.S. (por O.S., venda, nome, telefone, CPF), com o estado no 360 e no Exact.
-- 2) App do montador: a ficha mostra o agendamento (dias e horário) e os arquivos do projeto da venda.

create or replace function public.mt_buscar(p_q text default '', p_filtro text default 'todos', p_lim int default 80) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q text := btrim(coalesce(p_q, '')); dig text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso à montagem'; end if;
  return coalesce((select jsonb_agg(r order by r->>'ordem' desc) from (
    select jsonb_build_object(
      'os', o.id, 'numero', coalesce(o.externo, o.id), 'venda', o.venda, 'cliente', o.cliente, 'tipo', o.tipo, 'classe', o.classe,
      'cidade', btrim(coalesce(o.entrega->>'city', '')), 'status', o.status, 'horas', o.horas, 'valor', o.valor,
      'criada', o.criado_exact, 'pai', o.pai_id, 'saiu', o.saiu_em is not null,
      'etapa', a.etapa, 'dias', a.dias, 'hora', a.agendado_para, 'montador', a.montador_nome, 'agendadoPor', a.agendado_por,
      'exact', a.exact_estado,
      'finalizado', f.em is not null, 'finalizadoEm', f.em,
      'iniciado', x.iniciado_em, 'concluido', x.finalizado_em,
      'situacao', s.sit,
      'ordem', coalesce(o.mudou_exact, o.criado_exact)::text) r
    from public.mt_os o
    left join public.mt_agendamento a on a.os_id = o.id
    left join public.mt_finalizacao f on f.os_id = o.id
    left join lateral (select * from public.mt_execucao e where e.os_id = o.id order by e.dia desc limit 1) x on true
    cross join lateral (select case
        when f.em is not null or o.status = 'ASSEMBLE_FINALIZED' then 'finalizada'
        when x.finalizado_em is not null or o.status in ('ASSEMBLE_WAITING_ANALYSIS', 'ASSEMBLE_APPROVED', 'ASSEMBLE_PAYMENT_APPROVED') then 'montada'
        when x.iniciado_em is not null then 'andamento'
        when o.status in ('ASSEMBLE_TECHNICAL_ASSISTANCE', 'ASSEMBLE_WAITING_PARTS') then 'assistencia'
        when o.status = 'ASSEMBLE_REJECTED' then 'rejeitada'
        when o.status = 'ASSEMBLE_CANCELLED' or o.saiu_em is not null then 'cancelada'
        when a.etapa in ('agendado', 'realizado') or o.status = 'ASSEMBLE_PENDING' then 'agendada'
        else 'a_agendar' end sit) s
    where (q = '' or o.cliente ilike '%' || q || '%' or coalesce(o.venda, '') = q
           or (dig <> '' and (o.externo::text = dig or o.id::text = dig or coalesce(o.venda, '') = dig
               or regexp_replace(coalesce(o.telefone1, '') || ' ' || coalesce(o.telefone2, ''), '\D', '', 'g') like '%' || dig || '%'
               or regexp_replace(coalesce(o.cliente_doc, ''), '\D', '', 'g') = dig)))
      and (coalesce(p_filtro, 'todos') = 'todos' or s.sit = p_filtro)
    order by coalesce(o.mudou_exact, o.criado_exact) desc nulls last
    limit greatest(1, least(coalesce(p_lim, 80), 300))) z), '[]'::jsonb);
end $$;
revoke all on function public.mt_buscar(text, text, int) from public, anon;
grant execute on function public.mt_buscar(text, text, int) to authenticated;

-- contagem por situação (para os chips do filtro)
create or replace function public.mt_buscar_contagem() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.pode_mt_agendar() then raise exception 'Sem acesso à montagem'; end if;
  return (select jsonb_object_agg(sit, n) from (select (r->>'situacao') sit, count(*) n
    from jsonb_array_elements(public.mt_buscar('', 'todos', 300)) r group by 1) z);
end $$;
revoke all on function public.mt_buscar_contagem() from public, anon;
grant execute on function public.mt_buscar_contagem() to authenticated;

/* ── app do montador: pode a O.S.? ── */
create or replace function public._mt_os_e_minha(p_os bigint) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.mt_evento e, lateral (select (public._meu_montador()).exact_id x) mm
                  where e.os_id = p_os and mm.x is not null and e.assembler_id = mm.x)
      or exists (select 1 from public.mt_agendamento a, lateral (select (public._meu_montador()).id mid) mm
                  where a.os_id = p_os and a.montador_id = mm.mid and a.etapa in ('agendado', 'realizado'));
$$;
revoke all on function public._mt_os_e_minha(bigint) from public, anon;

-- arquivos do projeto (venda) para o montador: mesma função de borda da tela do escritório
create table if not exists public.mt_req_dono (req bigint primary key, uid uuid not null, os_id bigint not null, em timestamptz default now());
alter table public.mt_req_dono enable row level security;

create or replace function public.mt_meus_arquivos(p_os bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare req bigint;
begin
  if not public._mt_os_e_minha(p_os) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-assemble',
    headers := jsonb_build_object('Content-Type','application/json','x-exact-segredo',(select segredo from public.exact_config where id = 1)),
    body := jsonb_build_object('acao','arquivos','os', p_os),
    timeout_milliseconds := 170000) into req;
  insert into public.mt_req_dono(req, uid, os_id) values (req, auth.uid(), p_os);
  delete from public.mt_req_dono where em < now() - interval '1 day';
  return req;
end $$;
revoke all on function public.mt_meus_arquivos(bigint) from public, anon;
grant execute on function public.mt_meus_arquivos(bigint) to authenticated;

create or replace function public.mt_meus_arquivos_resultado(p_req bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  if not exists (select 1 from public.mt_req_dono d where d.req = p_req and d.uid = auth.uid()) then raise exception 'Pedido não encontrado'; end if;
  select status_code, content, error_msg into r from net._http_response where id = p_req;
  if not found then return null; end if;
  if r.status_code = 200 then return r.content::jsonb - 'orcamento'; end if;   -- orçamento (valores do cliente) não vai ao montador
  return jsonb_build_object('erro', coalesce(r.error_msg, 'Exact não respondeu (' || coalesce(r.status_code::text, 'tempo esgotado') || ')'));
end $$;
revoke all on function public.mt_meus_arquivos_resultado(bigint) from public, anon;
grant execute on function public.mt_meus_arquivos_resultado(bigint) to authenticated;

-- a ficha do montador passa a trazer o agendamento completo
create or replace function public.mt_minha_os(p_os bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; o public.mt_os; base jsonb;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_e_minha(p_os) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  select * into o from public.mt_os where id = p_os;
  if not found then raise exception 'O 360 ainda não tem os dados desta O.S.'; end if;
  base := jsonb_build_object(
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
  return base || jsonb_build_object(
    -- o que a loja marcou no 360
    'agendamento', (select jsonb_build_object('dias', a.dias, 'hora', a.agendado_para, 'horas', a.horas, 'por', a.agendado_por,
        'em', a.atualizado_em, 'etapa', a.etapa)
      from public.mt_agendamento a where a.os_id = o.id and a.montador_id = m.id),
    -- o que está no calendário do Exact (início e fim de cada dia)
    'horarios', coalesce((select jsonb_agg(jsonb_build_object('inicio', e.inicio, 'fim', e.fim) order by e.inicio)
      from public.mt_evento e where e.os_id = o.id and m.exact_id is not null and e.assembler_id = m.exact_id
        and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'), '[]'::jsonb));
end $$;
