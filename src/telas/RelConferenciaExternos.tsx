// 📋 Relatório para conferência — vendas dos consultores externos no ciclo de pagamento (dia 29 de um mês ao dia 28 do seguinte).
// Mesmo formato da planilha "VENDAS EXTERNOS" que a Gestão montava à mão: CLIENTE · VALOR · DATA · VENDA · CONSULTOR.
// Entra o que conta para o pagamento: nº pago efetivado + pagamento de promissória (pela data em que entrou).
// Promissória ainda não paga e venda aguardando a Gestão não entram (aparecem à parte, só para conferir).
import { useMemo, useState } from "react";
import { useApp } from "../estado";
import { baixarXlsxFormatado } from "../lib/planilha";
import { competenciaItem, efetivadaComOutroNumero, fmtDate, fmtMoeda, hojeISO, itensVenda } from "../lib/regras";

import { cicloDoMes, nomeCiclo as nomeMes, somaMes, ultimoFechado } from "../lib/ciclo";
export { cicloDoMes };

type L = { cliente: string; valor: number; data: string; venda: string; consultor: string; alm: string };

export default function RelConferenciaExternos({ fechar }: { fechar: () => void }) {
  const { R, st } = useApp() as any;
  const h = hojeISO();
  const [mes, setMes] = useState(ultimoFechado(h));
  const [de, ate] = cicloDoMes(mes);
  const ehExterno = (id: string) => ((st.usuarios || []).find((u: any) => u.id === id)?.setores || []).includes("consultor_externo");
  const primeiro = (n: string) => String(n || "").trim().split(/\s+/)[0].toUpperCase();

  const { linhas, pend, prom } = useMemo(() => {
    const porNum = new Map<string, L>(); const pend: L[] = []; const prom: L[] = [];
    for (const c of st.chamados || []) {
      if (!c.venda || !c.consultorId || R.ehDireto(c) || !ehExterno(c.consultorId)) continue;
      const cons = primeiro(R.nomeUser(c.consultorId));
      const itens = itensVenda(c.venda);
      const pagos = new Set(itens.filter((i: any) => i.tipo === "pagamento" && i.status === "efetivada").map((i: any) => String(i.numero)));
      for (const i of itens) {
        if (i.status === "cancelada" || i.temp || efetivadaComOutroNumero(c.venda, i)) continue; // temp = lançada só para a Gestão conferir
        const data = competenciaItem(i.dataVenda, i.decididoEm, i.registradoEm);
        if (!data || data < de || data > ate) continue;
        const l: L = { cliente: c.cliente, valor: Number(i.valor) || 0, data, venda: String(i.numero || ""), consultor: cons, alm: c.id };
        if (i.status === "registrada") { pend.push(l); continue; }
        if (i.tipo === "promissoria") { if (!pagos.has(l.venda)) prom.push(l); continue; }
        // mesmo nº lançado em dois cadastros: conta uma vez (fica o cadastro mais novo)
        const ex = porNum.get(l.venda);
        if (!ex || ex.alm < l.alm) porNum.set(l.venda, l);
      }
    }
    const ord = (a: L, b: L) => a.consultor.localeCompare(b.consultor, "pt-BR") || a.data.localeCompare(b.data) || a.venda.localeCompare(b.venda);
    return { linhas: Array.from(porNum.values()).sort(ord), pend: pend.sort(ord), prom: prom.sort(ord) };
  }, [st.chamados, de, ate]);

  const porCons = useMemo(() => {
    const m = new Map<string, { n: number; v: number }>();
    for (const l of linhas) { const x = m.get(l.consultor) || { n: 0, v: 0 }; x.n++; x.v += l.valor; m.set(l.consultor, x); }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [linhas]);
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  // visitas do ciclo: nº oficial lançado pela Gestão (R$ por visita) — consultores e medidores
  const valorVisita = Number(R.cfg().pagamentoVisita) || 0;
  const vis = ((st.visitasCiclo || []) as any[]).filter(v => v.ciclo === mes).sort((a, b) => (a.papel === b.papel ? 0 : a.papel === "medidor" ? 1 : -1) || a.pessoa.localeCompare(b.pessoa, "pt-BR"));
  const totVis = vis.reduce((s, v) => s + v.visitas, 0);

  const gerar = () => baixarXlsxFormatado("VENDAS_EXTERNOS_" + de.slice(8, 10) + "-" + de.slice(5, 7) + "_a_" + ate.slice(8, 10) + "-" + ate.slice(5, 7) + "-" + ate.slice(0, 4) + ".xlsx", "VENDAS A CONFIRMAR",
    [{ titulo: "CLIENTE", largura: 58.57 }, { titulo: "VALOR", largura: 14.86, tipo: "moeda", alinhar: "left" }, { titulo: "DATA", largura: 12, tipo: "data", alinhar: "center" },
     { titulo: "VENDA", largura: 12, alinhar: "center" }, { titulo: "CONSULTOR", largura: 20.57, alinhar: "center" }],
    linhas.map(l => [l.cliente, l.valor, l.data, l.venda, l.consultor]),
    vis.length ? [{ aba: "VISITAS", cols: [{ titulo: "NOME", largura: 30 }, { titulo: "FUNÇÃO", largura: 14, alinhar: "center" }, { titulo: "VISITAS", largura: 12, alinhar: "center" }, { titulo: "VALOR POR VISITA", largura: 18, tipo: "moeda", alinhar: "left" }, { titulo: "TOTAL", largura: 16, tipo: "moeda", alinhar: "left" }],
      linhas: [...vis.map(v => [primeiro(v.pessoa), v.papel === "medidor" ? "MEDIDOR" : "CONSULTOR", v.visitas, valorVisita, v.visitas * valorVisita]), ["TOTAL", "", totVis, null, totVis * valorVisita]] }] : []);

  return (
    <div className="card" style={{ padding: 16, marginBottom: 14, borderLeft: "4px solid var(--primary)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div><b style={{ fontSize: 16 }}>📋 Relatório para conferência · vendas dos externos</b>
          <div className="hint">Ciclo de pagamento: dia 29 de um mês ao dia 28 do seguinte. Mesmo formato da planilha de conferência (cliente, valor, data, venda, consultor).</div></div>
        <button className="btn sm" onClick={fechar}>✕ Fechar</button>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "12px 0" }}>
        <button className="btn sm" onClick={() => setMes(somaMes(mes, -1))}>◀</button>
        <b>Ciclo de {nomeMes(mes)}: {fmtDate(de)} a {fmtDate(ate)}</b>
        <button className="btn sm" onClick={() => setMes(somaMes(mes, 1))}>▶</button>
        {mes !== ultimoFechado(h) && <button className="chip" onClick={() => setMes(ultimoFechado(h))}>Último ciclo fechado</button>}
        {ate >= h && <span className="pill" style={{ color: "var(--warn)", borderColor: "var(--warn)" }}>ciclo em andamento</span>}
        <button className="btn primary" style={{ marginLeft: "auto" }} disabled={!linhas.length} onClick={gerar}>⬇ Gerar planilha de conferência</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8 }}>
        {porCons.map(([k, x]) => <div key={k} className="card" style={{ padding: "8px 10px" }}><b>{k}</b><div className="hint">{x.n} venda{x.n === 1 ? "" : "s"}</div><b>{fmtMoeda(x.v)}</b></div>)}
        <div className="card" style={{ padding: "8px 10px", background: "var(--surface-2)" }}><b>TOTAL</b><div className="hint">{linhas.length} vendas</div><b>{fmtMoeda(total)}</b></div>
      </div>
      <div style={{ marginTop: 12 }}>
        <b>🚶 Visitas do ciclo</b> <span className="hint">({fmtMoeda(valorVisita)} por visita · nº oficial lançado pela Gestão em Gestão → Financeiro)</span>
        {vis.length ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8, marginTop: 6 }}>
          {vis.map(v => <div key={v.id} className="card" style={{ padding: "8px 10px" }}><b>{primeiro(v.pessoa)}</b> <span className="hint">{v.papel}</span><div>{v.visitas} visitas</div><b>{fmtMoeda(v.visitas * valorVisita)}</b></div>)}
          <div className="card" style={{ padding: "8px 10px", background: "var(--surface-2)" }}><b>TOTAL</b><div>{totVis} visitas</div><b>{fmtMoeda(totVis * valorVisita)}</b></div>
        </div> : <div className="hint" style={{ marginTop: 4 }}>Ainda não lançado para este ciclo.</div>}
        {vis.length > 0 && <div className="hint" style={{ marginTop: 4 }}>A planilha sai com uma segunda aba, VISITAS, com esses números.</div>}
      </div>
      {(pend.length > 0 || prom.length > 0) && <div style={{ marginTop: 12, fontSize: 13.5 }}>
        {pend.length > 0 && <p style={{ margin: "4px 0", color: "var(--warn)" }}>⏳ <b>{pend.length} venda(s) aguardando a Gestão</b> no ciclo ({fmtMoeda(pend.reduce((s, l) => s + l.valor, 0))}) — não entram até serem aprovadas: {pend.map(l => l.venda + " " + l.cliente.split(" ")[0] + " (" + l.consultor + ")").join(" · ")}</p>}
        {prom.length > 0 && <p style={{ margin: "4px 0" }}>🧾 <b>{prom.length} promissória(s) ainda não paga(s)</b> ({fmtMoeda(prom.reduce((s, l) => s + l.valor, 0))}) — entram no ciclo em que forem pagas: {prom.map(l => l.venda + " " + l.cliente.split(" ")[0] + " (" + l.consultor + ")").join(" · ")}</p>}
      </div>}
    </div>
  );
}
