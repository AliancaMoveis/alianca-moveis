-- FORMULÁRIO DO MONTADOR · 17/12/2026 — o montador responde pelo link (sem login) regiões de preferência, o que monta,
-- ferramentas e dias. A resposta já vira a região, a linha e os dias dele no agendamento. Região é preferência: não exclui ninguém.

create table if not exists public.mt_form_regiao (id int primary key, grupo text not null, nome text not null, municipios text[] not null, bairros text[] not null default '{}', ordem int not null);
alter table public.mt_form_regiao enable row level security;
revoke all on public.mt_form_regiao from anon, authenticated;
insert into public.mt_form_regiao (id, grupo, nome, municipios, bairros, ordem) values
 (901,'Curitiba','Centro e arredores','{Curitiba}','{Centro,Centro Cívico,Batel,Bigorrilho,Rebouças,São Francisco,Mercês,Bom Retiro,Alto da Glória,Alto da XV,Alto da Rua XV,Juvevê,Cabral,Ahú,Hugo Lange,Jardim Social,Cristo Rei,Jardim Botânico,Prado Velho}',1),
 (902,'Curitiba','Norte','{Curitiba}','{Santa Cândida,Boa Vista,Bacacheri,Barreirinha,Tingui,Atuba,Cachoeira,Abranches,Pilarzinho,São Lourenço,Taboão}',2),
 (903,'Curitiba','Leste','{Curitiba}','{Cajuru,Uberaba,Bairro Alto,Capão da Imbuia,Jardim das Américas,Jd. das Américas,Guabirotuba,Tarumã}',3),
 (904,'Curitiba','Santa Felicidade e Campo Comprido','{Curitiba}','{Santa Felicidade,Campo Comprido,São Braz,Orleans,Butiatuvinha,Santo Inácio,Mossunguê,Campina do Siqueira,Cascatinha,Vista Alegre,São João,Lamenha Pequena}',4),
 (905,'Curitiba','Portão e Água Verde','{Curitiba}','{Portão,Água Verde,Fazendinha,Vila Izabel,Santa Quitéria,Seminário,Guaíra,Parolin}',5),
 (906,'Curitiba','CIC','{Curitiba}','{Cidade Industrial,Cidade Industrial de Curitiba,CIC,Augusta,São Miguel,Riviera}',6),
 (907,'Curitiba','Sul','{Curitiba}','{Novo Mundo,Capão Raso,Pinheirinho,Xaxim,Boqueirão,Alto Boqueirão,Hauer,Fanny,Lindóia}',7),
 (908,'Curitiba','Extremo sul','{Curitiba}','{Sítio Cercado,Tatuquara,Campo de Santana,Campo Santana,Umbará,Ganchinho,Caximba}',8),
 (911,'Região metropolitana','São José dos Pinhais','{São José dos Pinhais,Tijucas do Sul}','{}',11),
 (912,'Região metropolitana','Colombo','{Colombo,Bocaiúva do Sul}','{}',12),
 (913,'Região metropolitana','Pinhais, Piraquara e Quatro Barras','{Pinhais,Piraquara,Quatro Barras,Campina Grande do Sul}','{}',13),
 (914,'Região metropolitana','Almirante Tamandaré','{Almirante Tamandaré,Rio Branco do Sul,Itaperuçu}','{}',14),
 (915,'Região metropolitana','Campo Largo e Campo Magro','{Campo Largo,Campo Magro,Balsa Nova}','{}',15),
 (916,'Região metropolitana','Araucária','{Araucária,Contenda}','{}',16),
 (917,'Região metropolitana','Fazenda Rio Grande','{Fazenda Rio Grande,Mandirituba,Quitandinha,Agudos do Sul}','{}',17),
 (921,'Mais longe','Litoral do Paraná','{Paranaguá,Matinhos,Guaratuba,Pontal do Paraná,Morretes,Antonina,Guaraqueçaba}','{}',21),
 (922,'Mais longe','Litoral de Santa Catarina','{Itapoá,Joinville,Barra Velha,São Francisco do Sul,Garuva,Itajaí,Balneário Camboriú,Florianópolis}','{}',22),
 (923,'Mais longe','Interior do Paraná','{Ponta Grossa,Lapa,Palmeira,Campo do Tenente,Rio Negro,Porto Amazonas,Castro,Irati,São Mateus do Sul}','{}',23)
on conflict (id) do update set grupo = excluded.grupo, nome = excluded.nome, municipios = excluded.municipios, bairros = excluded.bairros, ordem = excluded.ordem;

create table if not exists public.mt_montador_form (
  montador_id uuid primary key references public.montadores(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  enviado_em timestamptz, enviado_por text, aberto_em timestamptz, respondido_em timestamptz,
  regioes int[] not null default '{}', resposta jsonb, antes jsonb);
alter table public.mt_montador_form enable row level security;
revoke all on public.mt_montador_form from anon, authenticated;

-- equipe: abre (ou renova) o link do montador
create or replace function public.mt_form_enviar(p_montador uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.montadores; t text;
begin
  if not (public.pode_mt_agendar() or public.eh_gestao()) then raise exception 'Sem acesso aos montadores'; end if;
  select * into m from public.montadores where id = p_montador and ativo;
  if not found then raise exception 'Montador não encontrado'; end if;
  insert into public.mt_montador_form (montador_id, enviado_em, enviado_por) values (m.id, now(), public._nome(auth.uid()))
  on conflict (montador_id) do update set enviado_em = now(), enviado_por = excluded.enviado_por returning token into t;
  return jsonb_build_object('token', t);
end $$;
revoke all on function public.mt_form_enviar(uuid) from public, anon; grant execute on function public.mt_form_enviar(uuid) to authenticated;

-- equipe: situação e respostas
create or replace function public.mt_form_lista() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not (public.pode_mt_agendar() or public.eh_gestao()) then raise exception 'Sem acesso aos montadores'; end if;
  return coalesce((select jsonb_object_agg(f.montador_id, jsonb_build_object('enviado_em', f.enviado_em, 'enviado_por', f.enviado_por, 'aberto_em', f.aberto_em,
    'respondido_em', f.respondido_em, 'resposta', f.resposta, 'antes', f.antes,
    'regioes', (select coalesce(jsonb_agg(r.nome order by r.ordem), '[]'::jsonb) from public.mt_form_regiao r where r.id = any(f.regioes)))) from public.mt_montador_form f), '{}'::jsonb);
end $$;
revoke all on function public.mt_form_lista() from public, anon; grant execute on function public.mt_form_lista() to authenticated;

-- link do montador (sem login): vale 60 dias depois do último envio
create or replace function public.montador_form_info(p_token text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare f public.mt_montador_form; n text;
begin
  select * into f from public.mt_montador_form where token = p_token and length(coalesce(p_token, '')) = 36 and enviado_em > now() - interval '60 days';
  if not found then return null; end if;
  select nome into n from public.montadores where id = f.montador_id and ativo;
  if n is null then return null; end if;
  if f.aberto_em is null then update public.mt_montador_form set aberto_em = now() where montador_id = f.montador_id; end if;
  return jsonb_build_object('nome', split_part(btrim(n), ' ', 1), 'respondido_em', f.respondido_em, 'resposta', f.resposta, 'regioes_marcadas', to_jsonb(f.regioes),
    'regioes', (select jsonb_agg(jsonb_build_object('id', id, 'grupo', grupo, 'nome', nome, 'locais', case when cardinality(bairros) > 0 then bairros else municipios end) order by ordem) from public.mt_form_regiao));
end $$;
revoke all on function public.montador_form_info(text) from public; grant execute on function public.montador_form_info(text) to anon, authenticated;

create or replace function public.montador_form_responder(p_token text, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare f public.mt_montador_form; regs int[]; ds int[]; pref int[]; h numeric; linha text; r jsonb;
begin
  select * into f from public.mt_montador_form where token = p_token and length(coalesce(p_token, '')) = 36 and enviado_em > now() - interval '60 days' for update;
  if not found then raise exception 'Link vencido. Peça um novo para a loja.'; end if;
  if pg_column_size(p) > 20000 or jsonb_typeof(p) is distinct from 'object' then raise exception 'Resposta inválida'; end if;
  select coalesce(array_agg(g.id order by g.id), '{}') into regs from public.mt_form_regiao g where coalesce(p->'regioes', '[]'::jsonb) @> to_jsonb(g.id);
  select coalesce(array_agg(d order by d), '{}') into ds from generate_series(0, 6) d where coalesce(p->'dias', '[]'::jsonb) @> to_jsonb(d);
  select coalesce(array_agg(d order by d), '{}') into pref from unnest(ds) d where coalesce(p->'dias_pref', '[]'::jsonb) @> to_jsonb(d);
  linha := p->>'monta'; h := case when p->>'horas' ~ '^\d{1,2}$' then (p->>'horas')::numeric end;
  if cardinality(regs) = 0 then raise exception 'Marque pelo menos uma região'; end if;
  if linha is null or linha not in ('projetado', 'pronta', 'ambos') then raise exception 'Diga o que você monta'; end if;
  if cardinality(ds) = 0 then raise exception 'Marque os dias em que pode montar'; end if;
  if h is null or h < 4 or h > 12 then raise exception 'Escolha quantas horas por dia'; end if;
  if jsonb_typeof(p->'serra') is distinct from 'boolean' then raise exception 'Diga se tem serra de corte'; end if;
  if jsonb_typeof(p->'uniforme') is distinct from 'boolean' or coalesce(p->>'camiseta', '') not in ('PP','P','M','G','GG','XG','XGG') then raise exception 'Diga se tem uniforme e o tamanho da camiseta'; end if;
  if (p->'ciente')::text is distinct from 'true' or (p->'ciente_app')::text is distinct from 'true' then raise exception 'Marque que está ciente para enviar'; end if;
  r := jsonb_build_object('monta', linha, 'tipos', coalesce(p->'tipos', '[]'::jsonb), 'porte', left(p->>'porte', 40), 'serra', p->'serra', 'ferramentas', coalesce(p->'ferramentas', '[]'::jsonb),
    'equipe', left(p->>'equipe', 40), 'veiculo', left(p->>'veiculo', 40), 'uniforme', p->'uniforme', 'camiseta', p->>'camiseta', 'dias', to_jsonb(ds), 'dias_pref', to_jsonb(pref), 'horas', h, 'obs', left(btrim(coalesce(p->>'obs', '')), 1000), 'ciente', true, 'ciente_app', true);
  update public.mt_montador_form set respondido_em = now(), regioes = regs, resposta = r,
    antes = coalesce(antes, (select jsonb_build_object('monta', m.monta, 'regiao', m.regiao, 'horas', public._mt_cap_horas(m.id), 'dias', to_jsonb(public._mt_cap_dias(m.id))) from public.montadores m where m.id = f.montador_id))
    where montador_id = f.montador_id;
  update public.montadores set monta = linha, regiao = (select string_agg(g.nome, ', ' order by g.ordem) from public.mt_form_regiao g where g.id = any(regs)) where id = f.montador_id;
  insert into public.mt_capacidade (montador_id, horas_dia, dias, atualizado_por, atualizado_em) values (f.montador_id, h, ds, 'formulário do montador', now())
  on conflict (montador_id) do update set horas_dia = excluded.horas_dia, dias = excluded.dias, atualizado_por = excluded.atualizado_por, atualizado_em = now();
end $$;
revoke all on function public.montador_form_responder(text, jsonb) from public; grant execute on function public.montador_form_responder(text, jsonb) to anon, authenticated;

-- região usada na fila, no agendamento em massa e na agenda: a que o montador escolheu; quem não respondeu continua com as zonas do Exact
create or replace function public._mt_zonas(p_montador uuid) returns setof public.mt_exact_zona
language sql stable security definer set search_path to '' as $$
  select g.id, g.nome, 'FORM'::text, true, '[]'::jsonb, g.municipios, g.bairros, now()
  from public.mt_montador_form f join public.mt_form_regiao g on g.id = any(f.regioes)
  where f.montador_id = p_montador and f.respondido_em is not null
  union all
  select z.* from public.mt_exact_zona z, public.montadores m
  where m.id = p_montador and z.ativa
    and not exists (select 1 from public.mt_montador_form f where f.montador_id = p_montador and f.respondido_em is not null and cardinality(f.regioes) > 0)
    and exists (select 1 from jsonb_array_elements(z.montadores) x
                where (m.exact_id is not null and (x->>'id')::bigint = m.exact_id) or public._mt_norm(x->>'nome') = public._mt_norm(m.nome)) $$;
