-- Controle do WhatsApp do agendamento do checklist (mesmo painel da montagem): mensagens enviadas por dia e por
-- quem, e o que cada cliente respondeu (a resposta conta para o envio anterior a ela no mesmo checklist).
-- Só leitura; base: kommo_eventos. Sem resposta em 24 h = "não respondeu".
create or replace function public.ck_whats_controle(p_de date default null, p_ate date default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  with per as (select coalesce(p_de, (now() at time zone 'America/Sao_Paulo')::date) de,
                      coalesce(p_ate, (now() at time zone 'America/Sao_Paulo')::date) ate),
  env as (
    select e.*, lead(e.em) over (partition by e.chamado_id order by e.em) prox
    from public.kommo_eventos e
    where e.tipo in ('enviado', 'falhou') and e.modelo in ('primeiro', 'retorno', 'confirmacao', 'texto', 'agenda_liberada')
  ),
  sel as (
    select v.*, r.resposta resp, r.em resposta_em,
      coalesce(nullif(v.por, ''), 'Sistema') ~* '^(sistema|confirma[cç][aã]o autom|autom[aá]tico)' auto
    from env v cross join per
    left join lateral (select x.resposta, x.em from public.kommo_eventos x
      where x.chamado_id = v.chamado_id and x.tipo = 'resposta' and x.em > v.em and (v.prox is null or x.em < v.prox)
      order by x.em limit 1) r on v.tipo = 'enviado' and v.modelo in ('primeiro', 'retorno', 'confirmacao')
    where (v.em at time zone 'America/Sao_Paulo')::date between per.de and per.ate
  )
  select case when not public.pode_ck_falar() then '{}'::jsonb else jsonb_build_object(
    'envios', coalesce((select jsonb_agg(jsonb_build_object(
        'em', s.em, 'dia', (s.em at time zone 'America/Sao_Paulo')::date, 'por', coalesce(nullif(s.por, ''), 'Sistema'),
        'modelo', s.modelo, 'falhou', s.tipo = 'falhou', 'erro', s.erro, 'auto', s.auto or s.modelo = 'agenda_liberada',
        'id', s.chamado_id, 'cliente', c.cliente, 'ref', 'venda ' || coalesce(c.pedido::text, '—'),
        'oferta', s.tipo = 'enviado' and s.modelo in ('primeiro', 'retorno', 'confirmacao'),
        'res', case when s.tipo <> 'enviado' or s.modelo not in ('primeiro', 'retorno', 'confirmacao') then null
                    when s.resp is not null then s.resp
                    when s.prox is null and s.em > now() - interval '24 hours' then 'aguardando' else 'sem' end,
        'resposta_em', s.resposta_em) order by s.em desc)
      from sel s left join public.chamados c on c.id = s.chamado_id), '[]'::jsonb)
  ) end $$;
grant execute on function public.ck_whats_controle(date, date) to authenticated;
