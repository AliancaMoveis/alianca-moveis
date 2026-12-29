// Peças comuns da escolha de O.S. para agendar — usadas no Agendamento em massa e na Agenda dos montadores
// (e o filtro de duração também na Fila a agendar):
//  · useFiltrosOS  — estado dos filtros + a fila já filtrada (tipo, linha, cidade, bairro, duração, ordem, busca)
//  · FiltrosOS     — os chips e selects desses filtros, iguais nas telas
//  · ListaPorBairro— as O.S. em cartões agrupadas por bairro: a BOLINHA marca; o NOME abre a ficha da O.S.
//  · horarios      — distribui o dia: um cliente depois do outro, pulando o almoço (12h–13h)
//  · ConfirmarAgendamentos — antes de gravar/enviar: montador → dia → hora → cliente, para conferir
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { A } from "../lib/acoes";
import { fmtMoeda } from "../lib/regras";
import { Fabrica } from "./Fabrica";

export const COR_OS: Record<string, string> = { projetado: "#7c3aed", pronta: "#059669", misto: "#2F86CC" };
export const CLS_OS: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Misto" };
const AZUL = "#2F86CC";
const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const brDia = (s: string) => s ? DSEM[new Date(s + "T12:00").getDay()] + " " + s.slice(8, 10) + "/" + s.slice(5, 7) : "";
const norm = (s: any) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Região do montador (zonas do Exact, em Regiões › Zonas): m.regioes vem como "CIDADE" ou "CIDADE / BAIRRO".
// 2 = atende o bairro/cidade do cliente · 1 = atende a cidade (cliente sem bairro) · 0 = fora · null = sem região cadastrada
export const atendeRegiao = (m: any, o: any): number | null => {
  const r: string[] = (m?.regioes || []).map(norm);
  if (!r.length) return null;
  const c = norm(o?.cidade), b = norm(o?.bairro);
  if (r.includes(c) || (b && r.includes(c + " / " + b))) return 2;
  if (!b && r.some(x => x.startsWith(c + " / "))) return 1;
  // região PRÓXIMA (vizinha das que ele faz): entra depois de quem faz a região
  const p: string[] = (m?.regioesProx || []).map(norm);
  if (p.includes(c) || (b && p.includes(c + " / " + b)) || (!b && p.some(x => x.startsWith(c + " / ")))) return 1;
  return 0;
};
export const zonasProxTxt = (m: any) => (m?.zonasProx || []).join(", ");
export const zonasTxt = (m: any) => (m?.zonas || []).map((z: string) => z.replace(/\s*\|\s*/g, " · ").toLowerCase().replace(/(^|\s)\S/g, (x: string) => x.toUpperCase()).replace(/\bCic\b/g, "CIC")).join(", ");
// senioridade (Exact › Montadores): 1 Sênior, 2 Pleno, 3 Júnior. A O.S. exige um nível (o menor dos produtos;
// projetado e misto = Sênior) e o montador só pega se o nível dele for igual ou maior.
export const NIVEL: Record<number, string> = { 1: "Sênior", 2: "Pleno", 3: "Júnior" };
export const NIVEL_COR: Record<number, string> = { 1: "#7c3aed", 2: "#2F86CC", 3: "#059669" };
export const nivelOk = (m: any, o: any) => !m?.senioridade || !o?.nivel || Number(m.senioridade) <= Number(o.nivel);
export function Nivel({ n, curto }: { n: any; curto?: boolean }) {
  const v = Number(n); if (!v) return null;
  return <span title={"Senioridade: " + NIVEL[v]} style={{ fontSize: 10.5, fontWeight: 800, padding: "1px 6px", borderRadius: 999, color: "#fff", background: NIVEL_COR[v] || "#486356", whiteSpace: "nowrap" }}>
    {curto ? NIVEL[v]?.[0] : (v === 1 ? "⭐ " : "") + NIVEL[v]}</span>;
}
export const DURACOES: [string, string][] = [["", "Qualquer duração"], ["2", "⏱ até 2 h"], ["4", "⏱ até 4 h"], ["8", "⏱ até 8 h"], ["10", "⏱ até 10 h"], ["+10", "⏱ mais de 10 h"]];
export const passaDuracao = (horas: any, dur: string) => {
  const h = Number(horas || 0);
  return !dur || (dur.startsWith("+") ? h > Number(dur.slice(1)) : h <= Number(dur));
};

export const TIPOS_OS: [string, string][] = [["normal", "Normais"], ["", "Todas"], ["assistencia", "Assistências"], ["avulsa", "Avulsas"], ["alta", "🔺 Alta prioridade"],
  ["etapa:outra_data", "🔁 Pediu nova data"], ["etapa:sem_resposta", "⏳ Sem resposta"], ["etapa:ligar", "📞 Ligar"]];

/** filtros + fila. `classes` limita a linha (ex.: montador que só monta projetado). `maxHoras` esconde o que não cabe. */
export function useFiltrosOS({ tipoIni = "normal", classes, maxHoras, toast }: { tipoIni?: string; classes?: string[]; maxHoras?: number; toast?: (m: string) => void } = {}) {
  const [tipo, setTipo] = useState(tipoIni);
  const [classe, setClasse] = useState("");
  const [cidade, setCidade] = useState("");
  const [bairro, setBairro] = useState("");
  const [dur, setDur] = useState("");
  const [ordem, setOrdem] = useState<"antigas" | "novas">("antigas");
  const [q, setQ] = useState("");
  const [regioes, setRegioes] = useState<any[]>([]);
  const [fila, setFila] = useState<any[] | null>(null);
  const [versao, setVersao] = useState(0);
  const classeServ = classe || (classes && classes.length === 1 ? classes[0] : "");
  useEffect(() => { A.mtFilaRegioes(tipo, classeServ).then(r => setRegioes(r || [])).catch(() => setRegioes([])); }, [tipo, classeServ]);
  useEffect(() => {
    setFila(null);
    A.mtFila(tipo, classeServ, "", 600, ordem, null, null, cidade, bairro)
      .then(l => setFila((l || []).filter((o: any) => !["aguardando", "agendado", "manual"].includes(o.etapa))))
      .catch((e: any) => { toast?.(e.message); setFila([]); });
  }, [tipo, classeServ, cidade, bairro, ordem, versao]);
  const lista = useMemo(() => (fila || []).filter((o: any) =>
    (!classes || !o.classe || classes.includes(o.classe) || o.classe === "misto" && classes.length > 1)
    && passaDuracao(o.horas, dur) && (maxHoras === undefined || Number(o.horas || 0) <= maxHoras + 0.01)
    && (!q.trim() || norm([o.cliente, o.externo, o.id, o.venda, o.bairro, o.cidade, o.endereco].join(" ")).includes(norm(q)))), [fila, dur, q, maxHoras, classes?.join()]);
  const bairros: any[] = (regioes.find((r: any) => r.cidade === cidade) || {}).bairros || [];
  return { tipo, setTipo, classe, setClasse, cidade, setCidade, bairro, setBairro, dur, setDur, ordem, setOrdem, q, setQ,
    regioes, bairros, fila, lista, carregando: fila === null, recarregar: () => setVersao(v => v + 1), classes };
}

function Chip({ on, onClick, children, cor }: any) {
  return <button type="button" onClick={onClick} style={{ padding: "5px 11px", borderRadius: 999, cursor: "pointer", fontWeight: 700, fontSize: 12.5,
    border: "1.5px solid " + (on ? (cor || AZUL) : "var(--line)"), background: on ? (cor || AZUL) : "#fff", color: on ? "#fff" : (cor || "var(--ink)") }}>{children}</button>;
}

export function FiltrosOS({ f, compacto }: { f: ReturnType<typeof useFiltrosOS>; compacto?: boolean }) {
  const linhas: [string, string][] = ([["", "Projetado e linha pronta"], ["projetado", "🪵 Só projetado"], ["pronta", "📦 Só linha pronta"], ["misto", "🧩 Só misto"]] as [string, string][])
    .filter(([k]) => !f.classes || (k === "" ? f.classes.length > 1 : f.classes.includes(k) || (k === "misto" && f.classes.length > 1)));
  return <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{TIPOS_OS.map(([k, t]) => <Chip key={k} on={f.tipo === k} onClick={() => f.setTipo(k)}>{t}</Chip>)}</div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      {linhas.length > 1 && linhas.map(([k, t]) => <Chip key={k} on={f.classe === k} cor={COR_OS[k]} onClick={() => f.setClasse(k)}>{t}</Chip>)}
      {DURACOES.map(([k, t]) => <Chip key={"d" + k} on={f.dur === k} cor="#0f766e" onClick={() => f.setDur(k)}>{t}</Chip>)}
    </div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <input placeholder="cliente, O.S., venda, bairro" value={f.q} onChange={e => f.setQ(e.target.value)} style={{ flex: compacto ? 1 : undefined, maxWidth: compacto ? undefined : 260, minWidth: 160 }} />
      <select value={f.cidade} onChange={e => { f.setCidade(e.target.value); f.setBairro(""); }} style={{ maxWidth: 230 }}>
        <option value="">📍 Todas as cidades</option>{f.regioes.map((r: any) => <option key={r.cidade} value={r.cidade}>{r.cidade || "(sem cidade)"} · {r.n}</option>)}</select>
      {f.cidade && <select value={f.bairro} onChange={e => f.setBairro(e.target.value)} style={{ maxWidth: 230 }}>
        <option value="">Todos os bairros ({f.bairros.length})</option>{f.bairros.map((b: any) => <option key={b.bairro} value={b.bairro}>{b.bairro || "(sem bairro)"} · {b.n}</option>)}</select>}
      <select value={f.ordem} onChange={e => f.setOrdem(e.target.value as any)} style={{ maxWidth: 220 }}>
        <option value="antigas">⏳ Mais tempo parado primeiro</option><option value="novas">🆕 Mais novas primeiro</option></select>
    </div>
  </div>;
}

function Check({ on }: { on: boolean }) {
  return <span style={{ width: 22, height: 22, borderRadius: 999, flex: "0 0 22px", display: "inline-flex", alignItems: "center", justifyContent: "center",
    border: "2px solid " + (on ? AZUL : "#BFE0CE"), background: on ? AZUL : "#fff", color: "#fff", fontSize: 12, fontWeight: 900 }}>{on ? "✓" : ""}</span>;
}

/** cartões por bairro. Bolinha = marcar; nome = abrir a ficha da O.S. */
/** mesmo cliente: CPF/CNPJ; sem documento, o telefone (igual ao mt_os_irmas do banco) */
export const chaveCliente = (o: any) => String(o?.doc || "").replace(/\D/g, "") || (o?.tel1 ? "t" + String(o.tel1).replace(/\D/g, "") : "");

export function ListaPorBairro({ lista, sel, onToggle, onBairro, onAbrir, alturaMax = 520, marcar = true }:
  { lista: any[]; sel: number[]; onToggle: (o: any) => void; onBairro?: (l: any[]) => void; onAbrir: (o: any) => void; alturaMax?: number | string; marcar?: boolean }) {
  const grupos = useMemo(() => {
    const g: Record<string, any[]> = {};
    lista.forEach(o => { const k = (o.bairro || "(sem bairro)") + (o.cidade ? " · " + o.cidade : ""); (g[k] = g[k] || []).push(o); });
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length);
  }, [lista]);
  // mesmo cliente (CPF, ou telefone sem CPF) com mais de uma O.S. na lista: vão juntas na mesma visita
  const porCliente = useMemo(() => {
    const c: Record<string, number> = {};
    lista.forEach(o => { const k = chaveCliente(o); if (k) c[k] = (c[k] || 0) + 1; });
    return c;
  }, [lista]);
  return <div style={{ maxHeight: alturaMax, overflowY: "auto", paddingRight: 4 }}>
    {grupos.map(([b, l]) => {
      const todos = l.every(o => sel.includes(o.id)), alguns = l.some(o => sel.includes(o.id));
      return <div key={b} style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", fontWeight: 800, fontSize: 14 }}>
          {marcar && onBairro && <button type="button" onClick={() => onBairro(l)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }} title="marcar o bairro todo"><Check on={todos} /></button>}
          📍 {b} <span className="hint" style={{ fontWeight: 600 }}>· {l.length} O.S. · {l.reduce((s, o) => s + Number(o.horas || 0), 0)} h{alguns && !todos ? " · " + l.filter(o => sel.includes(o.id)).length + " marcadas" : ""}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
          {l.map(o => { const on = sel.includes(o.id); const d = Number(o.idade) || 0;
            return <div key={o.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: 10, background: on ? "#E4F1FD" : "#fff",
              border: "1.5px solid " + (on ? AZUL : "var(--line)"), borderLeft: "5px solid " + (COR_OS[o.classe] || "#6B8576") }}>
              {marcar && <button type="button" onClick={() => onToggle(o)} title="marcar para agendar" style={{ background: "none", border: "none", cursor: "pointer", padding: 0, marginTop: 1 }}><Check on={on} /></button>}
              <span style={{ minWidth: 0, flex: 1 }}>
                <button type="button" onClick={() => onAbrir(o)} title="abrir a O.S. (produtos, endereço, valores, mensagem)"
                  style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer", fontWeight: 800, fontSize: 13.5, color: "#155C9C",
                    textDecoration: "underline", textDecorationColor: "#B5D6F2", textUnderlineOffset: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{o.cliente}</button>
                <span style={{ display: "block", fontSize: 12, color: "var(--ink-faint)" }}>O.S. {o.externo || o.id} · {CLS_OS[o.classe] || o.classe || "—"} <Fabrica os={o.id} c={o.classe} mini /> · {fmtMoeda(o.valor || 0)}</span>
                {o.oque && <span title={o.oque} style={{ fontSize: 12, color: "#92400e", fontWeight: 700, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" } as any}>🔧 {o.oque}</span>}
                <span style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: "#F1F8F4" }}>⏱ {o.horas} h</span>
                  {(porCliente[chaveCliente(o)] || 0) > 1 && <span title="este cliente tem mais O.S. nesta lista — dá para agendar tudo na mesma visita" style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: "#ffedd5", color: "#c2410c" }}>🔗 {porCliente[chaveCliente(o)]} O.S. do cliente</span>}
                  {Number(o.nivel) === 1 && <span title="pede montador Sênior" style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: "#ede9fe", color: "#6d28d9" }}>⭐ Sênior</span>}
                  <span style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: d >= 90 ? "#fee2e2" : d >= 30 ? "#fef3c7" : "#dcfce7", color: d >= 90 ? "#b91c1c" : d >= 30 ? "#92400e" : "#166534" }}>{d} d parada</span>
                  {o.etapa && o.etapa !== "a_agendar" && <span style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: 999, background: "#fef3c7", color: "#92400e" }}>{o.etapa === "outra_data" ? "pediu nova data" : o.etapa === "sem_resposta" ? "sem resposta" : o.etapa === "ligar" ? "ligar" : o.etapa}</span>}
                </span>
              </span>
            </div>; })}
        </div>
      </div>;
    })}
  </div>;
}

/* ───────── horários do dia ───────── */
const min = (h: string) => { const [a, b] = String(h || "08:00").split(":").map(Number); return (a || 0) * 60 + (b || 0); };
const hhmm = (t: number) => String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
export const periodo = (h: string) => min(h) < 12 * 60 ? "manhã" : "tarde";
/** um cliente depois do outro, a partir de `inicio`; quem cairia no almoço (12h–13h) começa às 13h.
 *  `ocupados` = horários que o montador já tem no dia ([início, fim] em "HH:MM"): pula por cima deles
 *  (o Exact recusa evento que conflita com outro do mesmo montador). */
/** minutos livres que o Exact exige entre dois eventos do mesmo montador ("intervalo mínimo de 60 minutos") */
export const INTERVALO = 60;
export function horarios(horas: number[], inicio = "08:00", ocupados: [string, string][] = []): string[] {
  const occ = ocupados.map(([a, b]) => [min(a), min(b)] as [number, number]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let t = min(inicio); const out: string[] = [];
  for (const h of horas) {
    const dur = Math.max(30, Math.round(Number(h || 0) * 60));
    for (let i = 0; i < 20; i++) {
      if (t >= 12 * 60 && t < 13 * 60) t = 13 * 60;
      // o Exact exige 1 h livre entre dois eventos do mesmo montador
      const bate = occ.find(([a, b]) => t < b + INTERVALO && t + dur + INTERVALO > a);
      if (!bate) break;
      t = bate[1] + INTERVALO;
    }
    out.push(hhmm(t));
    t += dur + INTERVALO;
  }
  return out;
}

/** antes de gravar: a lista que vai ser agendada, por montador e dia, com hora e período */
export type AjusteAgenda = Record<number, { hora: string; horas: number; mudouHoras: boolean }>;

/** Conferência antes de gravar/enviar. Dá para mudar o TEMPO de montagem e o HORÁRIO de cada cliente aqui mesmo
 *  (deslocamento, serviço menor do que o Exact diz): os seguintes do mesmo montador e dia andam junto.
 *  O tempo alterado é gravado na O.S. (vale em todas as telas) antes de agendar. */
export function ConfirmarAgendamentos({ linhas, podeWhats, fechar, confirmar, ocupados = {} }:
  { linhas: { os: number; cliente: string; externo?: any; montador: string; dia: string; hora: string; horas: number; bairro?: string; valor?: number; oque?: string; classe?: string }[];
    podeWhats: boolean; fechar: () => void; confirmar: (whats: boolean, ajuste: AjusteAgenda) => void; ocupados?: Record<string, [string, string][]> }) {
  // edição: tempo (h) e horário digitado à mão (fixo) por O.S.
  const [hEd, setHEd] = useState<Record<number, string>>({});
  const [fixo, setFixo] = useState<Record<number, string>>({});
  const horasDe = (x: any) => { const v = Number(String(hEd[x.os] ?? x.horas).replace(",", ".")); return v > 0 ? v : Number(x.horas || 0); };
  const grupos = useMemo(() => {
    const g: Record<string, any[]> = {};
    [...linhas].sort((a, b) => a.montador.localeCompare(b.montador) || a.dia.localeCompare(b.dia) || a.hora.localeCompare(b.hora))
      .forEach(x => { (g[x.montador + "|" + x.dia] = g[x.montador + "|" + x.dia] || []).push(x); });
    // recalcula os horários do grupo: o 1º fica onde estava (ou onde foi digitado); cada seguinte começa
    // depois do anterior + 1 h (regra do Exact), pulando o almoço e o que o montador já tem — salvo se digitado
    return Object.entries(g).map(([k, l]) => {
      const occ = ocupados[k] || [];
      let prox = "";
      const calc = l.map((x, i) => {
        const h = horasDe(x);
        const hora = fixo[x.os] || (i === 0 ? x.hora : horarios([h], prox, occ)[0]);
        const fimMin = min(hora) + Math.round(h * 60) + INTERVALO;
        prox = hhmm(fimMin);
        return { ...x, hora, horasNovo: h };
      });
      return [k, calc] as [string, any[]];
    });
  }, [linhas, hEd, fixo, ocupados]);
  const todas = grupos.flatMap(([, l]) => l);
  const total = linhas.reduce((s, x) => s + Number(x.valor || 0), 0);
  const tarde = todas.filter(x => min(x.hora) + x.horasNovo * 60 > 19 * 60);
  const ajuste = (): AjusteAgenda => Object.fromEntries(todas.map(x => [x.os, { hora: x.hora, horas: x.horasNovo, mudouHoras: Math.abs(x.horasNovo - Number(x.horas || 0)) > 0.001 }]));
  const mudou = todas.some(x => Math.abs(x.horasNovo - Number(x.horas || 0)) > 0.001 || x.hora !== linhas.find(y => y.os === x.os)?.hora);
  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", zIndex: 1300, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "4vh 12px", overflowY: "auto" }}>
    <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "min(860px, 100%)", padding: 18, boxShadow: "0 20px 50px rgba(0,0,0,.3)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 19, fontWeight: 900 }}>Confira antes de agendar</div>
          <div className="hint">{linhas.length} cliente(s){total ? " · " + fmtMoeda(total) + " aos montadores" : ""}. Nada foi gravado ainda. Ajuste o <b>tempo</b> e o <b>horário</b> aqui mesmo — os clientes seguintes do mesmo montador se reorganizam sozinhos.</div>
        </div>
        <button className="btn sm ghost" onClick={fechar}>✕</button>
      </div>
      <div style={{ marginTop: 12, maxHeight: "60vh", overflowY: "auto" }}>
        {grupos.map(([k, l]) => <div key={k} style={{ marginBottom: 12, border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ background: "#F1F8F4", padding: "8px 12px", fontWeight: 900 }}>🔧 {l[0].montador} · {brDia(l[0].dia)}
            <span className="hint" style={{ fontWeight: 600 }}> · {l.reduce((s: number, x: any) => s + x.horasNovo, 0)} h de montagem · termina ~{hhmm(min(l[l.length - 1].hora) + Math.round(l[l.length - 1].horasNovo * 60))}</span></div>
          {l.map((x: any) => { const mH = Math.abs(x.horasNovo - Number(x.horas || 0)) > 0.001;
            return <div key={x.os} style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 12px", borderTop: "1px solid var(--line-soft)", flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 118 }}>
              <input type="time" value={x.hora} onChange={e => setFixo(f => ({ ...f, [x.os]: e.target.value }))} title="horário de chegada"
                style={{ fontSize: 17, fontWeight: 900, padding: "2px 6px", maxWidth: 118, borderColor: fixo[x.os] ? "#2F86CC" : undefined }} />
              <span className="hint" style={{ fontSize: 11 }}>{periodo(x.hora)}{fixo[x.os] ? <> · <a href="#" onClick={e => { e.preventDefault(); setFixo(f => { const r = { ...f }; delete r[x.os]; return r; }); }}>automático</a></> : ""}</span>
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 92 }}>
              <span className="hint" style={{ fontSize: 11 }}>⏱ tempo (h)</span>
              <input type="number" min={0.5} step={0.5} value={hEd[x.os] ?? String(x.horas)} onChange={e => setHEd(h => ({ ...h, [x.os]: e.target.value }))}
                style={{ maxWidth: 80, fontWeight: 800, borderColor: mH ? "#d97706" : undefined, background: mH ? "#fffbeb" : undefined }} />
              {mH && <span style={{ fontSize: 10.5, color: "#b45309", fontWeight: 700 }}>era {x.horas} h</span>}
            </label>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 800 }}>{x.cliente} <small className="hint">O.S. {x.externo || x.os}</small> <Fabrica os={x.os} c={x.classe} mini /></div>
              <div className="hint">{x.bairro ? "📍 " + x.bairro : ""}{x.valor ? " · " + fmtMoeda(x.valor) : ""}</div>
              {x.oque && <div style={{ fontSize: 12, color: "#92400e", fontWeight: 700 }}>🔧 {x.oque}</div>}
            </div>
          </div>; })}
        </div>)}
      </div>
      {tarde.length > 0 && <div className="aviso-anexo" style={{ marginBottom: 8 }}>⚠️ {tarde.map(x => x.cliente.split(" ")[0]).join(", ")} termina(m) depois das 19 h — diminua o tempo ou passe para outro dia.</div>}
      {mudou && <div className="hint" style={{ marginBottom: 6 }}>O tempo que você mudou é gravado na O.S. (fila, ficha e agenda passam a mostrar o novo tempo) antes de agendar.</div>}
      <div className="hint" style={{ margin: "6px 0 10px" }}>📲 Com WhatsApp, cada cliente recebe a data, o período e o <b>horário aproximado</b> acima, e a data fica reservada até ele confirmar. Sem WhatsApp, vai direto para a agenda do montador e para o Exact.</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button className="btn" onClick={fechar}>Voltar e ajustar</button>
        <button className="btn primary" onClick={() => confirmar(false, ajuste())}>✅ Confirmar e agendar (sem mensagem)</button>
        {podeWhats && <button className="btn" onClick={() => confirmar(true, ajuste())} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}>📲 Confirmar e enviar WhatsApp</button>}
      </div>
    </div>
  </div>, document.body);
}

/** grava o tempo alterado na conferência antes de agendar (mt_os.horas_manual — vale em todas as telas) */
export async function gravarTempos(ajuste: AjusteAgenda | undefined, erros: string[]) {
  for (const [os, a] of Object.entries(ajuste || {})) if (a.mudouHoras) {
    try { await A.mtOsHoras(Number(os), a.horas); } catch (e: any) { erros.push("tempo da O.S. " + os + ": " + (e.message || e)); }
  }
}
