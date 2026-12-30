// O que a venda é no Exact, olhando as outras vendas do mesmo CPF/CNPJ: efetivada, promissória com entrada ou 100% promissória.
// Na tela 162 a promissória com entrada aparece em duas vendas: a entrada (5 mil, Efetivada) e o valor inteiro (10 mil, Reserva
// com Promissória). Quando a de 10 mil é efetivada, só entram os 5 mil que faltavam.
import { fmtDate, fmtMoeda, itensVenda } from "./regras";

/** outra venda do mesmo CPF/CNPJ na cópia do Exact. era = já foi promissória; vista = veio na última leitura completa (null = ainda não se sabe) */
export type IrmaExact = { n: string; rec: number | null; rev: number | null; sit: string | null; data: string | null; vista?: boolean | null; era?: boolean } & No360;
/** o que já existe no 360 com este nº: pago/prom = efetivado; reg = na ficha, a confirmar; canc = cancelado; fila = situação na Confirmação de vendas */
export type No360 = { vend?: string | null; pago?: number | null; prom?: number | null; reg?: number | null; canc?: boolean | null; fila?: string | null };
export type ValorExact = { n?: string; doc?: string | null; rec: number | null; rev: number | null; sit: string | null; data?: string | null; vista?: boolean | null; era?: boolean; irmas?: IrmaExact[] } & No360;
export type SituacaoExact = { k: "efetivada" | "entrada" | "quita" | "prom_entrada" | "prom_100" | "prom_paga" | "aguardando" | "sumiu"; rotulo: string; detalhe: string; entrada?: number; entradas?: string[]; falta?: number };

const brl = (n: number) => fmtMoeda(n);
const ehProm = (s: any) => /promiss/i.test(String(s || "")), ehEfet = (s: any) => /^\s*efetivada\s*$/i.test(String(s || ""));
export const valorIrma = (i: { rec: number | null; rev: number | null }) => Number(i.rev) || Number(i.rec) || 0;
/** compara as duas pela mesma medida: revertido (com frete) só quando as duas têm */
const par = (a: ValorExact | IrmaExact, b: ValorExact | IrmaExact): [number, number] => Number(a.rev) > 0 && Number(b.rev) > 0 ? [Number(a.rev), Number(b.rev)] : [Number(a.rec) || 0, Number(b.rec) || 0];
const dias = (a: any, b: any) => { const x = Date.parse(String(a || "").slice(0, 10)), y = Date.parse(String(b || "").slice(0, 10)); return isNaN(x) || isNaN(y) ? 9999 : Math.abs(x - y) / 864e5; };
const igual = (p: [number, number]) => p[1] > 0 && Math.abs(p[0] - p[1]) <= 1;
const lista = (l: IrmaExact[]) => l.map(i => "nº " + i.n + " (" + brl(valorIrma(i)) + ")").join(", ");

/** entradas de uma promissória: efetivadas menores do mesmo cliente, em até 7 dias dela */
function entradasDe(p: ValorExact | IrmaExact, efs: IrmaExact[]) {
  const l = efs.filter(e => { const [vp, ve] = par(p, e); return ve > 0 && ve < vp - 1 && dias(p.data, e.data) <= 7; });
  // uma medida só para a conta toda: revertido se todas têm, senão o recebido
  const rev = Number(p.rev) > 0 && l.every(e => Number(e.rev) > 0), v = (x: ValorExact | IrmaExact) => Number(rev ? x.rev : x.rec) || 0;
  const falta = v(p) - l.reduce((t, e) => t + v(e), 0);
  return { l, falta };
}

export function situacaoExact(e: ValorExact | undefined): SituacaoExact | null {
  if (!e) return null;
  if (e.vista === false) return { k: "sumiu", rotulo: "Não veio na última leitura do Exact", detalhe: "Pode ter sido cancelada, ou é antiga. Veja na tela 162" };
  const irmas = (e.irmas || []).filter(i => i.vista !== false), efs = irmas.filter(i => ehEfet(i.sit)), proms = irmas.filter(i => ehProm(i.sit));
  if (ehProm(e.sit)) {
    const paga = efs.find(i => igual(par(e, i)) && dias(e.data, i.data) <= 120);
    if (paga) return { k: "prom_paga", rotulo: "Promissória já efetivada", detalhe: "Efetivada na " + lista([paga]) };
    const { l, falta } = entradasDe(e, efs), entrada = l.reduce((s, i) => s + valorIrma(i), 0);
    const maior = efs.find(i => { const [vp, ve] = par(e, i); return ve > vp + 1 && dias(e.data, i.data) <= 7; });
    const outras = (maior ? ". Há uma efetivada maior na mesma época, " + lista([maior]) + ", confira se é a mesma" : "") + (proms.length ? ". O cliente tem mais de uma promissória, confira" : "");
    if (l.length && falta <= 1) return { k: "prom_entrada", rotulo: "Promissória com entrada", detalhe: "Entradas " + lista(l) + " somam o valor todo, confira" + outras };
    if (l.length) return { k: "prom_entrada", rotulo: "Promissória com entrada", detalhe: "Entrada na " + lista(l) + ". Falta entrar " + brl(falta) + outras, entrada, entradas: l.map(i => i.n), falta: Math.round(falta * 100) / 100 };
    return { k: "prom_100", rotulo: "100% promissória", detalhe: "Nenhuma entrada achada neste CPF/CNPJ" + outras };
  }
  if (/aguard/i.test(String(e.sit || ""))) return { k: "aguardando", rotulo: "Aguardando aprovação", detalhe: "" };
  if (!ehEfet(e.sit)) return null;
  const mesma = proms.find(p => igual(par(e, p)) && dias(e.data, p.data) <= 120);
  if (mesma || e.era) {
    const { l, falta } = entradasDe(mesma || e, efs);
    return { k: "quita", rotulo: "Promissória efetivada", detalhe: (mesma ? "É a promissória nº " + mesma.n + ". " : "") + (l.length ? "A entrada já está na " + lista(l) + (falta > 1 ? ". Nesta entram só " + brl(falta) : ", confira") : "Sem entrada em outra venda") };
  }
  const p = proms.find(i => { const [ve, vp] = par(e, i); return ve > 0 && ve < vp - 1 && dias(e.data, i.data) <= 7; });
  if (p) { const [ve, vp] = par(e, p), quit = efs.find(i => igual(par(p, i)) && dias(p.data, i.data) <= 120); return { k: "entrada", rotulo: "Entrada de promissória", detalhe: "Promissória nº " + p.n + " de " + brl(valorIrma(p)) + (quit ? ", já efetivada na " + lista([quit]) : ". Com esta, faltam " + brl(vp - ve)) }; }
  return { k: "efetivada", rotulo: "Efetivada", detalhe: "" };
}
/** total e entrada para o botão Promissória. Entrada que já está lançada na ficha com o nº dela não entra de novo */
export function sugestaoProm(e: ValorExact | undefined, venda: any, itemId?: string): { total: number; entrada: number; nota: string } | null {
  const s = situacaoExact(e); if (!e || (s?.k !== "prom_entrada" && s?.k !== "prom_100") || valorIrma(e) <= 0) return null;
  const total = valorIrma(e), naFicha = itensVenda(venda).filter((i: any) => i.id !== itemId && i.tipo !== "pagamento" && i.status !== "cancelada" && (s.entradas || []).includes(String(i.numero)));
  if (!naFicha.length) return { total, entrada: s.entrada || 0, nota: "" };
  const ja = naFicha.reduce((t: number, i: any) => t + Number(i.valor), 0);
  if (ja >= total) return { total, entrada: 0, nota: "As entradas já lançadas na ficha somam o valor todo, confira." };
  return { total: Math.round((total - ja) * 100) / 100, entrada: Math.max(0, Math.round(((s.entrada || 0) - ja) * 100) / 100), nota: "A entrada já está na ficha (nº " + naFicha.map((i: any) => i.numero).join(", ") + "), por isso aqui vai só o que falta." };
}
export const linhaIrma = (i: IrmaExact) => "nº " + i.n + " · " + (i.data ? fmtDate(i.data) + " · " : "") + brl(valorIrma(i)) + " · " + (i.vista === false ? "não veio na última leitura (pode ter sido cancelada)" : i.sit || "sem situação");

/** situação de uma venda no 360, para o quadro do cliente. Vale o lançamento da ficha; a fila só responde quando não há lançamento */
export function no360(i: No360): { k: "ok" | "falta" | "nao"; txt: string } {
  const pago = Number(i.pago) || 0, prom = Number(i.prom) || 0;
  if (pago > 0 || prom > 0) return { k: "ok", txt: "Validada: " + [pago > 0 && brl(pago), prom > 0 && "promissória " + brl(prom)].filter(Boolean).join(" + ") };
  if (Number(i.reg) > 0) return { k: "falta", txt: "Na ficha, a confirmar: " + brl(Number(i.reg)) };
  if (i.canc) return { k: "nao", txt: "Cancelada" };
  if (i.fila === "pendente") return { k: "falta", txt: "A conferir" };
  if (i.fila === "validada") return { k: "ok", txt: "Validada" };
  return { k: "nao", txt: i.fila === "negada" ? "Negada" : i.fila === "checklist" ? "Checklist" : "Não lançada" };
}

export type PromProvavel = { n: string; total: number; valor: number | null; conta: string; aviso: string };
/** todas as vendas do cliente no Exact, por data, e o valor provável de cada promissória: o total dela já traz a entrada, o valor é a diferença */
export function quadroExact(numero: string, e: ValorExact): { vendas: IrmaExact[]; proms: PromProvavel[] } {
  const vendas = [{ ...e, n: numero, data: e.data || null } as IrmaExact, ...(e.irmas || [])].sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")) || a.n.localeCompare(b.n));
  const proms = vendas.filter(v => v.vista !== false && ehProm(v.sit)).map(v => {
    const outras = vendas.filter(o => o.n !== v.n), s = situacaoExact({ ...v, irmas: outras } as ValorExact)!, total = valorIrma(v), mais = outras.some(o => o.vista !== false && ehProm(o.sit)) ? "O cliente tem mais de uma promissória. " : "";
    if (s.k === "prom_paga") return { n: v.n, total, valor: null, conta: s.detalhe, aviso: mais.trim() };
    if (s.k === "prom_entrada" && s.falta) return { n: v.n, total, valor: s.falta, conta: "total " + brl(total) + " menos a entrada " + brl(s.entrada || 0) + " (nº " + (s.entradas || []).join(", ") + ")", aviso: mais.trim() };
    if (s.k === "prom_entrada") return { n: v.n, total, valor: null, conta: s.detalhe, aviso: mais.trim() };
    // efetivada menor, mas de mais de 7 dias: não desconta sozinha, só mostra a conta
    const longe = outras.filter(o => { const [vp, vo] = par(v, o); return o.vista !== false && ehEfet(o.sit) && vo > 0 && vo < vp - 1 && dias(v.data, o.data) <= 60; }).sort((a, b) => dias(v.data, a.data) - dias(v.data, b.data))[0];
    const [vp, vo] = longe ? par(v, longe) : [0, 0];
    return { n: v.n, total, valor: total, conta: "sem entrada em até 7 dias", aviso: (mais + (longe ? "Se a nº " + longe.n + (longe.data ? " de " + fmtDate(longe.data) : "") + " for a entrada dela, o valor é " + brl(vp - vo) + "." : "")).trim() };
  });
  return { vendas, proms };
}
/** venda pequena costuma ser só para tirar o cupom: não entra na conta sozinha, mas precisa ser olhada */
export const VENDA_PEQUENA = 1500;
export const fmtDoc = (d: any) => { const s = String(d || "").replace(/\D/g, ""); return s.length === 11 ? s.replace(/(...)(...)(...)(..)/, "$1.$2.$3-$4") : s.length === 14 ? s.replace(/(..)(...)(...)(....)(..)/, "$1.$2.$3/$4-$5") : s; };
