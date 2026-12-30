// Quadro do cliente no Exact, como na tela 162 do Tático: todas as vendas do CPF/CNPJ, o que já está no 360 e o valor provável da promissória.
// Só para a Gestão: o banco não manda nada para os outros perfis. A entrada e a promissória são validadas aqui, sempre no clique.
import { useState } from "react";
import { useApp } from "../estado";
import { fmtDate, fmtMoeda, moedaDigitando, parseMoeda } from "../lib/regras";
import { fmtDoc, no360, quadroExact, type IrmaExact, type PromProvavel, VENDA_PEQUENA, valorIrma, type ValorExact } from "../lib/situacaoExact";

const LIMITE = 8;
export const temQuadro = (e?: ValorExact) => !!e && ((e.irmas || []).length > 0 || /promiss/i.test(String(e.sit || "")));

export function DocCliente({ doc }: { doc?: string | null }) {
  const { toast } = useApp() as any; if (!doc) return null;
  const t = fmtDoc(doc), nome = doc.length > 11 ? "CNPJ" : "CPF";
  return <span className="qx-doc">{nome} <b>{t}</b> <button type="button" className="btn ghost sm" title={"Copia o " + nome + " para buscar na tela 162 do Tático"}
    onClick={() => { try { navigator.clipboard.writeText(doc).then(() => toast(nome + " copiado"), () => toast("Não consegui copiar")); } catch { toast("Não consegui copiar"); } }}>Copiar</button></span>;
}

/** o que dá para validar daqui. valor = o que será gravado na entrada; null = esta venda não está a conferir nesta tela. Cada ação devolve true quando gravou */
export type AcoesQuadro = { valor: (n: string) => number | null; ocupado: (n: string) => boolean; entrada: (n: string) => Promise<boolean>; prom: (n: string, valor: number) => Promise<boolean> };

/** uma compra: a entrada e a promissória, cada uma com o seu botão, e o total das duas */
function Compra({ p, vendas, a }: { p: PromProvavel; vendas: IrmaExact[]; a?: AcoesQuadro }) {
  const { toast } = useApp() as any; const [ed, setEd] = useState<string | null>(null); const [ocup, setOcup] = useState(false);
  const acha = (n: string) => vendas.find(v => v.n === n)!, vp = acha(p.n), feita = Number(vp.prom) > 0 || Number(vp.pago) > 0;
  const ents = p.entradas.map(n => { const v = acha(n), pago = Number(v.pago) || 0, na = a ? a.valor(n) : null; return { n, v, ok: pago > 0, val: pago || na || valorIrma(v), pode: !pago && na != null }; });
  const val = feita ? (Number(vp.prom) || 0) + (Number(vp.pago) || 0) : ed !== null ? parseMoeda(ed) : p.valor || 0;
  const pode = !feita && p.valor != null && !!a && a.valor(p.n) != null, total = ents.reduce((s, x) => s + x.val, 0) + val;
  const feito = ents.filter(x => x.ok).reduce((s, x) => s + x.val, 0) + (feita ? val : 0), falta = ents.filter(x => x.pode);
  const parado = ocup || !!a?.ocupado(p.n) || ents.some(x => a?.ocupado(x.n));
  const rodar = async (fn: () => Promise<void>) => { setOcup(true); try { await fn(); } finally { setOcup(false); } };
  const validarProm = async () => { if (val <= 0) { toast("Informe o valor da promissória"); return false; } const ok = await a!.prom(p.n, val); if (ok) setEd(null); return ok; };
  const tudo = () => rodar(async () => { for (const x of falta) if (!(await a!.entrada(x.n))) return; if (await validarProm()) toast("Compra validada: " + fmtMoeda(total)); });
  const estado = (v: IrmaExact) => { const s = no360(v); return <span className={"qx-360 " + s.k}>{s.txt}</span>; };
  return <div className="qx-compra">
    {ents.map(x => <div key={x.n} className="qx-item"><span className="qx-r">💵 Entrada</span><span>nº <b>{x.n}</b></span><b className="v">{fmtMoeda(x.val)}</b>
      <span>{x.ok ? <span className="qx-360 ok">✓ Validada</span> : x.pode ? <button type="button" className="btn sm" disabled={parado} onClick={() => rodar(async () => { await a!.entrada(x.n); })}>✅ Validar entrada</button> : estado(x.v)}</span></div>)}
    <div className="qx-item"><span className="qx-r">💳 Promissória{!feita && <small>{p.aguarda ? "provável, aguardando aprovação" : "valor provável"}</small>}</span><span>nº <b>{p.n}</b></span>
      {pode ? <input className="cv-valor v" inputMode="decimal" aria-label={"Valor da promissória " + p.n} disabled={parado} value={ed !== null ? ed : (p.valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} onChange={x => setEd(moedaDigitando(x.target.value))} /> : <b className="v">{feita || p.valor != null ? fmtMoeda(val) : "—"}</b>}
      <span>{feita ? <span className="qx-360 ok">✓ Validada</span> : pode ? <button type="button" className="btn sm" disabled={parado} onClick={() => rodar(async () => { await validarProm(); })}>✅ Validar promissória</button> : p.valor != null ? estado(vp) : p.conta}</span></div>
    {(feita || p.valor != null) && <div className="qx-item qx-tot"><span className="qx-r">Total da compra</span><span /><b className="v">{fmtMoeda(total)}</b>
      <span>{feito >= total - 0.005 ? <span className="qx-360 ok">✓ Tudo validado</span> : <>{pode && falta.length > 0 && <button type="button" className="btn primary sm" disabled={parado} onClick={tudo}>✅ Validar entrada e promissória</button>}{feito > 0 && <span className="hint"> Validado até agora: {fmtMoeda(feito)}</span>}</>}</span></div>}
    {!feita && p.valor != null && <div className="hint">No Exact a nº {p.n} está com {fmtMoeda(p.total)}{p.entradas.length ? ", que já inclui a entrada. A promissória é só a diferença" : ", " + p.conta}.{p.aviso ? " " + p.aviso : ""}</div>}
    {(feita || p.valor == null) && p.aviso && <div className="hint">{p.aviso}</div>}
  </div>;
}

export function QuadroExact({ numero, e, marcar, acoes }: { numero: string; e: ValorExact; marcar: string[]; acoes?: AcoesQuadro }) {
  const [todas, setTodas] = useState(false);
  const { vendas, proms } = quadroExact(numero, e);
  const vis = todas ? vendas : vendas.slice(-LIMITE);
  return <div className="qx">
    <div className="qx-cab"><b>Vendas deste cliente no Exact ({vendas.length})</b><DocCliente doc={e.doc} />
      {vis.length < vendas.length && <button type="button" className="btn ghost sm" onClick={() => setTodas(true)}>Ver as {vendas.length - vis.length} mais antigas</button>}</div>
    <table><thead><tr><th>Data</th><th>Venda</th><th className="v">Total Revertido</th><th>Situação no Exact</th><th>Vendedor</th><th>No 360</th></tr></thead>
      <tbody>{vis.map(v => { const s = no360(v), val = valorIrma(v), rev = Number(v.rev) > 0;
        return <tr key={v.n} className={(marcar.includes(v.n) ? "aqui" : "") + (v.vista === false ? " fora" : "")}>
          <td>{v.data ? fmtDate(v.data) : "—"}</td><td><b>{v.n}</b></td>
          <td className="v"><b>{fmtMoeda(val)}</b>{!rev && <small title="Os itens desta venda não estão no 360, este é o recebido do relatório">recebido, sem frete</small>}
            {val > 0 && val <= VENDA_PEQUENA && <small className="at">venda pequena, veja se é cupom</small>}</td>
          <td>{v.vista === false ? <>Não veio na última leitura<small>pode ter sido cancelada, ou é antiga · era {v.sit || "sem situação"}</small></> : v.sit || "—"}</td><td>{v.vend || "—"}</td>
          <td><span className={"qx-360 " + s.k}>{s.k === "ok" ? "✓ " : ""}{s.txt}</span></td></tr>; })}</tbody></table>
    {proms.map(p => <Compra key={p.n} p={p} vendas={vendas} a={acoes} />)}
  </div>;
}
