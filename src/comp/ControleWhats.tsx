// 📊 Controle das mensagens de agendamento pelo WhatsApp: quantas saíram no período, quem mandou e o que cada
// cliente respondeu. Mesmo painel na montagem (Fila a agendar) e no checklist; cada tela traz os dados já no
// formato abaixo. Só para ver — não muda nada.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { fmtDate, fmtDateTime } from "../lib/regras";

export type EnvioWhats = {
  em: string; dia: string; por: string; falhou?: boolean; erro?: string | null; auto?: boolean;
  id: any; cliente?: string; ref?: string; oferta?: boolean; res?: string | null; resposta_em?: string | null; tipoTxt?: string;
  /** situação ATUAL (bem visível): [texto, cor, detalhe] — ex.: ["✅ AGENDADO", "#15803d", "05/01 às 08:00 · Adriel"] */
  situacao?: [string, string, string?]; respTexto?: string | null; leitura?: string;
};
type Cat = [string, string, string]; // chave, nome, cor

const hojeSP = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const maisDias = (d: string, n: number) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

export default function ControleWhats({ titulo, carregar, cats, nota, toast, fechar, abrir, acao }: {
  titulo: string; carregar: (de: string, ate: string) => Promise<EnvioWhats[]>; cats: Cat[]; nota: string;
  acao?: (x: EnvioWhats, recarregar: () => void) => any;
  toast: (t: string) => void; fechar: () => void; abrir: (id: any) => void;
}) {
  const h = hojeSP();
  const menos = (n: number) => maisDias(h, -n);
  const [de, setDe] = useState(h);
  const [ate, setAte] = useState(h);
  const [todos, setTodos] = useState<EnvioWhats[] | null>(null);
  const [quem, setQuem] = useState("");
  const [res, setRes] = useState("");
  const [versao, setVersao] = useState(0);
  useEffect(() => { setTodos(null); carregar(de, ate).then(r => setTodos(r || [])).catch((e: any) => { toast(e.message); setTodos([]); }); }, [de, ate, versao]);

  const lista = todos || [];
  const respondeu = new Set(cats.map(c => c[0]).filter(k => k !== "aguardando" && k !== "sem"));
  const manuais = lista.filter(x => !x.falhou && !x.auto);
  const ofertas = manuais.filter(x => x.oferta);
  const auto = lista.filter(x => !x.falhou && x.auto).length;
  const falhas = lista.filter(x => x.falhou).length;
  const conta = (l: EnvioWhats[], k: string) => l.filter(x => x.res === k).length;
  const respond = (l: EnvioWhats[]) => l.filter(x => x.res && respondeu.has(x.res)).length;
  const pessoas = [...new Set(manuais.map(x => x.por))].sort((a, b) => manuais.filter(x => x.por === b).length - manuais.filter(x => x.por === a).length);
  const dias = [...new Set(manuais.map(x => x.dia))].sort().reverse();
  const vis = lista.filter(x => (!quem || x.por === quem) && (!res || (res === "falhou" ? x.falhou : res === "auto" ? x.auto && !x.falhou : x.res === res)));
  const pct = (a: number, b: number) => b ? Math.round(a * 100 / b) + "%" : "—";
  const th: any = { textAlign: "right", padding: "6px 8px", fontSize: 12, color: "var(--ink-faint)", fontWeight: 700, borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" };
  const td: any = { textAlign: "right", padding: "6px 8px", borderBottom: "1px solid var(--line)", fontVariantNumeric: "tabular-nums" };

  const tabela = (titulo: string, linhas: [string, EnvioWhats[]][]) => <div style={{ overflowX: "auto", marginTop: 12 }}>
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
      <thead><tr><th style={{ ...th, textAlign: "left" }}>{titulo}</th><th style={th}>Enviadas</th>
        {cats.map(([k, t]) => <th key={k} style={th}>{t.replace(/^\S+ /, "")}</th>)}<th style={th}>Responderam</th></tr></thead>
      <tbody>{linhas.map(([nome, l]) => { const of = l.filter(x => x.oferta);
        return <tr key={nome}><td style={{ ...td, textAlign: "left", fontWeight: 700 }}>{nome}</td><td style={{ ...td, fontWeight: 800 }}>{l.length}</td>
          {cats.map(([k, , c]) => <td key={k} style={{ ...td, color: conta(of, k) ? c : "var(--ink-faint)" }}>{conta(of, k)}</td>)}
          <td style={td}>{respond(of)} <small style={{ color: "var(--ink-faint)" }}>({pct(respond(of), of.length)})</small></td></tr>; })}</tbody>
    </table></div>;

  const cards: [string, number, string, string][] = [["📲 Enviadas pela equipe", manuais.length, "#1d4ed8", ""],
    ...cats.map(([k, t, c]) => [t, conta(ofertas, k), c, k] as [string, number, string, string]),
    ["💬 Responderam", respond(ofertas), "#7c3aed", ""], ["🤖 Automáticas", auto, "#6b7280", "auto"],
    ...(falhas ? [["⚠️ Não saíram", falhas, "#dc2626", "falhou"] as [string, number, string, string]] : [])];

  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", zIndex: 1100, display: "flex", justifyContent: "flex-end" }}>
    <div onClick={e => e.stopPropagation()} style={{ width: "min(1000px, 100%)", height: "100%", background: "#fff", color: "#111", display: "flex", flexDirection: "column", boxShadow: "-10px 0 40px rgba(0,0,0,.25)" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1, fontSize: 18, fontWeight: 900 }}>{titulo}</div>
          <button className="btn sm ghost" onClick={fechar}>✕</button></div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          {([["Hoje", h, h], ["Ontem", menos(1), menos(1)], ["7 dias", menos(6), h], ["30 dias", menos(29), h]] as [string, string, string][]).map(([t, a, b]) =>
            <button key={t} className={"btn sm" + (de === a && ate === b ? " primary" : " ghost")} onClick={() => { setDe(a); setAte(b); }}>{t}</button>)}
          <span className="hint">de</span><input type="date" value={de} onChange={e => e.target.value && setDe(e.target.value)} style={{ maxWidth: 150 }} />
          <span className="hint">até</span><input type="date" value={ate} onChange={e => e.target.value && setAte(e.target.value)} style={{ maxWidth: 150 }} />
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>
        {todos === null ? <div className="hint">Carregando…</div> : <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
            {cards.map(([t, n, c, k]) => <button key={t} onClick={() => k && setRes(res === k ? "" : k)} style={{ textAlign: "left", border: "2px solid " + (res && res === k ? c : "var(--line)"), borderRadius: 10, padding: "8px 10px", background: "#fff", color: "#111", cursor: k ? "pointer" : "default" }}>
              <div style={{ fontSize: 24, fontWeight: 900, color: c }}>{n}</div><div style={{ fontSize: 12.5, fontWeight: 700 }}>{t}</div>
              {k && k !== "falhou" && k !== "auto" ? <div className="hint" style={{ fontSize: 11.5 }}>{pct(n, ofertas.length)} das ofertas</div> : null}</button>)}
          </div>
          <div className="hint" style={{ marginTop: 6 }}>{nota}</div>
          {pessoas.length > 0 && tabela("Quem enviou", pessoas.map(p => [p, manuais.filter(x => x.por === p)]))}
          {dias.length > 1 && tabela("Dia", dias.map(dd => [fmtDate(dd), manuais.filter(x => x.dia === dd)]))}
          <div className="chips" style={{ marginTop: 14 }}>
            <button className={"chip" + (!quem ? " on" : "")} onClick={() => setQuem("")}>Todos</button>
            {[...new Set(lista.map(x => x.por))].map(p => <button key={p} className={"chip" + (quem === p ? " on" : "")} onClick={() => setQuem(quem === p ? "" : p)}>{p} <span className="n">{lista.filter(x => x.por === p).length}</span></button>)}
            {res && <button className="chip on" onClick={() => setRes("")}>✕ {cards.find(c => c[3] === res)?.[0] || res}</button>}
          </div>
          {!vis.length ? <div className="empty">Nenhuma mensagem no período.</div> : vis.map((x, i) => {
            const r = cats.find(z => z[0] === x.res);
            return <div key={i} className="cli-row" style={{ display: "block", borderLeft: "4px solid " + (x.falhou ? "#dc2626" : r?.[2] || "#cbd5e1") }} onClick={() => abrir(x.id)}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                <span className="hint">{fmtDateTime(x.em)}</span>
                <span className="nome" style={{ flex: 1 }}>{x.cliente || "—"} <small style={{ color: "var(--ink-faint)" }}>{x.ref}</small></span>
                <span className="hint">por <b>{x.por}</b>{x.tipoTxt ? " · " + x.tipoTxt : ""}</span>
                {x.situacao && <span style={{ fontSize: 14, fontWeight: 900, padding: "4px 12px", borderRadius: 999, color: "#fff", background: x.situacao[1], whiteSpace: "nowrap" }}
                  title={x.situacao[2] || ""}>{x.situacao[0]}</span>}</div>
              {x.situacao?.[2] && <div className="hint" style={{ textAlign: "right", fontWeight: 700, color: x.situacao[1] }}>{x.situacao[2]}</div>}
              <div className="meta" style={{ fontWeight: 700, color: x.falhou ? "#dc2626" : r?.[2] }}>
                {x.falhou ? "⚠️ não saiu" + (x.erro ? ": " + String(x.erro).slice(0, 120) : "") : r ? r[1] + (x.resposta_em ? " · " + fmtDateTime(x.resposta_em) : "") : ""}
                {x.respTexto && !x.falhou && <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}> — “{x.respTexto}”</span>}</div>
              {x.leitura && !x.falhou && <div style={{ fontSize: 12.5, fontWeight: 800, color: "#7c3aed" }}>🧠 {x.leitura}</div>}
              {acao && <div style={{ marginTop: 4 }}>{acao(x, () => setVersao(v => v + 1))}</div>}
            </div>; })}
        </>}
      </div>
      <div className="hint" style={{ padding: "8px 16px", borderTop: "1px solid var(--line)" }}>Só acompanhamento — clicar no cliente abre a ficha.</div>
    </div>
  </div>, document.body);
}
