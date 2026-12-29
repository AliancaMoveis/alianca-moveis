import { Fragment, useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtMoeda } from "../lib/regras";
import { FichaOS } from "./MontagemAgendar";
import { FotoViewer, type Foto } from "../comp/Fotos";

// Assistências por etapa — espelho do Exact (28/12/2026).
// O depósito e a devolução para o montador de origem continuam no Exact (o montador de assistência
// marca "só entreguei" e devolve; volta sozinho para o montador de origem). Aqui o 360 mostra o
// detalhe de cada etapa, a começar por "Aguardando peça": peças, motivo, há quantos dias, quem pediu,
// qual a O.S. de origem e com quem ela está.

const ETAPAS: [string, string, string][] = [
  ["ASSEMBLE_TECHNICAL_ASSISTANCE", "🛠 Aguardando assistência", "Falta o número da assistência técnica do Tático. Ao informar o número, a O.S. vai para Aguardando peça — no mesmo campo do Exact."],
  ["ASSEMBLE_WAITING_PARTS", "⏳ Aguardando peça", "Pedido de peça feito; espera a peça chegar no depósito."],
  ["VOLTOU", "↩️ Voltou p/ montador de origem", "O montador de assistência devolveu no Exact (só entregou) e voltou para o montador de origem: agendar com ele. Se o montador de assistência resolve na hora, ganha R$ 49 pela assistência."],
  ["ASSEMBLE_PENDING_SCHEDULE", "📅 A agendar (todas)", "Esperando data com o cliente, com qualquer montador."],
  ["ASSEMBLE_PENDING", "🗓 Agendada", "Com data marcada."],
  ["ASSEMBLE_WAITING_ANALYSIS", "🔎 Aguardando análise", "Finalizada pelo montador, falta aprovar."],
  ["ASSEMBLE_REJECTED", "↩️ Rejeitada", "Devolvida para ajuste."],
];
const MOTIVO: Record<string, string> = { MISSING: "peça faltando", TRANSPORT: "avaria no transporte", DAMAGED: "avaria", DEFECT: "defeito de fábrica", ASSEMBLY: "erro de montagem" };
const ST: Record<string, string> = { ASSEMBLE_PENDING_SCHEDULE: "a agendar", ASSEMBLE_PENDING: "agendada", ASSEMBLE_WAITING_PARTS: "aguardando peça", ASSEMBLE_WAITING_ANALYSIS: "aguardando análise",
  ASSEMBLE_TECHNICAL_ASSISTANCE: "aguardando assistência", ASSEMBLE_APPROVED: "aprovada", ASSEMBLE_FINALIZED: "finalizada", ASSEMBLE_REJECTED: "rejeitada", ASSEMBLE_SAIU: "saiu da montagem", VOLTOU: "voltou p/ montador de origem" };
const br = (v: string) => v ? new Date(v).toLocaleDateString("pt-BR") : "—";
const osN = (t: string, id: number) => (String(t || "").match(/O\.S\.\s*[\d.-]+/) || ["O.S. " + id])[0].replace(/\.$/, "");
const faixa = (d: number) => d > 60 ? "#b91c1c" : d > 30 ? "#c2410c" : d > 15 ? "#b45309" : "var(--ink-soft)";

// Mesmo campo "ID Assistência Técnica" do Exact: consulta as peças no Tático e, confirmando, manda a O.S. para Aguardando peças.
async function chamarAssistTec(os: number, numero: string, acao: "consultar" | "vincular", motivo = "") {
  const { data: req, error } = await sb.rpc("mt_assist_tec", { p_os: os, p_numero: numero, p_acao: acao, p_motivo: motivo });
  if (error) throw new Error(error.message);
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 1500));
    const { data, error: e2 } = await sb.rpc("mt_assist_tec_resultado", { p_req: req });
    if (e2) throw new Error(e2.message);
    if (data) { if ((data as any).erro) throw new Error((data as any).erro); return data as any; }
  }
  throw new Error("O Exact demorou para responder. Confira em alguns minutos se a O.S. mudou de etapa.");
}

function VincularAssistTec({ i, pronto }: { i: any; pronto: () => void }) {
  const { toast } = useApp() as any;
  const [num, setNum] = useState(""); const [motivo, setMotivo] = useState(""); const [cons, setCons] = useState<any>(null);
  const [ocup, setOcup] = useState(""); const [erro, setErro] = useState("");
  const tira = (x: string) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const consultar = async () => { setErro(""); setCons(null); setOcup("consultando"); try { setCons(await chamarAssistTec(i.id, num, "consultar")); } catch (e: any) { setErro(e.message); } setOcup(""); };
  const vincular = async () => { setErro(""); setOcup("vinculando"); try { await chamarAssistTec(i.id, num, "vincular", motivo); toast("✅ Número vinculado — a O.S. foi para Aguardando peça no Exact"); pronto(); } catch (e: any) { setErro(e.message); } setOcup(""); };
  const outroCliente = cons?.cliente && tira(cons.cliente) !== tira(i.cliente);
  return <div style={{ marginTop: 10, padding: 10, border: "1px dashed var(--line, #cbd5e1)", borderRadius: 8 }}>
    <b>🔢 Número da assistência técnica (Tático)</b>
    <div className="hint" style={{ marginBottom: 6 }}>É o mesmo campo "ID Assistência Técnica" do Exact. Primeiro confira as peças; ao confirmar, a O.S. vai para Aguardando peça.</div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <div className="field" style={{ margin: 0 }}><label>Nº da assistência</label><input value={num} inputMode="numeric" onChange={e => { setNum(e.target.value.replace(/\D+/g, "")); setCons(null); }} placeholder="ex.: 115482" /></div>
      <div className="field" style={{ margin: 0, flex: "1 1 220px" }}><label>Motivo (vai como comentário no Exact)</label><input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="opcional" /></div>
      <button className="btn sm" disabled={!num || !!ocup} onClick={consultar}>{ocup === "consultando" ? "Consultando…" : "🔎 Conferir peças"}</button>
    </div>
    {erro && <div style={{ color: "var(--st-critico)", marginTop: 6 }}>{erro}</div>}
    {cons && <div style={{ marginTop: 8 }}>
      <div>Cliente no Tático: <b>{cons.cliente || "—"}</b>{outroCliente && <span style={{ color: "#b91c1c", fontWeight: 700 }}> ⚠️ diferente do cliente da O.S. ({i.cliente})</span>}</div>
      {cons.descricao && <div className="hint">{cons.descricao}</div>}
      <div style={{ margin: "4px 0" }}>{(cons.pecas || []).map((p: any, k: number) => <div key={k}>• {p.nome}{p.ref ? <span className="hint"> · ref. {p.ref}</span> : null}</div>)}</div>
      <button className="btn primary sm" disabled={!!ocup} onClick={() => { if (!outroCliente || confirm("O cliente do Tático é diferente do cliente da O.S. Vincular mesmo assim?")) vincular(); }}>{ocup === "vinculando" ? "Vinculando no Exact…" : "✅ Vincular e mandar para Aguardando peça"}</button>
    </div>}
  </div>;
}

// Fotos no histórico da assistência: as do pedido feito pelo app do 360 e as do pedido de peça do Exact (da O.S. e da origem)
function FotosAssist({ i }: { i: any }) {
  const { toast } = useApp() as any;
  const [app, setApp] = useState<Foto[] | null>(null); const [exa, setExa] = useState<Foto[] | null>(null);
  const [ver, setVer] = useState<Foto[] | null>(null); const [indo, setIndo] = useState(false);
  const paths: string[] = Array.isArray(i.pedido360?.fotos) ? i.pedido360.fotos : [];
  useEffect(() => { if (!paths.length) return; sb.storage.from("montagem").createSignedUrls(paths.slice(0, 40), 3600)
    .then(({ data }) => setApp((data || []).filter((d: any) => d.signedUrl).map((d: any) => ({ url: d.signedUrl, path: d.path })))); }, [i.id]);
  async function doExact() {
    if (exa?.length) return setVer(exa);
    setIndo(true); const todas: Foto[] = [];
    for (const os of [i.id, i.origem?.id].filter(Boolean)) {
      try { const { data, error } = await sb.functions.invoke("assist-motivo", { body: { fotos: os } }); if (!error && !data?.erro) todas.push(...(data?.fotos || [])); } catch { /* segue */ }
    }
    setIndo(false); setExa(todas); if (todas.length) setVer(todas); else toast("O Exact não tem fotos do problema nesta assistência");
  }
  return <div style={{ marginTop: 10 }}>
    <b>📷 Fotos</b>
    {app && app.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>
      {app.slice(0, 12).map((f, k) => <img key={k} src={f.url} alt="" onClick={() => setVer(app)} style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 6, cursor: "pointer" }} />)}
      {app.length > 12 && <button className="btn ghost sm" onClick={() => setVer(app)}>+{app.length - 12}</button>}
      <div className="hint" style={{ flexBasis: "100%" }}>Do pedido feito pelo app do 360 ({app.length} foto{app.length > 1 ? "s" : ""})</div>
    </div>}
    <div><button className="btn ghost sm" disabled={indo} onClick={doExact}>{indo ? "Buscando no Exact…" : "📷 Fotos do problema no Exact" + (i.origem ? " (O.S. e origem)" : "")}</button></div>
    {ver && <FotoViewer fotos={ver} onFechar={() => setVer(null)} tituloImp={"Assistência " + osN(i.titulo, i.id) + " · " + i.cliente} />}
  </div>;
}

export default function AssistEtapas() {
  const { R } = useApp() as any;
  const [etapa, setEtapa] = useState("ASSEMBLE_TECHNICAL_ASSISTANCE");
  const [d, setD] = useState<any>(null); const [erro, setErro] = useState("");
  const [q, setQ] = useState(""); const [mont, setMont] = useState(""); const [idade, setIdade] = useState("");
  const [aberto, setAberto] = useState<number | null>(null); const [ficha, setFicha] = useState<number | null>(null);
  const podeVinc = R.ehGestao() || R.mySetores().includes("assistencia");
  const carregar = () => { setD(null); setErro(""); sb.rpc("mt_assist_etapa", { p_status: etapa }).then(({ data, error }) => error ? setErro(error.message) : setD(data)); };
  useEffect(() => { carregar(); setMont(""); }, [etapa]);
  const itens: any[] = d?.itens || [];
  const montadores = useMemo(() => Array.from(new Set(itens.map(i => i.montador || "—"))).sort(), [d]);
  const tira = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lista = itens.filter(i => (!mont || (i.montador || "—") === mont)
    && (!idade || (idade === "60" ? i.dias > 60 : idade === "30" ? i.dias > 30 && i.dias <= 60 : idade === "15" ? i.dias > 15 && i.dias <= 30 : i.dias <= 15))
    && (!q || tira([i.cliente, i.titulo, i.venda, i.montador, i.origem?.montador, ...(i.pecas || []).map((p: any) => p.desc)].join(" ")).includes(tira(q))));
  const cont = (k: string) => (d?.contagem || {})[k] ?? "…";
  const baixar = () => {
    const cab = ["O.S.", "Cliente", "Telefone", "Bairro", "Cidade", "Venda", "Montador (assistência)", "Dias na etapa", "Aberta em", "Motivo", "Peças", "O.S. de origem", "Montador de origem", "Situação da origem", "Pedido pelo 360", "Último comentário"];
    const esc = (v: any) => { const x = String(v ?? "").replace(/\r?\n/g, " ").trim(); return /[";]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lin = lista.map(i => [osN(i.titulo, i.id), i.cliente, [i.tel1, i.tel2].filter(Boolean).join(" / "), i.bairro, i.cidade, i.venda, i.montador, i.dias, br(i.aberta), MOTIVO[i.motivo] || i.motivo || "",
      (i.pecas || []).map((p: any) => (p.qtd > 1 ? p.qtd + "x " : "") + p.desc.trim()).join(" | "), i.origem ? osN(i.origem.titulo, i.origem.id) : "", i.origem?.montador || "", i.origem ? ST[i.origem.status] || i.origem.status : "",
      i.pedido360 ? br(i.pedido360.em) + " · " + (i.pedido360.montador || "") : "", i.comentario || ""]);
    const u = URL.createObjectURL(new Blob(["\ufeff" + [cab, ...lin].map(l => l.map(esc).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = u; a.download = "assistencias_" + (ST[etapa] || etapa).replace(/\s+/g, "_") + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  };
  const atual = ETAPAS.find(e => e[0] === etapa)!;
  return <section className="view active">
    <div className="view-head"><div><h2>🛠 Assistências por etapa</h2><p>Espelho do Exact: o depósito (romaneio) e a devolução continuam lá; quando muda no Exact, muda aqui. O montador de origem vê no app do 360 o que voltou para ele.</p></div></div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginBottom: 12 }}>
      {ETAPAS.map(([k, t]) => <button key={k} onClick={() => setEtapa(k)} className="card" style={{ textAlign: "left", padding: "10px 12px", cursor: "pointer", border: etapa === k ? "2px solid var(--primary)" : undefined }}>
        <div style={{ fontSize: 22, fontWeight: 900 }}>{cont(k)}</div><div style={{ fontSize: 12.5, fontWeight: 700 }}>{t}</div></button>)}
    </div>
    <div className="card" style={{ padding: "10px 14px", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
      <div style={{ flex: "1 1 100%", fontSize: 13 }}><b>{atual[1]}</b> — <span className="hint">{atual[2]}</span></div>
      <div className="field" style={{ margin: 0, flex: "1 1 220px" }}><label>Buscar</label><input value={q} onChange={e => setQ(e.target.value)} placeholder="cliente, O.S., venda, peça, montador…" /></div>
      <div className="field" style={{ margin: 0, minWidth: 190 }}><label>Montador</label><select value={mont} onChange={e => setMont(e.target.value)}><option value="">Todos</option>{montadores.map(m => <option key={m} value={m}>{m} ({itens.filter(i => (i.montador || "—") === m).length})</option>)}</select></div>
      <div className="field" style={{ margin: 0 }}><label>Há quanto tempo</label><select value={idade} onChange={e => setIdade(e.target.value)}><option value="">Todos</option><option value="0">até 15 dias</option><option value="15">16 a 30 dias</option><option value="30">31 a 60 dias</option><option value="60">mais de 60 dias</option></select></div>
      <button className="btn sm" onClick={carregar}>↻</button>
      <button className="btn sm" onClick={baixar} disabled={!lista.length}>⬇ Planilha (CSV)</button>
    </div>
    {erro && <div className="card" style={{ color: "var(--st-critico)" }}>{erro}</div>}
    {!d && !erro && <div className="card">Carregando…</div>}
    {d && <div className="card" style={{ padding: 0, overflowX: "auto" }}>
      {!lista.length ? <div className="empty" style={{ padding: 22 }}>Nenhuma assistência nesta etapa.</div> :
        <table className="ma-tab"><thead><tr><th>O.S. / cliente</th><th>Peças</th><th>Montador</th><th className="n">Dias</th><th>Origem</th></tr></thead>
          <tbody>{lista.slice(0, 400).map(i => <Fragment key={i.id}>
            <tr className="ma-lin" onClick={() => setAberto(aberto === i.id ? null : i.id)}>
              <td><b>{i.cliente}</b><div className="hint">{osN(i.titulo, i.id)} · venda {i.venda || "—"}{i.bairro ? " · " + i.bairro : ""}</div></td>
              <td style={{ maxWidth: 320 }}>{(i.pecas || []).slice(0, 2).map((p: any, k: number) => <div key={k} style={{ fontSize: 12.5 }}>{p.qtd > 1 ? p.qtd + "x " : ""}{p.desc}</div>)}{(i.pecas || []).length > 2 && <div className="hint">+{i.pecas.length - 2} peça(s)</div>}{!(i.pecas || []).length && <span className="hint">—</span>}</td>
              <td>{i.montador || "—"}</td>
              <td className="n" style={{ color: faixa(i.dias), fontWeight: 800 }}>{i.dias}</td>
              <td>{i.origem ? <><div>{osN(i.origem.titulo, i.origem.id)}</div><div className="hint">{i.origem.montador || "—"} · {ST[i.origem.status] || i.origem.status}</div></> : <span className="hint">sem origem</span>}</td>
            </tr>
            {aberto === i.id && <tr><td colSpan={5} style={{ background: "var(--bg-soft, #f8fafc)", padding: "10px 14px", fontSize: 13 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                <div><b>Cliente</b><div>{i.cliente}</div><div className="hint">{[i.tel1, i.tel2].filter(Boolean).join(" · ") || "sem telefone"}</div><div className="hint">{[i.bairro, i.cidade].filter(Boolean).join(" · ")}</div></div>
                <div><b>Assistência</b><div>Aberta em {br(i.aberta)} ({i.diasAberta} dias)</div><div>Nesta etapa há {i.dias} dias</div>{i.motivo && <div>Motivo: {MOTIVO[i.motivo] || i.motivo}</div>}{i.agendada && <div>Agendada: {new Date(i.agendada).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</div>}{i.valor != null && R.ehGestao() && <div>Valor: {fmtMoeda(Number(i.valor))}</div>}</div>
                <div><b>Peças</b>{(i.pecas || []).map((p: any, k: number) => <div key={k}>{p.qtd > 1 ? p.qtd + "x " : "• "}{p.desc}</div>)}{!(i.pecas || []).length && <div className="hint">nenhuma peça listada no Exact</div>}</div>
                <div><b>Origem</b>{i.origem ? <><div>{osN(i.origem.titulo, i.origem.id)}</div><div>Montador: {i.origem.montador || "—"}</div><div className="hint">{ST[i.origem.status] || i.origem.status}</div><div className="hint">Se o montador de assistência só entregar, devolve no Exact e volta para ele.</div></> : <div className="hint">sem O.S. de origem ligada</div>}</div>
                {i.pedido360 && <div><b>Pedido pelo app do 360</b><div>{br(i.pedido360.em)} · {i.pedido360.montador || ""}</div>{i.pedido360.pr && <div className="hint">Solicitação no Exact: {[].concat(i.pedido360.pr).join(", ")}</div>}{i.pedido360.descricao && <div className="hint">{i.pedido360.descricao}</div>}</div>}
                {i.comentario && <div><b>Último comentário no Exact</b><div className="hint">{i.comentario}</div></div>}
              </div>
              <FotosAssist i={i} />
              {etapa === "ASSEMBLE_TECHNICAL_ASSISTANCE" && (podeVinc ? <VincularAssistTec i={i} pronto={carregar} />
                : <div className="hint" style={{ marginTop: 8 }}>🔢 O número da assistência técnica é colocado pelo setor de assistência.</div>)}
              <div style={{ marginTop: 10 }}><button className="btn sm" onClick={() => setFicha(i.id)}>📋 Abrir ficha da O.S.</button>{i.origem && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setFicha(i.origem.id)}>📋 Ficha da origem</button>}</div>
            </td></tr>}
          </Fragment>)}</tbody></table>}
      {lista.length > 400 && <div className="hint" style={{ padding: 10 }}>Mostrando 400 de {lista.length}. Use os filtros ou baixe a planilha para ver todas.</div>}
    </div>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}
