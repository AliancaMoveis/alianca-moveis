-- Tela da loja, aba "Visitas realizadas": cliente que o consultor já visitou e que não marcou data para vir.
-- Só por pesquisa (nunca lista tudo). O vendedor assume com a senha; o cliente entra na agenda de hoje e o consultor é avisado.
create or replace function public.agenda_publica_visitados(p_token text, p_q text)
returns table(id text, cliente text, telefone text, consultor text, visita date, produto text)
language plpgsql stable security definer set search_path to '' as $$
declare q text := btrim(regexp_replace(coalesce(p_q, ''), '[%_\\]', '', 'g')); d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if p_token is null or length(p_token) < 40 or not exists (select 1 from public.agenda_publica a where a.id = 1 and a.ativo and a.token = p_token) then raise exception 'Link inválido ou desligado'; end if;
  if length(d) < 4 and length(regexp_replace(q, '[^[:alpha:]]', '', 'g')) < 3 then return; end if;
  return query
    select c.id, c.cliente, coalesce(c.telefone, ''), coalesce((select u.nome from public.usuarios u where u.id = c.consultor_id), ''),
           coalesce((c.tratativa->>'visitaRealizadaEm')::timestamptz at time zone 'America/Sao_Paulo', c.data_visita::timestamp)::date,
           btrim(coalesce(c.produto, ''))
      from public.chamados c join public.tipos t on t.id = c.tipo
     where t.presale and c.consultor_id is not null and c.setor_destino = 'consultor_externo' and c.data_loja is null and c.atendente_id is null
       and coalesce((c.tratativa->>'realizada')::boolean, false)
       and not public._final_cliente(c) and not exists (select 1 from public.vendas v where v.chamado_id = c.id)
       and ((length(d) >= 4 and regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g') like '%' || d || '%') or (length(d) < 4 and c.cliente ilike '%' || q || '%'))
     order by 5 desc nulls last limit 20;
end $$;

create or replace function public.agenda_publica_assumir_visitado(p_token text, p_id text, p_vendedor uuid, p_senha text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.chamados; nome text; erro text; agora timestamp := (now() at time zone 'America/Sao_Paulo')::timestamp(0);
begin
  if p_token is null or length(p_token) < 40 or not exists (select 1 from public.agenda_publica a where a.id = 1 and a.ativo and a.token = p_token) then raise exception 'Link inválido ou desligado'; end if;
  select * into c from public.chamados where id = p_id for update;
  if not found or not public.tipo_presale(c.tipo) or not coalesce((c.tratativa->>'realizada')::boolean, false) then raise exception 'Cliente visitado não encontrado'; end if;
  if c.atendente_id is not null then raise exception 'Este cliente já está com %', public._nome(c.atendente_id); end if;
  if c.data_loja is not null or c.setor_destino <> 'consultor_externo' then raise exception 'Este cliente já tem data na loja — procure na aba Agenda'; end if;
  if public._final_cliente(c) or exists (select 1 from public.vendas v where v.chamado_id = c.id) then raise exception 'Este atendimento já foi finalizado'; end if;
  if p_vendedor is null or not public._eh_projetista_valido(p_vendedor) then raise exception 'Vendedor inválido'; end if;
  erro := public._senha_vendedor(p_vendedor, p_senha);
  if erro <> '' then return jsonb_build_object('erro', erro); end if;
  nome := public._nome(p_vendedor);
  update public.chamados set data_loja = agora, atendente_id = p_vendedor, setor_destino = 'atendente_cliente', status_cliente = 'com_vendedor',
    status = case when c.status = 'aberta' then 'tratativa'::public.status_chamado else c.status end,
    tratativa = c.tratativa || jsonb_build_object('assumidoFila', true, 'assumidoEm', now(), 'assumidoPor', nome, 'veioSemAgendar', jsonb_build_object('em', now(), 'por', nome))
  where id = p_id;
  insert into public.historico (chamado_id, quando, quem_id, quem_nome, texto)
  values (p_id, now(), p_vendedor, 'Tela da loja', nome || ' assumiu com a senha: cliente visitado pelo consultor ' || coalesce(public._nome(c.consultor_id), '—') || ' veio à loja sem data marcada');
  if c.consultor_id is not null then
    perform public._notificar(array[c.consultor_id], '🏬 Seu cliente está na loja', c.cliente || ' veio à loja e está com ' || nome || '.', c.id, 'visitadoloja:' || c.id);
  end if;
  perform public._notificar(public._usuarios_setor(array['suporte_consultores','marketing_supervisao','gerente_loja']), '🏬 Cliente visitado veio à loja', nome || ' assumiu ' || c.cliente || ' pela tela da loja (sem data marcada).', c.id, 'visitadoloja:' || c.id);
  return jsonb_build_object('nome', nome);
end $$;
revoke all on function public.agenda_publica_visitados(text, text) from public;
revoke all on function public.agenda_publica_assumir_visitado(text, text, uuid, text) from public;
grant execute on function public.agenda_publica_visitados(text, text) to anon, authenticated;
grant execute on function public.agenda_publica_assumir_visitado(text, text, uuid, text) to anon, authenticated;
