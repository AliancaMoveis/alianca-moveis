-- Regra do Bruno (02/12/2026): visita realizada paga os R$ 40 com ou sem data na loja agendada.
-- Vale a partir do ciclo de dezembro (visitas de 29/11/2026 em diante). Antes disso a regra antiga
-- continua, para não reabrir ciclos já pagos nem criar pendência retroativa em _pendente_campo.
create or replace function public._extrato_campo(p_uid uuid, p_de date, p_ate date)
 returns table(visitas integer, medidas integer, vendas integer, vendido numeric, reembolsos numeric, total numeric)
 language sql stable security definer set search_path to '' as $function$
  with cf as (select pagamento_visita pv, comissao_pct pct from public.config where id = 1),
  v as (select count(*)::int n from public.chamados c where c.consultor_id = p_uid and coalesce((c.tratativa->>'realizada')::boolean, false)
          and (c.data_loja is not null or coalesce(c.data_visita, c.data_loja)::date >= date '2026-11-29')
          and coalesce(c.data_visita, c.data_loja)::date between p_de and p_ate),
  m as (select count(*)::int n from public.chamados c where c.tipo = 'medidas' and c.medidor_id = p_uid and (c.tratativa->'medida'->>'realizadaEm') is not null and not coalesce((c.tratativa->'medida'->>'semPagamento')::boolean, false)
          and ((c.tratativa->'medida'->>'realizadaEm')::timestamptz at time zone 'America/Sao_Paulo')::date between p_de and p_ate),
  pg as (select i.chamado_id, i.valor val, public._comp_item(i.data_venda, i.decidido_em, i.registrado_em) dia
           from public.venda_itens i join public.chamados c on c.id = i.chamado_id
          where c.consultor_id = p_uid and i.tipo in ('pago', 'pagamento') and i.status = 'efetivada'),
  s as (select count(distinct chamado_id)::int n, coalesce(sum(val), 0) val from pg where dia between p_de and p_ate),
  r as (select coalesce(sum(valor), 0) val from public.reembolsos where usuario_id = p_uid and status = 'aprovado' and data between p_de and p_ate)
  select v.n, m.n, s.n, s.val, r.val, (v.n + m.n) * cf.pv + s.val * cf.pct / 100 + r.val from v, m, s, r, cf;
$function$;

create or replace function public._itens_campo(p_uid uuid, p_ate date)
 returns table(chave text, tipo text, chamado_id text, descricao text, dia date, base numeric, valor numeric)
 language sql stable security definer set search_path to '' as $function$
  with cf as (select pagamento_visita pv, comissao_pct pct from public.config where id = 1)
  select 'visita:' || c.id, 'visita', c.id, 'Visita · ' || c.cliente, coalesce(c.data_visita, c.data_loja)::date, 1::numeric, cf.pv
    from public.chamados c, cf
   where c.consultor_id = p_uid and coalesce((c.tratativa->>'realizada')::boolean, false)
     and (c.data_loja is not null or coalesce(c.data_visita, c.data_loja)::date >= date '2026-11-29')
     and coalesce(c.data_visita, c.data_loja)::date <= p_ate
  union all
  select 'medida:' || c.id, 'medida', c.id, 'Medida · ' || c.cliente, ((c.tratativa->'medida'->>'realizadaEm')::timestamptz at time zone 'America/Sao_Paulo')::date, 1, cf.pv
    from public.chamados c, cf
   where c.tipo = 'medidas' and c.medidor_id = p_uid and (c.tratativa->'medida'->>'realizadaEm') is not null
     and ((c.tratativa->'medida'->>'realizadaEm')::timestamptz at time zone 'America/Sao_Paulo')::date <= p_ate
  union all
  select 'item:' || i.id, 'comissao', i.chamado_id,
         case when i.tipo = 'pagamento' then 'Comissão pagamento de promissória nº ' else 'Comissão venda nº ' end || i.numero || ' · ' || c.cliente,
         public._comp_item(i.data_venda, i.decidido_em, i.registrado_em), i.valor, round(i.valor * cf.pct / 100, 2)
    from public.venda_itens i join public.chamados c on c.id = i.chamado_id, cf
   where c.consultor_id = p_uid and i.tipo in ('pago', 'pagamento') and i.status = 'efetivada'
     and public._comp_item(i.data_venda, i.decidido_em, i.registrado_em) <= p_ate
  union all
  select 'reemb:' || r.id, 'reembolso', null, 'Reembolso · ' || r.tipo || case when coalesce(r.descricao,'') <> '' then ' · ' || r.descricao else '' end, r.data, r.valor, r.valor
    from public.reembolsos r
   where r.usuario_id = p_uid and r.status = 'aprovado' and r.data <= p_ate;
$function$;
