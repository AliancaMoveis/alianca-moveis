// Setor Checklist — fila de clientes a agendar (importada da planilha do sistema interno), WhatsApp com mensagem pronta e controle do resultado.
// O agendamento oficial continua no sistema interno; aqui fica o controle de contato.
import { Selo360 } from "../comp/Visita360";
import ControleWhats from "../comp/ControleWhats";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { agendaPlanilha, dataPlanilha, lerXlsx } from "../lib/planilha";
// Primeiro contato e nova data saem pela Kommo, com modelo aprovado. A confirmação é a ÚNICA
// que ainda abre o WhatsApp, e é temporário: o bot dela na Kommo manda texto livre, que só chega
// se o cliente falou nas últimas 24h. Trocar agora seria perder uma confirmação que hoje sempre
// chega. Assim que o bot da confirmação usar o modelo 99518 (aprovado e parado), isto sai daqui.
import { abrirWhats, fmtDate, fmtDateTime, hojeISO, parseData, primeiroNome, sanitizeWhats, waTexto } from "../lib/regras";
import { Kpi } from "./Dashboard";
import { Modal } from "../comp/Modal";
import { BotaoConversa } from "../comp/Conversa";
import { SeloMedidaVenda } from "./Medidas";
import { Arquivo, Visualizar, abrirTermo, DadosVenda, CSS as CSS_PJ } from "./ProjetistaChecklist";

export const ETAPA_CK: Record<string, [string, string]> = {
  a_contatar: ["A contatar", "var(--primary)"], aguardando: ["Mensagem enviada · aguardando resposta", "var(--warn)"], outra_data: ["🔄 Pediu nova data", "var(--st-respondida)"],
  sem_retorno: ["📨 Enviada · sem resposta", "var(--danger)"],
  respondeu: ["💬 Respondeu · ler e responder", "var(--st-respondida)"],
  em_obras: ["Aguardando · obra", "var(--st-tratativa)"], sem_resposta: ["Aguardando · sem resposta", "var(--danger)"], espera: ["Aguardando", "var(--st-tratativa)"],
  agendado: ["Agendado", "var(--st-concluida)"], realizado: ["Checklist realizado", "var(--st-concluida)"], desistiu: ["Encerrado sem checklist", "var(--ink-faint)"],
};
export const MOTIVOS_ESPERA: Record<string, string> = {
  obra: "🚧 Obra / reforma", outra_data: "🔄 Cliente pediu outra data", sem_resposta: "📵 Sem resposta", medida: "📐 Aguardando medida",
  viagem: "✈️ Cliente viajando", financeiro: "💰 Financeiro / pagamento", cliente_pediu: "🙋 Cliente pediu para aguardar", outro: "📝 Outro motivo",
};
export const CONF_CK: Record<string, [string, string]> = { "": ["⏳ Presença a confirmar", "var(--warn)"], enviada: ["📨 Aguardando confirmação de presença", "var(--st-respondida)"], confirmada: ["✅ Presença confirmada", "var(--st-concluida)"] };
export const ck = (c: any) => (c.tratativa && c.tratativa.checklist) || {};
export const etapaCk = (c: any) => ck(c).etapa || (c.status === "concluida" ? "realizado" : "a_contatar");
/** O cliente escreveu alguma coisa que o robô não soube classificar (não foi "confirmo", "outra data"
 *  nem "em obra") e ninguém leu ainda. Ele NÃO é "sem resposta": respondeu, e precisa de gente. */
/** Quantas vezes já mandamos e o cliente não respondeu. O contador é o mesmo que a liberação
 *  automática de reserva incrementa a cada ciclo. */
export const tentativasCk = (c: any) => Number(ck(c).semRetorno?.tentativas || 0);
/** cliente que faltou no dia do checklist e voltou para a fila — precisa de data nova */
export const faltouCk = (c: any) => !!ck(c).naoCompareceu && c.status !== "concluida" && !ck(c).agendadoPara;
export const faltasCk = (c: any) => Number(ck(c).naoCompareceuVezes || 0);
/** 3 ciclos sem resposta: parar de insistir no WhatsApp e ligar. */
export const precisaLigar = (c: any) =>
  c.status !== "concluida" && etapaCk(c) === "sem_retorno" && tentativasCk(c) >= 3 && !respondeuManual(c);

export const respondeuManual = (c: any) => {
  if (c.status === "concluida") return false;
  const k = ck(c), r = k.respostaCliente;
  // a etapa própria vale por si: a reserva venceu e o cliente tinha escrito, então ele não é
  // "sem resposta". A marca da resposta cobre quem ainda nem chegou a vencer a reserva.
  if (k.etapa === "respondeu" && !(r && r.lidoEm)) return true;
  return !!r && r.tipo === "outro" && !r.lidoEm;
};
const hoje = () => hojeISO();
/** cliente pediu encaixe: aceitou a data, mas quer ser antecipado se abrir vaga */
/** cidade/bairro do cliente (base de clientes, pelo nº da venda) — importante para escolher o projetista */
export const cidadeCk = (c: any) => { const l = ck(c).local; if (!l || !l.cidade) return ""; const cid = String(l.cidade).toLowerCase().replace(/(^|\s)\S/g, (x: string) => x.toUpperCase()); return cid + (l.bairro ? " · " + String(l.bairro).toLowerCase().replace(/(^|\s)\S/g, (x: string) => x.toUpperCase()) : ""); };
/** data oferecida há mais de "seguraDias" sem resposta: continua segurando o horário até alguém liberar ou renovar */
export const reservaVencida = (c: any, cfg: any) => { const k = ck(c); return etapaCk(c) === "aguardando" && !!k.proposta && diasDesde(k.ultimoContato) > (cfg?.seguraDias ?? 3); };
export const querEnc = (c: any) => { const q = ck(c).querEncaixe; return q && typeof q === "object" ? q : null; };
const diasDesde = (iso: any) => (iso ? Math.max(0, Math.floor((Date.now() - +parseData(iso)) / 864e5)) : 0);
const somaDias = (iso: string, n: number) => { const d = parseData(iso); d.setDate(d.getDate() + n); return isoDia(d); };
/** em que parte do checklist o cliente está: a agendar · aguardando (com motivo) · agendado · encerrado */
export function grupoCk(c: any) {
  if (c.status === "concluida") return "encerrado";
  const e = etapaCk(c), k = ck(c);
  if (e === "agendado") return "agendado";
  // quem pediu outra data continua na fila de agendar — ele PRECISA de data nova.
  // Fica junto, mas com filtro próprio, para ninguém repetir a oferta que ele recusou.
  if (["em_obras", "sem_resposta", "espera"].includes(e) || (k.medidaId && !k.medidaOk)) return "aguardando";
  return "agendar";
}
/** motivo de estar aguardando, em texto */
export function motivoCk(c: any) {
  const e = etapaCk(c), k = ck(c);
  if (e === "espera") return (MOTIVOS_ESPERA[k.motivoEspera] || "Aguardando") + (k.motivoTexto ? " — " + k.motivoTexto : "");
  if (e === "em_obras") return MOTIVOS_ESPERA.obra;
  if (e === "outra_data") return MOTIVOS_ESPERA.outra_data + (k.proposta ? " (" + fmtDateTime(k.proposta) + ")" : "");
  if (e === "sem_resposta") return MOTIVOS_ESPERA.sem_resposta;
  if (k.medidaId && !k.medidaOk) return MOTIVOS_ESPERA.medida;
  return "";
}
const chaveMotivo = (c: any) => { const e = etapaCk(c), k = ck(c); return e === "espera" ? k.motivoEspera || "outro" : e === "em_obras" ? "obra" : e === "outra_data" ? "outra_data" : e === "sem_resposta" ? "sem_resposta" : "medida"; };
const diaAg = (c: any) => String(ck(c).agendadoPara || "").slice(0, 10);
export const aConfirmar = (c: any, dias: number) => grupoCk(c) === "agendado" && !ck(c).confirmacao && diaAg(c) >= hoje() && diaAg(c) <= somaDias(hoje(), dias);
// precisa de atenção hoje: nunca contatado ou mensagem sem resposta há 2+ dias
export function aFazerHoje(c: any) {
  if (grupoCk(c) !== "agendar") return false;
  const e = etapaCk(c), k = ck(c);
  // quem recebeu mensagem e não respondeu precisa de data nova: entra no "fazer hoje" igual
  // a quem nunca foi contatado — o que não pode é ele sumir no meio dos não contatados
  if (e === "a_contatar" || e === "sem_retorno") return true;
  if (k.retornarEm && String(k.retornarEm).slice(0, 10) <= hoje()) return true;
  return e === "aguardando" && diasDesde(k.ultimoContato) >= 2;
}
const retornoVencido = (c: any) => { const r = ck(c).retornarEm; return !!r && String(r).slice(0, 10) <= hoje(); };
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const dataLonga = (v: string) => { if (!v) return "(data)"; const d = parseData(v); return `${DIAS[d.getDay()]}, ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`; };
const nomeCli = (c: any) => primeiroNome(String(c.cliente || "").toLowerCase().replace(/(^|\s)\S/g, s => s.toUpperCase()));

// ── Dois tickets do mesmo cliente ────────────────────────────────────────────────
// O vendedor abre duas vendas para a mesma pessoa, o Exact gera dois checklists, e os dois
// ficam agendáveis. Duas atendentes agendam datas diferentes e o cliente recebe duas
// propostas pelo mesmo WhatsApp — a Isabella Feronato recebeu três datas de três pessoas
// em 26/11. Aqui é só o aviso na tela; a trava que impede o segundo envio está no servidor
// (ck_pode_enviar, consultada dentro da função kommo), para valer também fora desta tela.
/** 8 últimos dígitos: o mesmo cliente aparece com e sem o nono dígito nos dois sistemas */
const tel8 = (v: any) => { const d = String(v || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-8) : ""; };
const fonesCk = (c: any) => [...new Set([...String(c.telefone || "").split(/[/,;]/), ck(c).telefone2].map(tel8).filter(Boolean))];
/** outros checklists ABERTOS do mesmo cliente, achados no que a tela já carregou */
export const irmaosCk = (c: any, todos: any[]) => {
  const f = fonesCk(c);
  if (!f.length) return [];
  return (todos || []).filter((x: any) => x.tipo === "checklist" && x.id !== c.id && x.status !== "concluida"
    && fonesCk(x).some((y: string) => f.includes(y)));
};
/** quem fala com o cliente: agendado na frente, depois o de maior valor, depois o mais antigo.
 *  Mesma ordem do servidor — se divergir, a tela promete o que o envio recusa. */
export const principalCk = (c: any, irmaos: any[]) => {
  const peso = (x: any) => [ck(x).agendadoPara ? 1 : 0, numBRL(ck(x).planilha?.valor) || 0, -(+new Date(x.criadoEm || 0))];
  return [c, ...irmaos.filter((x: any) => !ck(x).duplicadoDe)]
    .sort((a, b) => { const pa = peso(a), pb = peso(b); for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pb[i] - pa[i]; return 0; })[0];
};
export const fmtTel = (t: string) => { const d = String(t || "").replace(/\D/g, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d[2]}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : t; };

// Todo contato do checklist sai pela Kommo, por modelo aprovado pela Meta. Não existe mais
// "abrir o WhatsApp da atendente": o número do checklist é um só e é o da Kommo.
// A "cobrança" de texto livre saiu — não faz parte do processo: quem não responde recebe o
// aviso de agenda liberada e volta para a fila de nova data, até a 3ª tentativa, que vira ligação.
export const MODELOS: Record<string, string> = { primeiro: "Primeiro contato (com data)", retorno: "Nova data", confirmacao: "Confirmação de presença (agendado)" };
/** Onde o checklist acontece. Fica aqui para mudar num lugar só quando a loja mudar. */
export const ENDERECO_LOJA = "Av. República Argentina, 4125 — 2º andar.";
/** Texto EXATO dos modelos aprovados pela Meta (99542 e 99588) — é isso que sai pela Kommo. */
export function modeloAprovado(tipo: string, c: any, data: string, remetente: string) {
  const n = nomeCli(c), quando = dataLonga(data), pedido = c.pedido || "";
  const meio = tipo === "retorno"
    ? `Conforme você pediu, separei uma nova data para a revisão final do seu pedido ${pedido} (checklist).`
    : `Seu pedido ${pedido} chegou na etapa de revisão final (checklist), que fazemos antes de enviar o projeto para a fábrica.`;
  const obra = tipo === "retorno"
    ? "Para o checklist acontecer, o ambiente precisa estar pronto para a montagem: sem obra ou reforma em andamento, com piso, pintura, gesso e elétrica finalizados."
    : "Para o checklist acontecer, o ambiente precisa estar pronto para a montagem: sem obra ou reforma em andamento, com piso, pintura, gesso e elétrica finalizados. Se ainda estiver em obra, me informe a previsão de término.";
  return `Olá, ${n}! Tudo bem?\n\nAqui é ${remetente}, da Aliança Móveis. ${meio}\n\nReservamos para você o horário de *${quando}*. Você confirma?\n\n${obra}\n\nNo dia, traga as medidas dos eletrodomésticos e do colchão que fazem parte do projeto.`;
}

export function mensagemCk(tipo: string, c: any, data: string, remetente: string) {
  const n = nomeCli(c), quando = dataLonga(data);
  const ola = `Olá, ${n}! Tudo bem?\n\nAqui é ${remetente}, da Aliança Móveis.`;
  if (tipo === "retorno") return `${ola} Conforme combinamos, estou retomando o contato sobre a revisão final do seu projeto (checklist).\n\nA obra do ambiente já foi finalizada? Se sim, tenho disponível *${quando}*. Fica bom para você?`;
  // Texto definido pela gestão em 07/12/2026. Esta é a mensagem MANUAL, a que abre no WhatsApp
  // pelo botão da tela — não passa por modelo aprovado, então mudar aqui vale na hora.
  // A confirmação AUTOMÁTICA (disparada quando o cliente aceita a data) é outro caminho: sai
  // por modelo aprovado da Meta, pelo bot da Kommo, e o texto dela vive lá, não aqui.
  if (tipo === "confirmacao") return `Olá, ${n}! Tudo bem? 😊\n\nAqui é ${remetente}, da Aliança Móveis. Passando para confirmar seu checklist (revisão final do projeto), agendado para ${quando}.\n\n📍 Local: Atendimento presencial em nossa loja: ${ENDERECO_LOJA}\n\n⏰ O checklist tem duração de até 2 horas por ambiente.\n\nPor favor, confirme sua presença respondendo a esta mensagem.\n\nContamos com você! Até lá! 😊`;
  return `${ola} Seu projeto de móveis planejados está na etapa de revisão final (checklist), que fazemos antes de enviar o pedido para a fábrica.\n\nTenho um horário disponível para *${quando}*. Podemos confirmar?\n\nAntes, preciso que você me confirme se o ambiente já está pronto para a montagem: sem obra ou reforma em andamento e com piso, pintura, gesso e elétrica finalizados.\n\nSe ainda estiver em obra, me diga a previsão de término que agendamos para depois. Assim garantimos que as medidas dos móveis fiquem certinhas.\n\nFico no aguardo!`;
}

const ABAS: Record<string, [string, string]> = {
  agendar: ["A agendar", "Clientes para chamar no WhatsApp e agendar. Quem recebeu mensagem e não respondeu fica em “Enviada · sem resposta”, com a data que foi oferecida — nunca volta para “não contatados”. Quem não puder agora vai para “Aguardando”, com o motivo."],
  aguardando: ["Aguardando", "Clientes que ainda não podem agendar: obra, sem resposta, medida… Cada um com o motivo e a data de retorno."],
  agendados: ["Agendados", "Checklists com data marcada, por dia. Altere, desmarque ou marque como realizado."],
  confirmar: ["Confirmação de presença", "Agendados com data próxima: envie a confirmação pronta e marque quando o cliente confirmar."],
  agenda: ["Agenda do checklist", "A agenda do dia separada por projetista, no formato do sistema interno."],
  busca: ["Buscar cliente", "Procura em TODOS os checklists, em qualquer etapa — por nome, CPF, nº da venda, telefone ou projetista. Cada linha mostra em que etapa o cliente está."],
};
/** em que etapa o cliente está, para a busca mostrar na linha */
const ETAPA_BUSCA: Record<string, string> = { agendar: "A agendar", aguardando: "Aguardando", agendado: "Agendado" };

export default function Checklist({ aba = "agendar" }: { aba?: string }) {
  const { R, st, toast, recarregar, setModal } = useApp() as any;
  const cfg = cfgAgenda(st), confDias = cfg.confirmarDias ?? 2;
  const PADRAO: Record<string, string> = { agendar: "hoje", aguardando: "todos", agendados: "proximos", confirmar: "a_confirmar" };
  const [f, setF] = useState(PADRAO[aba] || "todos"); const [q, setQ] = useState("");
  const [importando, setImportando] = useState(false);
  const arq = useRef<HTMLInputElement>(null);
  const [per, setPer] = useState("todos"); const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  // confirmação de presença: filtro pela data do checklist (vale para as três etapas)
  const [diaF, setDiaF] = useState(""); const [diaX, setDiaX] = useState(hojeISO());
  const [soEnc, setSoEnc] = useState(false);
  const diaAlvo = diaF === "hoje" ? hojeISO() : diaF === "amanha" ? somaDias(hojeISO(), 1) : diaF === "data" ? diaX : "";
  // período pela data de inclusão (da planilha): todos · deste mês · meses anteriores · data determinada — vale para os números, os filtros e a lista
  const ini = hoje().slice(0, 7) + "-01";
  const noPer = (c: any) => {
    const d = String(c.dataVenda || "").slice(0, 10);
    if (per === "mes") return d >= ini;
    if (per === "anteriores") return !!d && d < ini;
    if (per === "data") return (!de || (!!d && d >= de)) && (!ate || (!!d && d <= ate));
    return true;
  };
  const todos = st.chamados.filter((c: any) => c.tipo === "checklist" && R.podeVer(c) && noPer(c));
  const mes = hoje().slice(0, 7);
  const G = (g: string) => (c: any) => grupoCk(c) === g;
  // o ciclo: manda data → aguardando → 2 dias sem resposta → sem resposta (conta 1 tentativa) →
  // manda nova data → aguardando de novo… e na 3ª vira ligação, que tem aba própria
  const semResposta = (c: any) => G("agendar")(c) && etapaCk(c) === "sem_retorno" && !respondeuManual(c) && !precisaLigar(c);
  const FILTROS_ABA: Record<string, Record<string, [string, (c: any) => boolean]>> = {
    agendar: {
      hoje: ["Para fazer hoje", aFazerHoje],
      a_contatar: ["Ainda não contatados", c => G("agendar")(c) && etapaCk(c) === "a_contatar"],
      // quem respondeu em texto livre e ainda não foi respondido fica SÓ em "ler e responder":
      // aparecer também aqui fazia a pessoa achar que já tinha sido atendido e a mensagem do
      // cliente nunca ser lida. Mesma regra que "sem resposta" e "ligar" já aplicam.
      msg: ["Mensagem enviada · aguardando resposta", c => G("agendar")(c) && etapaCk(c) === "aguardando" && !respondeuManual(c)],
      respondeu: ["💬 Respondeu · ler e responder", c => G("agendar")(c) && respondeuManual(c)],
      ligar: ["📞 Ligar · 3 tentativas sem resposta", c => G("agendar")(c) && precisaLigar(c)],
      sem_retorno: ["📨 Enviada · sem resposta", semResposta],
      sr1: ["↳ 1ª tentativa", c => semResposta(c) && tentativasCk(c) <= 1],
      sr2: ["↳ 2ª tentativa", c => semResposta(c) && tentativasCk(c) === 2],
      nova_data: ["🔄 Pediram nova data", c => G("agendar")(c) && etapaCk(c) === "outra_data" && !respondeuManual(c)],
      // o projetista foi e não tinha ninguém: o cliente volta para cá marcado, e não se mistura
      // com quem nunca foi contatado — a conversa com ele começa diferente
      faltou: ["🚫 Não compareceu · reagendar", c => G("agendar")(c) && faltouCk(c)],
      vencido: ["⚠️ Prazo vencido", c => G("agendar")(c) && reservaVencida(c, cfgAgenda(st))],
      todos: ["Todos a agendar", G("agendar")],
    },
    aguardando: {
      todos: ["Todos aguardando", G("aguardando")],
      respondeu: ["💬 Respondeu · ler e responder", c => G("aguardando")(c) && respondeuManual(c)],
      retornar: ["Retornar hoje / atrasados", c => G("aguardando")(c) && retornoVencido(c)],
      obra: ["🚧 Obra / reforma", c => G("aguardando")(c) && chaveMotivo(c) === "obra"],
      sem_resposta: ["📵 Sem resposta", c => G("aguardando")(c) && chaveMotivo(c) === "sem_resposta"],
      medida: ["📐 Aguardando medida", c => G("aguardando")(c) && chaveMotivo(c) === "medida"],
      outros: ["Outros motivos", c => G("aguardando")(c) && !["obra", "sem_resposta", "medida"].includes(chaveMotivo(c))],
    },
    agendados: {
      proximos: ["Próximos", c => G("agendado")(c) && diaAg(c) >= hoje()],
      hoje: ["Hoje", c => G("agendado")(c) && diaAg(c) === hoje()],
      semana: ["Próximos 7 dias", c => G("agendado")(c) && diaAg(c) >= hoje() && diaAg(c) <= somaDias(hoje(), 7)],
      passados: ["Data passou · marcar realizado", c => G("agendado")(c) && diaAg(c) < hoje()],
      // o cliente escreve depois de já estar agendado e isso não tinha aba nenhuma aqui: a
      // mensagem dele ficava só no selo do cartão, invisível para quem trabalha por aba
      respondeu: ["💬 Respondeu · ler e responder", c => G("agendado")(c) && respondeuManual(c)],
      encerrados: ["Realizados / encerrados", G("encerrado")],
    },
    confirmar: {
      // "Todas" = todos os agendados de hoje em diante que ainda não receberam confirmação (não só os próximos dias)
      a_confirmar: ["A confirmar", c => G("agendado")(c) && !ck(c).confirmacao && (diaAlvo ? diaAg(c) === diaAlvo : diaAg(c) >= hoje())],
      enviada: ["Aguardando confirmação de presença", c => G("agendado")(c) && ck(c).confirmacao === "enviada" && (diaAlvo ? diaAg(c) === diaAlvo : diaAg(c) >= hoje())],
      confirmada: ["Presença confirmada", c => G("agendado")(c) && ck(c).confirmacao === "confirmada" && (diaAlvo ? diaAg(c) === diaAlvo : diaAg(c) >= hoje())],
    },
  };
  const FILTROS = FILTROS_ABA[aba] || {};
  const cont: Record<string, number> = {}; Object.entries(FILTROS).forEach(([k, [, fn]]) => (cont[k] = todos.filter(fn).length));
  const busca = q.trim().toLowerCase(), dig = q.replace(/\D/g, "");
  // "solicitam encaixe": todos desta aba com o pedido, do mais antigo para o mais novo (prioridade por demanda)
  const grupoAba = aba === "agendar" ? "agendar" : aba === "aguardando" ? "aguardando" : "agendado";
  const encAba = todos.filter((c: any) => querEnc(c) && grupoCk(c) === grupoAba && (grupoAba !== "agendado" || diaAg(c) >= hoje()));
  // aba de busca: varre TODOS os checklists, em qualquer etapa, e só lista depois de digitar algo
  let lista = aba === "busca" ? todos : soEnc ? encAba : FILTROS[f] ? todos.filter(FILTROS[f][1]) : [];
  if (busca || dig.length >= 3) lista = lista.filter((c: any) => (busca && (String(c.cliente).toLowerCase().includes(busca) || String(ck(c).projetista || "").toLowerCase().includes(busca) || String(c.id || "").toLowerCase().includes(busca)))
    || (dig.length >= 3 && (String(c.pedido).includes(dig) || String(c.telefone).replace(/\D/g, "").includes(dig) || String(c.clienteDoc || "").replace(/\D/g, "").includes(dig))));
  if (aba === "busca" && busca.length < 2 && dig.length < 3) lista = [];
  const ordem = (c: any) => { const k = ck(c); return String(grupoCk(c) === "agendado" ? k.agendadoPara : k.retornarEm || c.dataVenda || c.criadoEm || ""); };
  lista = lista.slice().sort((a: any, b: any) => soEnc ? String(querEnc(a).em).localeCompare(String(querEnc(b).em)) || ordem(a).localeCompare(ordem(b)) : ordem(a).localeCompare(ordem(b)));
  const porDia = (aba === "agendados" || aba === "confirmar") && !soEnc;

  const modoImp = useRef<"agendar" | "agendados">("agendar");
  const escolher = (m: "agendar" | "agendados") => { modoImp.current = m; arq.current?.click(); };
  // pode subir mais de um arquivo de uma vez (ex.: "aguardando medição" + "aguardando checklist"): junta tudo e confere junto,
  // assim quem está num arquivo não é tratado como ausente por causa do outro
  async function importar(arquivos: FileList | File[] | null | undefined) {
    const fs = Array.from(arquivos || []); if (!fs.length) return;
    setImportando(true);
    try {
      let linhas: any[] = [];
      for (const f of fs) {
        const l = await lerXlsx(f);
        if (!l.length) throw new Error("A planilha " + f.name + " está vazia");
        if (!("Título" in l[0]) || !("Contato" in l[0])) throw new Error("Não reconheci a planilha " + f.name + ": preciso das colunas “Título” (Venda nº) e “Contato”");
        linhas = linhas.concat(l);
      }
      // a mesma venda em dois arquivos: fica uma linha só (a que tem data de agendamento, se houver)
      if (fs.length > 1) {
        const por = new Map<string, any>();
        linhas.forEach(l => { const k = String(l["Título"] || "").replace(/\D/g, "") || Math.random().toString(); const a = por.get(k);
          if (!a || (!a["Data do Agendamento"] && l["Data do Agendamento"])) por.set(k, l); });
        linhas = [...por.values()];
        toast(fs.length + " arquivos juntos · " + linhas.length + " vendas");
      }
      const dados = linhas.map(l => ({
        numero: l["Título"], cliente: l["Contato"], telefone: l["Telefone 1"], telefone2: l["Telefone 2"], vendedor: l["Vendedor"], medidor: l["Medidor"],
        inclusao: dataPlanilha(l["Inclusão"]).slice(0, 10), ...((ds: { data: string; projetista: string }[]) => ({ agendadoPara: ds[0]?.data || "", projetista: ds[0]?.projetista || "", diasExtras: ds.slice(1) }))(agendaPlanilha(l["Data do Agendamento"], l["Agenda"])), agenda: l["Agenda"] || "",
        valor: l["Valor Negociado"], cupom: l["Valor dos Cupons"], minhaVisita: l["Cliente Minha Visita"], situacao: l["Situação"],
        descricao: (l["Descrição"] || "").replace(/Venda realizada e encaminhada para Checklist/gi, "").trim(),
      }));
      // datas passadas do Exact (clientes não finalizados) não entram: só quem tem data de hoje em diante
      const hj = hojeISO();
      const ultimaData = (d: any) => [d.agendadoPara, ...(d.diasExtras || []).map((e: any) => e.data)].filter(Boolean).map((x: string) => x.slice(0, 10)).sort().pop() || "";
      const passados = dados.filter(d => d.agendadoPara && ultimaData(d) < hj);
      const comData = dados.filter(d => d.agendadoPara && ultimaData(d) >= hj).length;
      if (modoImp.current === "agendados" && !comData) throw new Error(passados.length ? `Todas as ${passados.length} linhas com data são de datas passadas — nada para importar (só entram agendamentos de hoje em diante)` : "Nenhuma linha com “Data do Agendamento” — essa parece ser a planilha de clientes a agendar");
      if (modoImp.current === "agendar" && comData > dados.length / 2 && !confirm(`${comData} das ${dados.length} linhas já têm data de agendamento — parece a planilha de AGENDADOS. Importar mesmo assim? (os que têm data entram em Agendados)`)) return;
      if (modoImp.current === "agendar") {
        // planilha "a agendar" sincroniza a base: mostra a prévia e só aplica depois do OK
        const semPassados = dados.filter(d => !passados.includes(d));
        if (passados.length) toast(`${passados.length} linha(s) com data passada ficaram de fora`);
        const prev = await A.checklistSincronizar(semPassados, false);
        setModal(<ModalSincronizar dados={semPassados} todos={dados} prev={prev} />);
        return;
      }
      // planilha de agendados: mostra antes quem é novo, quem tem mais de um dia e quem já está no 360
      // checklist encerrado (concluído, realizado ou desistiu) fica como está; um novo agendamento da mesma venda entra como novo.
      // agendado com data passada e não realizado NÃO conta como feito: a planilha só corrige a data dele (nunca cria outro checklist)
      const feito = (c: any) => c.status === "concluida" || ["realizado", "desistiu"].includes(etapaCk(c));
      const doCk = st.chamados.filter((c: any) => c.tipo === "checklist");
      const jaTem = new Set(doCk.filter((c: any) => !feito(c)).map((c: any) => String(c.pedido)));
      const refeitos = new Set(doCk.filter(feito).map((c: any) => String(c.pedido)));
      // só as linhas COM data: linha sem data na planilha de agendados não entra como "a agendar"
      // as passadas vão junto só para o banco saber que estão na planilha (não libera quem está nelas) — ele ignora as datas passadas
      const agendados = dados.filter(d => d.agendadoPara);
      const futuros = agendados.filter(d => !passados.includes(d));
      const dias = await A.checklistAgendadosPlanilha(agendados, false, true, true);
      setModal(<ModalAgendados dados={agendados} todos={dados} futuros={futuros} passados={passados.length} semData={dados.length - agendados.length} prev={dias} novos={futuros.filter(d => !jaTem.has(String(d.numero || "").replace(/\D/g, "")) && !(dias.listaDuplicados || []).some((x: string) => x.includes(" · venda " + String(d.numero || "").replace(/\D/g, "") + " "))).map(d => ({ ...d, refeito: refeitos.has(String(d.numero || "").replace(/\D/g, "")) }))} />);
    } catch (e: any) { toast(e.message || "Não foi possível importar"); }
    finally { setImportando(false); if (arq.current) arq.current.value = ""; }
  }
  const nG = (g: string) => todos.filter(G(g)).length;

  return (
    <section className="view active" id="view-checklist">
      {aba !== "agenda" && <><div className="view-head"><div><h2>{(ABAS[aba] || ABAS.agendar)[0]}</h2>
        <p>{(ABAS[aba] || ABAS.agendar)[1]}</p></div>
        <div><input ref={arq} type="file" accept=".xlsx" multiple style={{ display: "none" }} onChange={e => importar(e.target.files)} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}><button className="btn ghost" onClick={() => setModal(<ControleWhatsCk />)}>📊 Mensagens enviadas no dia</button><button className="btn ghost" onClick={() => setModal(<ModalHorarios />)}>⚙ Horários</button><button className="btn" onClick={() => setModal(<ModalIncluir />)}>＋ Incluir cliente</button>
          <button className="btn primary" disabled={importando} onClick={() => escolher("agendar")}>{importando ? "Importando…" : "📥 Importar a agendar"}</button>
          <button className="btn primary" disabled={importando} onClick={() => escolher("agendados")} title="Pode escolher mais de um arquivo de uma vez (ex.: aguardando medição + aguardando checklist) — segure Ctrl e clique nos arquivos">📅 Importar agendados <small style={{ opacity: .8 }}>(1 ou mais arquivos)</small></button></div></div></div>
      <div className="kpis" style={{ marginTop: 6 }}>
        <Kpi n={todos.filter(aFazerHoje).length} l="Para fazer hoje" cls={todos.some(aFazerHoje) ? "alert" : ""} />
        <Kpi n={nG("agendar")} l="A agendar" />
        <Kpi n={nG("aguardando")} l={"Aguardando" + (todos.some((c: any) => G("aguardando")(c) && retornoVencido(c)) ? " · " + todos.filter((c: any) => G("aguardando")(c) && retornoVencido(c)).length + " para retornar" : "")} />
        <Kpi n={todos.filter((c: any) => G("agendado")(c) && diaAg(c) >= hoje()).length} l="Agendados" />
        <Kpi n={todos.filter((c: any) => aConfirmar(c, confDias)).length} l="Presença a confirmar" cls={todos.some((c: any) => aConfirmar(c, confDias)) ? "alert" : ""} />
        <Kpi n={todos.filter((c: any) => etapaCk(c) === "realizado" && String(ck(c).realizadoEm || "").slice(0, 7) === mes).length} l="Realizados no mês" />
        <Kpi n={todos.filter((c: any) => querEnc(c) && c.status !== "concluida").length} l="❗ Solicitam encaixe" cor="var(--danger)" />
      </div></>}
      {aba === "agenda" ? <Calendario /> : <>
      <PainelDuplicados />
      <div className="card" style={{ padding: "12px 16px", margin: "14px 0" }}>
        <input className="busca" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 10, font: "inherit", background: "var(--surface)", color: "var(--ink)" }}
          placeholder="Buscar por nome, nº da venda, telefone ou projetista" value={q} onChange={e => setQ(e.target.value)} />
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
          <div className="field" style={{ minWidth: 190 }}><label>Data de inclusão</label><select value={per} onChange={e => setPer(e.target.value)}>
            <option value="todos">Todos os períodos</option><option value="mes">Deste mês</option><option value="anteriores">Meses anteriores</option><option value="data">Data determinada…</option></select></div>
          {per === "data" && <div className="field" style={{ minWidth: 150 }}><label>De</label><input type="date" value={de} onChange={e => setDe(e.target.value)} /></div>}
          {per === "data" && <div className="field" style={{ minWidth: 150 }}><label>Até</label><input type="date" value={ate} onChange={e => setAte(e.target.value)} /></div>}
          {per !== "todos" && <button className="btn ghost sm" onClick={() => { setPer("todos"); setDe(""); setAte(""); }}>Limpar</button>}
        </div>
        <div className="chips" style={{ marginTop: 10 }}>{Object.entries(FILTROS).map(([k, [l]]) => <button key={k} className={"chip" + (f === k && !soEnc ? " on" : "")} onClick={() => { setF(k); setSoEnc(false); }}>{l}<span className="n">{cont[k] || 0}</span></button>)}
          <button className={"chip" + (soEnc ? " on" : "")} style={soEnc ? { background: "var(--danger)", borderColor: "var(--danger)", color: "#fff" } : { borderColor: "var(--danger)", color: "var(--danger)", fontWeight: 700 }} onClick={() => setSoEnc(v => !v)} title="Clientes que pediram para ser antecipados se abrir vaga — do pedido mais antigo para o mais novo">❗ Solicitam encaixe<span className="n">{encAba.length}</span></button></div>
        {aba === "confirmar" && <div className="chips" style={{ marginTop: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-faint)", marginRight: 4 }}>📅 Data do checklist:</span>
          {([["", "Todas"], ["hoje", "Hoje"], ["amanha", "Amanhã"], ["data", "Escolher data"]] as [string, string][]).map(([v, l]) => <button key={v} className={"chip" + (diaF === v ? " on" : "")} onClick={() => setDiaF(v)}>{l}</button>)}
          {diaF === "data" && <input type="date" value={diaX} onChange={e => e.target.value && setDiaX(e.target.value)} style={{ width: "auto", padding: "4px 8px" }} />}
          {diaAlvo && <span className="hint">{new Date(parseData(diaAlvo)).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })}</span>}
        </div>}
      </div>
      {porDia && lista.length ? Object.entries(lista.reduce((g: any, c: any) => { const d = diaAg(c) || "—"; (g[d] = g[d] || []).push(c); return g; }, {})).map(([d, cs]: any) =>
        <div key={d} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 16, margin: "6px 0 8px", color: d < hoje() ? "var(--danger)" : d === hoje() ? "var(--st-concluida)" : "var(--ink)" }}>
            {d === hoje() ? "HOJE · " : ""}{d !== "—" ? DIAS[parseData(d).getDay()] + ", " + fmtDate(d) : "Sem data"}{d !== "—" && d < hoje() && aba === "agendados" && f !== "encerrados" ? " — passou: marque como realizado ou reagende" : ""} <span style={{ fontWeight: 400, fontSize: 13, color: "var(--ink-faint)" }}>· {cs.length} cliente(s)</span></div>
          {cs.map((c: any) => <CartaoCk key={c.id} c={c} aba={aba} />)}
        </div>) :
      lista.length ? lista.map((c: any) => <CartaoCk key={c.id} c={c} aba={aba} />) : <div className="empty">{todos.length ? "Nenhum cliente neste filtro." : "Nenhum cliente ainda — importe a planilha do sistema interno."}</div>}
      {f === "sem_retorno" && <AvisarSemRetorno />}
      {R.ehGestao() && lista.length > 1 && <div style={{ marginTop: 12 }}><button className="btn danger sm" onClick={() => setModal(<ConfirmaExcluir ids={lista.map((c: any) => c.id)} rotulo={`os ${lista.length} clientes deste filtro`} forte />)}>🗑 Excluir os {lista.length} clientes deste filtro</button></div>}
      </>}
    </section>
  );
}

function CartaoCk({ c, aba }: any) {
  const { abrirDetalhe, setModal, executar, st, toast, irPara } = useApp() as any;
  const k = ck(c), e = etapaCk(c), g = grupoCk(c), [nome, cor0] = ETAPA_CK[e] || [e, "var(--line)"];
  const segura = cfgAgenda(st).seguraDias, venc = reservaVencida(c, cfgAgenda(st)), atrasoV = diasDesde(k.ultimoContato) - segura;
  const liberar = () => { if (confirm("🔓 Liberar a agenda de " + c.cliente + "?\n\nO horário de " + fmtDateTime(k.proposta) + (k.propostaProjetista ? " com " + k.propostaProjetista : "") + " fica livre e o cliente vai para “Enviada · sem resposta”, guardando a data que foi oferecida. O histórico das tentativas fica salvo.")) executar(() => A.checklistRegistrar(c.id, { acao: "liberar" }), "Agenda liberada — cliente foi para Enviada · sem resposta"); };
  const renovar = () => executar(() => A.checklistRegistrar(c.id, { acao: "renovar" }), "Reserva renovada por mais " + segura + " dias");
  const conf = CONF_CK[k.confirmacao || ""] || CONF_CK[""];
  const cor = g === "agendado" ? conf[1] : cor0;
  const atrasado = retornoVencido(c);
  const notas = (k.notas || []).length;
  return (
    <div className="card" style={{ padding: "12px 16px", marginBottom: 10, borderLeft: `5px solid ${cor}` }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        {g === "agendado" && k.agendadoPara && <DataGrande v={k.agendadoPara} />}
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 700, fontSize: 15, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {/* o nome abre a ficha do cliente, em qualquer etapa do checklist */}
            <button type="button" onClick={() => abrirDetalhe(c.id)} title="Abrir a ficha do cliente"
              style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", cursor: "pointer", textAlign: "left", textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: 3 }}>{c.cliente}</button>
            <span style={{ fontWeight: 700, fontSize: 12.5, padding: "1px 8px", borderRadius: 6, background: "var(--surface-2)", border: "1px solid var(--line)" }}>Venda {c.pedido}</span>
            {/* na busca o cliente vem de qualquer etapa: diz logo em qual ele está */}
            {aba === "busca" && <span style={{ fontWeight: 800, fontSize: 12.5, padding: "1px 8px", borderRadius: 6, background: cor, color: "#fff" }}>{ETAPA_BUSCA[g] || g}{nome && nome !== (ETAPA_BUSCA[g] || g) ? " · " + nome : ""}</span>}
            <Selo360 c={c} />
            <span title="Cidade do cliente (base de clientes)" style={{ fontWeight: 800, fontSize: 13, padding: "1px 9px", borderRadius: 6, background: cidadeCk(c) ? "#0f5f8a" : "var(--surface-2)", color: cidadeCk(c) ? "#fff" : "var(--ink-faint)", border: cidadeCk(c) ? 0 : "1px dashed var(--line)" }}>📍 {cidadeCk(c) || "cidade não encontrada"}</span>
            {g !== "agendado" && (e === "aguardando" && k.proposta ? (k.propostaProjetista || k.projetista) && <span style={{ fontWeight: 700, fontSize: 12.5, padding: "1px 8px", borderRadius: 6, background: corProj(k.propostaProjetista || k.projetista), color: "#fff" }}>👤 {k.propostaProjetista || k.projetista}</span>
              : k.projetista && <span style={{ fontSize: 12, color: "var(--ink-faint)" }} title="Projetista de um agendamento que foi desmarcado — o cliente NÃO está agendado">agendamento anterior{k.agendaAnterior ? " " + fmtDateTime(k.agendaAnterior) : ""} com {k.projetista}</span>)}</div>
          <DadosCk c={c} />
          <AvisoVariosTickets c={c} />
          {(g === "aguardando" || e === "outra_data") && <div style={{ marginTop: 7, padding: "7px 10px", borderRadius: 8, background: "var(--st-tratativa-bg)", border: "1px solid var(--st-tratativa)", fontSize: 13.5 }}>
            <b>⏸ Motivo:</b> {motivoCk(c) || "—"}
            {k.retornarEm ? <span style={{ marginLeft: 10, ...(atrasado ? { color: "var(--danger)", fontWeight: 700 } : {}) }}>· retornar em {fmtDate(String(k.retornarEm).slice(0, 10))}{atrasado ? " (hoje/atrasado)" : ""}</span> : <span style={{ marginLeft: 10, color: "var(--ink-faint)" }}>· sem data de retorno</span>}
          </div>}
          <div style={{ fontSize: 12.5, marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {g !== "aguardando" && <span className="badge" style={{ background: cor0, color: "#fff" }}>{nome}</span>}
            {querEnc(c) && <button type="button" className="pill" onClick={() => setModal(<ModalQuerEncaixe c={c} />)} title={"Pedido em " + fmtDate(querEnc(c).em) + (querEnc(c).por ? " por " + querEnc(c).por : "") + (querEnc(c).obs ? "\n" + querEnc(c).obs : "") + "\nClique para encerrar"}
              style={{ background: "var(--danger)", color: "#fff", fontWeight: 800, border: 0, cursor: "pointer" }}>❗ SOLICITA ENCAIXE · desde {fmtDate(querEnc(c).em)}{diasDesde(querEnc(c).em) ? " (há " + diasDesde(querEnc(c).em) + "d)" : ""}{querEnc(c).obs ? " · " + String(querEnc(c).obs).slice(0, 40) : ""}</button>}
            {(g === "agendar" || e === "aguardando") && (() => { const sg = durSugeridaCk(c); return <span className="pill" style={{ fontWeight: 700 }} title={sg.cupom ? "Cupom " + fmtBRL(sg.cupom) + " → sugerido " + fmtDur(sg.min) : "Sem valor de cupom na planilha"}>⏱ {fmtDur(Number(k.duracaoMin) || sg.min)}{k.duracaoMin ? "" : sg.cupom ? " sugerido" : " (sem cupom)"}{Array.isArray(k.propostaDiasExtras) && k.propostaDiasExtras.length ? " · " + (k.propostaDiasExtras.length + 1) + " dias" : ""}</span>; })()}
            {c.status !== "concluida" && (k.foraPlanilhaAgendados || k.foraPlanilhaAgendar || k.restauradoConferir || k.foraExact) && <span className="pill" style={{ background: "var(--warn)", color: "#fff", fontWeight: 800 }}
              title={(k.foraExact ? "Não está no Exact (" + fmtDate(k.foraExact) + ")" + (k.agendaAnterior ? " — estava agendado para " + fmtDateTime(k.agendaAnterior) : "") + ". Nada foi cancelado: confira no Exact e, se o cliente desistiu, cancele na ficha.\n" : "") + (k.foraPlanilhaAgendados ? "Não veio na planilha de agendados (" + fmtDate(k.foraPlanilhaAgendados) + ") — continua agendado.\n" : "") + (k.foraPlanilhaAgendar ? "Não veio na planilha a agendar (" + fmtDate(k.foraPlanilhaAgendar) + ") — mantido porque já foi trabalhado.\n" : "") + (k.restauradoConferir ? "Tinha saído da agenda pela planilha e foi devolvido" + (k.agendaAnterior ? " (estava para " + fmtDateTime(k.agendaAnterior) + ")" : "") + ".\n" : "") + "Confira com o cliente. Veja o histórico."}>🔎 CONFERIR</span>}
            {k.exactErro ? <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800 }} title={"Não foi para o Exact: " + k.exactErro + "\nFaça a alteração também no Exact ou peça para a Gestão conferir."}>⚠️ não foi para o Exact</span>
              : k.exactPend && Date.now() - +new Date(k.exactPend) > 120e3 ? <span className="pill" style={{ background: "var(--warn)", color: "#fff", fontWeight: 800 }} title="A alteração ainda não foi confirmada pelo Exact">⏳ enviando ao Exact</span> : null}
            {Array.isArray(k.outrasVendas) && k.outrasVendas.length > 0 && <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800 }} title="A planilha trouxe outra venda deste mesmo cliente — não foi criado outro checklist. Se for duplicidade, nada a fazer; se for venda nova, faça o checklist junto.">👥 outra venda: {k.outrasVendas.join(", ")}</span>}
            {e === "aguardando" && <span>oferecido {fmtDateTime(k.proposta)} · {k.contatos || 1}º contato · há {diasDesde(k.ultimoContato)}d</span>}
            {precisaLigar(c) && <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800 }}
              title={"Já mandamos " + tentativasCk(c) + " vezes pelo WhatsApp e o cliente não respondeu nenhuma. Ligue para ele."}>
              📞 LIGAR · {tentativasCk(c)} tentativas sem resposta</span>}
            {respondeuManual(c) && <RespostaDoCliente c={c} />}
            {/* já foi abordado e não respondeu: mostra o que foi oferecido para ninguém repetir a mesma data */}
            {e === "sem_retorno" && <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 700 }}
              title={"Mensagem enviada em " + fmtDateTime(k.semRetorno?.em) + (k.semRetorno?.data ? "\nOferecemos: " + k.semRetorno.data : "") + (k.semRetorno?.projetista ? "\nProjetista: " + k.semRetorno.projetista : "") + "\nO cliente não respondeu. Ofereça uma data diferente desta."}>
              📨 enviada há {diasDesde(k.semRetorno?.em)}d{k.semRetorno?.data ? " · ofereceram " + k.semRetorno.data : ""}{(k.semRetorno?.tentativas || 1) > 1 ? " · " + k.semRetorno.tentativas + " tentativas" : ""} · sem resposta</span>}
            {k.respostaNaoLida?.em && <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800 }}
              title="A Kommo registrou resposta do cliente, mas a mensagem não chegou ao 360. Abra a conversa no WhatsApp do checklist e trate na mão.">❗ Cliente respondeu — abrir no WhatsApp</span>}
            {k.respostaCliente?.texto && k.respostaCliente.tipo === "outro" && <span className="pill" style={{ background: "var(--warn)", color: "#fff", fontWeight: 800 }}
              title={"Resposta do cliente em " + fmtDateTime(k.respostaCliente.em) + ":\n\n" + k.respostaCliente.texto}>💬 respondeu: {String(k.respostaCliente.texto).slice(0, 60)}{String(k.respostaCliente.texto).length > 60 ? "…" : ""}</span>}
            {k.confirmadoPeloCliente && <span className="pill" style={{ background: "var(--ok, #15803d)", color: "#fff", fontWeight: 800 }}
              title={"O próprio cliente confirmou pelo WhatsApp em " + fmtDateTime(k.confirmadoPeloCliente)}>✅ confirmado pelo cliente</span>}
            {venc && <span className="pill" style={{ background: "#9a3412", color: "#fff", fontWeight: 800 }} title={"O cliente tinha " + segura + " dia(s) para responder. O horário continua reservado até alguém liberar ou renovar."}>⚠️ Prazo vencido{atrasoV > 0 ? " há " + atrasoV + " dia" + (atrasoV > 1 ? "s" : "") : ""}</span>}
            {g === "agendado" && Array.isArray(k.diasExtras) && k.diasExtras.length > 0 && <span className="pill" title={k.diasExtras.map((e: any) => fmtDateTime(e.data) + " · " + e.projetista).join("\n")}>📆 {k.diasExtras.length + 1} dias</span>}
            {g === "agendado" && <span className="pill" style={{ background: corProj(k.projetista), color: "#fff", fontWeight: 700 }}>{k.projetista ? "👤 " + k.projetista : "👤 sem projetista"}</span>}
            {g === "agendado" && <span className="pill" style={{ background: conf[1], color: "#fff", fontWeight: 700 }}>{conf[0]}</span>}
            {g === "agendado" && k.encaixe && <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800 }} title={k.encaixeCom || ""}>⚠️ ENCAIXE · {k.encaixeCom || "mais de um cliente no horário"}</span>}
            {k.medidaId && g !== "aguardando" && <span className="pill">{k.medidaOk ? "📐 medidas conferidas" : "📐 aguardando Medidas"}</span>}
          </div>
          {c.motivo && c.motivo !== "Venda encaminhada para o checklist" && <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 4 }}>“{String(c.motivo).slice(0, 160)}”</div>}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 420, justifyContent: "flex-end" }}>
          {/* ver o projeto antes de marcar: sem isso a pessoa agenda sem saber o que o cliente comprou */}
          <button className="btn sm" title="Imagens e arquivos da venda (orçamento, projeto, medição)" onClick={() => setModal(<ModalArquivosVenda c={c} />)}>🖼 Imagens da venda</button>
          {/* a conversa com o cliente vale em qualquer etapa: a agendar, aguardando ou já agendado */}
          {faltouCk(c) && <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800 }}
            title={"Faltou em " + (ck(c).naoCompareceu?.data ? fmtDateTime(ck(c).naoCompareceu.data) : "—")
              + (ck(c).naoCompareceu?.projetista ? " · projetista " + ck(c).naoCompareceu.projetista : "")
              + (ck(c).naoCompareceu?.obs ? "\n" + ck(c).naoCompareceu.obs : "")}>
            🚫 NÃO COMPARECEU{faltasCk(c) > 1 ? " · " + faltasCk(c) + "ª vez" : ""}</span>}
          {c.status !== "concluida" && <BotaoConversa c={c} rotulo="💬 Conversa" onModelo={() => setModal(<ModalWhats c={c} inicial={g === "agendado" ? "confirmacao" : "retorno"} />)} />}
          {g === "agendado" && !k.confirmacao && <button className="btn sm" style={{ background: "var(--wa)", color: "#fff", borderColor: "var(--wa)" }} onClick={() => setModal(<ModalWhats c={c} inicial="confirmacao" />)}>📨 Enviar confirmação</button>}
          {g === "agendado" && k.confirmacao !== "confirmada" && <button className="btn sm" style={{ background: "var(--ok, #0f8a5f)", color: "#fff", borderColor: "var(--ok, #0f8a5f)", fontWeight: 700 }} onClick={() => executar(() => A.checklistRegistrar(c.id, { acao: "presenca_confirmada" }), "Presença confirmada")}>✅ Confirmou presença</button>}
          {g === "agendado" && c.status !== "concluida" && <button className="btn sm" style={{ background: "var(--danger)", color: "#fff", borderColor: "var(--danger)" }} onClick={() => setModal(<ModalNaoPodeVir c={c} />)}>🚫 Não pode vir</button>}
          {c.status !== "concluida" && !(g === "agendado" && !k.confirmacao) && <button className="btn sm wa" style={{ background: "var(--wa)", color: "#fff", borderColor: "var(--wa)" }} onClick={() => setModal(<ModalWhats c={c} />)}>{["sem_retorno", "respondeu"].includes(e) ? "📅 Enviar nova data" : "📨 Enviar mensagem"}</button>}
          {e === "aguardando" && k.proposta && c.status !== "concluida" && <button className="btn sm" style={venc ? { background: "#9a3412", color: "#fff", borderColor: "#9a3412", fontWeight: 700 } : undefined} onClick={liberar} title="Libera o horário oferecido e o cliente volta para A agendar">🔓 Liberar agenda</button>}
          {e === "aguardando" && k.proposta && c.status !== "concluida" && venc && <button className="btn sm" style={{ color: "#9a3412", borderColor: "#9a3412", fontWeight: 700 }} onClick={renovar} title={"Mantém o horário por mais " + segura + " dias"}>🔁 Renovar +{segura} dias</button>}
          {g === "agendar" && <button className="btn sm" onClick={() => setModal(<ModalResultado c={c} inicial="espera" />)}>⏸ Aguardando</button>}
          {c.status !== "concluida" && !querEnc(c) && ["agendar", "aguardando", "agendado"].includes(g) && <button className="btn sm" style={{ color: "var(--danger)", borderColor: "var(--danger)", fontWeight: 700 }} onClick={() => setModal(<ModalQuerEncaixe c={c} />)} title="Cliente quer ser antecipado se abrir vaga">❗ Solicita encaixe</button>}
          {g === "agendado" && aba !== "confirmar" && <button className="btn sm" onClick={() => setModal(<Modal titulo={"Alterar agenda · " + c.cliente + " · venda " + c.pedido} onFechar={() => setModal(null)}><EditorAgenda c={c} /></Modal>)}>✏️ Projetista / horário</button>}
          {g === "agendado" && aba !== "confirmar" && <button className="btn sm" onClick={() => setModal(<ModalResultado c={c} inicial="desmarcar" />)}>❌ Desmarcar</button>}
          <button className="btn sm" onClick={() => setModal(<ModalResultado c={c} />)}>{c.status === "concluida" ? "Reabrir" : g === "agendado" ? "Realizado / outros" : "Registrar resultado"}</button>
          {c.status !== "concluida" && g !== "agendar" && <button className="btn sm" onClick={() => setModal(<ModalFinalizarCk c={c} />)}>✓ Finalizar atendimento</button>}
          {k.termo && (k.termo.ambientes || []).length > 0 && <button className="btn sm" title={(k.termo.finalizadoEm ? "Termo finalizado em " + fmtDateTime(k.termo.finalizadoEm) : "Rascunho do projetista") + (k.termo.salvoPor ? " · " + k.termo.salvoPor : "")}
            onClick={() => abrirTermo({ ...c, ...k, vendedor: k.planilha?.vendedor, local: k.local }, k.termo, k.projetista || "", toast)}>📄 Termo{k.termo.finalizadoEm ? "" : " (rascunho)"}</button>}
          <button className="btn ghost sm" onClick={() => setModal(<ModalNotas c={c} />)} title="Mensagens enviadas e anotações">📝{notas ? " " + notas : ""}</button>
          {(g === "agendado" || c.status === "concluida") && <button className="btn sm primary" onClick={() => irPara("projetista_ck", { abrirCk: c.id })} title="Abrir a tela de trabalho do checklist (ambientes, conferência, contrato)">🧑‍💻 Tela do checklist</button>}
          <button className="btn ghost sm" onClick={() => abrirDetalhe(c.id)}>Ficha</button>
          <button className="btn ghost sm" title="Excluir cliente do checklist" style={{ color: "var(--danger)" }} onClick={() => setModal(<ConfirmaExcluir ids={[c.id]} rotulo={c.cliente + " (venda " + c.pedido + ")"} />)}>🗑</button>
        </div>
      </div>
    </div>
  );
}

/** mensagens enviadas pelo 360 e anotações/mensagens coladas pela equipe */
export function NotasCk({ c }: any) {
  const notas = [...(ck(c).notas || [])].reverse();
  const [abrir, setAbrir] = useState<Record<number, boolean>>({});
  if (!notas.length) return <div className="hint">Nenhuma mensagem salva ainda.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {notas.map((n: any, i: number) => { const longo = String(n.texto || "").length > 280; return (
        <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 11px", background: n.tipo === "whats" ? "var(--st-concluida-bg)" : "var(--surface-2)" }}>
          <div style={{ fontSize: 11.5, color: "var(--ink-faint)", marginBottom: 4 }}>{n.tipo === "whats" ? "💬 Enviado pelo 360" : "📝 Colado / anotado"} · {n.por || "—"} · {fmtDateTime(n.em)}</div>
          <div style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{longo && !abrir[i] ? String(n.texto).slice(0, 280) + "…" : n.texto}</div>
          {longo && <button className="btn ghost sm" style={{ marginTop: 4 }} onClick={() => setAbrir(x => ({ ...x, [i]: !x[i] }))}>{abrir[i] ? "ver menos" : "ver tudo"}</button>}
        </div>); })}
    </div>
  );
}
// encerra o atendimento do cliente no checklist (ex.: pedido aberto pelo call center) — o texto fica no histórico e o call center vê
/** marca / encerra o pedido de encaixe (cliente quer ser antecipado se abrir vaga) */
export function ModalQuerEncaixe({ c }: any) {
  const { setModal, executar } = useApp() as any;
  const q = querEnc(c); const [desde, setDesde] = useState(hojeISO()); const [obs, setObs] = useState("");
  const fechar = () => setModal(null);
  const ir = async (p: any, ok: string) => { if (await executar(() => A.checklistRegistrar(c.id, { acao: "quer_encaixe", ...p }), ok)) fechar(); };
  return (
    <Modal titulo={"❗ Solicita encaixe · " + c.cliente} onFechar={fechar}>
      {q ? <>
        <p style={{ marginTop: 0 }}>Pedido de encaixe desde <b>{fmtDate(q.em)}</b>{q.por ? " · marcado por " + q.por : ""}.{q.obs ? <><br /><span className="hint">{q.obs}</span></> : null}</p>
        <div className="field full"><label>Observação <span className="hint">(opcional)</span></label><input value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: antecipado para 14/10 às 09:00" /></div>
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <button className="btn primary" onClick={() => ir({ ativo: false, antecipado: true, obs }, "Encaixe atendido")}>✅ Cliente foi antecipado</button>
          <button className="btn" onClick={() => ir({ ativo: false, obs }, "Pedido de encaixe removido")}>Remover o pedido</button>
          <button className="btn ghost" onClick={fechar}>Cancelar</button>
        </div>
      </> : <>
        <p style={{ marginTop: 0 }}>O cliente aceitou a data, mas pediu para ser <b>antecipado se abrir vaga</b>. Ele fica sinalizado em vermelho e entra no filtro “❗ Solicitam encaixe”, do pedido mais antigo para o mais novo.</p>
        <div className="grid">
          <div className="field"><label>Data em que pediu</label><input type="date" value={desde} max={hojeISO()} onChange={e => setDesde(e.target.value)} /></div>
          <div className="field full"><label>Observação <span className="hint">(disponibilidade do cliente)</span></label><input value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: pode qualquer manhã; avisar com 1 dia" /></div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button className="btn primary" style={{ background: "var(--danger)", borderColor: "var(--danger)" }} onClick={() => ir({ ativo: true, desde, obs }, "Cliente marcado: solicita encaixe")}>❗ Marcar solicita encaixe</button>
          <button className="btn ghost" onClick={fechar}>Cancelar</button>
        </div>
      </>}
    </Modal>
  );
}

export function ModalFinalizarCk({ c }: any) {
  const { setModal, executar } = useApp() as any;
  const [tx, setTx] = useState("");
  const fechar = () => setModal(null);
  return (
    <Modal titulo={"Finalizar atendimento · " + c.cliente} onFechar={fechar}>
      <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 0 }}>{["realizado", "desistiu"].includes(c.tratativa?.checklist?.etapa) ? <>Encerra este atendimento.</> : <>Responde o pedido{c.setor && /call center/i.test(c.setor) ? " do call center" : ""} — <b>o checklist continua na agenda</b> como está (agendado não é desmarcado).</>} Escreva o que foi resolvido / informado ao cliente — fica no histórico.</p>
      <div className="field"><textarea value={tx} onChange={e => setTx(e.target.value)} placeholder="Ex.: checklist agendado para 04/11 às 11h com o Cleberson" autoFocus /></div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button className="btn primary" disabled={tx.trim().length < 3} onClick={async () => { if (await executar(() => A.finalizarAtendimento(c.id, tx.trim()), "Atendimento finalizado")) fechar(); }}>✓ Finalizar atendimento</button>
        <button className="btn ghost" onClick={fechar}>Cancelar</button>
      </div>
    </Modal>
  );
}

export function ModalNotas({ c }: any) {
  const { setModal, toast, recarregar, st } = useApp() as any;
  const atual = st.chamados.find((x: any) => x.id === c.id) || c;
  const [txt, setTxt] = useState(""); const [ind, setInd] = useState(false);
  const fechar = () => setModal(null);
  async function salvar() {
    if (!txt.trim()) { toast("Cole ou escreva a mensagem"); return; }
    setInd(true);
    try { await A.checklistRegistrar(c.id, { acao: "nota", texto: txt }); await recarregar(); setTxt(""); toast("Mensagem salva no cliente"); }
    catch (x: any) { toast(x.message); } finally { setInd(false); }
  }
  return (
    <Modal titulo={"Mensagens e anotações · " + c.cliente} onFechar={fechar}>
      <div className="field" style={{ marginBottom: 10 }}><label>Colar a mensagem enviada / conversa com o cliente, ou escrever uma anotação</label>
        <textarea rows={6} value={txt} onChange={e => setTxt(e.target.value)} placeholder="Cole aqui o que foi conversado no WhatsApp, o que o cliente respondeu ou qualquer informação importante" /></div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}><button className="btn primary" disabled={ind} onClick={salvar}>{ind ? "Salvando…" : "Salvar no cliente"}</button><button className="btn ghost" onClick={fechar}>Fechar</button></div>
      <NotasCk c={atual} />
    </Modal>
  );
}

// data e hora do checklist em destaque
function DataGrande({ v }: { v: string }) {
  const d = parseData(v), dia = String(v).slice(0, 10), passou = dia < hoje(), ehHoje = dia === hoje();
  const cor = passou ? "var(--danger)" : ehHoje ? "var(--st-concluida)" : "var(--primary)";
  return (
    <div style={{ minWidth: 96, textAlign: "center", borderRadius: 12, padding: "8px 10px", background: cor, color: "#fff", lineHeight: 1.15 }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5 }}>{ehHoje ? "HOJE" : DIAS[d.getDay()].split("-")[0]}</div>
      <div style={{ fontSize: 26, fontWeight: 800 }}>{d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</div>
      <div style={{ fontSize: 18, fontWeight: 700 }}>{d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</div>
    </div>
  );
}

// dados do cliente vindos da planilha (ou da inclusão manual)
/** 🖼 Arquivos e imagens da venda, para quem agenda ver o projeto ANTES de marcar o horário.
 *  Mesma busca que o projetista já usa (arquivos da venda no Exact + o que está no 360): sem isso
 *  a pessoa marca no escuro, sem saber o tamanho do projeto nem o que falar com o cliente. */
type AbaArq = "arquivos" | "dados";
function ModalArquivosVenda({ c, aba = "arquivos" }: any) {
  const { setModal } = useApp() as any;
  const [arqs, setArqs] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [abaArq, setAbaArq] = useState<AbaArq>(aba);
  useEffect(() => {
    let vivo = true;
    A.ckArquivos(c.id)
      .then((d: any) => { if (vivo) setArqs(d); })
      .catch((e: any) => { if (vivo) setErro(e.message || "Não consegui buscar os arquivos"); });
    return () => { vivo = false; };
  }, [c.id]);
  // ao fechar o visualizador, volta para esta lista em vez de fechar tudo
  const ver = (a: any, lista: any[]) => setModal(<Visualizar a={a} c={c} lista={lista} onFechar={() => setModal(<ModalArquivosVenda c={c} aba={abaArq} />)} />);
  const bloco = (titulo: string, l: any[]) => l && l.length
    ? <div style={{ marginBottom: 12 }}>
        <div className="pp-tit">{titulo} ({l.length})</div>
        <div className="files">{l.map((a: any, i: number) => <Arquivo key={String(a.fonte) + a.id + i} a={a} c={c} onVer={() => ver(a, l)} />)}</div>
      </div>
    : null;
  const vazio = arqs && !arqs.venda.length && !arqs.medicao.length && !arqs.m360.length && !arqs.ck.length;
  return <Modal titulo={"🗂 Venda " + c.pedido + " · " + c.cliente} onFechar={() => setModal(null)}>
    <style>{CSS_PJ}</style>
    {/* mesma visão do projetista: quem agenda precisa saber o tamanho do projeto antes de marcar */}
    <div className="chips" style={{ margin: "0 0 10px" }}>
      {([["arquivos", "🖼 Arquivos e imagens"], ["dados", "🧾 Dados da venda"]] as [AbaArq, string][]).map(([k, l]) =>
        <button key={k} className={"chip" + (abaArq === k ? " on" : "")} onClick={() => setAbaArq(k)}>{l}</button>)}
    </div>
    {abaArq === "dados"
      ? <DadosVenda d={arqs?.dados} carregando={arqs === null && !erro} erro={erro} c={c} />
      : erro ? <div className="hint">{erro}</div>
      : !arqs ? <div className="hint">Buscando no Exact…</div>
      : vazio ? <div className="hint">Nenhum arquivo encontrado para esta venda.</div>
      : <>
          {bloco("📄 Da venda (orçamento, projeto, imagens)", arqs.venda)}
          {bloco("📐 Da medição", arqs.medicao)}
          {bloco("📐 Medidas feitas no 360", arqs.m360)}
          {bloco("📎 Do checklist", arqs.ck)}
          {arqs.espelhoEm && <div className="hint">O Exact não respondeu agora — esta é a cópia guardada no 360 em {fmtDateTime(arqs.espelhoEm)}.</div>}
        </>}
  </Modal>;
}

/** agrupa os checklists abertos por cliente, devolvendo só os grupos com mais de um ticket */
function gruposDuplicados(todos: any[]) {
  const abertos = (todos || []).filter((c: any) => c.tipo === "checklist" && c.status !== "concluida");
  const vistos = new Set<string>(), grupos: any[][] = [];
  for (const c of abertos) {
    if (vistos.has(c.id)) continue;
    const irm = irmaosCk(c, abertos);
    if (!irm.length) { vistos.add(c.id); continue; }
    const g = [c, ...irm];
    g.forEach(x => vistos.add(x.id));
    grupos.push(g);
  }
  return grupos;
}

/** Painel da gestão: todos os clientes com mais de um checklist aberto, para resolver de uma vez. */
function PainelDuplicados() {
  const { st, setModal } = useApp() as any;
  const grupos = gruposDuplicados(st.chamados);
  if (!grupos.length) return null;
  const decidido = (g: any[]) => g.some((x: any) => ck(x).duplicadoDe || ck(x).unificadoEm || ck(x).unificados)
    || g.every((x: any) => ck(x).duplicadoLiberado);
  const pendentes = grupos.filter(g => !decidido(g));
  return (
    <div className="card" style={{ padding: "10px 14px", margin: "14px 0 0", borderLeft: "5px solid " + (pendentes.length ? "var(--danger)" : "var(--line)") }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 14, color: pendentes.length ? "var(--danger)" : "var(--ink)" }}>
          👥 {grupos.length} cliente{grupos.length > 1 ? "s" : ""} com mais de um checklist aberto
        </b>
        <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
          {pendentes.length ? pendentes.length + " sem dizer se é a mesma visita, vendas diferentes ou lançamento repetido" : "todos já resolvidos"}
        </span>
        <button className="btn sm" onClick={() => setModal(<ModalDuplicados grupos={grupos} />)}>Resolver</button>
      </div>
    </div>
  );
}

/**
 * Painel da gestão: cada cliente com mais de um checklist aberto, e o que já foi decidido.
 * Abre a mesma escolha do cartão, grupo por grupo — não decide nada sozinho, porque unificar
 * ou separar depende de saber se é a mesma obra, e isso só a operação sabe.
 */
function ModalDuplicados({ grupos }: { grupos: any[][] }) {
  const { setModal } = useApp() as any;
  const etiqueta = (g: any[]) => {
    if (g.some((x: any) => ck(x).unificados)) return ["🔗 mesma visita", "var(--st-concluida)"];
    if (g.every((x: any) => ck(x).duplicadoLiberado)) return ["✅ atendidos em separado", "var(--st-concluida)"];
    if (g.some((x: any) => ck(x).duplicadoDe)) return ["🔁 lançamento repetido", "var(--ink-faint)"];
    return ["⏳ falta decidir", "var(--danger)"];
  };
  return (
    <Modal titulo="Clientes com mais de um checklist" onFechar={() => setModal(null)}>
      <p className="hint" style={{ marginTop: 0 }}>
        Mais de um ticket não quer dizer duplicidade: pode ser a mesma obra lançada duas vezes, podem ser
        vendas diferentes (uma empresa com vários apartamentos), ou pode ser engano do vendedor. Enquanto
        ninguém diz o que é, só um ticket de cada cliente fala com ele — assim ninguém recebe duas datas.
      </p>
      <div className="grid">
        {grupos.map(g => {
          const [rot, cor] = etiqueta(g);
          return (
            <div key={g[0].id} className="full" style={{ padding: "8px 11px", borderRadius: 8, border: "1px solid var(--line)", marginBottom: 8 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                <b style={{ fontSize: 14, flex: 1, minWidth: 160 }}>{g[0].cliente}</b>
                <span className="pill" style={{ background: cor, color: "#fff", fontWeight: 700 }}>{rot}</span>
                <button className="btn sm" onClick={() => setModal(<ModalResolverTickets grupo={g} />)}>Resolver</button>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 3 }}>
                {g.map((x: any) => {
                  const kk = ck(x);
                  return x.id + (x.pedido ? " (venda " + x.pedido + ")" : "")
                    + (cupomCk(x) ? " · " + fmtBRL(cupomCk(x)) : "")
                    + (kk.agendadoPara ? " · agendado " + fmtDateTime(kk.agendadoPara) : "")
                    + (kk.unificadoEm ? " · unificado em " + kk.unificadoEm : "")
                    + (kk.duplicadoDe ? " · repetido de " + kk.duplicadoDe : "");
                }).join("  |  ")}
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

/**
 * Vários tickets do mesmo cliente — o aviso no cartão.
 *
 * Isto NÃO é necessariamente duplicidade. Uma empresa com 4 apartamentos tem 4 checklists
 * de verdade, e quem compra a cozinha num mês e os quartos no outro também. A primeira versão
 * tratava todo cliente repetido como duplicata e travava o envio: em 01/12 a Stela tentou
 * cinco vezes mandar pelo ALM-9326 e foi barrada nas cinco, sem nenhuma saída na tela.
 *
 * Agora o aviso mostra os tickets e oferece os três caminhos: mesma visita (unificar),
 * vendas diferentes (atender separado) ou lançamento repetido (duplicado). Até alguém
 * decidir, só o principal fala com o cliente — é o que evita duas datas para a mesma pessoa.
 */
function AvisoVariosTickets({ c }: any) {
  const { st, setModal, executar, abrirDetalhe } = useApp() as any;
  const irmaos = irmaosCk(c, st.chamados);
  const k = ck(c);
  const uniEm = String(k.unificadoEm || "");
  const unificados: any[] = Array.isArray(k.unificados) ? k.unificados : [];
  if (!irmaos.length && !uniEm && !unificados.length) return null;
  const achar = (id: string) => (st.chamados || []).find((x: any) => x.id === id) || { id };
  const cx = { marginTop: 7, padding: "8px 11px", borderRadius: 8, fontSize: 13 } as const;
  const lk = { textTransform: "none", letterSpacing: 0 } as const;

  // já decidido: mesma visita
  if (uniEm) return <div style={{ ...cx, background: "var(--surface-2)", border: "1px solid var(--line)" }}>
    <b>🔗 Mesma visita do ticket {uniEm}</b>
    <div style={{ marginTop: 3, color: "var(--ink-soft)" }}>
      O cliente recebe uma mensagem só, por lá, e o agendamento vale para os dois. Este ticket segue o principal.
    </div>
    <div style={{ marginTop: 6, display: "flex", gap: 10, flexWrap: "wrap" }}>
      <button type="button" className="lk" style={lk} onClick={() => abrirDetalhe(uniEm)}>abrir {uniEm}</button>
      <button type="button" className="lk" style={lk} onClick={() => executar(() => A.ckDesunificar(c.id), "Separado do " + uniEm + " — volta a ser agendado por si")}>separar deste</button>
    </div>
  </div>;

  if (unificados.length) return <div style={{ ...cx, background: "var(--surface-2)", border: "1px solid var(--st-concluida)" }}>
    <b>🔗 Esta visita atende {unificados.length + 1} vendas do mesmo cliente</b>
    <div style={{ marginTop: 3, color: "var(--ink-soft)" }}>
      {[c.pedido ? "venda " + c.pedido : "este ticket", ...unificados.map((u: any) => "venda " + (u.pedido || u.id))].join(" + ")}
      {" "}· cupons {fmtBRL([cupomCk(c), ...unificados.map((u: any) => Number(u.cupom) || 0)].reduce((s, v) => s + (v || 0), 0))}
      {" "}· tempo somado {fmtDur(Number(k.duracaoMin) || 0)}
    </div>
    <div style={{ marginTop: 6, display: "flex", gap: 10, flexWrap: "wrap" }}>
      {unificados.map((u: any) => <button key={u.id} type="button" className="lk" style={lk} onClick={() => abrirDetalhe(u.id)}>{u.id}</button>)}
    </div>
  </div>;

  if (k.duplicadoLiberado) return <div style={{ ...cx, background: "var(--surface-2)", border: "1px dashed var(--line)", color: "var(--ink-soft)" }}>
    ✅ Vendas diferentes do mesmo cliente — este ticket é agendado em separado.
    {irmaos.map((x: any) => <button key={x.id} type="button" className="lk" style={{ ...lk, marginLeft: 8 }} onClick={() => abrirDetalhe(x.id)}>{x.id}</button>)}
    <button type="button" className="lk" style={{ ...lk, marginLeft: 10 }} onClick={() => setModal(<ModalResolverTickets grupo={[c, ...irmaos]} />)}>rever</button>
  </div>;

  if (k.duplicadoDe) return <div style={{ ...cx, background: "var(--surface-2)", border: "1px solid var(--line)" }}>
    <b>🔁 Lançamento repetido de {String(k.duplicadoDe)}</b>
    <div style={{ marginTop: 3, color: "var(--ink-soft)" }}>Este ticket não fala com o cliente. Pode finalizar.</div>
    <div style={{ marginTop: 6, display: "flex", gap: 10, flexWrap: "wrap" }}>
      <button type="button" className="lk" style={lk} onClick={() => abrirDetalhe(String(k.duplicadoDe))}>abrir {String(k.duplicadoDe)}</button>
      <button type="button" className="lk" style={lk} onClick={() => executar(() => A.ckDuplicadoDesmarcar(c.id), "Deixou de ser duplicado")}>não é repetido</button>
    </div>
  </div>;

  // ainda sem decisão: o principal fala, os outros esperam a escolha
  const princ = principalCk(c, irmaos);
  const souPrincipal = princ?.id === c.id;
  return (
    <div style={{ ...cx, background: souPrincipal ? "var(--surface-2)" : "var(--st-tratativa-bg, rgba(255,170,0,.1))",
      border: "1px solid " + (souPrincipal ? "var(--warn)" : "var(--danger)") }}>
      <b style={{ color: souPrincipal ? "var(--ink)" : "var(--danger)" }}>
        👥 Este cliente tem {irmaos.length + 1} tickets de checklist — falta dizer o que são
      </b>
      <div style={{ marginTop: 3, color: "var(--ink-soft)" }}>
        {[c, ...irmaos].map((x: any) => (x.pedido ? "venda " + x.pedido : x.id) + (ck(x).agendadoPara ? " (agendado " + fmtDateTime(ck(x).agendadoPara) + ")" : "")).join(" · ")}.
        {souPrincipal
          ? " Pode mandar mensagem por este; os outros ficam parados até a escolha."
          : " Por enquanto a conversa vai pelo " + princ?.id + ", para o cliente não receber duas datas."}
      </div>
      <div style={{ marginTop: 6 }}>
        <button className="btn sm" onClick={() => setModal(<ModalResolverTickets grupo={[c, ...irmaos]} />)}>Resolver os {irmaos.length + 1} tickets</button>
      </div>
    </div>
  );
}

/**
 * A escolha: mesma visita, vendas diferentes, ou lançamento repetido.
 * Mostra cupom e tempo de cada ticket e o total de quem unificar, porque é o tempo somado
 * que decide se a visita cabe na agenda do projetista.
 */
function ModalResolverTickets({ grupo }: { grupo: any[] }) {
  const { setModal, executar, toast } = useApp() as any;
  const abertos = grupo.filter((x: any) => x.status !== "concluida");
  const sugerido = principalCk(abertos[0], abertos.slice(1));
  const [princ, setPrinc] = useState<string>(sugerido?.id || abertos[0]?.id || "");
  const [obs, setObs] = useState("");
  const outros = abertos.filter((x: any) => x.id !== princ);
  const minutos = (x: any) => Number(ck(x).duracaoMin) || durSugeridaCk(x).min;
  const somaMin = Math.min(660, abertos.reduce((s, x) => s + minutos(x), 0));
  const somaCupom = abertos.reduce((s, x) => s + (cupomCk(x) || 0), 0);
  const fechar = () => setModal(null);
  return (
    <Modal titulo={"Tickets de " + (abertos[0]?.cliente || "cliente")} onFechar={fechar}>
      <div className="grid">
        <div className="full" style={{ padding: "8px 11px", borderRadius: 8, border: "1px solid var(--line)" }}>
          {abertos.map((x: any) => {
            const kk = ck(x);
            return (
              <label key={x.id} style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "4px 0", cursor: "pointer", flexWrap: "wrap" }}>
                <input type="radio" name="princ" checked={princ === x.id} onChange={() => setPrinc(x.id)} />
                <b style={{ minWidth: 88 }}>{x.id}</b>
                <span style={{ fontSize: 12.5, color: "var(--ink-soft)", flex: 1, minWidth: 180 }}>
                  {x.pedido ? "venda " + x.pedido : "sem venda"}
                  {cupomCk(x) ? " · cupom " + fmtBRL(cupomCk(x)) : " · sem cupom"}
                  {" · " + fmtDur(minutos(x))}
                  {kk.agendadoPara ? " · agendado " + fmtDateTime(kk.agendadoPara) : " · " + ((ETAPA_CK[etapaCk(x)] || [])[0] || etapaCk(x))}
                </span>
              </label>
            );
          })}
          <div className="hint" style={{ marginTop: 4 }}>Marque qual ticket conduz o atendimento. O escolhido é quem fala com o cliente.</div>
        </div>

        <div className="field full"><label>Observação (vai para o histórico dos tickets)</label>
          <input value={obs} onChange={e => setObs(e.target.value)} placeholder="opcional — ex.: apartamentos 301 e 302 do mesmo contrato" /></div>

        <div className="full" style={{ display: "grid", gap: 8 }}>
          <button className="btn primary" disabled={!outros.length}
            onClick={() => executar(async () => { await A.ckUnificar(princ, outros.map(x => x.id), obs); fechar(); },
              "Unificado em " + princ + " — tempo somado para " + fmtDur(somaMin) + ", uma mensagem só")}>
            🔗 Mesma visita — unificar no {princ}
          </button>
          <div className="hint" style={{ marginTop: -4 }}>
            Uma visita atende as {abertos.length} vendas: cupons somam {fmtBRL(somaCupom)} e a agenda reserva {fmtDur(somaMin)}
            {somaMin >= 660 ? " (teto de um dia — use “dias de atendimento” se precisar de mais)" : ""}.
            O cliente recebe uma mensagem e os {abertos.length} tickets ficam agendados juntos.
          </div>

          <button className="btn" onClick={() => executar(async () => { await A.ckSeparados(abertos.map(x => x.id), obs); fechar(); },
            "Liberados: cada ticket é agendado por si")}>
            ✅ Vendas diferentes — atender cada uma em separado
          </button>
          <div className="hint" style={{ marginTop: -4 }}>
            Cada ticket volta a mandar a sua própria mensagem e a ocupar o seu horário. Use quando são obras ou
            endereços diferentes e a visita não pode ser a mesma.
          </div>

          <button className="btn ghost" disabled={!outros.length}
            onClick={() => { if (!confirm("Marcar " + outros.map(x => x.id).join(", ") + " como lançamento repetido de " + princ + "?\n\nEsses tickets param de falar com o cliente e você pode finalizá-los.")) return;
              executar(async () => { for (const x of outros) await A.ckDuplicadoMarcar(x.id, princ, obs); fechar(); },
                "Marcado como repetido — pode finalizar " + outros.map(x => x.id).join(", ")); }}>
            🔁 É o mesmo serviço lançado duas vezes
          </button>
          <div className="hint" style={{ marginTop: -4 }}>
            O vendedor abriu a venda duas vezes por engano. {outros.map(x => x.id).join(", ")} ficam calados;
            depois finalize por “Finalizar atendimento” no cartão.
          </div>
          {!outros.length && <div className="hint" style={{ color: "var(--danger)" }}>Só há um ticket aberto neste grupo.</div>}
          <button className="btn ghost" onClick={() => { toast("Nada mudou"); fechar(); }}>Decidir depois</button>
        </div>
      </div>
    </Modal>
  );
}


function DadosCk({ c }: any) {
  const { R, st } = useApp() as any;
  const k = ck(c), p = k.planilha || {};
  const venda = c.vinculadoA ? st.chamados.find((x: any) => x.id === c.vinculadoA) : null;
  const consultor = venda && venda.consultorId ? R.nomeUser(venda.consultorId) : "";
  const tels = [c.telefone, k.telefone2].filter(Boolean);
  const it = (l: string, v: any) => v ? <span><span style={{ color: "var(--ink-faint)" }}>{l}</span> {v}</span> : null;
  return (
    <>
      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 3, display: "flex", gap: "3px 14px", flexWrap: "wrap" }}>
        {it("Inclusão", c.dataVenda ? fmtDate(c.dataVenda) + " (" + diasDesde(c.dataVenda) + "d)" : "")}
        {it("Status", p.situacao)}
        {it("Vendedor", p.vendedor)}
        {it("Medidor", p.medidor || (p.minhaVisita ? "" : "—"))}
        {/* vindo do Exact, o número que chega é o bruto da venda (= cupom), não o negociado:
            nesse caso mostra só o cupom, para não repetir o mesmo valor em duas etiquetas */}
        {it("Cupom", cupomCk(c) ? fmtBRL(cupomCk(c)) : "")}
        {!(p.exact && !p.cupom) && it("Negociado", numBRL(p.valor) ? fmtBRL(numBRL(p.valor)) : "")}
        {it("Tel.", tels.join(" / "))}
        <SeloMedidaVenda peq pedido={c.pedido} />
      </div>
      {p.minhaVisita && <div style={{ marginTop: 6, padding: "6px 10px", borderRadius: 8, background: "var(--st-respondida-bg)", color: "var(--st-respondida)", fontSize: 12.5, fontWeight: 600 }}>
        🏠 Cliente Minha Visita: {p.minhaVisita}{consultor ? " · consultor " + consultor : ""} — o consultor já esteve no local (medidas feitas na visita).
        {String(p.minhaVisita).trim().toLowerCase() !== String(c.cliente).trim().toLowerCase() && " Atenção: nome do orçamento diferente do cliente pagador."}
      </div>}
    </>
  );
}

function ModalIncluir() {
  const { setModal, toast, recarregar } = useApp() as any;
  const [v, setV] = useState<any>({ numero: "", cliente: "", telefone: "", telefone2: "", inclusao: hoje(), situacao: "", vendedor: "", medidor: "", cupom: "", valor: "", minhaVisita: "", descricao: "" });
  const s = (k: string) => (e: any) => setV((x: any) => ({ ...x, [k]: e.target.value }));
  const fechar = () => setModal(null);
  async function salvar() {
    if (!v.numero.replace(/\D/g, "")) { toast("Informe o nº da venda"); return; }
    if (!v.cliente.trim()) { toast("Informe o nome do cliente"); return; }
    if ((v.telefone || v.telefone2).replace(/\D/g, "").length < 10) { toast("Informe o telefone com DDD"); return; }
    try {
      const r = await A.checklistImportar([{ ...v, manual: true }]);
      if (!r.novos) { toast("Já existe um cliente com a venda " + v.numero + " no checklist — nada foi alterado"); return; }
      await recarregar(); fechar(); toast("Cliente incluído no checklist");
    } catch (x: any) { toast(x.message); }
  }
  const F = ({ k, l, req, tipo, full }: any) => <div className={"field" + (full ? " full" : "")}><label>{l}{req && <span className="req-star"> *</span>}</label><input type={tipo || "text"} value={v[k]} onChange={s(k)} /></div>;
  return (
    <Modal titulo="Incluir cliente no checklist" onFechar={fechar}>
      <div className="grid">
        {F({ k: "cliente", l: "Nome do cliente (pagador)", req: true })}{F({ k: "numero", l: "Nº da venda", req: true })}
        {F({ k: "telefone", l: "Telefone 1", req: true })}{F({ k: "telefone2", l: "Telefone 2" })}
        {F({ k: "inclusao", l: "Data de inclusão", tipo: "date" })}{F({ k: "situacao", l: "Status" })}
        {F({ k: "vendedor", l: "Vendedor" })}{F({ k: "medidor", l: "Medidor (se tiver)" })}
        {F({ k: "cupom", l: "Valor do cupom" })}{F({ k: "valor", l: "Valor negociado" })}
        {F({ k: "minhaVisita", l: "Cliente Minha Visita (nome do orçamento)", full: true })}
        <div className="field full"><label>Observação</label><textarea value={v.descricao} onChange={s("descricao")} /></div>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Se o nº da venda já estiver no checklist, o cliente existente é mantido e nada é alterado.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button className="btn primary" onClick={salvar}>Incluir</button><button className="btn ghost" onClick={fechar}>Cancelar</button></div>
    </Modal>
  );
}

export function ConfirmaExcluir({ ids, rotulo, forte }: { ids: string[]; rotulo: string; forte?: boolean }) {
  const { setModal, toast, recarregar, fecharDetalhe } = useApp() as any;
  const [txt, setTxt] = useState(""); const [ind, setInd] = useState(false);
  const fechar = () => setModal(null);
  async function excluir() {
    setInd(true);
    try { const n = await A.checklistExcluir(ids); await recarregar(); fechar(); if (fecharDetalhe) fecharDetalhe(); toast(n + " cliente(s) excluído(s) do checklist"); }
    catch (x: any) { toast(x.message); setInd(false); }
  }
  return (
    <Modal titulo="Tem certeza?" onFechar={fechar}>
      <p style={{ fontSize: 14.5, margin: "0 0 10px" }}>Excluir <b>{rotulo}</b> do checklist?</p>
      <p style={{ fontSize: 13, color: "var(--danger)", margin: "0 0 14px" }}>O cliente e todo o histórico de contato dele no checklist serão apagados. Essa ação não pode ser desfeita.</p>
      {forte && <div className="field" style={{ marginBottom: 14 }}><label>Para confirmar, digite EXCLUIR</label><input value={txt} onChange={e => setTxt(e.target.value)} /></div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn danger" style={{ background: "var(--danger)", color: "#fff", borderColor: "var(--danger)" }} disabled={ind || (forte && txt.trim().toUpperCase() !== "EXCLUIR")} onClick={excluir}>{ind ? "Excluindo…" : "Sim, excluir"}</button>
        <button className="btn ghost" onClick={fechar}>Não, voltar</button>
      </div>
    </Modal>
  );
}

// ---------- sugestão de dias e horários livres ----------
export const AGENDA_PADRAO: any = { dias: [1, 2, 3, 4, 5], horarios: ["09:00", "11:00", "15:00", "17:00"], duracaoMin: 120, confirmarDias: 2, vagas: 1, seguraDias: 3,
  // o atendimento do projetista vai até 18:20 e estica no máximo até 19:00; almoço 13:00–15:00,
  // que nenhum atendimento atravessa. Sem isso, 4h às 11h "cabia" (comia o almoço) e 8h às 15h
  // terminava às 23:00 — os dois aconteceram de verdade na agenda.
  abre: "09:00", fecha: "19:00", almocoIni: "13:00", almocoFim: "15:00", projetistas: ["Angela", "Silvane", "Cleberson", "Gislaine", "Juliana", "Rafael", "Eduardo", "Giovanni"] };
const CORES_PROJ = ["#2f6fd6", "#c2410c", "#0f8a5f", "#8b3fd1", "#b8860b", "#d6336c", "#0e7490", "#4d5b7c"];
export const cfgAgenda = (st: any) => ({ ...AGENDA_PADRAO, ...(st.config.checklistAgenda || {}) });
let _projs: string[] = AGENDA_PADRAO.projetistas;
// cor fixa de cada projetista (não muda quando a ordem das colunas muda)
// As cores são as da agenda de cada projetista no Exact (GET /agenda → color): o time já se guia por elas
// e pediu para o 360 ficar igual. Conferido em 01/12/2026.
const COR_FIXA: Record<string, string> = { Angela: "#a9a9a9", Silvane: "#8b0000", Cleberson: "#2f4f4f", Gislaine: "#556b2f", Juliana: "#a0522d", Rafael: "#191970", Eduardo: "#237490", Giovanni: "#2a7be5", Wagner: "#725cad" };
export const corProj = (n?: string) => (n ? COR_FIXA[n] || CORES_PROJ[Math.max(0, _projs.indexOf(n)) % CORES_PROJ.length] : "var(--ink-faint)");
const isoDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** quem está ocupado: agendados (com ou sem projetista) + datas oferecidas que ainda esperam o cliente (reservam o projetista por alguns dias) */
type Ocup = { proj: string; ini: number; fim: number; cliente: string; aguardando: boolean; vencida?: boolean; id?: string; dias?: number };
/** duração do atendimento deste cliente (minutos) — a agenda oficial tem atendimentos de 1h a 10h */
export const durCk = (c: any, cfg?: any) => Number(ck(c).duracaoMin) || (cfg?.duracaoMin) || 120;
/** valor do cupom da venda (planilha do checklist) */
/** valor do cupom da venda. Na planilha vem na coluna "Valor dos Cupons". Pela integração do Exact
 *  não vem com esse nome: o que o Exact chama de "total" é o VALOR BRUTO da venda, que é o próprio
 *  cupom — conferido em 152 de 152 vendas contra o bruto do relatório. Ele é gravado em `valor`,
 *  por isso aqui serve de cupom quando o registro veio do Exact e não há cupom próprio. */
/** três formatos convivem na base: "R$ 62.000,00" (planilha), "38000" e "33245.1" (Exact).
 *  Só trata o ponto como separador de milhar quando existe vírgula decimal. */
export const numBRL = (x: any) => {
  const v = String(x ?? "").replace(/[^\d,.-]/g, "");
  const n = parseFloat(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);
  return isNaN(n) ? 0 : n;
};
export const cupomCk = (c: any) => {
  const p = ck(c).planilha || {};
  return numBRL(p.cupom ?? ck(c).cupom ?? (p.exact ? p.valor : undefined));
};
/** duração sugerida pelo valor do cupom: até 20 mil 1h · até 50 mil 2h · até 100 mil 4h · até 150 mil 5h · até 200 mil 6h · acima 8h */
export const durPorValor = (v: number) => v <= 0 ? 0 : v <= 20000 ? 60 : v <= 50000 ? 120 : v <= 100000 ? 240 : v <= 150000 ? 300 : v <= 200000 ? 360 : 480;
export const durSugeridaCk = (c: any) => { const cupom = cupomCk(c); return { cupom, min: durPorValor(cupom) || 120 }; };
/** dias úteis seguintes no mesmo horário (atendimento em mais de um dia) */
export function diasSeguidos(data: string, n: number, dur: number, cfg: any): { data: string; duracaoMin: number }[] {
  const out: { data: string; duracaoMin: number }[] = []; if (n < 2 || (data || "").length < 16) return out;
  const d = parseData(data.slice(0, 16)); for (let i = 0; i < 30 && out.length < n - 1; i++) { d.setDate(d.getDate() + 1); if (cfg.dias.includes(d.getDay())) out.push({ data: isoDia(d) + "T" + data.slice(11, 16), duracaoMin: dur }); }
  return out;
}
/** campos "Tempo que trava a agenda" + "Dias de atendimento" (o tempo não vai para o cliente) */
export function CamposTempo({ c, dur, setDur, nDias, setNDias, data, proj }: any) {
  const { st } = useApp() as any;
  const sug = durSugeridaCk(c), cfgA = cfgAgenda(st);
  const extras = diasSeguidos(data, nDias, dur, cfgA);
  const conf = proj ? extras.filter(x => conflitosProj(st, x.data, proj, c.id, dur).some(o => !o.aguardando)) : [];
  return <>
    <div className="field"><label>Tempo de atendimento <span className="hint">(trava a agenda)</span></label>
      <select value={dur} onChange={e => setDur(Number(e.target.value))}>{Array.from(new Set([60, 120, 180, 240, 300, 360, 420, 480, 600, dur])).sort((a, b) => a - b).map(m => <option key={m} value={m}>{fmtDur(m)}{m === sug.min && sug.cupom ? " · sugerido" : ""}</option>)}</select>
      <span className="hint">{sug.cupom ? "Cupom " + fmtBRL(sug.cupom) + " → sugerido " + fmtDur(sug.min) : "Sem valor de cupom — padrão " + fmtDur(sug.min)}</span></div>
    {setNDias && <div className="field"><label>Dias de atendimento</label>
      <select value={nDias} onChange={e => setNDias(Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n === 1 ? "1 dia" : n + " dias seguidos (dias úteis)"}</option>)}</select>
      {extras.length > 0 && <span className="hint" style={conf.length ? { color: "var(--danger)", fontWeight: 600 } : {}}>Também: {extras.map(x => { const d = parseData(x.data); return DIAS[d.getDay()].slice(0, 3) + " " + d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }).join(", ")} às {data.slice(11, 16)}{conf.length ? " · ⚠️ " + proj + " já tem cliente em " + conf.length + " desses dias" : ""}</span>}</div>}
  </>;
}
const fmtBRL = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** todos os dias de atendimento de um cliente agendado: o principal (extra = -1) + os dias adicionais */
export type Atend = { slot: string; dur: number; proj: string; extra: number; n: number; total: number };
export function atendimentos(c: any, cfg?: any): Atend[] {
  // realizados continuam na agenda (a agenda do 360 tem que bater com a do Exact); só os em aberto ocupam horário futuro
  const k = ck(c); if (!["agendado", "realizado"].includes(etapaCk(c)) || !k.agendadoPara) return [];
  const ex: any[] = Array.isArray(k.diasExtras) ? k.diasExtras : [];
  const l = [{ slot: String(k.agendadoPara).slice(0, 16), dur: durCk(c, cfg), proj: k.projetista || "", extra: -1 },
    ...ex.map((e, i) => ({ slot: String(e.data).slice(0, 16), dur: Number(e.duracaoMin) || durCk(c, cfg), proj: e.projetista || k.projetista || "", extra: i }))]
    .sort((a, b) => a.slot.localeCompare(b.slot));
  return l.map((x, i) => ({ ...x, n: i + 1, total: l.length }));
}
/** dias da data oferecida (aguardando resposta): o principal + os seguintes, cada um com a duração escolhida */
export function propostaDias(c: any, cfg?: any): { slot: string; dur: number }[] {
  const k = ck(c); if (!k.proposta) return [];
  return [{ data: k.proposta, duracaoMin: durCk(c, cfg) }, ...(Array.isArray(k.propostaDiasExtras) ? k.propostaDiasExtras : [])]
    .map((x: any) => ({ slot: String(x.data).slice(0, 16), dur: Number(x.duracaoMin) || durCk(c, cfg) }));
}
export function ocupacoes(st: any, excluirId?: string): Ocup[] {
  const cfg = cfgAgenda(st); _projs = cfg.projetistas;
  const out: Ocup[] = [];
  st.chamados.forEach((c: any) => {
    if (c.tipo !== "checklist" || c.status === "concluida" || c.id === excluirId) return;
    const k = ck(c), e = etapaCk(c);
    // ticket unificado em outro acompanha o agendamento do principal, que já reserva o bloco
    // inteiro (tempo somado). Contar os dois marcaria o mesmo horário duas vezes e a agenda
    // acusaria choque do projetista consigo mesmo.
    if (k.unificadoEm) return;
    if (e === "agendado" && k.agendadoPara) atendimentos(c, cfg).forEach(a => { const ini = +parseData(a.slot); out.push({ proj: a.proj, ini, fim: ini + durRelogio(cfg, String(a.slot).slice(0, 16), a.dur) * 6e4, cliente: c.cliente, aguardando: false }); });
    // data oferecida segura o horário mesmo depois do prazo: vencida só sai da agenda quando alguém libera (ou renova)
    else if (e === "aguardando" && k.proposta) {
      const venc = diasDesde(k.ultimoContato) > cfg.seguraDias;
      [{ data: k.proposta, duracaoMin: durCk(c, cfg) }, ...(Array.isArray(k.propostaDiasExtras) ? k.propostaDiasExtras : [])].forEach((x: any) => {
        const s16 = String(x.data).slice(0, 16), ini = +parseData(s16); out.push({ proj: k.propostaProjetista || "", ini, fim: ini + durRelogio(cfg, s16, Number(x.duracaoMin) || durCk(c, cfg)) * 6e4, cliente: c.cliente, aguardando: true, vencida: venc, id: c.id, dias: diasDesde(k.ultimoContato) }); });
    }
  });
  return out;
}
/** projetistas livres num horário (atendimento de 2h; sobreposição conta como ocupado). Agendados sem projetista ocupam uma vaga qualquer. */
/** bloqueios (agenda fechada) que pegam o período [ini, fim) — do projetista ou de todos */
/** projetista temporário: só atende no período (config.periodos = { nome: { de, ate, exceto[] } }), inclusive fora dos dias padrão */
export const periodoDe = (cfg: any, proj: string) => (cfg.periodos || {})[proj] || null;
export const periodoOk = (cfg: any, proj: string, dia: string) => { const p = periodoDe(cfg, proj); return !p || (dia >= p.de && dia <= p.ate && !(p.exceto || []).includes(dia)); };
/** projetista com dias fixos da semana (config.diasProjetista = { nome: [0..6] }), ex.: Giovanni só terça e sexta */
export const diasDe = (cfg: any, proj: string): number[] | null => { const d = (cfg.diasProjetista || {})[proj]; return Array.isArray(d) && d.length ? d : null; };
export const diasOk = (cfg: any, proj: string, dia: string) => { const d = diasDe(cfg, proj); return !d || d.includes(parseData(dia + "T12:00").getDay()); };
const NOMES_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const rotuloDias = (cfg: any, proj: string) => { const d = diasDe(cfg, proj); if (!d) return ""; const n = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(x => NOMES_DIA[x]);
  return `${proj} faz checklist só ${n.length > 1 ? n.slice(0, -1).join(", ") + " e " + n[n.length - 1] : n[0]}`; };
/** projetista novo: só entra na agenda a partir de uma data (config.inicioProjetista = { nome: "AAAA-MM-DD" }), ex.: Wagner a partir de 26/10 */
export const inicioOk = (cfg: any, proj: string, dia: string) => { const d = (cfg.inicioProjetista || {})[proj]; return !d || dia >= d; };
/** quem trabalha no feriado: o feriado "de todos" não fecha a agenda dele (config.trabalhaFeriado = [nomes]) */
export const trabalhaFeriado = (cfg: any, proj: string) => !!proj && (cfg.trabalhaFeriado || []).includes(proj);
export const atendeNoDia = (cfg: any, proj: string, dia: string) => inicioOk(cfg, proj, dia) && diasOk(cfg, proj, dia) && (periodoDe(cfg, proj) ? periodoOk(cfg, proj, dia) : cfg.dias.includes(parseData(dia + "T12:00").getDay()));
export const diaComAgenda = (cfg: any, dia: string) => cfg.projetistas.some((n: string) => atendeNoDia(cfg, n, dia));
export const rotuloPeriodo = (cfg: any, proj: string) => { const p = periodoDe(cfg, proj); return p ? `${proj} atende só de ${fmtDate(p.de).slice(0, 5)} a ${fmtDate(p.ate).slice(0, 5)}${(p.exceto || []).length ? " (exceto " + p.exceto.map((x: string) => fmtDate(x).slice(0, 5)).join(", ") + ")" : ""}` : ""; };
export function bloqueiosEm(st: any, proj: string, ini: number, fim: number) {
  const tf = trabalhaFeriado(cfgAgenda(st), proj);
  return ((st.ckBloqueios || []) as any[]).filter(b => (!b.projetista || !proj || b.projetista === proj) && !(tf && !b.projetista && /feriado/i.test(b.motivo || "")) && +parseData(b.inicio) < fim && ini < +parseData(b.fim));
}
export const rotuloBloq = (b: any) => "🚫 " + b.motivo + (b.obs ? " — " + b.obs : "") + (b.projetista ? "" : " (todos)");
const hm = (s: string) => { const [h, m] = String(s || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const hhmm = (m: number) => Math.floor(m / 60) + ":" + String(Math.round(m) % 60).padStart(2, "0");
/** Minuto do dia em que o atendimento REALMENTE acaba. O almoço não impede o atendimento: ele
 *  pausa. Quem começa 11h com 4h de trabalho faz 11–13, para, e volta 15–17 — então ocupa o
 *  projetista das 11 às 17, e é por isso que precisa estar livre também DEPOIS do almoço. */
export function fimReal(cfg: any, iniMin: number, durMin: number): number {
  const aI = hm(cfg.almocoIni || "13:00"), aF = hm(cfg.almocoFim || "15:00");
  let fim = iniMin + (durMin || cfg.duracaoMin || 120);
  if (aF > aI && iniMin < aI && fim > aI) fim += aF - aI;   // atravessou o almoço: empurra o fim
  return fim;
}
/** Quantos minutos de relógio o atendimento segura o projetista (trabalho + almoço no meio). */
export const durRelogio = (cfg: any, slot: string, durMin: number) =>
  (slot || "").length < 16 ? (durMin || 120) : fimReal(cfg, hm(slot.slice(11, 16)), durMin) - hm(slot.slice(11, 16));
/** O atendimento cabe no dia? Checa o expediente e o almoço, que a conta de ocupação não
 *  enxerga — ela só compara com OUTROS atendimentos. Devolve o motivo, para a tela mostrar. */
export function cabeNoDia(cfg: any, slot: string, durMin: number): { ok: boolean; motivo: string } {
  if (!slot || slot.length < 16) return { ok: true, motivo: "" };
  const ini = hm(slot.slice(11, 16));
  const abre = hm(cfg.abre || "09:00"), fecha = hm(cfg.fecha || "19:00");
  const aI = hm(cfg.almocoIni || "13:00"), aF = hm(cfg.almocoFim || "15:00");
  if (ini < abre) return { ok: false, motivo: "começa antes das " + (cfg.abre || "09:00") };
  if (aF > aI && ini >= aI && ini < aF) return { ok: false, motivo: "começa dentro do almoço (" + (cfg.almocoIni || "13:00") + "–" + (cfg.almocoFim || "15:00") + ")" };
  const fim = fimReal(cfg, ini, durMin);
  if (fim > fecha) return { ok: false, motivo: "terminaria " + hhmm(fim) + (fim > aI && ini < aI ? " (com a parada do almoço)" : "") + ", depois das " + (cfg.fecha || "19:00") };
  return { ok: true, motivo: "" };
}
/** maior atendimento que cabe num dia (expediente menos o almoço) */
export function maiorAtendimento(cfg: any): number {
  const abre = hm(cfg.abre || "09:00"), fecha = hm(cfg.fecha || "19:00");
  const aI = hm(cfg.almocoIni || "13:00"), aF = hm(cfg.almocoFim || "15:00");
  return (fecha - abre) - (aF > aI ? aF - aI : 0);
}
export function livresNoHorario(st: any, slot: string, excluirId?: string, occ?: Ocup[], durMin?: number): { livres: string[]; ocupados: string[] } {
  const cfg = cfgAgenda(st), m = durMin || cfg.duracaoMin || 120, t = +parseData(slot.slice(0, 16));
  // tem que caber no expediente; e se pegar o almoço, o projetista fica preso até depois dele
  const cabe = cabeNoDia(cfg, slot.slice(0, 16), m);
  if (!cabe.ok) return { livres: [], ocupados: ["⛔ " + cabe.motivo] };
  const dur = durRelogio(cfg, slot.slice(0, 16), m) * 6e4;
  const no = (occ || ocupacoes(st, excluirId)).filter(o => o.ini < t + dur && t < o.fim);
  const ocupadosProj = new Set(no.filter(o => o.proj).map(o => o.proj));
  // projetistas só para emergência (ex.: gerente de loja) não entram nas sugestões — só são escolhidos à mão
  const emerg: string[] = cfg.emergencia || [];
  let livres = cfg.projetistas.filter((n: string) => !ocupadosProj.has(n) && !emerg.includes(n) && atendeNoDia(cfg, n, slot.slice(0, 10)) && !bloqueiosEm(st, n, t, t + dur).length);
  const semProj = no.filter(o => !o.proj).length;
  if (semProj) livres = livres.slice(0, Math.max(0, livres.length - semProj));
  return { livres, ocupados: no.map(o => o.cliente + (o.proj ? " · " + o.proj : "") + (o.vencida ? " ⚠️ prazo vencido — pode liberar" : o.aguardando ? " (aguardando resposta)" : "")) };
}
export function sugestoes(st: any, excluirId?: string, n = 8, projetista?: string, durMin?: number, mes?: string): { slot: string; livres: string[] }[] {
  const cfg = cfgAgenda(st), occ = ocupacoes(st, excluirId), out: { slot: string; livres: string[] }[] = [], agora = Date.now() + 2 * 36e5;
  // mes = "AAAA-MM": só os horários daquele mês; sem mês = os próximos a partir de hoje
  const ini0 = new Date(); ini0.setHours(0, 0, 0, 0);
  const base = mes ? new Date(Math.max(+ini0, +new Date(mes + "-01T00:00"))) : ini0;
  for (let i = 0; i < 62 && out.length < n; i++) {
    const d = new Date(base); d.setDate(base.getDate() + i);
    if (mes && isoDia(d).slice(0, 7) !== mes) break;
    if (!diaComAgenda(cfg, isoDia(d))) continue;
    for (const h of [...cfg.horarios].sort()) {
      const slot = isoDia(d) + "T" + h;
      if (+parseData(slot) < agora) continue;
      const { livres } = livresNoHorario(st, slot, excluirId, occ, durMin);
      if (projetista ? livres.includes(projetista) : livres.length) out.push({ slot, livres });
      if (out.length >= n) break;
    }
  }
  return out;
}
/** horários presos só por reserva vencida: o projetista ficaria livre se a reserva fosse liberada */
export function liberaveis(st: any, excluirId?: string, n = 12, durMin?: number, mes?: string, projetista?: string): { slot: string; proj: string; bloq: Ocup[] }[] {
  const cfg = cfgAgenda(st), occ = ocupacoes(st, excluirId), out: { slot: string; proj: string; bloq: Ocup[] }[] = [], agora = Date.now() + 2 * 36e5;
  const dur = (durMin || cfg.duracaoMin || 120) * 6e4, emerg: string[] = cfg.emergencia || [];
  const ini0 = new Date(); ini0.setHours(0, 0, 0, 0);
  const base = mes ? new Date(Math.max(+ini0, +new Date(mes + "-01T00:00"))) : ini0;
  for (let i = 0; i < 62 && out.length < n; i++) {
    const d = new Date(base); d.setDate(base.getDate() + i);
    if (mes && isoDia(d).slice(0, 7) !== mes) break;
    if (!diaComAgenda(cfg, isoDia(d))) continue;
    for (const h of [...cfg.horarios].sort()) {
      const slot = isoDia(d) + "T" + h, t = +parseData(slot);
      if (t < agora) continue;
      for (const p of cfg.projetistas as string[]) {
        if (projetista && p !== projetista) continue;
        if (emerg.includes(p) || !atendeNoDia(cfg, p, slot.slice(0, 10)) || bloqueiosEm(st, p, t, t + dur).length) continue;
        const meus = occ.filter(o => o.proj === p && o.ini < t + dur && t < o.fim);
        if (meus.length && meus.every(o => o.vencida)) out.push({ slot, proj: p, bloq: meus });
        if (out.length >= n) break;
      }
      if (out.length >= n) break;
    }
  }
  return out;
}
/** clientes do mesmo projetista que batem com esse horário (agendados e datas oferecidas) */
export function conflitosProj(st: any, slot: string, proj: string, excluirId?: string, durMin?: number) {
  if (!proj || (slot || "").length < 16) return [] as Ocup[];
  const ex = excluirId ? st.chamados.find((x: any) => x.id === excluirId) : null;
  const cfgC = cfgAgenda(st);
  const m = durMin || (ex ? durCk(ex, cfgC) : cfgC.duracaoMin || 120);
  const dur = durRelogio(cfgC, slot.slice(0, 16), m) * 6e4, t = +parseData(slot.slice(0, 16));
  return ocupacoes(st, excluirId).filter(o => o.proj === proj && o.ini < t + dur && t < o.fim);
}
/** aviso de encaixe: mesmo projetista com outro cliente no horário — só passa com a confirmação marcada */
export function AvisoEncaixe({ slot, proj, excluirId, ok, setOk, durMin }: { slot: string; proj: string; excluirId?: string; ok: boolean; setOk: (v: boolean) => void; durMin?: number }) {
  const { st } = useApp() as any;
  const lst = conflitosProj(st, slot, proj, excluirId, durMin);
  const bl = proj && (slot || "").length >= 16 ? bloqueiosEm(st, proj, +parseData(slot.slice(0, 16)), +parseData(slot.slice(0, 16)) + (durMin || cfgAgenda(st).duracaoMin || 120) * 6e4) : [];
  if (proj && (slot || "").length >= 10 && !periodoOk(cfgAgenda(st), proj, slot.slice(0, 10))) return <div className="full" style={{ gridColumn: "1 / -1", border: "2px solid var(--danger)", background: "var(--danger-bg)", borderRadius: 10, padding: "10px 12px", fontWeight: 700, color: "var(--danger)" }}>
    {rotuloPeriodo(cfgAgenda(st), proj)}. Escolha outro dia ou outro projetista.</div>;
  if (proj && (slot || "").length >= 10 && !diasOk(cfgAgenda(st), proj, slot.slice(0, 10))) return <div className="full" style={{ gridColumn: "1 / -1", border: "2px solid var(--danger)", background: "var(--danger-bg)", borderRadius: 10, padding: "10px 12px", fontWeight: 700, color: "var(--danger)" }}>
    {rotuloDias(cfgAgenda(st), proj)}. Escolha outro dia ou outro projetista.</div>;
  if (bl.length) return <div className="full" style={{ gridColumn: "1 / -1", border: "2px solid var(--danger)", background: "var(--danger-bg)", borderRadius: 10, padding: "10px 12px", fontWeight: 700, color: "var(--danger)" }}>
    {proj} está com a agenda fechada nesse horário: {bl.map(rotuloBloq).join(" · ")}. Escolha outro dia/horário ou reabra a agenda (no calendário).</div>;
  if (!lst.length) return null;
  const ag = lst.filter(o => !o.aguardando);
  return (
    <div className="full" style={{ gridColumn: "1 / -1", border: "2px solid var(--danger)", background: "var(--danger-bg)", borderRadius: 10, padding: "10px 12px" }}>
      <div style={{ fontWeight: 800, color: "var(--danger)", fontSize: 14 }}>⚠️ ENCAIXE — {proj} já tem {lst.length === 1 ? "outro cliente" : lst.length + " clientes"} nesse horário</div>
      <ul style={{ margin: "6px 0", paddingLeft: 18, fontSize: 13 }}>{lst.map((o, i) => <li key={i}>{o.cliente} — {new Date(o.ini).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{o.aguardando ? " (data oferecida, aguardando resposta)" : " (agendado)"}</li>)}</ul>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={ok} onChange={e => setOk(e.target.checked)} />
        Confirmo o encaixe: {proj} vai atender {lst.length + 1} clientes nesse horário{ag.length ? "" : " (o outro ainda não confirmou)"}</label>
    </div>
  );
}

const DURACOES = [60, 90, 120, 180, 240, 300, 360, 480, 600];
const fmtDur = (m: number) => (m % 60 ? (m / 60).toFixed(1).replace(".", ",") : String(m / 60)) + "h";
/** confirmação de qualquer mudança na agenda (arrastar, esticar ou editar na ficha) */
export function ModalMover({ c, data, proj, dur }: { c: any; data: string; proj: string; dur: number }) {
  const { setModal, toast, recarregar, st } = useApp() as any;
  const k = ck(c), cfg = cfgAgenda(st), durAnt = durCk(c, cfg);
  const [enc, setEnc] = useState(false); const [sal, setSal] = useState(false);
  const fechar = () => setModal(null);
  const feito = etapaCk(c) === "realizado";   // já finalizado: só o tempo muda, para abrir espaço a outro cliente
  const ag = feito ? [] : conflitosProj(st, data, proj, c.id, dur).filter(o => !o.aguardando);
  const fim = (slot: string, m: number) => new Date(+parseData(slot.slice(0, 16)) + m * 6e4).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const linha = (slot: string, p: string, m: number) => <><b>{dataLonga(slot)}</b> até {fim(slot, m)} ({fmtDur(m)}) · <b>{p || "sem projetista"}</b></>;
  async function ok() {
    if (ag.length && !enc) { toast("Marque “Confirmo o encaixe” ou escolha outro horário"); return; }
    setSal(true);
    try {
      if (feito) await A.ckFinalizadoTempo(c.id, dur);
      else await A.checklistRegistrar(c.id, { acao: "mover", data, projetista: proj, duracaoMin: dur, encaixe: enc });
      await recarregar(); fechar(); toast(feito ? (dur < durAnt ? "Horário liberado — já pode colocar outro cliente" : "Agenda alterada") : "Agenda alterada — altere também no sistema interno");
    } catch (x: any) { toast(x.message); setSal(false); }
  }
  const mudouData = data !== String(k.agendadoPara || "").slice(0, 16);
  return (
    <Modal titulo={"Confirmar alteração · " + c.cliente} onFechar={fechar}>
      <div style={{ fontSize: 14, lineHeight: 1.7 }}>
        <div><span style={{ color: "var(--ink-faint)" }}>Venda</span> <b>{c.pedido}</b></div>
        <div><span style={{ color: "var(--ink-faint)" }}>Antes:</span> {linha(String(k.agendadoPara || "").slice(0, 16), k.projetista, durAnt)}</div>
        <div><span style={{ color: "var(--ink-faint)" }}>Depois:</span> {linha(data, proj, dur)}</div>
        {mudouData && <div className="hint" style={{ fontSize: 12.5 }}>A data mudou: a confirmação de presença volta para “a confirmar”.</div>}
        {feito && <div className="hint" style={{ fontSize: 12.5 }}>✅ Checklist já finalizado: muda só o tempo na agenda do 360. O checklist continua concluído, e no Exact o horário fica como estava.</div>}
      </div>
      {!feito && <div className="grid" style={{ marginTop: 10 }}><AvisoEncaixe slot={data} proj={proj} excluirId={c.id} ok={enc} setOk={setEnc} durMin={dur} /></div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" disabled={sal} onClick={ok}>{feito && dur < durAnt ? "Liberar horário" : "OK, alterar"}</button>
      </div>
    </Modal>
  );
}
/** cupom, revertido e tempo sugerido na ficha do cliente — sem precisar abrir a área de trabalho */
export function ValoresCk({ c }: any) {
  const [v, setV] = useState<any>(undefined);
  useEffect(() => { let vivo = true; A.ckAgendaValores([c.id]).then(r => { if (vivo) setV((r || {})[c.id] || null); }).catch(() => { if (vivo) setV(null); }); return () => { vivo = false; }; }, [c.id]);
  if (v === null) return null;
  const q = (t: string, x: any) => <div style={{ flex: "1 1 130px", padding: "8px 12px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--line)" }}>
    <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{t}</div><div style={{ fontSize: 17, fontWeight: 800, whiteSpace: "nowrap" }}>{x}</div></div>;
  const rs = (n: any) => v === undefined ? "…" : n == null ? "—" : fmtBRL(Number(n));
  return <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 10px" }}>
    {q("Valor do cupom", rs(v?.cupom))}{q("Valor revertido", rs(v?.revertido))}{q("Tempo sugerido", v === undefined ? "…" : v?.sugerido ? fmtDur(v.sugerido) : "—")}</div>;
}
/** checklist já finalizado: ajusta na ficha o tempo que ele ocupa na agenda, para abrir espaço a outro cliente */
export function TempoFinalizado({ c }: any) {
  const { st, setModal } = useApp() as any;
  const k = ck(c), atual = durCk(c, cfgAgenda(st)), [dur, setDur] = useState<number>(atual);
  if (!k.agendadoPara) return null;
  return <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-2)" }}>
    <div style={{ fontWeight: 700, fontSize: 13 }}>🔓 Terminou antes? Libere o horário</div>
    <div className="hint" style={{ margin: "2px 0 8px" }}>Finalizado{k.realizadoEm ? " em " + fmtDateTime(k.realizadoEm) : ""}. Diminua o tempo na agenda para colocar outro cliente.</div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <label style={{ fontSize: 12 }}>Tempo na agenda<br /><select value={dur} onChange={e => setDur(Number(e.target.value))} style={{ width: "auto" }}>{Array.from(new Set([30, ...DURACOES, atual])).sort((a, b) => a - b).map(m => <option key={m} value={m}>{fmtDur(m)}</option>)}</select></label>
      <button className="btn primary sm" disabled={dur === atual} onClick={() => setModal(<ModalMover c={c} data={String(k.agendadoPara).slice(0, 16)} proj={k.projetista || ""} dur={dur} />)}>Salvar</button>
    </div></div>;
}
/** edição rápida na ficha: projetista, dia/horário e duração */
export function EditorAgenda({ c }: any) {
  const { st, setModal, toast } = useApp() as any;
  const k = ck(c), cfg = cfgAgenda(st);
  const [proj, setProj] = useState<string>(k.projetista || "");
  const [data, setData] = useState<string>(String(k.agendadoPara || "").slice(0, 16));
  const [dur, setDur] = useState<number>(durCk(c, cfg));
  const opDur = Array.from(new Set([...DURACOES, dur])).sort((a, b) => a - b);
  const mudou = proj !== (k.projetista || "") || data !== String(k.agendadoPara || "").slice(0, 16) || dur !== durCk(c, cfg);
  return (
    <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-2)" }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>✏️ Alterar agenda</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ fontSize: 12 }}>Projetista<br /><select value={proj} onChange={e => setProj(e.target.value)} style={{ width: "auto" }}><option value="">Selecione…</option>{cfg.projetistas.map((n: string) => <option key={n} value={n}>{n}{(cfg.emergencia || []).includes(n) ? " (emergência)" : ""}</option>)}</select></label>
        <label style={{ fontSize: 12 }}>Dia e horário<br /><input type="datetime-local" step={1800} value={data} onChange={e => setData(e.target.value)} style={{ width: "auto" }} /></label>
        <label style={{ fontSize: 12 }}>Duração<br /><select value={dur} onChange={e => setDur(Number(e.target.value))} style={{ width: "auto" }}>{opDur.map(m => <option key={m} value={m}>{fmtDur(m)}</option>)}</select></label>
        <button className="btn primary sm" disabled={!mudou} onClick={() => { if (!proj || data.length < 16) { toast("Escolha projetista, dia e horário"); return; } setModal(<ModalMover c={c} data={data} proj={proj} dur={dur} />); }}>Salvar alteração</button>
      </div>
      <DiasExtras c={c} />
    </div>
  );
}
/** cliente agendado não pode vir: remarca já uma nova data ou volta para a lista de agendamento */
export function ModalNaoPodeVir({ c }: any) {
  const { st, setModal, toast, recarregar } = useApp() as any;
  const k = ck(c), cfg = cfgAgenda(st);
  const [modo, setModo] = useState<"nova" | "lista">("nova");
  const [motivo, setMotivo] = useState("");
  const [data, setData] = useState("");
  const [proj, setProj] = useState<string>(k.projetista || "");
  const [dur, setDur] = useState<number>(durCk(c, cfg));
  const [ret, setRet] = useState("");
  const [enc, setEnc] = useState(false); const [sal, setSal] = useState(false);
  const fechar = () => setModal(null);
  async function ok() {
    if (!motivo.trim()) { toast("Informe o motivo de o cliente não poder vir"); return; }
    if (modo === "nova") {
      if (data.length < 16 || !proj) { toast("Escolha a nova data, o horário e o projetista"); return; }
      if (conflitosProj(st, data, proj, c.id, dur).some(o => !o.aguardando) && !enc) { toast("Marque “Confirmo o encaixe” ou escolha outro horário"); return; }
    }
    setSal(true);
    try {
      if (modo === "nova") await A.checklistRegistrar(c.id, { acao: "mover", data, projetista: proj, duracaoMin: dur, encaixe: enc, naoPodeVir: true, obs: motivo.trim() });
      else await A.checklistRegistrar(c.id, { acao: "desmarcar", naoPodeVir: true, obs: motivo.trim(), retornarEm: ret });
      await recarregar(); fechar();
      toast(modo === "nova" ? "Nova data agendada — altere também no sistema interno" : "Cliente voltou para a lista de agendamento — desmarque também no sistema interno");
    } catch (x: any) { toast(x.message); setSal(false); }
  }
  const opc = (v: "nova" | "lista", t: string, d: string) => (
    <label style={{ flex: 1, minWidth: 200, display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", padding: "10px 12px", borderRadius: 10, border: `2px solid ${modo === v ? "var(--brand, #00864E)" : "var(--line)"}`, background: modo === v ? "var(--surface-2)" : undefined }}>
      <input type="radio" style={{ width: "auto", marginTop: 3 }} checked={modo === v} onChange={() => setModo(v)} /><span><b>{t}</b><br /><span className="hint">{d}</span></span></label>);
  return (
    <Modal titulo={"Cliente não pode vir · " + c.cliente} onFechar={fechar}>
      <div style={{ fontSize: 13.5, marginBottom: 10 }}>Venda <b>{c.pedido}</b> · agendado para <b>{dataLonga(String(k.agendadoPara || "").slice(0, 16))}</b> com <b>{k.projetista || "—"}</b>{k.naoPodeVir ? <span className="pill" style={{ marginLeft: 8 }}>já remarcou {k.naoPodeVir}x por não poder vir</span> : null}</div>
      <div className="grid">
        <div className="field full"><label>Motivo <span className="req-star">*</span></label><input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: cliente viajando, imprevisto no trabalho, obra atrasou…" /></div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "10px 0" }}>
        {opc("nova", "📅 Agendar nova data agora", "Já combinou outro dia com o cliente")}
        {opc("lista", "↩️ Voltar para a lista de agendamento", "Ainda não tem nova data — o cliente volta para “A agendar”")}
      </div>
      {modo === "nova" ? <div className="grid">
        <div className="field"><label>Nova data e horário <span className="req-star">*</span></label><input type="datetime-local" step={1800} value={data} onChange={e => setData(e.target.value)} /></div>
        <div className="field"><label>Projetista <span className="req-star">*</span></label><select value={proj} onChange={e => setProj(e.target.value)}><option value="">Selecione…</option>{cfg.projetistas.map((n: string) => <option key={n} value={n}>{n}{(cfg.emergencia || []).includes(n) ? " (emergência)" : ""}</option>)}</select></div>
        <div className="field"><label>Duração</label><select value={dur} onChange={e => setDur(Number(e.target.value))}>{Array.from(new Set([...DURACOES, dur])).sort((a, b) => a - b).map(m => <option key={m} value={m}>{fmtDur(m)}</option>)}</select></div>
        <Sugestoes valor={data} excluirId={c.id} onPick={(v, pj) => { setData(v); if (pj) setProj(pj); }} projetista={proj} />
        <AvisoEncaixe slot={data} proj={proj} excluirId={c.id} ok={enc} setOk={setEnc} durMin={dur} />
        {Array.isArray(k.diasExtras) && k.diasExtras.length > 0 && <div className="hint" style={{ gridColumn: "1 / -1" }}>Este cliente tem mais {k.diasExtras.length} dia(s) de atendimento — confira se eles também precisam mudar (na ficha, em “Mais dias de atendimento”).</div>}
      </div> : <div className="grid">
        <div className="field"><label>Retornar o contato em <span className="hint">(vazio = volta para “A agendar” hoje)</span></label><input type="date" min={hoje()} value={ret} onChange={e => setRet(e.target.value)} /></div>
        <div className="hint" style={{ gridColumn: "1 / -1" }}>O horário fica livre na agenda{Array.isArray(k.diasExtras) && k.diasExtras.length ? " (inclusive os dias adicionais)" : ""}. A confirmação de presença é zerada.</div>
      </div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" disabled={sal} onClick={ok}>OK, confirmar</button>
      </div>
    </Modal>
  );
}
/** com as duas planilhas do Exact importadas (agendados + a agendar), o 360 segue o Exact:
 *  agendado que no Exact está "a agendar" sem data volta para a agendar; venda que não está em nenhuma das duas fica marcada CONFERIR (nunca é cancelada sozinha) */
function avisoReconciliacao(rc: any, toast: (m: string) => void) {
  if (!rc) return;
  if (!rc.feito) { setTimeout(() => toast("ℹ️ Suba também a outra planilha (agendados / a agendar) para o 360 conferir com o Exact"), 2500); return; }
  const partes: string[] = [];
  if (rc.voltaram) partes.push(`${rc.voltaram} voltaram para a agendar (Exact sem data): ${rc.listaVoltaram.join("; ")}`);
  if (rc.cancelados) partes.push(`${rc.cancelados} saíram do checklist (não estão em nenhuma planilha — cancelados): ${rc.listaCancelados.join("; ")}`);
  if (rc.conferir) partes.push(`${rc.conferir} não vieram em nenhuma planilha do Exact — NADA foi cancelado, ficaram marcados 🔎 CONFERIR: ${(rc.listaConferir || []).join("; ")}`);
  if (partes.length) setTimeout(() => alert("Conferência com o Exact\n\n" + partes.join("\n\n")), 300);
}
/** prévia da planilha "a agendar": novos, mantidos, que viram agendados e que serão excluídos */
/** prévia da planilha de AGENDADOS: novos, clientes com mais de um dia (identificados na coluna Data do Agendamento) e quem já está no 360 */
function ModalAgendados({ dados, todos, futuros, passados = 0, prev, novos, semData = 0 }: { dados: any[]; todos: any[]; futuros: any[]; passados?: number; prev: any; novos: any[]; semData?: number }) {
  const { setModal, toast, recarregar } = useApp() as any;
  const [sal, setSal] = useState(false); const [ver, setVer] = useState("");
  const [trocar, setTrocar] = useState(true);
  // quem não veio na planilha de agendados NUNCA sai da agenda por aqui: só fica marcado para conferir (cancelamento é feito na ficha)
  const [liberar, setLiberar] = useState(true);
  // a planilha é a agenda oficial: quem está em outra data no 360 é readequado (padrão: sim)
  const [corrigir, setCorrigir] = useState(true);
  const fechar = () => setModal(null);
  const fmt = (d: string) => d ? d.slice(8, 10) + "/" + d.slice(5, 7) + " " + d.slice(11, 16) : "";
  const dias = (d: any) => [{ data: d.agendadoPara, projetista: d.projetista }, ...d.diasExtras].map((e: any) => fmt(e.data) + (e.projetista ? " " + e.projetista : "")).join(" + ");
  const varios = futuros.filter(d => d.agendadoPara && d.diasExtras.length > 0);
  const semAgenda = futuros.filter(d => d.agendadoPara && !d.projetista);
  async function ok() {
    setSal(true);
    try {
      const r = await A.checklistImportar(futuros);
      const d = await A.checklistAgendadosPlanilha(dados, true, trocar, corrigir, liberar);
      const rc = await A.checklistRegistrarPlanilha("agendados", todos).catch(() => null);
      await recarregar(); fechar();
      avisoReconciliacao(rc, toast);
      toast(`${r.novos} novo(s) · ${d.agendar} passaram para agendado · ${d.projetista} com projetista atualizado` + (d.liberar ? ` · ${d.liberar} continuam agendados, marcados para conferir` : "") + (r.duplicados ? ` · ${r.duplicados} possível(is) duplicidade(s) não subiram` : ""));
    } catch (x: any) { toast(x.message); setSal(false); }
  }
  const L = ({ n, t, cor, lista, id }: any) => <>
    <div style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "6px 0", borderBottom: "1px solid var(--line-soft)" }}>
      <b style={{ fontSize: 20, minWidth: 48, textAlign: "right", color: cor }}>{n}</b><span style={{ flex: 1 }}>{t}</span>
      {n > 0 && lista && <button className="btn ghost sm" onClick={() => setVer(ver === id ? "" : id)}>{ver === id ? "esconder" : "ver"}</button>}
    </div>
    {ver === id && <ul style={{ maxHeight: 200, overflow: "auto", fontSize: 12.5, margin: "4px 0 8px", padding: "6px 8px 6px 26px", background: "var(--surface-2)", borderRadius: 8 }}>{lista.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
  </>;
  const Chk = ({ v, set, children }: any) => <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5, marginTop: 8, cursor: "pointer" }}><input type="checkbox" style={{ width: "auto", marginTop: 3 }} checked={v} onChange={e => set(e.target.checked)} /><span>{children}</span></label>;
  return (
    <Modal titulo="Importar planilha de agendados" onFechar={fechar}>
      <L id="n" n={novos.length} t="clientes novos vão entrar já agendados (com projetista e todos os dias)" cor="var(--st-concluida)" lista={novos.map(d => `${d.cliente} · venda ${d.numero} — ${dias(d)}${d.refeito ? " · novo agendamento (o checklist já feito desta venda continua no histórico)" : ""}`)} />
      {novos.some(d => d.refeito) && <div className="hint" style={{ margin: "2px 0 6px 58px" }}>{novos.filter(d => d.refeito).length} deles já tiveram checklist feito: o anterior é mantido e entra um agendamento novo.</div>}
      <L id="a" n={prev.agendar} t="estavam a agendar / aguardando no 360 → passam para AGENDADO" cor="var(--st-respondida)" lista={prev.listaAgendar} />
      <L id="p" n={prev.projetista} t="já agendados com projetista diferente (ou sem) da coluna Agenda → atualiza só o projetista" cor="var(--primary)" lista={prev.listaProjetista} />
      <L id="m" n={prev.maisDias} t="já agendados que ganham DIA(S) NOVO(S) da planilha (ex.: continua em outra data)" cor="var(--st-respondida)" lista={prev.listaMaisDias} />
      <L id="d" n={prev.diferentes} t={corrigir ? "agendados no 360 em OUTRA DATA → passam para a data da planilha" : "já agendados no 360 em outra data — não mudam (só para conferir)"} cor="var(--warn)" lista={prev.listaDiferentes} />
      <L id="dup" n={(prev.listaDuplicados || []).length} t={<><b>MESMO CLIENTE</b> (nome ou telefone) já tem checklist aberto com <b>outra venda</b> → <b>NÃO sobem</b>. Se for duplicidade, não faça nada; se for venda nova, o checklist normalmente é feito junto — confira na ficha do cliente</>} cor="var(--danger)" lista={prev.listaDuplicados} />
      <L id="l" n={prev.liberar} t="agendados no 360 que não vieram nesta planilha → o 360 confere com a planilha “a agendar”: se lá estiverem sem data, voltam para a agendar; se não estiverem em nenhuma das duas, ficam marcados 🔎 CONFERIR (o 360 não cancela ninguém sozinho). Até subir as duas, ficam marcados “conferir”" cor="var(--warn)" lista={prev.listaLiberar} />
      <L id="v" n={varios.length} t={<>linhas com <b>mais de um dia</b> (cada data = um dia, cada nome da Agenda = um dia)</>} lista={varios.map(d => `${d.cliente} · venda ${d.numero} — ${dias(d)}`)} />
      {(prev.desconhecidos || []).length > 0 && <div className="hint" style={{ color: "var(--warn)", marginTop: 8 }}>⚠️ Nomes na coluna Agenda que não são projetistas da agenda (ficam sem projetista): <b>{prev.desconhecidos.join(", ")}</b></div>}
      {passados > 0 && <div className="hint" style={{ marginTop: 8, fontWeight: 600 }}>⏭ {passados} linha(s) com data <b>passada</b> ficaram de fora — só entram agendamentos de hoje em diante (não criam cliente nem mudam nada no 360).</div>}
      {semData > 0 && <div className="hint" style={{ marginTop: 4 }}>{semData} linha(s) da planilha sem “Data do Agendamento” foram ignoradas (não entram no 360 por esta importação).</div>}
      {semAgenda.length > 0 && <div className="hint" style={{ marginTop: 4 }}>{semAgenda.length} linha(s) com data e sem nome na coluna Agenda.</div>}
      <div style={{ marginTop: 10, padding: 10, background: "var(--surface-2)", borderRadius: 10 }}>
        <Chk v={trocar} set={setTrocar}>Atualizar o <b>projetista</b> dos já agendados conforme a coluna <b>Agenda</b></Chk>
        {prev.diferentes > 0 && <Chk v={corrigir} set={setCorrigir}>Readequar no 360 os <b>{prev.diferentes}</b> agendados em <b>outra data</b> conforme a planilha</Chk>}
        {prev.liberar > 0 && <Chk v={liberar} set={setLiberar}>Marcar para <b>conferir</b> os <b>{prev.liberar}</b> agendados que não vieram na planilha (eles <b>não saem</b> da agenda)</Chk>}
        <div className="hint" style={{ marginTop: 8 }}>A planilha é a <b>agenda oficial</b>: entra quem é novo, os já agendados ganham os <b>dias novos</b> da planilha, quem está em <b>outra data</b> é readequado e quem <b>não veio na planilha continua agendado</b>, só marcado para conferir. Venda que já está no checklist (mesmo com data passada) nunca gera outro checklist. Checklist <b>já realizado</b> nunca é substituído: se a venda voltar com data nova, entra um agendamento novo e o anterior fica.</div>
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" disabled={sal} onClick={ok}>{sal ? "Importando…" : "OK, importar"}</button>
      </div>
    </Modal>
  );
}
function ModalSincronizar({ dados, todos, prev }: { dados: any[]; todos: any[]; prev: any }) {
  const { setModal, toast, recarregar } = useApp() as any;
  const [forcar, setForcar] = useState(false); const [sal, setSal] = useState(false); const [ver, setVer] = useState(false);
  const fechar = () => setModal(null);
  async function ok() {
    if (prev.alerta && !forcar) { toast("Marque a confirmação: é muita gente para excluir"); return; }
    setSal(true);
    try {
      const r = await A.checklistSincronizar(dados, true, forcar);
      const rc = await A.checklistRegistrarPlanilha("agendar", todos).catch(() => null);
      await recarregar(); fechar();
      avisoReconciliacao(rc, toast);
      toast(`Base atualizada: ${r.novos} novo(s) · ${r.agendar} passaram para agendado · ${r.excluir} excluído(s)` + (r.conferir ? ` · ${r.conferir} mantidos para conferir` : "") + (r.duplicados ? ` · ${r.duplicados} possível(is) duplicidade(s) não subiram` : ""));
    } catch (x: any) { toast(x.message); setSal(false); }
  }
  const L = ({ n, t, cor }: any) => <div style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "6px 0", borderBottom: "1px solid var(--line-soft)" }}><b style={{ fontSize: 20, minWidth: 48, textAlign: "right", color: cor }}>{n}</b><span>{t}</span></div>;
  return (
    <Modal titulo="Atualizar base com a planilha “a agendar”" onFechar={fechar}>
      <L n={prev.novos} t="clientes novos vão entrar" cor="var(--st-concluida)" />
      <L n={prev.mantidos} t="já estão no 360 — ficam como estão (obras, anotações e contatos são mantidos)" />
      <L n={prev.agendar} t="não estão mais na planilha, mas já tinham data oferecida → passam para AGENDADO" cor="var(--st-respondida)" />
      {(prev.duplicados || 0) > 0 && <L n={prev.duplicados} t={<><b>MESMO CLIENTE</b> (nome ou telefone) já tem checklist aberto com <b>outra venda</b> → <b>NÃO sobem</b> (duplicidade ou venda nova que faz checklist junto — confira)</>} cor="var(--danger)" />}
      <L n={prev.excluir} t="não estão mais na planilha e NUNCA foram trabalhados (sem contato, nota ou retorno) → serão EXCLUÍDOS" cor="var(--danger)" />
      {(prev.conferir || 0) > 0 && <L n={prev.conferir} t="não estão mais na planilha, mas já tiveram contato / estão esperando resposta → FICAM e são marcados “conferir”" cor="var(--warn)" />}
      {prev.comMedida > 0 && <L n={prev.comMedida} t="também saíram da planilha, mas têm medida em andamento — ficam até a medida ser concluída" />}
      {(prev.excluir > 0 || prev.agendar > 0 || prev.conferir > 0 || prev.duplicados > 0) && <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setVer(v => !v)}>{ver ? "Esconder nomes" : "Ver nomes"}</button>}
      {ver && <div style={{ maxHeight: 220, overflow: "auto", fontSize: 12.5, marginTop: 6, padding: 8, background: "var(--surface-2)", borderRadius: 8 }}>
        {prev.listaAgendar.length > 0 && <><b>Passam para agendado:</b><ul style={{ margin: "4px 0 8px", paddingLeft: 18 }}>{prev.listaAgendar.map((x: string) => <li key={x}>{x}</li>)}</ul></>}
        {(prev.listaDuplicados || []).length > 0 && <><b style={{ color: "var(--danger)" }}>Mesmo cliente — não sobem:</b><ul style={{ margin: "4px 0 8px", paddingLeft: 18 }}>{prev.listaDuplicados.map((x: string) => <li key={x}>{x}</li>)}</ul></>}
        {(prev.listaConferir || []).length > 0 && <><b style={{ color: "var(--warn)" }}>Ficam (já trabalhados) — conferir:</b><ul style={{ margin: "4px 0 8px", paddingLeft: 18 }}>{prev.listaConferir.map((x: string) => <li key={x}>{x}</li>)}</ul></>}
        {prev.listaExcluir.length > 0 && <><b style={{ color: "var(--danger)" }}>Serão excluídos:</b><ul style={{ margin: "4px 0", paddingLeft: 18 }}>{prev.listaExcluir.map((x: string) => <li key={x}>{x}</li>)}</ul></>}
      </div>}
      <div className="hint" style={{ marginTop: 8 }}>Clientes já agendados, realizados ou encerrados não são alterados.</div>
      {prev.alerta && <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, color: "var(--danger)", fontWeight: 700, fontSize: 13.5 }}><input type="checkbox" style={{ width: "auto" }} checked={forcar} onChange={e => setForcar(e.target.checked)} />Mais da metade dos clientes a agendar seria excluída. Confirmo que esta é a planilha certa.</label>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" disabled={sal} onClick={ok}>OK, atualizar base</button>
      </div>
    </Modal>
  );
}
/** chips de agenda fechada num dia (semana / mês) */
function BloqDia({ dia }: { dia: string }) {
  const { st } = useApp() as any;
  const l = bloqueiosEm(st, "", +parseData(dia + "T00:00"), +parseData(dia + "T00:00") + 864e5);
  if (!l.length) return null;
  return <>{l.map((b: any) => <div key={b.id} title={rotuloBloq(b)} style={{ fontSize: 10.5, fontWeight: 700, color: "#7a1f1f", background: "rgba(200,60,60,.12)", borderRadius: 4, padding: "1px 4px", margin: "2px 0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>🚫 {b.projetista || "Todos"} · {b.motivo}</div>)}</>;
}
const MOTIVOS_BLOQ = ["Feriado", "Folga", "Consulta", "Falta", "Férias", "Treinamento", "Outro"];
/** fechar a agenda: de um projetista ou de todos, dia(s) inteiro(s) ou um período */
function ModalBloqueio({ dia }: { dia: string }) {
  const { st, setModal, toast, recarregar } = useApp() as any;
  const cfg = cfgAgenda(st);
  const [proj, setProj] = useState(""); const [de, setDe] = useState(dia); const [ate, setAte] = useState(dia);
  const [inteiro, setInteiro] = useState(true); const [hi, setHi] = useState("09:00"); const [hf, setHf] = useState("13:00");
  const [motivo, setMotivo] = useState("Feriado"); const [obs, setObs] = useState(""); const [sal, setSal] = useState(false);
  const fechar = () => setModal(null);
  const ini = inteiro ? de + "T00:00" : de + "T" + hi, fim = inteiro ? somaDias(ate || de, 1) + "T00:00" : (ate || de) + "T" + hf;
  const afetados = st.chamados.filter((c: any) => c.tipo === "checklist" && c.status !== "concluida").flatMap((c: any) => atendimentos(c, cfg).map(a => ({ c, a })))
    .filter(({ a }: any) => (!proj || a.proj === proj) && +parseData(a.slot) < +parseData(fim) && +parseData(a.slot) + a.dur * 6e4 > +parseData(ini));
  async function ok() {
    if (!de || (!inteiro && (!hi || !hf))) { toast("Preencha as datas"); return; }
    if (+parseData(fim) <= +parseData(ini)) { toast("O fim precisa ser depois do início"); return; }
    setSal(true);
    try { await A.ckBloqueioSalvar({ projetista: proj, inicio: ini, fim, motivo, obs }); await recarregar(); fechar(); toast("Agenda fechada" + (afetados.length ? ` — ${afetados.length} agendamento(s) no período para remanejar` : "")); }
    catch (x: any) { toast(x.message); setSal(false); }
  }
  return (
    <Modal titulo="🚫 Fechar agenda" onFechar={fechar}>
      <div className="grid">
        <div className="field"><label>Projetista</label><select value={proj} onChange={e => setProj(e.target.value)}><option value="">Todos (ex.: feriado)</option>{cfg.projetistas.map((n: string) => <option key={n} value={n}>{n}</option>)}</select></div>
        <div className="field"><label>Motivo</label><select value={motivo} onChange={e => setMotivo(e.target.value)}>{MOTIVOS_BLOQ.map(m => <option key={m}>{m}</option>)}</select></div>
        <div className="field"><label>De</label><input type="date" value={de} onChange={e => { setDe(e.target.value); if (!ate || ate < e.target.value) setAte(e.target.value); }} /></div>
        <div className="field"><label>Até</label><input type="date" value={ate} min={de} onChange={e => setAte(e.target.value)} /></div>
        <label className="field full" style={{ flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer" }}><input type="checkbox" style={{ width: "auto" }} checked={inteiro} onChange={e => setInteiro(e.target.checked)} />Dia inteiro</label>
        {!inteiro && <><div className="field"><label>Das</label><input type="time" step={1800} value={hi} onChange={e => setHi(e.target.value)} /></div>
          <div className="field"><label>Até as</label><input type="time" step={1800} value={hf} onChange={e => setHf(e.target.value)} /></div></>}
        <div className="field full"><label>Observação</label><input value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: Nossa Senhora Aparecida, consulta médica…" /></div>
      </div>
      {afetados.length > 0 && <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: 8, border: "1.5px solid var(--warn)", background: "var(--st-tratativa-bg)", fontSize: 13 }}>
        <b>⚠️ {afetados.length} agendamento(s) já marcado(s) nesse período</b> — continuam na agenda; remaneje cada um (arraste no calendário ou “Cliente não pode vir”):
        <ul style={{ margin: "4px 0 0", paddingLeft: 18, maxHeight: 140, overflow: "auto" }}>{afetados.map(({ c, a }: any) => <li key={c.id + a.slot}>{fmtDateTime(a.slot)} · {a.proj || "sem projetista"} · {c.cliente} (venda {c.pedido})</li>)}</ul></div>}
      <div className="hint" style={{ marginTop: 8 }}>Com a agenda fechada, o 360 não sugere nem deixa agendar nesse período.</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" style={{ background: "var(--danger)", borderColor: "var(--danger)" }} disabled={sal} onClick={ok}>OK, fechar agenda</button>
      </div>
    </Modal>
  );
}
function ModalReabrir({ b }: { b: any }) {
  const { setModal, toast, recarregar } = useApp() as any;
  const [sal, setSal] = useState(false);
  const fechar = () => setModal(null);
  async function ok() { setSal(true); try { await A.ckBloqueioReabrir(b.id); await recarregar(); fechar(); toast("Agenda reaberta"); } catch (x: any) { toast(x.message); setSal(false); } }
  return (
    <Modal titulo="Agenda fechada" onFechar={fechar}>
      <div style={{ fontSize: 14, lineHeight: 1.8 }}>
        <div><b>{rotuloBloq(b)}</b></div>
        <div>Projetista: <b>{b.projetista || "todos"}</b></div>
        <div>De <b>{fmtDateTime(b.inicio)}</b> até <b>{fmtDateTime(b.fim)}</b></div>
        {b.criadoPor && <div className="hint">Fechada por {b.criadoPor}</div>}
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Fechar</button>
        <button className="btn primary" disabled={sal} onClick={ok}>Reabrir agenda</button>
      </div>
    </Modal>
  );
}
type DiaEx = { data: string; duracaoMin: number; projetista: string };
/** mais dias de atendimento para o mesmo cliente (checklist que não termina em um dia) */
function DiasExtras({ c }: any) {
  const { st, setModal, toast } = useApp() as any;
  const k = ck(c), cfg = cfgAgenda(st);
  const orig: DiaEx[] = (Array.isArray(k.diasExtras) ? k.diasExtras : []).map((e: any) => ({ data: String(e.data).slice(0, 16), duracaoMin: Number(e.duracaoMin) || durCk(c, cfg), projetista: e.projetista || k.projetista || "" }));
  const [l, setL] = useState<DiaEx[]>(orig);
  const mudou = JSON.stringify(l) !== JSON.stringify(orig);
  const set = (i: number, campo: keyof DiaEx, v: any) => setL(x => x.map((e, j) => j === i ? { ...e, [campo]: v } : e));
  function addDia() {
    const base = l.length ? l[l.length - 1].data : String(k.agendadoPara || "").slice(0, 16);
    const d = parseData(base.slice(0, 10)); do { d.setDate(d.getDate() + 1); } while (!cfg.dias.includes(d.getDay()) && d.getDay() !== 6);
    setL(x => [...x, { data: isoDia(d) + "T" + (base.slice(11, 16) || "09:00"), duracaoMin: durCk(c, cfg), projetista: k.projetista || "" }]);
  }
  return (
    <div style={{ marginTop: 12, borderTop: "1px dashed var(--line)", paddingTop: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>📆 Mais dias de atendimento {l.length ? <span className="pill">{l.length + 1} dias no total</span> : <span className="hint" style={{ fontWeight: 400 }}>— para checklist que precisa de mais de um dia</span>}</div>
      {l.map((e, i) => (
        <div key={i} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 6 }}>
          <b style={{ fontSize: 12.5, minWidth: 48 }}>Dia {i + 2}</b>
          <input type="datetime-local" step={1800} value={e.data} onChange={ev => set(i, "data", ev.target.value)} style={{ width: "auto", padding: "5px 8px", fontSize: 13 }} />
          <select value={e.duracaoMin} onChange={ev => set(i, "duracaoMin", Number(ev.target.value))} style={{ width: "auto", padding: "5px 8px", fontSize: 13 }}>{Array.from(new Set([...DURACOES, e.duracaoMin])).sort((a, b) => a - b).map(m => <option key={m} value={m}>{fmtDur(m)}</option>)}</select>
          <select value={e.projetista} onChange={ev => set(i, "projetista", ev.target.value)} style={{ width: "auto", padding: "5px 8px", fontSize: 13 }}>{cfg.projetistas.map((n: string) => <option key={n} value={n}>{n}{(cfg.emergencia || []).includes(n) ? " (emergência)" : ""}</option>)}</select>
          <button className="btn ghost sm" style={{ color: "var(--danger)" }} title="Remover este dia" onClick={() => setL(x => x.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn sm" onClick={addDia}>+ Adicionar dia</button>
        {mudou && <button className="btn primary sm" onClick={() => { if (l.some(e => e.data.length < 16)) { toast("Preencha dia e horário de cada dia"); return; } setModal(<ModalDias c={c} dias={l} />); }}>Salvar dias</button>}
      </div>
    </div>
  );
}
function ModalDias({ c, dias }: { c: any; dias: DiaEx[] }) {
  const { st, setModal, toast, recarregar } = useApp() as any;
  const k = ck(c), cfg = cfgAgenda(st);
  const [enc, setEnc] = useState(false); const [sal, setSal] = useState(false);
  const fechar = () => setModal(null);
  const conf = dias.map(e => conflitosProj(st, e.data, e.projetista, c.id, e.duracaoMin).filter(o => !o.aguardando));
  const algum = conf.some(x => x.length);
  const fim = (slot: string, m: number) => new Date(+parseData(slot.slice(0, 16)) + m * 6e4).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  async function ok() {
    if (algum && !enc) { toast("Marque “Confirmo o encaixe” ou escolha outro dia/horário"); return; }
    setSal(true);
    try { await A.checklistRegistrar(c.id, { acao: "dias", dias, encaixe: enc }); await recarregar(); fechar(); toast("Dias de atendimento salvos — lance também no sistema interno"); }
    catch (x: any) { toast(x.message); setSal(false); }
  }
  return (
    <Modal titulo={"Confirmar dias de atendimento · " + c.cliente} onFechar={fechar}>
      <div style={{ fontSize: 14, lineHeight: 1.8 }}>
        <div><span style={{ color: "var(--ink-faint)" }}>Venda</span> <b>{c.pedido}</b></div>
        <div>Dia 1: <b>{dataLonga(String(k.agendadoPara).slice(0, 16))}</b> até {fim(String(k.agendadoPara), durCk(c, cfg))} · {k.projetista}</div>
        {dias.map((e, i) => <div key={i} style={conf[i].length ? { color: "var(--danger)", fontWeight: 600 } : {}}>Dia {i + 2}: <b>{dataLonga(e.data)}</b> até {fim(e.data, e.duracaoMin)} · {e.projetista}{conf[i].length ? " — ⚠️ já tem " + conf[i].map(o => o.cliente).join(", ") : ""}</div>)}
        {!dias.length && <div className="hint">Os dias adicionais serão removidos — fica só o dia 1.</div>}
      </div>
      {algum && <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600, marginTop: 10, color: "var(--danger)" }}><input type="checkbox" style={{ width: "auto" }} checked={enc} onChange={e => setEnc(e.target.checked)} />Confirmo o encaixe nos dias marcados em vermelho</label>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" disabled={sal} onClick={ok}>OK, salvar</button>
      </div>
    </Modal>
  );
}

/** chips com os próximos horários livres; ao clicar escolhe a data e um projetista livre (o cliente não vê o nome) */
const MESES_NOME = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const proximosMeses = (n = 6) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); return { v: isoDia(d).slice(0, 7), l: MESES_NOME[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : "") }; });
export function Sugestoes({ valor, onPick, excluirId, projetista, durMin }: { valor: string; onPick: (v: string, proj: string) => void; excluirId?: string; projetista?: string; durMin?: number }) {
  const { st } = useApp() as any;
  const [so, setSo] = useState(false);
  const [mes, setMes] = useState("");
  const lst = sugestoes(st, excluirId, mes ? 120 : 10, so ? projetista : undefined, durMin, mes || undefined);
  const { recarregar, toast } = useApp() as any;
  const [verLib, setVerLib] = useState(false);
  const [liberando, setLiberando] = useState("");
  const lib = liberaveis(st, excluirId, mes ? 40 : 12, durMin, mes || undefined, so ? projetista : undefined);
  const usarLib = async (x: { slot: string; proj: string; bloq: Ocup[] }) => {
    const nomes = Array.from(new Set(x.bloq.map(o => o.cliente))).join(" e ");
    if (!confirm("Liberar a reserva de " + nomes + " (prazo vencido) e usar " + fmtDateTime(x.slot) + " com " + x.proj + "?\n\nO cliente vai para “Enviada · sem resposta”, com a data oferecida guardada, e o histórico fica salvo.")) return;
    setLiberando(x.slot + x.proj);
    try {
      for (const id of Array.from(new Set(x.bloq.map(o => o.id).filter(Boolean)))) await A.checklistRegistrar(id as string, { acao: "liberar" });
      await recarregar(); onPick(x.slot, x.proj); toast("Reserva de " + nomes + " liberada — horário selecionado");
    } catch (er: any) { toast(er.message || "Não foi possível liberar"); }
    finally { setLiberando(""); }
  };
  const v16 = (valor || "").slice(0, 16);
  const atual = v16.length === 16 ? livresNoHorario(st, v16, excluirId, undefined, durMin) : null;
  const conflito = atual && projetista && !atual.livres.includes(projetista);
  return (
    <div className="field full">
      <label style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>Horários livres sugeridos{durMin ? " (" + fmtDur(durMin) + ")" : ""}
        <select value={mes} onChange={e => setMes(e.target.value)} style={{ width: "auto", padding: "3px 8px", fontSize: 13, fontWeight: 400 }}><option value="">Próximos</option>{proximosMeses().map(m => <option key={m.v} value={m.v}>{m.l}</option>)}</select>
        {projetista && <span style={{ fontWeight: 400, display: "flex", gap: 5, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={so} onChange={e => setSo(e.target.checked)} />só os de {projetista}</span>}</label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", ...(mes ? { maxHeight: 260, overflowY: "auto" } : {}) }}>
        {lst.length ? lst.map(({ slot, livres }) => { const d = parseData(slot); return (
          <button type="button" key={slot} className={"chip" + (v16 === slot ? " on" : "")} title={"Livres: " + livres.join(", ")}
            onClick={() => onPick(slot, projetista && livres.includes(projetista) ? projetista : livres[0])}>
            {DIAS[d.getDay()].slice(0, 3)} {d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · <b>{slot.slice(11, 16)}</b> <span className="n">{livres.length} livre{livres.length > 1 ? "s" : ""}</span></button>); })
          : <span className="hint">{mes ? "Nenhum horário livre nesse mês para essa duração." : "Nenhum horário livre nas próximas semanas — revise em ⚙ Horários."}</span>}
      </div>
      {lib.length > 0 && <div style={{ marginTop: 8 }}>
        <button type="button" className="btn ghost sm" style={{ color: "var(--tn-grey-i)" }} onClick={() => setVerLib(!verLib)}>{verLib ? "▾" : "▸"} 🔓 Liberáveis (prazo vencido) · {lib.length}</button>
        {verLib && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6, ...(mes ? { maxHeight: 200, overflowY: "auto" } : {}) }}>
          {lib.map(x => { const d = parseData(x.slot); return (
            <button type="button" key={x.slot + x.proj} className="chip" disabled={!!liberando} style={{ background: "var(--tn-grey)", color: "var(--tn-grey-i)", borderStyle: "dashed" }}
              title={"Ocupado só por reserva vencida: " + x.bloq.map(o => o.cliente + " (sem resposta há " + (o.dias ?? 0) + "d)").join("; ") + "\nClique para liberar e usar este horário"}
              onClick={() => usarLib(x)}>
              🔓 {DIAS[d.getDay()].slice(0, 3)} {d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · <b>{x.slot.slice(11, 16)}</b> · {x.proj} <span className="n">{liberando === x.slot + x.proj ? "liberando…" : x.bloq[0].cliente.split(" ")[0]}</span></button>); })}
        </div>}
      </div>}
      {atual && <span className="hint" style={{ color: conflito || !atual.livres.length ? "var(--danger)" : "var(--ink-soft)" }}>
        {conflito ? `⚠️ ${projetista} já está ocupado nesse horário. ` : !atual.livres.length ? "⚠️ Nenhum projetista livre nesse horário. " : ""}
        {atual.livres.length ? "Livres nesse horário: " + atual.livres.join(", ") + "." : ""}{atual.ocupados.length ? " Ocupados: " + atual.ocupados.join("; ") + "." : ""}</span>}
    </div>
  );
}

// ---------- calendário: DIA por projetista (padrão do sistema interno), semana e mês ----------
const H_FIM = 19, F_ALMOCO = 0.35;
const almocoH = (h: number) => h >= 13 && h < 15;
/** Clique no cliente dentro da agenda. O projetista do checklist vai direto para a tela de
 *  trabalho dele (a área do projetista), e não para a ficha: ele não mexe na agenda, e o que
 *  ele precisa ali é o checklist do cliente — inclusive de cliente de colega. O setor Checklist
 *  e a Gestão continuam abrindo a ficha completa. */
function useCliqueNaAgenda() {
  const { abrirDetalhe, irPara, R } = useApp() as any;
  return (id: string) => {
    if (R.temAcesso("projetista_checklist") && !R.podeChecklist()) irPara("projetista_ck", { abrirCk: id });
    else abrirDetalhe(id);
  };
}

export function Calendario({ soLeitura, fonte }: { soLeitura?: boolean; fonte?: any[] } = {}) {
  const [modo, setModo] = useState<string>("dia");
  return (
    <>
      <div className="subnav" style={{ margin: "4px 0 0" }}>
        <button className={modo === "dia" ? "on" : ""} onClick={() => setModo("dia")}>Dia · por projetista</button>
        <button className={modo === "semana" ? "on" : ""} onClick={() => setModo("semana")}>Semana</button>
        <button className={modo === "mes" ? "on" : ""} onClick={() => setModo("mes")}>Mês</button>
      </div>
      {modo === "dia" ? <CalendarioDia soLeitura={soLeitura} fonte={fonte} /> : <CalendarioSemanaMes modo={modo as any} onModo={setModo} fonte={fonte} />}
    </>
  );
}
/** `soLeitura`: o projetista vê a agenda de todos para se achar, mas não arrasta nem estica nada —
 *  quem mexe na agenda é o setor Checklist. */
function CalendarioDia({ soLeitura, fonte }: { soLeitura?: boolean; fonte?: any[] } = {}) {
  const { st, R: Rg } = useApp() as any;
  const abrirDaAgenda = useCliqueNaAgenda();
  // `fonte`: o projetista não lê os chamados de checklist direto (a permissão é do setor Checklist),
  // então a agenda dele vem pronta do servidor e entra por aqui, no mesmo desenho.
  const base: any[] = fonte || st.chamados;
  const vejo = (c: any) => (fonte ? true : Rg.podeVer(c));
  const cfg = cfgAgenda(st); _projs = cfg.projetistas;
  const [dia, setDia] = useState(hoje());
  const [ocultos, setOcultos] = useState<string[]>([]);
  const [ofer, setOfer] = useState(true);
  const dur = cfg.duracaoMin || 120;
  // a agenda do dia cabe inteira na tela: a altura de cada hora se ajusta ao espaço livre (almoço fica estreito)
  const gradeRef = useRef<HTMLDivElement>(null);
  const [PX_H, setPX] = useState(60);
  const { setModal } = useApp() as any;
  const pega = useRef(0);
  const [estica, setEstica] = useState<{ id: string; fim: number } | null>(null);
  const snap = (m: number) => Math.max(H_INI * 60, Math.min(H_FIM * 60, Math.round(m / 30) * 30));
  const hhmm = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  function soltar(e: React.DragEvent, proj: string) {
    e.preventDefault();
    if (soLeitura) return;
    const id = e.dataTransfer.getData("text/plain"); const c = base.find((x: any) => x.id === id); if (!c || !proj) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const d0 = durCk(c, cfg);
    const ini = Math.max(H_INI * 60, Math.min(snap(minOf(e.clientY - r.top - pega.current)), H_FIM * 60 - d0));
    const slot = dia + "T" + hhmm(ini), k = ck(c);
    if (proj === (k.projetista || "") && slot === String(k.agendadoPara || "").slice(0, 16)) return;
    setModal(<ModalMover c={c} data={slot} proj={proj} dur={durCk(c, cfg)} />);
  }
  // estender (ou encurtar) o atendimento puxando a borda de baixo — mouse, caneta ou dedo
  function esticar(e: React.PointerEvent, c: any, ini: number, fim0: number) {
    if (soLeitura) return;
    e.preventDefault(); e.stopPropagation();
    const y0 = e.clientY; let fim = fim0;
    const yFim = yOf(fim0);
    const mv = (ev: PointerEvent) => { ev.preventDefault(); fim = Math.max(ini + 30, snap(minOf(yFim + ev.clientY - y0))); setEstica({ id: c.id, fim }); };
    const up = () => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); setEstica(null);
      if (fim !== fim0) setModal(<ModalMover c={c} data={String(ck(c).agendadoPara).slice(0, 16)} proj={ck(c).projetista || ""} dur={fim - ini} />);
    };
    window.addEventListener("pointermove", mv, { passive: false }); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  // pula só os dias sem atendimento: dia fora da configuração (ex.: sábado) aparece quando tem cliente marcado
  const diasComCliente = new Set<string>(base.filter((c: any) => c.tipo === "checklist" && (c.status !== "concluida" || etapaCk(c) === "realizado") && vejo(c)).flatMap((c: any) => {
    const e = etapaCk(c), k = ck(c);
    if (e === "agendado" || e === "realizado") return atendimentos(c, cfg).map(a => a.slot.slice(0, 10));
    return ofer && e === "aguardando" && k.proposta ? [String(k.proposta).slice(0, 10)] : [];
  }));
  const mover = (n: number) => { const d = parseData(dia); do { d.setDate(d.getDate() + n); } while (!diaComAgenda(cfg, isoDia(d)) && !diasComCliente.has(isoDia(d)) && Math.abs(+d - +parseData(dia)) < 8 * 864e5); setDia(isoDia(d)); };
  type Ev = { c: any; ini: number; fim: number; proj: string; tipo: "ag" | "of"; venc?: boolean; lane?: number; lanes?: number; extra?: number; n?: number; total?: number };
  const minDe = (slot: string) => { const d = parseData(slot); return d.getHours() * 60 + d.getMinutes(); };
  const evs: Ev[] = base.filter((c: any) => c.tipo === "checklist" && (c.status !== "concluida" || etapaCk(c) === "realizado") && vejo(c)).flatMap((c: any) => {
    const k = ck(c), e = etapaCk(c);
    if (e === "agendado" || e === "realizado") return atendimentos(c, cfg).filter(a => a.slot.slice(0, 10) === dia).map(a => { const ini = minDe(a.slot); return { c, ini, fim: ini + a.dur, proj: a.proj, tipo: "ag", extra: a.extra, n: a.n, total: a.total } as Ev; });
    // data oferecida: ocupa o mesmo tempo escolhido na mensagem (e os dias seguintes, se for mais de um dia)
    // reserva vencida (passou do prazo sem resposta): continua segurando o horário, em laranja, até alguém liberar ou renovar
    if (ofer && e === "aguardando" && k.proposta) return propostaDias(c, cfg).filter(x => x.slot.slice(0, 10) === dia).map(x => { const ini = minDe(x.slot); return { c, ini, fim: ini + x.dur, proj: k.propostaProjetista || "", tipo: "of", venc: diasDesde(k.ultimoContato) > cfg.seguraDias } as Ev; });
    return [];
  });
  // cupom, revertido e tempo sugerido de quem está na tela (dá para esconder quando o cliente estiver junto)
  const [comValor, setComValor] = useState(() => { try { return localStorage.getItem("a360-ck-valores") !== "0"; } catch { return true; } });
  const [vals, setVals] = useState<Record<string, any>>({});
  // vestígios: clientes que saíram de um horário deste dia (movido, desmarcado, em obra, desistiu…) — nunca somem em silêncio
  const [saidas, setSaidas] = useState<any[]>([]);
  useEffect(() => { let vivo = true; setSaidas([]); A.ckAgendaSaidas(dia, dia).then(r => { if (vivo) setSaidas(r || []); }).catch(() => null); return () => { vivo = false; }; }, [dia]);
  const idsDia = Array.from(new Set(evs.map(x => x.c.id as string))).sort().join(",");
  useEffect(() => { if (!idsDia) return; let vivo = true; A.ckAgendaValores(idsDia.split(",")).then(v => { if (vivo) setVals(o => ({ ...o, ...(v || {}) })); }).catch(() => null); return () => { vivo = false; }; }, [idsDia]);
  // tempo de trabalho marcado, somando todos os dias: a duração já é sem o almoço, mas há agendas gravadas
  // "das 9 às 19" (10h) — nesse caso vale só o que cabe no expediente, descontado o almoço
  const marcado = (c: any) => { const l = ["agendado", "realizado"].includes(etapaCk(c)) ? atendimentos(c, cfg) : propostaDias(c, cfg);
    return l.reduce((t, a) => { const i = minDe(a.slot), cabe = H_FIM * 60 - i - Math.max(0, 15 * 60 - Math.max(i, 13 * 60)); return t + Math.min(a.dur, Math.max(60, cabe)); }, 0); };
  const H_INI = Math.max(7, Math.min(9, ...evs.map(x => Math.floor(x.ini / 60))));
  const hAlt = (h: number) => almocoH(h) ? PX_H * F_ALMOCO : PX_H;
  const yOf = (m: number) => { let y = 0; for (let h = H_INI; h < H_FIM; h++) { const a = h * 60; if (m <= a) break; y += hAlt(h) * Math.min(1, (m - a) / 60); } return y; };
  const minOf = (y: number) => { for (let h = H_INI; h < H_FIM; h++) { const a = hAlt(h); if (y <= a) return h * 60 + Math.max(0, y) / a * 60; y -= a; } return H_FIM * 60; };
  const unidades = Array.from({ length: H_FIM - H_INI }, (_, i) => almocoH(H_INI + i) ? F_ALMOCO : 1).reduce((a, b) => a + b, 0);
  const ALTURA = yOf(H_FIM * 60);
  useEffect(() => {
    const medir = () => {
      const el = gradeRef.current; if (!el) return;
      let sc: HTMLElement | null = el.parentElement, off = 0;
      while (sc) { const o = getComputedStyle(sc).overflowY; if ((o === "auto" || o === "scroll") && sc.scrollHeight > sc.clientHeight) { off = sc.scrollTop; break; } sc = sc.parentElement; }
      const topo = el.getBoundingClientRect().top + off + (sc ? 0 : window.scrollY);
      const cab = (el.firstElementChild?.nextElementSibling as HTMLElement | null)?.offsetHeight || 30; // linha com os nomes dos projetistas
      setPX(Math.max(34, Math.min(120, Math.floor((window.innerHeight - topo - cab - 34) / unidades))));
    };
    const r = requestAnimationFrame(medir); const t = setTimeout(medir, 300);
    window.addEventListener("resize", medir); return () => { cancelAnimationFrame(r); clearTimeout(t); window.removeEventListener("resize", medir); };
  }, [unidades, ocultos.length]);
  const semProj = evs.some(x => !x.proj);
  const emergD: string[] = cfg.emergencia || [];
  // projetista temporário só aparece nos dias do período (ou se tiver cliente no dia)
  const colunas = [...cfg.projetistas.filter((n: string) => !emergD.includes(n)), ...cfg.projetistas.filter((n: string) => emergD.includes(n)), ...(semProj ? [""] : [])]
    .filter(n => !ocultos.includes(n)).filter(n => !n || ((!periodoDe(cfg, n) || periodoOk(cfg, n, dia)) && diasOk(cfg, n, dia)) || evs.some(x => x.proj === n));
  const porCol: Record<string, Ev[]> = {};
  colunas.forEach(n => {
    const l = evs.filter(x => x.proj === n).sort((a, b) => a.ini - b.ini);
    // encaixes: eventos que se sobrepõem dividem a coluna
    const fins: number[] = [];
    l.forEach(x => { let i = fins.findIndex(f => f <= x.ini); if (i < 0) { i = fins.length; fins.push(0); } fins[i] = x.fim; x.lane = i; });
    l.forEach(x => (x.lanes = Math.max(1, ...l.filter(y => y.ini < x.fim && x.ini < y.fim).map(y => (y.lane || 0) + 1))));
    porCol[n] = l;
  });
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  const horas = Array.from({ length: H_FIM - H_INI }, (_, i) => H_INI + i);
  const d = parseData(dia);
  const almoco = almocoH;
  // folha A4 (deitada) com a agenda completa do dia selecionado, uma coluna por projetista
  const { toast: avisar } = useApp() as any;
  function imprimirDia() {
    const w = window.open("", "_blank");
    if (!w) { avisar("Libere as janelas (pop-up) do navegador para imprimir"); return; }
    const e = (t: any) => String(t ?? "").replace(/[&<>"]/g, (ch: string) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[ch]);
    const corImp = (n: string) => { const c0 = n ? corProj(n) : ""; return c0 && !c0.startsWith("var(") ? c0 : "#6b7280"; };
    const d0 = +parseData(dia + "T00:00"), d1 = d0 + 864e5;
    const brl = (v: any) => v == null ? "—" : fmtBRL(Number(v));
    const cols = colunas.map(n => {
      const itens: { ini: number; html: string }[] = [];
      (porCol[n] || []).forEach(x => {
        const k = ck(x.c), feito = etapaCk(x.c) === "realizado", conf = k.confirmacao, vl = comValor ? vals[x.c.id] : null, cid = cidadeCk(x.c);
        const sit = x.tipo === "of" ? (x.venc ? "⚠️ Reserva vencida — aguardando resposta" : "⏳ Aguardando resposta do cliente")
          : feito ? "✅ Finalizado" : conf === "confirmada" ? "✅ Presença confirmada" : conf === "enviada" ? "📨 Confirmação enviada" : "❔ Presença a confirmar";
        itens.push({ ini: x.ini, html: `<div class="ev${x.tipo === "of" ? " of" : ""}${k.encaixe ? " enc" : ""}" style="border-left-color:${corImp(n)}">
          <div class="h">${hm(x.ini)} – ${hm(x.fim)}${(x.total || 1) > 1 ? ` · dia ${x.n}/${x.total}` : ""}${k.encaixe ? " · ENCAIXE" : ""}</div>
          <div class="cli">${e(x.c.cliente)}</div>
          <div>📞 ${e(fmtTel(x.c.telefone) || "sem contato")} · Venda <b>${e(x.c.pedido || "—")}</b></div>
          ${cid ? `<div>📍 ${e(cid)}</div>` : ""}
          ${k.planilha?.vendedor ? `<div>Vendedor: ${e(k.planilha.vendedor)}</div>` : ""}
          ${vl ? `<div>Cupom <b>${brl(vl.cupom)}</b> · Revert. <b>${brl(vl.revertido)}</b>${vl.sugerido ? ` · Sug. <b>${fmtDur(vl.sugerido)}</b>` : ""}</div>` : ""}
          <div class="st">${sit}</div></div>` });
      });
      if (n) bloqueiosEm(st, n, d0, d1).forEach((b: any) => { const bi = Math.max(0, (+parseData(b.inicio) - d0) / 6e4), bf = Math.min(1440, (+parseData(b.fim) - d0) / 6e4);
        itens.push({ ini: bi, html: `<div class="ev bl"><div class="h">${hm(bi)} – ${hm(bf)}</div><div>${e(rotuloBloq(b))}</div></div>` }); });
      itens.sort((a, b) => a.ini - b.ini);
      const nAg = (porCol[n] || []).filter(x => x.tipo === "ag").length;
      return `<div class="col"><div class="cab" style="border-bottom-color:${corImp(n)}"><b>${e(n || "Sem projetista")}</b><span>${nAg} agendado(s)</span></div>
        ${itens.length ? itens.map(i => i.html).join("") : `<div class="vazio">Sem clientes</div>`}</div>`;
    }).join("");
    const gerais = bloqueiosEm(st, "", d0, d1).filter((b: any) => !b.projetista).map((b: any) => `<div class="geral">${e(rotuloBloq(b))}${b.inicio.slice(11, 16) !== "00:00" || b.fim.slice(11, 16) !== "00:00" ? ` (${b.inicio.slice(11, 16)} às ${b.fim.slice(11, 16)})` : ""} — agenda fechada para todos</div>`).join("");
    const nAg = evs.filter(x => x.tipo === "ag").length, nOf = evs.filter(x => x.tipo === "of").length;
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Agenda do checklist · ${d.toLocaleDateString("pt-BR")}</title><style>
      @page{size:A4 landscape;margin:8mm}
      *{box-sizing:border-box}body{margin:0;font:11px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .topo{display:flex;align-items:flex-end;gap:12px;border-bottom:2px solid #1f6b3a;padding-bottom:5px;margin-bottom:6px}
      .topo h1{margin:0;font-size:17px;color:#1f6b3a}.topo .dia{font-size:15px;font-weight:800}.topo .tot{margin-left:auto;font-size:11.5px;text-align:right}
      .geral{background:#fde8e8;border:1px solid #c0392b;color:#8b1e1e;font-weight:700;padding:4px 8px;border-radius:5px;margin-bottom:5px}
      .grade{display:grid;grid-template-columns:repeat(${Math.max(1, colunas.length)},minmax(0,1fr));gap:5px;align-items:start}
      .col{min-width:0}.cab{display:flex;justify-content:space-between;align-items:baseline;border-bottom:3px solid;padding:2px 3px 3px;margin-bottom:4px;font-size:12px}.cab span{font-size:10px;color:#6b7280}
      .ev{border:1px solid #d1d5db;border-left:4px solid;border-radius:4px;padding:3px 5px;margin-bottom:4px;break-inside:avoid;page-break-inside:avoid;overflow-wrap:anywhere}
      .ev .h{font-weight:800;font-size:11.5px}.ev .cli{font-weight:800;text-transform:uppercase;font-size:11.5px;margin:1px 0}.ev .st{margin-top:2px;font-weight:700}
      .ev.of{background:#fff8e1;border-style:dashed}.ev.enc{outline:1.5px solid #c0392b}.ev.bl{background:#fdecec;border-color:#e3a5a5;border-left-color:#c0392b;color:#8b1e1e;font-weight:700}
      .vazio{color:#9ca3af;font-style:italic;padding:4px}.rod{margin-top:6px;font-size:9.5px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:3px}
    </style></head><body><div id="fl">
      <div class="topo"><h1>Agenda do checklist</h1><span class="dia">${DIAS[d.getDay()]}, ${d.toLocaleDateString("pt-BR")}</span>
        <span class="tot"><b>${nAg}</b> agendado(s)${ofer && nOf ? ` · <b>${nOf}</b> aguardando resposta` : ""}<br>Almoço 13h às 15h</span></div>
      ${gerais}<div class="grade">${cols}</div>
      <div class="rod">ALIANÇA 360 · impresso em ${new Date().toLocaleString("pt-BR")}${ofer ? " · tracejado amarelo = data oferecida, aguardando resposta" : ""}</div>
    </div><script>
      // cabe numa folha: se passar da altura útil da A4 deitada, reduz tudo por igual
      (function(){var f=document.getElementById("fl"),alt=Math.floor(194/25.4*96),lar=Math.floor(281/25.4*96);var z=Math.min(1,alt/f.scrollHeight,lar/f.scrollWidth);if(z<1)f.style.zoom=z;setTimeout(function(){window.focus();window.print();},400);})();
    </scr` + `ipt></body></html>`;
    w.document.open(); w.document.write(html); w.document.close();
  }
  return (
    <div className="card" style={{ padding: "8px 12px", margin: "6px 0" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
        <button className="btn sm" style={{ background: "var(--primary)", color: "var(--primary-ink)" }} onClick={() => mover(-1)}>&lt;</button>
        <button className="btn sm" style={{ background: "var(--primary)", color: "var(--primary-ink)" }} onClick={() => setDia(hoje())}>Hoje</button>
        <button className="btn sm" style={{ background: "var(--primary)", color: "var(--primary-ink)" }} onClick={() => mover(1)}>&gt;</button>
        <input type="date" value={dia} onChange={e => e.target.value && setDia(e.target.value)} style={{ width: "auto", padding: "4px 8px", borderRadius: 8 }} />
        <span style={{ width: 8 }} />
        {cfg.projetistas.map((n: string) => { const off = ocultos.includes(n); return (
          <button key={n} title={(off ? "Mostrar " : "Esconder ") + n} onClick={() => setOcultos(o => off ? o.filter(x => x !== n) : [...o, n])}
            style={{ width: 26, height: 24, borderRadius: 5, border: "none", cursor: "pointer", fontWeight: 800, color: "#fff", background: corProj(n), opacity: off ? .3 : 1 }}>{n[0]}</button>); })}
        {ocultos.length > 0 && <button className="btn ghost sm" onClick={() => setOcultos([])}>todos</button>}
        <label title="Amarelo tracejado = data oferecida, aguardando resposta do cliente · borda vermelha = encaixe" style={{ fontSize: 12, display: "flex", gap: 5, alignItems: "center", marginLeft: 6 }}><input type="checkbox" style={{ width: "auto" }} checked={ofer} onChange={e => setOfer(e.target.checked)} /><i style={{ width: 12, height: 10, borderRadius: 3, background: "#ffe8a3", border: "1.5px dashed #b8860b", display: "inline-block" }} />aguardando resposta</label>
        {Object.keys(vals).length > 0 && <label title="Mostra o cupom, o revertido e o tempo sugerido. Desmarque quando o cliente estiver vendo a tela." style={{ fontSize: 12, display: "flex", gap: 5, alignItems: "center", marginLeft: 6 }}><input type="checkbox" style={{ width: "auto" }} checked={comValor} onChange={e => { setComValor(e.target.checked); try { localStorage.setItem("a360-ck-valores", e.target.checked ? "1" : "0"); } catch { /* */ } }} />valores</label>}
        <b style={{ fontSize: 16, marginLeft: "auto" }}>{d.toLocaleDateString("pt-BR")} - {DIAS[d.getDay()]}</b>
        <span className="pill">{evs.filter(x => x.tipo === "ag").length} agendado(s)</span>
        <button className="btn sm" style={{ background: "var(--danger)", color: "#fff", borderColor: "var(--danger)" }} onClick={() => setModal(<ModalBloqueio dia={dia} />)}>🚫 Fechar agenda</button>
        <button className="btn sm" title="Abre a agenda completa deste dia numa folha A4 para imprimir (respeita os projetistas escondidos, “aguardando resposta” e “valores”)" onClick={imprimirDia}>🖨 Imprimir dia</button>
        <span className="pill" style={{ cursor: "help" }} title="Clique no cliente para abrir a ficha. Arraste o cliente para outro horário ou outra coluna para trocar o projetista; puxe a borda de baixo para aumentar ou diminuir o tempo. Toda alteração pede confirmação. Quando o projetista finaliza antes da hora, use “Liberar” no bloco (ou puxe a borda) para abrir o horário a outro cliente. Faixa hachurada estreita = almoço (13h às 15h). Clique na letra do projetista para esconder ou mostrar a coluna.">ⓘ como usar</span>
      </div>
      {bloqueiosEm(st, "", +parseData(dia + "T00:00"), +parseData(dia + "T00:00") + 864e5).filter((b: any) => !b.projetista).map((b: any) =>
        <div key={"bt" + b.id} onClick={() => setModal(<ModalReabrir b={b} />)} style={{ cursor: "pointer", margin: "0 0 6px", padding: "6px 10px", borderRadius: 8, background: "var(--danger-bg)", border: "1.5px solid var(--danger)", color: "var(--danger)", fontWeight: 800, fontSize: 13 }}>
          {rotuloBloq(b)} — agenda fechada para todos {b.inicio.slice(11, 16) !== "00:00" || b.fim.slice(11, 16) !== "00:00" ? `(${b.inicio.slice(11, 16)} às ${b.fim.slice(11, 16)})` : ""} · clique para reabrir</div>)}
      <div style={{ overflowX: "auto" }}>
        <div ref={gradeRef} style={{ display: "grid", gridTemplateColumns: `48px repeat(${colunas.length}, minmax(0, 1fr))`, minWidth: 48 + colunas.length * 104 }}>
          <div style={{ position: "sticky", left: 0, zIndex: 3, background: "var(--surface)" }} />
          {colunas.map(n => <div key={"h" + n} style={{ padding: "6px 8px", fontSize: 13, fontWeight: 700, borderBottom: `3px solid ${n ? corProj(n) : "var(--ink-faint)"}` }}>{n || "Sem projetista"}{emergD.includes(n) ? <span style={{ fontWeight: 400, fontSize: 11, color: "var(--ink-faint)" }}> · emergência</span> : null}</div>)}
          {/* horários na lateral (fixos ao rolar para o lado) */}
          <div style={{ position: "sticky", left: 0, zIndex: 3, height: ALTURA, background: "var(--surface)", borderRight: "1px solid var(--line)" }}>
            {[...horas, H_FIM].map(h => <div key={h} style={{ position: "absolute", top: Math.max(0, yOf(h * 60) - (h === H_FIM ? 14 : 0)), right: 6, fontSize: 12, fontWeight: 700, color: almoco(h) ? "var(--ink-faint)" : "var(--ink-soft)", lineHeight: "14px", background: "var(--surface)", padding: "1px 0" }}>{h}:00</div>)}
          </div>
          {colunas.map(n => (
            <div key={"c" + n} onDragOver={e => { if (n) e.preventDefault(); }} onDrop={e => soltar(e, n)}
              style={{ position: "relative", height: ALTURA, borderLeft: "1px solid var(--line)", background: "var(--surface-2)" }}>
              {horas.map(h => <div key={h} style={{ position: "absolute", top: yOf(h * 60), height: hAlt(h), left: 0, right: 0, borderTop: "1px solid var(--line-soft)", background: almoco(h) ? "repeating-linear-gradient(45deg, transparent 0 6px, rgba(128,128,128,.08) 6px 12px)" : undefined }} />)}
              {n && bloqueiosEm(st, n, +parseData(dia + "T00:00"), +parseData(dia + "T00:00") + 864e5).map((b: any) => {
                const d0 = +parseData(dia + "T00:00"), bi = Math.max(H_INI * 60, (+parseData(b.inicio) - d0) / 6e4), bf = Math.min(H_FIM * 60, (+parseData(b.fim) - d0) / 6e4);
                if (bf <= bi) return null;
                return <div key={"b" + b.id} onClick={() => setModal(<ModalReabrir b={b} />)} title={rotuloBloq(b) + " — clique para reabrir"}
                  style={{ position: "absolute", top: yOf(bi), height: Math.max(20, yOf(bf) - yOf(bi)), left: 2, right: 2, borderRadius: 4, cursor: "pointer", zIndex: 1, padding: "4px 6px", fontSize: 11.5, fontWeight: 800, color: "#7a1f1f",
                    background: "repeating-linear-gradient(45deg, rgba(200,60,60,.16) 0 8px, rgba(200,60,60,.08) 8px 16px)", border: "1.5px solid rgba(200,60,60,.5)" }}>{rotuloBloq(b)}</div>;
              })}
              {saidas.filter(v => (v.proj || "") === (n || "")).map((v: any) => {
                const ini = minDe(v.slot), fim = ini + (Number(v.dur) || dur);
                const top = yOf(Math.max(ini, H_INI * 60)), alt = Math.max(22, yOf(Math.min(fim, H_FIM * 60)) - top - 3);
                const rot: Record<string, string> = { movido: "🔁 Movido", desmarcado: "❌ Desmarcado", em_obras: "🚧 Cliente em obra", desistiu: "🚫 Desistiu / venda cancelada", voltou_oferta: "↩️ Voltou para oferta", espera: "⏸ Em espera", sem_resposta: "📵 Sem resposta" };
                const quando = new Date(v.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
                return <div key={"s" + v.id} onClick={() => abrirDaAgenda(v.chamado)} title={(rot[v.motivo] || v.motivo) + " · " + v.cliente + (v.detalhe ? " " + v.detalhe : "") + " · por " + v.por + " em " + quando}
                  style={{ position: "absolute", top, height: alt, left: 2, right: 2, borderRadius: 4, cursor: "pointer", zIndex: 0, padding: "3px 6px", fontSize: 11, lineHeight: 1.25, overflow: "hidden",
                    color: "#4b5563", background: "repeating-linear-gradient(135deg, rgba(120,120,120,.07) 0 6px, rgba(120,120,120,.02) 6px 12px)", border: "1.5px dashed #9ca3af" }}>
                  <b>{rot[v.motivo] || v.motivo}</b> · {v.cliente}{v.detalhe ? <span> {v.detalhe}</span> : null}
                  <div style={{ fontSize: 10.5, opacity: .85 }}>horário liberado · {v.por} · {quando}</div>
                </div>;
              })}
              {(porCol[n] || []).map(x0 => { let x = x0;
                const k = ck(x.c), p = k.planilha || {}, cor = n ? corProj(n) : "#6b7280";
                if (estica && estica.id === x.c.id && (x.extra ?? -1) < 0) x = { ...x, fim: estica.fim };
                const top = yOf(Math.max(x.ini, H_INI * 60)), alt = Math.max(24, yOf(Math.min(x.fim, H_FIM * 60)) - top - 3);
                const compacto = alt < (comValor ? 112 : 84), mini = alt < 44;
                const w = 100 / (x.lanes || 1), conf = k.confirmacao;
                const estreito = (x.lanes || 1) > 1;
                const vl = comValor ? vals[x.c.id] : null, mc = vl?.sugerido ? marcado(x.c) : 0, feito = etapaCk(x.c) === "realizado", pouco = !feito && !!vl?.sugerido && mc < vl.sugerido;
                // finalizou antes da hora: a partir de quando (meia hora cheia) o projetista está livre
                const fimEm = feito && k.realizadoEm ? new Date(k.realizadoEm) : null, fimOk = !!fimEm && !isNaN(+fimEm) && isoDia(fimEm) === dia;
                const livreDe = fimOk ? Math.max(x.ini + 30, Math.ceil((fimEm!.getHours() * 60 + fimEm!.getMinutes()) / 30) * 30) : 0;
                const podeLiberar = !soLeitura && feito && fimOk && (x.extra ?? -1) < 0 && livreDe < x.fim;
                const rs = (n: any) => n == null ? "—" : (compacto || estreito ? "" : "R$\u00a0") + Math.round(Number(n)).toLocaleString("pt-BR");
                const dica = vl ? "\nCupom " + (vl.cupom == null ? "não informado" : fmtBRL(Number(vl.cupom))) + "\nRevertido " + (vl.revertido == null ? "não informado" : fmtBRL(Number(vl.revertido))) + (vl.sugerido ? "\nTempo sugerido " + fmtDur(vl.sugerido) + " · marcado " + fmtDur(mc) : "") : "";
                return (
                  <div key={x.c.id + ":" + (x.extra ?? -1)} onClick={() => abrirDaAgenda(x.c.id)} title={x.c.cliente + (feito ? " — finalizado" + (fimOk ? " às " + hm(fimEm!.getHours() * 60 + fimEm!.getMinutes()) : "") : x.tipo === "ag" && (x.extra ?? -1) < 0 ? " — arraste para outro horário ou projetista" : (x.extra ?? -1) >= 0 ? " — dia adicional (altere na ficha do cliente)" : "") + dica}
                    draggable={!soLeitura && !feito && x.tipo === "ag" && (x.extra ?? -1) < 0} onDragStart={e => { e.dataTransfer.setData("text/plain", x.c.id); e.dataTransfer.effectAllowed = "move"; pega.current = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top; }}
                    style={{ position: "absolute", zIndex: 2, top: top + 1, height: alt, left: `calc(${(x.lane || 0) * w}% + 3px)`, width: `calc(${w}% - 6px)`, overflow: "hidden", cursor: "pointer",
                      borderRadius: 4, padding: "4px 6px", fontSize: 11.5, lineHeight: 1.3, color: x.tipo === "ag" ? "#fff" : x.venc ? "#7c2d12" : "#6b4a00",
                      background: x.tipo === "ag" ? cor : x.venc ? "repeating-linear-gradient(45deg,#ffedd5,#ffedd5 6px,#fed7aa 6px,#fed7aa 12px)" : "#ffe8a3", border: x.tipo === "ag" ? (k.encaixe ? "2.5px solid var(--danger)" : "none") : x.venc ? "2.5px dashed #9a3412" : `2px dashed ${cor}` }}>
                    <div style={{ fontWeight: 800, fontSize: compacto ? 11.5 : 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.tipo === "of" ? (x.venc ? "⚠️ " : "⏳ ") : k.encaixe ? "⚠️ " : ""}{hm(x.ini)} - {hm(x.fim)}{(x.total || 1) > 1 ? ` · dia ${x.n}/${x.total}` : ""}{x.tipo === "ag" && compacto ? (feito ? " ✅ feito" : conf === "confirmada" ? " ✅" : conf === "enviada" ? " 📨" : " ⏳") : ""}</div>
                    <div style={{ fontWeight: 700, textTransform: "uppercase", color: x.tipo === "ag" ? "#ffe9a8" : x.venc ? "#7c2d12" : "#3d2a00", whiteSpace: compacto ? "nowrap" : undefined, overflow: "hidden", textOverflow: "ellipsis", overflowWrap: "anywhere" }}>{x.c.cliente}</div>
                    {podeLiberar && <button className="btn sm" style={{ display: "block", width: "100%", margin: "3px 0", padding: "3px 6px", fontSize: 11.5, whiteSpace: "normal", lineHeight: 1.25 }} title="O projetista já terminou: encurta este atendimento e abre o resto do horário para outro cliente"
                      onClick={e => { e.stopPropagation(); setModal(<ModalMover c={x.c} data={String(k.agendadoPara).slice(0, 16)} proj={k.projetista || ""} dur={livreDe - x.ini} />); }}>🔓 Liberar das {hm(livreDe)}</button>}
                    {!mini && (compacto ? <>
                      {vl && <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Cup. <b>{rs(vl.cupom)}</b>{vl.sugerido ? <> · <b>{pouco ? "⚠️ " : ""}Sug. {fmtDur(vl.sugerido)}</b></> : null}</div>}
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{vl ? <>Rev. <b>{rs(vl.revertido)}</b> · </> : (fmtTel(x.c.telefone) || "sem contato") + " · "}{x.c.pedido}</div></> : <>
                      {vl && <div style={{ margin: "2px 0", padding: "2px 0", borderTop: "1px solid", borderBottom: "1px solid", borderColor: x.tipo === "ag" ? "rgba(255,255,255,.35)" : "rgba(0,0,0,.2)" }}>
                        <div>{estreito ? "Cup." : "Cupom"} <b>{rs(vl.cupom)}</b></div><div>{estreito ? "Rev." : "Revert."} <b>{rs(vl.revertido)}</b></div>
                        <div>{estreito ? "Sug." : "Tempo sug."} <b>{vl.sugerido ? fmtDur(vl.sugerido) : "—"}</b>{pouco && <b> ⚠️ marcado {fmtDur(mc)}</b>}</div></div>}
                      <div>{fmtTel(x.c.telefone) || "sem contato"}</div>
                      <div>Venda {x.c.pedido}</div>
                      {feito ? <div><b>✅ Finalizado{fimOk ? " às " + hm(fimEm!.getHours() * 60 + fimEm!.getMinutes()) : ""}</b></div> : x.tipo === "ag" ? <div><b>Presença:</b> {conf === "confirmada" ? "Confirmada ✅" : conf === "enviada" ? "Aguardando" : "A confirmar"}</div>
                        : <div style={{ fontWeight: 700 }}>{x.venc ? "⚠️ Prazo vencido — liberar ou renovar" : "Aguardando resposta"}</div>}</>)}
                    {!soLeitura && x.tipo === "ag" && (x.extra ?? -1) < 0 && <div className="ck-estica" title="Arraste para aumentar ou diminuir o tempo" draggable={false} onDragStart={e => { e.preventDefault(); e.stopPropagation(); }}
                      onClick={e => e.stopPropagation()} onPointerDown={e => esticar(e, x.c, x.ini, x.fim)}><i />{estica && estica.id === x.c.id ? <b>até {hm(x.fim)} · {Math.round((x.fim - x.ini) / 6) / 10}h</b> : <span>⇕ puxe para estender</span>}</div>}
                  </div>);
              })}
            </div>))}
        </div>
      </div>
    </div>
  );
}

// ---------- calendário (semana / mês) ----------
function CalendarioSemanaMes({ modo: modo0, onModo, fonte }: { modo: "semana" | "mes"; onModo: (m: string) => void; fonte?: any[] }) {
  const { st, R: Rg } = useApp() as any;
  const abrirDaAgenda = useCliqueNaAgenda();
  const cfg = cfgAgenda(st); _projs = cfg.projetistas;
  const modo = modo0; const setModo = (m: any) => onModo(m);
  const [ref, setRef] = useState(hoje());
  const [fp, setFp] = useState("");
  const [ofer, setOfer] = useState(true);
  const evs = (fonte || st.chamados).filter((c: any) => c.tipo === "checklist" && (c.status !== "concluida" || etapaCk(c) === "realizado") && (fonte ? true : Rg.podeVer(c))).map((c: any) => {
    const k = ck(c), e = etapaCk(c);
    if ((e === "agendado" || e === "realizado") && k.agendadoPara) return atendimentos(c, cfg).map(a => ({ c, quando: a.slot, tipo: "ag", proj: a.proj, enc: !!k.encaixe && a.extra < 0, n: a.n, total: a.total }));
    if (ofer && e === "aguardando" && k.proposta) return propostaDias(c, cfg).map(x => ({ c, quando: x.slot, tipo: "of", proj: k.propostaProjetista || "", venc: diasDesde(k.ultimoContato) > cfg.seguraDias }));
    return [];
  }).flat().filter((x: any) => !fp || x.proj === fp) as any[];
  const porDia: Record<string, any[]> = {};
  evs.forEach(x => (porDia[x.quando.slice(0, 10)] = porDia[x.quando.slice(0, 10)] || []).push(x));
  Object.values(porDia).forEach(l => l.sort((a, b) => a.quando.localeCompare(b.quando)));
  const r = parseData(ref);
  const mover = (n: number) => { const d = parseData(ref); if (modo === "semana") d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n, 1); setRef(isoDia(d)); };
  const seg = new Date(r); seg.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  const diasSemana = Array.from({ length: 7 }, (_, i) => { const d = new Date(seg); d.setDate(seg.getDate() + i); return d; }).filter(d => diaComAgenda(cfg, isoDia(d)) || (porDia[isoDia(d)] || []).length);
  const horas = Array.from(new Set([...cfg.horarios, ...diasSemana.flatMap(d => (porDia[isoDia(d)] || []).map((x: any) => x.quando.slice(11, 16)))])).sort();
  const Ev = ({ x, compacto }: any) => (
    <div onClick={() => abrirDaAgenda(x.c.id)} title={x.c.cliente + " · venda " + x.c.pedido + (x.proj ? " · " + x.proj : "")}
      style={{ cursor: "pointer", borderRadius: 7, padding: compacto ? "2px 6px" : "5px 7px", marginBottom: 4, fontSize: compacto ? 11.5 : 12.5, lineHeight: 1.25,
        background: x.tipo === "ag" ? corProj(x.proj) : x.venc ? "repeating-linear-gradient(45deg,#ffedd5,#ffedd5 6px,#fed7aa 6px,#fed7aa 12px)" : "#ffe8a3", color: x.tipo === "ag" ? "#fff" : x.venc ? "#7c2d12" : "#6b4a00", border: x.tipo === "ag" ? "none" : x.venc ? "2px dashed #9a3412" : "1.5px dashed " + (x.proj ? corProj(x.proj) : "var(--warn)"),
        outline: x.enc ? "2.5px solid var(--danger)" : undefined, outlineOffset: x.enc ? 1 : undefined,
        whiteSpace: compacto ? "nowrap" : undefined, overflow: "hidden", textOverflow: "ellipsis" }}>
      {(x.enc || x.venc) && "⚠️ "}{compacto && <b>{x.quando.slice(11, 16)} </b>}{x.c.cliente}{(x.total || 1) > 1 && <b> · dia {x.n}/{x.total}</b>}{compacto && <span style={{ opacity: .85 }}> · {x.c.pedido}</span>}{!compacto && <div style={{ opacity: .9, fontSize: 11 }}>Venda {x.c.pedido} · {x.tipo === "ag" ? (x.proj || "sem projetista") : "oferecido" + (x.proj ? " · " + x.proj : "") + (x.venc ? " · prazo vencido" : " · aguardando")}</div>}
    </div>);
  const titulo = modo === "semana" ? `Semana de ${seg.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : r.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const ini = new Date(r.getFullYear(), r.getMonth(), 1); const g0 = new Date(ini); g0.setDate(1 - ((ini.getDay() + 6) % 7));
  const celulas = Array.from({ length: 42 }, (_, i) => { const d = new Date(g0); d.setDate(g0.getDate() + i); return d; });
  const th: React.CSSProperties = { padding: "8px 6px", fontSize: 12.5, fontWeight: 700, borderBottom: "1px solid var(--line)", textAlign: "center", background: "var(--surface-2)" };
  return (
    <div className="card" style={{ padding: "12px 14px", margin: "14px 0" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <button className="btn sm" onClick={() => mover(-1)}>‹</button>
        <button className="btn sm" onClick={() => setRef(hoje())}>Hoje</button>
        <button className="btn sm" onClick={() => mover(1)}>›</button>
        <b style={{ fontSize: 16, marginLeft: 6, textTransform: "capitalize" }}>{titulo}</b>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <select value={fp} onChange={e => setFp(e.target.value)} style={{ padding: "6px 8px", borderRadius: 8, width: "auto", maxWidth: 220 }}><option value="">Todos os projetistas</option>{cfg.projetistas.map((n: string) => <option key={n} value={n}>{n}{(cfg.emergencia || []).includes(n) ? " (emergência)" : ""}</option>)}</select>
          <label style={{ fontSize: 12.5, display: "flex", gap: 5, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={ofer} onChange={e => setOfer(e.target.checked)} />mostrar datas oferecidas</label>
          <div className="subnav" style={{ margin: 0 }}><button className={modo === "semana" ? "on" : ""} onClick={() => setModo("semana")}>Semana</button><button className={modo === "mes" ? "on" : ""} onClick={() => setModo("mes")}>Mês</button></div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10, fontSize: 12 }}>
        {cfg.projetistas.map((n: string) => <span key={n} style={{ display: "flex", gap: 5, alignItems: "center" }}><i style={{ width: 11, height: 11, borderRadius: 3, background: corProj(n), display: "inline-block" }} />{n}</span>)}
        <span style={{ display: "flex", gap: 5, alignItems: "center" }}><i style={{ width: 11, height: 11, borderRadius: 3, background: "var(--ink-faint)", display: "inline-block" }} />sem projetista</span>
        <span style={{ display: "flex", gap: 5, alignItems: "center" }}><i style={{ width: 11, height: 11, borderRadius: 3, border: "1.5px dashed var(--warn)", display: "inline-block" }} />oferecido, aguardando o cliente</span>
      </div>
      {modo === "semana" ? (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", minWidth: 120 + diasSemana.length * 130 }}>
            <thead><tr><th style={{ ...th, width: 60 }}></th>{diasSemana.map(d => { const iso = isoDia(d); return <th key={iso} style={{ ...th, color: iso === hoje() ? "var(--st-concluida)" : undefined }}>{DIAS[d.getDay()].split("-")[0]}<div style={{ fontSize: 15 }}>{d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</div><BloqDia dia={iso} /></th>; })}</tr></thead>
            <tbody>{horas.map(h => <tr key={h}>
              <td style={{ padding: "6px", fontWeight: 700, fontSize: 13, borderBottom: "1px solid var(--line-soft)", verticalAlign: "top", color: "var(--ink-soft)" }}>{h}</td>
              {diasSemana.map(d => { const iso = isoDia(d); const l = (porDia[iso] || []).filter((x: any) => x.quando.slice(11, 16) === h);
                return <td key={iso + h} style={{ padding: 4, borderBottom: "1px solid var(--line-soft)", borderLeft: "1px solid var(--line-soft)", verticalAlign: "top", height: 46, background: iso === hoje() ? "var(--st-concluida-bg)" : undefined }}>{l.map((x: any) => <Ev key={x.c.id} x={x} />)}</td>; })}
            </tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden" }}>
          {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(n => <div key={n} style={th}>{n}</div>)}
          {celulas.map(d => { const iso = isoDia(d), l = porDia[iso] || [], fora = d.getMonth() !== r.getMonth();
            return <div key={iso} onClick={() => { setRef(iso); setModo("semana"); }} style={{ minHeight: 92, padding: 5, borderTop: "1px solid var(--line-soft)", borderLeft: "1px solid var(--line-soft)", cursor: "pointer", opacity: fora ? .45 : 1, background: iso === hoje() ? "var(--st-concluida-bg)" : undefined }}>
              <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 3, display: "flex", justifyContent: "space-between" }}><span>{d.getDate()}</span>{l.length > 0 && <span className="pill">{l.length}</span>}</div>
              <BloqDia dia={iso} />
              {l.slice(0, 4).map((x: any) => <Ev key={x.c.id} x={x} compacto />)}
              {l.length > 4 && <div style={{ fontSize: 11, color: "var(--ink-faint)" }}>+{l.length - 4} — clique para ver</div>}
            </div>; })}
        </div>
      )}
      <div className="hint" style={{ marginTop: 8 }}>Clique no cliente para abrir a ficha. No mês, clique no dia para ver a semana.</div>
    </div>
  );
}

function ModalHorarios() {
  const { st, setModal, toast, recarregar } = useApp() as any;
  const cfg = { ...AGENDA_PADRAO, ...(st.config.checklistAgenda || {}) };
  const [dias, setDias] = useState<number[]>(cfg.dias); const [hs, setHs] = useState(cfg.horarios.join(", "));
  const [dur, setDur] = useState(String((cfg.duracaoMin || 120) / 60).replace(".", ",")); const [seg, setSeg] = useState(String(cfg.seguraDias)); const [confD, setConfD] = useState(String(cfg.confirmarDias ?? 2)); const [projs, setProjs] = useState((cfg.projetistas || []).join(", ")); const [emerg, setEmerg] = useState((cfg.emergencia || []).join(", "));
  const [dp, setDp] = useState<Record<string, number[]>>(cfg.diasProjetista || {});
  const fechar = () => setModal(null);
  async function salvar() {
    const horarios = hs.split(/[,;\s]+/).map((x: string) => x.trim()).filter(Boolean).map((x: string) => x.length === 4 ? "0" + x : x);
    try { await A.salvarChecklistAgenda({ dias, horarios, vagas: 1, duracaoMin: Math.round(Number(dur.replace(",", ".")) * 60) || 120, seguraDias: Number(seg), confirmarDias: Number(confD), projetistas: projs.split(",").map((x: string) => x.trim()).filter(Boolean), emergencia: emerg.split(",").map((x: string) => x.trim()).filter(Boolean), diasProjetista: Object.fromEntries(Object.entries(dp).filter(([, v]) => v.length)) }); await recarregar(); fechar(); toast("Horários do checklist salvos"); }
    catch (x: any) { toast(x.message); }
  }
  return (
    <Modal titulo="Horários do checklist" onFechar={fechar}>
      <p style={{ fontSize: 13, color: "var(--ink-soft)", margin: "0 0 12px" }}>Usados para sugerir dias e horários livres. Cada horário tem uma vaga por projetista; a vaga fica ocupada quando o projetista tem cliente agendado ou um horário oferecido que o cliente ainda não respondeu.</p>
      <div className="field" style={{ marginBottom: 12 }}><label>Dias de atendimento</label>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{[1, 2, 3, 4, 5, 6, 0].map(d => <label key={d} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 14 }}><input type="checkbox" style={{ width: "auto" }} checked={dias.includes(d)} onChange={e => setDias(x => e.target.checked ? [...x, d] : x.filter(y => y !== d))} />{DIAS[d].split("-")[0]}</label>)}</div></div>
      <div className="grid">
        <div className="field full"><label>Horários (separados por vírgula)</label><input value={hs} onChange={e => setHs(e.target.value)} placeholder="09:00, 11:00, 15:00, 17:00" /></div>
        <div className="field full"><label>Projetistas do checklist (separados por vírgula)</label><input value={projs} onChange={e => setProjs(e.target.value)} placeholder="Silvane, Rafael, Angela" /></div>
        <div className="field full"><label>Só para emergência <span className="hint">(aparecem na agenda e podem ser escolhidos à mão, mas não entram nas sugestões de horário)</span></label><input value={emerg} onChange={e => setEmerg(e.target.value)} placeholder="Giovanni" /></div>
        <div className="field full"><label>Dias fixos por projetista <span className="hint">(opcional — marque só para quem atende em alguns dias; sem marcar, segue os dias de atendimento)</span></label>
          <div className="ck-dp">{projs.split(",").map((x: string) => x.trim()).filter(Boolean).map((n: string) => <div key={n}><b>{n}</b>
            {[1, 2, 3, 4, 5, 6, 0].map(d => <label key={d}><input type="checkbox" checked={(dp[n] || []).includes(d)} onChange={e => setDp({ ...dp, [n]: e.target.checked ? [...(dp[n] || []), d] : (dp[n] || []).filter(y => y !== d) })} />{DIAS[d].split("-")[0].slice(0, 3)}</label>)}</div>)}</div></div>
        <div className="field"><label>Duração de cada atendimento (horas)</label><input inputMode="decimal" value={dur} onChange={e => setDur(e.target.value)} /><span className="hint">Cada projetista atende um cliente por vez.</span></div>
        <div className="field"><label>Pedir confirmação de presença com (dias de antecedência)</label><input type="number" min={0} max={15} value={confD} onChange={e => setConfD(e.target.value)} /><span className="hint">Agendados com data nesse prazo aparecem em “Confirmação de presença”.</span></div>
        <div className="field"><label>Segurar a data oferecida por (dias)</label><input type="number" min={0} max={15} value={seg} onChange={e => setSeg(e.target.value)} /><span className="hint">Prazo para o cliente responder. Depois disso a reserva fica “⚠️ Prazo vencido” e continua segurando o horário até alguém liberar ou renovar.</span></div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button className="btn primary" onClick={salvar}>Salvar</button><button className="btn ghost" onClick={fechar}>Cancelar</button></div>
    </Modal>
  );
}

const proximoDiaUtil = () => { const d = new Date(); d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T10:00`; };

/** O cliente escreveu alguma coisa que o robô não classificou. Mostra o que ele disse, abre a
 *  conversa na Kommo para responder na mão e deixa marcar como lido — senão ele continuaria
 *  parecendo "sem resposta" para sempre. */
function RespostaDoCliente({ c }: { c: any }) {
  const { R, toast, recarregar, setModal } = useApp() as any;
  const r = ck(c).respostaCliente || {};
  const [indo, setIndo] = useState("");
  const lido = async () => {
    setIndo("lido");
    try { await A.ckRespostaLida(c.id, R.me()?.nome || ""); toast("Marcado como lido"); recarregar?.(); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  return <div className="alerta" style={{ flexBasis: "100%", background: "var(--warn-bg)", margin: "6px 0 0" }}
    onClick={ev => ev.stopPropagation()}>
    <b>💬 O cliente respondeu{r.em ? " em " + fmtDateTime(r.em) : ""}:</b>
    <div style={{ margin: "4px 0 8px", fontStyle: "italic" }}>“{String(r.texto || "").slice(0, 400)}”</div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {/* a conversa acontece aqui dentro agora; a Kommo deixa de ser parada obrigatória */}
      <BotaoConversa c={c} onModelo={() => setModal(<ModalWhats c={c} inicial="retorno" />)} />
      {/* depois de ler, o atendente resolve ali mesmo: oferece data nova ou manda para outra etapa */}
      <button className="btn sm" onClick={() => setModal(<ModalWhats c={c} inicial="retorno" />)}>📅 Enviar nova data</button>
      <button className="btn sm" onClick={() => setModal(<ModalResultado c={c} />)}>↔ Mover de etapa</button>
      <button className="btn sm" disabled={!!indo} onClick={lido} title="Tira da lista e devolve o cliente para a fila de nova data">{indo === "lido" ? "…" : "✓ Já respondi"}</button>
    </div>
  </div>;
}

/** Aviso de liberação da agenda para quem não respondeu.
 *  O cliente recebeu a mensagem do agendamento e ficou em silêncio. Passados 3 dias a loja avisa
 *  que a data reservada foi liberada e que vai sugerir outra — e aí, pela própria aba, manda a
 *  NOVA DATA (modelo já aprovado), que devolve o cliente ao fluxo inteiro: aceita, pede outra
 *  data ou diz que está em obra. O aviso sai fora das 24h da Meta, então depende de modelo
 *  aprovado: enquanto a Meta não liberar, a Kommo recusa e o 360 mostra o motivo, sem marcar
 *  ninguém como avisado. */
function AvisarSemRetorno() {
  const { R, toast, recarregar } = useApp() as any;
  const [l, setL] = useState<any[] | null>(null);
  const [indo, setIndo] = useState(false);
  const [feito, setFeito] = useState<{ ok: number; erros: string[] } | null>(null);
  useEffect(() => { A.ckSemRetornoPendentes(2).then(x => setL(x || [])).catch(() => setL([])); }, []);
  const atrasados = (l || []).filter((x: any) => !x.noAutomatico).length;
  if (!R.podeChecklist() || l === null || !l.length) return null;
  const enviar = async () => {
    setIndo(true); let ok = 0; const erros: string[] = [];
    for (const c of l) {
      try { await A.ckSemRetornoAvisar({ id: c.id, cliente: c.cliente, telefone: c.telefone, pedido: c.pedido }, R.me()?.nome || ""); ok++; }
      catch (e: any) { erros.push(c.cliente + ": " + (e.message || "não enviou")); if (erros.length >= 3) break; }
    }
    setIndo(false); setFeito({ ok, erros });
    if (ok) { toast(ok + " cliente(s) avisado(s)"); recarregar?.(); }
    else toast(erros[0] || "Nenhum aviso saiu");
  };
  return <div className="alerta" style={{ marginTop: 14, background: "var(--warn-bg)" }}>
    <b>{l.length} cliente(s) sem responder há mais de 2 dias.</b>
    <div style={{ margin: "4px 0 8px" }}>
      Em cada cliente, <b>Enviar nova data</b> manda o modelo aprovado e entrega mesmo fora das 24h. O cliente volta para o fluxo normal: confirma, pede outra data ou avisa que está em obra.
    </div>
    <div style={{ margin: "0 0 8px" }}>
      {atrasados > 0 && <>Destes, <b>{atrasados}</b> já estavam parados antes de hoje. O aviso automático <b>não pega esses</b> — ele vale só para quem vencer os 2 dias daqui para frente. Os antigos saem só por este botão, quando a loja quiser.<br /></>}
      O aviso vai até a <b>3ª tentativa</b>. Depois disso o cliente sai desta lista e aparece em <b>📞 Ligar</b> — quem ignorou três mensagens não resolve com uma quarta.
    </div>
    <button className="btn sm" disabled={indo} onClick={() => {
      if (confirm("Vai enviar a mensagem no WhatsApp de " + l.length + " cliente(s) de verdade.\n\nIsso não tem como desfazer. Confirma?")) enviar();
    }}>{indo ? "Avisando…" : "📨 Avisar os " + l.length + " clientes"}</button>
    {feito && <div className="hint" style={{ marginTop: 8 }}>
      {feito.ok ? feito.ok + " avisado(s). " : ""}
      {feito.erros.length ? "Não saiu para: " + feito.erros.join(" · ") : ""}
    </div>}
  </div>;
}

export function ModalWhats({ c, inicial }: any) {
  const { R, st, setModal, toast, recarregar } = useApp() as any;
  const k = ck(c), e = etapaCk(c);
  const projs: string[] = cfgAgenda(st).projetistas;
  // "sem_retorno" (mensagem enviada e o cliente não respondeu) pede NOVA DATA, não primeiro contato:
  // o cliente já foi contatado, e a nova data é modelo aprovado pela Meta — entrega fora das 24h.
  // Antes a condição testava "sem_resposta", que não é o nome da etapa: caía em "primeiro".
  // quem RESPONDEU pede nova data, não primeiro contato: é o modelo 99588, o único aprovado
  // para esse caso, e é ele que abre o campo de escolher a data
  // quem está aguardando resposta e volta para a fila recebe NOVA DATA, não um texto livre:
  // é a mesma mensagem de quando o cliente pede outra data (modelo 99588).
  const [tipo, setTipo] = useState(inicial || (e === "agendado" ? "confirmacao" : e === "sem_retorno" ? "retorno" : ["aguardando", "em_obras", "outra_data", "espera", "respondeu"].includes(e) ? "retorno" : "primeiro"));
  // A proposta pendente é a data que o cliente NÃO respondeu. Antes ela voltava pré-preenchida
  // aqui, então a atendente reoferecia exatamente o horário já ignorado. Agora ela aparece em
  // destaque como recusada e o campo já vem com uma SUGESTÃO NOVA, diferente dela.
  const recusadaIso = e === "agendado" ? "" : String(k.proposta || "").slice(0, 16);
  const recusada = recusadaIso ? dataLonga(recusadaIso) : "";
  const sugs = e === "agendado" ? [] : sugestoes(st, c.id, 3, undefined, Number(k.duracaoMin) || durSugeridaCk(c).min);
  const primeira = sugs.find(s => String(s.slot).slice(0, 16) !== recusadaIso) || sugs[0] || null;
  const [data, setData] = useState<string>(String((e === "agendado" ? k.agendadoPara : "") || (primeira && primeira.slot) || proximoDiaUtil()).slice(0, 16));
  const [proj, setProj] = useState<string>((e === "agendado" ? k.projetista : k.propostaProjetista) || (primeira && primeira.livres[0]) || "");
  const telsSalvos: string[] = Array.isArray(k.telefones) ? k.telefones : [];
  const [novos, setNovos] = useState<string[]>([]);
  const tels = [c.telefone, k.telefone2, ...telsSalvos, ...novos].filter((t: string) => t && t.replace(/\D/g, "").length >= 10);
  const [tel, setTel] = useState(tels[0] || "");
  const rem = primeiroNome(R.me()?.nome || "");
  const [txt, setTxt] = useState(""); const [editado, setEditado] = useState(false);
  const [encaixe, setEncaixe] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // sai pela Kommo com modelo aprovado: texto travado. Só a confirmação ainda não (ver o import).
  const peloKommo = tipo !== "confirmacao";
  // Outro ticket do mesmo cliente já conduz a conversa. Avisa aqui para a pessoa não tentar;
  // quem recusa de verdade é o servidor (ck_pode_enviar, dentro da função kommo).
  const irmaosAqui = irmaosCk(c, st.chamados);
  const trava: { id: string; por: "unificado" | "repetido" | "decidir" } | null = (() => {
    if (!peloKommo || k.duplicadoLiberado) return null;
    if (k.unificadoEm) return { id: String(k.unificadoEm), por: "unificado" };
    if (k.duplicadoDe) return { id: String(k.duplicadoDe), por: "repetido" };
    if (!irmaosAqui.length) return null;
    const p = principalCk(c, irmaosAqui);
    return p?.id && p.id !== c.id ? { id: p.id, por: "decidir" } : null;
  })();
  // a confirmação é do horário já agendado, então não abre escolha de data nem reserva agenda
  const comData = tipo !== "confirmacao";
  const texto = comData ? modeloAprovado(tipo, c, data, rem) : mensagemCk(tipo, c, data, rem);
  // tempo que trava a agenda (não vai na mensagem): padrão pelo valor do cupom
  const sug = durSugeridaCk(c);
  const [dur, setDur] = useState<number>(Number(k.duracaoMin) || sug.min);
  const [nDias, setNDias] = useState<number>(Array.isArray(k.propostaDiasExtras) ? k.propostaDiasExtras.length + 1 : 1);
  const cfgA = cfgAgenda(st);
  const extras = (() => { const out: { data: string; duracaoMin: number }[] = []; if (nDias < 2 || (data || "").length < 16) return out;
    const d = parseData(data.slice(0, 16)); for (let i = 0; i < 30 && out.length < nDias - 1; i++) { d.setDate(d.getDate() + 1); if (cfgA.dias.includes(d.getDay())) out.push({ data: isoDia(d) + "T" + data.slice(11, 16), duracaoMin: dur }); } return out; })();
  const confExtras = comData && proj ? extras.filter(x => conflitosProj(st, x.data, proj, c.id, dur).length) : [];
  const fechar = () => setModal(null);
  async function enviar() {
    const n = sanitizeWhats(tel);
    if (!n) { toast("Cliente sem telefone válido"); return; }
    if (tipo !== "confirmacao" && !data) { toast("Escolha a data e o horário oferecidos"); return; }
    if (comData && !proj) { toast("Escolha o projetista que vai atender (o cliente não vê)"); return; }
    if (comData && (conflitosProj(st, data, proj, c.id, dur).length || confExtras.length) && !encaixe) { toast("Esse horário já tem cliente com " + proj + " — marque “Confirmo o encaixe” ou escolha outro horário/projetista"); return; }
    // Tudo sai pelo número do checklist, pela Kommo. O horário só é reservado depois que a
    // Kommo aceita o disparo: falhando, o cliente continua na fila com o motivo, em vez de
    // ficar com um horário preso à toa.
    // ATENÇÃO ao vocabulário: a Kommo aceitar o disparo NÃO é o cliente ter recebido. Quem
    // confirma entrega é a resposta do cliente ou a varredura. Por isso aqui se fala em
    // "disparado", nunca em "enviado" — foi tratar os dois como a mesma coisa que fez a tela
    // mostrar sucesso enquanto 100 clientes não recebiam nada.
    // confirmação: segue abrindo o WhatsApp até o bot dela usar o modelo aprovado (ver o import)
    if (!peloKommo) {
      try {
        await A.checklistRegistrar(c.id, k.confirmacao === "confirmada" ? { acao: "nota", texto } : { acao: "confirmacao_enviada", texto });
      } catch (x: any) { toast(x.message); return; }
      abrirWhats(waTexto(n, texto));
      await recarregar(); fechar();
      toast(k.confirmacao === "confirmada" ? "WhatsApp aberto — mensagem salva no cliente" : "Confirmação registrada — cliente em “Aguardando confirmação de presença”");
      return;
    }
    setEnviando(true);
    try {
      await A.kommoEnviar({ chamado: c.id, cliente: c.cliente, telefone: n, pedido: c.pedido, atendente: rem,
        data: dataLonga(data), modelo: tipo === "retorno" ? "nova_data" : "primeiro" });
    } catch (x: any) { setEnviando(false); toast("Não disparou: " + x.message); return; }
    try {
      await A.checklistRegistrar(c.id, { acao: "mensagem", data, projetista: proj, encaixe, texto, duracaoMin: dur, diasExtras: extras });
    } catch (x: any) { setEnviando(false); toast("Mensagem disparada, mas não registrou: " + x.message); return; }
    // fecha e avisa ANTES de recarregar: a recarga demora, e deixar a tela aberta com o botão
    // livre faz a pessoa achar que não foi e mandar de novo para o cliente
    fechar();
    toast(tipo === "retorno"
      ? "📨 Nova data disparada pelo WhatsApp do checklist — horário reservado"
      : "📨 Mensagem disparada pelo WhatsApp do checklist — horário reservado");
    recarregar();
  }
  return (
    <Modal titulo={"WhatsApp · " + c.cliente + (cidadeCk(c) ? " · 📍 " + cidadeCk(c) : "")} onFechar={fechar}>
      <div className="grid">
        <div className="field"><label>Mensagem</label><select value={tipo} onChange={ev => { setTipo(ev.target.value); setEditado(false); }}>{Object.entries(MODELOS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="field"><label>Telefone</label>
          {tels.length > 1 ? <select value={tel} onChange={ev => setTel(ev.target.value)}>{tels.map((t: string) => <option key={t} value={t}>{t}</option>)}</select>
            : <input value={tel} onChange={ev => setTel(ev.target.value)} placeholder="DDD + número" />}
          {/* telefone novo que o cliente passou no atendimento: fica salvo na ficha, não só nesta mensagem */}
          <button type="button" className="lk" style={{ textTransform: "none", letterSpacing: 0, marginTop: 4 }} onClick={async () => {
            const n = prompt("Telefone novo do cliente (DDD + número):", "");
            if (!n) return;
            try {
              const r = await A.ckTelefoneIncluir(c.id, n, R.me()?.nome || "");
              setNovos(l => l.includes(r.telefone) ? l : [...l, r.telefone]);
              setTel(r.telefone);
              toast(r.ja ? "Esse telefone já estava na ficha — selecionado" : "Telefone salvo na ficha do cliente");
              recarregar?.();
            } catch (e: any) { toast(e.message); }
          }}>＋ incluir telefone</button>
        </div>
        {/* a data que o cliente não respondeu fica à vista: sem isso a atendente oferece de novo
            o mesmo horário que já foi recusado ou ignorado */}
        {recusada && <div className="field full" style={{ background: "var(--bg-2, rgba(255,255,255,.04))", borderLeft: "3px solid var(--danger)", padding: "8px 10px", borderRadius: 6 }}>
          <label style={{ color: "var(--danger)", marginBottom: 2 }}>O cliente não respondeu a esta data</label>
          <b style={{ fontSize: 14 }}>{recusada}</b>
          <span className="hint">Ofereça um horário diferente deste.</span>
        </div>}
        <div className="field"><label>{tipo === "confirmacao" ? "Data agendada" : "Data e horário oferecidos"} <span className="req-star">*</span></label><input type="datetime-local" value={data} onChange={ev => { setData(ev.target.value); setEditado(false); }} /></div>
        {comData && <div className="field"><label>Projetista que vai atender <span className="req-star">*</span> <span className="hint">(não vai na mensagem)</span></label><select value={proj} onChange={ev => setProj(ev.target.value)}><option value="">Selecione…</option>{projs.map(n => <option key={n} value={n}>{n}</option>)}</select></div>}
        {comData && <div className="field"><label>Tempo que trava a agenda <span className="hint">(não vai na mensagem)</span></label>
          <select value={dur} onChange={ev => { setDur(Number(ev.target.value)); setEncaixe(false); }}>{Array.from(new Set([60, 120, 180, 240, 300, 360, 420, 480, dur])).sort((a, b) => a - b).map(m => <option key={m} value={m}>{fmtDur(m)}{m === sug.min && sug.cupom ? " · sugerido" : ""}</option>)}</select>
          <span className="hint">{sug.cupom ? "Cupom " + fmtBRL(sug.cupom) + " → sugerido " + fmtDur(sug.min) : "Sem valor de cupom — padrão " + fmtDur(sug.min)}</span></div>}
        {comData && <div className="field"><label>Dias de atendimento</label>
          <select value={nDias} onChange={ev => { setNDias(Number(ev.target.value)); setEncaixe(false); }}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n === 1 ? "1 dia" : n + " dias seguidos (dias úteis)"}</option>)}</select>
          {extras.length > 0 && <span className="hint" style={confExtras.length ? { color: "var(--danger)", fontWeight: 600 } : {}}>Também trava: {extras.map(x => { const d = parseData(x.data); return DIAS[d.getDay()].slice(0, 3) + " " + d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }).join(", ")} às {data.slice(11, 16)}{confExtras.length ? " · ⚠️ " + proj + " já tem cliente em " + confExtras.length + " desses dias — marque o encaixe ou troque" : ""}</span>}</div>}
        {comData && <AvisoEncaixe slot={data} proj={proj} excluirId={c.id} ok={encaixe} setOk={setEncaixe} durMin={dur} />}
        {comData && confExtras.length > 0 && !conflitosProj(st, data, proj, c.id, dur).length && <label className="full" style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600, color: "var(--danger)" }}><input type="checkbox" style={{ width: "auto" }} checked={encaixe} onChange={ev => setEncaixe(ev.target.checked)} />Confirmo o encaixe nos dias adicionais</label>}
        {comData && <Sugestoes valor={data} excluirId={c.id} projetista={proj} durMin={dur} onPick={(v, pj) => { setData(v); if (pj) setProj(pj); setEncaixe(false); setEditado(false); }} />}
        <div className="field full">
          <label>{peloKommo ? "Texto que o cliente vai receber (modelo aprovado — não editável)" : "Texto (pode editar antes de enviar)"}</label>
          <textarea rows={13} value={texto} readOnly={peloKommo} onChange={ev => { setTxt(ev.target.value); setEditado(true); }} />
          {peloKommo && <span className="hint">Sai do número do checklist (41 3316-9095), com os botões <b>Confirmo o horário</b> · <b>Outra data</b> · <b>Ainda em obra</b>. O texto é o modelo aprovado pela Meta: alterar aqui faria a mensagem não ser entregue, por isso ele vem travado.</span>}
        </div>
      </div>
      {trava && <div style={{ marginTop: 12, padding: "9px 12px", borderRadius: 8, background: "var(--st-tratativa-bg, rgba(255,170,0,.1))", border: "1px solid var(--danger)", fontSize: 13 }}>
        <b style={{ color: "var(--danger)" }}>
          {trava.por === "unificado" ? "🔗 A mensagem deste cliente sai pelo ticket " + trava.id
            : trava.por === "repetido" ? "🔁 Este ticket é um lançamento repetido de " + trava.id
            : "👥 Este cliente tem mais de um ticket — falta dizer o que são"}
        </b>
        <div style={{ marginTop: 3, color: "var(--ink-soft)" }}>
          {trava.por === "unificado"
            ? <>Os tickets foram unificados: uma visita, uma mensagem, e o agendamento feito no {trava.id} vale para este também.</>
            : trava.por === "repetido"
            ? <>A conversa acontece no {trava.id}. Este ticket pode ser finalizado.</>
            : <>Enquanto ninguém decide, a conversa vai pelo {trava.id}, para o cliente não receber duas datas.
                Se são a mesma visita, unifique; se são vendas diferentes, libere para atender em separado —
                no aviso do cartão do cliente, em “Resolver os tickets”.</>}
        </div>
      </div>}
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        <button className="btn primary" disabled={enviando || !!trava} onClick={enviar}
          title={trava ? "A conversa deste cliente está no ticket " + trava.id : ""}>
          {!peloKommo ? "Abrir WhatsApp" : trava ? (trava.por === "decidir" ? "👥 Resolva os tickets primeiro" : "🔗 Sai pelo " + trava.id) : enviando ? "Disparando…" : "📨 Disparar pelo WhatsApp do checklist"}
        </button>
        <button className="btn ghost" disabled={enviando} onClick={fechar}>Cancelar</button>
      </div>
      {comData && <div className="hint" style={{ marginTop: 10 }}>O horário fica reservado para {proj || "o projetista"} — o cliente tem {cfgAgenda(st).seguraDias} dia(s) para responder; depois disso aparece “Prazo vencido” para liberar ou renovar.</div>}
    </Modal>
  );
}

const ACOES: Record<string, string> = {
  agendado: "✅ Aceitou — checklist agendado", espera: "⏸ Colocar em aguardando (com motivo)", outra_data: "🔄 Pediu outra data", em_obras: "🚧 Ambiente em obra", sem_resposta: "📵 Não respondeu",
  medida: "📐 Precisa de medida (pedir ao setor de Medidas)", realizado: "☑️ Checklist realizado", desistiu: "⛔ Encerrar sem checklist",
};
const ACOES_AGENDADO: Record<string, string> = {
  realizado: "☑️ Checklist realizado", presenca_confirmada: "✅ Cliente confirmou presença", confirmacao_enviada: "📨 Confirmação já enviada (por fora do 360)", reagendar: "🔁 Alterar agendamento (nova data)", projetista: "👤 Informar / trocar o projetista", desmarcar: "❌ Desmarcar agendamento", desistiu: "⛔ Encerrar sem checklist",
};
export function ModalResultado({ c, inicial }: any) {
  const { setModal, toast, recarregar } = useApp() as any;
  const k = ck(c), fechado = c.status === "concluida", agendado = etapaCk(c) === "agendado";
  const [acao, setAcao] = useState(inicial || (fechado ? "reabrir" : agendado ? "realizado" : "agendado"));
  const [data, setData] = useState<string>(inicial === "reagendar" ? "" : String(k.proposta || k.agendadoPara || "").slice(0, 16));
  const [ret, setRet] = useState(""); const [pronto, setPronto] = useState(false); const [obs, setObs] = useState("");
  const { st } = useApp() as any; const projs: string[] = cfgAgenda(st).projetistas;
  const [proj, setProj] = useState<string>(k.projetista || k.propostaProjetista || "");
  const [encaixe, setEncaixe] = useState(false);
  const [motivo, setMotivo] = useState<string>(k.motivoEspera || "");
  const [dur, setDur] = useState<number>(Number(k.duracaoMin) || durSugeridaCk(c).min);
  const [nDias, setNDias] = useState<number>(Array.isArray(k.propostaDiasExtras) && k.propostaDiasExtras.length ? k.propostaDiasExtras.length + 1 : 1);
  const slotAlvo = acao === "projetista" ? String(k.agendadoPara || "") : data;
  const SelProj = ({ req }: any) => <div className="field"><label>Projetista {req && <span className="req-star">*</span>}</label><select value={proj} onChange={e => setProj(e.target.value)}><option value="">Selecione…</option>{projs.map(n => <option key={n} value={n}>{n}</option>)}</select></div>;
  const fechar = () => setModal(null);
  async function salvar() {
    try {
      if (acao === "medida") await A.checklistPedirMedida(c.id, obs);
      else {
        if (["agendado", "projetista"].includes(acao) && !proj) { toast("Escolha o projetista"); return; }
        if (["agendado", "reagendar", "projetista"].includes(acao) && conflitosProj(st, slotAlvo, proj, c.id, dur).some(o => !o.aguardando) && !encaixe) { toast(proj + " já tem cliente agendado nesse horário — marque “Confirmo o encaixe” ou escolha outro horário/projetista"); return; }
        if (acao === "espera" && !motivo) { toast("Escolha o motivo"); return; }
        await A.checklistRegistrar(c.id, { acao, data, retornarEm: ret, ambiente: pronto ? "pronto" : "", obs, projetista: proj, encaixe, motivo, ...(["agendado", "reagendar"].includes(acao) ? { duracaoMin: dur } : {}) });
        // atendimento em mais de um dia: grava os dias seguintes
        if (acao === "agendado" && nDias > 1) await A.checklistRegistrar(c.id, { acao: "dias", encaixe, dias: diasSeguidos(data || String(k.proposta || ""), nDias, dur, cfgAgenda(st)).map(x => ({ ...x, projetista: proj })) });
      }
      await recarregar(); fechar(); toast(acao === "agendado" ? "Agendado — o cliente foi para 📅 Agendados" : acao === "reagendar" ? "Data alterada — altere também no sistema interno" : acao === "desmarcar" ? "Agendamento desmarcado — o cliente voltou para contato" : acao === "espera" ? "Cliente movido para ⏸ Aguardando" : acao === "presenca_confirmada" ? "Presença confirmada" : "Registrado");
    } catch (x: any) { toast(x.message); }
  }
  return (
    <Modal titulo={"Resultado do contato · " + c.cliente + (cidadeCk(c) ? " · 📍 " + cidadeCk(c) : "")} onFechar={fechar}>
      {fechado ? <p style={{ fontSize: 13.5 }}>Este checklist está encerrado. Reabrir volta o cliente para “A contatar”.</p> :
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          {Object.entries(agendado ? ACOES_AGENDADO : ACOES).filter(([v]) => v !== "medida" || !k.medidaId || k.medidaOk).map(([v, l]) => <label key={v} style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 14 }}><input type="radio" style={{ width: "auto" }} checked={acao === v} onChange={() => setAcao(v)} />{l}</label>)}
        </div>}
      <div className="grid">
        {agendado && k.agendadoPara && ["reagendar", "desmarcar"].includes(acao) && <div className="field full"><label>Agendamento atual</label><div style={{ fontWeight: 700, fontSize: 15 }}>📅 {dataLonga(String(k.agendadoPara))}</div></div>}
        {acao === "reagendar" && <>
          <div className="field"><label>Nova data e horário <span className="req-star">*</span></label><input type="datetime-local" value={data} onChange={e => setData(e.target.value)} /></div>
          <SelProj />
          <CamposTempo c={c} dur={dur} setDur={setDur} data={data} proj={proj} />
          <Sugestoes valor={data} excluirId={c.id} onPick={(v, pj) => { setData(v); if (pj) setProj(pj); }} projetista={proj} durMin={dur} />
          <div className="hint" style={{ gridColumn: "1 / -1", fontSize: 12.5 }}>Depois de salvar, altere também no sistema interno. A confirmação de presença volta para “a confirmar”.</div>
        </>}
        {acao === "desmarcar" && <>
          <div className="field"><label>Retornar o contato em <span className="hint">(vazio = volta para “A contatar”)</span></label><input type="date" min={hoje()} value={ret} onChange={e => setRet(e.target.value)} /></div>
          <div className="hint" style={{ gridColumn: "1 / -1", fontSize: 12.5 }}>O horário fica livre para outro cliente. Desmarque também no sistema interno.</div>
        </>}
        {acao === "projetista" && <SelProj req />}
        {["agendado", "reagendar", "projetista"].includes(acao) && <AvisoEncaixe slot={slotAlvo} proj={proj} excluirId={c.id} ok={encaixe} setOk={setEncaixe} durMin={dur} />}
        {acao === "agendado" && <>
          <div className="field"><label>Data e horário agendados <span className="req-star">*</span></label><input type="datetime-local" value={data} onChange={e => setData(e.target.value)} /></div>
          <SelProj req />
          <CamposTempo c={c} dur={dur} setDur={setDur} nDias={nDias} setNDias={setNDias} data={data} proj={proj} />
          <Sugestoes valor={data} excluirId={c.id} onPick={(v, pj) => { setData(v); if (pj) setProj(pj); }} projetista={proj} durMin={dur} />
          <label className="field full" style={{ flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer" }}><input type="checkbox" style={{ width: "auto" }} checked={pronto} onChange={e => setPronto(e.target.checked)} /><span>Cliente confirmou que o <b>ambiente está pronto</b> para a montagem (sem obra, acabamentos feitos) <span className="req-star">*</span></span></label>
          <div className="hint" style={{ gridColumn: "1 / -1", fontSize: 12.5 }}>Ambiente ainda em obra não pode ser finalizado — nesse caso use “Ambiente em obra”. Depois de registrar aqui, lance o agendamento no sistema interno.</div>
        </>}
        {acao === "outra_data" && <>
          <div className="field"><label>Data e horário que o cliente pediu</label><input type="datetime-local" value={data} onChange={e => setData(e.target.value)} /></div>
          <Sugestoes valor={data} excluirId={c.id} onPick={v => setData(v)} />
          <div className="field"><label>Ou: retornar o contato em</label><input type="date" min={hoje()} value={ret} onChange={e => setRet(e.target.value)} /></div>
        </>}
        {acao === "espera" && <>
          <div className="field"><label>Motivo <span className="req-star">*</span></label><select value={motivo} onChange={e => setMotivo(e.target.value)}><option value="">Selecione…</option>{Object.entries(MOTIVOS_ESPERA).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div className="field"><label>Retornar o contato em <span className="hint">(opcional)</span></label><input type="date" min={hoje()} value={ret} onChange={e => setRet(e.target.value)} /></div>
        </>}
        {acao === "em_obras" && <div className="field"><label>Previsão de fim da obra — retornar em <span className="req-star">*</span></label><input type="date" min={hoje()} value={ret} onChange={e => setRet(e.target.value)} /></div>}
        {acao === "sem_resposta" && <div className="field"><label>Tentar de novo em <span className="hint">(vazio = 2 dias)</span></label><input type="date" min={hoje()} value={ret} onChange={e => setRet(e.target.value)} /></div>}
        <div className="field full"><label>{acao === "desmarcar" ? "Motivo" : acao === "espera" ? "Detalhe do motivo" : "Observação"} {(["desistiu", "desmarcar"].includes(acao) || (acao === "espera" && motivo === "outro")) && <span className="req-star">*</span>}</label><textarea value={obs} onChange={e => setObs(e.target.value)} placeholder={acao === "medida" ? "Ex.: cliente disse que mudou a parede da cozinha" : "O que o cliente disse"} /></div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button className="btn primary" onClick={salvar}>{fechado ? "Reabrir" : "Salvar"}</button><button className="btn ghost" onClick={fechar}>Cancelar</button></div>
    </Modal>
  );
}

/* 📊 Mensagens do agendamento do checklist: o mesmo painel da montagem (comp/ControleWhats). */
const MODELO_CK: Record<string, string> = { primeiro: "1º contato", retorno: "nova data", confirmacao: "confirmação de presença", texto: "mensagem livre", agenda_liberada: "aviso de agenda liberada" };
function ControleWhatsCk() {
  const { setModal, toast, abrirDetalhe } = useApp() as any;
  const fechar = () => setModal(null);
  const carregar = async (de: string, ate: string) => ((await A.ckWhatsControle(de, ate))?.envios || []).map((x: any) => ({ ...x, tipoTxt: MODELO_CK[x.modelo] || x.modelo }));
  return <ControleWhats titulo="📊 Mensagens de agendamento do checklist" carregar={carregar} toast={toast} fechar={fechar}
    abrir={(id: string) => { fechar(); abrirDetalhe(id); }}
    cats={[["confirmou", "✅ Aceitaram", "#15803d"], ["outra_data", "🔁 Pediram nova data", "#b45309"], ["obra", "🏗 Ainda em obra", "#486356"],
      ["outro", "💬 Escreveram outra coisa", "#dc2626"], ["aguardando", "📨 Aguardando resposta", "#2F86CC"], ["sem", "⏳ Não responderam", "#6b7280"]]}
    nota="Contam as mensagens de 1º contato, nova data e confirmação de presença. A resposta vale para a mensagem enviada antes dela, mesmo que o cliente responda em outro dia. “Não responderam” = 24 h sem resposta. “Automáticas” = confirmação automática e aviso de agenda liberada." />;
}
