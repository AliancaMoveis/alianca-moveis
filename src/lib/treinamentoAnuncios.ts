// 🎓 Treinamento dos Anúncios — o manual da operação com agentes de IA.
// Usado na tela Anúncios → Treinamento e pelo Assistente (para responder dúvidas operacionais). Manter em português simples.

export type Secao = { id: string; titulo: string; icone: string; texto: string };

export const TREINAMENTO: Secao[] = [
  { id: "visao", icone: "🧭", titulo: "Visão geral: como a equipe funciona", texto:
`A área de Anúncios tem uma equipe de agentes de IA que trabalha sozinha, das 8h às 20h, a cada 10 minutos.
Quem manda é o Lucas (e a Gestão): ele dá a direção, a equipe executa, e nada vai para o Meta ou o Google sem a aprovação dele.

O caminho de um anúncio:
1. Direção — o Lucas grava diretrizes (foco, verba, metas, datas) ou dá a ordem ao Diretor (na Sala de operação, na caixa "Dê uma ordem para o Diretor").
2. Planejamento — o Diretor lê os números (Meta e Google pelo Reportei + cadastros do marketing no 360) e cria as tarefas do dia, ligando as dependências (ex.: o plano do Estrategista só começa depois da análise).
3. Execução — cada agente pega a sua tarefa da fila: análise, plano, textos, artes (criadas pelo Claude com as fotos reais), roteiros, programação.
4. Revisão — toda peça criada passa pelo Revisor, que olha o texto e as artes de verdade.
5. Aprovação — a peça revisada para em "Aguardando o Lucas". Ele aprova, ou rejeita com um comentário (volta para o mesmo agente refazer).
6. Publicação — aprovada, vira campanha no Meta criada TODA PAUSADA. O Lucas confere no Gerenciador.
7. Teste com verba — o Lucas libera uma verba de teste; o piloto automático liga, acompanha, pausa o que está caro e para quando a verba acaba.

Critério de sucesso: conversas/leads, custo por conversa e resultado por região. Não se avalia anúncio pelo valor de venda.` },
  { id: "telas", icone: "🖥️", titulo: "As telas", texto:
`• 🧭 Orquestrador — visão de trabalho: estado da equipe, diretrizes, aprovações, conversa com cada agente, campanhas e verbas.
• 🛰️ Sala de operação — a mesma equipe ao vivo e visual: mapa de quem passa trabalho para quem, a "daily" dos agentes, dependências, próximos passos com horário previsto, campanhas e testes em andamento.
• 🗂️ Galeria — Logos, Arquivos (fotos reais e materiais), Gerados (o que a IA criou) e Pessoas e vozes.
• 🎓 Treinamento — este manual, com os ajustes atuais de cada agente.
• 📣 Meta e Google (Reportei) — os números das campanhas.` },
  { id: "diretor", icone: "🧭", titulo: "Diretor (orquestrador)", texto:
`O que faz: lê os números e as diretrizes, decide o que fazer no dia e distribui tarefas, ligando as dependências. Não cria peça.
Quando roda: no primeiro passo do dia (planejamento) e sempre que o Lucas conversa com ele.
Como dar ordem: escreva como falaria com um gerente — "Dezembro: foco em cozinhas planejadas em Curitiba e São José, custo por conversa até R$ 25, campanha de Natal até 24/12". O que for permanente ele grava como diretriz; o que for pontual vira tarefa.
Dica: quanto mais específica a direção (produto, região, público, verba, prazo), melhores as tarefas.` },
  { id: "analista", icone: "📊", titulo: "Analista", texto:
`O que faz: compara o período com o anterior, aponta as melhores e piores campanhas por custo por conversa, quedas e picos, e dá 2 a 3 recomendações.
Entrega: diagnóstico com números e período. Não inventa número: se o Reportei ainda não trouxe o dia, ele avisa.
Para melhorar: peça recortes ("compare Meta x Google por região", "olhe só as campanhas de projetados").` },
  { id: "espiao", icone: "🕵️", titulo: "Espião", texto:
`O que faz: pesquisa na internet o que acontece no mercado de móveis (concorrentes, ofertas, formatos, reclamações, tendências).
Como mandar: no Orquestrador ou na Sala de operação, escreva em "Espião do mercado" e clique em Mandar espionar. Leva de 1 a 3 minutos. O Diretor também pode passar uma missão para ele.
Entrega: o que está funcionando, o que não está, o que a Aliança pode fazer e as fontes. As missões ficam guardadas.
Limite: só enxerga o que é público. Ele não sabe quanto o concorrente gasta nem o resultado dos anúncios dele.` },
  { id: "estrategista", icone: "♟️", titulo: "Estrategista", texto:
`O que faz: transforma diretriz + análise em plano — manter, pausar, escalar, testar; quanto de verba para Meta e Google; públicos e regiões.
Entrega: plano com verba sugerida e motivo. Vai para a aprovação do Lucas.
Depende normalmente do Analista.` },
  { id: "copy", icone: "✍️", titulo: "Copywriter", texto:
`O que faz: textos de anúncio. Meta: 3 variações (texto principal, título até 40 caracteres, chamada para o WhatsApp). Google pesquisa: 5 títulos (até 30) e 3 descrições (até 90).
Regras: tom próximo e confiável; nunca prometer prazo de entrega, montagem junto com a entrega ou preço que não esteja nas diretrizes.
Depois: passa pelo Revisor e chega ao Lucas.` },
  { id: "imagem", icone: "🖼️", titulo: "Designer (artes)", texto:
`O que faz: CRIA a arte do anúncio com o Claude — monta o layout com a FOTO REAL do produto, o título, a linha de apoio, o selo/condição, o botão de chamada e o logo (como um designer faria no Canva). O 360 transforma a arte em imagem PNG pronta para o Meta.
Importante: o Claude não inventa foto. Por isso a foto do produto vem da Galeria (pasta Arquivos) ou é anexada na hora em "Criar arte".
A arte fica "criando" alguns segundos e cai em Galeria → Gerados, ligada à tarefa. O Revisor só começa quando ela fica pronta.
Para melhorar: suba boas fotos dos produtos e o logo em Logos; dê ajustes ("sempre fundo escuro elegante", "logo no canto inferior direito", "no máximo 6 palavras no título").` },
  { id: "video", icone: "🎬", titulo: "Vídeo (Reels)", texto:
`O que faz: roteiro de Reels (gancho de 0 a 3 s, cenas com tempo, texto na tela, locução, chamada final) indicando quais fotos/artes da Galeria usar em cada cena — pronto para gravar ou montar.
Vídeo e narração gerados por IA precisam de um serviço próprio (o Claude não gera vídeo nem áudio). As vozes autorizadas ficam guardadas em Galeria → Pessoas e vozes para quando esse serviço for ligado.` },
  { id: "revisor", icone: "✅", titulo: "Revisor", texto:
`O que faz: confere TODA peça antes do Lucas — texto e imagens de verdade (ele enxerga as imagens geradas). Começa com o veredito (APROVADO, APROVADO COM AJUSTES, REPROVADO), lista os problemas por peça e já entrega o texto corrigido.
O que olha: produto fiel ao real, texto legível, marca, promessa que a loja cumpre, políticas do Meta e do Google.
Para melhorar: dê regras claras como ajuste ("reprovar se o preço não estiver nas diretrizes", "exigir o logo em toda arte", "texto na arte com no máximo 6 palavras").` },
  { id: "midia", icone: "📡", titulo: "Gestor de mídia", texto:
`O que faz: prepara a programação (o que subir, pausar ou ajustar; orçamento por dia, público, região, datas e o motivo). Sempre passa pela aprovação do Lucas.
Publicar: na tarefa aprovada, "📤 Publicar no Meta" cria campanha de clique para WhatsApp TODA PAUSADA (imagem da Galeria ou enviada, cidades, idade, orçamento, até 5 variações de texto).` },
  { id: "verba", icone: "🧪", titulo: "Verbas e testes (piloto automático)", texto:
`Em Campanhas e verbas, numa campanha pausada (ex.: a que o 360 acabou de criar), "🧪 Testar com verba":
• Verba do teste (ex.: R$ 1.000) — o sistema grava esse limite de gasto na própria campanha no Meta e liga campanha, conjuntos e anúncios.
• Teto por conversa (ex.: R$ 30) e gasto mínimo para julgar (ex.: R$ 40).
A cada 10 minutos o piloto: lê gasto e conversas de cada variação; pausa a variação que, depois do gasto mínimo, está acima do teto por conversa (ou sem nenhuma conversa após 1,5× o teto); sempre mantém uma rodando; quando o gasto chega na verba, pausa a campanha e encerra o teste.
Tudo fica no histórico do teste e aparece na Sala de operação (barra de verba usada e a parte de cada variação).` },
  { id: "orientacoes", icone: "💡", titulo: "Orientações da equipe", texto:
`O Analista, o Estrategista e o Diretor deixam orientações com botão de ação no painel "💡 Orientações da equipe" (no Orquestrador e na Sala):
• ⏸ Pausar campanha / ▶ Ligar campanha — executa no Meta na hora (com confirmação).
• 💰 Mudar orçamento — muda o orçamento por dia da campanha (com confirmação).
• 🧪 Testar, ✨ Criar, 💡 Ideia, ⚠ Alerta — "Aceitar" vira tarefa para o Diretor distribuir.
"Ignorar" pede o motivo (opcional), que ajuda a equipe a acertar mais. Tudo fica no Histórico.
Também dá para pausar, ligar e mudar orçamento direto na tabela de Campanhas (botões ⏸ ▶ 💰).` },
  { id: "galeria", icone: "🗂️", titulo: "Galeria, logos e vozes", texto:
`• Logos: o logo mais recente entra nas artes.
• Arquivos: fotos reais de produtos e ambientes, vídeos, PDFs. Também dá para anexar a foto direto na tela "Criar arte".
• Gerados: tudo que a IA criou, com status (criando, para revisar, aprovado, reprovado) e "como foi criado". Aprovar/reprovar com observação.
• Pessoas e vozes: cadastre a pessoa e adicione a voz gravando na hora ou enviando um arquivo de áudio (até 30 s). A própria pessoa marca a autorização; "Revogar voz" apaga o áudio.
Há um limite diário de criações por IA (padrão 30).` },
  { id: "ajustes", icone: "🛠️", titulo: "Como fazer um agente melhorar", texto:
`Três jeitos, do mais rápido ao mais permanente:
1. Rejeitar a peça com comentário — volta para o mesmo agente refazer com o motivo.
2. Conversar com o agente (no Orquestrador ou na Sala) — ele explica e corrige naquela conversa.
3. Ajuste permanente — peça ao Diretor ou ao Assistente: "Designer: sempre usar o logo no canto inferior direito e fundo claro". Fica gravado no agente, aparece aqui no Treinamento e vale para todas as próximas tarefas.
Bons ajustes são concretos e verificáveis ("no máximo 6 palavras na arte") e não vagos ("faça melhor").` },
  { id: "faq", icone: "❓", titulo: "Dúvidas comuns", texto:
`• A equipe parou? Veja "Último passo" no Orquestrador; "Pausar/Ligar" controla a rotina. "Rodar agora" força um passo.
• Uma tarefa está "bloqueada"? Ela espera outra terminar (veja Dependências na Sala).
• A imagem ficou "gerando" muito tempo? O Runway pode levar alguns minutos; depois de 40 min sem resposta ela vira erro.
• Publiquei e não aparece no ar? A campanha é criada PAUSADA de propósito: ligue no Gerenciador ou use "Testar com verba".
• O Google não conecta? Clique em "Ⓖ Conectar Google" no topo do Orquestrador e entre com a conta do Google Ads — o 360 guarda a autorização certa sozinho.` },
];

export const TREINAMENTO_TEXTO = TREINAMENTO.map(s => `## ${s.titulo}\n${s.texto}`).join("\n\n");
