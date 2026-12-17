-- 0346 · Projeto 3D (DXF do Promob) ligado ao checklist, à venda e à montagem
-- O projetista (ou os estagiários, pela tela Checklist → Adicionar projeto 3D) exporta no Promob
-- "Exportar → Arquivo 3D" (DXF) e anexa. O navegador converte o DXF na cena do visualizador e a função
-- promob-ler guarda a cena no bucket "checklist" (<chamado>/3d/<id>.json) e registra aqui.
-- O visualizador (área do projetista, app do montador, montagem, pós-venda) lista estes 3D junto com os .promob.

create table if not exists public.promob_3d (
  id uuid primary key default gen_random_uuid(),
  chamado_id text not null references public.chamados(id) on delete cascade,
  venda text,                 -- venda do checklist (pedido do chamado)
  promob_ref text,            -- .promob a que este 3D corresponde (legacy:<id> | ck:<caminho>), quando escolhido
  promob_nome text,
  nome text not null,         -- nome do arquivo .dxf
  path text not null,         -- cena convertida no bucket "checklist"
  pecas int, faces int, bytes_dxf bigint, titulo text,
  por uuid default auth.uid(), por_nome text,
  em timestamptz not null default now(),
  apagado_em timestamptz, apagado_por uuid
);
create index if not exists promob_3d_chamado_idx on public.promob_3d (chamado_id) where apagado_em is null;
create index if not exists promob_3d_venda_idx on public.promob_3d (venda) where apagado_em is null;
alter table public.promob_3d enable row level security;
revoke all on public.promob_3d from anon, authenticated;

-- quem pode anexar: checklist (setor), Gestão, projetista do checklist e quem tem o acesso extra "projeto_3d" (estagiários)
create or replace function public.pode_projeto3d() returns boolean
language sql stable security definer set search_path to '' as $$
  select public.pode_checklist() or public._ck_meu_projetista() is not null
      or exists (select 1 from public.usuario_acessos a where a.usuario_id = auth.uid() and a.acesso = 'projeto_3d');
$$;

-- contexto para a função promob-ler: checklist + venda (só para quem pode anexar 3D)
create or replace function public.ck3d_contexto(p_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.chamados;
begin
  if not public.pode_projeto3d() then raise exception 'Você não tem acesso ao projeto 3D'; end if;
  select * into c from public.chamados where id = p_id and tipo = 'checklist';
  if not found then raise exception 'Checklist não encontrado'; end if;
  return jsonb_build_object('id', c.id, 'pedido', c.pedido, 'cliente', c.cliente, 'usuario', auth.uid(), 'nome', public._nome(auth.uid()));
end $$;

-- checklists realizados, com a data, o projetista, as vendas que o checklist gerou, a situação da montagem e os 3D anexados
create or replace function public.ck3d_lista() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  if not public.pode_projeto3d() then raise exception 'Você não tem acesso ao projeto 3D'; end if;
  with rel as (
    select x.numero, upper(regexp_replace(trim(coalesce(x.linha->>'Cliente','')), '\s+', ' ', 'g')) nome,
      right(regexp_replace(coalesce(x.linha->>'ClienteTel1',''), '\D', '', 'g'), 8) t1,
      right(regexp_replace(coalesce(x.linha->>'ClienteTel2',''), '\D', '', 'g'), 8) t2,
      coalesce(to_timestamp(nullif(x.linha->>'IncluidaEm',''), 'DD/MM/YYYY HH24:MI'), '1900-01-01'::timestamptz) inc
    from public.exact_vendas_rel x
  ),
  relt as (select numero, t1 tel, inc from rel where length(t1) = 8 union select numero, t2, inc from rel where length(t2) = 8),
  ck as (
    select c.id, c.pedido, c.cliente, c.telefone,
      coalesce((c.tratativa->'checklist'->>'agendadoPara')::timestamptz, c.criado_em) quando,
      nullif(c.tratativa->'checklist'->>'projetista','') projetista,
      upper(regexp_replace(trim(coalesce(c.cliente,'')), '\s+', ' ', 'g')) nome,
      right(regexp_replace(coalesce(c.telefone,''), '\D', '', 'g'), 8) tel,
      right(regexp_replace(coalesce(c.tratativa->'checklist'->>'telefone2',''), '\D', '', 'g'), 8) tel2
    from public.chamados c
    where c.tipo = 'checklist' and c.tratativa->'checklist'->>'etapa' = 'realizado'
  ),
  par as ( -- vendas que o checklist gerou (mesmo critério do promob_vendas: nome ou telefone, até 90 dias depois)
    select k.id, r.numero from ck k join rel r on k.nome <> '' and r.nome = k.nome
      where r.inc >= date_trunc('day', k.quando) and r.inc <= k.quando + interval '90 days'
    union select k.id, t.numero from ck k join relt t on length(k.tel) = 8 and t.tel = k.tel
      where t.inc >= date_trunc('day', k.quando) and t.inc <= k.quando + interval '90 days'
    union select k.id, t.numero from ck k join relt t on length(k.tel2) = 8 and t.tel = k.tel2
      where t.inc >= date_trunc('day', k.quando) and t.inc <= k.quando + interval '90 days'
    union select id, pedido from ck where pedido is not null
  ),
  os as ( -- a O.S. de montagem mais recente das vendas do checklist
    select distinct on (p.id) p.id, o.id os, o.status, o.owner_nome montador, o.venda
    from par p join public.mt_os o on o.venda = p.numero and o.tipo = 'normal'
    order by p.id, o.criado_exact desc nulls last
  ),
  d3 as (
    select chamado_id, count(*) n, max(em) ultimo from public.promob_3d where apagado_em is null group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', k.id, 'cliente', k.cliente, 'telefone', k.telefone, 'pedido', k.pedido,
      'quando', to_char(k.quando at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
      'projetista', k.projetista,
      'vendas', (select coalesce(jsonb_agg(distinct p.numero), '[]'::jsonb) from par p where p.id = k.id),
      'os', o.os, 'osStatus', o.status, 'montador', o.montador,
      'situacao', case
        when o.os is null then 'fabrica'
        when o.status in ('ASSEMBLE_SAIU', 'ASSEMBLE_FINALIZED') then 'montado'
        when o.status = 'ASSEMBLE_PENDING_SCHEDULE' then 'a_agendar'
        when o.status in ('ASSEMBLE_PENDING', 'ASSEMBLE_APPROVED') then 'agendada'
        when o.status = 'ASSEMBLE_CANCELLED' then 'cancelada'
        else 'pendencia' end,
      'n3d', coalesce(d.n, 0), 'ultimo3d', d.ultimo
    ) order by k.quando desc), '[]'::jsonb) into r
  from ck k left join os o on o.id = k.id left join d3 d on d.chamado_id = k.id;
  return r;
end $$;

-- quantos 3D o checklist tem (trava do "Finalizar atendimento" na área do projetista)
create or replace function public.ck3d_contar(p_id text) returns int
language sql stable security definer set search_path to '' as $$
  select case when public.pode_projeto3d() then (select count(*)::int from public.promob_3d where chamado_id = p_id and apagado_em is null) else 0 end;
$$;

revoke all on function public.pode_projeto3d(), public.ck3d_contexto(text), public.ck3d_lista(), public.ck3d_contar(text) from public, anon;
grant execute on function public.pode_projeto3d(), public.ck3d_contexto(text), public.ck3d_lista(), public.ck3d_contar(text) to authenticated;
