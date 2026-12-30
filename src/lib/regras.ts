// Regras de negócio portadas do protótipo (REFERENCIA-sistema-atual.html), mesma lógica e mesmos textos.
// Aqui elas servem para a TELA (o que mostrar/esconder). A proteção de verdade está no banco (RLS + funções).
import { reorganizarMenu } from "./menuNovo";
import type { Estado, Chamado, Usuario } from "./dados";
import { cicloDe, cicloDoMes } from "./ciclo";

export const STATUS: Record<string, { label: string; cls: string }> = {
  aberta: { label: "Aberta", cls: "b-aberta" }, tratativa: { label: "Em tratativa", cls: "b-tratativa" },
  respondida: { label: "Respondida", cls: "b-respondida" }, informar: { label: "Informar cliente", cls: "b-informar" }, concluida: { label: "Concluída", cls: "b-concluida" },
};
export const STATUS_CLIENTE: Record<string, string> = {
  aguardando_consultor: "Aguardando consultor", direcionado_consultor: "Direcionado ao consultor", visita_realizada: "Visita realizada",
  agendado_loja: "Agendado loja", com_vendedor: "Com vendedor", orcamento: "Orçamento", sem_resposta: "Sem resposta", reagendado: "Reagendado", reprovado: "Reprovado", nao_vai_comprar: "Cliente não vai comprar",
  em_obras: "Em obras", standby: "Standby", em_analise: "Em análise", ausente_endereco: "Ausente no endereço", visita_cancelada: "Cancelou visita do consultor", loja_cancelada: "Cancelou visita na loja", atendido: "Atendimento finalizado", vendido_revisao: "Vendido — a confirmar",
  vendido_entrada: "Vendido — entrada + promissória", vendido_promissoria: "Vendido — 100% promissória", vendido: "Vendido — efetivado", venda_cancelada: "Venda cancelada", nao_compareceu: "Não compareceu",
};
// pareceres extras (menu "Mais opções")
export const SITUACOES_EXTRA = ["em_obras", "standby", "em_analise"];
export const SITUACOES_CONSULTOR = ["ausente_endereco", "visita_cancelada", "em_obras", "standby", "em_analise"];
export const TIPO_VENDA_INFORMADO: Record<string, string> = { efetivada: "à vista (paga)", entrada: "entrada + promissória", promissoria: "100% promissória" };
export const TIPO_REEMBOLSO: Record<string, string> = { pedagio: "Pedágio", estacionamento: "Estacionamento", combustivel: "Combustível", outro: "Outro" };
export const ETAPA_MEDIDA: Record<string, string> = { pendente: "Pendente para medir", agendada: "Aguardando medição", validar: "Medida do 360 para validar (consultor / pós-venda no 360)", realizada: "Aguardando análise", em_obra: "Em obra", liberada: "Aprovada — medida oficial", cancelada: "Cancelada (Exact)", fora: "Fora do Exact (antiga)" };
/** grupo da medida para as listas: pendentes · aguardando medição · análise · aprovados · em obra */
// as filas Pendentes · Aguardando medição · Análise · Aprovados · Em obra · Cancelados espelham o quadro de Medição do Exact (1 cartão = 1 medida);
// "validar" = medida feita no 360 (consultor / pós-venda no 360) e "fora" = medida antiga que não está mais no Exact (fica fora das filas)
export const grupoMedida = (etapa: string) => etapa === "liberada" ? "aprovados" : etapa === "agendada" ? "agendadas" : etapa === "em_obra" ? "obra" : etapa === "realizada" ? "analise" : etapa === "validar" ? "no360" : etapa === "cancelada" ? "cancelados" : etapa === "fora" ? "fora" : "pendentes";
export const VENDA_STATUS: Record<string, string> = {
  registrada: "Pendente de análise", efetivada: "Efetivada", entrada: "Entrada + promissória", promissoria: "Promissória", cancelada: "Cancelada",
};
export const VENDA_TO_CLIENTE: Record<string, string> = { registrada: "vendido_revisao", promissoria: "vendido_promissoria", entrada: "vendido_entrada", efetivada: "vendido", cancelada: "venda_cancelada" };
export const ORDEM = ["aberta", "tratativa", "respondida", "informar", "concluida"];
export const LIBS: Record<string, string> = {
  criar: "Abrir solicitações", verTudo: "Ver todos os setores (visão global)", cadastros: "Acessar aba Fábricas",
  admin: "Administração (usuários e setores)", verMarketing: "Ver todo o agendamento de marketing (todas as etapas e consultores)",
  viaCallcenter: "Não fala com o cliente: ao concluir vai para \"Informar cliente\" e o call center avisa",
};
export const MARKETING_SETORES = ["marketing_operadora", "marketing_supervisao", "consultor_externo", "suporte_consultores", "atendente_cliente", "gerente_loja"];
// status do cliente enquanto está com o vendedor (antes do desfecho)
export const EM_ATENDIMENTO = ["com_vendedor", "orcamento", "sem_resposta", "reagendado", "em_obras", "standby", "em_analise"];
export const LIMITE_INATIVIDADE_H = 24;
/** setores que ganham menu próprio (o que o call center abre para eles vira a "Fila do setor") */
export const SETORES_MENU: [string, string, string][] = [["montagem", "Montagem", "🔧"], ["assistencia", "Assistência", "🛠"], ["prazo_fabrica", "Solicitação Fábrica", "🏭"]];
/** data que conta para filtros de período: venda → data da venda; senão loja, visita ou cadastro */
export function dataRefCliente(c: any): string {
  const v = c && c.venda ? String(c.venda.dataVendaReal || c.venda.dataVenda || c.venda.quando || "").slice(0, 10) : "";
  return v || String((c && (c.dataLoja || c.dataVisita || c.criadoEm)) || "").slice(0, 10);
}
/** datas de cada venda lançada no cliente (cada nº conta no seu mês: a 2ª venda de outro mês aparece naquele mês) */
export function datasVendaCliente(c: any): string[] {
  const v = c && c.venda; if (!v) return [];
  if (!Array.isArray(v.itens)) return [String(v.dataVendaReal || v.dataVenda || v.quando || "").slice(0, 10)].filter(Boolean);
  return v.itens.filter((i: any) => i.status !== "cancelada").map((i: any) => competenciaItem(i.dataVenda, i.decididoEm, i.registradoEm)).filter(Boolean);
}
/** o cliente entra no período pela data de referência OU por qualquer venda lançada naquele período */
export function clienteNoPeriodo(c: any, de?: string, ate?: string): boolean {
  if (!de && !ate) return true;
  const ok = (x: string) => !!x && (!de || x >= de) && (!ate || x <= String(ate).slice(0, 10));
  return ok(dataRefCliente(c)) || datasVendaCliente(c).some(ok);
}
/** primeiro e último dia do mês atual (padrão dos filtros de período) */
export function mesAtual(): { de: string; ate: string } {
  const h = new Date(); const p = (n: number) => String(n).padStart(2, "0");
  const fim = new Date(h.getFullYear(), h.getMonth() + 1, 0);
  return { de: h.getFullYear() + "-" + p(h.getMonth() + 1) + "-01", ate: fim.getFullYear() + "-" + p(fim.getMonth() + 1) + "-" + p(fim.getDate()) };
}
/** marca "litoral" do agendamento com consultor: pendente (aguarda a Supervisão Marketing), aprovado ou recusado */
export const litoralDe = (c: any): "" | "pendente" | "aprovado" | "recusado" => (c && c.tratativa && c.tratativa.litoral && c.tratativa.litoral.status) || "";
export const LITORAL_TXT: Record<string, string> = { pendente: "🏖 Litoral — aguarda aprovação", aprovado: "🏖 Litoral aprovado", recusado: "🏖 Litoral recusado" };
export const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** Turnos dos vendedores (escala 5x2, a partir de 03/01/2027): manhã = entra 9:00, almoço 11:00–13:00 · tarde = entra 10:00, almoço 13:30–15:30 (minutos do dia) */
export const TURNOS: Record<string, { rot: string; entra: number; almoco: [number, number] }> = {
  manha: { rot: "Entra 9:00 · almoço 11:00–13:00", entra: 540, almoco: [660, 780] },
  tarde: { rot: "Entra 10:00 · almoço 13:30–15:30", entra: 600, almoco: [810, 930] },
};
export const hhmm = (m: number) => Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
export const statusFinalCliente = ["vendido", "vendido_promissoria", "vendido_entrada", "venda_cancelada", "atendido", "nao_compareceu", "reprovado", "nao_vai_comprar"];
export const COR_SETOR: Record<string, string> = {
  callcenter: "#4b6bd6", prazo_fabrica: "#b8802a", montagem: "#2f8fa8", assistencia: "#c23b3b", checklist: "#7a5bb5", medidas: "#1f9c7a",
  marketing_operadora: "#d1478f", marketing_supervisao: "#8e44ad", consultor_externo: "#b8802a", suporte_consultores: "#0f8a8a",
  atendente_cliente: "#3f8f4f", gerente_loja: "#2d6a4f", posvenda: "#c06a2b", juridico: "#6b4e2e", supervisao: "#5a6270", gestao: "#1a1d21",
};
// Pós-venda Projetados
export const PV_TIPOS: Record<string, string> = {
  avaria: "Avaria / dano", peca_faltante: "Peça faltante", peca_defeito: "Peça com defeito", medida: "Medida / peça não encaixa",
  montagem: "Montagem mal feita", acabamento: "Acabamento", dano_obra: "Dano no imóvel na montagem (ex.: furou cano)",
  duvida_projeto: "Dúvida de projeto / suporte ao montador", outro: "Outro",
};
export const PV_DESFECHO: Record<string, string> = {
  resolvido_telefone: "Resolvido por telefone / orientação", assistencia: "Assistência (peça)", retorno_montador: "Retorno do montador",
  erro_medida_projeto: "Erro de medida / projeto", reembolso_cliente: "Reembolso ao cliente", improcedente: "Improcedente (não era problema nosso)", outro: "Outro",
};
export const PV_REEMB: Record<string, string> = { em_analise: "Em análise", procedente: "Procedente — loja reembolsa", improcedente: "Improcedente — não reembolsa" };
export const PV_DESC: Record<string, string> = { a_descontar: "A descontar", descontado: "Descontado" };
/** Prazo do pós-venda: "vencido" | "hoje" | "ok" | "" (sem prazo ou concluído) */
export function pvPrazo(c: any): string {
  const p = c.posvenda; if (!p || !p.prazo || c.status === "concluida") return "";
  const d = new Date(p.prazo); const agora = new Date();
  if (d < agora) return "vencido";
  return d.toDateString() === agora.toDateString() ? "hoje" : "ok";
}
export const PV_RESP: Record<string, string> = {
  analise: "Em análise", montador: "Montador", medida: "Projeto — erro de medição", checklist: "Projeto — falha no checklist",
  fabrica: "Fábrica", transporte: "Transporte / entrega", cliente: "Cliente (mau uso)", nenhum: "Sem responsável",
};
export const PV_ORIGEM: Record<string, string> = { cliente: "Solicitação do cliente", montador: "Solicitação do montador" };
/** situação do montador na obra (solicitação do montador) */
export const PV_SITUACAO: Record<string, string> = {
  parado: "🚨 Parado na obra — não consegue continuar", peca_faltante: "Peça faltante", peca_defeito: "Peça com defeito / avariada",
  medida: "Medida não confere", duvida_projeto: "Dúvida de projeto", local: "Problema no local (obra, elétrica, hidráulica)", outro: "Outro",
};
/** texto para o WhatsApp sem emojis: em alguns celulares/computadores o emoji que vai pelo link chega como "�" para o cliente */
export const semEmoji = (t: string) => String(t || "").replace(/[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}][\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]* ?/gu, "").replace(/[\u{FE0F}\u{200D}]/gu, "").replace(/[ \t]+\n/g, "\n").replace(/[ \t]+$/g, "");
/** No celular o wa.me abre o app direto; no computador usamos o whatsapp:// para abrir o aplicativo instalado (na empresa é o WhatsApp Beta), direto na conversa, sem a página intermediária. */
const ehCelular = typeof navigator !== "undefined" && /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || "");
/** link do WhatsApp com o texto já pronto (sem emojis) */
export const waTexto = (numero: string, texto = "") => {
  const t = texto ? encodeURIComponent(semEmoji(texto)) : "";
  return ehCelular ? "https://wa.me/" + numero + (t ? "?text=" + t : "")
    : "whatsapp://send?phone=" + numero + (t ? "&text=" + t : "");
};
/** Abre a conversa: tenta o aplicativo instalado (Beta ou normal, tanto faz) e, se nada abrir em ~2s — máquina sem o app —, abre o WhatsApp Web na mesma conversa. */
export function abrirWhats(url: string) {
  if (!url) return;
  if (!url.startsWith("whatsapp://")) { window.open(url, "_blank", "noopener"); return; }
  const web = url.replace("whatsapp://send?", "https://web.whatsapp.com/send?");
  let abriu = false;
  const marca = () => { abriu = true; };
  window.addEventListener("blur", marca, { once: true });
  document.addEventListener("visibilitychange", marca, { once: true });
  window.location.href = url;
  setTimeout(() => {
    window.removeEventListener("blur", marca);
    document.removeEventListener("visibilitychange", marca);
    if (!abriu && !document.hidden) window.open(web, "_blank", "noopener");
  }, 2000);
}
/** Intercepta os cliques nos botões de WhatsApp (links whatsapp://) para aplicar o abre-app-ou-Web. */
export function instalarAberturaWhats() {
  document.addEventListener("click", (e) => {
    const alvo = e.target as HTMLElement | null;
    const a = alvo && alvo.closest ? (alvo.closest('a[href^="whatsapp://"]') as HTMLAnchorElement | null) : null;
    if (!a) return;
    e.preventDefault();
    abrirWhats(a.getAttribute("href") || "");
  }, true);
}
/** link do WhatsApp: número com DDD (sem 55 → acrescenta) */
/** Separa os telefones de um campo ("(41) 99999-9999 / 41 3333-4444"). Um número por item; sem número completo, devolve o texto como está. */
export function telefonesDe(t: string): string[] {
  const achados = String(t || "").match(/(\+?55[\s.-]*)?\(?\d{2}\)?[\s.-]*\d{4,5}[\s.-]?\d{4,5}/g) || [];
  const vistos = new Set<string>(); const out: string[] = [];
  for (const a of achados) { const d = a.replace(/\D/g, ""); if (d.length >= 10 && d.length <= 13 && !vistos.has(d)) { vistos.add(d); out.push(a.trim()); } }
  if (!out.length && String(t || "").replace(/\D/g, "").length >= 10) out.push(String(t).trim());
  return out;
}
/** Telefones digitados que estão incompletos (menos de 10 dígitos com DDD) ou grandes demais */
export const telefonesInvalidos = (t: string) => String(t || "").split(/\s*\/\s*/).map(x => x.trim()).filter(x => x && (x.replace(/\D/g, "").length < 10 || x.replace(/\D/g, "").length > 13));
export const linkWhats = (tel: string, texto = "") => { let d = String(telefonesDe(tel)[0] || "").replace(/\D/g, ""); if (d.length < 10) return ""; if (!d.startsWith("55") || d.length <= 11) d = "55" + d; return waTexto(d, texto); };
export const PV_ENCAMINHAR: Record<string, string> = { vistoria: "Solicitar vistoria", assistencia: "Solicitar assistência (peça + montador)", montagem: "Nova montagem / retorno do montador", medidas: "Conferir medidas", checklist: "Revisar projeto (checklist)", prazo_fabrica: "Cobrar fábrica (prazo)" };
export const corDoSetor = (id: string) => COR_SETOR[id] || "#8b94a3";
// conta como venda: o que já foi pago e efetivado (100% promissória ainda não pago não conta; entrada + promissória conta a parte paga)
export const vendaContaVolume = (v: any) => !!v && ["entrada", "efetivada"].includes(v.status);
export const vendaContaComissao = (v: any) => !!v && v.status === "efetivada";
// lançamentos da venda (nºs pagos, promissórias e pagamentos). Sem a lista (sem acesso ao valor / dados antigos), um nº só.
export function itensVenda(v: any): any[] {
  if (!v) return [];
  if (Array.isArray(v.itens)) return v.itens;
  const val = v.valorNum != null ? Number(v.valorNum) : parseMoeda(v.valor);
  return v.numero ? [{ id: "", tipo: "pago", numero: v.numero, valor: val || 0, dataVenda: v.dataVendaReal || v.dataVenda || "", status: v.status === "registrada" ? "registrada" : v.status === "cancelada" ? "cancelada" : "efetivada", valorPago: 0, decididoEm: "", registradoEm: v.quando }] : [];
}
// MESMA VENDA COM DOIS NÚMEROS: o vendedor lança uma (às vezes com cupom) e o financeiro/crediário efetiva outra com o dinheiro
// real. Mesmo cliente + mesmo valor (tolerando centavos) = uma venda só.
export const mesmoValorVenda = (a: any, b: any) => Number(a) > 0 && Number(b) > 0 && Math.abs(Number(a) - Number(b)) < 0.995;
/** lançamento pendente que já está efetivado com outro número: devolve o efetivado. Não soma, não paga e não volta para análise.
 *  Só venda paga × venda paga: entrada e promissória de valores iguais são coisas diferentes. Dois nºs digitados juntos, no mesmo
 *  lançamento, também são vendas diferentes. Se o efetivado for cancelado, o pendente volta sozinho para a análise. */
export function efetivadaComOutroNumero(v: any, i: any): any {
  if (!v || !Array.isArray(v.itens) || !i || i.status !== "registrada" || i.tipo !== "pago") return undefined;
  return v.itens.find((x: any) => x.id !== i.id && x.tipo === "pago" && x.status === "efetivada" && !x.temp
    && String(x.numero) !== String(i.numero) && x.registradoEm !== i.registradoEm && mesmoValorVenda(x.valor, i.valor));
}
/** pares [pendente, efetivada] do cliente */
export const vendasRepetidas = (v: any): { i: any; ef: any }[] => itensVenda(v).map(i => ({ i, ef: efetivadaComOutroNumero(v, i) })).filter(x => x.ef);
// nºs de venda do cliente (pagos + promissórias), sem cancelados nem repetidos (já efetivados com outro número)
export const numerosVenda = (v: any) => itensVenda(v).filter(i => i.tipo !== "pagamento" && i.status !== "cancelada" && !efetivadaComOutroNumero(v, i));
// lançamentos aguardando a Gestão (o que já está efetivado com outro número não precisa de análise)
export const itensPendentes = (v: any) => itensVenda(v).filter(i => i.status === "registrada" && !efetivadaComOutroNumero(v, i));
// cliente com venda cancelada (inteira) ou com algum nº de venda cancelado
export const temCancelamento = (c: any) => !!c && (String(c.statusCliente || "") === "venda_cancelada" || (!!c.venda && (c.venda.status === "cancelada" || itensVenda(c.venda).some((i: any) => i.status === "cancelada" && i.tipo !== "pagamento"))));
export const temPendenteGestao = (v: any) => !!v && (v.status === "registrada" || itensPendentes(v).length > 0);
// promissórias validadas com saldo a receber
export const promAbertas = (v: any) => (v && v.promissorias ? v.promissorias.filter((p: any) => p.status === "aberta") : []);
// números de venda e de promissória (para a busca)
export const numsVenda = (c: any) => (c && c.venda ? [c.venda.numero, ...itensVenda(c.venda).map((i: any) => i.numero)].filter(Boolean).join(" ") : "");
export const valorPendente = (v: any) => promAbertas(v).reduce((s: number, p: any) => s + (p.saldo != null ? p.saldo : p.valor), 0);
export const valorPago = (v: any) => itensVenda(v).filter(i => i.tipo !== "promissoria" && i.status === "efetivada").reduce((s, i) => s + i.valor, 0);
// competência do lançamento — IGUAL à função do banco public._comp_item (migração 0399); mudou lá, mude aqui.
// Aprovação até 28/12/2026: data de mês anterior ao da aprovação conta no 1º dia do mês da aprovação.
// Aprovação desde 29/12/2026: conta no CICLO (dia 29 ao dia 28), com 3 dias de tolerância para aprovar depois do dia 28:
// vale a maior entre a data da venda e o início do ciclo que contém (data da aprovação − 3 dias).
// Venda até o dia 28 aprovada em 29, 30 ou 31 fica no ciclo dela; venda do dia 29 em diante conta no ciclo seguinte.
const CICLO_POR_APROVACAO_DESDE = "2026-12-29";
const TOLERANCIA_APROVACAO_DIAS = 3;
const fmtDiaSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
/** dia (aaaa-mm-dd) no horário de Brasília, como no banco; data sem hora fica como está */
const diaSP = (v: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v; const d = new Date(v); return isNaN(+d) ? "" : fmtDiaSP.format(d); };
export function competenciaItem(data: string, decidido: string, registrado?: string) {
  const d = data ? String(data).slice(0, 10) : diaSP(String(registrado || ""));
  const dia = diaSP(String(decidido || registrado || ""));
  if (!d || !dia) return d;
  if (dia >= CICLO_POR_APROVACAO_DESDE) {
    const ref = new Date(dia + "T12:00:00Z"); ref.setUTCDate(ref.getUTCDate() - TOLERANCIA_APROVACAO_DIAS);
    // dia 1º + 28 dias = dia 29 (em fevereiro de 28 dias, 1º de março), como no banco
    const ini = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - (ref.getUTCDate() >= 29 ? 0 : 1), 29)).toISOString().slice(0, 10);
    return d < ini ? ini : d;
  }
  const m = dia.slice(0, 7);
  return d.slice(0, 7) < m ? m + "-01" : d;
}
/** mês em que a venda soma no TOTAL VENDIDO (dashboards). Igual a competenciaItem, menos num caso: venda de mês anterior aprovada
 *  em 29, 30 ou 31. Na comissão ela entra no ciclo que começou no dia 29 do mês anterior; no total vendido soma no mês da aprovação. */
export function competenciaVendido(data: string, decidido: string, registrado?: string) {
  const c = competenciaItem(data, decidido, registrado), dia = diaSP(String(decidido || registrado || ""));
  return c && dia >= CICLO_POR_APROVACAO_DESDE && dia.slice(8) >= "29" && c.slice(0, 7) < dia.slice(0, 7) ? dia.slice(0, 7) + "-01" : c;
}
// pagamentos que geram comissão: cada nº pago efetivado (mês da aprovação) + cada pagamento de promissória (data do pagamento)
export function pagamentosVenda(v: any, dataDe = competenciaItem): { valor: number; data: string; tipo: string; numero: string; temp?: boolean; dataReal?: string; aprovadaEm?: string }[] {
  if (!v) return [];
  if (!Array.isArray(v.itens)) {
    if (v.status !== "efetivada") return [];
    const total = v.valorNum != null ? Number(v.valorNum) : parseMoeda(v.valor);
    return [{ valor: total, data: String(v.dataVenda || v.quando || "").slice(0, 10), tipo: "total", numero: v.numero }];
  }
  return v.itens.filter((i: any) => i.tipo !== "promissoria" && i.status === "efetivada")
    .map((i: any) => ({ valor: i.valor, data: dataDe(i.dataVenda, i.decididoEm, i.registradoEm), tipo: i.tipo === "pagamento" ? "promissoria" : "venda", numero: i.numero, ...(i.temp ? { temp: true } : {}),
      dataReal: i.dataVenda ? String(i.dataVenda).slice(0, 10) : "", aprovadaEm: i.decididoEm ? diaSP(String(i.decididoEm)) : "" }));
}

// VALOR VENDIDO NO PERÍODO: cada nº pago conta no mês em que foi efetivado; pagamento de promissória conta no mês em que foi pago.
const noIntervalo = (d: string, de: string, ate: string) => !!d && (!de || d >= de) && (!ate || d <= String(ate).slice(0, 10));
export const pagamentosNoPeriodo = (v: any, de: string, ate: string) => pagamentosVenda(v).filter(p => noIntervalo(p.data, de, ate));
export const valorVendaPeriodo = (v: any, de: string, ate: string) => pagamentosNoPeriodo(v, de, ate).reduce((s, p) => s + p.valor, 0);
// o mesmo, com a data do total vendido (dashboards). Comissão continua em pagamentosNoPeriodo.
export const vendidoNoPeriodo = (v: any, de: string, ate: string) => pagamentosVenda(v, competenciaVendido).filter(p => noIntervalo(p.data, de, ate));
// TOTAL NEGOCIADO no período (só consulta): nºs pagos efetivados + promissórias confirmadas (valor cheio), cada um no seu mês.
// Pagamento de promissória não entra de novo (a promissória já foi contada inteira).
export function negociadoPeriodo(v: any, de: string, ate: string): number {
  if (!v || v.status === "cancelada") return 0;
  if (!Array.isArray(v.itens)) return ["efetivada", "entrada", "promissoria"].includes(v.status) && noIntervalo(String(v.dataVenda || v.quando || "").slice(0, 10), de, ate) ? (v.valorNum != null ? Number(v.valorNum) : parseMoeda(v.valor)) : 0;
  return v.itens.filter((i: any) => (i.tipo === "pago" || i.tipo === "promissoria") && i.status === "efetivada" && noIntervalo(competenciaVendido(i.dataVenda, i.decididoEm, i.registradoEm), de, ate))
    .reduce((s: number, i: any) => s + i.valor, 0);
}
// clientes com venda no período, com o valor (e a data) só do que entrou no período — use no lugar de "venda com data no período"
export function vendasDoPeriodo(lista: any[], de: string, ate: string): any[] {
  return lista.filter(c => vendaContaVolume(c.venda)).map(c => {
    const ps = vendidoNoPeriodo(c.venda, de, ate);
    if (!ps.length) return null;
    const val = ps.reduce((s, p) => s + p.valor, 0);
    return { ...c, venda: { ...c.venda, valorNum: val, valor: val.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), dataVenda: ps.map(p => p.data).sort()[0] } };
  }).filter(Boolean);
}

// ---------- datas ----------
// datas só com dia ("2026-09-24") são tratadas como data local (o protótipo as lia em UTC e mostrava o dia anterior)
export const parseData = (v: any): Date => {
  if (v instanceof Date) return v;
  const s = String(v || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  return new Date(s);
};
/** vendedor de férias num dia (AAAA-MM-DD) — devolve o texto "férias até DD/MM" ou "" */
// folga no dia (mesma regra do banco, _vend_folga_em): troca do dia > domingo do grupo (escala 5x2) > folga fixa da semana >
// 2ª folga (só na semana sem domingo de folga)
const diasEntre = (a: string, b: string) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5);
const somaDias = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Escala de domingos. Modelo 5x2 (a partir de 03/01/2027): 4 grupos — Mulheres A/B (MA/MB) se revezam todo domingo e
// Homens B → Homens A → domingo sem homem (ciclo de 3). mapa = { "AAAA-MM-DD": "MB" | "MA,HB" | … | "fechada" }.
// Modelo antigo (ABC): um grupo por domingo, A → B → C. Domingo fechado = folga de todos; manual troca os grupos de um domingo.
export type EscalaDom = { inicio?: { data: string; letra?: string; modelo?: string; mulheres?: string; homens?: string }; fechados?: string[]; manual?: Record<string, string>; mapa?: Record<string, string> };
export const GRUPOS_5X2: Record<string, string> = { MA: "Mulheres A", MB: "Mulheres B", HA: "Homens A", HB: "Homens B" };
export const nomeGrupos = (v: string) => (v || "").split(",").filter(Boolean).map(g => GRUPOS_5X2[g] || "grupo " + g).join(" + ");
let _mapaDom: Record<string, string> = {};
export const definirMapaDomingos = (m: Record<string, string> | undefined | null) => { _mapaDom = m || {}; };
export function calcMapaDomingos(e: EscalaDom, semanas = 52, antes: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}; if (!e.inicio?.data) return out;
  for (const k of Object.keys(antes)) if (k < e.inicio.data) out[k] = antes[k]; // domingos antes do início ficam como estavam
  const fe = new Set(e.fechados || []), man = e.manual || {};
  if (e.inicio.modelo === "5x2") {
    const M = ["MB", "MA"], H = ["", "HB", "HA"];
    const m0 = Math.max(0, M.indexOf(e.inicio.mulheres || "MB")), h0 = Math.max(0, H.indexOf(e.inicio.homens || ""));
    for (let i = 0, d = e.inicio.data; i < semanas; i++, d = somaDias(d, 7)) {
      if (fe.has(d)) { out[d] = "fechada"; continue; }
      if (man[d]) { out[d] = man[d]; continue; }
      out[d] = [M[(m0 + i) % 2], H[(h0 + i) % 3]].filter(Boolean).join(",");
    }
    return out;
  }
  if (!e.inicio.letra) return out;
  const L = ["A", "B", "C"]; let k = L.indexOf(e.inicio.letra); if (k < 0) return out;
  for (let i = 0, d = e.inicio.data; i < semanas; i++, d = somaDias(d, 7)) {
    if (fe.has(d)) { out[d] = "fechada"; continue; }
    if (man[d] && L.includes(man[d])) k = L.indexOf(man[d]);
    out[d] = L[k]; k = (k + 1) % 3;
  }
  return out;
}
export const domingoDeFolga = (u: any, dom: string, dias?: Record<string, string>) => { const ex = dias && dias[dom]; if (ex) return ex === "folga";
  const m = _mapaDom[dom]; if (m === "fechada") return true; // loja fechada: ninguém trabalha
  if (u.folga2 === 0) return true; // folga todo domingo
  if (u.escalaDom && m) return m.split(",").includes(u.escalaDom);
  return !!u.domingoRef && ((diasEntre(dom, u.domingoRef) % 21) + 21) % 21 === 0; };
export function folgaEm(u: any, dia: string, dias?: Record<string, string>): boolean {
  if (!u) return false;
  const ex = dias && dias[dia]; if (ex) return ex === "folga";
  const dow = new Date(dia + "T12:00:00Z").getUTCDay();
  if (dow === 0) return domingoDeFolga(u, dia, dias);
  // folga da semana é FIXA: vale toda semana
  if (u.folga !== null && u.folga !== undefined && dow === u.folga) return true;
  // 2ª folga (escala 5x2): só na semana (domingo a sábado) em que NÃO folga no domingo
  if (u.folga2 && dow === u.folga2) return !folgaEm(u, somaDias(dia, -dow), dias);
  return false;
}
export const fimDeSemana = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
export const feriasEm = (u: any, dia: string) => u && u.feriasAte && dia <= u.feriasAte && dia >= (u.feriasDe || dia) ? "férias até " + u.feriasAte.slice(8, 10) + "/" + u.feriasAte.slice(5, 7) : "";
export const fmtDate = (iso: any) => iso ? parseData(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
export const fmtDateTime = (iso: any) => {
  if (!iso) return "—";
  const d = parseData(iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
export const fmtDT = (v: any) => v ? parseData(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtDiaHora = (v: any) => parseData(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export function tempoRel(iso: any) { const s = (Date.now() - +parseData(iso)) / 1000; if (s < 60) return "agora"; if (s < 3600) return Math.floor(s / 60) + " min"; if (s < 86400) return Math.floor(s / 3600) + " h"; return Math.floor(s / 86400) + " d"; }
export const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function estaAtrasado(c: Chamado) { if (c.status === "respondida" || c.status === "informar" || c.status === "concluida") return false; return new Date() > new Date(c.slaResposta); }
export function diasRestantes(c: Chamado) { return Math.ceil((+new Date(c.slaResposta) - +new Date()) / 86400000); }
export function horasAtraso(c: Chamado) { if (!estaAtrasado(c)) return 0; return (+new Date() - +new Date(c.slaResposta)) / 3600000; }
export function situacaoPrazo(c: Chamado) {
  if (c.status === "concluida") return "concluida"; if (c.status === "respondida") return "respondida"; if (c.status === "informar") return "informar";
  // visita do consultor com data marcada: o prazo é a data da visita (visita futura não é "crítico" só porque o cadastro é antigo)
  const t: any = (c as any).tratativa || {};
  if (c.tipo === "visita_consultor" && c.setorDestino === "consultor_externo" && !t.realizada && c.dataVisita) {
    const hv = (+new Date(String(c.dataVisita).replace(" ", "T")) - +new Date()) / 3600000;
    if (hv >= 0) return hv <= 24 ? "perto" : "ok";
    return -hv >= 24 ? "critico" : "atrasado";
  }
  if (estaAtrasado(c)) return horasAtraso(c) >= 24 ? "critico" : "atrasado";
  const h = (+new Date(c.slaResposta) - +new Date()) / 3600000; return h <= 24 ? "perto" : "ok";
}
export const pesoPrazo: Record<string, number> = { critico: 0, atrasado: 1, informar: 2, perto: 3, ok: 4, respondida: 5, concluida: 6 };

// ---------- dinheiro ----------
export function parseMoeda(v: any) { const n = parseFloat((v || "0").toString().replace(/\./g, "").replace(",", ".")); return isNaN(n) ? 0 : n; }
export function fmtMoeda(n: number) { const v = Number(n) || 0; return "R$ " + (Math.round(v * 100) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// ---------- whatsapp ----------
export function sanitizeWhats(w: string) { let d = String(telefonesDe(w)[0] || "").replace(/\D/g, ""); if (!d) return ""; if (d.length <= 11 && d.slice(0, 2) !== "55") d = "55" + d; return d; }
export const primeiroNome = (n: string) => (n || "").trim().split(" ")[0];
export const nomeNatural = (n: string) => { if (!n) return ""; const p = n.split("—"); return (p.length > 1 ? p[1] : p[0]).trim(); };
export const inicial = (n: string) => (n || "?").trim().charAt(0).toUpperCase();
export const soDigitos = (v: any) => (v || "").replace(/\D/g, "");

export function mesmaPessoa(c: Chamado, dados: any) {
  const doc = soDigitos(dados.clienteDoc), tel = soDigitos(dados.telefone), ped = (dados.pedido || "").trim().toLowerCase();
  if (doc && soDigitos(c.clienteDoc) === doc) return "CPF/CNPJ";
  if (tel && tel.length >= 10 && (soDigitos(c.telefone) === tel || telefonesDe(dados.telefone).some(a => telefonesDe(c.telefone).some(b => soDigitos(a).slice(-10) === soDigitos(b).slice(-10))))) return "telefone";
  if (ped && (c.pedido || "").trim().toLowerCase() === ped) return "nº da venda";
  const nome = (dados.cliente || "").trim().toLowerCase();
  if (nome && nome.length > 5 && (c.cliente || "").trim().toLowerCase() === nome) return "nome";
  return null;
}

// ---------- regras dependentes do usuário logado ----------
export const enderecoSemTelefone = (e: string) => String(e || "")
  .replace(/(?:tel(?:efone)?|fone|cel(?:ular)?|whats(?:app)?)\s*[:.]?\s*/gi, " ")
  .replace(/(?:\+?55\s*)?\(?\b\d{2}\)?[\s.-]*9?\s?\d{4}[\s.-]?\d{4}\b/g, " ")
  .replace(/\s*[-–,;|/]\s*(?=[-–,;|/])/g, "").replace(/^[\s,;|/–-]+|[\s,;|/–-]+$/g, "").replace(/\s{2,}/g, " ").trim();
export function criarRegras(state: Estado, currentUserId: string) {
  definirMapaDomingos(((state.config as any)?.escalaDomingos || {}).mapa);
  const TIPOS = state.tipos;
  const getSetor = (id: string) => (state.setores || []).find(x => x.id === id) || null;
  const setorNome = (id: string) => { const s = getSetor(id); return s ? s.nome : (id || "—"); };
  const destinoDe = (tipo: string) => (TIPOS[tipo] ? TIPOS[tipo].destino : "");
  const tipoNome = (k: string) => (TIPOS[k] ? TIPOS[k].nome : (k || "—"));
  const getUser = (id: string): Usuario | null => state.usuarios.find(u => u.id === id) || null;
  const me = () => getUser(currentUserId);
  const mySetores = () => (me() || ({} as any)).setores || [];
  /** base de clientes (CPF, endereço, histórico de compras): Gestão, call center e supervisão — o banco confere o mesmo */
  // o Jurídico precisa da base para responder Procon/Reclame Aqui: é a mesma consulta do SAC
  const podeBaseClientes = () => ehGestao() || mySetores().includes("callcenter") || mySetores().includes("supervisao") || mySetores().includes("juridico");
  const myLibs = () => { const acc: Record<string, boolean> = {}; mySetores().forEach((id: string) => { const s = getSetor(id); if (s && s.liberacoes) Object.keys(s.liberacoes).forEach(k => { if (s.liberacoes[k]) acc[k] = true; }); }); return acc; };
  const temLib = (k: string) => !!myLibs()[k];
  const setoresLabel = (u: any) => ((u && u.setores) || []).map(setorNome).join(", ") || "—";
  const getFab = (c: Chamado) => state.fabricas.find(f => f.id === c.fabrica) || null;
  const getRep = (c: Chamado) => { const f = getFab(c); return f ? state.representantes.find(r => r.id === f.repId) || null : null; };
  const nomeFab = (id: string) => { const f = state.fabricas.find(x => x.id === id); return f ? f.nome : "—"; };
  const nomeUser = (id: string) => (getUser(id) || ({} as any)).nome || "—";

  const verTudo = () => temLib("verTudo");
  const ehGestao = () => temLib("admin");
  const acompAtivo = (c: Chamado) => !!(c.tratativa && c.tratativa.acomp && ["pendente", "acompanhando"].includes(c.tratativa.acomp.status));
  const temCadastros = () => temLib("cadastros");
  const temMarketing = () => temLib("verMarketing");
  const ehSetorMarketing = (id: string) => MARKETING_SETORES.includes(id);
  const domMarketing = (c: Chamado) => !!(TIPOS[c.tipo] && TIPOS[c.tipo].presale);
  // é do call center: não é marketing e não é de setor com módulo próprio (Checklist, Medidas, Pós-venda) — esses não viram pendência do call center
  const TIPOS_FORA_CC = ["checklist", "medidas", "posvenda", "juridico", "porta"];
  // cliente porta: entrou direto na loja (sem marketing e sem consultor externo) — registrado pela Confirmação de presença
  const ehPorta = (c: any) => !!c && c.tipo === "porta";
  // menus que a Gestão escondeu para a pessoa (ex.: Weverton: anuncios, presenca, consultores, clientes)
  // acessos extras liberados por pessoa no cadastro do usuário (ex.: fretes, montagem) — tabela usuario_acessos
  const temAcesso = (k: string) => (((me() as any) || {}).acessos || []).includes(k);
  const oculto = (k: string) => (((me() as any) || {}).menusOcultos || []).includes(k);
  // presença na loja e cliente porta: Confirmação de presença, gerentes da loja e Gestão
  const temPresenca = () => (ehGestao() || mySetores().includes("presenca") || mySetores().includes("gerente_loja")) && !oculto("presenca");
  // ▶️ iniciar atendimento na loja: o vendedor do cliente, a Confirmação de presença, o gerente ou a Gestão (com vendedor definido)
  const podeIniciarAtend = (c: any) => !!c && !!c.atendenteId && !c.venda && !(c.tratativa && c.tratativa.emAtendimento) && (domMarketing(c) || c.tipo === "porta")
    && !["vendido", "vendido_promissoria", "vendido_entrada", "vendido_revisao", "atendido", "venda_cancelada", "reprovado", "nao_vai_comprar", "nao_compareceu", "loja_cancelada"].includes(String(c.statusCliente || ""))
    && (c.atendenteId === currentUserId || ehGestao() || mySetores().some((x: string) => x === "presenca" || x === "gerente_loja"));
  // ⭐ Pesquisa de satisfação: Gestão, donos, call center, supervisão e pós-venda (o banco confere: _ve_qualidade)
  const veQualidade = () => mySetores().some((x: string) => ["gestao", "proprietario", "callcenter", "supervisao", "posvenda"].includes(x));
  // 📣 Anúncios (Reportei): Gestão, proprietário e quem tem a permissão "anuncios" (ex.: Lucas Santana)
  const veAnuncios = () => mySetores().some((x: string) => ["gestao", "proprietario", "anuncios"].includes(x)) && !oculto("anuncios");
  const doCC = (c: Chamado) => !domMarketing(c) && !TIPOS_FORA_CC.includes(c.tipo);

  function normalizarStatusCliente(c: Chamado) {
    if (c.venda && c.venda.status) {
      // venda em análise da Gestão, mas informada como promissória: mostra 100% promissória / entrada + promissória (não "a confirmar")
      const ti = (c.venda as any).tipoInformado, sc = String(c.statusCliente || "");
      if (c.venda.status === "registrada" && (ti === "promissoria" || ti === "entrada" || sc === "vendido_promissoria" || sc === "vendido_entrada"))
        return ti === "entrada" || (ti !== "promissoria" && sc === "vendido_entrada") ? "vendido_entrada" : "vendido_promissoria";
      return VENDA_TO_CLIENTE[c.venda.status] || c.statusCliente;
    }
    if (c.statusCliente === "nao_compareceu") return "nao_compareceu";
    if (c.setorDestino === "marketing_supervisao") return c.statusCliente === "visita_cancelada" ? "visita_cancelada" : "aguardando_consultor";
    if (c.setorDestino === "consultor_externo") return SITUACOES_CONSULTOR.includes(c.statusCliente) ? c.statusCliente : (c.tratativa && c.tratativa.realizada) ? "visita_realizada" : "direcionado_consultor";
    // agendado na loja: vale o status que a equipe escolheu (standby, em obras, orçamento…); sem escolha = agendado loja
    if (c.setorDestino === "suporte_consultores") return ["orcamento", "sem_resposta", "reagendado", "reprovado", "nao_vai_comprar", "atendido", "em_obras", "standby", "em_analise", "visita_cancelada", "loja_cancelada"].includes(c.statusCliente) ? c.statusCliente : "agendado_loja";
    if (c.setorDestino === "atendente_cliente") return ["orcamento", "sem_resposta", "reagendado", "reprovado", "nao_vai_comprar", "atendido", "loja_cancelada", ...SITUACOES_EXTRA].includes(c.statusCliente) ? c.statusCliente : "com_vendedor";
    return c.statusCliente || "aguardando_consultor";
  }
  function statusClienteDe(c: Chamado) { if (domMarketing(c)) return normalizarStatusCliente(c); if (c.statusCliente) return c.statusCliente; return "aguardando_consultor"; }

  // crítico por inatividade: só ações de pessoas contam (entradas automáticas do Sistema não "resetam" o relógio)
  function ultimaAtividade(c: Chamado) {
    const h = (c.historico || []).filter((x: any) => x.quem !== "Sistema");
    if (h.length) return new Date(h[h.length - 1].quando);
    return new Date(c.criadoEm);
  }
  const horasSemAtualizar = (c: Chamado) => (+new Date() - +ultimaAtividade(c)) / 3600000;
  function clienteCriticoInatividade(c: Chamado) {
    if (!domMarketing(c) || (c.tratativa && c.tratativa.importadoVisita)) return false;
    if (statusFinalCliente.includes(statusClienteDe(c))) return false;
    return horasSemAtualizar(c) >= LIMITE_INATIVIDADE_H;
  }

  const trPendPara = (c: Chamado) => !!(c.transferencia && c.transferencia.status === "pendente" && c.transferencia.para === currentUserId);
  function podeVer(c: Chamado) {
    const u = me();
    // consultor externo / medidor: o que é dele — inclusive a MEDIDA direcionada a ele (medidorId), como na regra do banco (pode_ver_chamado_ctx)
    if (u && u.somenteAtribuidos) return c.consultorId === currentUserId || c.atendenteId === currentUserId || (!!c.medidorId && c.medidorId === currentUserId) || trPendPara(c) || (c.tipo === "erro_venda" && (c as any).tratativa?.erroVenda?.vendedorId === currentUserId);
    if (ehGestao()) return true;
    if (c.tipo === "juridico") return mySetores().includes("juridico"); // caso jurídico: só o Jurídico e a Gestão
    if (c.tipo === "porta") return mySetores().some((x: string) => x === "presenca" || x === "gerente_loja") || c.solicitanteId === currentUserId;
    if (domMarketing(c)) return temMarketing() || mySetores().includes("presenca") || !!(me() as any)?.editaAgenda || mySetores().includes("suporte_consultores") || mySetores().includes(c.setorDestino) || c.solicitanteId === currentUserId || (mySetores().includes("medidas_supervisao") && !!c.consultorId);
    // Supervisão de Medidas consulta o checklist (só leitura) para casar a medida com a venda e ver a data do checklist
    if (c.tipo === "checklist" && mySetores().includes("medidas_supervisao")) return true;
    // supervisão do call center: o que é do call center (não o checklist nem as medidas, que têm supervisão própria)
    if (verTudo()) return !(mySetores().includes("supervisao") && ["checklist", "medidas"].includes(c.tipo) && !mySetores().includes(c.setorDestino));
    if (mySetores().includes("callcenter")) return true;
    // gerente de loja: só o que é da loja/vendedores — no call center, só o que ele mesmo abriu (cai no return abaixo)
    // medidor do chamado e Checklist / Supervisão de Medidas nas medidas: como na regra do banco (pode_ver_chamado_ctx)
    return mySetores().includes(c.setorDestino) || c.solicitanteId === currentUserId || (!!c.medidorId && c.medidorId === currentUserId)
      || (c.tipo === "medidas" && mySetores().some((x: string) => x === "checklist" || x === "medidas_supervisao"));
  }
  // fila de trabalho: o que é do meu setor ou o que eu abri (o call center vê tudo, mas a fila dele é esta)
  function naMinhaFila(c: Chamado) {
    const u = me();
    if (u && u.somenteAtribuidos) return podeVer(c);
    if (ehGestao() || verTudo()) return true;
    return mySetores().includes(c.setorDestino) || c.solicitanteId === currentUserId;
  }
  const ehCallcenter = () => mySetores().includes("callcenter");
  // setor que não fala com o cliente (ex.: Solicitação Fábrica): ao concluir, o chamado vai para "Informar cliente"
  const viaCC = (setorId: string) => !!getSetor(setorId)?.liberacoes?.viaCallcenter;
  const ehFabrica = (c: Chamado) => c.tipo === "prazo_fabrica";
  // treinamento: call center e Supervisão (call center); a Gestão também, por administrar o sistema
  const podeTreinamento = () => ehGestao() || mySetores().some((x: string) => ["callcenter", "supervisao"].includes(x));
  // call center acompanha qualquer solicitação de pós-venda: anota novo contato e marca urgente (quem trata fala com o cliente e conclui)
  const podeAcompanhar = (c: Chamado) => podeTratar(c) || (ehCallcenter() && !domMarketing(c));
  function podeTratar(c: Chamado) {
    const u = me();
    if (u && u.somenteAtribuidos) return c.consultorId === currentUserId || c.atendenteId === currentUserId || (!!c.medidorId && c.medidorId === currentUserId) || trPendPara(c);
    if (ehGestao()) return true;
    if (c.tipo === "porta") return mySetores().some((x: string) => x === "presenca" || x === "gerente_loja") || c.solicitanteId === currentUserId;
    if (domMarketing(c)) return temMarketing() || mySetores().some((x: string) => x === "suporte_consultores" || x === "presenca") || mySetores().includes(c.setorDestino);
    if (verTudo()) return true;
    return mySetores().includes(c.setorDestino) || (!!c.medidorId && c.medidorId === currentUserId);
  }
  function podeAnexar(c: Chamado) {
    if (ehGestao()) return true;
    if (domMarketing(c) || c.tipo === "porta") {
      if (mySetores().includes("atendente_cliente") && !mySetores().some((s: string) => ["marketing_supervisao", "suporte_consultores"].includes(s))) return false;
      // operadora do marketing anexa a qualquer momento nos clientes que cadastrou; a supervisão do marketing em todos
      if (c.solicitanteId === currentUserId || mySetores().includes("marketing_supervisao")) return true;
      return podeTratar(c);
    }
    return podeTratar(c) || temLib("criar");
  }
  const setoresCriaMkt = ["marketing_operadora", "marketing_supervisao", "consultor_externo"];
  const podeCriarTipo = (k: string) => {
    const t = TIPOS[k]; if (!t) return false;
    // ordem de medida: só o setor de Medidas (o call center abre "Solicitação de medidas")
    if (k === "medidas") return ehGestao() || mySetores().includes("medidas_supervisao");
    if (k === "juridico") return false; // caso jurídico abre pelo menu Jurídico
    if (k === "porta") return false; // cliente porta: só pela Confirmação de presença
    if (!temLib("criar")) return false;
    if (ehGestao()) return true;
    const ms = mySetores();
    if (t.presale) return ms.some((x: string) => setoresCriaMkt.includes(x));
    return ms.includes("gerente_loja") || ms.some((x: string) => !ehSetorMarketing(x));
  };
  const podeCriarCC = () => Object.keys(TIPOS).some(k => !TIPOS[k].presale && podeCriarTipo(k));
  const podeCriarMkt = () => Object.keys(TIPOS).some(k => TIPOS[k].presale && podeCriarTipo(k));
  const operacionais = () => (state.setores || []).filter(s => !(s.liberacoes && s.liberacoes.verTudo));
  // "presenca" e "anuncios" são permissões de acesso, não setores que recebem solicitações
  const SETORES_SO_ACESSO = ["presenca", "anuncios", "rh", "posvenda_rapido", "fretes_escritorio"];
  const setoresVisiveis = () => operacionais().filter(s => !SETORES_SO_ACESSO.includes(s.id) && (!ehSetorMarketing(s.id) || temMarketing() || ehGestao()));
  // gerente de loja não vê valores de venda (o banco também não devolve)
  /** remover anexo/foto: só quem anexou, a Gestão e as supervisões (o banco confere de novo) */
  // só quem enviou o anexo ou a Gestão; vendedor nunca apaga anexo (o banco confere igual)
  /** Apagar anexo: a Gestão em qualquer lugar; quem subiu, o próprio; e a supervisão de
   *  medidas nas fichas que são trabalho dela (medida e checklist) — foto errada ou repetida
   *  do medidor ela resolve na hora, sem passar pela Gestão. Sem a ficha em mãos, só as duas
   *  regras antigas valem: ninguém ganha permissão por falta de contexto. */
  const podeRemoverAnexo = (a: any, c?: any) => !!a && (ehGestao()
    || (!!a.criadoPor && a.criadoPor === currentUserId && !mySetores().includes("atendente_cliente"))
    || (mySetores().includes("medidas_supervisao") && !!c && (c.tipo === "medidas" || c.tipo === "checklist")));
  const podeVerValor = (c: Chamado) => ehGestao() || (c.atendenteId && c.atendenteId === currentUserId) || (c.consultorId && c.consultorId === currentUserId);
  const ehConsultorExterno = () => mySetores().includes("consultor_externo");
  const ehPosvenda = () => mySetores().includes("posvenda");
  const ehJuridico = () => mySetores().includes("juridico");
  const podeChecklist = () => ehGestao() || mySetores().includes("checklist");
  const podeVerPosvenda = () => ehGestao() || ehPosvenda() || ehJuridico();
  // cadastro de montadores e contas de pagamento: só a Gestão (Cadastros)
  const podeMontadores = () => ehGestao() || temAcesso("montagem"); // Gestão e quem cuida da montagem (ex.: Patrícia do controle)
  const responsaveisChecklist = () => state.usuarios.filter(u => (u.setores || []).includes("checklist"));
  const medidores = () => state.usuarios.filter(u => (u.setores || []).includes("medidas"));
  const nomeMontador = (id: string) => ((state.montadores || []).find(m => m.id === id) || ({} as any)).nome || "—";
  // edita a agenda da loja: Gestão, marketing, Suporte e quem tem a permissão avulsa (ex.: Camila no fim de semana)
  const podeEditarAgenda = () => ehGestao() || temMarketing() || mySetores().some((x: string) => x === "suporte_consultores" || x === "presenca") || !!(me() as any)?.editaAgenda;
  const podeMudarDataLoja = (c: Chamado) => !(c.venda && c.venda.status !== "cancelada") && (podeEditarAgenda() || (c.consultorId && c.consultorId === currentUserId) || (c.setorDestino === "atendente_cliente" && c.atendenteId === currentUserId));
  const podeMudarDataVisita = (c: Chamado) => ["marketing_supervisao", "consultor_externo"].includes(c.setorDestino) && (ehGestao() || temMarketing() || (!!c.consultorId && c.consultorId === currentUserId));
  // Dados do cliente (nome, CPF, telefone, e-mail, endereço). Toda alteração vai para o histórico.
  // Quem cadastrou a ficha corrige a DELA — era o caso de quem erra ao digitar e ficava sem saída.
  // Além disso, as equipes de marketing, checklist e medidas editam dentro do que enxergam.
  const podeEditarCliente = (c?: any) => ehGestao()
    || mySetores().some((s: string) => ["supervisao", "marketing_supervisao", "marketing_operadora", "checklist", "medidas", "medidas_supervisao"].includes(s))
    || !!(c && c.cadastradoPorId && c.cadastradoPorId === currentUserId);
  const ehProspeccao = (c: Chamado) => (c as any).origem === "prospeccao_consultor";
  // visível só para a Gestão; o banco também não manda a marca para os outros perfis (0406). Nas telas, use esta função.
  const verProspeccao = (c: Chamado) => ehGestao() && ehProspeccao(c);
  /** cadastrado por um consultor externo: não tem responsável do marketing para mostrar */
  const cadastroDeConsultor = (c: any) => {
    if (c.responsavelMkt) return false;
    const s = (getUser(c.cadastradoPorId) || ({} as any)).setores || [];
    return s.includes("consultor_externo") && !s.some((x: string) => ["marketing_operadora", "marketing_supervisao"].includes(x));
  };

  // gerente que negociou a venda (obrigatório no registro): Gerentes de Loja e Gestão
  const gerentesVenda = () => state.usuarios.filter(u => u.ativo && ["gerente_loja", "gestao", "proprietario"].some(s => (u.setores || []).includes(s)))
    .sort((a, b) => Number((b.setores || []).includes("gerente_loja")) - Number((a.setores || []).includes("gerente_loja")) || a.nome.localeCompare(b.nome));
  const consultores = () => state.usuarios.filter(u => u.ativo && u.somenteAtribuidos && (u.setores || []).includes("consultor_externo"));
  // ---------- agendamento na loja / vendedor ----------
  const ehDireto = (c: Chamado) => !!(TIPOS[c.tipo] && TIPOS[c.tipo].direto);
  // marketing (direto na loja): só precisa definir vendedor quando o cliente quer projeto pronto (ou pediram vendedor); o resto vai para a fila automática
  const precisaDefinirVendedor = (c: Chamado) => !ehDireto(c) || !!(c.tratativa && (c.tratativa.querProjeto === "sim" || c.tratativa.pedeVendedor));
  const origemLoja = (c: Chamado) => ehDireto(c) ? "marketing" : "externo";
  // cliente que vem (ou veio) à loja sem planta/fotos anexadas
  // "Em atendimento" só enquanto não há venda nem desfecho (venda registrada ou parecer final encerram o atendimento)
  const atendendoAgora = (c: any) => !!(c && c.tratativa && c.tratativa.emAtendimento) && !c.venda && !c.tratativa.atendimentoFim && ![...statusFinalCliente, "vendido_revisao", "orcamento", "sem_resposta", "em_obras", "standby", "em_analise"].includes(statusClienteDe(c));
  const semAnexo = (c: Chamado) => domMarketing(c) && !(c.tratativa && c.tratativa.importadoVisita) && !(c.anexos || []).length && !c.venda && !statusFinalCliente.includes(statusClienteDe(c))
    // cliente do consultor externo: só cobra anexo depois da VISITA REALIZADA (agendado ainda não tem planta/fotos)
    && (c.consultorId ? !!(c.tratativa && c.tratativa.realizada) : (!!c.dataLoja || !!(c.tratativa && c.tratativa.realizada)));
  // o cliente já veio (data/hora da loja passou) e o vendedor ainda não deu parecer depois disso
  function semParecer(c: Chamado) {
    if (!domMarketing(c) || c.setorDestino !== "atendente_cliente" || c.venda || !c.dataLoja) return false;
    if (statusFinalCliente.includes(statusClienteDe(c))) return false;
    const dl = parseData(c.dataLoja); if (dl > new Date()) return false;
    const t = c.tratativa || {};
    return !t.parecerEm || new Date(t.parecerEm) < dl;
  }
  const parecerCobrado = (c: Chamado) => !!(c.tratativa && c.tratativa.cobradoEm) && c.setorDestino === "atendente_cliente" && !c.venda && !statusFinalCliente.includes(statusClienteDe(c))
    && !(c.tratativa.parecerEm && new Date(c.tratativa.parecerEm) > new Date(c.tratativa.cobradoEm));
  // quem responde por definir o vendedor e cobrar parecer: Suporte = clientes dos consultores externos; Supervisão Marketing / Gerente de Loja = agendados pelo marketing
  // gerente de loja só (sem supervisão do marketing/suporte): app simplificado, sem as obrigações do marketing e dos consultores
  // operadora do marketing: não vê valores (comissão, bônus, a receber) — só o pagamento depois que a Supervisão aprova
  const ocultaValoresMkt = () => mySetores().includes("marketing_operadora") && !ehGestao() && !mySetores().some((x: string) => ["marketing_supervisao", "proprietario"].includes(x));
  const ehGerenteLoja = () => mySetores().includes("gerente_loja") && !ehGestao() && !mySetores().some((x: string) => ["marketing_supervisao", "suporte_consultores", "proprietario"].includes(x));
  const souRespLoja = (c: Chamado) => (mySetores().includes("suporte_consultores") && !ehDireto(c)) || (temMarketing() && ehDireto(c) && !ehGerenteLoja());
  // quem entra na agenda (definir vendedor, fila, chamar): sem os que estão "fora da agenda" (ex.: freelance)
  const cienteDe = (c: Chamado, sc: string) => !!(c.tratativa && c.tratativa["ciente_" + sc] && c.tratativa["ciente_" + sc][currentUserId]);
  // alguém da coordenação (Bruno, Haisla…) já marcou "Estou ciente": sai das listas de ação e fica só no status do cliente
  const alguemCiente = (c: Chamado, sc: string) => !!(c.tratativa && c.tratativa["ciente_" + sc] && Object.keys(c.tratativa["ciente_" + sc]).length);
  const cancelouSemCiente = (c: Chamado) => statusClienteDe(c) === "visita_cancelada" && !alguemCiente(c, "visita_cancelada");
  const vendAgenda = () => projetistas().filter((u: any) => u.naAgenda !== false);
  const folgaDia = (uid: string, dia: string) => folgaEm(getUser(uid), dia, (state.vendedorDias || {})[uid]);
  // todos com a função de vendedor — inclusive quem é de outro setor e faz freelance (ex.: Sônia da assistência)
  const projetistas = () => state.usuarios.filter(u => u.ativo && (u.setores || []).includes("atendente_cliente")).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  /** Disponibilidade do vendedor para atender um cliente na loja num horário (folga, turno, almoço e outro cliente a menos de 2h) */
  const dispVendedor = (uid: string, quando: string | null | undefined, exceto?: Chamado | null): string[] => {
    const u: any = getUser(uid); if (!u || !quando) return [];
    const d = new Date(quando); if (isNaN(d.getTime())) return [];
    const mot: string[] = []; const m = d.getHours() * 60 + d.getMinutes();
    const fe = feriasEm(u, isoLocal(d)); if (fe) mot.push("🏖 " + fe);
    if (folgaEm(u, isoLocal(d), (state.vendedorDias || {})[uid])) mot.push("folga (" + DIAS_SEMANA[d.getDay()] + ")");
    const tu = TURNOS[u.turno || ""];
    if (fimDeSemana(d)) { if (m < 540) mot.push("só entra às 9:00"); else if (m >= 1080) mot.push("sai às 18:00"); }
    else if (tu) {
      if (m < tu.entra) mot.push("só entra às " + hhmm(tu.entra));
      else if (m >= tu.almoco[0] && m < tu.almoco[1]) mot.push("no almoço (" + hhmm(tu.almoco[0]) + "–" + hhmm(tu.almoco[1]) + ")");
    }
    if (exceto && exceto.tratativa && exceto.tratativa.querProjeto === "sim" && u.fazProjeto === false) mot.push("não faz projeto (cliente quer projeto)");
    const outros = state.chamados.filter((x: any) => x.atendenteId === uid && x.dataLoja && (!exceto || x.id !== exceto.id) && x.setorDestino === "atendente_cliente" && !x.venda && !statusFinalCliente.includes(statusClienteDe(x)));
    for (const x of outros) { const dx = new Date(x.dataLoja as string); const dif = Math.abs(dx.getTime() - d.getTime()) / 60000; if (dif < 120) mot.push("já tem " + x.cliente + " às " + hhmm(dx.getHours() * 60 + dx.getMinutes())); }
    return mot;
  };

  // ---------- medidas (venda → medidas → checklist) ----------
  // Proprietário: vê e pode tudo (como a Gestão), mas sem tarefas pessoais
  const ehProprietario = () => mySetores().includes("proprietario");
  // Supervisão do call center (Salete): vê só o call center — nada do marketing nem das ações da Gestão
  const soCallCenter = () => mySetores().includes("supervisao") && !ehGestao() && !temMarketing();
  // ação registrada no histórico por alguém da Gestão/dono ou do marketing (escondida de quem é só call center)
  const acaoDeFora = (quem: string) => { const u = state.usuarios.find(x => x.nome === quem); return !!u && (u.setores || []).some((x: string) => x === "gestao" || x === "proprietario" || MARKETING_SETORES.includes(x)); };
  const ehMedidor = () => mySetores().includes("medidas") && !!me()?.somenteAtribuidos;
  // Encontrar vendas (Exact × Minha Visita): por enquanto só o Bruno
  const podeEncontrarVendas = () => temAcesso("encontrar_vendas"); // vem da função (Gestão)
  // aprovar venda, reembolso e fechamento: só o setor Gestão. Dono vê tudo, mas não aprova (o banco confere)
  const podeAprovar = () => ehGestao() && (mySetores().includes("gestao") || !ehProprietario());
  // 🏷 Consulta de produto: por enquanto só o Bruno (teste)
  // cadastro de usuários: Gestão, e o TI (setor TI e cadastro de produtos) sem poder dar/mexer em setores restritos
  const podeUsuarios = () => ehGestao() || mySetores().includes("produtos");
  const setorRestrito = (id: string) => { const s: any = getSetor(id); return ["proprietario", "financeiro", "controle", "rh", "fretes_escritorio"].includes(id) || !!(s && s.liberacoes && (s.liberacoes.admin || s.liberacoes.verTudo || s.liberacoes.verMarketing)); };
  const podeMexerUsuario = (u: any) => ehGestao() || (podeUsuarios() && (!u || (u.id !== currentUserId && !(u.setores || []).some(setorRestrito))));
  // O que cada função abre fica em setor_acessos (Administração → Setores); exceção por pessoa, no cadastro do usuário.
  const podeConsultaProduto = () => temAcesso("consulta_produto"); // vem da função: cadastro → Setores
  // editar/importar/excluir/tirar de venda: só Gestão e TI; liberar o mostruário: também os gerentes da loja. Vendedor só consulta.
  // 🧾 pré-pedido: todos os vendedores e gerentes da loja (e a Gestão)
  // 🤝 negociação do pré-pedido: gerentes da loja, proprietários e Gestão
  const podeNegociacao = () => ehGestao() || ["gerente_loja", "proprietario"].some(x => mySetores().includes(x));
  const podePrePedido = () => ehGestao() || ["atendente_cliente", "gerente_loja"].some(x => mySetores().includes(x));
  const podeEditarProduto = () => ehGestao() || mySetores().includes("produtos");
  const podeLiberarMostruario = () => podeEditarProduto() || mySetores().includes("gerente_loja");
  const ehSupMedidas = () => ehGestao() || mySetores().includes("medidas_supervisao");
  const etapaMedida = (c: Chamado) => (c.tratativa && c.tratativa.medida && c.tratativa.medida.etapa) || (c.status === "concluida" ? "liberada" : "validar");
  const quemMede = () => ({
    medidores: state.usuarios.filter(u => u.ativo && (u.setores || []).includes("medidas") && !(u.setores || []).includes("medidas_supervisao")),
    consultores: state.usuarios.filter(u => u.ativo && (u.setores || []).includes("consultor_externo")),
  });
  const medidasDe = (uid: string) => state.chamados.filter(c => c.tipo === "medidas" && c.medidorId === uid);
  const reembolsosDe = (uid: string) => (state.reembolsos || []).filter(r => r.usuarioId === uid);

  // financeiro
  const cfg = () => state.config || { comissaoPct: 1.5, pagamentoVisita: 40 };
  // Regra de 02/12/2026: visita realizada paga com ou sem loja agendada, a partir do ciclo de dezembro (antes disso vale a regra antiga)
  const VISITA_SEM_LOJA_DESDE = "2026-11-29";
  // 30/12/2026: dezembro dos medidores (Gilberto e César) fechou com as medidas até 29/12 (nº oficial do ciclo 2026-12).
  // As medidas de 29/12 já foram pagas lá — não entram de novo num período que começa em 29/12 ou depois.
  const MEDIDA_PAGA_ANTES: Record<string, string[]> = { "2026-12-29": ["74387778-b620-46a7-af5b-69ac35a93896", "e630d91e-b959-428e-9211-8e28901d7f59"] };
  const jaPagaNoCicloAnterior = (uid: string, quando: any, de: string) => {
    const dia = (() => { const d = new Date(quando); return isNaN(+d) ? String(quando).slice(0, 10) : new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10); })();
    return !!MEDIDA_PAGA_ANTES[dia]?.includes(uid) && !!de && String(de).slice(0, 10) >= dia;
  };
  const visitasPagas = (consultorId: string) => state.chamados.filter(c => c.consultorId === consultorId && c.tratativa && c.tratativa.realizada && (c.dataLoja || String(c.dataVisita || "").slice(0, 10) >= VISITA_SEM_LOJA_DESDE));
  const vendasComComissao = (consultorId: string) => state.chamados.filter(c => c.consultorId === consultorId && vendaContaComissao(c.venda));
  function dentroPeriodo(dataStr: any, de: string, ate: string) {
    if (!dataStr) return false;
    const d = parseData(dataStr);
    if (de && d < new Date(de + "T00:00:00")) return false;
    if (ate && d > new Date(ate + "T23:59:59")) return false;
    return true;
  }
  /** ciclo (aaaa-mm) a que o período corresponde, para usar o nº oficial de visitas:
   *  o próprio ciclo 29 → 28, ou o mês do calendário fechado (do dia 1º até pelo menos o dia 28). */
  function cicloDoPeriodo(de: string, ate: string): string | null {
    if (!de || !ate) return null;
    const a = ate.slice(0, 10), d = de.slice(0, 10), ym = a.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const ini = new Date(Date.UTC(y, m - 2, 28)); ini.setUTCDate(ini.getUTCDate() + 1);
    if (a === ym + "-28" && d === ini.toISOString().slice(0, 10)) return ym;               // ciclo exato
    if (d === ym + "-01" && a >= ym + "-28") return ym;                                     // mês do calendário fechado
    return null;
  }
  /** linhas do nº oficial de visitas do período (vazio se o período não é um ciclo/mês fechado ou se ainda não foi lançado) */
  const oficiaisPeriodo = (de: string, ate: string) => { const ym = cicloDoPeriodo(de, ate); return ym ? (state.visitasCiclo || []).filter(x => x.ciclo === ym) : []; };
  /** nº oficial de visitas do ciclo (lançado pela Gestão) para a pessoa, quando o período é um ciclo ou mês fechado */
  function visitasOficiais(uid: string, de: string, ate: string): { ciclo: string; visitas: number; papel: string } | null {
    const v = oficiaisPeriodo(de, ate).find(x => x.usuarioId === uid);
    return v ? { ciclo: v.ciclo, visitas: v.visitas, papel: v.papel } : null;
  }
  /** total de visitas pagas no período: nº oficial de quem tem lançamento + contagem do 360 de quem não tem (+ quem não tem usuário) */
  function totalVisitasPeriodo(de: string, ate: string, contar: (uid: string) => number, uids: string[], papel: "consultor" | "medidor") {
    const of = oficiaisPeriodo(de, ate).filter(x => (papel === "medidor") === (x.papel === "medidor"));
    const comUser = uids.reduce((s, id) => { const o = of.find(x => x.usuarioId === id); return s + (o ? o.visitas : contar(id)); }, 0);
    const semUser = of.filter(x => !x.usuarioId || !uids.includes(x.usuarioId)).reduce((s, x) => s + x.visitas, 0);
    return { total: comUser + semUser, oficial: of.length > 0 };
  }
  function extratoConsultor(consultorId: string, de: string, ate: string) {
    // visita paga no mês em que foi feita (data da visita); sem data da visita, vale a data na loja
    const visitas = visitasPagas(consultorId).filter(c => dentroPeriodo(c.dataVisita || c.dataLoja, de, ate) || (!de && !ate));
    const oficial = visitasOficiais(consultorId, de, ate);
    // comissão pelos pagamentos: entrada na data da venda, promissórias na data em que foram pagas
    const meusVend = state.chamados.filter(c => c.consultorId === consultorId && c.venda);
    // vendas lançadas só para a Gestão conferir (temp) não geram comissão
    const pagamentos = meusVend.flatMap(c => pagamentosVenda(c.venda).filter(p => !p.temp).map(p => ({ ...p, c }))).filter(p => dentroPeriodo(p.data, de, ate) || (!de && !ate));
    const vendas = meusVend.filter(c => pagamentos.some(p => p.c === c));
    // ---------- encaixe com a tela "Vendas dos consultores" ----------
    // Lá o número é o VALOR VENDIDO (de face): a promissória entra pelo valor cheio assinado.
    // Aqui o número é a BASE DO PAGAMENTO: só o que entrou em dinheiro no período — venda à
    // vista + parcela de promissória efetivamente paga. Os dois estão certos e medem coisas
    // diferentes; estas linhas existem para a Gestão ver a ponte entre um e outro:
    //   valor vendido − promissórias (face) + pagamentos de promissória = base do pagamento
    const faceItens = meusVend.flatMap(c => numerosVenda(c.venda)
      .filter((i: any) => i.status !== "registrada" && !i.temp)
      .map((i: any) => ({ i, c, data: competenciaItem(i.dataVenda, i.decididoEm, i.registradoEm) })))
      .filter(x => dentroPeriodo(x.data, de, ate) || (!de && !ate));
    const totalFace = faceItens.reduce((s, x) => s + (Number(x.i.valor) || 0), 0);
    const numsPagos = new Set(meusVend.flatMap(c => itensVenda(c.venda)
      .filter((i: any) => i.tipo === "pagamento" && i.status === "efetivada").map((i: any) => String(i.numero))));
    const promFace = faceItens.filter(x => x.i.tipo === "promissoria");
    const promAberta = promFace.filter(x => !numsPagos.has(String(x.i.numero)));
    const totalPromFace = promFace.reduce((s, x) => s + (Number(x.i.valor) || 0), 0);
    const totalPromAberta = promAberta.reduce((s, x) => s + (Number(x.i.valor) || 0), 0);
    const totalPagtoProm = pagamentos.filter((p: any) => p.tipo === "promissoria").reduce((s, p: any) => s + p.valor, 0);
    const { pagamentoVisita, comissaoPct: pct } = cfg();
    // ciclo com nº oficial lançado pela Gestão: o pagamento das visitas usa esse nº (consultor → visitas; medidor → medidas)
    const qtdVisitas = oficial && oficial.papel !== "medidor" ? oficial.visitas : visitas.length;
    const pagamentoVisitas = qtdVisitas * pagamentoVisita;
    const totalVendido = pagamentos.reduce((s, p) => s + p.valor, 0);
    // comissão futura: promissórias ainda em aberto dos clientes deste consultor
    const pendentes = meusVend.filter(c => !["cancelada", "registrada"].includes(c.venda.status) && valorPendente(c.venda) > 0);
    const comissaoFutura = pendentes.reduce((s, c) => s + valorPendente(c.venda), 0) * (pct / 100);
    const comissao = totalVendido * (pct / 100);
    // medidas feitas (R$ por visita, sem comissão) e reembolsos aprovados
    const medidas = medidasDe(consultorId).filter(c => c.tratativa && c.tratativa.medida && c.tratativa.medida.realizadaEm && (!c.tratativa.medida.semPagamento || String(c.tratativa.medida.realizadaEm).slice(0, 10) >= VISITA_SEM_LOJA_DESDE) && (dentroPeriodo(c.tratativa.medida.realizadaEm, de, ate) || (!de && !ate))
      && !jaPagaNoCicloAnterior(consultorId, c.tratativa.medida.realizadaEm, de));
    // nº oficial do consultor já soma as medidas que ele fez (a Gestão lança tudo junto) → não paga medida à parte
    const qtdMedidas = oficial ? (oficial.papel === "medidor" ? oficial.visitas : 0) : medidas.length;
    const pagamentoMedidas = qtdMedidas * pagamentoVisita;
    const reembolsos = reembolsosDe(consultorId).filter(r => r.status === "aprovado" && (dentroPeriodo(r.data, de, ate) || (!de && !ate)));
    const totalReembolsos = reembolsos.reduce((s, r) => s + r.valor, 0);
    // auxílio fixo (consultor e medidor): um por mês, pago no dia 15 — conta quando o dia 15 cai dentro do período
    const u = state.usuarios.find(x => x.id === consultorId);
    // quem também é supervisão de medidas (gestão) não recebe auxílio de campo
    const temAux = !!u && !(u.setores || []).includes("medidas_supervisao") && (u.setores || []).some((x: string) => x === "consultor_externo" || x === "medidas");
    const cf: any = cfg(); const valAux = cf.auxilioFixo != null ? cf.auxilioFixo : 1500, diaAux = cf.diaAuxilio || 15;
    const datasAux: string[] = [];
    if (temAux && de && ate) {
      for (let d = new Date(de.slice(0, 7) + "-01T12:00"); isoLocal(d).slice(0, 7) <= ate.slice(0, 7); d.setMonth(d.getMonth() + 1)) {
        const dia = isoLocal(d).slice(0, 8) + String(diaAux).padStart(2, "0");
        if (dia >= de && dia <= ate.slice(0, 10)) datasAux.push(dia);
        if (datasAux.length > 24) break;
      }
    }
    const auxilio = datasAux.length * valAux;
    // complemento: visitas/medidas do ciclo anterior que não entraram no pagamento dele; só quando o período é o ciclo inteiro de destino e já foi publicado
    const ymDest = de && ate ? cicloDe(ate) : "";
    const comps = ymDest && de === cicloDoMes(ymDest)[0] ? (state.complementos || []).filter(x => x.usuarioId === consultorId && x.cicloDestino === ymDest && (x.publicado || ehGestao())) : [];
    const complRascunho = comps.some(x => !x.publicado);
    const complemento = comps.reduce((t, x) => t + x.valor, 0), complVisitas = comps.reduce((t, x) => t + x.qtdVisitas, 0), complMedidas = comps.reduce((t, x) => t + x.qtdMedidas, 0), complOrigem = comps[0]?.cicloOrigem || "";
    return { visitas, vendas, pagamentos, pendentes, comissaoFutura, pagamentoVisitas, totalVendido, comissao, medidas, pagamentoMedidas, reembolsos, totalReembolsos,
      qtdVisitas, qtdMedidas, oficial,
      totalFace, qtdFace: faceItens.length, totalPromFace, totalPromAberta, qtdPromAberta: promAberta.length, totalPagtoProm, qtdPagtoProm: pagamentos.filter((p: any) => p.tipo === "promissoria").length,
      auxilio, datasAuxilio: datasAux, valorAuxilio: valAux, complemento, complVisitas, complMedidas, complOrigem, complRascunho, total: pagamentoVisitas + comissao + pagamentoMedidas + totalReembolsos + auxilio + complemento };
  }

  // ---------- funil do marketing: visita → loja → venda ----------
  // período pela data da visita (ou do cadastro, se não houver); agendamento direto pela data na loja
  // venda importada de planilha não é visita (as visitas sobem separadas)
  const soVenda = new WeakSet<object>(), vendaFora = new WeakSet<object>();
  const perVenda = new WeakMap<object, { de: string; ate: string }>(); // período em que o valor vendido é contado
  const ehImportado = (c: Chamado) => !!(c.tratativa && c.tratativa.importado);
  // importados sem visita no mês: vendas da planilha sem visita e agendamentos na loja cuja visita foi no mês anterior
  const vendaSemVisita = (c: Chamado) => !!(c.tratativa && ((c.tratativa.importado && !c.tratativa.realizada) || c.tratativa.semVisita));
  const visitaFeita = (c: Chamado) => !vendaSemVisita(c) && !!((c.tratativa && c.tratativa.realizada) || c.dataLoja || c.venda);
  // atividade do consultor externo (independe da aprovação do pagamento): a visitar, atrasadas, visitadas, vieram na loja, agendados na loja
  function atividadeConsultor(uid: string, de: string, ate: string) {
    const agora = new Date(); const hojeD = hojeISO();
    const meus = state.chamados.filter(c => c.consultorId === uid && TIPOS[c.tipo] && TIPOS[c.tipo].presale && !(c.tratativa && (c.tratativa.importadoVisita || c.tratativa.visitaImportada)));
    const feita = (c: Chamado) => !!(c.tratativa && c.tratativa.realizada);
    const cancelado = (c: Chamado) => ["visita_cancelada", "loja_cancelada", "nao_vai_comprar"].includes(statusClienteDe(c) as string);
    const pendVis = meus.filter(c => c.setorDestino === "consultor_externo" && !feita(c) && !cancelado(c));
    const aVisitar = pendVis.filter(c => !c.dataVisita || String(c.dataVisita).slice(0, 10) >= hojeD).sort((a, b) => String(a.dataVisita || "9").localeCompare(String(b.dataVisita || "9")));
    const atrasadas = pendVis.filter(c => c.dataVisita && String(c.dataVisita).slice(0, 10) < hojeD && !["standby", "em_obras"].includes(statusClienteDe(c) as string)).sort((a, b) => String(a.dataVisita).localeCompare(String(b.dataVisita)));
    // visitado: visita marcada como realizada OU o cliente já veio à loja / comprou (a visita aconteceu)
    const visitadas = meus.filter(c => (feita(c) || compareceu(c)) && (dentroPeriodo(c.dataVisita || c.dataLoja || c.criadoEm, de, ate) || (!de && !ate))).sort((a, b) => String(b.dataVisita || b.dataLoja || "").localeCompare(String(a.dataVisita || a.dataLoja || "")));
    const vieram = meus.filter(c => c.dataLoja && new Date(c.dataLoja) <= agora && compareceu(c) && (dentroPeriodo(c.dataLoja, de, ate) || (!de && !ate))).sort((a, b) => String(b.dataLoja).localeCompare(String(a.dataLoja)));
    const naLoja = meus.filter(c => c.dataLoja && new Date(c.dataLoja) > agora && !c.venda && !cancelado(c)).sort((a, b) => String(a.dataLoja).localeCompare(String(b.dataLoja)));
    const faltaLoja = meus.filter(c => feita(c) && !c.dataLoja && !c.venda && !cancelado(c) && !String(statusClienteDe(c)).startsWith("vendido"));
    return { aVisitar, atrasadas, visitadas, vieram, naLoja, faltaLoja };
  }
  const compareceu = (c: Chamado) => !!c.venda || ["orcamento", "sem_resposta", "reprovado", "nao_vai_comprar", "atendido"].includes(statusClienteDe(c));
  function funil(lista: Chamado[]) {
    const pct = cfg().comissaoPct;
    const L = lista.filter(c => !vendaSemVisita(c) && !soVenda.has(c)); // visitas/clientes: sem vendas sem visita e sem quem só comprou no período
    const LV = lista.filter(c => !vendaFora.has(c)); // vendas: só as do período
    const realizadas = L.filter(visitaFeita), agendadas = L.filter(c => !!c.dataLoja);
    const vieram = L.filter(compareceu), faltaram = L.filter(c => statusClienteDe(c) === "nao_compareceu");
    const vendas = LV.filter(c => vendaContaVolume(c.venda)), aConfirmar = LV.filter(c => c.venda && temPendenteGestao(c.venda));
    // valor: cada nº conta no mês em que foi efetivado (promissória paga conta no mês do pagamento)
    const pagsPer = (c: Chamado) => { const p = perVenda.get(c); return p ? pagamentosNoPeriodo(c.venda, p.de, p.ate) : pagamentosVenda(c.venda); };
    const valor = vendas.reduce((s, c) => s + (perVenda.has(c) || Array.isArray(c.venda.itens) ? pagsPer(c).reduce((x, p) => x + p.valor, 0) : parseMoeda(c.venda.valor)), 0);
    const comissao = LV.flatMap(pagsPer).reduce((s, p) => s + p.valor, 0) * pct / 100;
    // promissórias em aberto dos clientes do período (valor ainda a receber — comissão futura)
    const emPromissoria = LV.filter(c => c.venda && c.venda.status !== "cancelada" && valorPendente(c.venda) > 0);
    const valorPromissoria = emPromissoria.reduce((s, c) => s + valorPendente(c.venda), 0);
    const pendentes = lista.filter(c => c.setorDestino === "consultor_externo" && !(c.tratativa && c.tratativa.realizada));
    const taxa = (a: number, b: number) => b ? Math.round(a / b * 100) : null;
    return { total: L.length, realizadas: realizadas.length, agendadas: agendadas.length, vieram: vieram.length, faltaram: faltaram.length,
      vendas: vendas.length, aConfirmar: aConfirmar.length, valor, comissao, pendentes: pendentes.length,
      emPromissoria: emPromissoria.length, valorPromissoria, listaPromissoria: emPromissoria,
      pPresenca: taxa(vieram.length, realizadas.length), pVisitaVenda: taxa(vendas.length, realizadas.length), pLojaVenda: taxa(vendas.length, vieram.length) };
  }
  const ancoraVisita = (c: Chamado) => c.dataVisita || c.criadoEm;
  // clientes do consultor no período: visitas pela data da visita; vendas pelo mês de competência (aprovação).
  // Quem foi visitado em outro período mas comprou neste entra só como venda; quem comprou fora do período não conta a venda aqui.
  const clientesConsultor = (uid: string, de: string, ate: string) => {
    const todos = !de && !ate;
    return state.chamados.filter(c => {
      if (!(domMarketing(c) && !ehDireto(c) && c.consultorId === uid)) return false;
      const visNoPer = todos || dentroPeriodo(ancoraVisita(c), de, ate);
      const vendaNoPer = !!c.venda && (todos || (vendaContaVolume(c.venda) ? pagamentosNoPeriodo(c.venda, de, ate).length > 0 : dentroPeriodo(c.venda.dataVenda || c.venda.quando, de, ate)));
      if (todos) perVenda.delete(c); else perVenda.set(c, { de, ate });
      if (!visNoPer && !vendaNoPer) return false;
      if (visNoPer) soVenda.delete(c); else soVenda.add(c);
      if (c.venda && !vendaNoPer) vendaFora.add(c); else vendaFora.delete(c);
      return true;
    });
  };
  const funilConsultor = (uid: string, de: string, ate: string) => funil(clientesConsultor(uid, de, ate));

  // ---------- prioridade única por chamado (cada chamado cai em UMA faixa, sem duplicidade) ----------
  // call center: crítico (+24h vencido) > atrasado (vencido até 24h) > urgente (marcado, ainda no prazo) > perto (vence em 24h) > ok > respondida > concluída
  function prioridade(c: Chamado): string {
    if (domMarketing(c)) {
      const sc = statusClienteDe(c);
      if (statusFinalCliente.includes(sc)) return "concluida";
      return clienteCriticoInatividade(c) ? "critico" : "ok";
    }
    const sp = situacaoPrazo(c); // critico | atrasado | perto | ok | respondida | concluida
    if (sp === "critico" || sp === "atrasado" || sp === "respondida" || sp === "informar" || sp === "concluida") return sp;
    if (c.urgente) return "urgente";
    return sp;
  }
  const RANK: Record<string, number> = { critico: 0, atrasado: 1, urgente: 2, informar: 3, perto: 4, ok: 5, respondida: 6, concluida: 7 };
  const emAberto = (c: Chamado) => prioridade(c) !== "concluida";
  function ordenar(arr: Chamado[]) {
    if (ehConsultorExterno() && !ehGestao()) {
      return arr.sort((a, b) => {
        const fa = a.status === "concluida" ? 1 : 0, fb = b.status === "concluida" ? 1 : 0;
        if (fa !== fb) return fa - fb;
        const da = a.dataVisita ? +parseData(a.dataVisita) : Infinity, db = b.dataVisita ? +parseData(b.dataVisita) : Infinity;
        if (da !== db) return da - db;
        return +new Date(a.criadoEm) - +new Date(b.criadoEm);
      });
    }
    const ger = (c: Chamado) => !!(c.tratativa && (c.tratativa as any).porGerencia) && prioridade(c) !== "concluida" && prioridade(c) !== "respondida" ? 0 : 1;
    return arr.sort((a, b) => {
      const ga = ger(a), gb = ger(b);
      if (ga !== gb) return ga - gb; // solicitado pela gerência: sempre no topo enquanto aberto
      const pa = RANK[prioridade(a)], pb = RANK[prioridade(b)];
      if (pa !== pb) return pa - pb;
      if (pa === RANK.concluida) return +new Date(b.criadoEm) - +new Date(a.criadoEm); // encerrados: mais recentes primeiro
      if (domMarketing(a) && domMarketing(b)) return +ultimaAtividade(a) - +ultimaAtividade(b); // mais tempo parado primeiro
      const sa = +new Date(a.slaResposta || a.criadoEm), sb = +new Date(b.slaResposta || b.criadoEm);
      if (sa !== sb) return sa - sb; // prazo que vence antes primeiro
      return +new Date(a.criadoEm) - +new Date(b.criadoEm);
    });
  }

  // mensagens de WhatsApp
  function msgWhats(c: Chamado) {
    const rep = getRep(c), u = me(); const L: string[] = [];
    L.push(`Olá${rep ? ", " + rep.nome : ""}! Aqui é ${u ? u.nome : ""} da Aliança Móveis.`); L.push("");
    L.push("Preciso de um retorno sobre este pedido:");
    L.push(`• Cliente: ${c.cliente}${c.clienteDoc ? " (" + c.clienteDoc + ")" : ""}`); L.push(`• Produto: ${c.produto}`); L.push(`• Pedido de venda: ${c.pedido}`);
    if (c.pedidoFabrica) L.push(`• Nosso pedido na fábrica: ${c.pedidoFabrica}`);
    if (c.prazoTatico) L.push(`• Prazo previsto (Tático): ${fmtDate(c.prazoTatico)}`);
    L.push(""); L.push(`Assunto (${tipoNome(c.tipo)}): ${c.motivo}`); L.push(""); L.push("Poderia nos passar uma previsão atualizada? Obrigado!");
    return L.join("\n");
  }
  function waLink(c: Chamado) { const rep = getRep(c); if (!rep) return ""; const n = sanitizeWhats(rep.whats); return n ? waTexto(n, msgWhats(c)) : ""; }
  const dh = (v: any) => fmtDiaHora(v).replace(", ", " às ");
  // nome do cliente como se fala (RAMON → Ramon)
  const nomeCli = (n: string) => { const p = String(n || "").trim().split(/\s+/)[0] || ""; return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ""; };
  const endCli = (c: Chamado) => enderecoSemTelefone(c.endereco || "");
  // dia da semana + data + hora ("quinta, 22/10 às 14h")
  const diaHoraCli = (v: any) => { const d = parseData(v); const ds = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][d.getDay()];
    const hh = d.getHours(), mm = d.getMinutes(); return ds + ", " + String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + " às " + hh + "h" + (mm ? String(mm).padStart(2, "0") : ""); };
  // consultor externo: 1ª mensagem ao cliente do marketing — confirma que está tudo certo e pede um "sim"
  function msgWhatsConsultor(c: Chamado) {
    const u = me(); const L: string[] = [];
    const nome = nomeCli(c.cliente), proj = c.produto ? " do seu projeto de " + String(c.produto).trim().toLowerCase() : " do seu projeto";
    L.push(`Olá${nome ? ", " + nome : ""}! Tudo bem?`); L.push("");
    L.push(`Meu nome é ${nomeNatural(u ? u.nome : "")}, sou da equipe de consultores da Aliança Móveis. Está tudo certo para a nossa visita${proj}!`); L.push("");
    if (c.dataVisita) L.push(`*Data:* ${diaHoraCli(c.dataVisita)}`);
    const e = endCli(c);
    if (e) {
      L.push(`*Endereço:* ${e}`); L.push("");
      L.push("Pode me confirmar se o endereço está correto, com o bairro e a cidade? Se tiver complemento ou ponto de referência, me avise também.");
    } else { if (c.dataVisita) L.push(""); L.push("Pode me passar o endereço completo da visita, com rua, número, bairro e cidade?"); }
    L.push("");
    L.push("Na visita, vou conhecer os ambientes, tirar as medidas e entender o que você imagina para o projeto. Se tiver fotos, plantas ou referências de que gostou, pode separar que ajuda bastante."); L.push("");
    L.push(c.dataVisita ? "Posso confirmar a nossa visita?" : "Qual o melhor dia e horário para eu passar aí?");
    return L.join("\n");
  }
  // Setor de Medidas: ordem de medição direcionada ao consultor/medidor — sem horário: o cliente diz o melhor dia
  function msgWhatsMedida(c: Chamado) {
    const u = me(); const L: string[] = [];
    const nome = nomeCli(c.cliente);
    L.push(`Olá${nome ? ", " + nome : ""}! Tudo bem?`); L.push("");
    L.push(`Meu nome é ${nomeNatural(u ? u.nome : "")}, sou da equipe de consultores da Aliança Móveis e estarei com você na visita de medição técnica dos seus móveis.`); L.push("");
    const e = endCli(c);
    if (e) { L.push(`*Endereço:* ${e}`); L.push("Pode me confirmar se está certo, com o bairro e a cidade? Se tiver complemento (apto, bloco, casa dos fundos) ou um ponto de referência, me avise também."); }
    else L.push("Pode me passar o endereço completo, com rua, número, bairro e cidade?");
    // com data marcada: propõe o dia/horário e deixa o cliente ajustar; sem data: pergunta o melhor dia
    const dm = String(c.dataMedida || "").replace(" ", "T");
    if (dm.length >= 16) {
      const dia = dm.slice(0, 10), hj = hojeISO(), am = isoLocal(new Date(Date.now() + 864e5)).slice(0, 10);
      const DS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
      const quando = dia === hj ? "hoje" : dia === am ? "amanhã" : DS[parseData(dia + "T12:00").getDay()] + " (" + dia.slice(8, 10) + "/" + dia.slice(5, 7) + ")";
      const hh = Number(dm.slice(11, 13)), mm = dm.slice(14, 16);
      L.push(""); L.push(`*Horário:* consigo passar ${quando} às ${hh}h${mm !== "00" ? mm : ""}. Caso não seja possível, me avise outro dia ou horário que ajusto na minha rota.`); L.push("");
    } else { L.push(""); L.push("Qual o melhor dia e horário para fazermos a medição?"); L.push(""); }
    const amb = String(c.produto || "").split(/\s*(?:,|;|\+|\/|\s+e\s+)\s*/i).map(x => x.trim()).filter(Boolean).map(x => x.charAt(0).toUpperCase() + x.slice(1));
    if (amb.length) { L.push(`Nesta visita, iremos medir ${amb.length} ambiente${amb.length === 1 ? "" : "s"}, ${amb.length === 1 ? "sendo ele" : "sendo eles"}:`); amb.forEach(a => L.push("• " + a)); }
    else L.push("Nesta visita, iremos medir os ambientes do seu projeto.");
    L.push(""); L.push("Peço, se possível, que os ambientes estejam livres e acessíveis para uma medição tranquila."); L.push("");
    L.push("*Importante:* caso o imóvel ainda esteja em obra (piso, gesso ou revestimentos pendentes), me avise a previsão de término para evitarmos interferências na fabricação."); L.push("");
    L.push("Fico no aguardo para agendarmos!");
    return L.join("\n");
  }
  function msgWhatsProjetista(c: Chamado) {
    const u = me(); const L: string[] = [];
    L.push(`Olá, ${primeiroNome(c.cliente)}! Sou ${nomeNatural(u ? u.nome : "")}, vendedor(a) da Aliança Móveis.`); L.push("");
    const dl = c.dataLoja ? dh(c.dataLoja) : null;
    if (dl) L.push(`Já está tudo certo para o nosso atendimento no dia ${dl}, aqui na loja.`); else L.push("Já está tudo certo para o seu atendimento aqui na loja.");
    L.push(""); L.push("Ao chegar na loja, pode procurar por mim."); L.push(""); L.push("Te aguardo!");
    return L.join("\n");
  }
  function msgWhatsGenerica(c: Chamado) {
    const u = me(); const L: string[] = [];
    L.push(`Olá, ${primeiroNome(c.cliente)}! Aqui é ${u ? nomeNatural(u.nome) : ""}, da Aliança Móveis.`); L.push("");
    L.push(`Estou entrando em contato sobre o seu interesse${c.produto ? " em " + c.produto : " em nossos móveis planejados"}.`); L.push(""); L.push("Podemos conversar?");
    return L.join("\n");
  }
  function msgWhatsSuporte(c: Chamado) {
    const u = me(); const L: string[] = [];
    const consultor = c.consultorId ? getUser(c.consultorId) : null, projetista = c.atendenteId ? getUser(c.atendenteId) : null;
    L.push(`Oi, ${primeiroNome(c.cliente)}! Aqui é ${nomeNatural(u ? u.nome : "")}, da Aliança Móveis.`); L.push("");
    L.push(consultor ? `${nomeNatural(consultor.nome)} já me passou aqui as informações do seu projeto${c.produto ? " de " + c.produto : ""}.` : `Já recebi aqui as informações do seu projeto${c.produto ? " de " + c.produto : ""}.`);
    if (projetista) L.push(`Estou te confirmando: ${nomeNatural(projetista.nome)} vai te atender pessoalmente.`);
    const dl = c.dataLoja ? dh(c.dataLoja) : null;
    if (dl) L.push(`Te aguardamos no dia ${dl}, aqui na loja.`);
    L.push(""); L.push("Já está tudo encaminhado e será um prazer te atender! Qualquer dúvida, pode me chamar por aqui.");
    return L.join("\n");
  }
  // tel: qual dos telefones do cliente (sem informar, o primeiro)
  function waLinkCliente(c: Chamado, tel?: string) {
    const n = sanitizeWhats(tel || c.telefone); if (!n) return "";
    const u = me();
    const souProjetista = u && c.atendenteId === u.id, souConsultor = u && c.consultorId === u.id;
    const souSuporte = u && (u.setores || []).includes("suporte_consultores");
    // depois que o contato já foi feito (consultor: "Contato realizado" · vendedor: "Já estou em contato"), abre a conversa sem texto pronto
    const t: any = (c as any).tratativa || {};
    if ((souConsultor && t.contatoIniciado) || (souProjetista && t.emContato)) return waTexto(n);
    let msg;
    if (c.tipo === "medidas") msg = msgWhatsMedida(c);
    else if (souSuporte) msg = msgWhatsSuporte(c);
    else if (souProjetista || (!souConsultor && c.dataLoja && ["agendado_loja", "com_vendedor"].includes(statusClienteDe(c)))) msg = msgWhatsProjetista(c);
    else if (souConsultor || c.dataVisita) msg = msgWhatsConsultor(c);
    else msg = msgWhatsGenerica(c);
    return waTexto(n, msg);
  }
  // endereço para o Maps sem telefone no meio (às vezes o telefone foi digitado junto com o endereço)
  const mapsLink = (c: Chamado) => { const e = enderecoSemTelefone(c.endereco || ""); return e ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e)}` : ""; };
  const wazeLink = (c: Chamado) => c.endereco ? `https://waze.com/ul?q=${encodeURIComponent(enderecoSemTelefone(c.endereco))}&navigate=yes` : "";

  // pendências
  function pendenciasGestao() {
    const vendasConfirmar = state.chamados.filter(c => c.venda && temPendenteGestao(c.venda));
    const promissorias = state.chamados.filter(c => c.venda && c.venda.status !== "cancelada" && promAbertas(c.venda).length > 0);
    const transferencias = state.chamados.filter(c => c.transferencia && c.transferencia.status === "pendente");
    return { vendasConfirmar, promissorias, transferencias, total: vendasConfirmar.length + promissorias.length + transferencias.length };
  }
  // cancelou a visita e alguém já está ciente: não polui o "Direcionar consultor" (fica nos Clientes com o status "Cancelou visita do consultor")
  const pendentesDirecionamento = () => state.chamados.filter(c => domMarketing(c) && c.setorDestino === "marketing_supervisao" && podeVer(c) && !(statusClienteDe(c) === "visita_cancelada" && alguemCiente(c, "visita_cancelada")));

  function minhasPendencias() {
    const eu = currentUserId; const G: any[] = [];
    if (ehProprietario()) return { grupos: [], total: 0 };
    const add = (chave: string, titulo: string, desc: string, itens: Chamado[], cor: string) => { if (itens.length) G.push({ chave, titulo, desc, itens, cor }); };
    const agora = new Date();
    const ch = state.chamados;
    add("aceite", "Aguardando seu aceite", "Outro vendedor indicou você para assumir estes clientes.", ch.filter(c => c.transferencia && c.transferencia.status === "pendente" && c.transferencia.para === eu), "var(--primary)");
    add("pedi", "Suas solicitações de transferência", "Aguardando o aceite do outro vendedor ou aprovação.", ch.filter(c => c.transferencia && c.transferencia.status === "pendente" && c.transferencia.solicitadoPor === eu && c.transferencia.para !== eu), "var(--ink-faint)");
    add("cobrado", "Parecer cobrado pelo Suporte", "Atualize o status do atendimento e escreva o parecer.", ch.filter(c => c.atendenteId === eu && parecerCobrado(c)), "var(--danger)");
    add("darparecer", "Clientes que já vieram — falta seu parecer", "O horário na loja já passou. Registre o status: orçamento, sem resposta, reprovado, reagendado, não compareceu ou venda.", ch.filter(c => c.atendenteId === eu && semParecer(c)), "var(--warn)");
    add("meusclientes", "Seus clientes na loja", "Clientes definidos para você que ainda não tiveram desfecho registrado.", ch.filter(c => c.atendenteId === eu && EM_ATENDIMENTO.includes(statusClienteDe(c)) && !c.venda), "var(--st-respondida)");
    add("devolvido", "Vendas canceladas pela Gestão", "O cliente voltou para você. Verifique e registre novamente, se for o caso.", ch.filter(c => c.atendenteId === eu && c.venda && c.venda.status === "cancelada"), "var(--danger)");
    // coordenação do marketing (Supervisão / Suporte): pendências contam a partir do início do uso (14/10/2026) —
    // o que é anterior ficou da migração e não vira pendência
    const MARCO = "2026-10-14";
    const recente = (c: Chamado) => [c.criadoEm, c.dataLoja, c.dataVisita].some((x: any) => !!x && String(x).slice(0, 10) >= MARCO);
    // Suporte: os clientes dos consultores externos vêm primeiro (é o trabalho principal); os do marketing depois
    const ordenarExternos = (l: Chamado[]) => l.slice().sort((x, y) => Number(ehDireto(x)) - Number(ehDireto(y)) || String(x.dataLoja || "").localeCompare(String(y.dataLoja || "")));
    const recenteLoja = (c: Chamado) => !!c.dataLoja && String(c.dataLoja).slice(0, 10) >= MARCO;
    const semAtualizacaoMkt = ch.filter(c => {
      if (!clienteCriticoInatividade(c)) return false;
      const souResponsavel = c.consultorId === eu || c.atendenteId === eu;
      // Gestão: só o que é dela (o geral fica informativo no dashboard e nos relatórios)
      return souResponsavel || (!ehGestao() && !ehGerenteLoja() && temMarketing() && recente(c));
    });
    add("semAtualizacaoMkt", "Sem atualização há mais de " + LIMITE_INATIVIDADE_H + "h", "Nenhuma ação registrada neste cliente. Continua pendente até alguém atualizar — vendedor, consultor, Gestão, Supervisão ou Suporte.", semAtualizacaoMkt, "var(--critico)");
    add("semcontato", "Visitas sem contato iniciado", "Você ainda não registrou contato com estes clientes.", ch.filter(c => c.consultorId === eu && c.setorDestino === "consultor_externo" && !(c.tratativa && c.tratativa.contatoIniciado)), "var(--warn)");
    add("agendarloja", "Visitas feitas — falta agendar a loja", "Registre a data em que o cliente virá à loja para encaminhar ao Suporte.", ch.filter(c => c.consultorId === eu && c.setorDestino === "consultor_externo" && c.tratativa && c.tratativa.realizada && !c.dataLoja), "var(--st-respondida)");
    add("visitaatrasada", "Visitas com data vencida", "A data da visita já passou e ela não foi marcada como realizada.", ch.filter(c => c.consultorId === eu && c.dataVisita && parseData(c.dataVisita) < agora && !(c.tratativa && c.tratativa.realizada) && c.setorDestino === "consultor_externo"), "var(--danger)");
    if (false) { // vendas/promissórias/transferências ficam em "Aprovações" (com contador) e no painel da Gestão
      const p = pendenciasGestao();
      add("apvendas", "Vendas a confirmar", "Decida se a venda é efetivada, promissória ou cancelada.", p.vendasConfirmar, "var(--warn)");
      add("appromis", "Promissórias em aberto", "Contam como venda, mas a comissão dessa parte só sai quando forem pagas.", p.promissorias, "var(--st-tratativa)");
      add("aptransf", "Transferências a decidir", "Pedidos entre vendedores aguardando sua aprovação.", p.transferencias.filter(c => c.transferencia.para !== eu), "var(--primary)");
    }
    // cliente cancelou a visita do consultor: a Supervisão do Marketing acompanha (reagenda, redireciona ou encerra)
    if (mySetores().includes("marketing_supervisao") || (ehGestao() && !ehProprietario())) add("visitacanc", "Cancelaram a visita do consultor", "Voltaram para direcionar de novo (Direcionar consultor). Clique em “Estou ciente” depois de ver.", ch.filter(c => domMarketing(c) && podeVer(c) && cancelouSemCiente(c)), "var(--danger)");
    if (mySetores().includes("marketing_supervisao") || (ehGestao() && !ehProprietario())) add("lojacanc", "Cancelaram a visita na loja", "O cliente cancelou a vinda à loja. Clique em “Estou ciente” depois de ver.", ch.filter(c => domMarketing(c) && podeVer(c) && statusClienteDe(c) === "loja_cancelada" && !cienteDe(c, "loja_cancelada") && recente(c)), "var(--warn)");
    // confirmação da vinda na loja (hoje e amanhã): a Supervisão/Suporte acompanham todos; vendedor, consultor e marketing os seus
    { const am = new Date(); am.setDate(am.getDate() + 1); const h0 = hojeISO(), h1 = isoLocal(am).slice(0, 10);
      const conf = (c: any) => { const k = (c.tratativa || {}).confirmLoja; return !!(k && String(k.para || "").slice(0, 16) === String(c.dataLoja).replace(" ", "T").slice(0, 16)); };
      const aConf = ch.filter(c => domMarketing(c) && c.dataLoja && !c.venda && c.status !== "concluida" && !["loja_cancelada", "atendido", "reprovado", "nao_vai_comprar", "visita_cancelada", "em_obras", "nao_compareceu"].includes(statusClienteDe(c)) && String(c.dataLoja).slice(0, 10) >= h0 && String(c.dataLoja).slice(0, 10) <= h1 && !conf(c));
      if (mySetores().includes("marketing_supervisao")) add("confvinda", "⏳ Confirmar a vinda na loja (hoje e amanhã)", "Ligue/mande mensagem ao cliente e marque “✅ Cliente confirmou a vinda na loja” na ficha.", aConf.filter(c => podeVer(c)), "var(--warn)");
      else if (!ehGestao()) add("minhaconfvinda", "⏳ Seus clientes: confirmar a vinda na loja", "Confirme com o cliente e marque “✅ Cliente confirmou a vinda na loja” na ficha.", aConf.filter(c => [c.atendenteId, c.consultorId, (c as any).solicitanteId, (c as any).responsavelMkt].includes(eu)), "var(--warn)"); }
    add("minhalojacanc", "Seus clientes que cancelaram a loja", "Fale com o cliente e tente reagendar a vinda à loja.", ch.filter(c => domMarketing(c) && statusClienteDe(c) === "loja_cancelada" && (c.consultorId === eu || c.atendenteId === eu) && recente(c)), "var(--warn)");
    if (temMarketing() && !ehGestao() && !ehGerenteLoja()) add("direcionar", "Clientes sem consultor", "Aguardando você designar um consultor externo.", ch.filter(c => domMarketing(c) && c.setorDestino === "marketing_supervisao" && podeVer(c) && recente(c)), "var(--st-aberta)");
    if (mySetores().includes("suporte_consultores") || (temMarketing() && !ehGestao() && !ehGerenteLoja())) {
      add("pedidoatend", "Vendedor pediu para atender", "Um vendedor informou que está atendendo o cliente. Aprove ou recuse na tela Definir vendedor.", ch.filter(c => domMarketing(c) && c.setorDestino === "suporte_consultores" && !c.atendenteId && c.tratativa && c.tratativa.pedidoAtend && recenteLoja(c)), "var(--primary)");
      add("designar", "Clientes sem vendedor", "Já têm data na loja, mas ninguém foi definido para atender. Use a tela Definir vendedor.", ordenarExternos(ch.filter(c => domMarketing(c) && c.setorDestino === "suporte_consultores" && !c.atendenteId && souRespLoja(c) && recenteLoja(c) && precisaDefinirVendedor(c) && !(c.dataLoja && String(c.dataLoja).slice(0, 10) < hojeISO()))), "var(--warn)");
      add("semparecer", "Sem parecer do vendedor", "O cliente já veio e o vendedor não registrou o resultado. Cobre o parecer.", ch.filter(c => semParecer(c) && souRespLoja(c) && recenteLoja(c)), "var(--danger)");
    }
    if (mySetores().includes("marketing_supervisao")) add("litoral", "🏖 Litoral para aprovar", "Agendamentos com consultor no litoral (datas específicas). Abra a ficha e aprove ou recuse.", ch.filter(c => domMarketing(c) && litoralDe(c) === "pendente"), "var(--warn)");
    add("retmont", "🔧 Retornos de montador para você", "O call center abriu um retorno do montador e escolheu você para tratar. Prioridade de atendimento.", ch.filter(c => c.tipo === "retorno_montador" && !["concluida", "respondida", "informar"].includes(c.status) && ((c as any).tratativa?.retorno?.atendenteId === eu)), "var(--critico)");
    add("errovend", "🚨 Erros de venda para você", "O call center registrou um erro na sua venda. Abra, corrija e escreva o que foi feito.", ch.filter(c => c.tipo === "erro_venda" && c.status !== "concluida" && (c as any).tratativa?.erroVenda?.vendedorId === eu && !((c as any).tratativa?.erroVenda?.respostas || []).length), "var(--critico)");
    if (mySetores().includes("juridico")) add("jurprazo", "⚖️ Prazos jurídicos em até 3 dias", "Casos com prazo (Reclame Aqui, Procon, processo) vencendo. Atualize o caso.", ch.filter(c => c.tipo === "juridico" && c.status !== "concluida" && (() => { const d = String((c as any).tratativa?.juridico?.prazo || ""); if (!d) return false; const lim = new Date(); lim.setDate(lim.getDate() + 3); return d <= isoLocal(lim); })()), "var(--critico)");
    if (mySetores().includes("posvenda")) add("pvcc", "📞 Pós-venda aberto pelo call center — sem resposta", "O call center abriu e o cliente aguarda. Trate a solicitação no Pós-venda.", ch.filter(c => c.tipo === "posvenda" && ["aberta", "tratativa"].includes(c.status) && /call center/i.test((c as any).setor || "")), "var(--critico)");
    if (mySetores().includes("supervisao")) {
      add("desmont", "🛋 Desmontagem de estofado", "Encaminhe para a Tatiana (depósito → Valdir, estofador), marque \"enviada ao estofador\" e finalize.", ch.filter(c => c.tipo === "desmontagem_estofado" && c.status !== "concluida"), "var(--warn)");
      add("endsup", "📍 Atualizações de endereço", "O cliente pediu para atualizar o endereço. Atualize nos sistemas e finalize.", ch.filter(c => c.tipo === "atualizacao_endereco" && c.status !== "concluida"), "var(--warn)");
      add("errovsup", "⚠️ Erros de venda", "Informe o vendedor e acompanhe a tratativa dele. Quando estiver resolvido, finalize.", ch.filter(c => c.tipo === "erro_venda" && c.status !== "concluida"), "var(--critico)");
    }
    if (mySetores().includes("supervisao")) add("acomp", "🚨 Pedidos de acompanhamento", "O call center chamou a supervisão para estes chamados. Abra e marque \"Estou acompanhando\".", ch.filter(c => acompAtivo(c)), "var(--critico)");
    if (mySetores().includes("medidas_supervisao")) {
      add("solmed", "📞 Call center sem resposta (medidas)", "Trate a solicitação: se precisar medir, use \"Encaminhar para medir\" (vai para a fila de medidas). Depois finalize o ticket do call center.", ch.filter(c => c.tipo === "solicitacao_medida" && ["aberta", "tratativa"].includes(c.status)), "var(--warn)");
      add("medalerta", "⚠️ Medida para aprovar — checklist em até 3 dias", "O checklist está chegando e a medida desta venda ainda não foi aprovada. Aprove (Aguardando análise), direcione a medição ou avise o checklist.", ch.filter(c => c.tipo === "checklist" && c.status !== "concluida" && (c as any).tratativa?.checklist?.etapa === "agendado" && (() => { const d = String((c as any).tratativa.checklist.agendadoPara || "").slice(0, 10), h = hojeISO(); const lim = new Date(); lim.setDate(lim.getDate() + 3); return d >= h && d <= isoLocal(lim).slice(0, 10); })() && !ch.some(m => m.tipo === "medidas" && m.pedido === c.pedido && etapaMedida(m) === "liberada")), "var(--critico)");
      // aprovações ficam em "Aguardando análise"; viram pendência só quando o checklist está a 3 dias (medalerta)
    }
    add("medfazer", "📐 Medidas a fazer (R$ 40 por cliente · sem comissão)", "Medições direcionadas para você — não é visita de venda. Depois de medir, anexe as fotos/planta e marque como realizada.", ch.filter(c => c.tipo === "medidas" && c.medidorId === eu && etapaMedida(c) === "agendada"), "var(--warn)");
    add("informar", "Informar o cliente", "O setor registrou a solução mas não fala com o cliente. Avise o cliente e conclua.", ch.filter(c => doCC(c) && c.status === "informar" && (ehCallcenter() || c.solicitanteId === eu)), "var(--st-informar)");
    add("criticos", "Críticos no seu setor", "Mais de 24h sem resposta — precisam de ação imediata.", ch.filter(c => doCC(c) && mySetores().includes(c.setorDestino) && situacaoPrazo(c) === "critico"), "var(--critico)");
    add("meusatrasados", "Chamados que você abriu e estão atrasados", "O setor responsável ainda não respondeu dentro do prazo.", ch.filter(c => doCC(c) && c.solicitanteId === eu && estaAtrasado(c)), "var(--danger)");
    if (ehGerenteLoja()) add("gerabertos", "Chamados que você abriu — em andamento", "Solicitações que você abriu para os setores. Acompanhe a resposta.", ch.filter(c => doCC(c) && c.solicitanteId === eu && !["concluida"].includes(c.status)), "var(--st-aberta)");
    add("responder", "Respondidos — conclua o atendimento", "Seu setor registrou a solução. Confirme com o cliente e conclua.", ch.filter(c => doCC(c) && mySetores().includes(c.setorDestino) && c.status === "respondida"), "var(--st-respondida)");
    // cada chamado aparece em uma só pendência: a de maior gravidade vence (sem contar duas vezes)
    const PRIORIDADE = ["litoral", "visitacanc", "jurprazo", "retmont", "pvcc", "solmed", "acomp", "medalerta", "medvalidar", "medfazer", "cobrado", "aceite", "apvendas", "aptransf", "appromis", "informar", "semparecer", "darparecer", "pedidoatend", "semAtualizacaoMkt", "criticos", "visitaatrasada", "devolvido", "meusatrasados", "responder", "designar", "direcionar", "agendarloja", "semcontato", "meusclientes", "pedi", "gerabertos"];
    const dono: Record<string, string> = {};
    [...G].sort((a, b) => { const ia = PRIORIDADE.indexOf(a.chave), ib = PRIORIDADE.indexOf(b.chave); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); })
      .forEach(g => g.itens.forEach((c: Chamado) => { if (!dono[c.id]) dono[c.id] = g.chave; }));
    const grupos = G.map(g => ({ ...g, itens: g.itens.filter((c: Chamado) => dono[c.id] === g.chave) })).filter(g => g.itens.length);
    const total = grupos.reduce((s, g) => s + g.itens.length, 0);
    return { grupos, total };
  }

  function statsPessoa(uid: string, ehVend: boolean, de?: string, ate?: string) {
    const meus = state.chamados.filter(c => domMarketing(c) && (ehVend ? c.atendenteId === uid : c.consultorId === uid));
    const ativos = meus.filter(c => ["aguardando_consultor", "direcionado_consultor", "visita_realizada", "agendado_loja", ...EM_ATENDIMENTO].includes(statusClienteDe(c))).length;
    // período (vendas, total e conversão): pela data da venda ou, sem venda, da loja / visita / cadastro
    const inP = (c: Chamado) => clienteNoPeriodo(c, de, ate);
    // cada venda conta no mês dela (2ª venda do mesmo cliente em outro mês entra naquele mês)
    const temPer = !!(de || ate);
    const vend = meus.filter(c => vendaContaVolume(c.venda) && (temPer ? pagamentosNoPeriodo(c.venda, de || "", ate || "").length > 0 : true));
    const total = vend.reduce((s, c) => s + (temPer ? valorVendaPeriodo(c.venda, de || "", ate || "") : parseMoeda(c.venda.valor)), 0);
    // conversão: vendas ÷ clientes já decididos (vendidos + os que não compraram)
    const fechados = meus.filter(c => inP(c) && (vendaContaVolume(c.venda) || ["nao_compareceu", "venda_cancelada", "reprovado", "nao_vai_comprar", "atendido"].includes(statusClienteDe(c)))).length;
    const conv = fechados ? Math.round(vend.length / fechados * 100) : 0;
    return { meus, ativos, vendas: vend.length, total, conv };
  }

  // menu novo (29/12/2026): reagrupa o menu de quem tem muitas telas (Gestão e equipes internas) em itens com abas.
  // Consultor, medidor, vendedor, projetista, donos e o perfil "só anúncios" continuam com o menu de antes (já são enxutos).
  function menuPerfil() {
    const G = menuPerfilBase();
    const OPER = ["montagem", "assistencia", "checklist", "medidas_supervisao", "posvenda", "supervisao", "callcenter", "marketing_operadora", "marketing_supervisao", "suporte_consultores", "gerente_loja", "juridico", "prazo_fabrica"];
    const aplica = !ehProprietario() && !oculto("so_anuncios") && (ehGestao() || mySetores().some((x: string) => OPER.includes(x)));
    return aplica ? reorganizarMenu(G as any) : G;
  }
  function menuPerfilBase() {
    const G: any[] = [];
    // quem define vendedor (Suporte, Supervisão Marketing, Gerente de Loja) tem a tela logo abaixo das pendências
    // Gestão e Supervisão Marketing: as atividades do dia a dia ficam juntas no "Pessoal" (não se perdem no menu)
    const coord = (ehGestao() && !ehProprietario()) || mySetores().includes("marketing_supervisao");
    const defineVend = coord || mySetores().includes("suporte_consultores") || temMarketing();
    // Suporte dos consultores (Carla): distribuir os clientes para os vendedores e cobrar o status — menu enxuto, sem valores
    const soSuporte = mySetores().includes("suporte_consultores") && !ehGestao() && !temMarketing();
    // dono com o Painel controle geral: ele é a tela inicial (substitui o "Painel do dono")
    const pessoal: string[][] = ehProprietario() ? [["dashboard", temAcesso("painel_geral") ? "📊 Painel controle geral" : "Painel do dono"]] : [["dashboard", "Dashboard"], ["pendencias", "Minhas pendências"]];
    if (temAcesso("painel_geral") && !ehProprietario()) pessoal.splice(1, 0, ["painel_geral", "📊 Painel controle geral"]);
    // 📅 a agenda da loja simplificada do dono: a primeira coisa depois do painel
    if (ehProprietario()) pessoal.push(["agenda_dono", "📅 Agenda da loja"]);
    // 📍 Clientes visitados: consulta de quem teve a visita do consultor (com ou sem agendamento de loja).
    // Fica logo abaixo do Painel controle geral porque quem acompanha pela agenda offline (os donos,
    // a Gestão e os gerentes) precisa achar o cliente pelo nome ou pelo telefone, sem passar pelo Marketing.
    if (ehProprietario() || ehGestao() || ehGerenteLoja()) pessoal.push(["cli_visitados", "📍 Clientes visitados"]);
    if (!ehProprietario()) {
      if (ehGestao()) pessoal.push(["aprovacoes", "Aprovações (vendas e transferências)"]);
      if (defineVend) pessoal.push(["definir", "Definir vendedor"]);
      if (soSuporte) pessoal.push(["agenda", "📅 Agendamento loja"]);
      if (coord) pessoal.push(["produtividade", "Produtividade e pagamento"]);
    }
    // projetista do checklist: o financeiro dele (a comissão da recuperação) fica no Pessoal, com o resto do que é dele
    if (temAcesso("projetista_checklist") && !pessoal.some(x => x[0] === "financeiro")) pessoal.push(["financeiro", "💰 Meu financeiro"]);
    // 🔎 busca única de cliente (29/12/2026): a primeira coisa do menu de todo mundo
    pessoal.unshift(["busca_cliente", "🔎 Buscar cliente"]);
    G.push({ g: "Pessoal", ic: "◆", itens: pessoal });
    // Medidas tem a própria "Fila do call center" (menu Medidas): não repete a "Minha fila" para quem é só de Medidas
    const temCC = mySetores().some((x: string) => !ehSetorMarketing(x) && !["supervisao", "gestao", "medidas", "medidas_supervisao"].includes(x));
    const temMkt = mySetores().some((x: string) => ehSetorMarketing(x));
    // menu "Call center": só o call center, a Supervisão do call center e a Gestão. Os outros setores têm o menu do próprio setor.
    const gerCC = mySetores().includes("gerente_loja");
    const veCC = ehGestao() || mySetores().includes("callcenter") || mySetores().includes("supervisao") || gerCC;
    const cc: string[][] = [];
    if (veCC) {
      if (podeCriarCC()) cc.push(["nova", "Nova solicitação"]);
      if (verTudo()) cc.push(["fila", "Acompanhamento"]); else if (gerCC) cc.push(["fila", "Solicitações da gerência"]); else if (temCC) cc.push(["fila", "Minha fila"]);
      if (cc.length && (mySetores().includes("callcenter") || ehGestao())) cc.push(["cc_whats", "💬 WhatsApp do call center"]);
      if (cc.length) { cc.push(["consulta", "Consulta"]); if (podeTreinamento()) cc.push(["treino", "Treinamento"]); G.push({ g: "Call center", ic: "☎", itens: cc }); }
    }
    // menus por setor (o que vem do call center vira a fila do setor)
    let abrirNoSetor = !veCC && podeCriarCC(), consultaNoSetor = !veCC;
    // cobrar a fábrica: além do setor (Alexandre, Paulo), o call center e a Supervisão (Salete) também acompanham e cobram
    const cobraFab = (id: string) => id === "prazo_fabrica" && !mySetores().includes(id) && (mySetores().includes("callcenter") || mySetores().includes("supervisao"));
    SETORES_MENU.filter(([id]) => mySetores().includes(id) || cobraFab(id)).forEach(([id, nome, ic]) => {
      const it: string[][] = cobraFab(id) ? [["st_" + id + "_fila", "Cobrar fábrica"], ["st_" + id + "_resolvidos", "Resolvidos"]]
        : [["st_" + id + "_mim", "Para mim"], ["st_" + id + "_fila", "Fila do setor"], ["st_" + id + "_resolvidos", "Resolvidos"]];
      // agendadoras da montagem: os próprios agendamentos do Exact no ciclo 26 → 25
      if (id === "montagem") it.push(["montagem_meus", "📅 Agendamentos pessoais"]);
      // assistência: o WhatsApp da montagem (mesmo número), para falar com o cliente e encaminhar
      if (id === "assistencia") it.push(["as_whats", "💬 WhatsApp da assistência"], ["as_etapas", "🛠 Assistências por etapa"], ["mt_motivo", "🧩 Assistências: motivo"], ["mt_erros", "⚠️ Assistências: o que está errado"], ["mt_entregas", "📦 Entregas de assistência"]);
      if (abrirNoSetor) { it.push(["nova", "Abrir solicitação"]); abrirNoSetor = false; }
      if (consultaNoSetor) { it.push(["consulta", "Consulta"]); consultaNoSetor = false; }
      // montagem: este grupo é o que vem do call center; o agendamento fica no grupo "Montagem" logo abaixo
      G.push(id === "montagem" ? { g: "Chamados do call center", ic: "☎", itens: it } : { g: nome, ic, itens: it });
    });
    const mk: string[][] = []; let soMeusClientes = false;
    if (podeCriarMkt()) mk.push(["novocli", "Novo cliente"]);
    if (temMarketing() || ehGestao()) {
      mk.push(["acompmkt", "Acompanhamento"]);
      if (ehProprietario()) mk.push(["definir", "Definir vendedor"]);
      mk.push(["agenda", "Agendamento loja"], ["operadoras", "Controle das operadoras"]);
      if (!coord && !ehGerenteLoja()) mk.push(["produtividade", "Produtividade e pagamento"]);
      mk.push(["clientes", "Clientes"], ["vendedores", "Vendedores"], ["ctl_vendedores", "Controle dos vendedores"]);
    } else if (temMkt) {
      // consultor e vendedor (só esse papel no marketing): menu enxuto — "Meus clientes" já tem busca, status, período e cancelamentos
      soMeusClientes = (ehConsultorExterno() || mySetores().includes("atendente_cliente")) && !mySetores().some((x: string) => ["suporte_consultores", "marketing_operadora"].includes(x));
      // consultor e vendedor: "Minha fila" e "Minha carteira" viraram uma tela só ("Meus clientes"), com filtros
      if (ehConsultorExterno() && !mySetores().includes("atendente_cliente")) { /* consultor externo: menu próprio "Consultor externo" */ }
      else if (ehConsultorExterno() || mySetores().includes("atendente_cliente")) mk.push(["carteira", "Meus clientes"], ["agenda", "Agendamento loja"]);
      else if (soSuporte) { /* Agendamento loja fica em Pessoal */ }
      else mk.push(["acompmkt", "Minha fila"], ["carteira", "Minha carteira"], ["agenda", "Agendamento loja"]);
      if (soSuporte) mk.push(["ctl_vendedores", "Controle dos vendedores"]);
      else if (mySetores().includes("suporte_consultores")) mk.push(["vendedores", "Vendedores"], ["ctl_vendedores", "Controle dos vendedores"]);
      if (!soMeusClientes) mk.push(["clientes", "Clientes"]);
      if (mySetores().includes("marketing_operadora")) mk.push(["produtividade", "Minha produtividade"]);
    }
    // 💬 Chat dos leads: as meninas do marketing respondem os clientes do WhatsApp do marketing por aqui; a supervisão controla a distribuição
    if (ehGestao() || mySetores().some((x: string) => ["marketing_operadora", "marketing_supervisao"].includes(x))) {
      mk.unshift(["lead_chat", "💬 WhatsApp (marketing)"], ["lead_painel", "📊 Painel do chat"]);
      if (ehGestao() || mySetores().includes("marketing_supervisao")) mk.splice(2, 0, ["lead_controle", "⚙ Controle do chat"]);
    }
    if (mk.length) { if (!cc.length && !soMeusClientes && !soSuporte) mk.push(["consulta", "Consulta"]); G.push({ g: temMkt && !temMarketing() && !ehGestao() ? "Minha operação" : "Marketing", ic: "◎", itens: mk }); }
    // Confirmação de presença: quem vem à loja (marketing, externo) e o cliente porta (entrou direto) — Camila e Gestão
    // 👔 Vendedores: gerentes (e Gestão) veem os atendimentos de cada vendedor hoje e nos próximos dias
    if ((mySetores().includes("gerente_loja") || ehGestao()) && !oculto("vendedores")) G.push({ g: "Vendedores", ic: "👥", itens: [["agenda_vendedores", "Atendimentos dos vendedores"], ...(ehGestao() ? [["vend_exact", "🔗 Vendedores do Exact sem usuário"]] as [string, string][] : [["ctl_vendedores", "Controle dos vendedores (horários, almoço, férias)"]] as [string, string][])] });
    // Presença na loja fica dentro do menu "Loja" (para todos)
    // 🗺 Jornada do cliente: a vida do cliente ponta a ponta. Gestão e gerentes de loja.
    if (ehGestao() || mySetores().includes("gerente_loja") || temAcesso("jornada_cliente")) G.push({ g: "Jornada do cliente", ic: "🗺", itens: [["jornada", "Buscar um cliente"]] });
    if (veQualidade()) G.push({ g: "Qualidade", ic: "⭐", itens: [["qualidade", "Pesquisa de satisfação"]] });
    if (veAnuncios()) G.push({ g: "Anúncios", ic: "📣", itens: [["anuncios", "Meta e Google (Reportei)"], ["orquestrador", "Orquestrador"], ["orquestrador_visual", "Sala de operação"], ["orquestrador_lista", "Lista do Orquestrador"], ["galeria_anuncios", "Galeria"], ["treino_anuncios", "Treinamento"]] });
    // Consultores externos: setor próprio (o marketing gera a demanda, o consultor atende). Fica logo abaixo do Marketing.
    const coordCE = ehGestao() || mySetores().includes("marketing_supervisao") || mySetores().includes("suporte_consultores");
    if (coordCE && !oculto("consultores") && soSuporte) G.push({ g: "Consultores externos", ic: "🧭", itens: [["ce_painel", "Painel dos consultores"], ["direcionamento", "Direcionar consultor"], ["ce_agenda", "📅 Agenda dos consultores"], ["ce_realizadas", "✅ Visitas realizadas"], ["ce_loja", "Agendados na loja"]] });
    else if (coordCE && !oculto("consultores")) G.push({ g: "Consultores externos", ic: "🧭", itens: [["ce_painel", "Painel dos consultores"], ["ce_vendas", "💰 Vendas dos consultores"], ["direcionamento", "Direcionar consultor"], ["ce_agenda", "📅 Agenda dos consultores"], ["ce_visitas", "Visitas"], ["ce_realizadas", "✅ Visitas realizadas"], ["ce_loja", "Agendados na loja"]] });
    else if (ehConsultorExterno()) G.push({ g: "Minhas operações", ic: "🧭", itens: [["carteira", "Meus clientes"], ["ce_agenda", "📅 Minha agenda"], ["ce_realizadas", "✅ Minhas visitas realizadas"], ["agenda", "Agendamento loja"]] });
    // quem mede (consultor externo ou medidor): "Setor de medidas" (pós-venda) separado da operação de venda, e o financeiro
    if ((ehConsultorExterno() || ehMedidor()) && !coordCE && !ehSupMedidas()) {
      G.push({ g: "Setor de medidas", ic: "📐", itens: [["md_minhas", "Medidas para fazer"], ["md_minhasfeitas", "Medidas finalizadas"], ["md_busca", "🔎 Buscar cliente"]] });
      G.push({ g: "Meu financeiro", ic: "💰", itens: [["financeiro", ehConsultorExterno() ? "Meus pagamentos (externos + medidas)" : "Meus pagamentos"]] });
    }
    const ge: string[][] = [];
    const ehProjetista = mySetores().includes("atendente_cliente");
    if ((ehGestao() || ehProjetista || (mySetores().includes("suporte_consultores") && !soSuporte)) && !((ehConsultorExterno() || ehMedidor()) && !ehGestao())) ge.push(["financeiro", ehGestao() ? "Financeiro" : ehConsultorExterno() ? "Vendas e comissão" : ehMedidor() ? "Minhas medidas e reembolsos" : ehProjetista ? "Minhas vendas" : "Vendas dos vendedores"]);
    if (verTudo()) ge.push(["relatorios", "Relatórios"]);
    // supervisores (e gerentes) veem as atividades e a ficha de produtividade de quem está na alçada deles (escopoSetores)
    if (verTudo() || temMarketing() || ehSupMedidas() || mySetores().some((x: string) => ["supervisao", "marketing_supervisao", "medidas_supervisao", "gerente_loja"].includes(x))) ge.push(["atividades", ehGestao() ? "Controle de atividades" : "Atividades e produtividade da equipe"]);
    if (ge.length && !oculto("gestao")) G.push({ g: (ehConsultorExterno() || ehMedidor()) && !ehGestao() ? "Meu financeiro" : "Gestão", ic: "▣", itens: ge });
    // Pós-venda Projetados: grupo próprio (Vânia, Jurídico e Gestão)
    const pv: string[][] = [], posG = () => G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length;
    if (ehPosvenda() || ehGestao()) pv.push(["novopv_cli", "Nova solicitação do cliente"]);
    if (podeVerPosvenda()) pv.push(["pv_clientes", "Solicitações de clientes"], ["pv_encaminhadas", "Encaminhadas (assistência, vistoria, montagem)"], ["pv_numeros", "Números"]);
    if (pv.length) G.splice(posG(), 0, { g: "Pós-venda projetados", ic: "✚", itens: pv });
    // 🛟 Suporte à montagem: montador na obra pedindo ajuda agora (aplicativo ou telefone) — separado do cliente e da assistência
    if (ehPosvenda() || ehGestao()) G.splice(posG(), 0, { g: "Suporte à montagem", ic: "🛟", itens: [["sup_abertos", "Pedidos dos montadores"], ["sup_resolvidos", "Resolvidos"], ["novopv_mont", "Registrar pedido feito por telefone"], ["pv_montadores", "Registrados por telefone"]] });
    // ⚡ Pós-venda rápido (checklist linha pronta): Gestão e quem tem o acesso "posvenda_rapido"
    if (mySetores().includes("gestao") || temAcesso("posvenda_rapido")) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Pós-venda rápido", ic: "⚡", itens: [
      ["pvr_fila", "📞 Vendas a contatar"], ["pvr_concluidos", "✅ Concluídos"], ["pvr_numeros", "📊 Números"], ...(ehGestao() ? [["pvr_roteiro", "📝 Roteiro e mensagem"]] as [string, string][] : [])] });
    if (podeChecklist()) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Checklist", ic: "📋", itens: [["ck_busca", "🔎 Buscar cliente"], ["ck_whats", "💬 WhatsApp do checklist"], ["ck_mensagens", "📨 Mensagens e respostas"], ["ck_recuperacao", "💵 Financeiro / comissão"], ["ck_produtividade", "📈 Produtividade"], ["st_checklist_cc", "📞 Pedidos do call center"], ["ck_agendar", "A agendar"], ["ck_massa", "📨 Agendar em massa"], ["ck_cupons", "🎟 Clientes de cupom a conferir"], ["ck_aguardando", "Aguardando"], ["ck_agendados", "Agendados"], ["ck_confirmar", "Confirmação de presença"], ["ck_agenda", "Agenda"], ["projetista_ck", "👷 Área do projetista"], ["projeto3d", "🧊 Adicionar projeto 3D"]] });
    // 📋 projetista do checklist (acesso extra): a agenda dele, a listagem do Promob e o termo de ciência — grupo próprio, no topo
    else if (temAcesso("projetista_checklist")) G.unshift({ g: "Meu checklist", ic: "📋", itens: [["projetista_ck", "📋 Minha agenda de checklist"], ["ck_agenda_geral", "📅 Agenda geral"], ["ck_validacoes", "🧾 Validações do dia"]] });
    // 🧊 estagiários (acesso extra "projeto_3d"): só a tela de anexar o projeto 3D dos checklists já feitos
    if (!podeChecklist() && temAcesso("projeto_3d")) G.unshift({ g: "Projeto 3D", ic: "🧊", itens: [["projeto3d", "🧊 Adicionar projeto 3D"]] });
    // Medidas: cruzamento Minha Visita × Exact (Gestão e Supervisão de Medidas)
    if (ehSupMedidas()) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Medidas", ic: "📐", itens: [["md_busca", "🔎 Buscar cliente"], ["ck_agenda_geral", "📅 Agenda do checklist (próximos dias)"], ["md_callcenter", "📞 Fila do call center"], ["md_pendentes", "Pendentes para medir"], ["md_agendadas", "Aguardando medição"], ["md_analise", "Aguardando análise"], ["md_aprovados", "Aprovados"], ["md_obra", "Em obra"], ["md_cancelados", "Cancelados"], ["md_no360", "📷 Medidas do 360 para validar"], ["md_visitados", "📷 Visitados pelo consultor (360)"], ["md_cruzar", "Cruzar Minha Visita × Exact"], ["md_resultados", "Resultado dos cruzamentos"]] });
    // consultor externo e medidor: as medidas deles separadas das visitas de venda (medida paga R$ 40, sem comissão)
    else if (false) G.splice(G.findIndex(g => g.g === "Meu financeiro") >= 0 ? G.findIndex(g => g.g === "Meu financeiro") : G.length, 0, { g: "Minhas medidas", ic: "📐", itens: [["md_minhas", "Medidas para fazer"]] });
    // Montagem: só acompanhamento dos agendamentos do Exact (agendadoras e montadores) — só a Gestão
    if (mySetores().includes("gestao")) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Montagem", ic: "🔧", itens: [
      // agendamento dentro do 360 (Gestão com o acesso "montagem_360"): tudo, inclusive aprovar adicionais e capacidade dos montadores.
      ...(temAcesso("montagem_360") ? [["mt_buscar", "🔎 Buscar cliente"], ["mt_fila", "🔧 Fila a agendar"], ["mt_aguardando", "📨 Aguardando resposta"], ["mt_atender", "💬 Responderam — atender"], ["mt_agendados", "✅ Agendados"], ["mt_obra", "🏗 Em obra / indisponível"], ["mt_massa", "📦 Agendamento em massa"], ["mt_avulso", "➕ Montagem avulsa"], ...(!mySetores().includes("montagem") ? [["st_montagem_fila", "☎ Solicitações do call center"], ["st_montagem_resolvidos", "☎ Solicitações resolvidas"]] : []), ["mt_whats", "💬 WhatsApp da montagem"], ["mt_agenda", "📅 Agenda da montagem"], ["mt_quadro", "👷 Agenda dos montadores"], ["mt_analise", "🔍 Análise de montagens"], ["mt_adicionais", "➕ Adicionais a aprovar"], ["mt_finalizados", "✅ Tickets finalizados"], ["mt_montadores", "🧰 Montadores e capacidade"]] as [string, string][] : []),
      ["montagem_agend", "Agendamentos"], ["montagem_pag", "Montagens efetivadas e pagamento"]] });
    // equipe da montagem (setor "montagem") e quem tem o acesso "montagem_equipe" (Vânia e Salete): agendam pelo 360.
    // Sem "Adicionais a aprovar" (aprovação é do gestor — elas lançam o adicional dentro da ficha da O.S.), sem montadores e sem pagamento.
    else if (mySetores().includes("montagem") || temAcesso("montagem_360") || temAcesso("montagem_equipe")) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Montagem", ic: "🔧", itens: [
      ["mt_buscar", "🔎 Buscar cliente"], ...(temAcesso("montagem_massa") ? [["mt_massa", "📦 Agendamento em massa"]] as [string, string][] : []), ["mt_fila", "🔧 Fila a agendar"], ["mt_aguardando", "📨 Aguardando resposta"], ["mt_atender", "💬 Responderam — atender"], ["mt_agendados", "✅ Agendados"], ["mt_obra", "🏗 Em obra / indisponível"], ["mt_avulso", "➕ Montagem avulsa"],
      ...(!mySetores().includes("montagem") ? [["st_montagem_fila", "☎ Solicitações do call center"], ["st_montagem_resolvidos", "☎ Solicitações resolvidas"]] as [string, string][] : []),
      ["mt_whats", "💬 WhatsApp da montagem"], ["mt_agenda", "📅 Agenda da montagem"], ["mt_quadro", "👷 Agenda dos montadores"], ["mt_analise", "🔍 Análise de montagens"], ["mt_finalizados", "✅ Tickets finalizados"], ["montagem_agend", "Agendamentos"]] });
    // acesso extra "montagem" (ex.: Patrícia do controle): só montagens efetivadas e pagamento — os agendamentos do Exact ficam com a Gestão
    // acesso "montagem_analise" (ex.: Patrícia do controle): só a Análise de montagens — aprova e devolve as fotos, sem agendar
    else if (temAcesso("montagem") || temAcesso("montagem_analise")) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Montagem", ic: "🔧", itens: [
      ...(temAcesso("montagem_analise") ? [["mt_analise", "🔍 Análise de montagens"]] as [string, string][] : []),
      ...(temAcesso("montagem") ? [["montagem_pag", "Montagens efetivadas e pagamento"]] as [string, string][] : [])] });
    // 🛠 Assistência separada da montagem (23/12/2026): WhatsApp da assistência (mesmo número da montagem, só o que é
    // de assistência) e as telas de assistência. Quem já tem o grupo do setor "Assistência" recebe tudo lá.
    if (G.some(g => g.g === "Montagem" && g.itens.some((x: any) => x[0] === "mt_fila")) && !G.some(g => g.g === "Assistência")) {
      const im = G.findIndex(g => g.g === "Montagem");
      G.splice(im + 1, 0, { g: "Assistência", ic: "🛠", itens: [["as_whats", "💬 WhatsApp da assistência"], ["as_etapas", "🛠 Assistências por etapa"], ["mt_motivo", "🧩 Assistências: motivo"], ["mt_erros", "⚠️ Assistências: o que está errado"], ["mt_entregas", "📦 Entregas de assistência"]] });
    }
    // Imagens da montagem (Suporte Checklist, Vânia, Gestão, quem tem o acesso): sobe imagens que faltaram e tira as erradas
    if (temAcesso("imagens_montagem") || ehGestao()) { const gm = G.find(g => g.g === "Montagem");
      if (gm) gm.itens.push(["mt_imagens", "🖼 Imagens da montagem"]); else G.push({ g: "Montagem", ic: "🔧", itens: [["mt_imagens", "🖼 Imagens da montagem"]] }); }
    // RH · Folha ponto: quem tem a função RH (e a Gestão)
    if (temAcesso("rh")) G.push({ g: "RH", ic: "🕐", itens: [["rh_funcionarios", "Funcionários"], ["rh_admissao", "Admissão por link"], ["rh_ponto", "Folha ponto"], ["rh_consulta_dia", "Consulta do dia"], ["rh_ferias", "Controle de férias"], ["rh_gestao", "Gestão (valores e folha)"]] });
    // Fretes: o escritório lança; o controle e a Gestão aprovam. Romaneio/rota ainda é simulação, só na Gestão
    if (temAcesso("fretes") || temAcesso("fretes_lancar")) G.push({ g: "Fretes", ic: "🚚", itens: [
      ...(temAcesso("fretes") ? [["fretes_fech", "Lançar e fechar fretes (Tático)"]] : []),
      // "Lançar e aprovar fretes" saiu do menu (16/12): gravava numa tabela à parte e não entrava no Fechamento do Tático
      ...(mySetores().includes("gestao") ? [["fretes_gestao", "Gestão de fretes (simulação)"], ["fretes", "Romaneios (simulação)"]] : [])] });
    // Financeiro (Salete, Patrícia): pagamento dos montadores — relatório em PDF e controle das notas fiscais
    if (!mySetores().includes("gestao") && !temAcesso("montagem") && mySetores().includes("financeiro")) G.push({ g: "Financeiro", ic: "💰", itens: temAcesso("so_comissao_ck")
      // quem só cuida da comissão do checklist (a Regina, do caixa) não vê montagem nem frete
      ? [["ck_recuperacao", "💵 Comissão do checklist"]]
      : [["fin_pag", "🔧 Montagem · pagamentos"], ["fin_notas", "🧾 Montagem · notas fiscais"], ["montagem_agend", "📅 Agendadoras da montagem"], ["fin_frete", "🚚 Fretes"], ["fin_cons", "🧭 Consultores e medidores"]] });
    // quem tem montagem E é do financeiro (Patrícia): também vê o fechamento dos consultores e medidores, só para ver e baixar
    else if (!mySetores().includes("gestao") && temAcesso("montagem") && mySetores().includes("financeiro")) G.push({ g: "Financeiro", ic: "💰", itens: [["fin_pag", "🔧 Montagem · pagamentos"], ["fin_notas", "🧾 Montagem · notas fiscais"], ["montagem_agend", "📅 Agendadoras da montagem"], ["fin_frete", "🚚 Fretes"], ["fin_cons", "🧭 Consultores e medidores"]] });
    // Patrícia Santos (controle): também recebe os pagamentos enviados ao financeiro, com o resumo dos consultores e medidores
    if (!mySetores().includes("gestao") && !mySetores().includes("financeiro") && mySetores().includes("controle") && !G.some(g => g.itens.some((i: any) => i[0] === "fin_pag"))) G.push({ g: "Financeiro", ic: "💰", itens: [["fin_pag", "🔧 Montagem · pagamentos"], ["fin_notas", "🧾 Montagem · notas fiscais"], ["montagem_agend", "📅 Agendadoras da montagem"], ["fin_frete", "🚚 Fretes"], ["fin_cons", "🧭 Consultores e medidores"]] });
    if (podeConsultaProduto()) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Produtos", ic: "🏷", itens: [["consulta_produto", "Consulta de produto"], ...(podeNegociacao() ? [["negociacao", "🤝 Negociação"]] : [])] });
    if (podeEncontrarVendas()) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Encontrar vendas", ic: "🔎", itens: [["confirmacao_vendas", "✅ Confirmação de vendas"], ["encontrar_vendas360", "Encontrar vendas do 360"], ["encontrar_vendas", "Encontrar vendas da Minha Visita"]] });
    if (ehJuridico() || ehGestao()) G.splice(G.findIndex(g => g.g === "Gestão") >= 0 ? G.findIndex(g => g.g === "Gestão") : G.length, 0, { g: "Jurídico", ic: "⚖", itens: [["jur_dossie", "🔎 Dossiê do cliente"], ["jur_novo", "Novo caso"], ["jur_andamento", "Casos em andamento"], ["jur_prazos", "Prazos (próx. 15 dias)"], ["jur_encerrados", "Encerrados"], ["jur_contratos", "Contratos assinados"]] });
    if (!veCC && consultaNoSetor && (ehJuridico() || podeChecklist() || ehSupMedidas() || ehPosvenda())) {
      const gi = G.findIndex(g => ["Jurídico", "Checklist", "Medidas", "Pós-venda projetados"].includes(g.g)); if (gi >= 0) G[gi].itens.push(["consulta", "Consulta"]);
    }
    // permissão avulsa de agenda da loja (ex.: Camila no fim de semana), para quem não é do marketing
    const loja: string[][] = [];
    if (temPresenca()) loja.push(["presenca_porta", "＋ Novo cliente (porta)"], ["presenca", "✅ Presença na loja"]);
    if ((me() as any)?.editaAgenda && !temMarketing() && !ehGestao()) loja.push(["agenda", "Agendamento loja"], ["definir", "Definir vendedor"]);
    if (loja.length) G.push({ g: "Loja", ic: "🏬", itens: loja });
    if (podeBaseClientes() && !oculto("clientes")) G.push({ g: "Clientes", ic: "📇", itens: [["cli_base", "Base de clientes"]] });
    const cd: string[][] = [];
    if (temCadastros()) cd.push(["cadastros", "Fábricas"]);
    if (podeMontadores()) cd.push(["pv_cadastro", "Montadores"]);
    if (ehGestao()) cd.push(["admin", "Administração"]);
    else if (podeUsuarios()) cd.push(["admin_usuarios", "Usuários"]);
    if (cd.length) G.push({ g: "Cadastros", ic: "⚙", itens: cd });
    // 🔒 cada setor no seu quadrado: gerente de loja só enxerga loja e vendedores
    // 📣 perfil "só anúncios" (ex.: Lucas Santana): o menu dele é só o dos anúncios — sem pendências, vendedores, consultores, produtividade nem gestão
    if (oculto("so_anuncios")) return G.filter(g => g.g === "Anúncios");
    // 📅 gerentes de loja veem a agenda do checklist (só ver, sem mexer)
    if (ehGerenteLoja() && !G.some(g => g.itens.some(([v]: string[]) => v === "ck_agenda_geral"))) G.push({ g: "Checklist", ic: "📋", itens: [["ck_agenda_geral", "📅 Agenda do checklist"]] });
    if (ehGerenteLoja()) {
      // "Clientes" fica: é a mesma lista que ele já alcança pelo Agendamento loja, e o gerente precisa consultar
      const fora = new Set(["acompmkt", "operadoras", "consulta", "produtividade", "relatorios"]);
      G.forEach(g => (g.itens = g.itens.filter(([v]: string[]) => !fora.has(v))));
      G.forEach(g => { if (g.g === "Marketing") g.g = "Loja e vendedores"; });
      return G.filter(g => g.itens.length);
    }
    return G;
  }
  /** 🔒 de quem a pessoa pode ver as atividades/produtividade: null = todos (Gestão e donos); senão, os setores do quadrado dela */
  function escopoSetores(): string[] | null {
    if (ehGestao() || ehProprietario()) return null;
    const ms = mySetores(); const out = new Set<string>();
    if (ms.includes("gerente_loja")) ["atendente_cliente", "gerente_loja", "presenca"].forEach(x => out.add(x));
    if (ms.includes("supervisao")) ["callcenter", "supervisao"].forEach(x => out.add(x));
    if (ms.includes("posvenda")) out.add("posvenda");
    if (ms.includes("marketing_supervisao")) ["marketing_operadora", "marketing_supervisao", "suporte_consultores", "consultor_externo", "anuncios"].forEach(x => out.add(x));
    if (ms.includes("medidas_supervisao")) ["medidas", "medidas_supervisao"].forEach(x => out.add(x));
    if (!out.size) ms.forEach((x: string) => out.add(x));
    return [...out];
  }

  return {
    acompAtivo, podeAprovar, podeConsultaProduto, podePrePedido, podeNegociacao, podeEditarProduto, podeLiberarMostruario, podeUsuarios, setorRestrito, podeMexerUsuario, ocultaValoresMkt, ehGerenteLoja, podeRemoverAnexo, podeMudarDataVisita, podeEditarCliente, ehProspeccao, verProspeccao, cadastroDeConsultor, gerentesVenda, ehProprietario, ehMedidor, ehSupMedidas, podeEncontrarVendas, etapaMedida, quemMede, medidasDe, reembolsosDe, visitasOficiais, oficiaisPeriodo, totalVisitasPeriodo, cicloDoPeriodo, state, TIPOS, currentUserId, getSetor, setorNome, destinoDe, tipoNome, getUser, me, mySetores, temLib, setoresLabel, getFab, getRep, nomeFab, nomeUser,
    atendendoAgora, escopoSetores, verTudo, ehGestao, podeBaseClientes, temCadastros, doCC, prioridade, emAberto, naMinhaFila, ehCallcenter, viaCC, ehFabrica, podeTreinamento, podeAcompanhar, temMarketing, ehSetorMarketing, domMarketing, statusClienteDe, ultimaAtividade, horasSemAtualizar,
    clienteCriticoInatividade, podeVer, podeTratar, podeAnexar, podeCriarTipo, podeCriarCC, podeCriarMkt, operacionais, setoresVisiveis,
    funil, funilConsultor, clientesConsultor, visitaFeita, ehImportado, compareceu, ancoraVisita,
    msgWhatsMedida, temAcesso, ehDireto, ehPorta, temPresenca, veAnuncios, veQualidade, oculto, podeIniciarAtend, precisaDefinirVendedor, origemLoja, semAnexo, semParecer, parecerCobrado, souRespLoja, vendedores: projetistas, cienteDe, vendAgenda, folgaDia, dispVendedor, soCallCenter, acaoDeFora, ehJuridico,
    podeVerValor, ehConsultorExterno, ehPosvenda, podeVerPosvenda, podeMontadores, responsaveisChecklist, medidores, nomeMontador, podeEditarAgenda, podeMudarDataLoja, consultores, projetistas, cfg, extratoConsultor, atividadeConsultor, dentroPeriodo,
    podeChecklist, alguemCiente, cancelouSemCiente, ordenar, waLink, waLinkCliente, mapsLink, wazeLink, pendenciasGestao, pendentesDirecionamento, minhasPendencias, statsPessoa, menuPerfil,
  };
}
export type Regras = ReturnType<typeof criarRegras>;

/** campo de dinheiro: enquanto digita, separa milhares com ponto e centavos com vírgula ("10000" → "10.000", "10000,5" → "10.000,5") */
export function moedaDigitando(v: string): string {
  const t = String(v ?? "").replace(/[^\d,]/g, ""); if (!t) return "";
  const i = t.indexOf(","); const inteiro = (i < 0 ? t : t.slice(0, i)).replace(/^0+(?=\d)/, "");
  const dec = i < 0 ? null : t.slice(i + 1).replace(/,/g, "").slice(0, 2);
  const mil = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec === null ? mil : (mil || "0") + "," + dec;
}
/** ao sair do campo: completa os centavos ("10.000" → "10.000,00") */
export function moedaFim(v: string): string {
  const t = moedaDigitando(v); if (!t) return "";
  const [a, b = ""] = t.split(","); return a + "," + (b + "00").slice(0, 2);
}
