-- 0406 Prospecção do consultor é informação restrita: só a Gestão (eh_gestao) recebe a marca e o texto antigo do histórico.
-- Nada muda em _calc_pagamento_mkt nem em chamados.origem: a conta do pagamento continua igual, só muda quem VÊ.
-- O histórico é imutável (trigger historico_sem_update), então as linhas antigas ficam como estão no banco e
-- o texto é trocado na leitura para quem não é da Gestão. As novas já nascem com o texto neutro.
-- Feito por troca pontual em cima da versão que está no ar, para não desfazer mudança de outra migração:
-- se algum trecho não for encontrado exatamente uma vez, para tudo com erro.

create or replace function public._hist_restrito(p_texto text)
returns text language sql immutable set search_path to '' as $$
  select regexp_replace(p_texto, 'Cliente de prospecção própria do consultor (.*) \(não gera comissão para o marketing\)', 'Cliente cadastrado pelo consultor \1');
$$;
revoke all on function public._hist_restrito(text) from public, anon, authenticated;

do $mig$
declare
  r record; d text;
begin
  for r in select * from (values
    ('public.criar_chamado(jsonb)',
     $a$'Cliente de prospecção própria do consultor ' || eu.nome || ' (não gera comissão para o marketing)'$a$,
     $b$'Cliente cadastrado pelo consultor ' || eu.nome$b$),
    ('public.carregar_principal(timestamp with time zone)',
     $a$jsonb_agg(to_jsonb(c) order by c.criado_em)$a$,
     $b$jsonb_agg(case when c.origem = 'prospeccao_consultor' and not coalesce((v->>'ges')::boolean, false) then to_jsonb(c) || '{"origem": ""}'::jsonb else to_jsonb(c) end order by c.criado_em)$b$),
    ('public.carregar_principal(timestamp with time zone)',
     $a$'texto', h.texto,$a$,
     $b$'texto', case when h.texto like '%prospecção própria%' and not coalesce((v->>'ges')::boolean, false) then public._hist_restrito(h.texto) else h.texto end,$b$),
    ('public.carregar_historico()',
     $a$'texto', h.texto,$a$,
     $b$'texto', case when h.texto like '%prospecção própria%' and not coalesce((v->>'ges')::boolean, false) then public._hist_restrito(h.texto) else h.texto end,$b$),
    ('public.juridico_dossie(text)',
     $a$'texto', h.texto)$a$,
     $b$'texto', case when h.texto like '%prospecção própria%' and not public.eh_gestao() then public._hist_restrito(h.texto) else h.texto end)$b$),
    ('public._jornada_cliente_tudo(text)',
     $a$'origem', c.origem,$a$,
     $b$'origem', case when public.eh_gestao() then c.origem else '' end,$b$)
  ) t(fn, de, para) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    if (length(d) - length(replace(d, r.de, ''))) / length(r.de) <> 1 then
      raise exception '0406: trecho não encontrado uma única vez em %', r.fn;
    end if;
    execute replace(d, r.de, r.para);
  end loop;
end $mig$;
