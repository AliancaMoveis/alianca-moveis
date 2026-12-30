-- 30/12/2026 · Auxílio viagem automático dos montadores (decidido pelo Bruno em 17/12, aplicado em 30/12)
-- Regra: cidade a mais de 80 km da loja (Curitiba) → R$ 1,50 por km, ida e volta. Uma viagem por montador e dia,
-- mesmo com vários clientes (vale a cidade mais longe do dia). Montadores "(Assistência)" ficam de fora.
-- Só o gestor de valores (_mt_pode_valor) vê os valores; ao aprovar vira adicional aprovado da O.S. (vai para o Exact
-- pelo caminho de sempre) e só então o montador vê. Rastreio: a tela mostra TODOS os dias de cada montador com o km.

create table if not exists public.mt_cidade_km (
  cidade text primary key,               -- normalizada: maiúscula, sem acento
  uf text,
  km numeric not null,                   -- distância de ida, da loja (Curitiba) até a cidade, por estrada
  valor_fixo numeric,                    -- quando a loja já paga um valor certo (histórico)
  obs text default '',
  atualizado_por text,
  atualizado_em timestamptz default now()
);
alter table public.mt_cidade_km enable row level security;
create policy mt_cidade_km_ler on public.mt_cidade_km for select to authenticated using (public.pode_mt_agendar());

insert into public.mt_cidade_km (cidade, uf, km, valor_fixo, obs) values
 ('CURITIBA','PR',0,null,''), ('SAO JOSE DOS PINHAIS','PR',15,null,''), ('PINHAIS','PR',10,null,''), ('COLOMBO','PR',20,null,''),
 ('ALMIRANTE TAMANDARE','PR',18,null,''), ('ARAUCARIA','PR',27,null,''), ('FAZENDA RIO GRANDE','PR',28,null,''),
 ('PIRAQUARA','PR',23,null,''), ('CAMPO LARGO','PR',30,null,''), ('CAMPINA GRANDE DO SUL','PR',30,null,''),
 ('QUATRO BARRAS','PR',27,null,''), ('RIO BRANCO DO SUL','PR',33,null,''), ('CAMPO MAGRO','PR',23,null,''),
 ('CONTENDA','PR',47,null,''), ('MANDIRITUBA','PR',43,null,''), ('ITAPERUCU','PR',38,null,''), ('BALSA NOVA','PR',47,null,''),
 ('QUITANDINHA','PR',63,null,''), ('LAPA','PR',70,null,''), ('TIJUCAS DO SUL','PR',60,null,''), ('BOCAIUVA DO SUL','PR',42,null,''),
 ('MORRETES','PR',68,null,''), ('PORTO AMAZONAS','PR',70,null,''), ('PALMEIRA','PR',80,null,''),
 ('PARANAGUA','PR',92,275,'valor que a loja já paga'), ('MATINHOS','PR',112,335,'valor que a loja já paga'),
 ('PONTAL DO PARANA','PR',115,345,'valor que a loja já paga'), ('GUARATUBA','PR',128,385,'valor que a loja já paga'),
 ('ITAPOA','SC',134,402,'valor que a loja já paga'), ('PONTA GROSSA','PR',115,345,'valor que a loja já paga'),
 ('ANTONINA','PR',82,null,'estimativa — conferir'), ('CAMPO DO TENENTE','PR',83,null,'estimativa — conferir'),
 ('CERRO AZUL','PR',85,null,'estimativa — conferir'), ('RIO NEGRO','PR',105,null,'estimativa — conferir'),
 ('JOINVILLE','SC',130,null,'estimativa — conferir'), ('BARRA VELHA','SC',160,null,'estimativa — conferir'),
 ('ANTONIO OLINTO','PR',175,null,'estimativa — conferir'), ('QUEDAS DO IGUACU','PR',400,null,'estimativa — conferir')
on conflict (cidade) do nothing;

insert into public.montagem_cfg (chave, valor, atualizado_em, atualizado_por)
values ('mt_viagem', '{"kmMin": 80, "valorKm": 1.5}'::jsonb, now(), 'Bruno')
on conflict (chave) do nothing;

create or replace function public._mt_cidade_norm(c text) returns text language sql immutable set search_path to '' as $f$
  select upper(btrim(extensions.unaccent(coalesce(c, ''))));
$f$;

-- todos os dias de montagem de cada montador no período, com a cidade mais longe e a sugestão
create or replace function public.mt_viagens(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare cfg jsonb; kmin numeric; vkm numeric;
begin
  if not public._mt_pode_valor() then raise exception 'Só o gestor vê o auxílio viagem'; end if;
  select valor into cfg from public.montagem_cfg where chave = 'mt_viagem';
  kmin := coalesce((cfg->>'kmMin')::numeric, 80); vkm := coalesce((cfg->>'valorKm')::numeric, 1.5);
  return coalesce((
    with ev as (
      select e.os_id, e.assembler_id, m.id mid, m.nome, d::date dia, o.externo, o.cliente,
             public._mt_cidade_norm(o.entrega->>'city') cid, o.entrega->>'city' cidade_txt
      from public.mt_evento e
      join public.montadores m on m.exact_id = e.assembler_id
      join public.mt_os o on o.id = e.os_id
      cross join lateral generate_series((e.inicio at time zone 'America/Sao_Paulo')::date,
                                         (greatest(e.fim, e.inicio) at time zone 'America/Sao_Paulo')::date, interval '1 day') d
      where coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED' and not coalesce(e.manutencao, false)
        and m.nome not ilike '%assist%'
        and (e.inicio at time zone 'America/Sao_Paulo')::date <= p_ate
        and (greatest(e.fim, e.inicio) at time zone 'America/Sao_Paulo')::date >= p_de),
    ev2 as (select ev.*, k.km, k.valor_fixo from ev left join public.mt_cidade_km k on k.cidade = ev.cid
            where ev.dia between p_de and p_ate),
    dia as (
      select mid, nome, dia,
        jsonb_agg(distinct jsonb_build_object('os', os_id, 'externo', externo, 'cliente', cliente, 'cidade', cidade_txt, 'km', km)) oss,
        max(km) km_max, bool_or(km is null and cid <> '') sem_km,
        (array_agg(os_id order by km desc nulls last))[1] os_longe,
        (array_agg(cidade_txt order by km desc nulls last))[1] cidade_longe,
        (array_agg(valor_fixo order by km desc nulls last))[1] fixo,
        array_agg(distinct os_id) ids
      from ev2 group by 1, 2, 3),
    lanc as (
      select d.*,
        (select jsonb_agg(jsonb_build_object('os', a.os_id, 'id', a.id, 'valor', a.valor, 'status', a.status, 'desc', a.descricao))
           from public.mt_adicional a where a.os_id = any(d.ids) and a.status <> 'excluido'
            and (a.descricao ilike '%viagem%' or a.descricao ilike '%km%' or a.descricao ilike '%quilom%')) no360,
        (select jsonb_agg(jsonb_build_object('os', o.id, 'valor', (x->>'value')::numeric, 'status', x->>'status', 'desc', x->>'description'))
           from public.mt_os o, jsonb_array_elements(coalesce(o.bruto->'PaymentAdditions', '[]')) x
          where o.id = any(d.ids) and (x->>'description' ilike '%viagem%' or x->>'description' ilike '%km%' or x->>'description' ilike '%quilom%')) noexact
      from dia d)
    select jsonb_agg(jsonb_build_object(
      'montadorId', mid, 'montador', nome, 'dia', dia, 'oss', oss, 'km', km_max, 'semKm', sem_km,
      'cidade', cidade_longe, 'os', os_longe,
      'valor', case when km_max > kmin then coalesce(fixo, round(km_max * 2 * vkm, 2)) end,
      'acima', coalesce(km_max > kmin, false),
      'lancado', coalesce(no360, '[]'::jsonb) || coalesce(noexact, '[]'::jsonb))
      order by dia desc, nome)
    from lanc), '[]'::jsonb);
end $f$;

-- aprova a viagem: vira adicional aprovado na O.S. mais longe do dia (vai para o Exact como os outros adicionais)
create or replace function public.mt_viagem_aprovar(p_itens jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $f$
declare it jsonb; r jsonb; ids bigint[] := '{}'; n int := 0;
begin
  if not public._mt_pode_valor() then raise exception 'Só o gestor aprova o auxílio viagem'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_itens, '[]')) loop
    if coalesce((it->>'valor')::numeric, 0) <= 0 then continue; end if;
    r := public.mt_adicional_lancar((it->>'os')::bigint,
      'Auxílio viagem ' || coalesce(it->>'cidade', '') || ' ' || to_char((it->>'dia')::date, 'DD/MM') || coalesce(' (' || (it->>'km') || ' km)', ''),
      (it->>'valor')::numeric);
    ids := ids || (r->>'id')::bigint; n := n + 1;
  end loop;
  if n > 0 then perform public.mt_adicional_aprovar(ids); end if;
  return jsonb_build_object('ok', true, 'n', n);
end $f$;

-- tabela de distâncias: o gestor corrige km e valor fixo
create or replace function public.mt_cidade_km_salvar(p_cidade text, p_uf text, p_km numeric, p_fixo numeric) returns void
language plpgsql security definer set search_path to '' as $f$
begin
  if not public._mt_pode_valor() then raise exception 'Só o gestor altera as distâncias'; end if;
  if p_km is null or p_km < 0 then raise exception 'Km inválido'; end if;
  insert into public.mt_cidade_km (cidade, uf, km, valor_fixo, obs, atualizado_por, atualizado_em)
  values (public._mt_cidade_norm(p_cidade), nullif(btrim(coalesce(p_uf, '')), ''), p_km, nullif(p_fixo, 0), 'ajustado pela Gestão', public._mt_quem(), now())
  on conflict (cidade) do update set km = excluded.km, valor_fixo = excluded.valor_fixo, uf = coalesce(excluded.uf, public.mt_cidade_km.uf),
    obs = excluded.obs, atualizado_por = excluded.atualizado_por, atualizado_em = now();
end $f$;

revoke all on function public.mt_viagens(date, date) from public, anon;
revoke all on function public.mt_viagem_aprovar(jsonb) from public, anon;
revoke all on function public.mt_cidade_km_salvar(text, text, numeric, numeric) from public, anon;
grant execute on function public.mt_viagens(date, date) to authenticated;
grant execute on function public.mt_viagem_aprovar(jsonb) to authenticated;
grant execute on function public.mt_cidade_km_salvar(text, text, numeric, numeric) to authenticated;
