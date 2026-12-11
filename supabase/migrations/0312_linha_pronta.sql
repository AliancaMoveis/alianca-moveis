-- Linha pronta x planejado no cadastro do marketing: é o que separa o retorno das campanhas de
-- linha pronta do resto. Guardado em tratativa.linhaPronta ('sim' | 'nao').
-- criar_chamado passou a gravar o campo (alterado direto na função, ver 0312b abaixo).

-- Corrigir a marcação depois do cadastro: quem registra erra às vezes, e sem isso o número da
-- campanha fica errado para sempre. Fica no histórico quem mudou.
create or replace function public.mkt_linha_pronta(p_id text, p_valor text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.chamados := public._chamado(p_id, false); antes text;
begin
  if not public.pode_ver_chamado(c) then raise exception 'Sem acesso a este cliente'; end if;
  if not (public.eh_gestao() or public.meus_setores() && array['marketing_supervisao','marketing_operadora','suporte_consultores']
          or c.solicitante_id = auth.uid() or c.responsavel_mkt = auth.uid())
    then raise exception 'Só o marketing (ou quem cadastrou) muda isso'; end if;
  if coalesce(p_valor, '') not in ('sim', 'nao', '') then raise exception 'Valor inválido'; end if;
  antes := coalesce(c.tratativa->>'linhaPronta', '');
  if antes = coalesce(p_valor, '') then return jsonb_build_object('ok', true, 'igual', true); end if;
  update public.chamados
     set tratativa = case when coalesce(p_valor,'') = '' then (coalesce(tratativa,'{}'::jsonb) - 'linhaPronta')
                          else coalesce(tratativa,'{}'::jsonb) || jsonb_build_object('linhaPronta', p_valor) end,
         atualizado_em = now()
   where id = p_id;
  perform public._reg(p_id, '🛋 Procura marcada como ' ||
    case p_valor when 'sim' then 'LINHA PRONTA' when 'nao' then 'PLANEJADO' else 'não informado' end ||
    case when antes = '' then '' else ' (antes: ' || case antes when 'sim' then 'linha pronta' else 'planejado' end || ')' end ||
    ' por ' || public._nome(auth.uid()));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.mkt_linha_pronta(text, text) to authenticated;
