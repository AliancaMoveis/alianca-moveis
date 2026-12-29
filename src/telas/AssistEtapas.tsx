import { Fragment, useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtMoeda } from "../lib/regras";
import { FichaOS } from "./MontagemAgendar";
import { FotoViewer, type Foto } from "../comp/Fotos";
import VerPromob3D from "../comp/VerPromob3D";

// Assistências por etapa — espelho do Exact (28/12/2026).
// O depósito e a devolução para o montador de origem continuam no Exact (o montador de assistência
// marca "só entreguei" e devolve; volta sozinho para o montador de origem). Aqui o 360 mostra o
// detalhe de cada etapa, a começar por "Aguardando peça": peças, motivo, há quantos dias, quem pediu,
// qual a O.S. de origem e com quem ela está.

const ETAPAS: [string, string, string][] = [
  ["ASSEMBLE_TECHNICAL_ASSISTANCE", "📥 Assistência solicitada — a tratar", "É AQUI que entra o número da assistência técnica do Tático: abra a O.S., veja o que foi solicitado, coloque o número, Incluir e Salvar. Ela vai para Aguardando peça (mesmo campo do Exact)."],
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
async function chamarAssistTec(p: { acao: "consultar" | "vincular" | "detalhe" | "garantia" | "garantia_consultar" | "rejeitar"; os?: number; numero?: string; extras?: string[]; numeros?: string[]; venda?: string; rotulo?: string; motivo?: string }) {
  const { data: req, error } = await sb.rpc("mt_assist_tec_v", { p });
  if (error) throw new Error(error.message);
  for (let i = 0; i < 50; i++) {
    await new Promise(r => setTimeout(r, 1500));
    const { data, error: e2 } = await sb.rpc("mt_assist_tec_resultado", { p_req: req });
    if (e2) throw new Error(e2.message);
    if (data) { if ((data as any).erro) throw new Error((data as any).erro); return data as any; }
  }
  throw new Error("O Exact demorou para responder. Confira em alguns minutos se a O.S. mudou de etapa.");
}
const dh = (v: string) => v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
const limpaPeca = (t: string) => String(t || "").replace(/^Item Assist[êe]ncia\s*-\s*/i, "").trim();

// Assistências da mesma venda, uma por fábrica: montar tudo junto. Mostra o que já chegou e o que falta.
// Mão de obra (R$ 49) só na principal — as abertas a mais pelo 360 vão com valor 0.
const CHEGOU = new Set(["ASSEMBLE_PENDING_SCHEDULE", "ASSEMBLE_PENDING", "ASSEMBLE_WAITING_ANALYSIS", "ASSEMBLE_APPROVED", "ASSEMBLE_FINALIZED", "ASSEMBLE_PAYMENT_APPROVED", "ASSEMBLE_SAIU"]);
function Conjunto({ c }: { c: any[] }) {
  const ok = c.filter(x => CHEGOU.has(x.status)), falta = c.filter(x => !CHEGOU.has(x.status));
  return <div style={{ background: falta.length ? "#fef2f2" : "#f0fdf4", border: "2px solid " + (falta.length ? "#f87171" : "#4ade80"), borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
    <div style={{ fontWeight: 900, fontSize: 15 }}>🧩 Montar junto: chegou {ok.length} de {c.length} {falta.length ? "· falta " + falta.length : "· tudo chegou, pode agendar"}</div>
    <div className="hint" style={{ marginBottom: 6 }}>Mesma venda, uma assistência por fábrica. A mão de obra (R$ 49) fica só na principal.</div>
    {c.map((x: any) => <div key={x.id} style={{ marginBottom: 4 }}>
      {CHEGOU.has(x.status) ? "✅" : "⏳"} <b>nº {x.assistTec}</b> · {osN(x.titulo, x.id)}{x.eu ? <span className="hint"> (esta)</span> : null} · <span className="hint">{ST[x.status] || x.status}</span>
      {(x.pecas || []).length > 0 && <div style={{ marginLeft: 22, fontSize: 12.5 }}>{x.pecas.join(" · ")}</div>}
    </div>)}
  </div>;
}

export const MOTIVOS_ASSIST = ["Peça faltando", "Peça errada", "Avaria no transporte", "Erro no frete", "Avaria na montagem", "Defeito de fábrica", "Erro de projeto / medida", "Erro de montagem", "Garantia", "Outro"];

// Motivo da assistência: escolhido pela assistência (ao colocar o número). Depois de escolhido, só a Gestão ou quem tem o
// acesso "Mudar motivo da assistência" troca — e cada troca fica no histórico. A leitura automática do Exact só sugere.
function MotivoAssist({ i, mudou }: { i: any; mudou: () => void }) {
  const { R, toast } = useApp() as any;
  const podeMudar = R.ehGestao() || R.temAcesso("assist_motivo_alterar");
  const manual = i.motivoManual; const [ed, setEd] = useState(false); const [cat, setCat] = useState(""); const [obs, setObs] = useState(""); const [ocup, setOcup] = useState(false);
  const salvar = async () => { setOcup(true); const { error } = await sb.rpc("mt_assist_motivo_definir", { p_os: i.id, p_categoria: cat, p_obs: obs }); setOcup(false);
    if (error) return toast(error.message); toast("✅ Motivo salvo"); i.motivoCat = cat; i.motivoManual = { ...(manual || {}), por: "você", em: new Date().toISOString(), hist: [...(manual?.hist || []), { em: new Date().toISOString(), por: "você", de: manual ? i.motivoCat : null, para: cat }] }; setEd(false); mudou(); };
  return <div style={{ marginBottom: 10, padding: "8px 12px", borderRadius: 10, border: "1px solid #fdba74", background: "#fff7ed" }}>
    <b>🏷 Motivo da assistência: </b>{manual ? <b style={{ color: "#9a3412" }}>{i.motivoCat}</b> : <span className="hint">ainda não escolhido{i.motivoCat && i.motivoCat !== "Sem pedido no Exact" ? " · sugestão pelo que o montador escreveu: " + i.motivoCat : ""}</span>}
    {manual && <span className="hint"> · por {manual.por || "—"} em {manual.em ? new Date(manual.em).toLocaleDateString("pt-BR") : "—"}{manual.obs ? " · " + manual.obs : ""}</span>}
    {(!manual || podeMudar) && !ed && <button className="btn ghost sm" style={{ marginLeft: 8 }} onClick={() => { setCat(manual ? i.motivoCat : ""); setEd(true); }}>{manual ? "🔐 Mudar" : "Escolher"}</button>}
    {manual && !podeMudar && <span className="hint"> · para mudar, peça para a Gestão</span>}
    {ed && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "flex-end", marginTop: 6 }}>
      <select value={cat} onChange={e => setCat(e.target.value)}><option value="">— escolha —</option>{MOTIVOS_ASSIST.map(m => <option key={m}>{m}</option>)}</select>
      <input value={obs} onChange={e => setObs(e.target.value)} placeholder={manual ? "por que está mudando (obrigatório)" : "observação (opcional)"} style={{ flex: "1 1 200px" }} />
      <button className="btn primary sm" disabled={!cat || ocup || (!!manual && obs.trim().length < 3)} onClick={salvar}>Salvar motivo</button>
      <button className="btn ghost sm" onClick={() => setEd(false)}>Cancelar</button></div>}
    {(manual?.hist || []).length > 1 && <div className="hint" style={{ marginTop: 4, fontSize: 12 }}>Histórico: {manual.hist.map((h: any) => (h.de ? h.de + " → " : "") + h.para + " (" + (h.por || "—") + ", " + new Date(h.em).toLocaleDateString("pt-BR") + (h.obs ? ": " + h.obs : "") + ")").join(" · ")}</div>}
  </div>;
}

// guarda o que o montador escreveu (peça + por quê) para filtrar por motivo e medir; o banco classifica
function textoMotivo(r: any) {
  return [r?.os, r?.origem].filter(Boolean).flatMap((b: any) => (b.pedidos || []).flatMap((p: any) => (p.itens || []).map((it: any) => [it.peca, it.motivo].filter(Boolean).join(" — "))))
    .filter(Boolean).filter((x: string, k: number, a: string[]) => a.indexOf(x) === k).join(" | ");
}
function salvarMotivo(os: number, r: any) { sb.rpc("mt_assist_motivo_salvar", { p_os: os, p_texto: textoMotivo(r) }).then(() => {}); }

// Lista pronta para copiar e colar no pedido do Tático: tudo o que foi solicitado nesta O.S., na ordem, uma peça por linha
function TextoTatico({ i, lista }: { i: any; lista: any[] }) {
  const { toast } = useApp() as any;
  const linhas = lista.map((p: any, k: number) => (k + 1) + ") " + String(p.peca || "peça não descrita").trim()
    + (p.motivo ? " — motivo: " + String(p.motivo).trim() : "") + (p.produto ? " — móvel: " + limpaPeca(p.produto) : ""));
  const texto = ["Cliente: " + (i.cliente || "—") + " | Venda: " + (i.venda || "—") + " | " + osN(i.titulo, i.id), ...linhas].join("\n");
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); toast("📋 Copiado — é só colar no Tático"); } catch { toast("Selecione o texto e copie (Ctrl+C)"); } };
  return <div style={{ marginTop: 8 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b>📝 Para colar no pedido do Tático</b>
      <button className="btn sm" onClick={copiar}>📋 Copiar tudo</button></div>
    <textarea readOnly value={texto} onFocus={e => e.currentTarget.select()} rows={Math.min(14, linhas.length + 2)}
      style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 13, marginTop: 4, background: "#fff", border: "1px solid #fcd34d", borderRadius: 8, padding: 8 }} />
  </div>;
}

// O QUE FOI SOLICITADO — lido direto do Exact (pedido de peça do montador, notas e histórico), da O.S. e da origem
function Solicitado({ i }: { i: any }) {
  const [d, setD] = useState<any>(null); const [erro, setErro] = useState(""); const [hist, setHist] = useState(false);
  useEffect(() => { chamarAssistTec({ acao: "detalhe", os: i.id }).then(r => { setD(r); salvarMotivo(i.id, r); }).catch(e => setErro(e.message)); }, [i.id]);
  if (erro) return <div className="hint" style={{ color: "var(--st-critico)" }}>Não consegui ler o pedido no Exact: {erro}</div>;
  if (!d) return <div className="hint">Lendo no Exact o que foi solicitado…</div>;
  const blocos = [d.os, d.origem].filter(Boolean);
  const pedidos = blocos.flatMap((b: any) => (b.pedidos || []).flatMap((p: any) => (p.itens || []).map((it: any) => ({ ...it, em: p.em, de: b.os === i.id ? "esta O.S." : "O.S. de origem", montador: b.montador }))));
  // tira repetidos (o mesmo pedido costuma aparecer na origem e na filha)
  const vistos = new Set<string>(); const lista = pedidos.filter((p: any) => { const k = tira(p.peca) + "|" + tira(p.motivo); if (vistos.has(k)) return false; vistos.add(k); return true; });
  const historico = blocos.flatMap((b: any) => (b.historico || []).map((h: any) => ({ ...h, de: b.os === i.id ? "esta" : "origem" }))).sort((a: any, b: any) => String(b.em).localeCompare(String(a.em)));
  return <div style={{ background: "#fffbeb", border: "2px solid #f59e0b", borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
    <div style={{ fontWeight: 900, fontSize: 15, marginBottom: 6 }}>📋 O que foi solicitado</div>
    {!lista.length && <div className="hint">O montador não registrou pedido de peça no Exact. Veja as notas abaixo.</div>}
    {lista.map((p: any, k: number) => <div key={k} style={{ background: "#fff", borderRadius: 8, padding: "8px 10px", marginBottom: 6, border: "1px solid #fde68a" }}>
      <div style={{ fontSize: 15, fontWeight: 800 }}>🔩 {p.peca || "peça não descrita"}</div>
      {p.motivo && <div style={{ fontSize: 14 }}>❓ <b>Por quê:</b> {p.motivo}</div>}
      {p.produto && <div className="hint">Móvel: {limpaPeca(p.produto)}</div>}
      <div className="hint">{p.montador ? "Pedido por " + p.montador : ""}{p.em ? " · " + dh(p.em) : ""} · {p.de}{p.fotos ? " · " + p.fotos + " foto(s)" : ""}</div>
    </div>)}
    {lista.length > 0 && <TextoTatico i={i} lista={lista} />}
    {blocos.map((b: any) => b.notas ? <div key={b.os} style={{ marginTop: 6 }}><b>📝 Notas {b.os === i.id ? "desta O.S." : "da origem"}:</b><div style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{String(b.notas).replace(/\n?(Rua|Bairro|Cidade|Estado|CEP):.*$/gim, "").trim()}</div></div> : null)}
    <div style={{ marginTop: 6, fontSize: 13 }}>👷 Montador: <b>{d.os?.montador || "—"}</b>{d.origem && d.origem.montador !== d.os?.montador ? <> · origem: <b>{d.origem.montador || "—"}</b></> : null}{d.origem?.idAssistTec ? <> · a origem já teve o nº <b>{d.origem.idAssistTec}</b></> : null}</div>
    {historico.length > 0 && <div style={{ marginTop: 6 }}><button className="jr-link btn ghost sm" onClick={() => setHist(!hist)}>{hist ? "▲ esconder histórico" : "▼ histórico (" + historico.length + ")"}</button>
      {hist && <div style={{ maxHeight: 220, overflowY: "auto", fontSize: 12.5, marginTop: 4 }}>{historico.map((h: any, k: number) => <div key={k}>{dh(h.em)} · <b>{h.quem || "—"}</b> · {h.acao}{h.de === "origem" ? <span className="hint"> (origem)</span> : null}</div>)}</div>}</div>}
  </div>;
}
const tira = (x: string) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

// Um ou mais números (fábricas diferentes): digita o número e INCLUI (pode incluir vários); SALVAR lança tudo de uma vez.
// O 1º entra nesta O.S. (vai para Aguardando peça); cada um a mais abre outra assistência no Exact (mesmo cliente e venda).
// Se ela digitar só um número e clicar em Salvar, já vai direto.
function VincularAssistTec({ i, pronto }: { i: any; pronto: () => void }) {
  const { toast } = useApp() as any;
  const [num, setNum] = useState(""); const [lista, setLista] = useState<string[]>([]); const [motivo, setMotivo] = useState("");
  const [cat, setCat] = useState<string>(i.motivoManual ? i.motivoCat : "");
  const [cons, setCons] = useState<any>(null); const [ocup, setOcup] = useState(""); const [erro, setErro] = useState("");
  const incluir = () => { const n = num.replace(/\D+/g, ""); if (!n) return; if (!lista.includes(n)) setLista(l => [...l, n]); setNum(""); setCons(null); setErro(""); };
  const todos = () => { const n = num.replace(/\D+/g, ""); return n && !lista.includes(n) ? [...lista, n] : lista; };
  const salvar = async (forcar = false) => {
    const nums = todos(); if (!nums.length) return setErro("Digite o número da assistência técnica");
    if (!cat) return setErro("Escolha o motivo da assistência antes de salvar");
    setLista(nums); setNum(""); setErro(""); setOcup("conferindo");
    try {
      const corpo = { os: i.id, numero: nums[0], extras: nums.slice(1), motivo: ("Motivo: " + cat + (motivo.trim() ? " — " + motivo.trim() : "")) };
      const c = await chamarAssistTec({ acao: "consultar", ...corpo }); setCons(c);
      const outro = (c.numeros || []).some((g: any) => g.cliente && tira(g.cliente) !== tira(i.cliente));
      if (outro && !forcar && !confirm("Algum número é de outro cliente no Tático. Salvar mesmo assim?")) { setOcup(""); return; }
      setOcup("salvando");
      const r = await chamarAssistTec({ acao: "vincular", ...corpo });
      // o motivo fica no histórico desta O.S. e das que foram abertas a mais
      for (const os of [i.id, ...(r.outros || []).filter((o: any) => o.ok && o.os).map((o: any) => o.os)]) await sb.rpc("mt_assist_motivo_definir", { p_os: os, p_categoria: cat, p_obs: motivo });
      const falhou = (r.outros || []).filter((o: any) => !o.ok);
      const semEtapa = (r.outros || []).filter((o: any) => o.ok && !o.aguardandoPeca);
      toast(falhou.length ? "⚠️ Nº " + r.numero + " salvo, mas não abriu: " + falhou.map((o: any) => o.numero + " (" + o.erro + ")").join(", ")
        : semEtapa.length ? "⚠️ Salvo. A S.A.A. do nº " + semEtapa.map((o: any) => o.numero).join(", ") + " ficou em Pendente agendamento no Exact — passe para Aguardando peças lá"
        : "✅ " + (nums.length > 1 ? nums.length + " números salvos — todas as O.S. " : "Número salvo — ") + "em Aguardando peça");
      pronto();
    } catch (e: any) { setErro(e.message); }
    setOcup("");
  };
  return <div style={{ marginTop: 10, padding: 12, border: "2px solid #2563eb", borderRadius: 10, background: "#eff6ff" }}>
    <div style={{ fontWeight: 900, fontSize: 15 }}>🔢 Número da assistência técnica (Tático)</div>
    <div className="hint" style={{ marginBottom: 8 }}>Digite o número e clique em <b>Incluir</b>. Se tiver mais de uma fábrica, inclua um número por vez. Depois clique em <b>Salvar</b>. Com um número só, pode digitar e clicar direto em Salvar.</div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <input value={num} inputMode="numeric" autoFocus onChange={e => { setNum(e.target.value.replace(/\D+/g, "")); setErro(""); }} onKeyDown={e => e.key === "Enter" && incluir()}
        placeholder="nº da assistência, ex.: 115482" style={{ maxWidth: 230, fontSize: 16, fontWeight: 700 }} />
      <button className="btn sm" disabled={!num || !!ocup} onClick={incluir}>➕ Incluir</button>
    </div>
    {lista.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
      {lista.map((n, k) => <span key={n} className="badge" style={{ background: "#fff", border: "1px solid #93c5fd", fontSize: 13, padding: "4px 8px" }}>
        {k === 0 ? "nesta O.S." : "nova O.S."} · <b>nº {n}</b> <button className="btn ghost sm" style={{ padding: "0 4px" }} disabled={!!ocup} onClick={() => { setLista(l => l.filter(x => x !== n)); setCons(null); }}>✕</button></span>)}
    </div>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      <div className="field" style={{ margin: 0 }}><label>Motivo da assistência *</label><select value={cat} disabled={!!i.motivoManual} onChange={e => { setCat(e.target.value); setErro(""); }} style={{ fontWeight: 700, borderColor: cat ? undefined : "#f97316" }}>
        <option value="">— escolha o motivo —</option>{MOTIVOS_ASSIST.map(m => <option key={m}>{m}</option>)}</select></div>
      <div className="field" style={{ margin: 0, flex: "1 1 220px" }}><label>Observação (vai como comentário no Exact, opcional)</label><input value={motivo} onChange={e => setMotivo(e.target.value)} /></div>
    </div>
    <div style={{ marginTop: 8 }}>
      <button className="btn primary" disabled={(!lista.length && !num) || !cat || !!ocup} onClick={() => salvar()}>
        {ocup === "conferindo" ? "Conferindo no Tático…" : ocup === "salvando" ? "Salvando no Exact…" : "💾 Salvar " + (todos().length > 1 ? todos().length + " números" : "")}</button>
    </div>
    {erro && <div style={{ color: "var(--st-critico)", marginTop: 6, fontWeight: 700 }}>{erro}</div>}
    {cons && <div style={{ marginTop: 8 }}>
      {(cons.numeros || []).map((g: any, k: number) => <div key={g.numero} style={{ marginBottom: 6 }}>
        <div><b>{k === 0 ? "Nesta O.S." : "Nova assistência"} · nº {g.numero}</b> · cliente no Tático: <b>{g.cliente || "—"}</b>{g.cliente && tira(g.cliente) !== tira(i.cliente) && <span style={{ color: "#b91c1c", fontWeight: 700 }}> ⚠️ diferente de {i.cliente}</span>}</div>
        {(g.pecas || []).map((p: any, j: number) => <div key={j}>• {p.nome}{p.ref ? <span className="hint"> · ref. {p.ref}</span> : null}</div>)}
      </div>)}
    </div>}
  </div>;
}

// 🚫 REJEITAR A SOLICITAÇÃO DE ASSISTÊNCIA — quando o pedido do montador não é aprovado. Faz o mesmo que o "Cancelar" do Exact
// (a O.S. sai da fila aqui e lá) e deixa o motivo nos comentários do Exact e no histórico do motivo no 360.
function RejeitarAssist({ i, pronto }: { i: any; pronto: () => void }) {
  const { toast } = useApp() as any;
  const [aberto, setAberto] = useState(false); const [motivo, setMotivo] = useState(""); const [ocup, setOcup] = useState(false); const [erro, setErro] = useState("");
  const rejeitar = async () => {
    const m = motivo.trim(); if (m.length < 5) return setErro("Descreva o motivo da rejeição");
    if (!confirm("Rejeitar a solicitação de assistência da O.S. " + i.id + "?\n\nA O.S. será cancelada no Exact e sai da lista do 360.\n\nMotivo: " + m)) return;
    setErro(""); setOcup(true);
    try { const r = await chamarAssistTec({ acao: "rejeitar", os: i.id, motivo: m });
      toast(r.comentario === false ? "✅ Rejeitada e cancelada no Exact (o comentário com o motivo não entrou lá — ficou salvo no 360)" : "✅ Solicitação rejeitada — O.S. cancelada no Exact com o motivo");
      pronto(); } catch (e: any) { setErro(e.message); }
    setOcup(false);
  };
  if (!aberto) return <button className="btn sm" style={{ marginTop: 10, borderColor: "#dc2626", color: "#b91c1c" }} onClick={() => setAberto(true)}>🚫 Rejeitar solicitação de assistência</button>;
  return <div style={{ marginTop: 10, padding: 12, border: "2px solid #dc2626", borderRadius: 10, background: "#fef2f2" }}>
    <div style={{ fontWeight: 900, fontSize: 15 }}>🚫 Rejeitar solicitação de assistência</div>
    <div className="hint" style={{ marginBottom: 6 }}>Use quando o pedido não for aprovado. A O.S. é encerrada (cancelada) aqui e no Exact, com o motivo.</div>
    <textarea value={motivo} rows={3} autoFocus onChange={e => { setMotivo(e.target.value); setErro(""); }} placeholder="Descreva o motivo da rejeição *" style={{ width: "100%" }} />
    <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
      <button className="btn sm" style={{ background: "#dc2626", color: "#fff", borderColor: "#dc2626" }} disabled={ocup || motivo.trim().length < 5} onClick={rejeitar}>{ocup ? "Rejeitando no Exact…" : "Rejeitar e encerrar a O.S."}</button>
      <button className="btn ghost sm" disabled={ocup} onClick={() => { setAberto(false); setMotivo(""); setErro(""); }}>Voltar</button>
    </div>
    {erro && <div style={{ color: "var(--st-critico)", marginTop: 6, fontWeight: 700 }}>{erro}</div>}
  </div>;
}

// Fotos no histórico da assistência: as do pedido feito pelo app do 360 e as do pedido de peça do Exact (da O.S. e da origem)
function FotosAssist({ i }: { i: any }) {
  // fotos na própria tela: as do pedido feito pelo app do 360 e as do pedido de peça do Exact (da O.S. e da origem), já carregadas;
  // tocar numa foto abre ampliada aqui mesmo (sem abrir outra página)
  const [app, setApp] = useState<Foto[]>([]); const [exa, setExa] = useState<Foto[] | null>(null);
  const [ver, setVer] = useState<{ fotos: Foto[]; ini: number } | null>(null);
  const paths: string[] = Array.isArray(i.pedido360?.fotos) ? i.pedido360.fotos : [];
  useEffect(() => { if (!paths.length) return; sb.storage.from("montagem").createSignedUrls(paths.slice(0, 40), 3600)
    .then(({ data }) => setApp((data || []).filter((d: any) => d.signedUrl).map((d: any) => ({ url: d.signedUrl, path: d.path })))); }, [i.id]);
  useEffect(() => { let vivo = true; setExa(null);
    (async () => { const todas: Foto[] = [];
      for (const os of [i.id, i.origem?.id].filter(Boolean)) {
        try { const { data, error } = await sb.functions.invoke("assist-motivo", { body: { fotos: os } }); if (!error && !data?.erro) todas.push(...(data?.fotos || [])); } catch { /* segue */ }
      }
      if (vivo) setExa(todas); })();
    return () => { vivo = false; }; }, [i.id]);
  const todas = [...app, ...(exa || [])];
  return <div style={{ marginBottom: 10 }}>
    <b>📷 Fotos {exa === null ? <span className="hint">(buscando no Exact…)</span> : <span className="hint">({todas.length})</span>}</b>
    {todas.length > 0 ? <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
      {todas.map((f, k) => <img key={k} src={f.url} alt="" onClick={() => setVer({ fotos: todas, ini: k })}
        style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 8, cursor: "zoom-in", border: "1px solid #e5e7eb" }} />)}
    </div> : exa !== null && <div className="hint">Sem fotos nesta assistência.</div>}
    {ver && <FotoViewer fotos={ver.fotos} inicio={ver.ini} onFechar={() => setVer(null)} tituloImp={"Assistência " + osN(i.titulo, i.id) + " · " + i.cliente} />}
  </div>;
}

// 🛡️ GARANTIA / PEÇA SEM O.S. — venda que não tem O.S. no Exact onde colocar o número (garantia, venda antiga, pedido feito só
// no Tático, mostruário). Abre a assistência avulsa (S.A.A.) no Exact pela mesma tela que a Mônica usa: nº da assistência técnica
// + venda de origem. Vários números = uma O.S. por número; R$ 49 só na primeira.
const TIPOS_G = ["Garantia", "Peça de venda antiga (antes do Exact)", "Pedido feito no Tático (loja / pós-venda)", "Mostruário / loja"];
function Garantia({ fechar, pronto }: { fechar: () => void; pronto: () => void }) {
  const { toast } = useApp() as any;
  const [tipo, setTipo] = useState(TIPOS_G[0]); const [venda, setVenda] = useState(""); const [nums, setNums] = useState<string[]>([""]);
  const [motivo, setMotivo] = useState(""); const [cons, setCons] = useState<any>(null); const [ja, setJa] = useState<any[] | null>(null);
  const [ocup, setOcup] = useState(""); const [erro, setErro] = useState(""); const [feito, setFeito] = useState<any>(null);
  const validos = nums.map(n => n.replace(/\D+/g, "")).filter(Boolean);
  useEffect(() => { setJa(null); const v = venda.replace(/\D+/g, ""); if (v.length < 3) return;
    const t = setTimeout(() => sb.rpc("mt_assist_venda_os", { p_venda: v }).then(({ data }) => setJa((data as any[]) || [])), 400); return () => clearTimeout(t); }, [venda]);
  const corpo = () => ({ venda: venda.replace(/\D+/g, ""), numeros: validos, motivo, rotulo: tipo.split(" (")[0] });
  const conferir = async () => { setErro(""); setCons(null); setOcup("c"); try { setCons(await chamarAssistTec({ acao: "garantia_consultar", ...corpo() } as any)); } catch (e: any) { setErro(e.message); } setOcup(""); };
  const abrir = async () => { setErro(""); setOcup("a"); try { const r = await chamarAssistTec({ acao: "garantia", ...corpo() } as any); setFeito(r);
      const ok = (r.abertas || []).filter((x: any) => x.ok).length; toast(ok ? "✅ " + ok + " assistência(s) aberta(s) no Exact" : "Não abriu no Exact"); pronto(); } catch (e: any) { setErro(e.message); } setOcup(""); };
  const abertaAssist = (ja || []).filter(x => x.status === "ASSEMBLE_TECHNICAL_ASSISTANCE");
  return <div className="card" style={{ border: "2px solid #6366f1", marginBottom: 12 }}>
    <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 15 }}>🛡️ Garantia / peça sem O.S.</b><button className="btn ghost sm" onClick={fechar}>✕</button></div>
    <div className="hint" style={{ marginBottom: 8 }}>Para quando a venda não tem O.S. no Exact onde colocar o número. Abre a assistência avulsa (S.A.A.) no Exact, como a Mônica faz, já com as peças do Tático. Se a venda tem uma assistência aberta, coloque o número nela (aba Aguardando assistência).</div>
    {feito ? <div>
      {(feito.abertas || []).map((x: any) => <div key={x.numero}>{x.ok ? "✅" : "❌"} nº {x.numero}{x.ok ? (x.os ? " → O.S. " + x.os : " aberta") : " — " + x.erro}</div>)}
      <div className="hint" style={{ marginTop: 6 }}>Aparece no 360 na próxima leitura do Exact (até 30 min), em A agendar.</div>
      <button className="btn sm" style={{ marginTop: 8 }} onClick={fechar}>Fechar</button></div> : <>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <div className="field" style={{ margin: 0 }}><label>Tipo</label><select value={tipo} onChange={e => setTipo(e.target.value)}>{TIPOS_G.map(t => <option key={t}>{t}</option>)}</select></div>
      <div className="field" style={{ margin: 0 }}><label>Venda de origem *</label><input value={venda} inputMode="numeric" onChange={e => { setVenda(e.target.value.replace(/\D+/g, "")); setCons(null); }} placeholder="nº da venda" /></div>
    </div>
    {ja && ja.length > 0 && <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: abertaAssist.length ? "#fef2f2" : "#fff7ed" }}>
      <b>{abertaAssist.length ? "⚠️ Esta venda tem assistência aberta esperando número — o certo é colocar o número nela." : "ℹ️ Esta venda já tem O.S. no Exact:"}</b>
      {ja.slice(0, 6).map((x: any) => <div key={x.os} style={{ fontSize: 12.5 }}>{osN(x.titulo, x.os)} · {ST[x.status] || x.status}{x.assistTec ? " · nº " + x.assistTec : ""}</div>)}</div>}
    {ja && ja.length === 0 && venda.length >= 3 && <div className="hint" style={{ marginTop: 6 }}>✓ Venda sem O.S. no Exact — é caso de garantia/avulsa.</div>}
    <div style={{ marginTop: 8 }}>{nums.map((n, k) => <div key={k} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
      <span style={{ width: 22, fontWeight: 800 }}>{k + 1}.</span>
      <input value={n} inputMode="numeric" onChange={e => { const v = e.target.value.replace(/\D+/g, ""); setNums(l => l.map((x, j) => j === k ? v : x)); setCons(null); }} placeholder={k ? "outro número (outra fábrica)" : "nº da assistência técnica (Tático)"} style={{ maxWidth: 260 }} />
      {k > 0 && <button className="btn ghost sm" onClick={() => { setNums(l => l.filter((_, j) => j !== k)); setCons(null); }}>✕</button>}</div>)}
      <button className="btn ghost sm" onClick={() => setNums(l => [...l, ""])}>➕ outro número</button></div>
    <div className="field" style={{ margin: "8px 0 0" }}><label>Motivo (vai na O.S. do Exact)</label><input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="ex.: porta empenada na garantia" /></div>
    <div style={{ marginTop: 8 }}><button className="btn sm" disabled={!validos.length || !venda || !!ocup} onClick={conferir}>{ocup === "c" ? "Conferindo…" : "🔎 Conferir peças"}</button></div>
    {erro && <div style={{ color: "var(--st-critico)", marginTop: 6 }}>{erro}</div>}
    {cons && <div style={{ marginTop: 8 }}>
      {(cons.numeros || []).map((g: any, k: number) => <div key={g.numero} style={{ marginBottom: 6 }}>
        <b>nº {g.numero}</b> · cliente no Tático: <b>{g.cliente || "—"}</b>{k ? <span className="hint"> · valor R$ 0 (a mão de obra fica na 1ª)</span> : <span className="hint"> · R$ 49</span>}
        {g.descricao && <div className="hint">{g.descricao}</div>}
        {(g.pecas || []).map((p: any, j: number) => <div key={j}>• {p.nome}{p.ref ? <span className="hint"> · ref. {p.ref}</span> : null}</div>)}</div>)}
      <button className="btn primary sm" disabled={!!ocup} onClick={() => { if (!abertaAssist.length || confirm("A venda tem assistência aberta esperando número. Abrir outra mesmo assim?")) abrir(); }}>
        {ocup === "a" ? "Abrindo no Exact…" : "✅ Abrir " + (validos.length > 1 ? validos.length + " assistências" : "a assistência") + " no Exact"}</button>
    </div>}</>}
  </div>;
}

export default function AssistEtapas() {
  const { R } = useApp() as any;
  const [etapa, setEtapa] = useState("ASSEMBLE_TECHNICAL_ASSISTANCE");
  const [d, setD] = useState<any>(null); const [erro, setErro] = useState("");
  const [q, setQ] = useState(""); const [mont, setMont] = useState(""); const [idade, setIdade] = useState("");
  const [de, setDe] = useState(""); const [ate, setAte] = useState(""); const [motF, setMotF] = useState(""); const [tipoF, setTipoF] = useState("");
  const [lendo, setLendo] = useState<{ feitos: number; total: number } | null>(null);
  const [aberto, setAberto] = useState<number | null>(null); const [ficha, setFicha] = useState<number | null>(null); const [ver3d, setVer3d] = useState<number | null>(null);
  const podeVinc = R.ehGestao() || R.mySetores().includes("assistencia");
  const [busca, setBusca] = useState(""); const emBusca = etapa.startsWith("BUSCA:"); const [garantia, setGarantia] = useState(false);
  const buscar = () => { const t = busca.trim(); if (t.length < 3) return; setEtapa("BUSCA:" + t); };
  const carregar = () => { setD(null); setErro(""); sb.rpc("mt_assist_etapa", { p_status: etapa }).then(({ data, error }) => error ? setErro(error.message) : setD(data)); };
  useEffect(() => { carregar(); setMont(""); }, [etapa]);
  const itens: any[] = d?.itens || [];
  const montadores = useMemo(() => Array.from(new Set(itens.map(i => i.montador || "—"))).sort(), [d]);
  const tira = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const dia = (v: string) => String(v || "").slice(0, 10);
  const tipoDe = (i: any) => i.classe === "pronta" ? "pronta" : i.classe ? "promob" : "";
  const motivoDe = (i: any) => i.motivoCat || (MOTIVO[i.motivo] ? MOTIVO[i.motivo] : "") || "";
  const motivos = useMemo(() => Array.from(new Set(itens.map(motivoDe).filter(Boolean))).sort(), [d]);
  const lista = itens.filter(i => (!mont || (i.montador || "—") === mont)
    && (!de || dia(i.aberta) >= de) && (!ate || dia(i.aberta) <= ate)
    && (!tipoF || tipoDe(i) === tipoF)
    && (!motF || (motF === "_sem" ? !motivoDe(i) : motivoDe(i) === motF))
    && (!idade || (idade === "60" ? i.dias > 60 : idade === "30" ? i.dias > 30 && i.dias <= 60 : idade === "15" ? i.dias > 15 && i.dias <= 30 : i.dias <= 15))
    && (!q || tira([i.cliente, i.titulo, i.venda, i.id, i.assistTec, i.montador, i.origem?.montador, ...(i.pecas || []).map((p: any) => p.desc)].join(" ")).includes(tira(q))));
  const cont = (k: string) => (d?.contagem || {})[k] ?? "…";
  const baixar = () => {
    const cab = ["O.S.", "Cliente", "Telefone", "Bairro", "Cidade", "Venda", "Montador (assistência)", "Dias na etapa", "Aberta em", "Tipo", "Motivo", "O que o montador escreveu", "Peças", "O.S. de origem", "Montador de origem", "Situação da origem", "Pedido pelo 360", "Último comentário"];
    const esc = (v: any) => { const x = String(v ?? "").replace(/\r?\n/g, " ").trim(); return /[";]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lin = lista.map(i => [osN(i.titulo, i.id), i.cliente, [i.tel1, i.tel2].filter(Boolean).join(" / "), i.bairro, i.cidade, i.venda, i.montador, i.dias, br(i.aberta), tipoDe(i) === "pronta" ? "Linha pronta" : tipoDe(i) ? "Promob (projetado)" : "", motivoDe(i), i.motivoTxt || "",
      (i.pecas || []).map((p: any) => (p.qtd > 1 ? p.qtd + "x " : "") + p.desc.trim()).join(" | "), i.origem ? osN(i.origem.titulo, i.origem.id) : "", i.origem?.montador || "", i.origem ? ST[i.origem.status] || i.origem.status : "",
      i.pedido360 ? br(i.pedido360.em) + " · " + (i.pedido360.montador || "") : "", i.comentario || ""]);
    const u = URL.createObjectURL(new Blob(["\ufeff" + [cab, ...lin].map(l => l.map(esc).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = u; a.download = "assistencias_" + (ST[etapa] || etapa).replace(/\s+/g, "_") + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  };
  // lê no Exact o que o montador escreveu (peça + por quê) das que ainda não têm motivo, uma de cada vez
  const lerMotivos = async () => {
    const faltam = lista.filter(i => !i.motivoCat).slice(0, 150); if (!faltam.length) return;
    setLendo({ feitos: 0, total: faltam.length });
    for (const [k, i] of faltam.entries()) {
      try { const r = await chamarAssistTec({ acao: "detalhe", os: i.id }); const { data } = await sb.rpc("mt_assist_motivo_salvar", { p_os: i.id, p_texto: textoMotivo(r) }); i.motivoCat = data; i.motivoTxt = textoMotivo(r); } catch { /* segue */ }
      setLendo({ feitos: k + 1, total: faltam.length });
    }
    setLendo(null); setD((x: any) => ({ ...x }));
  };
  const semMotivo = lista.filter(i => !i.motivoCat).length;
  const atual = ETAPAS.find(e => e[0] === etapa) || ["", "🔎 Busca: " + etapa.slice(6), "Assistências de todas as etapas — pelo nº da assistência técnica, O.S., venda, CPF, telefone ou nome."];
  return <section className="view active">
    <div className="view-head"><div><h2>🛠 Assistências por etapa</h2><p>Espelho do Exact: o depósito (romaneio) e a devolução continuam lá; quando muda no Exact, muda aqui. O montador de origem vê no app do 360 o que voltou para ele.</p></div></div>
    <div className="card" style={{ padding: "10px 14px", display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 10 }}>
      <div className="field" style={{ margin: 0, flex: 1 }}><label>🔎 Buscar assistência em todas as etapas</label>
        <input value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => e.key === "Enter" && buscar()} placeholder="nº da assistência técnica (Tático), O.S., venda, CPF, telefone ou nome" /></div>
      <button className="btn primary sm" disabled={busca.trim().length < 3} onClick={buscar}>Buscar</button>
      {emBusca && <button className="btn ghost sm" onClick={() => { setBusca(""); setEtapa("ASSEMBLE_TECHNICAL_ASSISTANCE"); }}>✕ limpar</button>}
      {podeVinc && <button className="btn sm" style={{ borderColor: "#6366f1" }} onClick={() => setGarantia(true)}>🛡️ Garantia / peça sem O.S.</button>}
    </div>
    {garantia && <Garantia fechar={() => setGarantia(false)} pronto={carregar} />}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginBottom: 12 }}>
      {ETAPAS.map(([k, t]) => <button key={k} onClick={() => setEtapa(k)} className="card" style={{ textAlign: "left", padding: "10px 12px", cursor: "pointer", border: etapa === k ? "2px solid var(--primary)" : undefined }}>
        <div style={{ fontSize: 22, fontWeight: 900 }}>{cont(k)}</div><div style={{ fontSize: 12.5, fontWeight: 700 }}>{t}</div></button>)}
    </div>
    <div className="card" style={{ padding: "10px 14px", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
      <div style={{ flex: "1 1 100%", fontSize: 13 }}><b>{atual[1]}</b> — <span className="hint">{atual[2]}</span></div>
      <div className="field" style={{ margin: 0, flex: "1 1 220px" }}><label>Buscar</label><input value={q} onChange={e => setQ(e.target.value)} placeholder="filtra só esta etapa: cliente, O.S., venda, peça…" /></div>
      <div className="field" style={{ margin: 0, minWidth: 190 }}><label>Montador</label><select value={mont} onChange={e => setMont(e.target.value)}><option value="">Todos</option>{montadores.map(m => <option key={m} value={m}>{m} ({itens.filter(i => (i.montador || "—") === m).length})</option>)}</select></div>
      <div className="field" style={{ margin: 0 }}><label>Tipo</label><select value={tipoF} onChange={e => setTipoF(e.target.value)}><option value="">Promob e linha pronta</option>
        <option value="promob">Promob (projetado) ({itens.filter(i => tipoDe(i) === "promob").length})</option><option value="pronta">Linha pronta ({itens.filter(i => tipoDe(i) === "pronta").length})</option></select></div>
      <div className="field" style={{ margin: 0, minWidth: 170 }}><label>Motivo</label><select value={motF} onChange={e => setMotF(e.target.value)}><option value="">Todos</option>
        {motivos.map(m => <option key={m} value={m}>{m} ({itens.filter(i => motivoDe(i) === m).length})</option>)}<option value="_sem">Ainda sem motivo lido ({itens.filter(i => !motivoDe(i)).length})</option></select></div>
      <div className="field" style={{ margin: 0 }}><label>Aberta de</label><input type="date" value={de} onChange={e => setDe(e.target.value)} /></div>
      <div className="field" style={{ margin: 0 }}><label>até</label><input type="date" value={ate} onChange={e => setAte(e.target.value)} /></div>
      <div className="field" style={{ margin: 0 }}><label>Há quanto tempo</label><select value={idade} onChange={e => setIdade(e.target.value)}><option value="">Todos</option><option value="0">até 15 dias</option><option value="15">16 a 30 dias</option><option value="30">31 a 60 dias</option><option value="60">mais de 60 dias</option></select></div>
      <button className="btn sm" onClick={carregar}>↻</button>
      {semMotivo > 0 && <button className="btn ghost sm" disabled={!!lendo} onClick={lerMotivos} title="Lê no Exact o que o montador escreveu e classifica o motivo">{lendo ? "Lendo motivos… " + lendo.feitos + "/" + lendo.total : "🔄 Ler motivos do Exact (" + Math.min(semMotivo, 150) + ")"}</button>}
      <button className="btn sm" onClick={baixar} disabled={!lista.length}>⬇ Planilha (CSV)</button>
    </div>
    {erro && <div className="card" style={{ color: "var(--st-critico)" }}>{erro}</div>}
    {!d && !erro && <div className="card">Carregando…</div>}
    {d && <div className="card" style={{ padding: 0, overflowX: "auto" }}>
      {!lista.length ? <div className="empty" style={{ padding: 22 }}>{q && !emBusca ? <>Nada com "{q}" nesta etapa. <button className="btn sm" onClick={() => { setBusca(q); setQ(""); setEtapa("BUSCA:" + q.trim()); }}>🔎 Procurar "{q}" em todas as etapas</button></> : "Nenhuma assistência nesta etapa."}</div> :
        <table className="ma-tab"><thead><tr><th>O.S. / cliente</th><th>Peças</th><th>Montador</th><th className="n">Dias</th><th>Origem</th></tr></thead>
          <tbody>{lista.slice(0, 400).map(i => <Fragment key={i.id}>
            <tr className="ma-lin" onClick={() => setAberto(aberto === i.id ? null : i.id)}>
              <td><b>{i.cliente}</b><div className="hint">{osN(i.titulo, i.id)} · <span title="número da O.S. no Exact">Exact {i.id}</span> · venda {i.venda || "—"}{i.bairro ? " · " + i.bairro : ""}</div>
                {(i.assistTec || emBusca) && <div style={{ fontSize: 12 }}>{i.assistTec ? <span className="badge" style={{ background: "#e0f2fe", color: "#075985" }}>nº assist. {i.assistTec}</span> : null}{emBusca && <span className="badge" style={{ marginLeft: 4 }}>{ST[i.status] || i.status}</span>}</div>}</td>
              <td style={{ maxWidth: 320 }}>{(i.pecas || []).slice(0, 2).map((p: any, k: number) => <div key={k} style={{ fontSize: 12.5 }}>{p.qtd > 1 ? p.qtd + "x " : ""}{p.desc}</div>)}{(i.pecas || []).length > 2 && <div className="hint">+{i.pecas.length - 2} peça(s)</div>}{!(i.pecas || []).length && <span className="hint">—</span>}</td>
              <td>{i.montador || "—"}<div style={{ fontSize: 11.5 }}>{tipoDe(i) && <span className="badge" style={{ background: tipoDe(i) === "pronta" ? "#f1f5f9" : "#ede9fe", color: tipoDe(i) === "pronta" ? "#334155" : "#5b21b6" }}>{tipoDe(i) === "pronta" ? "linha pronta" : "Promob"}</span>}{motivoDe(i) && <span className="badge" style={{ marginLeft: 4, background: "#fff7ed", color: "#9a3412" }}>{motivoDe(i)}</span>}</div></td>
              <td className="n" style={{ color: faixa(i.dias), fontWeight: 800 }}>{i.dias}</td>
              <td>{i.origem ? <><div>{osN(i.origem.titulo, i.origem.id)}</div><div className="hint">{i.origem.montador || "—"} · {ST[i.origem.status] || i.origem.status}</div></> : <span className="hint">sem origem</span>}</td>
            </tr>
            {aberto === i.id && <tr><td colSpan={5} style={{ background: "var(--bg-soft, #f8fafc)", padding: "10px 14px", fontSize: 13 }}>
              <Solicitado i={i} />
              <FotosAssist i={i} />
              <MotivoAssist i={i} mudou={() => setD((x: any) => ({ ...x }))} />
              {Array.isArray(i.conjunto) && i.conjunto.length > 1 && <Conjunto c={i.conjunto} />}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                <div><b>Cliente</b><div>{i.cliente}</div><div className="hint">{[i.tel1, i.tel2].filter(Boolean).join(" · ") || "sem telefone"}</div><div className="hint">{[i.bairro, i.cidade].filter(Boolean).join(" · ")}</div></div>
                <div><b>Assistência</b><div>Aberta em {br(i.aberta)} ({i.diasAberta} dias)</div><div>Nesta etapa há {i.dias} dias</div>{i.motivo && <div>Motivo: {MOTIVO[i.motivo] || i.motivo}</div>}{i.agendada && <div>Agendada: {new Date(i.agendada).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</div>}{i.valor != null && R.ehGestao() && <div>Valor: {fmtMoeda(Number(i.valor))}</div>}</div>
                <div><b>Peças</b>{(i.pecas || []).map((p: any, k: number) => <div key={k}>{p.qtd > 1 ? p.qtd + "x " : "• "}{p.desc}</div>)}{!(i.pecas || []).length && <div className="hint">nenhuma peça listada no Exact</div>}</div>
                <div><b>Origem</b>{i.origem ? <><div>{osN(i.origem.titulo, i.origem.id)}</div><div>Montador: {i.origem.montador || "—"}</div><div className="hint">{ST[i.origem.status] || i.origem.status}</div><div className="hint">Se o montador de assistência só entregar, devolve no Exact e volta para ele.</div></> : <div className="hint">sem O.S. de origem ligada</div>}</div>
                {i.pedido360 && <div><b>Pedido pelo app do 360</b><div>{br(i.pedido360.em)} · {i.pedido360.montador || ""}</div>{i.pedido360.pr && <div className="hint">Solicitação no Exact: {[].concat(i.pedido360.pr).join(", ")}</div>}{i.pedido360.descricao && <div className="hint">{i.pedido360.descricao}</div>}</div>}
                {i.comentario && <div><b>Último comentário no Exact</b><div className="hint">{i.comentario}</div></div>}
              </div>
              {(emBusca ? i.status : etapa) === "ASSEMBLE_TECHNICAL_ASSISTANCE" && (podeVinc ? <><VincularAssistTec i={i} pronto={carregar} /><RejeitarAssist i={i} pronto={carregar} /></>
                : <div className="hint" style={{ marginTop: 8 }}>🔢 O número da assistência técnica é colocado pelo setor de assistência.</div>)}
              <div style={{ marginTop: 10 }}>{["projetado", "misto"].includes(i.classe) && <button className="btn sm pri" style={{ marginRight: 8 }} onClick={() => setVer3d(i.id)}>🧊 Ver projeto em 3D</button>}<button className="btn sm" onClick={() => setFicha(i.id)}>📋 Abrir ficha da O.S.</button>{i.origem && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setFicha(i.origem.id)}>📋 Ficha da origem</button>}</div>
            </td></tr>}
          </Fragment>)}</tbody></table>}
      {lista.length > 400 && <div className="hint" style={{ padding: 10 }}>Mostrando 400 de {lista.length}. Use os filtros ou baixe a planilha para ver todas.</div>}
    </div>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
    {ver3d !== null && <VerPromob3D os={ver3d} onFechar={() => setVer3d(null)} />}
  </section>;
}
