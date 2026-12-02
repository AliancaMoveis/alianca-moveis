-- MONTAGEM · 02/12/2026 — financeiro no app do montador.
-- Quinzenas pela data de FINALIZAÇÃO (o mesmo critério dos fechamentos "pelo fin"):
--   10 a 24 de um mês  → pago no dia 10 do mês seguinte   (referência AAAA-MM-1)
--   25 a 09 do seguinte → pago no dia 25 desse mês seguinte (referência AAAA-MM-2)
-- Quinzena que já tem fechamento ativo: vale o fechamento (o que foi/vai para o financeiro).
-- Quinzena aberta: soma o que está em montagem_efet no nome dele (sem excluídas e sem "não pagar"), menos os descontos lançados.
-- Só os números do próprio montador. Não mostra dados bancários.

create or replace function public._mt_quinzena(p_dia date) returns jsonb
language sql immutable set search_path to '' as $$
  select case
    when extract(day from p_dia) between 10 and 24 then jsonb_build_object(
      'ref', to_char(p_dia, 'YYYY-MM') || '-1',
      'de', date_trunc('month', p_dia)::date + 9, 'ate', date_trunc('month', p_dia)::date + 23,
      'pagar', (date_trunc('month', p_dia) + interval '1 month')::date + 9)
    when extract(day from p_dia) >= 25 then jsonb_build_object(
      'ref', to_char(p_dia, 'YYYY-MM') || '-2',
      'de', date_trunc('month', p_dia)::date + 24, 'ate', (date_trunc('month', p_dia) + interval '1 month')::date + 8,
      'pagar', (date_trunc('month', p_dia) + interval '1 month')::date + 24)
    else jsonb_build_object(  -- dia 1 a 9: pertence à quinzena que começou no dia 25 do mês anterior
      'ref', to_char(p_dia - interval '1 month', 'YYYY-MM') || '-2',
      'de', (date_trunc('month', p_dia) - interval '1 month')::date + 24, 'ate', date_trunc('month', p_dia)::date + 8,
      'pagar', date_trunc('month', p_dia)::date + 24)
  end;
$$;

create or replace function public.mt_meu_financeiro(p_quinzenas int default 6) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.montadores; nomes text[]; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        q jsonb; d date; saida jsonb := '[]'::jsonb; i int; f record; ef record; desc_v numeric; ordens jsonb; previsto numeric; nprev int;
begin
  m := public._meu_montador();
  if m.id is null then return jsonb_build_object('montador', null); end if;
  nomes := array(select distinct x from (select m.nome x union select v.nome_exact from public.montagem_vinculo v where v.montador_id = m.id) s where x is not null);

  -- da quinzena atual para trás
  d := hoje;
  for i in 1 .. greatest(1, least(p_quinzenas, 24)) loop
    q := public._mt_quinzena(d);
    select fe.id, fe.enviado_fin_em, it.montagens, it.total, it.aprovado, it.aguardando, it.descontos, it.a_pagar, it.ordens
      into f
      from public.montagem_fechamentos fe join public.montagem_fech_itens it on it.fechamento_id = fe.id
     where fe.ativo and it.montador_id = m.id and fe.de = (q->>'de')::date and fe.ate = (q->>'ate')::date
     order by fe.criado_em desc limit 1;
    if f.id is not null then
      saida := saida || jsonb_build_array(q || jsonb_build_object(
        'situacao', case when f.enviado_fin_em is null then 'fechada' when (q->>'pagar')::date <= hoje then 'paga' else 'enviada' end,
        'n', coalesce(f.montagens, 0), 'total', coalesce(f.total, 0), 'aprovado', coalesce(f.aprovado, 0), 'aguardando', coalesce(f.aguardando, 0),
        'descontos', coalesce(f.descontos, 0), 'receber', coalesce(f.a_pagar, coalesce(f.total, 0) - coalesce(f.descontos, 0)),
        'ordens', coalesce((select jsonb_agg(jsonb_build_object('os', o->>'os', 'desc', o->>'desc', 'dia', coalesce(o->>'fin', o->>'mont'),
                    'total', (o->>'total')::numeric, 'status', o->>'status') order by coalesce(o->>'fin', o->>'mont') desc)
                  from jsonb_array_elements(coalesce(f.ordens, '[]'::jsonb)) o), '[]'::jsonb)));
    else
      select count(*) n, coalesce(sum(e.total), 0) total,
             coalesce(sum(e.total) filter (where e.aprovado_em is not null or e.status ilike 'PAGAMENTO EFETUADO%' or e.status ilike '%APROVADO PARA PAGAMENTO%'), 0) aprovado
        into ef
        from public.montagem_efet e
       where e.montador = any(nomes) and e.excluido_em is null and e.nao_pagar_em is null
         and e.data_finalizacao between (q->>'de')::date and (q->>'ate')::date;
      select coalesce(sum(valor), 0) into desc_v from public.montagem_descontos where montador_id = m.id and referencia = q->>'ref';
      select coalesce(jsonb_agg(jsonb_build_object('os', e.os, 'desc', e.descricao, 'dia', e.data_finalizacao, 'total', e.total, 'status', e.status)
               order by e.data_finalizacao desc), '[]'::jsonb) into ordens
        from public.montagem_efet e
       where e.montador = any(nomes) and e.excluido_em is null and e.nao_pagar_em is null
         and e.data_finalizacao between (q->>'de')::date and (q->>'ate')::date;
      saida := saida || jsonb_build_array(q || jsonb_build_object(
        'situacao', case when (q->>'ate')::date >= hoje then 'aberta' else 'a_fechar' end,
        'n', ef.n, 'total', ef.total, 'aprovado', ef.aprovado, 'aguardando', ef.total - ef.aprovado,
        'descontos', desc_v, 'receber', ef.total - desc_v, 'ordens', ordens));
    end if;
    d := (q->>'de')::date - 1;
  end loop;

  -- o que está na agenda dele daqui para a frente (ainda não montado): valor previsto
  select count(*), coalesce(sum(o.valor), 0) into nprev, previsto
  from public.mt_os o
  where o.id in (select e.os_id from public.mt_evento e
                 where m.exact_id is not null and e.assembler_id = m.exact_id and e.inicio >= now() and coalesce(e.status, '') <> 'ASSEMBLE_CANCELLED'
                 union select a.os_id from public.mt_agendamento a where a.montador_id = m.id and a.etapa = 'agendado' and a.dias[array_length(a.dias, 1)] >= hoje);

  return jsonb_build_object('montador', jsonb_build_object('id', m.id, 'nome', m.nome), 'hoje', hoje,
    'quinzenas', saida,
    'aReceber', (select coalesce(sum((x->>'receber')::numeric), 0) from jsonb_array_elements(saida) x where (x->>'pagar')::date >= hoje),
    'agenda', jsonb_build_object('os', nprev, 'valor', previsto));
end $$;
revoke all on function public.mt_meu_financeiro(int) from public, anon;
grant execute on function public.mt_meu_financeiro(int) to authenticated;
