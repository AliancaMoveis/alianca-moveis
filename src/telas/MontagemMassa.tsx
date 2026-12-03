// 📦 Agendamento em massa da montagem (por enquanto só a gestão — montagem_cfg.mt_whats_uids)
// 1) escolhe as O.S. da fila (tipo, classe, região)  2) escolhe os montadores  3) o 360 distribui
// respeitando a classe que cada um monta, a capacidade do dia, os dias de trabalho e os bloqueios, e junta
// no mesmo montador/dia quem é do mesmo bairro  4) confere a prévia  5) agenda e manda o WhatsApp de 10 em 10.
// Cada O.S. entra no mesmo fluxo do agendamento individual: data reservada → cliente confirma → vai para o montador.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";

const hojeIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const soma = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = (s: string) => s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "";
const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const COR: Record<string, string> = { projetado: "#7c3aed", pronta: "#059669", misto: "#2563eb" };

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
  const [de, setDe] = useState(soma(hojeIso(), 1));
  const [ate, setAte] = useState(soma(hojeIso(), 6));
  const [hora, setHora] = useState("08:00");
  const [previa, setPrevia] = useState<any[] | null>(null);
  const [indo, setIndo] = useState("");
  const [feitos, setFeitos] = useState<Record<number, string>>({});

  useEffect(() => { A.mtPodeWhats().then(v => setPode(!!v)).catch(() => setPode(false)); }, []);
  useEffect(() => { A.mtFilaRegioes(tipo, classe).then(r => setRegioes(r || [])).catch(() => setRegioes([])); }, [tipo, classe]);
  useEffect(() => {
    setFila(null); setSel([]); setPrevia(null);
    A.mtFila(tipo, classe, "", 400, "antigas", null, null, cidade, "").then(l => setFila((l || []).filter((x: any) => Number(x.horas) <= 8))).catch((e: any) => { toast(e.message); setFila([]); });
  }, [tipo, classe, cidade]);
  useEffect(() => { A.mtMontadores(undefined, undefined, classe).then(l => setMonts(l || [])).catch(() => setMonts([])); }, [classe]);

  const distribuir = async () => {
    if (!sel.length) { toast("Selecione as O.S."); return; }
    if (!mSel.length) { toast("Selecione os montadores"); return; }
    setIndo("Distribuindo…"); setFeitos({});
    try { setPrevia(await A.mtDistribuir(sel, mSel, de, ate, hora)); } catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };

  // prévia agrupada: montador → dia → O.S.
  const grupos = useMemo(() => {
    const g: Record<string, { nome: string; dias: Record<string, any[]> }> = {};
    (previa || []).filter(x => x.ok).forEach(x => {
      const m = (g[x.montador] = g[x.montador] || { nome: x.montador_nome, dias: {} });
      (m.dias[x.dia] = m.dias[x.dia] || []).push(x);
    });
    return Object.entries(g).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  }, [previa]);
  const fora = (previa || []).filter(x => !x.ok);
  const ok = (previa || []).filter(x => x.ok);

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

  const todasSel = fila && fila.length > 0 && sel.length === fila.length;
  return <section className="view active">
    <div className="view-head"><div><h2>📦 Agendamento em massa</h2>
      <p>Escolha as O.S. e os montadores; o 360 distribui respeitando a linha que cada um monta, a capacidade do dia e junta clientes do mesmo bairro no mesmo montador e dia.
        Com WhatsApp, a data fica <b>reservada</b> e só vai para o montador quando o cliente confirmar.</p></div></div>

    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", gap: 14 }}>
      <div className="card" style={{ padding: 12 }}>
        <h3 style={{ marginTop: 0 }}>1 · O.S. da fila</h3>
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <select value={tipo} onChange={e => setTipo(e.target.value)}><option value="normal">Normais</option><option value="">Todas</option><option value="assistencia">Assistências</option><option value="avulsa">Avulsas</option><option value="alta">🔺 Alta prioridade</option><option value="etapa:outra_data">Pediu nova data</option><option value="etapa:sem_resposta">Sem resposta</option></select>
          <select value={classe} onChange={e => setClasse(e.target.value)}><option value="">Projetado e linha pronta</option><option value="projetado">Só projetado</option><option value="pronta">Só linha pronta</option><option value="misto">Só misto</option></select>
          <select value={cidade} onChange={e => setCidade(e.target.value)}><option value="">📍 Todas as cidades</option>{regioes.map((r: any) => <option key={r.cidade} value={r.cidade}>{r.cidade || "(sem cidade)"} · {r.n}</option>)}</select>
        </div>
        {fila === null ? <div className="hint">Carregando…</div> : <>
          <label className="hint" style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
            <input type="checkbox" checked={!!todasSel} onChange={e => setSel(e.target.checked ? fila.map(x => x.id) : [])} /> Selecionar todas ({fila.length}) · {sel.length} marcadas · só O.S. de até 8 h (mais que isso, agende individualmente)
          </label>
          <div style={{ maxHeight: 420, overflow: "auto", border: "1px solid var(--line)", borderRadius: 8 }}>
            {fila.map(o => <label key={o.id} style={{ display: "flex", gap: 8, padding: "6px 8px", borderBottom: "1px solid var(--line)", alignItems: "center", cursor: "pointer", borderLeft: "4px solid " + (COR[o.classe] || "transparent") }}>
              <input type="checkbox" checked={sel.includes(o.id)} onChange={e => setSel(s => e.target.checked ? [...s, o.id] : s.filter(y => y !== o.id))} />
              <div style={{ flex: 1, minWidth: 0 }}><b>{o.cliente}</b> <small className="hint">O.S. {o.externo || o.id} · {o.idade} d · ⏱ {o.horas} h</small>
                <div className="hint" style={{ fontSize: 12 }}>📍 {o.bairro}{o.cidade ? ", " + o.cidade : ""}</div></div>
            </label>)}
          </div></>}
      </div>

      <div className="card" style={{ padding: 12 }}>
        <h3 style={{ marginTop: 0 }}>2 · Montadores</h3>
        <label className="hint" style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
          <input type="checkbox" checked={monts.length > 0 && mSel.length === monts.length} onChange={e => setMSel(e.target.checked ? monts.map(m => m.id) : [])} /> Todos ({monts.length}) · {mSel.length} escolhidos
        </label>
        <div style={{ maxHeight: 250, overflow: "auto", border: "1px solid var(--line)", borderRadius: 8 }}>
          {monts.map(m => <label key={m.id} style={{ display: "flex", gap: 8, padding: "5px 8px", borderBottom: "1px solid var(--line)", cursor: "pointer" }}>
            <input type="checkbox" checked={mSel.includes(m.id)} onChange={e => setMSel(s => e.target.checked ? [...s, m.id] : s.filter(y => y !== m.id))} />
            <span>{m.nome} <small className="hint">{m.horasDia} h/dia · {m.monta === "projetado" ? "projetado" : m.monta === "pronta" ? "linha pronta" : "os dois"}</small></span>
          </label>)}
        </div>
        <h3>3 · Período</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <label className="hint">de <input type="date" value={de} min={hojeIso()} onChange={e => setDe(e.target.value)} /></label>
          <label className="hint">até <input type="date" value={ate} min={de} onChange={e => setAte(e.target.value)} /></label>
          <label className="hint">começa às <input type="time" value={hora} onChange={e => setHora(e.target.value)} /></label>
        </div>
        <button className="btn primary" style={{ marginTop: 12, width: "100%" }} disabled={!!indo} onClick={distribuir}>{indo && !previa ? indo : "🧮 Distribuir"}</button>
      </div>
    </div>

    {previa && <div className="card" style={{ padding: 12, marginTop: 14 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>4 · Prévia — {ok.length} distribuídas{fora.length ? ` · ${fora.length} sem lugar` : ""}</h3>
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={!!indo || !ok.length} onClick={() => executar(false)}>✅ Agendar direto (sem mensagem)</button>
        <button className="btn" disabled={!!indo || !ok.length} onClick={() => executar(true)} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}>📲 Reservar e enviar WhatsApp</button>
      </div>
      {indo && <div className="aviso-anexo" style={{ marginTop: 8 }}>⏳ {indo}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 10, marginTop: 10 }}>
        {grupos.map(([mid, g]) => <div key={mid} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 10 }}>
          <b>🔧 {g.nome}</b>
          {Object.keys(g.dias).sort().map(dia => <div key={dia} style={{ marginTop: 6 }}>
            <div className="hint" style={{ fontWeight: 800 }}>{DSEM[new Date(dia + "T12:00").getDay()]} {br(dia)} · {g.dias[dia].reduce((s, x) => s + Number(x.horas || 0), 0)} h</div>
            {g.dias[dia].map(x => <div key={x.os} style={{ fontSize: 13, padding: "3px 6px", margin: "2px 0", borderRadius: 6, borderLeft: "3px solid " + (COR[x.classe] || "#999"), background: "var(--bg)" }}>
              <b>{x.hora}</b> {x.cliente} <span className="hint">· {x.bairro} · {x.horas} h</span>
              {feitos[x.os] && <span style={{ marginLeft: 4, fontWeight: 800, color: feitos[x.os] === "ok" ? "#16a34a" : "#dc2626" }}>{feitos[x.os] === "ok" ? "✓" : "✗ " + feitos[x.os]}</span>}
            </div>)}
          </div>)}
        </div>)}
      </div>
      {fora.length > 0 && <div style={{ marginTop: 10 }}>
        <b>Sem lugar no período</b>
        {fora.map(x => <div key={x.os} className="hint">{x.cliente} — {x.motivo}</div>)}
      </div>}
    </div>}
  </section>;
}
