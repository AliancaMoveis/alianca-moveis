// 🧠 Lê o que o cliente escreveu no WhatsApp da montagem (quando não apertou botão) e resume o pedido.
// Só regras — sem IA, sem custo. Entende: aceite, recusa, "antes/depois/a partir/até o dia X", datas (15/01, dia 15,
// 15 de janeiro), dias da semana, semana que vem, manhã/tarde, "depois das 14h", obra/reforma, não precisa.
// O que não entender fica como "ler a conversa".

export type Pedido = {
  tipo: "aceitou" | "outra_data" | "recusou" | "obra" | "nao_precisa" | "duvida";
  antes?: string; depois?: string; datas: string[]; semana: number[]; periodo?: "manha" | "tarde"; aPartirHora?: string;
  resumo: string;
};

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA: [RegExp, number][] = [[/\bdomingo/, 0], [/\bsegunda/, 1], [/\bter[cç]a/, 2], [/\bquarta/, 3], [/\bquinta/, 4], [/\bsexta/, 5], [/\bs[aá]bado/, 6]];
const NOME_SEM = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const iso = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const brData = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);

/** data no futuro mais próximo com esse dia/mês (ex.: 11/01 em dezembro → janeiro do ano que vem) */
function proxima(dia: number, mes: number | null, hoje: Date, ano?: number): string | null {
  if (dia < 1 || dia > 31) return null;
  if (mes != null && (mes < 0 || mes > 11)) return null;
  let a = ano ?? hoje.getFullYear();
  if (a < 100) a += 2000;
  let m = mes ?? hoje.getMonth();
  let d = new Date(a, m, dia, 12);
  if (!ano && d < new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) {
    d = mes == null ? new Date(a, m + 1, dia, 12) : new Date(a + 1, m, dia, 12);
  }
  return iso(d);
}

export function interpretar(texto: string, hojeBase = new Date(), proposta?: string | null): Pedido {
  const t = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const p: Pedido = { tipo: "duvida", datas: [], semana: [], resumo: "" };
  if (!t) { p.resumo = "sem texto"; return p; }

  // datas citadas, com o que vem antes delas (antes/até/depois/a partir)
  const achadas: { d: string; prefixo: string }[] = [];
  const add = (d: string | null, idx: number) => { if (d) achadas.push({ d, prefixo: t.slice(Math.max(0, idx - 22), idx) }); };
  for (const m of t.matchAll(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?\b/g))
    add(proxima(+m[1], +m[2] - 1, hojeBase, m[3] ? +m[3] : undefined), m.index!);
  for (const m of t.matchAll(/\b(\d{1,2})\s+de\s+([a-z]+)/g)) { const k = MESES.findIndex(x => m[2].startsWith(x.slice(0, 3))); if (k >= 0) add(proxima(+m[1], k, hojeBase), m.index!); }
  for (const m of t.matchAll(/\bdia\s+(\d{1,2})\b(?!\s*[\/\-.]\s*\d)(?!\s+de\s+[a-z])/g)) add(proxima(+m[1], null, hojeBase), m.index!);

  for (const a of achadas) {
    if (/(antes|ate|no maximo|limite|prazo)\s*(do|o|de|a)?\s*(dia)?\s*$/.test(a.prefixo)) p.antes = !p.antes || a.d < p.antes ? a.d : p.antes;
    else if (/(depois|apos|a partir|so (no|na|a partir|depois)|somente (depois|a partir))\s*(do|de|da|o)?\s*(dia)?\s*$/.test(a.prefixo)) p.depois = !p.depois || a.d > p.depois ? a.d : p.depois;
    else if (!p.datas.includes(a.d)) p.datas.push(a.d);
  }
  for (const [re, n] of SEMANA) if (re.test(t)) p.semana.push(n);
  if (/semana que vem|proxima semana/.test(t) && !p.depois) {
    const d = new Date(hojeBase); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); p.depois = iso(new Date(d.getTime() - 864e5));
  }
  if (/\bmanha\b|de manha|pela manha|cedo/.test(t)) p.periodo = "manha";
  if (/\btarde\b|a tarde|pela tarde/.test(t)) p.periodo = "tarde";
  const h = t.match(/(depois|apos|a partir)\s*(d[ao]s?)?\s*(\d{1,2})\s*(h|:|hrs|horas)/);
  if (h) { p.aPartirHora = String(+h[3]).padStart(2, "0") + ":00"; if (+h[3] >= 12) p.periodo = "tarde"; }

  const temData = !!(p.antes || p.depois || p.datas.length || p.semana.length);
  if (/nao precis|ja (foi )?montad|ja montei|ja montaram|cancel|desist|nao quero/.test(t)) p.tipo = "nao_precisa";
  else if (/\bobra\b|reforma|nao (esta|ta) pronto|piso|pintura|mudanca|ainda nao (mudei|recebi|chegou)|nao chegou/.test(t)) p.tipo = "obra";
  else if (temData || /outra data|outro dia|remarc|nao (posso|da|consigo|vou estar|estarei|vai dar)|viaj|ferias|trabalh/.test(t)) p.tipo = "outra_data";
  else if (/\b(sim|ok|okay|pode ser|pode sim|aceito|confirm|combinado|beleza|blz|perfeito|certo|otimo|fechado|pode vir|estarei|tudo bem|ta bom)\b/.test(t)) p.tipo = "aceitou";
  if (p.tipo === "outra_data" && !temData && /\b(sim|pode ser|aceito|confirmo)\b/.test(t) && !/nao/.test(t)) p.tipo = "aceitou";
  // citou exatamente a data que foi oferecida ("pode ser dia 15/01") = aceitou
  const prop = proposta ? String(proposta).slice(0, 10) : "";
  if (p.tipo === "outra_data" && prop && p.datas.length === 1 && p.datas[0] === prop && !p.antes && !p.depois && !/\bnao\b/.test(t)) { p.tipo = "aceitou"; p.datas = []; }

  const partes: string[] = [];
  if (p.tipo === "aceitou") partes.push("✅ Aceitou a data (escreveu, não apertou o botão)");
  if (p.tipo === "nao_precisa") partes.push("🚫 Diz que não precisa / já montou");
  if (p.tipo === "obra") partes.push("🏗 Local não está pronto (obra / mudança)");
  if (p.tipo === "outra_data") partes.push("🔁 Quer outra data");
  if (p.tipo === "duvida") partes.push("❓ Não entendi — ler a conversa");
  if (p.antes) partes.push("antes de " + brData(p.antes));
  if (p.depois) partes.push("a partir de " + brData(nextDay(p.depois)));
  if (p.datas.length) partes.push("sugeriu " + p.datas.map(brData).join(", "));
  if (p.semana.length) partes.push(p.semana.map(n => NOME_SEM[n]).join("/"));
  if (p.periodo) partes.push(p.periodo === "manha" ? "de manhã" : "à tarde");
  if (p.aPartirHora) partes.push("depois das " + p.aPartirHora);
  p.resumo = partes.join(" · ");
  return p;
}
const nextDay = (s: string) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + 1); return iso(d); };

/** a data (início) cabe no que o cliente pediu? */
export function cabe(p: Pedido, inicio: string): boolean {
  if (p.antes && inicio >= p.antes) return false;
  if (p.depois && inicio <= p.depois) return false;
  if (p.datas.length && !p.depois && !p.antes && !p.datas.includes(inicio)) return false;
  if (p.semana.length && !p.semana.includes(new Date(inicio + "T12:00").getDay())) return false;
  return true;
}
/** hora sugerida pelo pedido */
export const horaDoPedido = (p: Pedido, atual?: string) => p.aPartirHora || (p.periodo === "tarde" ? "13:00" : p.periodo === "manha" ? "08:00" : atual || "08:00");

/** de que assunto é a mensagem — para separar montagem / assistência / call center */
export function assunto(texto: string): "assistencia" | "callcenter" | "montagem" | null {
  const t = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/(quebr|defeit|assistenc|garantia|\bpeca|faltand|faltou|faltam|riscad|amassad|torto|torta|solt[ao]|caiu|descasc|estufad|manchad|trincad|lascad|nao fecha|nao abre|dobradica|corredica|puxador|desnivel|vistoria)/.test(t)) return "assistencia";
  if (/(montar|montagem|montador|agend|remarc|outra data|uma data)/.test(t)) return "montagem";
  if (/(entrega|previsao|quando (vai )?cheg|nao chegou|vai chegar|nota fiscal|boleto|pagamento|parcela|estorno|reembolso|devolu|cancelamento|cancelar a compra|transportadora|frete)/.test(t)) return "callcenter";
  return null;
}
