// 📦 Agendamento em massa da montagem (por enquanto só a gestão — montagem_cfg.mt_whats_uids)
// 1) escolhe as O.S. da fila (tipo, classe, região) — em cartões, agrupadas por bairro
// 2) escolhe os montadores — em cartões  3) período  4) o 360 distribui respeitando a classe que cada um
// monta, a capacidade do dia, os dias de trabalho e os bloqueios, juntando no mesmo montador/dia quem é do
// mesmo bairro  5) a prévia aparece como um quadro montador × dia  6) agenda e manda o WhatsApp de 10 em 10.
// Cada O.S. entra no mesmo fluxo do agendamento individual: data reservada → cliente confirma → vai para o montador.
// Sem <label>/<input type=checkbox>: o estilo global de formulário esticava os checkboxes e espremia o texto.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtMoeda } from "../lib/regras";

const hojeIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const soma = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = (s: string) => s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "";
const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const COR: Record<string, string> = { projetado: "#7c3aed", pronta: "#059669", misto: "#2563eb" };
const CLS: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Misto" };
const AZUL = "#2563eb";
const iniciais = (n: string) => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase();
const pn = (n: string) => String(n || "").split(" ")[0];

function Check({ on }: { on: boolean }) {
  return <span style={{ width: 20, height: 20, borderRadius: 999, flex: "0 0 20px", display: "inline-flex", alignItems: "center", justifyContent: "center",
    border: "2px solid " + (on ? AZUL : "#cbd5e1"), background: on ? AZUL : "#fff", color: "#fff", fontSize: 12, fontWeight: 900 }}>{on ? "✓" : ""}</span>;
}
function Chip({ on, onClick, children, cor }: any) {
  return <button type="button" onClick={onClick} style={{ padding: "6px 12px", borderRadius: 999, cursor: "pointer", fontWeight: 700, fontSize: 13,
    border: "1.5px solid " + (on ? (cor || AZUL) : "var(--line)"), background: on ? (cor || AZUL) : "#fff", color: on ? "#fff" : (cor || "var(--ink)") }}>{children}</button>;
}
function Passo({ n, t, sub, ok }: any) {
  return <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
    <span style={{ width: 30, height: 30, borderRadius: 999, background: ok ? "#16a34a" : AZUL, color: "#fff", fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{ok ? "✓" : n}</span>
    <div><div style={{ fontWeight: 900, fontSize: 16 }}>{t}</div>{sub && <div className="hint" style={{ fontSize: 12.5 }}>{sub}</div>}</div>
  </div>;
}

export function MtMassa() {
  const { toast } = useApp() as any;
  const [pode, setPode] = useState<boolean | null>(null);
  const [tipo, setTipo] = useState("normal");
  const [classe, setClasse] = useState("");
  const [cidade, setCidade] = useState("");
  const [regioes, setRegioes] = useState<any[]>([]);
  const [fila, setFila] = useState<any[] | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [monts, setMonts] = useState<any[]>([]);
  const [mSel, setMSel] = useState<string[]>([]);
  const [qm, setQm] = useState("");
  const [de, setDe] = useState(soma(hojeIso(), 1));
  const [ate, setAte] = useState(soma(hojeIso(), 6));
  const [hora, setHora] = useState("08:00");
  const [previa, setPrevia] = useState<any[] | null>(null);
  const [indo, setIndo] = useState("");
  const [feitos, setFeitos] = useState<Record<number, string>>({});
  const [vista, setVista] = useState<"lista" | "quadro">("lista");

  useEffect(() => { A.mtPodeWhats().then(v => setPode(!!v)).catch(() => setPode(false)); }, []);
  useEffect(() => { A.mtFilaRegioes(tipo, classe).then(r => setRegioes(r || [])).catch(() => setRegioes([])); }, [tipo, classe]);
  useEffect(() => {
    setFila(null); setSel([]); setPrevia(null);
    A.mtFila(tipo, classe, "", 400, "antigas", null, null, cidade, "").then(l => setFila((l || []).filter((x: any) => Number(x.horas) <= 8))).catch((e: any) => { toast(e.message); setFila([]); });
  }, [tipo, classe, cidade]);
  useEffect(() => { A.mtMontadores(undefined, undefined, classe).then(l => { setMonts(l || []); setMSel([]); }).catch(() => setMonts([])); }, [classe]);

  // O.S. agrupadas por bairro (é assim que se monta rota)
  const bairros = useMemo(() => {
    const g: Record<string, any[]> = {};
    (fila || []).forEach(o => { const k = (o.bairro || "(sem bairro)") + (o.cidade ? " · " + o.cidade : ""); (g[k] = g[k] || []).push(o); });
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length);
  }, [fila]);
  const horasSel = (fila || []).filter(o => sel.includes(o.id)).reduce((s, o) => s + Number(o.horas || 0), 0);
  const montsVis = monts.filter(m => !qm.trim() || m.nome.toLowerCase().includes(qm.trim().toLowerCase()));
  const diasPeriodo = Math.max(0, Math.round((+new Date(ate) - +new Date(de)) / 864e5) + 1);
  const capSel = monts.filter(m => mSel.includes(m.id)).reduce((s, m) => s + Number(m.horasDia || 8), 0) * diasPeriodo;

  const toggle = (id: number) => setSel(s => s.includes(id) ? s.filter(y => y !== id) : [...s, id]);
  const toggleBairro = (l: any[]) => { const ids = l.map(o => o.id); const todos = ids.every(i => sel.includes(i));
    setSel(s => todos ? s.filter(i => !ids.includes(i)) : [...new Set([...s, ...ids])]); };

  const distribuir = async () => {
    if (!sel.length) { toast("Selecione as O.S."); return; }
    if (!mSel.length) { toast("Selecione os montadores"); return; }
    setIndo("Distribuindo…"); setFeitos({});
    try { setPrevia(await A.mtDistribuir(sel, mSel, de, ate, hora)); setTimeout(() => document.getElementById("mt-massa-previa")?.scrollIntoView({ behavior: "smooth" }), 100); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };

  const ok = (previa || []).filter(x => x.ok);
  const fora = (previa || []).filter(x => !x.ok);
  // dados da fila (valor ao montador, tipo) para a prévia em linha
  const porOS = useMemo(() => Object.fromEntries((fila || []).map(o => [o.id, o])), [fila]);
  const diasPer = useMemo(() => { const l: string[] = []; for (let d = de; d <= ate && l.length < 31; d = soma(d, 1)) l.push(d); return l; }, [de, ate]);
  const montsSel = monts.filter(m => mSel.includes(m.id));
  // pode trocar à mão o montador ou o dia de uma linha antes de executar
  const trocar = (os: number, campo: "montador" | "dia", v: string) => setPrevia(p => (p || []).map(x => x.os !== os ? x
    : campo === "montador" ? { ...x, montador: v, montador_nome: monts.find(m => m.id === v)?.nome || x.montador_nome } : { ...x, dia: v }));
  // horas por montador e dia, para avisar quando a troca passa da capacidade
  const carga = useMemo(() => { const c: Record<string, number> = {}; ok.forEach(x => { const k = x.montador + "|" + x.dia; c[k] = (c[k] || 0) + Number(x.horas || 0); }); return c; }, [previa]);
  const capDe = (mid: string) => Number(monts.find(m => m.id === mid)?.horasDia || 8);
  const totalPagar = ok.reduce((s, x) => s + Number(porOS[x.os]?.valor || 0), 0);
  // quadro: linhas = montador, colunas = dias do período
  const quadro = useMemo(() => {
    const dias: string[] = []; for (let d = de; d <= ate && dias.length < 31; d = soma(d, 1)) dias.push(d);
    const g: Record<string, { nome: string; cap: number; cel: Record<string, any[]> }> = {};
    ok.forEach(x => {
      const m = (g[x.montador] = g[x.montador] || { nome: x.montador_nome, cap: Number(monts.find(y => y.id === x.montador)?.horasDia || 8), cel: {} });
      (m.cel[x.dia] = m.cel[x.dia] || []).push(x);
    });
    const usados = dias.filter(d => Object.values(g).some(m => m.cel[d]));
    return { dias: usados, linhas: Object.entries(g).sort((a, b) => a[1].nome.localeCompare(b[1].nome)) };
  }, [previa, monts, de, ate]);

  const executar = async (whats: boolean) => {
    if (!ok.length) return;
    if (!confirm(`${whats ? "Reservar e enviar WhatsApp para" : "Agendar direto"} ${ok.length} O.S.? Vai de 10 em 10.`)) return;
    const res: Record<number, string> = {};
    for (let i = 0; i < ok.length; i++) {
      const x = ok[i];
      setIndo(`${i + 1} de ${ok.length} — ${x.cliente}`);
      try {
        if (whats) await A.mtAgendarWhats(x.os, x.montador, [x.dia], x.hora, "Agendamento em massa");
        else await A.mtAgendar(x.os, x.montador, [x.dia], x.hora, false, "telefone", "Agendamento em massa");
        res[x.os] = "ok";
      } catch (e: any) { res[x.os] = e.message || "erro"; }
      setFeitos({ ...res });
      if ((i + 1) % 10 === 0 && i + 1 < ok.length) { setIndo(`Pausa entre lotes… (${i + 1} de ${ok.length})`); await new Promise(r => setTimeout(r, 4000)); }
    }
    setIndo("");
    const nOk = Object.values(res).filter(v => v === "ok").length;
    toast(`${nOk} de ${ok.length} ${whats ? "reservadas e enviadas pelo WhatsApp" : "agendadas"}`);
  };

  if (pode === null) return <section className="view active"><div className="empty">Carregando…</div></section>;
  if (!pode) return <section className="view active"><div className="empty">O agendamento em massa está liberado só para a gestão por enquanto.</div></section>;

  const card: any = { background: "#fff", border: "1px solid var(--line)", borderRadius: 14, padding: 16, marginBottom: 14 };
  return <section className="view active">
    <div className="view-head"><div><h2>📦 Agendamento em massa</h2>
      <p>Marque as O.S. e os montadores; o 360 distribui respeitando a linha que cada um monta e a capacidade do dia, juntando o mesmo bairro no mesmo montador e dia.
        Com WhatsApp, a data fica <b>reservada</b> e só vai para o montador quando o cliente confirmar.</p></div></div>

    {/* barra de resumo, sempre visível */}
    <div style={{ position: "sticky", top: 0, zIndex: 5, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", background: "#0f172a", color: "#fff", borderRadius: 14, padding: "10px 14px", marginBottom: 14 }}>
      <span>🧾 <b>{sel.length}</b> O.S. · <b>{horasSel}</b> h</span>
      <span style={{ opacity: .5 }}>|</span>
      <span>🔧 <b>{mSel.length}</b> montador(es) · capacidade <b>{capSel}</b> h em {diasPeriodo} dia(s)</span>
      {sel.length > 0 && mSel.length > 0 && <span style={{ fontWeight: 800, color: horasSel <= capSel ? "#86efac" : "#fca5a5" }}>{horasSel <= capSel ? "✓ cabe no período" : "⚠️ mais horas que capacidade — algumas ficarão sem lugar"}</span>}
      <span style={{ flex: 1 }} />
      <button className="btn" disabled={!!indo || !sel.length || !mSel.length} onClick={distribuir}
        style={{ background: AZUL, borderColor: AZUL, color: "#fff", fontWeight: 800 }}>{indo && !previa ? indo : "🧮 Distribuir"}</button>
    </div>

    {/* 1 · O.S. */}
    <div style={card}>
      <Passo n={1} ok={sel.length > 0} t="Escolha as O.S." sub="Só O.S. de até 8 h (mais que isso, agende pela ficha). Clique no cartão para marcar; no bairro, marca todas dele." />
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {([["normal", "Normais"], ["", "Todas"], ["assistencia", "Assistências"], ["avulsa", "Avulsas"], ["alta", "🔺 Alta prioridade"], ["etapa:outra_data", "🔁 Pediu nova data"], ["etapa:sem_resposta", "⏳ Sem resposta"]] as [string, string][])
          .map(([k, t]) => <Chip key={k} on={tipo === k} onClick={() => setTipo(k)}>{t}</Chip>)}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        {([["", "Projetado e linha pronta"], ["projetado", "🪵 Só projetado"], ["pronta", "📦 Só linha pronta"], ["misto", "🧩 Só misto"]] as [string, string][])
          .map(([k, t]) => <Chip key={k} on={classe === k} cor={COR[k]} onClick={() => setClasse(k)}>{t}</Chip>)}
        <select value={cidade} onChange={e => setCidade(e.target.value)} style={{ maxWidth: 240, marginLeft: 6 }}>
          <option value="">📍 Todas as cidades</option>{regioes.map((r: any) => <option key={r.cidade} value={r.cidade}>{r.cidade || "(sem cidade)"} · {r.n}</option>)}</select>
        <span style={{ flex: 1 }} />
        {fila && fila.length > 0 && <button className="btn sm" onClick={() => setSel(sel.length === fila.length ? [] : fila.map(x => x.id))}>
          {sel.length === fila.length ? "Desmarcar todas" : `Marcar todas (${fila.length})`}</button>}
      </div>
      {fila === null ? <div className="hint">Carregando a fila…</div>
        : !fila.length ? <div className="empty">Nenhuma O.S. com esse filtro.</div>
        : <div style={{ maxHeight: 520, overflowY: "auto", paddingRight: 4 }}>
          {bairros.map(([b, l]) => {
            const todos = l.every(o => sel.includes(o.id)), alguns = l.some(o => sel.includes(o.id));
            return <div key={b} style={{ marginBottom: 12 }}>
              <button type="button" onClick={() => toggleBairro(l)} style={{ display: "flex", gap: 8, alignItems: "center", background: "none", border: "none", cursor: "pointer", padding: "4px 0", fontWeight: 800, fontSize: 14 }}>
                <Check on={todos} /> 📍 {b} <span className="hint" style={{ fontWeight: 600 }}>· {l.length} O.S. · {l.reduce((s, o) => s + Number(o.horas || 0), 0)} h{alguns && !todos ? " · " + l.filter(o => sel.includes(o.id)).length + " marcadas" : ""}</span>
              </button>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8 }}>
                {l.map(o => { const on = sel.includes(o.id); const d = Number(o.idade) || 0;
                  return <button type="button" key={o.id} onClick={() => toggle(o.id)} style={{ textAlign: "left", cursor: "pointer", display: "flex", gap: 8, alignItems: "flex-start",
                    padding: "8px 10px", borderRadius: 10, background: on ? "#eff6ff" : "#fff", border: "1.5px solid " + (on ? AZUL : "var(--line)"), borderLeft: "5px solid " + (COR[o.classe] || "#94a3b8") }}>
                    <Check on={on} />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: "block", fontWeight: 800, fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{o.cliente}</span>
                      <span style={{ display: "block", fontSize: 12, color: "var(--ink-faint)" }}>O.S. {o.externo || o.id} · {CLS[o.classe] || o.classe}</span>
                      <span style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: "#f1f5f9" }}>⏱ {o.horas} h</span>
                        <span style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: d >= 90 ? "#fee2e2" : d >= 30 ? "#fef3c7" : "#dcfce7", color: d >= 90 ? "#b91c1c" : d >= 30 ? "#92400e" : "#166534" }}>{d} d parada</span>
                      </span>
                    </span>
                  </button>; })}
              </div>
            </div>;
          })}
        </div>}
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)", gap: 14 }}>
      {/* 2 · montadores */}
      <div style={card}>
        <Passo n={2} ok={mSel.length > 0} t="Escolha os montadores" sub={classe ? "Só quem monta " + (CLS[classe] || classe).toLowerCase() : "A distribuição respeita o que cada um monta"} />
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <input placeholder="buscar montador" value={qm} onChange={e => setQm(e.target.value)} style={{ maxWidth: 240 }} />
          <button className="btn sm" onClick={() => setMSel(mSel.length === monts.length ? [] : monts.map(m => m.id))}>{mSel.length === monts.length ? "Desmarcar todos" : `Todos (${monts.length})`}</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8, maxHeight: 360, overflowY: "auto", paddingRight: 4 }}>
          {montsVis.map(m => { const on = mSel.includes(m.id);
            return <button type="button" key={m.id} onClick={() => setMSel(s => on ? s.filter(y => y !== m.id) : [...s, m.id])}
              style={{ display: "flex", gap: 8, alignItems: "center", textAlign: "left", cursor: "pointer", padding: 8, borderRadius: 10, background: on ? "#eff6ff" : "#fff", border: "1.5px solid " + (on ? AZUL : "var(--line)") }}>
              <span style={{ width: 34, height: 34, flex: "0 0 34px", borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 13,
                background: on ? AZUL : "#e2e8f0", color: on ? "#fff" : "#334155" }}>{on ? "✓" : iniciais(m.nome)}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.nome}</span>
                <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-faint)" }}>{m.horasDia} h/dia · {m.monta === "projetado" ? "🪵 projetado" : m.monta === "pronta" ? "📦 linha pronta" : "os dois"}</span>
                <span style={{ display: "block", fontSize: 11, color: (m.regioes || []).length ? "#1d4ed8" : "var(--ink-faint)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                  title={(m.regioes || []).join("\n")}>📍 {(m.regioes || []).length ? (m.regioes as string[]).map(r => r.toLowerCase().replace(/(^|\s|\/)\S/g, (c: string) => c.toUpperCase())).join(", ") : "qualquer região"}</span>
              </span>
            </button>; })}
        </div>
      </div>

      {/* 3 · período */}
      <div style={card}>
        <Passo n={3} ok t="Período" sub="Dias em que o 360 pode marcar" />
        <div style={{ display: "grid", gap: 10 }}>
          <div><div className="hint">de</div><input type="date" value={de} min={hojeIso()} onChange={e => setDe(e.target.value)} /></div>
          <div><div className="hint">até</div><input type="date" value={ate} min={de} onChange={e => setAte(e.target.value)} /></div>
          <div><div className="hint">começa às</div><input type="time" value={hora} onChange={e => setHora(e.target.value)} /></div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          {[[1, 6, "próx. 6 dias"], [1, 13, "2 semanas"], [7, 13, "semana que vem"]].map(([a, b, t]: any) =>
            <Chip key={t} on={de === soma(hojeIso(), a) && ate === soma(hojeIso(), b)} onClick={() => { setDe(soma(hojeIso(), a)); setAte(soma(hojeIso(), b)); }}>{t}</Chip>)}
        </div>
        <button className="btn" style={{ marginTop: 14, width: "100%", background: AZUL, borderColor: AZUL, color: "#fff", fontWeight: 800, padding: "10px" }}
          disabled={!!indo || !sel.length || !mSel.length} onClick={distribuir}>{indo && !previa ? indo : "🧮 Distribuir " + sel.length + " O.S."}</button>
      </div>
    </div>

    {/* 4 · prévia em quadro */}
    {previa && <div id="mt-massa-previa" style={card}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <Passo n={4} t={`Prévia — ${ok.length} distribuídas${fora.length ? ` · ${fora.length} sem lugar` : ""}`} sub="Confira o quadro. Nada foi marcado ainda." />
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={!!indo || !ok.length} onClick={() => executar(false)}>✅ Agendar direto (sem mensagem)</button>
        <button className="btn" disabled={!!indo || !ok.length} onClick={() => executar(true)} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}>📲 Reservar e enviar WhatsApp</button>
      </div>
      {indo && <div className="aviso-anexo" style={{ marginBottom: 8 }}>⏳ {indo}</div>}
      {ok.length > 0 && <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <Chip on={vista === "lista"} onClick={() => setVista("lista")}>☰ Lista — cliente → montador</Chip>
        <Chip on={vista === "quadro"} onClick={() => setVista("quadro")}>▦ Quadro por dia</Chip>
        <span className="hint" style={{ marginLeft: 8 }}>Total a pagar aos montadores: <b>{fmtMoeda(totalPagar)}</b></span>
      </div>}
      {ok.length > 0 && vista === "lista" && <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr style={{ textAlign: "left", color: "var(--ink-faint)", fontSize: 12 }}>
            <th style={{ padding: "6px 8px" }}>Cliente</th><th>O.S.</th><th>Tipo</th><th>Bairro</th><th style={{ textAlign: "right" }}>Horas</th>
            <th style={{ textAlign: "right", paddingRight: 12 }}>Pago ao montador</th><th></th><th>Montador</th><th>Dia</th><th>Hora</th><th></th>
          </tr></thead>
          <tbody>{[...ok].sort((a, b) => (a.montador_nome || "").localeCompare(b.montador_nome || "") || String(a.dia).localeCompare(String(b.dia)) || String(a.hora).localeCompare(String(b.hora))).map(x => {
            const o = porOS[x.os] || {}; const f = feitos[x.os];
            const passou = (carga[x.montador + "|" + x.dia] || 0) > capDe(x.montador);
            const m = monts.find(y => y.id === x.montador);
            const naoMonta = m && m.monta && m.monta !== "ambos" && x.classe && x.classe !== "misto" && m.monta !== x.classe;
            return <tr key={x.os} style={{ borderTop: "1px solid var(--line)", background: f === "ok" ? "#f0fdf4" : f ? "#fef2f2" : undefined }}>
              <td style={{ padding: "7px 8px", fontWeight: 800, borderLeft: "4px solid " + (COR[x.classe] || "#94a3b8") }}>{x.cliente}</td>
              <td className="hint">{o.externo || x.os}</td>
              <td><span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999, color: "#fff", background: COR[x.classe] || "#94a3b8" }}>{CLS[x.classe] || x.classe || "—"}</span></td>
              <td className="hint">{x.bairro}{o.cidade ? " · " + o.cidade : ""}</td>
              <td style={{ textAlign: "right" }}>{x.horas} h</td>
              <td style={{ textAlign: "right", fontWeight: 800, paddingRight: 12 }}>{fmtMoeda(o.valor || 0)}</td>
              <td style={{ fontSize: 18, color: AZUL, fontWeight: 900 }}>→</td>
              <td><select value={x.montador} disabled={!!indo || !!f} onChange={e => trocar(x.os, "montador", e.target.value)} style={{ maxWidth: 190, fontWeight: 700 }}>
                {montsSel.map(mm => <option key={mm.id} value={mm.id}>{mm.nome}</option>)}</select></td>
              <td><select value={x.dia} disabled={!!indo || !!f} onChange={e => trocar(x.os, "dia", e.target.value)} style={{ maxWidth: 130 }}>
                {diasPer.map(d => <option key={d} value={d}>{DSEM[new Date(d + "T12:00").getDay()]} {br(d)}</option>)}</select></td>
              <td>{x.hora}</td>
              <td style={{ fontSize: 12, minWidth: 120 }}>
                {f ? <b style={{ color: f === "ok" ? "#16a34a" : "#dc2626" }}>{f === "ok" ? "✓ feito" : "✗ " + f}</b>
                  : naoMonta ? <b style={{ color: "#dc2626" }}>⚠️ não monta {CLS[x.classe]?.toLowerCase()}</b>
                  : passou ? <b style={{ color: "#b45309" }}>⚠️ passa de {capDe(x.montador)} h no dia</b> : null}
              </td>
            </tr>; })}</tbody>
        </table>
        <div className="hint" style={{ marginTop: 6 }}>Pode trocar o montador ou o dia de qualquer linha antes de executar. Ao trocar, a hora não é recalculada — confira se não encavala.</div>
      </div>}
      {!ok.length ? <div className="aviso-anexo">Nenhuma O.S. coube nesses montadores e período.</div>
        : vista === "quadro" && <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 6, minWidth: "100%" }}>
            <thead><tr>
              <th style={{ textAlign: "left", fontSize: 12, color: "var(--ink-faint)" }}>Montador</th>
              {quadro.dias.map(d => <th key={d} style={{ fontSize: 12, padding: "4px 6px", background: "#f1f5f9", borderRadius: 8, minWidth: 170 }}>{DSEM[new Date(d + "T12:00").getDay()]} <b>{br(d)}</b></th>)}
            </tr></thead>
            <tbody>{quadro.linhas.map(([mid, m]) => <tr key={mid}>
              <td style={{ verticalAlign: "top", fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", paddingTop: 6 }}>
                <span style={{ display: "inline-flex", width: 28, height: 28, borderRadius: 999, background: "#e2e8f0", alignItems: "center", justifyContent: "center", fontSize: 11, marginRight: 6 }}>{iniciais(m.nome)}</span>{pn(m.nome)}</td>
              {quadro.dias.map(d => { const l = m.cel[d] || []; const h = l.reduce((s, x) => s + Number(x.horas || 0), 0); const pct = Math.min(100, Math.round(h / (m.cap || 8) * 100));
                return <td key={d} style={{ verticalAlign: "top", background: l.length ? "#fff" : "#f8fafc", border: "1px solid var(--line)", borderRadius: 10, padding: 6 }}>
                  {l.length > 0 && <div style={{ height: 6, background: "#e2e8f0", borderRadius: 999, marginBottom: 6 }} title={h + " h de " + m.cap + " h"}>
                    <div style={{ width: pct + "%", height: "100%", borderRadius: 999, background: pct >= 100 ? "#f59e0b" : "#16a34a" }} /></div>}
                  {l.map(x => { const f = feitos[x.os];
                    return <div key={x.os} title={x.cliente + " · " + x.bairro + " · " + x.horas + " h"} style={{ fontSize: 12, padding: "4px 6px", marginBottom: 4, borderRadius: 7, background: f === "ok" ? "#dcfce7" : f ? "#fee2e2" : "#f8fafc", borderLeft: "4px solid " + (COR[x.classe] || "#94a3b8") }}>
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}><b>{x.hora}</b> {x.cliente}</div>
                      <div style={{ color: "var(--ink-faint)", fontSize: 11 }}>📍 {x.bairro} · {x.horas} h {f ? (f === "ok" ? "· ✓" : "· ✗ " + f) : ""}</div>
                    </div>; })}
                  {l.length > 0 && <div style={{ fontSize: 10.5, color: "var(--ink-faint)", textAlign: "right" }}>{h}/{m.cap} h</div>}
                </td>; })}
            </tr>)}</tbody>
          </table>
        </div>}
      {fora.length > 0 && <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca" }}>
        <b style={{ color: "#b91c1c" }}>Sem lugar no período ({fora.length})</b>
        {fora.map(x => <div key={x.os} style={{ fontSize: 13 }}>• {x.cliente} — <span className="hint">{x.motivo}</span></div>)}
      </div>}
    </div>}
  </section>;
}
