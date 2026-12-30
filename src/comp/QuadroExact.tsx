// Quadro do cliente no Exact, como na tela 162 do Tático: todas as vendas do CPF/CNPJ, o que já está no 360 e o valor provável da promissória.
// Só para a Gestão: o banco não manda nada para os outros perfis. Aqui nada é gravado, a conferência continua manual.
import { useState } from "react";
import { useApp } from "../estado";
import { fmtDate, fmtMoeda } from "../lib/regras";
import { fmtDoc, no360, quadroExact, VENDA_PEQUENA, valorIrma, type ValorExact } from "../lib/situacaoExact";

const LIMITE = 8;
export const temQuadro = (e?: ValorExact) => !!e && ((e.irmas || []).length > 0 || /promiss/i.test(String(e.sit || "")));

export function DocCliente({ doc }: { doc?: string | null }) {
  const { toast } = useApp() as any; if (!doc) return null;
  const t = fmtDoc(doc), nome = doc.length > 11 ? "CNPJ" : "CPF";
  return <span className="qx-doc">{nome} <b>{t}</b> <button type="button" className="btn ghost sm" title={"Copia o " + nome + " para buscar na tela 162 do Tático"}
    onClick={() => { try { navigator.clipboard.writeText(doc).then(() => toast(nome + " copiado"), () => toast("Não consegui copiar")); } catch { toast("Não consegui copiar"); } }}>Copiar</button></span>;
}

export function QuadroExact({ numero, e, marcar }: { numero: string; e: ValorExact; marcar: string[] }) {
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
    {proms.map(p => <div key={p.n} className="qx-prom">💳 Promissória nº <b>{p.n}</b> · total <b>{fmtMoeda(p.total)}</b>
      {p.valor != null ? <> · valor provável <b className="qx-val">{fmtMoeda(p.valor)}</b> <span className="hint">({p.conta})</span></> : <> · {p.conta}</>}
      {p.aviso && <div className="hint">{p.aviso}</div>}</div>)}
  </div>;
}
