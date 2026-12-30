// Decidir um lançamento de venda do cliente, igual à Confirmação de vendas: valor editável, Validar, Promissória e Cancelar.
// Usado em Vendas e transferências (tabela), na ficha do cliente e no celular.
import { useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtMoeda, itensVenda, mesmoValorVenda, moedaDigitando, parseMoeda } from "../lib/regras";
import { linhaIrma, situacaoExact, sugestaoProm, type ValorExact } from "../lib/situacaoExact";

const fmt = (n: number) => (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dias = (a: any, b: any) => { const x = Date.parse(String(a || "").slice(0, 10)), y = Date.parse(String(b || "").slice(0, 10)); return isNaN(x) || isNaN(y) ? 0 : Math.abs(x - y) / 864e5; };

/** por que este lançamento ainda não está conferido com o Exact ("" = conferido, null = não se aplica) */
export function conferirItem(c: any, i: any, e?: ValorExact): string | null {
  if (!e || i.tipo !== "pago") return null;
  if (e.vista === false) return "não veio na última leitura do Exact, pode ter sido cancelada";
  if (e.vista == null) return "falta a próxima leitura do Exact para saber se não foi cancelada";
  if (!/^\s*efetivada\s*$/i.test(String(e.sit || ""))) return "no Exact está \"" + (e.sit || "sem situação") + "\"";
  const s = situacaoExact(e); if (s?.k === "entrada" || s?.k === "quita") return "tem promissória deste cliente, veja ao lado";
  if (!(Number(e.rev) > 0)) return "sem o Total Revertido no 360, veja na tela 162";
  if (Math.abs(Number(e.rev) - Number(i.valor)) >= 0.005) return "o Total Revertido é " + fmtMoeda(Number(e.rev));
  const o = itensVenda(c.venda).find((x: any) => x.id !== i.id && x.tipo !== "pagamento" && x.status !== "cancelada" && (mesmoValorVenda(x.valor, i.valor) || dias(x.dataVenda, i.dataVenda) <= 7));
  return o ? "pode ser a mesma compra da nº " + o.numero + " (" + fmtMoeda(o.valor) + ")" : "";
}

/** o que a venda é no Exact + as outras vendas do cliente lá */
export function SituacaoNoExact({ e, semLista }: { e?: ValorExact; semLista?: boolean }) {
  const s = situacaoExact(e); if (!s || !e) return null;
  return <div className={"cv-sit " + s.k}><b>{s.rotulo}</b>{s.detalhe && <div>{s.detalhe}</div>}
    {!semLista && !!e.irmas?.length && <details><summary>Outras vendas deste cliente no Exact ({e.irmas.length})</summary>{e.irmas.map(i => <div key={i.n}>{linhaIrma(i)}</div>)}</details>}</div>;
}

export function useDecidirItem(c: any, i: any, e?: ValorExact, onFeito?: () => void) {
  const { executar, toast } = useApp() as any;
  const [ed, setEd] = useState<string | null>(null); const [prom, setProm] = useState<{ total: string; entrada: string; nota: string } | null>(null); const [ocup, setOcup] = useState(false);
  const ehProm = i.tipo === "promissoria";
  const fazer = async (fn: () => Promise<any>, ok: string) => { setOcup(true); return executar(async () => { try { await fn(); } finally { setOcup(false); } }, ok); }; // libera ao gravar, sem esperar a tela recarregar
  const gravar = (v: number) => A.corrigirItemVenda(i.id, i.numero, v, i.dataVenda || "", i.vencimento || "");
  const mudarValor = async (v: number) => {
    if (v <= 0) { toast("Valor inválido"); return; }
    if (Math.abs(v - Number(i.valor)) < 0.005) { setEd(null); return; }
    if (await fazer(() => gravar(v), "Valor da nº " + i.numero + ": " + fmtMoeda(v))) setEd(null);
  };
  const validar = async () => {
    const v = ed !== null ? parseMoeda(ed) : Number(i.valor); if (v <= 0) { toast("Valor inválido"); return; }
    const s = situacaoExact(e);
    const av = s && !ehProm && !["efetivada", "entrada"].includes(s.k) ? s : null;
    if (av && !confirm("Venda " + i.numero + ": " + av.rotulo + "." + (av.detalhe ? "\n\n" + av.detalhe + "." : "") + (av.k === "quita" ? "\n\nSe a entrada já foi validada, corrija o valor antes, senão ela conta duas vezes." : "")
      + (av.k.startsWith("prom") ? "\n\nPara registrar o que ainda não foi pago, use Promissória." : "") + "\n\nValidar por " + fmtMoeda(v) + " mesmo assim?")) return;
    if (await fazer(async () => { if (Math.abs(v - Number(i.valor)) >= 0.005) await gravar(v); await A.decidirItensVenda(c.id, [{ id: i.id, status: "efetivada" }]); },
      ehProm ? "Promissória " + i.numero + " confirmada: fica pendente até o pagamento" : "Nº " + i.numero + " efetivado")) { setEd(null); onFeito && onFeito(); }
  };
  const cancelar = async () => { if (!confirm("Cancelar a venda nº " + i.numero + " de " + c.cliente + " (" + fmtMoeda(i.valor) + ")?")) return;
    if (await fazer(() => A.decidirItensVenda(c.id, [{ id: i.id, status: "cancelada" }]), "Nº " + i.numero + " cancelado")) onFeito && onFeito(); };
  const abrirProm = () => { if (prom) { setProm(null); return; }
    const s = sugestaoProm(e), v = ed !== null ? parseMoeda(ed) : Number(i.valor);
    const outra = itensVenda(c.venda).find((x: any) => x.id !== i.id && x.tipo === "promissoria" && x.status !== "cancelada");
    setProm({ total: fmt(s ? s.total : v), entrada: fmt(s ? s.entrada : 0), nota: [s?.nota, outra && "Este cliente já tem a promissória nº " + outra.numero + " (" + fmtMoeda(outra.valor) + ") lançada, confira se não é a mesma."].filter(Boolean).join(" ") }); };
  const tot = prom ? parseMoeda(prom.total) : 0, ent = prom ? parseMoeda(prom.entrada) : 0, resto = Math.max(0, tot - ent);
  const confirmarProm = async () => {
    if (tot <= 0) { toast("Informe o total da venda"); return; } if (ent >= tot) { toast("A entrada tem que ser menor que o total"); return; }
    if (await fazer(() => A.itemPromissoria(i.id, tot, ent), ent > 0 ? "Entrada efetivada e promissória registrada" : "Promissória registrada")) { setProm(null); setEd(null); onFeito && onFeito(); }
  };
  const conf = ed === null ? conferirItem(c, i, e) : null, rev = Number(e?.rev) || 0;
  const valor = <>
    <input className="cv-valor" inputMode="decimal" disabled={ocup} aria-label={"Valor da venda " + i.numero} value={ed !== null ? ed : fmt(i.valor)} onChange={x => setEd(moedaDigitando(x.target.value))}
      onBlur={x => { if (ed !== null && !(x.relatedTarget as HTMLElement | null)?.closest?.("[data-item='" + i.id + "']")) mudarValor(parseMoeda(ed)); }} onKeyDown={x => { if (x.key === "Enter") (x.target as HTMLInputElement).blur(); }} />
    {conf === "" ? <div className="cv-conf" title="Valor igual ao Total Revertido da tela 162, venda efetivada no Exact e nenhuma outra venda para a mesma compra">✓ Conferido · pode validar</div>
      : conf ? <div className="hint" style={{ whiteSpace: "normal" }}>Não conferido: {conf}</div> : null}
    {!ehProm && e?.vista !== false && /^\s*efetivada\s*$/i.test(String(e?.sit || "")) && rev > 0 && Math.abs(rev - Number(i.valor)) >= 0.005 && <button type="button" className="btn sm" disabled={ocup} title="Troca o valor daqui pelo Total Revertido da tela 162 do Tático" onClick={() => mudarValor(rev)}>Usar {fmtMoeda(rev)}</button>}
  </>;
  const botoes = <div data-item={i.id} className="cv-dec">
    <button type="button" className="btn sm" disabled={ocup} title={ehProm ? "Confirma a promissória: fica pendente até o pagamento" : "Vira venda efetivada"} onClick={validar}>✅ Validar</button>
    <button type="button" className={"btn sm" + (/promiss/i.test(e?.sit || "") || situacaoExact(e)?.k === "prom_aguard" ? " cv-prom-sug" : "")} disabled={ocup} title="Entrada + promissória, ou 100% promissória" onClick={abrirProm}>💳 Promissória</button>
    <button type="button" className="btn sm" style={{ color: "var(--danger)" }} disabled={ocup} onClick={cancelar}>❌ Cancelar</button>
  </div>;
  const painel = prom && <div className="cv-prom">
    <b>💳 Promissória · venda {i.numero}</b>
    <label>Total da venda<input inputMode="decimal" value={prom.total} onChange={x => setProm({ ...prom, total: moedaDigitando(x.target.value) })} /></label>
    <label>Pago à vista (entrada)<input inputMode="decimal" value={prom.entrada} onChange={x => setProm({ ...prom, entrada: moedaDigitando(x.target.value) })} /></label>
    <button className="btn ghost sm" type="button" onClick={() => setProm({ ...prom, entrada: "0,00" })}>100% promissória</button>
    <div className="cv-prom-res">Promissória: <b>{fmtMoeda(resto)}</b>{tot > 0 ? " (" + Math.round(resto / tot * 100) + "%)" : ""}<br /><span className="hint">{ent > 0 ? "Fica: entrada efetivada + promissória" : "Fica: 100% promissória"}</span></div>
    <button className="btn primary sm" type="button" disabled={ocup} onClick={confirmarProm}>✅ Confirmar promissória</button>
    <button className="btn ghost sm" type="button" onClick={() => setProm(null)}>fechar</button>
    {prom.nota && <div className="hint" style={{ flexBasis: "100%" }}>{prom.nota}</div>}
  </div>;
  return { valor, botoes, painel };
}
