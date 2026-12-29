-- Escala 5x2 dos vendedores (a partir de 03/01/2027), aplicada no banco em 29/12/2026.
-- Grupos de domingo: MA/MB (Mulheres A/B, revezam todo domingo) e HA/HB (Homens: B → A → domingo sem homem).
-- folga = folga fixa (toda semana); folga2 = 2ª folga, só na semana sem domingo de folga (0 = folga todo domingo).
-- config.escala_domingos.mapa: "AAAA-MM-DD" → "MB" | "MA,HB" | … | "fechada".
alter table public.usuarios drop constraint if exists usuarios_escala_dom_check;
alter table public.usuarios add constraint usuarios_escala_dom_check check (escala_dom is null or escala_dom = any (array['A','B','C','MA','MB','HA','HB']));
alter table public.usuarios add column if not exists folga2 smallint;
alter table public.usuarios drop constraint if exists usuarios_folga2_check;
alter table public.usuarios add constraint usuarios_folga2_check check (folga2 is null or folga2 between 0 and 6);

create or replace function public._vend_folga_em(p uuid, d date)
 returns boolean language plpgsql stable security definer set search_path to ''
as $function$
declare u public.usuarios; ex text; mapa jsonb; m text; dw int; dom date;
begin
  select * into u from public.usuarios where id = p;
  if not found then return false; end if;
  select tipo into ex from public.vendedor_dias where usuario_id = p and dia = d;
  if ex is not null then return ex = 'folga'; end if;
  select escala_domingos->'mapa' into mapa from public.config where id = 1;
  dw := extract(dow from d)::int;
  if dw = 0 then
    m := mapa->>to_char(d, 'YYYY-MM-DD');
    if m = 'fechada' then return true; end if;
    if u.folga2 = 0 then return true; end if;
    if u.escala_dom is not null and m is not null then return u.escala_dom = any(string_to_array(m, ',')); end if;
    return u.domingo_ref is not null and ((d - u.domingo_ref) % 21 + 21) % 21 = 0;
  end if;
  if u.folga is not null and dw = u.folga then return true; end if;
  if u.folga2 is not null and u.folga2 > 0 and dw = u.folga2 then
    dom := d - dw;
    return not public._vend_folga_em(p, dom);
  end if;
  return false;
end $function$;

create or replace function public.vendedor_escala_abc(p_id uuid, p_letra text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare d date; mp jsonb;
begin
  if not public._gere_vendedores() then raise exception 'Sem permissão para alterar a escala dos vendedores'; end if;
  if not exists (select 1 from public.usuario_setores where usuario_id = p_id and setor_id = 'atendente_cliente') then raise exception 'Não é vendedor'; end if;
  if nullif(p_letra,'') is not null and p_letra not in ('A','B','C','MA','MB','HA','HB') then raise exception 'Escala inválida'; end if;
  select escala_domingos->'mapa' into mp from public.config where id = 1;
  if jsonb_typeof(mp) = 'object' then
    select min(key)::date into d from jsonb_each_text(mp) where p_letra = any(string_to_array(value, ',')) and key::date >= current_date;
  end if;
  update public.usuarios set escala_dom = nullif(p_letra,''), domingo_ref = coalesce(case when nullif(p_letra,'') is not null then d end, domingo_ref) where id = p_id;
end $function$;

create or replace function public.vendedor_folga2(p_id uuid, p_folga2 integer)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if not public._gere_vendedores() then raise exception 'Sem permissão para alterar a escala dos vendedores'; end if;
  if not exists (select 1 from public.usuario_setores where usuario_id = p_id and setor_id = 'atendente_cliente') then raise exception 'Não é vendedor'; end if;
  if p_folga2 is not null and (p_folga2 < 0 or p_folga2 > 6) then raise exception '2ª folga inválida'; end if;
  update public.usuarios set folga2 = p_folga2 where id = p_id;
end $function$;
grant execute on function public.vendedor_folga2(uuid, integer) to authenticated;

create or replace function public.escala_domingos_salvar(p jsonb)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare k text; v text; x text;
begin
  if not public._gere_vendedores() then raise exception 'Sem permissão para alterar a escala dos vendedores'; end if;
  if jsonb_typeof(p->'mapa') <> 'object' then raise exception 'Escala vazia'; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(p->'mapa') loop
    if extract(dow from k::date)::int <> 0 then raise exception 'Só domingos na escala (%)', k; end if;
    if v <> 'fechada' then
      foreach x in array string_to_array(v, ',') loop
        if x not in ('A','B','C','MA','MB','HA','HB') then raise exception 'Valor inválido na escala'; end if;
      end loop;
    end if;
  end loop;
  update public.config set escala_domingos = jsonb_build_object('inicio', p->'inicio', 'fechados', coalesce(p->'fechados','[]'::jsonb), 'manual', coalesce(p->'manual','{}'::jsonb), 'mapa', p->'mapa') where id = 1;
  update public.usuarios u set domingo_ref = (select min(key)::date from jsonb_each_text(p->'mapa') where u.escala_dom = any(string_to_array(value, ',')))
   where u.escala_dom is not null and exists (select 1 from jsonb_each_text(p->'mapa') where u.escala_dom = any(string_to_array(value, ',')));
end $function$;
