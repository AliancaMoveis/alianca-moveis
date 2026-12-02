-- "Ausente no endereço": o consultor foi até o cliente e ninguém atendeu. Conta como visita realizada (R$ 40).
create or replace function public._ausente_marca_visita() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo = 'visita_consultor' and (new.tratativa->>'situacao') = 'ausente_endereco'
     and coalesce((new.tratativa->>'realizada')::boolean, false) = false then
    new.tratativa := coalesce(new.tratativa, '{}'::jsonb) || jsonb_build_object('realizada', true, 'visitaRealizadaEm', now(), 'visitaRealizadaPor', 'Ausente no endereço', 'visitaRealizadaObs', 'Consultor foi ao endereço e o cliente estava ausente');
  end if;
  return new;
end $$;
drop trigger if exists trg_ausente_marca_visita on public.chamados;
create trigger trg_ausente_marca_visita before update of tratativa on public.chamados for each row execute function public._ausente_marca_visita();
