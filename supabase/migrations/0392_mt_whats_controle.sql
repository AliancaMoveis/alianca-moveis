-- Controle do WhatsApp da montagem: mensagens enviadas por dia e por quem, e o que cada cliente respondeu
-- (a resposta conta para o envio anterior a ela na mesma O.S.). Só leitura; base: mt_kommo_evento.
create or replace function public.mt_whats_controle(p_de date default null, p_ate date default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  with per as (select coalesce(p_de, (now() at time zone 'America/Sao_Paulo')::date) de,
                      coalesce(p_ate, (now() at time zone 'America/Sao_Paulo')::date) ate),
  env as (
    select e.*, lead(e.em) over (partition by e.os_id order by e.em) prox
    from public.mt_kommo_evento e
    where e.tipo in ('enviado', 'falhou') and e.modelo in ('oferta', 'texto', 'sem_resposta')
  ),
  sel as (
    select v.*, r.modelo resposta, r.em resposta_em
    from env v cross join per
    left join lateral (select x.modelo, x.em from public.mt_kommo_evento x
      where x.os_id = v.os_id and x.tipo = 'respondeu' and x.em > v.em and (v.prox is null or x.em < v.prox)
      order by x.em limit 1) r on v.tipo = 'enviado' and v.modelo = 'oferta'
    where (v.em at time zone 'America/Sao_Paulo')::date between per.de and per.ate
  )
  select case when not public.pode_mt_agendar() then '{}'::jsonb else jsonb_build_object(
    'envios', coalesce((select jsonb_agg(jsonb_build_object(
        'em', s.em, 'dia', (s.em at time zone 'America/Sao_Paulo')::date, 'por', coalesce(nullif(s.por, ''), 'automático'),
        'modelo', s.modelo, 'falhou', s.tipo = 'falhou', 'erro', s.erro, 'os', s.os_id, 'externo', o.externo, 'venda', o.venda, 'cliente', o.cliente,
        'resposta', s.resposta, 'resposta_em', s.resposta_em, 'etapa', a.etapa, 'prazo', a.prazo_resposta) order by s.em desc)
      from sel s left join public.mt_os o on o.id = s.os_id left join public.mt_agendamento a on a.os_id = s.os_id), '[]'::jsonb),
    'respostas', coalesce((select jsonb_object_agg(m, n) from (select x.modelo m, count(*) n from public.mt_kommo_evento x, per
      where x.tipo = 'respondeu' and (x.em at time zone 'America/Sao_Paulo')::date between per.de and per.ate group by 1) q), '{}'::jsonb)
  ) end $$;
grant execute on function public.mt_whats_controle(date, date) to authenticated;
