-- Agendamento feito de dentro do chat: a conversa guarda o chamado que nasceu dela, para não
-- abrir o mesmo cliente duas vezes e para dar o caminho de volta da conversa para a ficha.
alter table public.lc_conversa add column if not exists chamado_id text;

-- Escreve um aviso de sistema na conversa (quem agendou, qual ficha). O _lc_sys é interno.
create or replace function public.lc_nota(p_id uuid, p_texto text, p_chamado text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.lc_conversa;
begin
  select * into c from public.lc_conversa where id = p_id;
  if not found then raise exception 'Conversa não encontrada'; end if;
  if not public.lc_pode_ver(c.numero, c.atendente_id, c.campanha_id) then raise exception 'Sem acesso a esta conversa'; end if;
  perform public._lc_sys(p_id, left(coalesce(p_texto,''), 300));
  if p_chamado is not null then
    update public.lc_conversa set chamado_id = p_chamado where id = p_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.lc_nota(uuid, text, text) to authenticated;
