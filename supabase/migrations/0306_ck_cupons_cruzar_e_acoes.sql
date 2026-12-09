-- Checklist · cruzamento do relatório de cupons e ações da tela "Clientes de cupom a conferir".
--
-- ck_cupons_lista JÁ FOI APLICADA no banco em 09/12; as demais ficaram pendentes (o conector do
-- Supabase parou de responder no meio). Tudo aqui é "create or replace": reaplicar é seguro.

create or replace function public.ck_cupom_dispensar(p_venda text, p_motivo text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare k public.ck_cupom;
begin
  if not public.pode_checklist() then raise exception 'Sem acesso ao checklist'; end if;
  select * into k from public.ck_cupom where venda = p_venda;
  if not found then raise exception 'Venda não está no relatório de cupons'; end if;
  insert into public.ck_cupom_dispensado (venda, cliente, doc, motivo, por, por_nome)
  values (k.venda, k.cliente, k.doc, btrim(coalesce(p_motivo, '')), auth.uid(), public._nome(auth.uid()))
  on conflict (venda) do update set motivo = excluded.motivo, por = excluded.por, por_nome = excluded.por_nome, em = now();
  return jsonb_build_object('ok', true, 'venda', k.venda);
end $$;
grant execute on function public.ck_cupom_dispensar(text, text) to authenticated;

create or replace function public.ck_cupom_restaurar(p_venda text)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.pode_checklist() then raise exception 'Sem acesso ao checklist'; end if;
  delete from public.ck_cupom_dispensado where venda = p_venda;
  return jsonb_build_object('ok', true, 'venda', p_venda);
end $$;
grant execute on function public.ck_cupom_restaurar(text) to authenticated;

/* manda o cliente para a fila "A agendar" do checklist.
   Sem etapa em tratativa.checklist: a tela trata isso como "a_contatar", que é onde ele precisa cair. */
create or replace function public.ck_cupom_importar(p_venda text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare k public.ck_cupom; novo text; quem text := public._nome(auth.uid()); tel text;
begin
  if not public.pode_checklist() then raise exception 'Sem acesso ao checklist'; end if;
  select * into k from public.ck_cupom where venda = p_venda;
  if not found then raise exception 'Venda não está no relatório de cupons'; end if;
  if k.chamado_id is not null and exists (select 1 from public.chamados where id = k.chamado_id) then
    return jsonb_build_object('ok', true, 'ja', true, 'chamado', k.chamado_id);
  end if;
  if exists (select 1 from public.ck_cupom_dispensado where venda = p_venda) then
    raise exception 'Esta venda foi tirada da lista; restaure antes de importar';
  end if;
  tel := btrim(coalesce(nullif(k.tel1, ''), k.tel2, ''));
  novo := public.proximo_id_chamado();
  insert into public.chamados (id, tipo, setor_destino, status, sla_resposta, solicitante_id, solicitante_nome,
                               solicitante_setor, cliente, cliente_doc, telefone, pedido, data_venda, motivo, origem, tratativa)
  values (novo, 'checklist', 'checklist', 'aberta', now() + interval '3 days', auth.uid(), coalesce(quem, 'Checklist'),
          'Checklist', k.cliente, k.doc, tel, k.venda, (k.incluido_em at time zone 'America/Sao_Paulo')::date,
          'Importado do relatório de cupons do Exact — a venda não tinha subido para os tickets'
            || case when k.tem_anexo is false then ' (venda sem anexo)' else '' end,
          'cupom_exact',
          jsonb_build_object('checklist', jsonb_build_object(
            'telefone2', k.tel2,
            'cupom', jsonb_build_object('venda', k.venda, 'importadoEm', now(), 'por', quem,
                                        'temAnexo', k.tem_anexo, 'temMedicao', k.tem_medicao,
                                        'sitTatico', k.sit_tatico, 'produtos', k.produtos),
            'planilha', jsonb_build_object('exact', false, 'valor', k.valor::text, 'vendedor', k.vendedor,
                                           'situacao', k.sit_tatico, 'importadoEm', now()))));
  update public.ck_cupom set chamado_id = novo where venda = p_venda;
  perform public._reg(novo, '🎟 Importado do relatório de cupons do Exact (venda ' || k.venda || ')'
    || case when k.tem_anexo is false then ' — a venda está sem anexo no Tático' else '' end);
  return jsonb_build_object('ok', true, 'chamado', novo);
end $$;
grant execute on function public.ck_cupom_importar(text) to authenticated;

/* Puxar o relatório do Exact.
   O relatório é pesado e o período é fatiado dentro da edge function, então isso leva mais do que
   o tempo máximo de uma chamada da tela (8 s). Mesmo padrão do Exact da montagem: dispara, devolve
   o número do pedido, e a tela pergunta o resultado de tempos em tempos. */
create or replace function public.ck_cupons_atualizar(p_de date, p_ate date)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid bigint;
begin
  if not public.pode_checklist() then raise exception 'Sem acesso ao checklist'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Período inválido'; end if;
  if (p_ate - p_de) > 62 then raise exception 'Período grande demais: peça no máximo dois meses por vez'; end if;
  select net.http_post(
    url := 'https://byunwadtkvgwqnlxhpcn.supabase.co/functions/v1/exact-cupons',
    headers := public._edge_headers(),
    body := jsonb_build_object('acao', 'baixar', 'de', p_de::text, 'ate', p_ate::text),
    timeout_milliseconds := 290000) into rid;
  return jsonb_build_object('req', rid);
end $$;
grant execute on function public.ck_cupons_atualizar(date, date) to authenticated;

create or replace function public.ck_cupons_resultado(p_req bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r record; j jsonb;
begin
  if not public.pode_checklist() then raise exception 'Sem acesso ao checklist'; end if;
  select status_code, content, error_msg into r from net._http_response where id = p_req;
  if not found then return jsonb_build_object('pronto', false); end if;
  if r.error_msg is not null then return jsonb_build_object('pronto', true, 'ok', false, 'erro', r.error_msg); end if;
  begin j := r.content::jsonb; exception when others then j := null; end;
  if r.status_code <> 200 then
    return jsonb_build_object('pronto', true, 'ok', false,
      'erro', coalesce(j->>'erro', 'o Exact respondeu ' || r.status_code));
  end if;
  return jsonb_build_object('pronto', true, 'ok', true,
    'lidas', coalesce((j->>'lidas')::int, 0), 'novos', coalesce((j->>'novos')::int, 0),
    'atualizados', coalesce((j->>'atualizados')::int, 0), 'falhas', coalesce(j->'falhas', '[]'::jsonb));
end $$;
grant execute on function public.ck_cupons_resultado(bigint) to authenticated;
