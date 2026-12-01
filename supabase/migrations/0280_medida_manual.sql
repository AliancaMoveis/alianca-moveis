-- MEDIDA MANUAL — abrir uma ordem de medida sem venda.
--
-- Acontece na loja: o cliente aparece, ainda não comprou, e o gerente pede uma medição
-- especial. Hoje isso só podia virar um chamado (tipo solicitacao_medida) que ficava parado,
-- ou vir da planilha do Exact. Faltava a Supervisão de Medidas poder abrir a ordem na mão.
--
-- Nasce igual às outras: tipo 'medidas', setor 'medidas', etapa 'pendente' — cai em
-- "Pendentes para medir" e dali segue pelo caminho normal (direcionar, medir, analisar).
-- O que a distingue é tratativa.medida.origem = 'manual', para o relatório não confundir
-- medida pedida na loja com medida que veio de venda.
--
-- Defesa contra duplicidade (a preocupação de sempre): se o número de venda informado já tem
-- ordem de medida viva, a função recusa e diz qual é, em vez de criar a segunda. Conferido:
-- "A venda 1323367 já tem ordem de medida (ALM-10824) na etapa "validar" — abra aquela…".
create or replace function public.medida_criar(
  p_cliente   text,
  p_telefone  text default '',
  p_endereco  text default '',
  p_doc       text default '',
  p_pedido    text default '',
  p_motivo    text default '',
  p_quem_pediu text default '',
  p_urgente   boolean default false,
  p_medidor   uuid default null,
  p_data      timestamp default null
) returns text
language plpgsql security definer set search_path to '' as $$
declare novo text; eu uuid := auth.uid(); ex public.chamados;
        cli text := btrim(coalesce(p_cliente, '')); ped text := btrim(coalesce(p_pedido, ''));
        tel text := btrim(coalesce(p_telefone, '')); end_ text := btrim(coalesce(p_endereco, ''));
begin
  if not (public.eh_gestao() or public.eh_sup_medidas()) then
    raise exception 'Só a Supervisão de Medidas ou a Gestão abre medida manual';
  end if;
  if length(cli) < 3 then raise exception 'Escreva o nome do cliente'; end if;
  if tel = '' and end_ = '' then
    raise exception 'Informe pelo menos o telefone ou o endereço — sem um dos dois não há como medir';
  end if;

  -- não deixa nascer uma segunda ordem para a mesma venda
  if ped <> '' and ped <> '000000' then
    select * into ex from public.chamados m
     where m.tipo = 'medidas' and m.pedido = ped
       and coalesce(m.tratativa->'medida'->>'etapa', 'pendente') <> 'cancelada'
     order by m.criado_em desc limit 1;
    if found then
      raise exception 'A venda % já tem ordem de medida (%) na etapa "%" — abra aquela em vez de criar outra',
        ped, ex.id, coalesce(ex.tratativa->'medida'->>'etapa', 'pendente');
    end if;
  end if;

  insert into public.chamados (tipo, setor_destino, status, sla_resposta, solicitante_id, solicitante_nome,
      solicitante_setor, cliente, cliente_doc, telefone, pedido, motivo, endereco, urgente, tratativa)
  values ('medidas', 'medidas', 'aberta', now() + interval '2 days', eu, public._nome(eu),
      'Supervisão de Medidas', cli, btrim(coalesce(p_doc, '')), tel, ped,
      case when btrim(coalesce(p_quem_pediu, '')) <> ''
           then 'Pedido por ' || btrim(p_quem_pediu) || coalesce(': ' || nullif(btrim(coalesce(p_motivo, '')), ''), '')
           else btrim(coalesce(p_motivo, '')) end,
      end_, coalesce(p_urgente, false),
      jsonb_build_object('medida', jsonb_build_object(
        'etapa', 'pendente', 'origem', 'manual',
        'quemPediu', nullif(btrim(coalesce(p_quem_pediu, '')), ''),
        'criadaEm', now())))
  returning id into novo;

  insert into public.historico (chamado_id, quem_id, quem_nome, texto)
  values (novo, eu, public._nome(eu), '📐 Medida aberta na mão'
    || case when btrim(coalesce(p_quem_pediu, '')) <> '' then ' — pedida por ' || btrim(p_quem_pediu) else '' end
    || case when ped = '' or ped = '000000' then ' · sem venda' else ' · venda ' || ped end);

  -- já sai direcionada, quando a supervisão escolhe o medidor na hora
  if p_medidor is not null then perform public.medida_direcionar(novo, p_medidor, p_data, end_); end if;
  return novo;
end $$;
revoke all on function public.medida_criar(text, text, text, text, text, text, text, boolean, uuid, timestamp) from public, anon;
grant execute on function public.medida_criar(text, text, text, text, text, text, text, boolean, uuid, timestamp) to authenticated;
