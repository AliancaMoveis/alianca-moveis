-- A observação que o vendedor escreve na venda (vem no cartão do Exact) passa a entrar como
-- observação pendente: a Supervisão de Medidas libera e ela aparece para quem vai medir.
--
-- Sem aviso no celular para as de origem Exact: são dezenas de uma vez a cada rodada do sincronismo.
-- Elas aparecem na tela de Medidas com o contador "observações a aprovar".
--
-- As que já estavam gravadas (obsVenda) entram como APROVADAS: já apareciam hoje para quem mede,
-- esconder agora seria perder informação que já estava circulando.

create or replace function public.medida_exact_detalhe_ok(p_id text, p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare c public.chamados := public._medida(p_id); novas int := 0; f jsonb; med jsonb;
        end_novo text; end_ok boolean := false; obs_t text; lst jsonb; obs_nova boolean := false;
begin
  for f in select * from jsonb_array_elements(coalesce(p->'fotos', '[]'::jsonb)) loop
    if nullif(f->>'url', '') is not null
       and not exists (select 1 from public.anexos a where a.chamado_id = c.id and a.url = f->>'url') then
      insert into public.anexos (chamado_id, tipo, nome, url, storage_path, criado_por)
      values (c.id, 'img', coalesce(nullif(btrim(f->>'nome'), ''), 'foto do Exact'), f->>'url', null, null);
      novas := novas + 1;
    end if;
  end loop;

  -- endereço completo (rua, número, complemento · bairro, cidade-UF): só entra se for melhor do que o que está lá
  end_novo := nullif(btrim(coalesce(p->>'endereco', '')), '');
  if end_novo is not null and end_novo like '%·%'
     and (coalesce(btrim(c.endereco), '') = '' or c.endereco not like '%·%') then
    update public.chamados set endereco = end_novo where id = c.id;
    if nullif(btrim(coalesce(c.pedido, '')), '') is not null then
      update public.chamados set endereco = end_novo
       where pedido = c.pedido and tipo = 'checklist' and (coalesce(btrim(endereco), '') = '' or endereco not like '%·%');
    end if;
    end_ok := true;
  end if;

  med := coalesce(c.tratativa->'medida', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'detalheEm', to_jsonb(now()),
    'obsVenda',  nullif(btrim(coalesce(p->>'obs', '')), ''),
    'ambientes', nullif(btrim(coalesce(p->>'ambientes', '')), ''),
    'qtdAmbientes', case when (p->>'qtd') ~ '^[0-9]+$' then (p->>'qtd')::int else null end,
    'fotosExact', (select nullif(count(*), 0) from public.anexos a where a.chamado_id = c.id and a.url like 'https://alianca-bucket%')));

  -- o recado da venda vira observação para a Supervisão de Medidas liberar
  obs_t := left(coalesce(nullif(btrim(coalesce(p->>'obs', '')), ''), ''), 1000);
  if obs_t <> '' then
    lst := coalesce(med->'observacoes', '[]'::jsonb);
    if not exists (select 1 from jsonb_array_elements(lst) o where lower(btrim(o->>'texto')) = lower(obs_t)) then
      lst := lst || jsonb_build_array(jsonb_build_object(
        'texto', obs_t, 'origem', 'exact', 'por', 'escrito na venda (Exact)', 'em', now(), 'status', 'pendente'));
      med := med || jsonb_build_object('observacoes', lst);
      obs_nova := true;
    end if;
  end if;

  update public.chamados set tratativa = coalesce(tratativa, '{}'::jsonb) || jsonb_build_object('medida', med)
   where id = c.id;

  if novas > 0 then
    perform public._reg(c.id, '📷 ' || novas || ' foto(s) da medição no Exact trazidas para o 360');
  end if;
  if obs_nova then
    perform public._reg(c.id, '📝 Observação da venda trazida do Exact — aguardando a Supervisão de Medidas liberar: ' || obs_t);
  end if;
  return jsonb_build_object('ok', true, 'novas', novas, 'endereco', end_ok, 'obs', obs_nova);
end $function$;

-- o que já estava gravado continua visível para quem mede
update public.chamados
   set tratativa = jsonb_set(tratativa, '{medida,observacoes}', jsonb_build_array(jsonb_build_object(
         'texto', left(btrim(tratativa->'medida'->>'obsVenda'), 1000), 'origem', 'exact',
         'por', 'escrito na venda (Exact)', 'em', coalesce(tratativa->'medida'->>'detalheEm', now()::text),
         'status', 'aprovada', 'decididoPor', 'já estava na ficha', 'decididoEm', now())))
 where tipo = 'medidas'
   and nullif(btrim(coalesce(tratativa->'medida'->>'obsVenda', '')), '') is not null
   and tratativa->'medida'->'observacoes' is null;
