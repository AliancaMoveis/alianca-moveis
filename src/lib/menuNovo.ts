// Reorganização dos menus (29/12/2026, aprovada pelo Bruno): telas da mesma família viram ABAS de um item só.
// Regra de ouro: o menu de cada pessoa continua sendo montado como antes (mesmas permissões, mesmos itens);
// aqui só se reagrupa o que ela JÁ TEM. Nada entra, nada sai. O que não está no desenho fica no grupo de origem.
// Documento: claude/menus_reorganizacao.md (projeto aliança 360).

export type ItemMenu = [string, string] | [string, string, [string, string][]]; // [tela, rótulo, abas?]
export type GrupoMenu = { g: string; ic: string; itens: ItemMenu[] };
type Tab = [string, string | null];               // [tela, rótulo da aba (null = o rótulo original da tela)]
type ItemDesenho = string | { l: string; t: Tab[]; sempre?: boolean }; // sempre: o nome do item vale mesmo com uma aba só
type GrupoDesenho = { g: string; ic: string; it: ItemDesenho[] };

const DESENHO: GrupoDesenho[] = [
  { g: "Início", ic: "◆", it: [
    "busca_cliente", "dashboard", "painel_geral",
    { l: "🔍 Buscas por área", t: [["cli_visitados", "Visitados pelo consultor"], ["clientes", "Clientes (marketing e loja)"], ["cli_base", "Base de clientes"], ["consulta", "Consulta"], ["ck_busca", "Checklist"], ["md_busca", "Medidas"], ["mt_buscar", "Montagem"]] },
    "jornada", "agenda_dono", "pendencias",
    { l: "✅ Aprovar", t: [["aprovacoes", "Vendas e transferências"], ["confirmacao_vendas", "Confirmação de vendas"], ["mt_adicionais", "Adicionais do montador"]] },
  ] },
  { g: "Marketing", ic: "◎", it: [
    { l: "💬 WhatsApp (marketing)", t: [["lead_chat", "Conversas"], ["lead_painel", "Painel do chat"], ["lead_controle", "Controle do chat"]] },
    "novocli",
    { l: "📋 Acompanhamento", t: [["acompmkt", null], ["carteira", null], ["clientes", null], ["operadoras", null]] },
    { l: "📅 Agendamento loja", t: [["agenda", null], ["definir", null]] },
    "produtividade",
  ] },

  { g: "Consultores externos", ic: "🧭", it: [
    { l: "📊 Painel dos consultores", t: [["ce_painel", "Painel"], ["ce_vendas", "Vendas dos consultores"]] },
    "direcionamento",
    { l: "📅 Agenda dos consultores", t: [["ce_agenda", "Agenda"], ["ce_loja", "Agendados na loja"]] },
    { l: "✅ Visitas", t: [["ce_visitas", "Visitas"], ["ce_realizadas", "Realizadas"]] },
  ] },
  // Loja: a operação da loja e os vendedores (horários, folgas e dias trabalhados à vista — é o que os gerentes mais usam)
  { g: "Loja", ic: "🏬", it: ["presenca_porta", "presenca", "ctl_vendedores", "agenda_vendedores",
    { l: "👥 Cadastro dos vendedores", t: [["vendedores", "Vendedores"], ["vend_exact", "Sem usuário no Exact"]] }] },
  { g: "Call center", ic: "☎", it: ["cc_whats", "nova", "fila", "treino"] },
  { g: "Medidas", ic: "📐", it: [
    "md_callcenter",
    { l: "📋 Fila das medidas", t: [["md_pendentes", "Pendentes"], ["md_agendadas", "Aguardando medição"], ["md_analise", "Aguardando análise"], ["md_aprovados", "Aprovados"], ["md_obra", "Em obra"], ["md_cancelados", "Cancelados"]] },
    { l: "📷 Validar do 360", t: [["md_no360", "Medidas do 360"], ["md_visitados", "Visitados pelo consultor"]] },
    { l: "🔀 Cruzamentos", t: [["md_cruzar", "Cruzar Minha Visita × Exact"], ["md_resultados", "Resultados"]] },
  ] },
  { g: "Checklist", ic: "📋", it: [
    "ck_whats", "ck_mensagens", "st_checklist_cc",
    { l: "📋 Fila do checklist", t: [["ck_agendar", "A agendar"], ["ck_cupons", "Cupons a conferir"], ["ck_aguardando", "Aguardando"], ["ck_agendados", "Agendados"], ["ck_confirmar", "Confirmação de presença"]] },
    "ck_massa",
    { l: "📅 Agenda do checklist", t: [["ck_agenda", "Agenda"], ["ck_agenda_geral", "Agenda geral (só ver)"]] },
    { l: "👷 Projetistas", t: [["projetista_ck", "Área do projetista"], ["projeto3d", "Projeto 3D"], ["ck_produtividade", "Produtividade"]] },
    "ck_recuperacao",
  ] },
  { g: "Montagem", ic: "🔧", it: [
    "mt_whats",
    { l: "☎ Pedidos do call center", t: [["st_montagem_mim", "Para mim"], ["st_montagem_fila", null], ["st_montagem_resolvidos", null]] },
    { l: "📋 Agendar", t: [["mt_fila", "Fila a agendar"], ["mt_aguardando", "Aguardando resposta"], ["mt_atender", "Responderam"], ["mt_agendados", "Agendados"], ["mt_obra", "Em obra / indisponível"], ["mt_massa", "Em massa"], ["mt_avulso", "Avulsa"]] },
    { l: "📅 Agenda", t: [["mt_agenda", "Agenda da montagem"], ["mt_quadro", "Agenda dos montadores"]] },
    { l: "🔍 Conferência", t: [["mt_analise", "Análise de montagens"], ["mt_imagens", "Imagens da montagem"]] },
    { l: "✅ Finalizados", t: [["mt_finalizados", "Tickets finalizados"], ["montagem_pag", null]] },
    { l: "🧰 Montadores e agendamentos", t: [["mt_montadores", "Montadores e capacidade"], ["montagem_agend", null], ["montagem_meus", null]] },
  ] },
  { g: "Assistência", ic: "🛠", it: [
    "as_whats",
    { l: "☎ Pedidos do call center", t: [["st_assistencia_mim", "Para mim"], ["st_assistencia_fila", null], ["st_assistencia_resolvidos", null]] },
    "as_etapas",
    { l: "📊 Análise das assistências", t: [["mt_motivo", "Motivo"], ["mt_erros", "O que está errado"], ["mt_entregas", "Entregas de assistência"]] },
  ] },
  { g: "Pós-venda", ic: "✚", it: [
    { l: "📋 Projetados", t: [["novopv_cli", "Nova solicitação"], ["pv_clientes", "Solicitações"], ["pv_encaminhadas", "Encaminhadas"], ["pv_numeros", "Números"]] },
    { l: "⚡ Pós-venda rápido", t: [["pvr_fila", "Vendas a contatar"], ["pvr_concluidos", "Concluídos"], ["pvr_numeros", "Números"], ["pvr_roteiro", "Roteiro e mensagem"]] },
    { l: "🛟 Suporte à montagem", t: [["sup_abertos", "Pedidos dos montadores"], ["sup_resolvidos", "Resolvidos"], ["novopv_mont", "Registrar por telefone"], ["pv_montadores", "Registrados por telefone"]] },
    { l: "🏭 Fábrica", t: [["st_prazo_fabrica_mim", "Para mim"], ["st_prazo_fabrica_fila", null], ["st_prazo_fabrica_resolvidos", null]] },
  ] },
  { g: "Jurídico", ic: "⚖", it: [
    "jur_dossie",
    { l: "📁 Casos", t: [["jur_novo", "Novo caso"], ["jur_andamento", "Em andamento"], ["jur_prazos", "Prazos (15 dias)"], ["jur_encerrados", "Encerrados"]] },
    "jur_contratos",
  ] },
  { g: "Anúncios", ic: "📣", it: [
    "anuncios",
    { l: "🤖 Orquestrador", t: [["orquestrador", "Orquestrador"], ["orquestrador_visual", "Sala de operação"], ["orquestrador_lista", "Lista"]] },
    { l: "🖼 Galeria e treinamento", t: [["galeria_anuncios", "Galeria"], ["treino_anuncios", "Treinamento"]] },
  ] },
  { g: "Financeiro", ic: "💰", it: [
    "financeiro", "fin_pag", "fin_notas", "fin_frete", "fin_cons",
    { l: "🔎 Encontrar vendas", t: [["encontrar_vendas360", "Do 360"], ["encontrar_vendas", "Da Minha Visita"]] },
    { l: "🏷 Produtos", t: [["consulta_produto", "Consulta de produto"], ["negociacao", "Negociação"]] },
  ] },
  { g: "Gestão", ic: "▣", it: ["relatorios", "atividades", "qualidade"] },
  { g: "RH", ic: "🕐", it: [
    { l: "🕐 RH", t: [["rh_funcionarios", "Funcionários"], ["rh_admissao", "Admissão"], ["rh_ponto", "Folha ponto"], ["rh_consulta_dia", "Consulta do dia"], ["rh_ferias", "Férias"], ["rh_gestao", "Valores e folha"]] },
  ] },
  { g: "Fretes", ic: "🚚", it: [
    "fretes_fech",
    { l: "🚚 Fretes (simulação)", t: [["fretes_gestao", "Gestão de fretes"], ["fretes", "Romaneios"]] },
  ] },
  { g: "Cadastros", ic: "⚙", it: [
    { l: "⚙ Cadastros", t: [["cadastros", "Fábricas"], ["pv_cadastro", "Montadores"], ["admin", "Administração"], ["admin_usuarios", "Usuários"]] },
  ] },
];

/** Reorganiza o menu já montado (G0) no desenho novo. Puro: não consulta permissão nenhuma — só reagrupa o que já veio. */
export function reorganizarMenu(G0: GrupoMenu[]): GrupoMenu[] {
  const rotulo = new Map<string, string>(); const origem = new Map<string, number>();
  G0.forEach((gr, gi) => gr.itens.forEach(it => { if (!rotulo.has(it[0])) { rotulo.set(it[0], it[1]); origem.set(it[0], gi); } }));
  const usados = new Set<string>();
  const novos: GrupoMenu[] = [];
  for (const d of DESENHO) {
    const itens: ItemMenu[] = [];
    for (const x of d.it) {
      if (typeof x === "string") { if (rotulo.has(x) && !usados.has(x)) { usados.add(x); itens.push([x, rotulo.get(x)!]); } continue; }
      const tem = x.t.filter(([id]) => rotulo.has(id) && !usados.has(id));
      if (!tem.length) continue;
      tem.forEach(([id]) => usados.add(id));
      if (tem.length === 1) { itens.push([tem[0][0], x.sempre ? x.l : rotulo.get(tem[0][0])!]); continue; }
      itens.push([tem[0][0], x.l, tem.map(([id, l]) => [id, l || rotulo.get(id)!] as [string, string])]);
    }
    if (itens.length) novos.push({ g: d.g, ic: d.ic, itens });
  }
  // o que não está no desenho continua no grupo de origem, na mesma ordem
  G0.forEach(gr => {
    const sobra = gr.itens.filter(it => !usados.has(it[0]));
    if (!sobra.length) return;
    sobra.forEach(it => usados.add(it[0]));
    const ja = novos.find(n => n.g === gr.g);
    if (ja) ja.itens.push(...sobra); else novos.push({ g: gr.g, ic: gr.ic, itens: sobra });
  });
  // "Abrir solicitação" sozinha no Call center (quem não é do call center): vai para o Início, sem grupo de um item só
  const cc = novos.find(n => n.g === "Call center");
  if (cc && cc.itens.length === 1 && cc.itens[0][0] === "nova") { const ini = novos.find(n => n.g === "Início"); if (ini) { ini.itens.push(cc.itens[0]); novos.splice(novos.indexOf(cc), 1); } }
  // gerente de loja: o grupo de marketing dele se chama "Loja e vendedores"
  // gerente de loja: o que vinha do marketing (Agendamento loja, Clientes) entra no grupo Loja — gerente não tem "Marketing"
  if (G0.some(gr => gr.g === "Loja e vendedores")) {
    const mk = novos.find(n => n.g === "Marketing");
    if (mk) { let lj = novos.find(n => n.g === "Loja"); if (!lj) { lj = { g: "Loja", ic: "🏬", itens: [] }; novos.splice(novos.indexOf(mk), 0, lj); }
      lj.itens.unshift(...mk.itens); novos.splice(novos.indexOf(mk), 1); }
    const sobra = novos.find(n => n.g === "Loja e vendedores");
    if (sobra) { const lj = novos.find(n => n.g === "Loja")!; lj.itens.push(...sobra.itens); novos.splice(novos.indexOf(sobra), 1); }
  }
  return novos;
}

/** todas as telas do menu, inclusive as que estão dentro de abas */
export const telasDoMenu = (G: GrupoMenu[]) => G.flatMap(g => g.itens.flatMap(it => it[2] ? it[2].map(t => t[0]) : [it[0]]));
/** o item (e o grupo) do menu que contém a tela — direto ou como aba */
export function itemDaTela(G: GrupoMenu[], v: string): { g: GrupoMenu; it: ItemMenu } | null {
  for (const g of G) for (const it of g.itens) if (it[0] === v || (it[2] && it[2].some(t => t[0] === v))) return { g, it };
  return null;
}
