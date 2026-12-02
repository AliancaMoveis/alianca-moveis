-- 1) Complemento: visitas e medidas feitas num ciclo e que não entraram no pagamento daquele ciclo.
--    Entra na previsão do ciclo seguinte (ciclo_destino) como linha separada. O consultor só vê depois de publicado.
create table if not exists public.fechamento_complemento (
  id uuid primary key default gen_random_uuid(),
  ciclo_origem text not null, ciclo_destino text not null,
  usuario_id uuid not null,
  qtd_visitas int not null default 0, qtd_medidas int not null default 0,
  valor_unit numeric not null default 40, valor numeric not null default 0,
  obs text, publicado boolean not null default false,
  gerado_em timestamptz not null default now(), gerado_por uuid,
  unique (ciclo_origem, ciclo_destino, usuario_id)
);
alter table public.fechamento_complemento enable row level security;
drop policy if exists fechamento_complemento_gestao on public.fechamento_complemento;
create policy fechamento_complemento_gestao on public.fechamento_complemento for all to authenticated using (public.eh_gestao()) with check (public.eh_gestao());
drop policy if exists fechamento_complemento_ver on public.fechamento_complemento;
create policy fechamento_complemento_ver on public.fechamento_complemento for select to authenticated using (usuario_id = auth.uid() and publicado);

-- 2) Foto enviada pelo consultor no cliente = visita realizada (regra do Bruno, 02/12/2026).
create or replace function public._foto_marca_visita() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo in ('img', 'video') and new.criado_por is not null then
    update public.chamados c
       set tratativa = coalesce(c.tratativa, '{}'::jsonb) || jsonb_build_object('realizada', true, 'visitaRealizadaEm', now(), 'visitaRealizadaPor', 'Foto enviada pelo consultor', 'visitaRealizadaPorId', new.criado_por, 'visitaRealizadaObs', 'Visita registrada pela foto do cliente')
     where c.id = new.chamado_id and c.tipo = 'visita_consultor' and c.consultor_id = new.criado_por
       and coalesce((c.tratativa->>'realizada')::boolean, false) = false;
  end if;
  return new;
end $$;
drop trigger if exists trg_foto_marca_visita on public.anexos;
create trigger trg_foto_marca_visita after insert on public.anexos for each row execute function public._foto_marca_visita();

-- 3) Medida paga R$ 40 mesmo quando veio marcada "sem pagamento", a partir do ciclo de dezembro (medidas de 29/11 em diante).
create or replace function public._extrato_campo(p_uid uuid, p_de date, p_ate date)
 returns table(visitas integer, medidas integer, vendas integer, vendido numeric, reembolsos numeric, total numeric)
 language sql stable security definer set search_path to '' as $function$
  with cf as (select pagamento_visita pv, comissao_pct pct from public.config where id = 1),
  v as (select count(*)::int n from public.chamados c where c.consultor_id = p_uid and coalesce((c.tratativa->>'realizada')::boolean, false)
          and (c.data_loja is not null or coalesce(c.data_visita, c.data_loja)::date >= date '2026-11-29')
          and coalesce(c.data_visita, c.data_loja)::date between p_de and p_ate),
  m as (select count(*)::int n from public.chamados c where c.tipo = 'medidas' and c.medidor_id = p_uid and (c.tratativa->'medida'->>'realizadaEm') is not null
          and (not coalesce((c.tratativa->'medida'->>'semPagamento')::boolean, false) or ((c.tratativa->'medida'->>'realizadaEm')::timestamptz at time zone 'America/Sao_Paulo')::date >= date '2026-11-29')
          and ((c.tratativa->'medida'->>'realizadaEm')::timestamptz at time zone 'America/Sao_Paulo')::date between p_de and p_ate),
  pg as (select i.chamado_id, i.valor val, public._comp_item(i.data_venda, i.decidido_em, i.registrado_em) dia
           from public.venda_itens i join public.chamados c on c.id = i.chamado_id
          where c.consultor_id = p_uid and i.tipo in ('pago', 'pagamento') and i.status = 'efetivada'),
  s as (select count(distinct chamado_id)::int n, coalesce(sum(val), 0) val from pg where dia between p_de and p_ate),
  r as (select coalesce(sum(valor), 0) val from public.reembolsos where usuario_id = p_uid and status = 'aprovado' and data between p_de and p_ate)
  select v.n, m.n, s.n, s.val, r.val, (v.n + m.n) * cf.pv + s.val * cf.pct / 100 + r.val from v, m, s, r, cf;
$function$;

-- 4) Visitas de 29/11 em diante com loja agendada (de verdade) ou foto do consultor passam a constar como realizadas.
update public.chamados c
   set tratativa = coalesce(c.tratativa, '{}'::jsonb) || jsonb_build_object('realizada', true,
         'visitaRealizadaEm', to_jsonb(coalesce(c.data_visita, c.data_loja, now())),
         'visitaRealizadaPor', 'Ajuste 02/12/2026', 'visitaRealizadaObs', 'Visita registrada pela loja agendada ou pela foto do cliente')
 where c.tipo = 'visita_consultor' and c.consultor_id is not null
   and coalesce((c.tratativa->>'realizada')::boolean, false) = false
   and not (coalesce((c.tratativa->>'importadoVisita') = 'true', false) or coalesce((c.tratativa->>'visitaImportada') = 'true', false))
   and coalesce(c.status_cliente::text, '') <> 'visita_cancelada'
   and ((c.data_loja is not null and not coalesce((c.tratativa->>'semVisita') = 'true', false) and not coalesce((c.tratativa->>'agendLojaImportado') = 'true', false))
        or exists (select 1 from public.anexos a where a.chamado_id = c.id and a.tipo in ('img', 'video') and a.criado_por = c.consultor_id))
   and coalesce(c.data_visita::date, c.data_loja::date, c.criado_em::date) >= date '2026-11-29';

-- 5) Complemento de novembro -> previsão de dezembro (não publicado: o consultor só vê quando a Gestão publicar).
--    Visitas pela regra "realizada = clique, loja agendada ou foto"; medidas = todas as feitas no ciclo.
insert into public.fechamento_complemento (ciclo_origem, ciclo_destino, usuario_id, qtd_visitas, qtd_medidas, valor_unit, valor, obs)
select '2026-11', '2026-12', f.usuario_id, vv.q, mm.q, cf.pagamento_visita, (vv.q + mm.q) * cf.pagamento_visita,
       'Visitas e medidas de novembro que não entraram no pagamento do ciclo (apuradas em 02/12/2026)'
  from public.fechamento_campo f
  join public.config cf on cf.id = 1
 cross join lateral (
   select greatest(0, count(*)::int - coalesce((f.dados->>'qtdVisitas')::int, 0)) q
     from public.chamados c
    where c.tipo = 'visita_consultor' and c.consultor_id = f.usuario_id
      and not (coalesce((c.tratativa->>'importadoVisita') = 'true', false) or coalesce((c.tratativa->>'visitaImportada') = 'true', false))
      and coalesce(c.status_cliente::text, '') <> 'visita_cancelada'
      and (coalesce((c.tratativa->>'realizada')::boolean, false) or (c.tratativa->>'visitaRealizadaEm') is not null
           or (c.data_loja is not null and not coalesce((c.tratativa->>'semVisita') = 'true', false) and not coalesce((c.tratativa->>'agendLojaImportado') = 'true', false))
           or exists (select 1 from public.anexos a where a.chamado_id = c.id and a.tipo in ('img', 'video') and a.criado_por = c.consultor_id))
      and coalesce(c.data_visita::date, c.data_loja::date, left(c.tratativa->>'visitaRealizadaEm', 10)::date,
                   (select min(a.criado_em)::date from public.anexos a where a.chamado_id = c.id and a.criado_por = c.consultor_id), c.criado_em::date)
          between date '2026-10-29' and date '2026-11-28') vv
 cross join lateral (
   select greatest(0, count(*)::int - coalesce((f.dados->>'qtdMedidas')::int, 0)) q
     from public.chamados c
    where c.tipo = 'medidas' and c.medidor_id = f.usuario_id and (c.tratativa->'medida'->>'realizadaEm') is not null
      and left(c.tratativa->'medida'->>'realizadaEm', 10) between '2026-10-29' and '2026-11-28') mm
 where f.ciclo = '2026-11' and (vv.q + mm.q) > 0
on conflict (ciclo_origem, ciclo_destino, usuario_id) do nothing;
