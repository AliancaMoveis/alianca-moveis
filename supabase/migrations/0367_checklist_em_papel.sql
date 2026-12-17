-- CHECKLIST EM PAPEL · 17/12/2026 — por enquanto, a foto do checklist de papel assinado vale no lugar da conferência digital.
alter table public.mt_conclusao add column if not exists manual boolean not null default false;

create or replace function public.mt_conclusao_papel(p_os bigint, p_paths text[], p_cliente text, p_assistencia boolean, p_desc text default null) returns void language plpgsql security definer set search_path to '' as $$
declare m public.montadores; d date; i int;
begin
  m := public._meu_montador();
  if m.id is null then raise exception 'Seu usuário não está ligado a um montador'; end if;
  if not public._mt_os_do_montador(p_os, m) then raise exception 'Esta O.S. não está na sua agenda'; end if;
  if coalesce(cardinality(p_paths), 0) = 0 or cardinality(p_paths) > 6 then raise exception 'Tire a foto do checklist de papel'; end if;
  if exists (select 1 from unnest(p_paths) x where x is null or x not like 'campo/' || auth.uid()::text || '/%') then raise exception 'Arquivo inválido'; end if;
  if p_assistencia is null then raise exception 'Diga se ficou assistência ou pendência'; end if;
  if p_assistencia and length(btrim(coalesce(p_desc, ''))) < 5 then raise exception 'Escreva qual é a pendência'; end if;
  d := public._mt_foto_dia(p_os, m.id);
  if exists (select 1 from public.mt_execucao x where x.os_id = p_os and x.montador_id = m.id and x.dia = d and x.finalizado_em is not null and x.analise_estado <> 'devolvida') then raise exception 'Esta montagem já foi finalizada'; end if;
  insert into public.mt_conclusao (os_id, dia, montador_id, itens, assistencia, assistencia_desc, cliente_nome, satisfeito, ciente_pendencia, assin_montador, assin_cliente, selfie, documento, manual)
  values (p_os, d, m.id, '[]'::jsonb, p_assistencia, case when p_assistencia then left(btrim(p_desc), 500) end, coalesce(nullif(btrim(p_cliente), ''), 'cliente'), false, p_assistencia, '', '', '', p_paths[1], true)
  on conflict (os_id, dia, montador_id) do update set itens = excluded.itens, assistencia = excluded.assistencia, assistencia_desc = excluded.assistencia_desc, obs = null, cliente_nome = excluded.cliente_nome, satisfeito = false,
    ciente_pendencia = excluded.ciente_pendencia, assin_montador = '', assin_cliente = '', selfie = '', documento = excluded.documento, lat = null, lng = null, prec = null, manual = true, criado_em = now();
  for i in 1 .. cardinality(p_paths) loop
    insert into public.mt_execucao_foto (os_id, dia, montador_id, path, nome) values (p_os, d, m.id, p_paths[i], 'checklist-papel-' || i || '.jpg') on conflict (path) do nothing;
  end loop;
end $$;
revoke all on function public.mt_conclusao_papel(bigint, text[], text, boolean, text) from public, anon; grant execute on function public.mt_conclusao_papel(bigint, text[], text, boolean, text) to authenticated;

-- refez no digital: deixa de ser papel
create or replace function public._trg_mt_conclusao_digital() returns trigger language plpgsql set search_path to '' as $$
begin
  if jsonb_array_length(new.itens) > 0 then new.manual := false; end if;
  return new;
end $$;
create trigger mt_conclusao_digital before insert or update on public.mt_conclusao for each row execute function public._trg_mt_conclusao_digital();

-- análise: o checklist (papel ou digital) aparece junto das etapas
create or replace function public.mt_analise_etapas(p_os bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.pode_mt_analise() then raise exception 'Sem acesso à análise da montagem'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'etapa', coalesce(f.etapa, 'checklist'), 'aprovado', f.aprovado, 'motivo', f.motivo, 'em', f.criado_em)
      order by case coalesce(f.etapa, 'checklist') when 'plaquinha' then 0 when 'montado' then 1 when 'checklist' then 2 when 'aberta' then 3 else 4 end, f.id desc)
    from public.mt_execucao_foto f where f.os_id = p_os and (f.etapa is not null or f.nome like 'checklist-%')), '[]'::jsonb);
end $$;
