// 👷 Agenda dos montadores — quem está COM e quem está SEM montagem na semana, num quadro só.
// Linha = montador · coluna = dia. Cada célula mostra os clientes marcados e as horas livres; dia vazio de quem
// trabalha fica em destaque. Clicando numa célula com horário livre abre a lista da fila que serve para ele
// (linha que ele monta, cabe nas horas livres, mesma cidade/bairro primeiro) e já agenda dali — pelo mesmo
// caminho do agendamento normal (mt_agendar → Exact) ou reservando e enviando pelo WhatsApp da montagem.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtMoeda } from "../lib/regras";

const iso = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const soma = (s: string, n: number) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
const hojeIso = () => iso(new Date());
const br = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const COR: Record<string, string> = { projetado: "#7c3aed", pronta: "#059669", misto: "#2563eb" };
const CLS: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Misto" };
const MONTA: Record<string, string> = { projetado: "🪵 projetado", pronta: "📦 linha pronta", ambos: "os dois" };
const pn = (n: string) => String(n || "").split(" ")[0];
const norm = (s: any) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const serve = (monta: string, classe: string) => !monta || monta === "ambos" || !classe || monta === classe;
const horaMais = (h: string, horas: number) => { const [a, b] = h.split(":").map(Number); const t = a * 60 + b + Math.round(horas * 60); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };

export function MtQuadro() {
  const { toast } = useApp() as any;
  const segunda = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); })();
  const [ini, setIni] = useState(segunda);
  const [linha, setLinha] = useState("");
  const [q, setQ] = useState("");
  const [soLivres, setSoLivres] = useState(false);
  const [monts, setMonts] = useState<any[]>([]);
  const [livre, setLivre] = useState<Record<string, any> | null>(null);
  const [ag360, setAg360] = useState<any[]>([]);
  const [cal, setCal] = useState<any[]>([]);
  const [cel, setCel] = useState<{ m: any; dia: string; livre: number } | null>(null);
  const fim = soma(ini, 6);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => soma(ini, i)), [ini]);

  const carregar = async () => {
    setLivre(null);
    try {
      const [m, l, a, c] = await Promise.all([A.mtMontadores(), A.mtQuadroLivre(ini, fim), A.mtAgenda(ini, fim, null).catch(() => []), A.mtCalendario(ini, fim, null).catch(() => [])]);
      setMonts(m || []); setLivre(Object.fromEntries((l || []).map((x: any) => [x.id, x]))); setAg360(a || []); setCal(c || []);
    } catch (e: any) { toast(e.message); setLivre({}); }
  };
  useEffect(() => { carregar(); }, [ini]);

  // clientes por montador e dia (o que o 360 marcou + o que está no calendário do Exact, sem repetir a O.S.)
  const itens = useMemo(() => {
    const r: Record<string, { os: any; cliente: string; classe?: string; etapa?: string; bairro?: string }[]> = {};
    const add = (nome: string, dia: string, x: any) => { const k = norm(nome) + "|" + dia; const l = (r[k] = r[k] || []); if (!x.os || !l.some(y => String(y.os) === String(x.os))) l.push(x); };
    ag360.forEach((a: any) => (a.dias || []).forEach((d: string) => add(a.montadorNome, d, { os: a.os, cliente: a.cliente, classe: a.classe, etapa: a.etapa, bairro: a.cidade })));
    cal.forEach((e: any) => { for (let d = e.de; d && d <= e.ate; d = soma(d, 1)) if (d >= ini && d <= fim) add(e.montadorNome, d, { os: e.os, cliente: e.cliente || e.descricao || "—", classe: e.classe }); });
    return r;
  }, [ag360, cal, ini]);

  const linhas = useMemo(() => {
    const l = monts.filter(m => (!linha || m.monta === linha || m.monta === "ambos") && (!q.trim() || norm(m.nome).includes(norm(q)) || (m.regioes || []).some((r: string) => norm(r).includes(norm(q)))))
      .map(m => {
        const L = livre?.[m.id]; const cap = Number(L?.cap || m.horasDia || 8);
        const cels = dias.map(d => { const v = L?.dias?.[d] || [0, false, false]; return { dia: d, livre: Number(v[0]) || 0, trabalha: !!v[1], bloq: !!v[2], itens: itens[norm(m.nome) + "|" + d] || [] }; });
        const livresSemana = cels.filter(c => c.dia >= hojeIso()).reduce((s, c) => s + c.livre, 0);
        const diasVazios = cels.filter(c => c.dia >= hojeIso() && c.trabalha && !c.bloq && c.livre >= cap).length;
        return { m, cap, cels, livresSemana, diasVazios };
      });
    return (soLivres ? l.filter(x => x.diasVazios > 0) : l).sort((a, b) => b.diasVazios - a.diasVazios || b.livresSemana - a.livresSemana || a.m.nome.localeCompare(b.m.nome));
  }, [monts, livre, itens, linha, q, soLivres, dias]);

  const amanha = soma(hojeIso(), 1);
  const semNadaAmanha = linhas.filter(x => x.cels.some(c => c.dia === amanha && c.trabalha && !c.bloq && c.livre >= x.cap)).length;
  const horasLivres = linhas.reduce((s, x) => s + x.livresSemana, 0);
  const vazios = linhas.reduce((s, x) => s + x.diasVazios, 0);

  return <section className="view active">
    <div className="view-head"><div><h2>👷 Agenda dos montadores</h2>
      <p>Quem está com montagem e quem está <b>sem</b> na semana. Dia em <b style={{ color: "#dc2626" }}>vermelho</b> = montador trabalha e está sem nenhuma montagem.
        Clique num dia com horário livre para ver os clientes da fila que servem para ele e agendar dali — vai para a agenda dele e para o Exact.</p></div></div>

    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
      {[[semNadaAmanha, "sem montagem amanhã", "#dc2626"], [vazios, "dias vazios na semana", "#ea580c"], [Math.round(horasLivres), "horas livres na semana", "#2563eb"], [linhas.length, "montadores na lista", "#475569"]].map(([n, t, c]: any) =>
        <div key={t} style={{ flex: "1 1 160px", borderRadius: 12, padding: "10px 14px", background: c + "12", border: "1px solid " + c + "55" }}>
          <div style={{ fontSize: 26, fontWeight: 900, color: c, lineHeight: 1.1 }}>{livre === null ? "…" : n}</div><div style={{ fontSize: 12.5, fontWeight: 700 }}>{t}</div></div>)}
    </div>

    <div className="toolbar" style={{ alignItems: "center" }}>
      <button className="btn sm" onClick={() => setIni(soma(ini, -7))}>‹</button>
      <button className="btn sm" onClick={() => setIni(segunda)}>Esta semana</button>
      <button className="btn sm" onClick={() => setIni(soma(ini, 7))}>›</button>
      <b style={{ marginRight: 8 }}>{br(ini)} a {br(fim)}</b>
      <select value={linha} onChange={e => setLinha(e.target.value)} style={{ maxWidth: 200 }}>
        <option value="">Todas as linhas</option><option value="projetado">🪵 Quem monta projetado</option><option value="pronta">📦 Quem monta linha pronta</option></select>
      <div className="search" style={{ maxWidth: 240 }}><input placeholder="montador ou região" value={q} onChange={e => setQ(e.target.value)} /></div>
      <button className={"btn sm" + (soLivres ? " primary" : "")} onClick={() => setSoLivres(v => !v)}>{soLivres ? "✓ " : ""}Só quem tem dia vazio</button>
      <button className="btn sm ghost" onClick={carregar}>↻ Atualizar</button>
    </div>

    {livre === null ? <div className="empty">Montando o quadro…</div> : <div style={{ overflowX: "auto", border: "1px solid var(--line)", borderRadius: 12, background: "#fff" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1000, fontSize: 12.5 }}>
        <thead><tr>
          <th style={{ position: "sticky", left: 0, background: "#f8fafc", zIndex: 2, textAlign: "left", padding: "8px 10px", minWidth: 190, borderBottom: "1px solid var(--line)" }}>Montador</th>
          {dias.map(d => <th key={d} style={{ padding: "8px 6px", background: d === hojeIso() ? "#ecfdf5" : "#f8fafc", borderBottom: "1px solid var(--line)", borderLeft: "1px solid var(--line-soft)", minWidth: 120 }}>
            {DSEM[new Date(d + "T12:00").getDay()]} <b>{br(d)}</b>{d === hojeIso() ? " · hoje" : ""}</th>)}
        </tr></thead>
        <tbody>{linhas.map(({ m, cap, cels, diasVazios }) => <tr key={m.id}>
          <td style={{ position: "sticky", left: 0, background: "#fff", zIndex: 1, padding: "6px 10px", borderTop: "1px solid var(--line-soft)", verticalAlign: "top" }}>
            <div style={{ fontWeight: 800 }}>{m.nome}</div>
            <div className="hint" style={{ fontSize: 11 }}>{MONTA[m.monta] || "os dois"} · {cap} h/dia</div>
            {(m.regioes || []).length > 0 && <div style={{ fontSize: 11, color: "#1d4ed8" }}>📍 {(m.regioes as string[]).join(", ").toLowerCase()}</div>}
            {diasVazios > 0 && <div style={{ fontSize: 11, fontWeight: 800, color: "#dc2626" }}>{diasVazios} dia(s) sem montagem</div>}
          </td>
          {cels.map(c => {
            const passado = c.dia < hojeIso();
            const vazio = c.trabalha && !c.bloq && c.livre >= cap;
            const pode = !passado && c.trabalha && !c.bloq && c.livre >= 0.5;
            const bg = !c.trabalha ? "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 6px,#e2e8f0 6px,#e2e8f0 12px)" : c.bloq ? "#f1f5f9"
              : vazio ? (passado ? "#fef2f2" : "#fee2e2") : c.livre >= 0.5 ? "#fffbeb" : "#f0fdf4";
            return <td key={c.dia} onClick={() => pode && setCel({ m, dia: c.dia, livre: c.livre })} title={pode ? "Clique para agendar para " + m.nome : ""}
              style={{ verticalAlign: "top", padding: 5, borderTop: "1px solid var(--line-soft)", borderLeft: "1px solid var(--line-soft)", background: bg, cursor: pode ? "pointer" : "default", opacity: passado ? .55 : 1 }}>
              {!c.trabalha ? <div className="hint" style={{ fontSize: 11 }}>folga</div>
                : c.bloq ? <div className="hint" style={{ fontSize: 11 }}>🚫 bloqueado</div>
                : <>
                  <div style={{ height: 5, borderRadius: 999, background: "#e2e8f0", marginBottom: 4 }}>
                    <div style={{ height: "100%", width: Math.min(100, Math.round((cap - c.livre) / cap * 100)) + "%", borderRadius: 999, background: c.livre <= 0 ? "#16a34a" : "#f59e0b" }} /></div>
                  {c.itens.map((x, i) => <div key={i} style={{ fontSize: 11.5, padding: "2px 5px", marginBottom: 2, borderRadius: 5, background: "#fff", borderLeft: "3px solid " + (COR[x.classe || ""] || "#94a3b8"), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 150 }}
                    title={x.cliente}>{x.etapa === "aguardando" ? "⏳ " : ""}{String(x.cliente).split(" - ")[0]}</div>)}
                  {vazio ? <div style={{ fontWeight: 900, color: "#dc2626", fontSize: 12 }}>SEM MONTAGEM{!passado && <div style={{ fontWeight: 700, fontSize: 11 }}>＋ agendar ({c.livre} h)</div>}</div>
                    : c.livre >= 0.5 ? <div style={{ fontSize: 11, fontWeight: 800, color: "#b45309" }}>{c.livre} h livres{!passado && " · ＋"}</div>
                    : <div style={{ fontSize: 11, fontWeight: 800, color: "#15803d" }}>cheio</div>}
                </>}
            </td>; })}
        </tr>)}</tbody>
      </table>
    </div>}
    <div className="hint" style={{ marginTop: 8 }}>Listrado = folga do montador · ⏳ = aguardando o cliente confirmar pelo WhatsApp · cores: roxo projetado, verde linha pronta.
      Capacidade, dias de trabalho, linha e regiões de cada um ficam em <b>Montadores e capacidade</b>.</div>

    {cel && <PainelAgendar cel={cel} itensDia={itens[norm(cel.m.nome) + "|" + cel.dia] || []} fechar={() => setCel(null)} pronto={() => { carregar(); }} toast={toast} />}
  </section>;
}

/* clicou num dia livre: a fila que serve para este montador, neste dia */
function PainelAgendar({ cel, itensDia, fechar, pronto, toast }: any) {
  const { m, dia } = cel;
  const [livre, setLivre] = useState<number>(cel.livre);
  const [fila, setFila] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [cidade, setCidade] = useState("");
  const [sel, setSel] = useState<number[]>([]);
  const [hora, setHora] = useState(horaMais("08:00", Math.max(0, Number(m.horasDia || 8) - cel.livre)));
  const [indo, setIndo] = useState("");
  const [podeWhats, setPodeWhats] = useState(false);
  useEffect(() => { A.mtPodeWhats().then(v => setPodeWhats(!!v)).catch(() => {}); }, []);
  useEffect(() => {
    const classe = m.monta === "projetado" ? "projetado" : m.monta === "pronta" ? "pronta" : "";
    A.mtFila("", classe, "", 600, "antigas", null, null, "", "").then(l => setFila((l || []).filter((o: any) => serve(m.monta, o.classe) && !["aguardando", "agendado", "manual"].includes(o.etapa)))).catch((e: any) => { toast(e.message); setFila([]); });
  }, [m.id]);

  // onde o montador já vai estar nesse dia (para sugerir clientes perto) + regiões que ele atende
  const perto = new Set(itensDia.map((x: any) => norm(x.bairro)).filter(Boolean));
  const regioes: string[] = (m.regioes || []).map(norm);
  const atende = (o: any) => !regioes.length || regioes.includes(norm(o.cidade)) || regioes.includes(norm(o.cidade) + " / " + norm(o.bairro));
  const nota = (o: any) => (regioes.includes(norm(o.cidade) + " / " + norm(o.bairro)) ? 0 : regioes.includes(norm(o.cidade)) ? 1 : 2) + (perto.has(norm(o.cidade)) ? -1 : 0);
  const horasSel = (fila || []).filter(o => sel.includes(o.id)).reduce((s, o) => s + Number(o.horas || 0), 0);
  const cidades = Array.from(new Set((fila || []).map(o => o.cidade).filter(Boolean))).sort();
  const lista = (fila || []).filter(o => Number(o.horas || 0) <= livre && (!cidade || o.cidade === cidade)
      && (!q.trim() || norm(o.cliente + " " + o.externo + " " + o.bairro + " " + o.cidade + " " + o.venda).includes(norm(q))))
    .sort((a, b) => Number(atende(b)) - Number(atende(a)) || nota(a) - nota(b) || Number(b.idade || 0) - Number(a.idade || 0));

  const toggle = (o: any) => setSel(s => s.includes(o.id) ? s.filter(x => x !== o.id) : (horasSel + Number(o.horas || 0) > livre + 0.01 ? (toast(`Passa das ${livre} h livres de ${pn(m.nome)} nesse dia`), s) : [...s, o.id]));

  const executar = async (whats: boolean) => {
    const os = (fila || []).filter(o => sel.includes(o.id));
    if (!os.length) return;
    if (!confirm(`${whats ? "Reservar e enviar WhatsApp" : "Agendar"} ${os.length} cliente(s) para ${m.nome} em ${br(dia)}, a partir das ${hora}?`)) return;
    let h = hora; let ok = 0; const erros: string[] = [];
    for (const o of os) {
      setIndo(`${ok + erros.length + 1} de ${os.length} — ${o.cliente}`);
      try {
        if (whats) await A.mtAgendarWhats(o.id, m.id, [dia], h, "Agenda dos montadores");
        else await A.mtAgendar(o.id, m.id, [dia], h, false, "telefone", "Agenda dos montadores");
        ok++; h = horaMais(h, Number(o.horas || 0));
      } catch (e: any) { erros.push(o.cliente + ": " + e.message); }
    }
    setIndo("");
    toast(`${ok} de ${os.length} ${whats ? "reservado(s) e enviado(s)" : "agendado(s)"} para ${pn(m.nome)}` + (erros.length ? " — " + erros[0] : ""));
    setLivre(l => Math.max(0, l - (fila || []).filter(o => sel.includes(o.id)).reduce((s, o) => s + Number(o.horas || 0), 0)));
    setSel([]); pronto(); if (!erros.length) fechar();
  };

  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", zIndex: 1200, display: "flex", justifyContent: "flex-end" }}>
    <div onClick={e => e.stopPropagation()} style={{ width: "min(720px, 100%)", height: "100%", background: "#fff", display: "flex", flexDirection: "column", boxShadow: "-10px 0 40px rgba(0,0,0,.25)" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 18, fontWeight: 900 }}>Agendar para {m.nome}</div>
            <div className="hint">{DSEM[new Date(dia + "T12:00").getDay()]} {br(dia)} · <b>{livre} h livres</b> · monta {MONTA[m.monta] || "os dois"}{(m.regioes || []).length ? " · 📍 " + m.regioes.join(", ").toLowerCase() : ""}</div>
            {itensDia.length > 0 && <div className="hint">Já tem nesse dia: {itensDia.map((x: any) => String(x.cliente).split(" - ")[0]).join(", ")}</div>}
          </div>
          <button className="btn sm ghost" onClick={fechar}>✕</button>
        </div>
        <div className="toolbar" style={{ marginTop: 10, marginBottom: 0 }}>
          <div className="search" style={{ flex: 1 }}><input placeholder="cliente, O.S., bairro" value={q} onChange={e => setQ(e.target.value)} /></div>
          <select value={cidade} onChange={e => setCidade(e.target.value)} style={{ maxWidth: 200 }}><option value="">📍 Todas as cidades</option>{cidades.map(c => <option key={c} value={c}>{c}</option>)}</select>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 16px" }}>
        {fila === null ? <div className="hint">Buscando a fila…</div> : !lista.length ? <div className="empty">Nenhum cliente da fila cabe em {livre} h para {pn(m.nome)}{cidade ? " em " + cidade : ""}.</div>
          : lista.map(o => { const on = sel.includes(o.id); const reg = atende(o);
            return <button type="button" key={o.id} onClick={() => toggle(o)} style={{ width: "100%", textAlign: "left", display: "flex", gap: 10, alignItems: "center", padding: "8px 10px", marginBottom: 6, cursor: "pointer",
              borderRadius: 10, background: on ? "#eff6ff" : "#fff", border: "1.5px solid " + (on ? "#2563eb" : "var(--line)"), borderLeft: "5px solid " + (COR[o.classe] || "#94a3b8"), opacity: reg ? 1 : .6 }}>
              <span style={{ width: 20, height: 20, flex: "0 0 20px", borderRadius: 999, border: "2px solid " + (on ? "#2563eb" : "#cbd5e1"), background: on ? "#2563eb" : "#fff", color: "#fff", fontSize: 12, fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{on ? "✓" : ""}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 800 }}>{o.cliente} <small className="hint">O.S. {o.externo || o.id}</small></span>
                <span style={{ display: "block", fontSize: 12, color: "var(--ink-faint)" }}>📍 {o.bairro || "—"}{o.cidade ? ", " + o.cidade : ""}{!reg ? " · fora das regiões dele" : ""} · {CLS[o.classe] || o.classe} · {o.idade} d parada</span>
              </span>
              <span style={{ textAlign: "right", fontSize: 12.5 }}><b>⏱ {o.horas} h</b><br /><span className="hint">{fmtMoeda(o.valor || 0)}</span></span>
            </button>; })}
      </div>
      <div style={{ padding: 14, borderTop: "1px solid var(--line)", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span><b>{sel.length}</b> selecionado(s) · <b>{horasSel} h</b> de {livre} h</span>
        <span className="hint">começa às</span><input type="time" value={hora} onChange={e => setHora(e.target.value)} style={{ maxWidth: 110 }} />
        <span style={{ flex: 1 }} />
        {indo && <span className="hint">⏳ {indo}</span>}
        <button className="btn primary" disabled={!sel.length || !!indo} onClick={() => executar(false)}>✅ Agendar</button>
        {podeWhats && <button className="btn" disabled={!sel.length || !!indo} onClick={() => executar(true)} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}>📲 Reservar e enviar</button>}
      </div>
    </div>
  </div>, document.body);
}
