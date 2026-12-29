// 👷 Agenda dos montadores — quem está COM e quem está SEM montagem na semana, num quadro só.
// Linha = montador · coluna = dia. Cada célula mostra os clientes marcados e as horas livres; dia vazio de quem
// trabalha fica em destaque. Clicando numa célula com horário livre abre a lista da fila que serve para ele
// (linha que ele monta, cabe nas horas livres, mesma cidade/bairro primeiro) e já agenda dali — pelo mesmo
// caminho do agendamento normal (mt_agendar → Exact) ou reservando e enviando pelo WhatsApp da montagem.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { FichaOS } from "./MontagemAgendar";
import { Fabrica } from "../comp/Fabrica";
import { Modal } from "../comp/Modal";
import { useFiltrosOS, FiltrosOS, ListaPorBairro, ConfirmarAgendamentos, horarios, atendeRegiao, zonasTxt, Nivel, nivelOk, NIVEL, chaveCliente, gravarTempos, type AjusteAgenda } from "../comp/OSFiltros";

const iso = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const soma = (s: string, n: number) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
const hojeIso = () => iso(new Date());
const br = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const COR: Record<string, string> = { projetado: "#7c3aed", pronta: "#059669", misto: "#2F86CC" };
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
  const [fechar, setFechar] = useState<{ m: string } | null>(null);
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
    const r: Record<string, { os: any; cliente: string; classe?: string; etapa?: string; bairro?: string; ini?: string; fim?: string }[]> = {};
    const hm = (iso: any) => { if (!iso) return ""; const d = new Date(iso); return isNaN(+d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }); };
    const mais = (h: string, horas: number) => { if (!h) return ""; const [a, b] = h.split(":").map(Number); const t = a * 60 + b + Math.round(horas * 60); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };
    const add = (nome: string, dia: string, x: any) => { const k = norm(nome) + "|" + dia; const l = (r[k] = r[k] || []); if (!x.os || !l.some(y => String(y.os) === String(x.os))) l.push(x); };
    ag360.forEach((a: any) => (a.dias || []).forEach((d: string, i: number) => {
      const h0 = i === 0 ? hm(a.inicio) : "08:00"; const dur = Math.min(Number(a.horas || 0) - (i ? 10 * i : 0), 10);
      add(a.montadorNome, d, { os: a.os, cliente: a.cliente, classe: a.classe, etapa: a.etapa, bairro: a.cidade, ini: h0, fim: h0 ? mais(h0, Math.max(dur, 0.5)) : "" }); }));
    cal.forEach((e: any) => { for (let d = e.de; d && d <= e.ate; d = soma(d, 1)) if (d >= ini && d <= fim)
      add(e.montadorNome, d, { os: e.os, cliente: e.cliente || e.descricao || "—", classe: e.classe, ini: d === e.de ? hm(e.inicio) : "00:00", fim: d === e.ate ? hm(e.fim) : "23:59" }); });
    return r;
  }, [ag360, cal, ini]);

  const linhas = useMemo(() => {
    const l = monts.filter(m => (!linha || m.monta === linha || m.monta === "ambos") && (!q.trim() || norm(m.nome).includes(norm(q)) || (m.zonas || []).some((r: string) => norm(r).includes(norm(q)))))
      .map(m => {
        const L = livre?.[m.id]; const cap = Number(L?.cap || m.horasDia || 10);
        const cels = dias.map(d => { const v = L?.dias?.[d] || [0, false, false]; return { dia: d, livre: Number(v[0]) || 0, trabalha: !!v[1], bloq: !!v[2], itens: itens[norm(m.nome) + "|" + d] || [] }; });
        const livresSemana = cels.filter(c => c.dia >= hojeIso()).reduce((s, c) => s + c.livre, 0);
        const diasVazios = cels.filter(c => c.dia >= hojeIso() && c.trabalha && !c.bloq && c.livre >= cap).length;
        return { m, cap, cels, livresSemana, diasVazios };
      });
    return (soLivres ? l.filter(x => x.diasVazios > 0) : l).sort((a, b) => a.m.nome.localeCompare(b.m.nome, "pt-BR", { sensitivity: "base" }));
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
      {[[semNadaAmanha, "sem montagem amanhã", "#dc2626"], [vazios, "dias vazios na semana", "#ea580c"], [Math.round(horasLivres), "horas livres na semana", "#2F86CC"], [linhas.length, "montadores na lista", "#486356"]].map(([n, t, c]: any) =>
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
      <button className="btn sm" onClick={() => setFechar({ m: "" })} title="Folga, férias, viagem, atestado, feriado">🔒 Fechar agenda</button>
    </div>
    {fechar && <FecharAgendaMont monts={monts} inicial={fechar.m} onFechar={() => setFechar(null)} onSalvo={carregar} />}

    {livre === null ? <div className="empty">Montando o quadro…</div> : <div style={{ overflowX: "auto", border: "1px solid var(--line)", borderRadius: 12, background: "#fff" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1000, fontSize: 12.5 }}>
        <thead><tr>
          <th style={{ position: "sticky", left: 0, background: "#F1F8F4", zIndex: 2, textAlign: "left", padding: "8px 10px", minWidth: 190, borderBottom: "1px solid var(--line)" }}>Montador</th>
          {dias.map(d => <th key={d} style={{ padding: "8px 6px", background: d === hojeIso() ? "#ecfdf5" : "#F1F8F4", borderBottom: "1px solid var(--line)", borderLeft: "1px solid var(--line-soft)", minWidth: 120 }}>
            {DSEM[new Date(d + "T12:00").getDay()]} <b>{br(d)}</b>{d === hojeIso() ? " · hoje" : ""}</th>)}
        </tr></thead>
        <tbody>{linhas.map(({ m, cap, cels, diasVazios }) => <tr key={m.id}>
          <td style={{ position: "sticky", left: 0, background: "#fff", zIndex: 1, padding: "6px 10px", borderTop: "1px solid var(--line-soft)", verticalAlign: "top" }}>
            <div style={{ fontWeight: 800, display: "flex", gap: 5, alignItems: "center" }}>{m.nome} <Nivel n={m.senioridade} /></div>
            <div className="hint" style={{ fontSize: 11 }}>{MONTA[m.monta] || "os dois"} · {cap} h/dia</div>
            {(m.zonas || []).length > 0 ? <div style={{ fontSize: 11, color: "#155C9C", maxWidth: 220 }} title={(m.zonas || []).join("\n")}>📍 {zonasTxt(m)}</div>
              : <div className="hint" style={{ fontSize: 11 }}>📍 sem região no Exact</div>}
            {diasVazios > 0 && <div style={{ fontSize: 11, fontWeight: 800, color: "#dc2626" }}>{diasVazios} dia(s) sem montagem</div>}
            <button className="btn ghost sm" style={{ padding: "0 6px", fontSize: 11, marginTop: 2 }} onClick={() => setFechar({ m: m.id })}>🔒 fechar agenda</button>
          </td>
          {cels.map(c => {
            const passado = c.dia < hojeIso();
            const vazio = c.trabalha && !c.bloq && c.livre >= cap;
            const pode = !passado && c.trabalha && !c.bloq && c.livre >= 0.5;
            const bg = !c.trabalha ? "repeating-linear-gradient(45deg,#F1F8F4,#F1F8F4 6px,#DFF1E7 6px,#DFF1E7 12px)" : c.bloq ? "#F1F8F4"
              : vazio ? (passado ? "#fef2f2" : "#fee2e2") : c.livre >= 0.5 ? "#fffbeb" : "#f0fdf4";
            return <td key={c.dia} onClick={() => pode && setCel({ m, dia: c.dia, livre: c.livre })} title={pode ? "Clique para agendar para " + m.nome : ""}
              style={{ verticalAlign: "top", padding: 5, borderTop: "1px solid var(--line-soft)", borderLeft: "1px solid var(--line-soft)", background: bg, cursor: pode ? "pointer" : "default", opacity: passado ? .55 : 1 }}>
              {!c.trabalha ? <div className="hint" style={{ fontSize: 11 }}>folga</div>
                : c.bloq ? <div style={{ fontSize: 11, fontWeight: 800, color: "#8A2E13" }}>🔒 {(m.bloqueios || []).find((b: any) => b.de <= c.dia && b.ate >= c.dia)?.motivo || "agenda fechada"}</div>
                : <>
                  <div style={{ height: 5, borderRadius: 999, background: "#DFF1E7", marginBottom: 4 }}>
                    <div style={{ height: "100%", width: Math.min(100, Math.round((cap - c.livre) / cap * 100)) + "%", borderRadius: 999, background: c.livre <= 0 ? "#16a34a" : "#f59e0b" }} /></div>
                  {c.itens.map((x, i) => <div key={i} style={{ fontSize: 11.5, padding: "2px 5px", marginBottom: 2, borderRadius: 5, background: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 150,
                    ...(x.etapa === "aguardando" ? { border: "1.5px dashed " + (COR[x.classe || ""] || "#6B8576"), color: COR[x.classe || ""] || "#486356" } : { borderLeft: "3px solid " + (COR[x.classe || ""] || "#6B8576") }) }}
                    title={x.etapa === "aguardando" ? "⏳ aguardando o cliente confirmar pelo WhatsApp — " + x.cliente : x.cliente}>{x.etapa === "aguardando" ? "⏳ " : ""}{String(x.cliente).split(" - ")[0]}{x.os ? <div style={{ lineHeight: 1.2 }}><Fabrica os={x.os} c={x.classe} mini /></div> : null}</div>)}
                  {vazio ? <div style={{ fontWeight: 900, color: "#dc2626", fontSize: 12 }}>SEM MONTAGEM{!passado && <div style={{ fontWeight: 700, fontSize: 11 }}>＋ agendar ({c.livre} h)</div>}</div>
                    : c.livre >= 0.5 ? <div style={{ fontSize: 11, fontWeight: 800, color: "#b45309" }}>{c.livre} h livres{!passado && " · ＋"}</div>
                    : <div style={{ fontSize: 11, fontWeight: 800, color: "#15803d" }}>cheio</div>}
                </>}
            </td>; })}
        </tr>)}</tbody>
      </table>
    </div>}
    <div className="hint" style={{ marginTop: 8 }}>Listrado = folga do montador · ⏳ = aguardando o cliente confirmar pelo WhatsApp · cores: roxo projetado, verde linha pronta.
      Capacidade, dias de trabalho e linha de cada um ficam em <b>Montadores e capacidade</b>; as regiões vêm do Exact (Regiões › Zonas).</div>

    {cel && <PainelAgendar cel={cel} itensDia={itens[norm(cel.m.nome) + "|" + cel.dia] || []} fechar={() => setCel(null)} pronto={() => { carregar(); }} toast={toast} />}
  </section>;
}

/* clicou num dia livre: a fila que serve para este montador, neste dia — mesmos filtros do agendamento em massa.
   Bolinha marca; nome abre a ficha da O.S. (produtos, valores, mensagem). Vários clientes no mesmo dia: o 360
   distribui os horários um depois do outro (pulando o almoço) e mostra tudo para conferir antes de gravar. */
function PainelAgendar({ cel, itensDia, fechar, pronto, toast }: any) {
  const { m, dia } = cel;
  const [livre, setLivre] = useState<number>(cel.livre);
  const classes = m.monta === "projetado" ? ["projetado"] : m.monta === "pronta" ? ["pronta"] : ["projetado", "pronta", "misto"];
  const f = useFiltrosOS({ tipoIni: "", classes, maxHoras: undefined, toast });
  const [sel, setSel] = useState<number[]>([]);
  const ocupado = Math.max(0, Number(m.horasDia || 10) - cel.livre);
  // horários que ele já tem nesse dia (360 + Exact): os novos encaixam nos buracos, sem bater neles
  const ocupados: [string, string][] = itensDia.filter((x: any) => x.ini && x.fim).map((x: any) => [x.ini, x.fim]);
  const [inicio, setInicio] = useState(ocupados.length ? "08:00" : horaMais("08:00", ocupado));
  const [indo, setIndo] = useState("");
  const [podeWhats, setPodeWhats] = useState(false);
  const [ficha, setFicha] = useState<number | null>(null);
  const [conferir, setConferir] = useState(false);
  useEffect(() => { A.mtPodeWhats().then(v => setPodeWhats(!!v)).catch(() => {}); }, []);

  // região do montador primeiro, depois quem está mais tempo parado (a ordem da fila)
  const temRegiao = (m.regioes || []).length > 0;
  // TODOS os clientes, independente do tempo: o tempo do Exact muitas vezes está errado (16 h que são 4 h)
  // e pode ser ajustado na conferência. Só some quem pede montador acima do nível dele (o Exact recusa).
  const todasCabem = [...f.lista];
  const cabe = todasCabem.filter(o => nivelOk(m, o));
  const acimaNivel = todasCabem.length - cabe.length;
  const naRegiao = temRegiao ? cabe.filter(o => (atendeRegiao(m, o) || 0) > 0) : cabe;
  const foraRegiao = temRegiao ? cabe.filter(o => !atendeRegiao(m, o)) : [];
  const [verFora, setVerFora] = useState(false);
  const lista = cabe;
  // O.S. que vieram de "outras O.S. do cliente" e não estão na lista filtrada
  const [extraObj, setExtraObj] = useState<Record<number, any>>({});
  // outras O.S. pendentes do mesmo cliente, por O.S. marcada (mt_os_irmas)
  const [irmasDe, setIrmasDe] = useState<Record<number, any[]>>({});
  const porId = useMemo(() => { const r: Record<number, any> = { ...extraObj }; (f.fila || []).forEach(o => { r[o.id] = o; }); return r; }, [f.fila, extraObj]);
  // na ordem em que foram marcadas: as do mesmo cliente entram logo depois da principal → horários seguidos
  const escolhidas = sel.map(id => porId[id]).filter(Boolean);
  const horasSel = escolhidas.reduce((s, o) => s + Number(o.horas || 0), 0);
  const horas = horarios(escolhidas.map(o => Number(o.horas || 0)), inicio, ocupados);
  // mesmo cliente com mais de uma O.S. marcada: WhatsApp mandaria uma mensagem por O.S. → por telefone
  const grupoCliente = useMemo(() => { const c: Record<string, number> = {}; escolhidas.forEach(o => { const k = chaveCliente(o); if (k) c[k] = (c[k] || 0) + 1; }); return Object.values(c).some(n => n > 1); }, [escolhidas]);

  const buscarIrmas = (o: any) => A.mtOsIrmas(o.id).then(l => setIrmasDe(x => ({ ...x, [o.id]: l || [] }))).catch(() => {});
  const toggle = (o: any) => setSel(s => {
    if (s.includes(o.id)) return s.filter(x => x !== o.id);
    if (horasSel + Number(o.horas || 0) > livre + 0.01) toast(`Passa das ${livre} h livres de ${pn(m.nome)} — ajuste o tempo na conferência`);
    buscarIrmas(o);
    return [...s, o.id];
  });
  const juntar = (principal: number, xs: any[]) => {
    const novas = xs.filter(x => !sel.includes(x.id));
    const h = novas.reduce((s, x) => s + Number(x.horas || 0), 0);
    if (horasSel + h > livre + 0.01) toast(`Atenção: junto passa das ${livre} h livres de ${pn(m.nome)} nesse dia — o que não couber vai dar erro`);
    setExtraObj(e => { const r = { ...e }; novas.forEach(x => { if (!porId[x.id]) r[x.id] = x; }); return r; });
    setSel(s => { const i = s.indexOf(principal); const r = s.filter(id => !novas.some(x => x.id === id)); r.splice(i + 1, 0, ...novas.map(x => x.id)); return r; });
  };
  // aviso: O.S. marcada cujo cliente ainda tem outras O.S. pendentes fora da seleção
  const faltando = escolhidas.map(o => ({ o, irmas: (irmasDe[o.id] || []).filter((x: any) => !sel.includes(x.id)) })).filter(x => x.irmas.length);

  const executar = async (whats: boolean, ajuste: AjusteAgenda) => {
    setConferir(false);
    let ok = 0; const erros: string[] = [];
    setIndo("gravando os tempos ajustados…");
    await gravarTempos(ajuste, erros);
    for (let i = 0; i < escolhidas.length; i++) {
      const o = escolhidas[i];
      const hr = ajuste?.[o.id]?.hora || horas[i];
      setIndo(`${i + 1} de ${escolhidas.length} — ${o.cliente}`);
      // montagem maior que o dia do montador (ex.: 30 h com 10 h/dia) ocupa os dias seguintes de trabalho dele
      const hO = Number(ajuste?.[o.id]?.horas ?? o.horas ?? 0), capD = Number(m.horasDia || 10) || 10;
      const trab: number[] = Array.isArray(m.dias) && m.dias.length ? m.dias : [1, 2, 3, 4, 5, 6];
      const dias: string[] = [dia];
      for (let k = 1; dias.length < Math.max(1, Math.ceil(hO / capD)) && k < 30; k++) { const d2 = soma(dia, k); if (trab.includes(new Date(d2 + "T12:00").getDay())) dias.push(d2); }
      try {
        if (whats) await A.mtAgendarWhats(o.id, m.id, dias, hr, "Agenda dos montadores");
        else await A.mtAgendar(o.id, m.id, dias, hr, false, "telefone", "Agenda dos montadores");
        ok++;
      } catch (e: any) { erros.push(o.cliente + ": " + e.message); }
    }
    setIndo("");
    toast(`${ok} de ${escolhidas.length} ${whats ? "reservado(s) e enviado(s)" : "agendado(s)"} para ${pn(m.nome)}` + (erros.length ? " — " + erros[0] : ""));
    setLivre(l => Math.max(0, l - Object.values(ajuste || {}).reduce((t, a) => t + a.horas, 0)));
    setSel([]); f.recarregar(); pronto(); if (!erros.length) fechar();
  };

  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", zIndex: 1100, display: "flex", justifyContent: "flex-end" }}>
    <div onClick={e => e.stopPropagation()} style={{ width: "min(980px, 100%)", height: "100%", background: "#fff", display: "flex", flexDirection: "column", boxShadow: "-10px 0 40px rgba(0,0,0,.25)" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 18, fontWeight: 900, display: "flex", gap: 8, alignItems: "center" }}>Agendar para {m.nome} <Nivel n={m.senioridade} /></div>
            <div className="hint">{DSEM[new Date(dia + "T12:00").getDay()]} {br(dia)} · <b>{livre} h livres</b> · monta {MONTA[m.monta] || "os dois"}</div>
            <div style={{ fontSize: 12.5, marginTop: 4, color: temRegiao ? "#155C9C" : "#b45309", fontWeight: 700 }}>
              {temRegiao ? "📍 Atende: " + zonasTxt(m) : "📍 Sem região cadastrada no Exact (Regiões › Zonas) — mostrando todos os clientes"}</div>
            {itensDia.length > 0 && <div className="hint">Já tem nesse dia: {itensDia.map((x: any) => (x.ini && x.ini !== "00:00" ? x.ini + "–" + x.fim + " " : "") + String(x.cliente).split(" - ")[0]).join(", ")}</div>}
          </div>
          <button className="btn sm ghost" onClick={fechar}>✕</button>
        </div>
        <FiltrosOS f={f} compacto />
        <div className="hint">Mostrando <b>todos</b> os clientes, de qualquer tempo ({livre} h livres nesse dia — o tempo de cada um pode ser ajustado na conferência){temRegiao ? "; primeiro os da região dele" : ""}{acimaNivel ? `; ${acimaNivel} O.S. escondida(s) porque pedem montador acima de ${NIVEL[Number(m.senioridade)]}` : ""}. <b>Bolinha</b> marca · <b>nome</b> abre a O.S.</div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 16px" }}>
        {f.carregando ? <div className="hint">Buscando a fila…</div> : !lista.length ? <div className="empty">Nenhum cliente da fila cabe em {livre} h para {pn(m.nome)} com esses filtros.</div>
          : <>
            {temRegiao && <div style={{ fontWeight: 900, fontSize: 15, color: "#155C9C", margin: "6px 0" }}>📍 Na região de {pn(m.nome)} · {naRegiao.length}</div>}
            {naRegiao.length ? <ListaPorBairro lista={naRegiao} sel={sel} onToggle={toggle} onAbrir={(o: any) => setFicha(o.id)} alturaMax="none" />
              : <div className="hint" style={{ marginBottom: 10 }}>Nenhum cliente da região dele cabe nesse dia com esses filtros.</div>}
            {foraRegiao.length > 0 && <div style={{ marginTop: 14, paddingTop: 10, borderTop: "2px dashed var(--line)" }}>
              <button type="button" className="btn sm ghost" onClick={() => setVerFora(v => !v)}>{verFora ? "▲ esconder" : "▼ ver"} os {foraRegiao.length} de fora da região dele</button>
              {verFora && <div style={{ marginTop: 8, opacity: .85 }}><ListaPorBairro lista={foraRegiao} sel={sel} onToggle={toggle} onAbrir={(o: any) => setFicha(o.id)} alturaMax="none" /></div>}
            </div>}
          </>}
      </div>
      <div style={{ padding: 14, borderTop: "1px solid var(--line)" }}>
        {faltando.map(({ o, irmas }) => <div key={o.id} style={{ padding: 10, marginBottom: 8, borderRadius: 10, borderLeft: "4px solid #f59e0b", background: "#fffbeb", border: "1px solid #fde68a" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <b>🔗 {pn(o.cliente)} tem mais {irmas.length} O.S. para agendar</b>
            <span className="hint">— mesma visita: entram logo depois, com 1 h entre uma e outra (regra do Exact)</span>
            <span style={{ flex: 1 }} />
            {irmas.length > 1 && <button className="btn sm primary" onClick={() => juntar(o.id, irmas)}>+ juntar todas ({irmas.reduce((s: number, x: any) => s + Number(x.horas || 0), 0)} h)</button>}
          </div>
          {irmas.map((x: any) => <div key={x.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "4px 0", fontSize: 13 }}>
            <button className="btn sm" onClick={() => juntar(o.id, [x])}>+ juntar</button>
            <span style={{ flex: 1 }}><b>O.S. {x.externo || x.id}</b> · {x.tipo === "assistencia" ? "assistência" : (x.classe === "projetado" ? "projetado" : x.classe === "pronta" ? "linha pronta" : x.classe || "—")} <Fabrica os={x.id} c={x.classe} mini /> · ⏱ <b>{x.horas} h</b>
              {!x.mesmo_endereco && <b style={{ color: "#b45309" }}> · ⚠️ outro endereço: {x.endereco}</b>}
              {x.oque && <span style={{ display: "block", color: "#92400e", fontWeight: 700 }}>🔧 {x.oque}</span>}</span>
          </div>)}
        </div>)}
        {grupoCliente && podeWhats && <div className="hint" style={{ marginBottom: 6 }}>Com mais de uma O.S. do mesmo cliente, agende por <b>telefone</b> — pelo WhatsApp o cliente receberia uma mensagem por O.S.</div>}
        {escolhidas.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {escolhidas.map((o, i) => <span key={o.id} style={{ fontSize: 12.5, padding: "3px 9px", borderRadius: 999, background: "#E4F1FD", border: "1px solid #B5D6F2" }}>
            <b>{horas[i]}</b> {pn(o.cliente)} · {o.horas} h</span>)}
        </div>}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span><b>{sel.length}</b> selecionado(s) · <b>{horasSel} h</b> de {livre} h</span>
          <span className="hint">1º começa às</span><input type="time" value={inicio} onChange={e => setInicio(e.target.value)} style={{ maxWidth: 110 }} />
          <span style={{ flex: 1 }} />
          {indo && <span className="hint">⏳ {indo}</span>}
          <button className="btn primary" disabled={!sel.length || !!indo} onClick={() => setConferir(true)}>Conferir e agendar ({sel.length})</button>
        </div>
      </div>
    </div>
    {conferir && <ConfirmarAgendamentos podeWhats={podeWhats && !grupoCliente} ocupados={{ [m.nome + "|" + dia]: ocupados }} fechar={() => setConferir(false)} confirmar={executar}
      linhas={escolhidas.map((o, i) => ({ os: o.id, externo: o.externo, cliente: o.cliente, montador: m.nome, dia, hora: horas[i], horas: Number(o.horas || 0), bairro: [o.bairro, o.cidade].filter(Boolean).join(", "), valor: Number(o.valor || 0), oque: o.oque, classe: o.classe }))} />}
    {ficha !== null && <div onClick={e => e.stopPropagation()}><FichaOS os={ficha} fechar={() => setFicha(null)} mudou={() => { f.recarregar(); pronto(); }} /></div>}
  </div>, document.body);
}


/** 🔒 Fechar a agenda de um montador (ou de todos, num feriado) por um período: folga, férias, viagem, atestado.
 *  Usa o bloqueio que a fila, o agendamento em massa, o quadro e as datas do WhatsApp já respeitam (mt_bloqueio).
 *  Antes de salvar, avisa se ele já tem montagem marcada no período — o bloqueio não desmarca ninguém. */
const MOTIVOS = ["Folga", "Férias", "Viagem", "Atestado", "Feriado"];
export function FecharAgendaMont({ monts, inicial = "", onFechar, onSalvo }: { monts: any[]; inicial?: string; onFechar: () => void; onSalvo?: () => void }) {
  const { toast } = useApp() as any;
  const [m, setM] = useState(inicial);
  const [de, setDe] = useState(hojeIso());
  const [ate, setAte] = useState(hojeIso());
  const [motivo, setMotivo] = useState("Folga");
  const [obs, setObs] = useState("");
  const [indo, setIndo] = useState(false);
  const [lista, setLista] = useState<any[]>(monts);
  const ler = async () => { try { setLista(await A.mtMontadores() || []); } catch { /* fica a lista que veio */ } };
  useEffect(() => { ler(); }, []);
  const mont = lista.find((x: any) => x.id === m);
  const vigentes = (mont ? mont.bloqueios || [] : lista.flatMap((x: any) => x.bloqueios || []).filter((b: any, i: number, a: any[]) => a.findIndex(y => y.id === b.id) === i))
    .filter((b: any) => b.ate >= hojeIso());
  const salvar = async () => {
    if (!de || !ate || ate < de) { toast("Período inválido"); return; }
    if (!motivo.trim()) { toast("Diga o motivo"); return; }
    setIndo(true);
    try {
      if (m) {
        const [a, c] = await Promise.all([A.mtAgenda(de, ate, m).catch(() => []), A.mtCalendario(de, ate, null).catch(() => [])]);
        const nomes = new Set<string>();
        (a || []).filter((x: any) => ["aguardando", "agendado"].includes(x.etapa)).forEach((x: any) => nomes.add(String(x.cliente || x.os).split(" - ")[0] + " (" + (x.dias || []).map((d: string) => br(d)).join(", ") + ")"));
        (c || []).filter((e: any) => norm(e.montadorNome) === norm(mont?.nome) && e.os).forEach((e: any) => nomes.add(String(e.cliente || e.descricao || e.os).split(" - ")[0] + " (" + br(e.de) + ")"));
        if (nomes.size && !window.confirm(`${mont?.nome} já tem ${nomes.size} montagem(ns) nesse período:\n\n${[...nomes].slice(0, 12).join("\n")}\n\nFechar a agenda NÃO desmarca essas montagens — remaneje cada uma depois. Fechar mesmo assim?`)) { setIndo(false); return; }
      } else if (!window.confirm("Fechar a agenda de TODOS os montadores de " + br(de) + " a " + br(ate) + "?")) { setIndo(false); return; }
      await A.mtBloqueioAdd(m || null, de, ate, motivo.trim(), obs.trim());
      toast("Agenda fechada ✓ " + (mont ? mont.nome : "todos") + " · " + br(de) + (ate !== de ? " a " + br(ate) : ""));
      onSalvo?.(); await ler();
    } catch (e: any) { toast(e.message); }
    finally { setIndo(false); }
  };
  const remover = async (id: number) => {
    if (!window.confirm("Reabrir a agenda nesse período?")) return;
    try { await A.mtBloqueioRemover(id); toast("Agenda reaberta"); onSalvo?.(); await ler(); } catch (e: any) { toast(e.message); }
  };
  return <Modal titulo="🔒 Fechar agenda do montador" onFechar={onFechar}>
    <p className="hint" style={{ marginTop: 0 }}>No período fechado ele some da fila, do agendamento em massa, do quadro e das datas oferecidas pelo WhatsApp.
      Vale para o 360 — quem marcar direto no Exact não vê o bloqueio.</p>
    <div className="field"><label>Montador</label>
      <select value={m} onChange={e => setM(e.target.value)}>
        <option value="">Todos os montadores (feriado)</option>
        {lista.map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}
      </select></div>
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      <div className="field"><label>De</label><input type="date" value={de} onChange={e => { setDe(e.target.value); if (ate < e.target.value) setAte(e.target.value); }} /></div>
      <div className="field"><label>Até (inclusive)</label><input type="date" value={ate} min={de} onChange={e => setAte(e.target.value)} /></div>
    </div>
    <div className="field"><label>Motivo</label>
      <div className="chips">{MOTIVOS.map(x => <button key={x} type="button" className={"chip" + (motivo === x ? " on" : "")} onClick={() => setMotivo(x)}>{x}</button>)}</div>
      <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="ou escreva o motivo" style={{ marginTop: 6 }} /></div>
    <div className="field"><label>Observação (opcional)</label><input value={obs} onChange={e => setObs(e.target.value)} /></div>
    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
      <button className="btn primary" disabled={indo} onClick={salvar}>{indo ? "Conferindo…" : "🔒 Fechar agenda"}</button>
      <button className="btn ghost" onClick={onFechar}>Cancelar</button>
    </div>
    <h4 style={{ margin: "16px 0 6px" }}>Agenda fechada {mont ? "de " + mont.nome : "(todos)"} — de hoje em diante</h4>
    {vigentes.length === 0 ? <div className="hint">Nenhum período fechado.</div>
      : vigentes.map((b: any) => <div key={b.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", borderBottom: "1px solid var(--line-soft)" }}>
        <span>🔒 <b>{br(b.de)}{b.ate !== b.de ? " a " + br(b.ate) : ""}</b> · {b.motivo}{!mont ? " · " + (lista.filter((x: any) => (x.bloqueios || []).some((y: any) => y.id === b.id)).length > 1 ? "todos" : lista.find((x: any) => (x.bloqueios || []).some((y: any) => y.id === b.id))?.nome || "") : ""}</span>
        <span style={{ flex: 1 }} />
        <button className="btn ghost sm" onClick={() => remover(b.id)}>reabrir</button>
      </div>)}
  </Modal>;
}
