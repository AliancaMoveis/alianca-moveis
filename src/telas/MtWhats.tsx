// 💬 WhatsApp da montagem — as conversas do número da montagem (funil MONTAGEM na Kommo) dentro do 360,
// como o Chat dos leads do marketing. As mensagens chegam pelo webhook da Kommo (lc_conversa / lc_mensagem);
// a resposta sai pelo robô de texto livre DA MONTAGEM (kommo-montagem · wa_texto), só dentro da janela de 24 h.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { FichaOS, AcaoRespostaOS } from "./MontagemAgendar";
import { interpretar, assunto } from "../lib/interpretarResposta";
import { anexarDoWhats, temArquivo } from "../comp/WhatsCliente";

const hm = (s: string) => { if (!s) return ""; const d = new Date(s); const hoje = new Date().toDateString() === d.toDateString();
  return hoje ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const tel = (t: string) => { const d = String(t || "").replace(/\D/g, "").replace(/^55/, ""); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : t; };
// situação em destaque (etiqueta colorida) — o que a equipe precisa fazer com este cliente
const SIT: Record<string, [string, string]> = { agendado: ["✅ AGENDADO", "#15803d"], aguardando: ["⏳ AGUARDANDO", "#2F86CC"], manual: ["💬 ATENDER", "#dc2626"],
  outra_data: ["🔁 NOVA DATA", "#b45309"], sem_resposta: ["📵 SEM RESPOSTA", "#6b7280"], ligar: ["📞 LIGAR", "#7c3aed"], a_agendar: ["↩ NA FILA", "#92400e"],
  cancelado: ["🚫 CANCELADA", "#6b7280"], em_obra: ["🏗 EM OBRA", "#92400e"], realizado: ["✔ MONTADO", "#486356"] };
const ETAPA: Record<string, string> = { agendado: "✅ agendada", aguardando: "⏳ aguardando cliente", manual: "✋ tratar na mão", outra_data: "🔄 pediu outra data", sem_resposta: "📵 sem resposta", a_agendar: "na fila", cancelado: "cancelada" };

function Anexo({ a }: { a: any }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let vivo = true;
    if (a?.path) sb.storage.from("lead-chat").createSignedUrl(a.path, 3600).then(({ data }) => { if (vivo) setUrl(data?.signedUrl || null); });
    return () => { vivo = false; }; }, [a?.path]);
  if (!a?.path) return null;
  if (!url) return <div style={{ fontSize: 12, opacity: .7 }}>📎 carregando…</div>;
  const m = String(a.mime || "");
  return m.startsWith("image/") ? <a href={url} target="_blank" rel="noreferrer"><img src={url} style={{ maxWidth: 240, maxHeight: 240, borderRadius: 8, display: "block", marginBottom: 4 }} /></a>
    : m.startsWith("audio/") ? <audio controls src={url} style={{ maxWidth: 260 }} />
    : m.startsWith("video/") ? <video controls src={url} style={{ maxWidth: 260, borderRadius: 8 }} />
    : <a href={url} target="_blank" rel="noreferrer">📎 {a.nome || "arquivo"}</a>;
}

/** 📋 Registro: toda mensagem que saiu pelo número da montagem, com quem mandou (login de cada uma no 360) */
function Registro({ ck }: { ck?: boolean }) {
  const { toast } = useApp() as any;
  const hoje = new Date().toISOString().slice(0, 10);
  const [de, setDe] = useState(hoje), [ate, setAte] = useState(hoje), [quem, setQuem] = useState("");
  const [l, setL] = useState<any[] | null>(null);
  const ler = async () => { setL(null); const { data, error } = await (ck ? sb.rpc("ck_wa_registro", { p_de: de, p_ate: ate }) : sb.rpc("mt_wa_registro", { p_de: de, p_ate: ate, p_quem: "" })); if (error) { toast(error.message); setL([]); } else setL((data as any[]) || []); };
  useEffect(() => { ler(); }, [de, ate]);
  const pessoas = Array.from(new Set((l || []).map(x => x.quem))).sort();
  const vis = (l || []).filter(x => !quem || x.quem === quem);
  return <div className="panel" style={{ padding: 12 }}>
    <div className="toolbar" style={{ alignItems: "center" }}>
      <label className="hint">De <input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
      <label className="hint">até <input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
      <select value={quem} onChange={e => setQuem(e.target.value)} style={{ maxWidth: 220 }}><option value="">Todas as pessoas</option>{pessoas.map(p => <option key={p}>{p}</option>)}</select>
      <span className="hint">{l === null ? "carregando…" : vis.length + " mensagem(ns)"}{!quem && l ? " · " + pessoas.map(p => p + ": " + l.filter(x => x.quem === p).length).join(" · ") : ""}</span>
    </div>
    <div style={{ maxHeight: "calc(100vh - 300px)", overflowY: "auto" }}>
      {vis.map((x, i) => <div key={i} className="cli-row" style={{ display: "block", cursor: "default" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}><b>✍ {x.quem}</b><span className="hint">{hm(x.em)} · para <b>{x.cliente}</b> {tel(x.telefone)}</span>{x.status === "falhou" && <span style={{ color: "#b91c1c" }}>❌ não enviada{x.erro ? ": " + x.erro : ""}</span>}</div>
        <div style={{ fontSize: 13, whiteSpace: "pre-wrap", marginTop: 3 }}>{x.texto || (x.tipo !== "text" ? "📎 arquivo" : "—")}</div>
      </div>)}
    </div>
  </div>;
}

const DESTINOS: [string, string][] = [["assistencia", "🛠 Assistência (O.S. de assistência)"], ["retorno_montador", "🔧 Retorno do montador"], ["vistoria", "🔎 Vistoria"],
  ["montagem", "🧰 Montagem (ainda não agendada)"], ["checklist", "📋 Checklist"], ["posvenda", "📞 Pós-venda projetados"], ["solicitacao_medida", "📏 Medidas"],
  ["entrega", "🚚 Previsão de entrega"], ["previsao_assistencia", "⏳ Previsão de assistência"], ["prazo_fabrica", "🏭 Prazo de fábrica"], ["outros", "☎ Outros (call center)"]];
/** ↪ Encaminhar: a mensagem do cliente vira solicitação no setor certo, já com os dados da O.S. / checklist dele */
function Encaminhar({ conv, texto0, fechar, pronto }: { conv: any; texto0: string; fechar: () => void; pronto: (id: string) => void }) {
  const { toast } = useApp() as any;
  const [tipo, setTipo] = useState("assistencia"), [texto, setTexto] = useState(texto0), [obs, setObs] = useState(""), [indo, setIndo] = useState(false);
  const ir = async () => {
    setIndo(true);
    try { const { data, error } = await sb.rpc("wa_encaminhar", { p_conversa: conv.id, p_tipo: tipo, p_texto: texto, p_obs: obs }); if (error) throw error; pronto(String(data)); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  return <div className="overlay on" onMouseDown={e => { if (e.target === e.currentTarget) fechar(); }}>
    <div className="modal"><div className="mh"><div className="tid">↪ Encaminhar {conv.nome || tel(conv.telefone)}</div><button className="x" onClick={fechar}>&times;</button></div>
      <div className="mb">
        <p className="hint" style={{ marginTop: 0 }}>Vira uma solicitação no setor escolhido, com o nome, CPF, venda e produto da O.S. ou do checklist deste telefone. O setor trata e responde pelo 360.</p>
        <div className="field"><label>Para onde</label><select value={tipo} onChange={e => setTipo(e.target.value)}>{DESTINOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div className="field"><label>O que o cliente pediu</label><textarea rows={4} value={texto} onChange={e => setTexto(e.target.value)} /></div>
        <div className="field"><label>Observação para o setor (opcional)</label><input value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: porta do roupeiro desalinhada, cliente pede para depois das 14h" /></div>
        <div style={{ display: "flex", gap: 8 }}><button className="btn primary" disabled={indo} onClick={ir}>{indo ? "Encaminhando…" : "↪ Encaminhar"}</button><button className="btn ghost" onClick={fechar}>Cancelar</button></div>
      </div></div></div>;
}

const DEPTO: Record<string, [string, string]> = { montagem: ["🧰 Montagem", "#7c3aed"], assistencia: ["🛠 Assistência", "#b45309"], callcenter: ["☎ Call center", "#2F86CC"], checklist: ["📋 Checklist", "#1F5E3F"] };

export function MtWhats() { return <CaixaWhats area="montagem" />; }
/** 🛠 WhatsApp da assistência — o mesmo número da montagem, só o que é de assistência */
export function AsWhats() { return <CaixaWhats area="assistencia" />; }
/** ☎ WhatsApp do call center — o mesmo número da montagem, só o que é do call center (entrega, financeiro, cancelamento…) */
export function CcWhats() { return <CaixaWhats area="callcenter" />; }
/** 💬 WhatsApp do checklist — o mesmo painel, nas conversas do número do checklist (funil Pós Venda Proj. / Checklist).
 *  A resposta sai pelo robô "360 mensagem livre", que responde no chat do próprio lead (número do checklist). */
export function CkWhats() { return <CaixaWhats area="checklist" />; }

// situação do checklist (etapa da tratativa)
const SIT_CK: Record<string, [string, string]> = { agendado: ["✅ AGENDADO", "#15803d"], aguardando: ["⏳ AGUARDANDO", "#2F86CC"], em_obras: ["🏗 EM OBRAS", "#92400e"],
  realizado: ["✔ REALIZADO", "#486356"], desistiu: ["🚫 DESISTIU", "#6b7280"], sem_retorno: ["📵 SEM RETORNO", "#6b7280"], sem_resposta: ["📵 SEM RESPOSTA", "#6b7280"],
  a_contatar: ["📞 CONTATAR", "#7c3aed"], outra_data: ["🔁 NOVA DATA", "#b45309"], espera: ["⏸ ESPERA", "#6b7280"] };
type Acao = { sit?: [string, string]; quando?: string; acao: string; chave: string; cor: string; resumo?: string };
const ACOES: [string, string, string][] = [["atender", "💬 Atender", "#dc2626"], ["confirmar", "✅ Confirmar data", "#15803d"], ["nova_data", "📅 Nova data", "#b45309"],
  ["obra", "🏗 Em obra", "#92400e"], ["assistencia", "🛠 Assistência", "#c23b3b"], ["callcenter", "☎ Call center", "#2F86CC"], ["aguardando", "⏳ Aguardando cliente", "#64748b"], ["ok", "✔ Sem pendência", "#94a3b8"]];
const dm = (d?: string) => d ? d.split("-").reverse().slice(0, 2).join("/") : "";

/** o que fazer com esta conversa: situação + leitura da última mensagem do cliente */
function acaoDe(c: any, ck: boolean): Acao {
  const naoLida = c.nao_lidas > 0 && c.ultima_dir === "in";
  const txt = c.ultima_dir === "in" ? String(c.ultima_texto || "") : "";
  if (ck) {
    const k = (c.cks || [])[0];
    const sit = k?.etapa ? SIT_CK[k.etapa] || [String(k.etapa).toUpperCase(), "#64748b"] as [string, string] : undefined;
    const quando = k?.agendadoPara ? dm(String(k.agendadoPara).slice(0, 10)) + (k.projetista ? " · " + k.projetista : "") : "";
    if (txt && naoLida) {
      const p = interpretar(txt, new Date(), k?.agendadoPara ? String(k.agendadoPara).slice(0, 10) : null);
      if (p.tipo === "aceitou") return { sit, quando, acao: "✅ Cliente aceitou — confirmar na ficha do checklist", chave: "confirmar", cor: "#15803d", resumo: p.resumo };
      if (p.tipo === "outra_data") return { sit, quando, acao: "📅 Remarcar na ficha — " + p.resumo.replace(/^🔁 Quer outra data · ?/, ""), chave: "nova_data", cor: "#b45309", resumo: p.resumo };
      if (p.tipo === "obra") return { sit, quando, acao: "🏗 Marcar em obras na ficha", chave: "obra", cor: "#92400e", resumo: p.resumo };
      if (p.tipo === "nao_precisa") return { sit, quando, acao: "🚫 Conferir: diz que não precisa", chave: "atender", cor: "#dc2626", resumo: p.resumo };
      return { sit, quando, acao: "💬 Ler e responder", chave: "atender", cor: "#dc2626" };
    }
    if (!k) return { acao: "🔎 Sem checklist com este telefone — conferir", chave: naoLida ? "atender" : "ok", cor: "#64748b" };
    if (k.etapa === "aguardando") return { sit, quando, acao: "⏳ Esperar o cliente responder", chave: "aguardando", cor: "#64748b" };
    if (["a_contatar", "sem_retorno", "sem_resposta", "outra_data"].includes(k.etapa)) return { sit, quando, acao: "📞 Entrar em contato e agendar", chave: "nova_data", cor: "#b45309" };
    return { sit, quando, acao: "Nada pendente", chave: "ok", cor: "#94a3b8" };
  }
  // número da montagem
  const oss = (c.oss || []) as any[];
  const o = oss.find(x => ["manual", "outra_data", "aguardando", "ligar", "sem_resposta"].includes(x.etapa)) || oss[0];
  const sit = o?.etapa ? SIT[o.etapa] : o ? (o.tipo === "assistencia" ? ["🛠 ASSISTÊNCIA", "#c23b3b"] as [string, string] : o.indisponivel ? ["🏗 INDISPONÍVEL", "#92400e"] as [string, string] : ["↩ NA FILA", "#92400e"] as [string, string]) : undefined;
  const quando = o?.dias?.[0] && ["agendado", "aguardando", "manual"].includes(o.etapa) ? dm(o.dias[0]) + (o.hora ? " " + o.hora : "") + (o.montador ? " · " + o.montador : "") : "";
  const as = txt ? assunto(txt) : null;
  if (c.depto === "assistencia") return { sit, quando, acao: naoLida ? "🛠 Cliente da assistência escreveu — ler e responder" : "🛠 Assistência — acompanhar a O.S. / ticket", chave: "assistencia", cor: "#c23b3b" };
  if (c.depto === "callcenter") return { sit, quando, acao: naoLida ? "☎ Cliente do call center escreveu — ler e responder" : "☎ Call center — acompanhar o ticket", chave: "callcenter", cor: "#2F86CC" };
  // na montagem, mas falando de defeito / peça: sugere encaminhar
  if (as === "assistencia" && naoLida) return { sit, quando, acao: "🛠 Fala de defeito / peça — ler e, se for, ↪ encaminhar para a assistência", chave: "atender", cor: "#dc2626" };
  if (txt && (naoLida || ["manual", "outra_data"].includes(o?.etapa))) {
    const p = interpretar(txt, new Date(), o?.dias?.[0] || null);
    if (p.tipo === "aceitou" && o?.etapa === "manual") return { sit, quando, acao: "✅ Aceitou escrevendo — confirmar a data e mandar a confirmação", chave: "confirmar", cor: "#15803d", resumo: p.resumo };
    if (p.tipo === "outra_data") return { sit, quando, acao: "📅 Oferecer nova data — " + p.resumo.replace(/^🔁 Quer outra data · ?/, ""), chave: "nova_data", cor: "#b45309", resumo: p.resumo };
    if (p.tipo === "obra") return { sit, quando, acao: "🏗 Local não está pronto — mandar para Em obra / acompanhar", chave: "obra", cor: "#92400e", resumo: p.resumo };
    if (p.tipo === "nao_precisa") return { sit, quando, acao: "🚫 Diz que não precisa — conferir e marcar", chave: "atender", cor: "#dc2626", resumo: p.resumo };
    if (o?.etapa === "agendado" && p.tipo === "aceitou") return { sit, quando, acao: "✔ Já está agendado — só agradecer", chave: "ok", cor: "#94a3b8", resumo: p.resumo };
    return { sit, quando, acao: o?.etapa === "agendado" ? "👀 Escreveu depois de agendado — ler" : "💬 Ler e responder", chave: "atender", cor: "#dc2626" };
  }
  if (o?.etapa === "outra_data") return { sit, quando, acao: "📅 Oferecer nova data", chave: "nova_data", cor: "#b45309" };
  if (o?.etapa === "aguardando") return { sit, quando, acao: "⏳ Esperar o cliente responder", chave: "aguardando", cor: "#64748b" };
  if (!o) return { acao: naoLida ? "🔎 Sem O.S. com este telefone — ler e encaminhar" : "Sem O.S. com este telefone", chave: naoLida ? "atender" : "ok", cor: "#64748b" };
  return { sit, quando, acao: "Nada pendente", chave: "ok", cor: "#94a3b8" };
}

const TITULO: Record<string, [string, string]> = { montagem: ["🧰 WhatsApp da montagem", "As conversas do número da montagem (3316-9063) que são de agendamento de montagem."],
  assistencia: ["🛠 WhatsApp da assistência", "O mesmo número da montagem (3316-9063) — só as conversas de assistência (defeito, peça, retorno, garantia)."],
  callcenter: ["☎ WhatsApp do call center", "O mesmo número da montagem (3316-9063) — só o que é do call center (entrega, financeiro, cancelamento, reembolso)."],
  checklist: ["📋 WhatsApp do checklist", "As conversas do número do checklist (funil Pós Venda Proj. / Checklist)."] };

function CaixaWhats({ area }: { area: "montagem" | "assistencia" | "callcenter" | "checklist" }) {
  const ck = area === "checklist";
  const { toast, R, abrirDetalhe } = useApp() as any;
  const [aba, setAba] = useState<"conversas" | "registro">("conversas");
  const [ficha, setFicha] = useState<number | null>(null);
  const [enc, setEnc] = useState<string | null>(null);   // texto para encaminhar
  const [lista, setLista] = useState<any[] | null>(null);
  const [busca, setBusca] = useState("");
  const [fin, setFin] = useState(false);   // ver as conversas finalizadas
  const [filtro, setFiltro] = useState<"" | "nao_lidas" | "abertas">("");
  const [sel, setSel] = useState<string>("");
  const [msgs, setMsgs] = useState<any[]>([]);
  const [texto, setTexto] = useState("");
  const [indo, setIndo] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const arq = useRef<HTMLInputElement>(null);

  const lerLista = async () => {
    const { data, error } = await sb.rpc(ck ? "ck_wa_lista" : "mt_wa_lista", { p_busca: busca.trim(), p_finalizadas: fin });
    if (error) { toast(error.message); setLista([]); return; }
    setLista((data as any[]) || []);
  };
  useEffect(() => { lerLista(); const t = setInterval(() => { if (!document.hidden) lerLista(); }, 15000); return () => clearInterval(t); }, [busca, fin]);
  const lerMsgs = async (id = sel) => {
    if (!id) return;
    const { data, error } = await sb.rpc(ck ? "ck_wa_msgs" : "mt_wa_msgs", { p_id: id });
    if (error) { toast(error.message); return; }
    setMsgs(m => { const n = (data as any[]) || []; return JSON.stringify(n.map(x => [x.id, x.status])) === JSON.stringify(m.map(x => [x.id, x.status])) ? m : n; });
  };
  useEffect(() => { setMsgs([]); lerMsgs(sel); const t = setInterval(() => { if (!document.hidden) lerMsgs(sel); }, 4000); return () => clearInterval(t); }, [sel]);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  const conv = (lista || []).find(c => c.id === sel);
  // departamento: cada setor vê o que é dele + o que ainda não tem dono (dá para ver todas)
  const [dep, setDep] = useState<string>(ck ? "todas" : area);
  const [acaoF, setAcaoF] = useState("");
  // conversa ainda sem setor aparece em todas as abas (marcada "SEM SETOR") até alguém assumir
  const passaDep = (c: any) => ck || dep === "todas" ? true : dep === "sem" ? !c.depto : (c.depto === dep || !c.depto);
  const comAcao = useMemo(() => (lista || []).map(c => ({ ...c, _a: acaoDe(c, ck) })), [lista, ck]);
  const doDep = comAcao.filter(passaDep);
  const vis = useMemo(() => doDep.filter(c => (!acaoF || c._a.chave === acaoF) && (filtro === "nao_lidas" ? c.nao_lidas > 0 : filtro === "abertas" ? c.janela : true)), [comAcao, filtro, dep, acaoF]);
  const nDep = (k: string) => (lista || []).filter(c => k === "sem" ? !c.depto : c.depto === k).length;
  // ✅ finalizar: a conversa sai da lista de atendimento; se o cliente escrever de novo, ela volta sozinha
  const finalizar = async (sim: boolean) => {
    if (sim && !confirm("Finalizar esta conversa? Ela sai da lista. Se o cliente escrever de novo, ela volta sozinha.")) return;
    const { error } = await sb.rpc("wa_finalizar", { p_conversa: sel, p_finalizar: sim });
    if (error) { toast(error.message); return; }
    toast(sim ? "✅ Conversa finalizada" : "↩ Conversa reaberta"); setSel(""); lerLista();
  };
  const marcarDep = async (d: string) => { const { error } = await sb.rpc("wa_depto", { p_conversa: sel, p_depto: d }); if (error) toast(error.message); else { await lerMsgs(); lerLista(); } };
  const nNao = doDep.filter(c => c.nao_lidas > 0).length;
  // 📎 o que o cliente mandou e ainda não foi para nenhum ticket — alguém decide para onde vai
  const pendArq = ck ? [] : msgs.filter(m => temArquivo(m) && !m.anexadoA);
  const f8 = (t: any) => String(t || "").replace(/\D/g, "").slice(-8);
  const ticketsAbertos = !conv ? [] : (R?.state?.chamados || []).filter((ch: any) => ch.status !== "concluida" && f8(conv.telefone).length === 8 && String(ch.telefone || "").split("/").some((t: string) => f8(t) === f8(conv.telefone)))
    .sort((a: any, b: any) => (a.id === conv.chamado_id ? -1 : 0) - (b.id === conv.chamado_id ? -1 : 0) || +new Date(b.criadoEm) - +new Date(a.criadoEm)).slice(0, 4);
  const [anexando, setAnexando] = useState(false);
  const anexarEm = async (chId: string) => { setAnexando(true);
    try { const r = await anexarDoWhats(chId, pendArq); toast(`📎 ${r.ok} arquivo(s) anexado(s) ao ${chId}` + (r.pulados ? ` · ${r.pulados} áudio(s) ficaram só aqui` : "")); await lerMsgs(); }
    catch (e: any) { toast(e.message); } finally { setAnexando(false); } };
  const naoAnexar = async () => { const { error } = await sb.rpc("wa_msg_anexado", { p_msgs: pendArq.map(m => m.id), p_chamado: "nao" }); if (error) toast(error.message); else lerMsgs(); };
  const nDepN = (k: string) => (lista || []).filter(c => k === "todas" ? true : k === "sem" ? !c.depto : (c.depto === k || !c.depto));

  const enviar = async (t: string) => {
    if (!sel || !t.trim()) return;
    setIndo(true);
    try {
      if (ck) {
        const { data, error } = await sb.functions.invoke("chat-leads-enviar", { body: { conversa_id: sel, tipo: "text", texto: t.trim() } });
        const erro = (data as any)?.erro || (error ? ((await (error as any).context?.json?.().catch(() => null))?.erro || error.message) : "");
        if (erro) throw new Error(erro);
      } else {
        const { error } = await sb.rpc("mt_wa_enviar", { p_id: sel, p_texto: t.trim() });
        if (error) throw error;
      }
      setTexto(""); await lerMsgs(); lerLista();
    } catch (e: any) { toast(e.message || "Não consegui enviar"); }
    finally { setIndo(false); }
  };
  const anexar = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) { toast("Arquivo grande demais (máximo 30 MB)"); return; }
    setIndo(true);
    try {
      const limpo = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80) || "arquivo";
      const path = `wa_enviados/mt_${sel}/${Date.now()}_${limpo}`;
      const up = await sb.storage.from("anexos").upload(path, f, { contentType: f.type || undefined, upsert: false });
      if (up.error) throw new Error("Não consegui subir o arquivo: " + up.error.message);
      const { data } = await sb.storage.from("anexos").createSignedUrl(path, 30 * 24 * 3600);
      if (!data?.signedUrl) throw new Error("Não consegui gerar o link do arquivo");
      setIndo(false);
      await enviar((texto.trim() ? texto.trim() + "\n\n" : "") + `📎 ${f.name}:\n${data.signedUrl}\n\n(Abra o link para ver ou baixar. O link vale 30 dias.)`);
    } catch (e: any) { toast(e.message); setIndo(false); }
    finally { if (arq.current) arq.current.value = ""; }
  };

  return <section className="view active">
    <div className="view-head"><div><h2>{TITULO[area][0]}</h2>
      <p className="hint">{TITULO[area][1]} O 360 separa sozinho pelo assunto e pela O.S. do cliente (dá para mudar na conversa). Responda por aqui dentro de 24 h da última mensagem do cliente; depois disso só vale modelo aprovado{ck ? " (pela ficha do checklist)." : " (Reservar e enviar / Iniciar conversa)."}
        Cada mensagem fica registrada com o login de quem mandou.</p></div></div>
    <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
      <button className={"btn sm" + (aba === "conversas" ? " primary" : "")} onClick={() => setAba("conversas")}>💬 Conversas</button>
      <button className={"btn sm" + (aba === "registro" ? " primary" : "")} onClick={() => setAba("registro")}>📋 Quem falou com o cliente</button>
      <span style={{ flex: 1 }} />
      <span className="pill" title="As mensagens que você mandar ficam registradas com este nome">👤 Respondendo como <b>{R?.me?.()?.nome || "—"}</b></span>
    </div>
    {aba === "conversas" && !ck && <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
      {([["montagem", "🧰 Montagem", "#7c3aed"], ["assistencia", "🛠 Assistência", "#c23b3b"], ["callcenter", "☎ Call center", "#2F86CC"], ["todas", "Todas", "#486356"]] as [string, string, string][]).map(([k, t, c]) => {
        const l = nDepN(k); const nl = l.filter(x => x.nao_lidas > 0).length;
        return <button key={k} onClick={() => { setDep(k); setAcaoF(""); }} style={{ padding: "8px 16px", borderRadius: 12, border: "2px solid " + c, background: dep === k ? c : "#fff", color: dep === k ? "#fff" : c, fontWeight: 900, fontSize: 15, cursor: "pointer" }}>
          {t} <span style={{ opacity: .85, fontWeight: 700 }}>{l.length}</span>{nl > 0 && <span style={{ marginLeft: 6, background: dep === k ? "#fff" : "#1AA06D", color: dep === k ? c : "#fff", borderRadius: 999, padding: "0 7px", fontSize: 12 }}>{nl} não lidas</span>}</button>; })}
    </div>}
    {aba === "conversas" && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 6, marginBottom: 10 }}>
      {ACOES.map(([k, t, c]) => { const n = doDep.filter(x => x._a.chave === k).length; const nl = doDep.filter(x => x._a.chave === k && x.nao_lidas > 0).length;
        return <button key={k} onClick={() => setAcaoF(acaoF === k ? "" : k)} style={{ textAlign: "left", padding: "6px 10px", borderRadius: 10, border: "2px solid " + c, background: acaoF === k ? c : "#fff", color: acaoF === k ? "#fff" : c, cursor: "pointer", opacity: n ? 1 : .5 }}>
          <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.1 }}>{n}</div><div style={{ fontWeight: 800, fontSize: 12 }}>{t}</div>{nl > 0 && <div style={{ fontSize: 10.5 }}>{nl} não lida{nl > 1 ? "s" : ""}</div>}</button>; })}
    </div>}
    {aba === "registro" ? <Registro ck={ck} /> : <div style={{ display: "grid", gridTemplateColumns: "minmax(380px, 470px) 1fr", gap: 12, height: "calc(100vh - 210px)", minHeight: 460 }}>
      <div className="panel" style={{ padding: 8, display: "flex", flexDirection: "column", minHeight: 0 }}>
        <input placeholder="Nome ou telefone" value={busca} onChange={e => setBusca(e.target.value)} style={{ marginBottom: 6 }} />
        <div className="chips" style={{ marginBottom: 6 }}>
          <button className={"chip" + (filtro === "" ? " on" : "")} onClick={() => setFiltro("")}>Todas</button>
          <button className={"chip" + (filtro === "nao_lidas" ? " on" : "")} onClick={() => setFiltro("nao_lidas")}>Não lidas{nNao ? " (" + nNao + ")" : ""}</button>
          <button className={"chip" + (filtro === "abertas" ? " on" : "")} onClick={() => setFiltro("abertas")}>Janela aberta</button>
          <button className={"chip" + (fin ? " on" : "")} onClick={() => { setFin(!fin); setSel(""); setLista(null); }} title="Conversas que alguém finalizou">✅ Finalizadas</button>
        </div>
        {fin && <div className="hint" style={{ marginBottom: 6 }}>Mostrando as conversas finalizadas. Se o cliente escrever de novo, a conversa volta para a lista normal.</div>}

        <div style={{ overflowY: "auto", flex: 1 }}>
          {lista === null ? <div className="hint">Carregando…</div> : !vis.length ? <div className="hint">Nenhuma conversa.</div>
            : vis.map(c => <div key={c.id} onClick={() => setSel(c.id)} style={{ padding: "8px 8px", borderRadius: 8, cursor: "pointer", background: c.id === sel ? "var(--st-concluida-bg)" : undefined, borderBottom: "1px solid var(--line-soft)" }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nome || tel(c.telefone)}</b>
                <small style={{ color: "var(--ink-faint)" }}>{hm(c.ultima_em)}</small>
                {c.nao_lidas > 0 && <span className="pill" style={{ background: "#1AA06D", color: "#fff" }}>{c.nao_lidas}</span>}
              </div>
              {(() => { const a = c._a as Acao; return <>
                <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "4px 0", flexWrap: "wrap" }}>
                  {!ck && !c.depto && <span style={{ fontSize: 11, fontWeight: 900, padding: "2px 8px", borderRadius: 999, border: "1.5px dashed #64748b", color: "#475569" }} title="Ainda sem setor — escolha o assunto na conversa">❔ SEM SETOR</span>}
                  {a.sit && <span style={{ fontSize: 12.5, fontWeight: 900, padding: "3px 10px", borderRadius: 999, color: "#fff", background: a.sit[1], whiteSpace: "nowrap" }}>{a.sit[0]}</span>}
                  {a.quando && <span style={{ fontSize: 12, fontWeight: 800, color: a.sit?.[1] || "#486356" }}>{a.quando}</span>}
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 900, color: a.cor, padding: "3px 8px", borderRadius: 8, background: a.chave === "ok" ? "transparent" : a.cor + "14", borderLeft: a.chave === "ok" ? undefined : "3px solid " + a.cor }}>👉 {a.acao}</div>
              </>; })()}
              <div style={{ fontSize: 12, color: "var(--ink-soft)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.ultima_dir === "out" ? "↪ " : ""}{c.ultima_texto || "—"}</div>
              <div style={{ fontSize: 11, marginTop: 2 }}>{c.depto && <span style={{ fontWeight: 800, color: DEPTO[c.depto]?.[1], marginRight: 6 }}>{DEPTO[c.depto]?.[0] || c.depto}</span>}{c.janela ? <span style={{ color: "#1AA06D" }}>● janela aberta</span> : <span style={{ color: "#E07A1F" }}>● janela fechada</span>}
                {(c.cks || []).slice(0, 1).map((k: any) => <span key={k.id} onClick={e => { e.stopPropagation(); abrirDetalhe?.(k.id); }} title="Abrir a ficha do checklist" style={{ marginLeft: 6, color: "#2F86CC", cursor: "pointer", textDecoration: "underline" }}>{k.pedido || k.id}{k.etapa ? " · " + k.etapa.replace("_", " ") : ""}</span>)}
                {(c.oss || []).slice(0, 2).map((o: any) => <span key={o.id} onClick={e => { e.stopPropagation(); setFicha(Number(o.id)); }} title="Abrir a O.S." style={{ marginLeft: 6, color: "#2F86CC", cursor: "pointer", textDecoration: "underline" }}>O.S. {o.os}{o.etapa ? " · " + (ETAPA[o.etapa] || o.etapa) : ""}</span>)}</div>
            </div>)}
        </div>
      </div>

      <div className="panel" style={{ padding: 0, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
        {!conv ? <div className="empty" style={{ margin: "auto" }}>Escolha uma conversa</div> : <>
          <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--line)" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><b>{conv.nome || tel(conv.telefone)}</b> <small style={{ color: "var(--ink-faint)" }}>{tel(conv.telefone)}</small>
              <span style={{ flex: 1 }} />
              <select value={conv.depto || ""} onChange={e => marcarDep(e.target.value)} title="De qual setor é este assunto" style={{ maxWidth: 170, fontWeight: 700, color: DEPTO[conv.depto]?.[1] }}>
                <option value="">🏷 Assunto: sem departamento</option>{Object.entries(DEPTO).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select>
              <button className="btn sm" title="O cliente pediu assistência, retorno, medida…? Abre a solicitação no setor certo" onClick={() => setEnc(msgs.filter(m => m.dir === "in" && m.texto).slice(-3).map(m => m.texto).join("\n"))}>↪ Encaminhar para setor</button>
              {conv.finalizada_em && fin ? <button className="btn sm" onClick={() => finalizar(false)} title={"Finalizada por " + (conv.finalizada_por || "—")}>↩ Reabrir</button>
                : <button className="btn sm" style={{ background: "#15803d", color: "#fff", borderColor: "#15803d" }} onClick={() => finalizar(true)} title="Tira a conversa da lista. Se o cliente escrever de novo, ela volta.">✅ Finalizar conversa</button>}</div>
            {(conv.oss || []).length > 0 && <div style={{ fontSize: 12, marginTop: 3 }}>{conv.oss.map((o: any) => <span key={o.id} className="pill" onClick={() => setFicha(Number(o.id))} title="Abrir a O.S. — agendar, remarcar, finalizar" style={{ marginRight: 6, cursor: "pointer", textDecoration: "underline" }}>📂 O.S. {o.os}{o.etapa ? " · " + (ETAPA[o.etapa] || o.etapa) : ""}{o.dias?.[0] ? " · " + o.dias[0].split("-").reverse().slice(0, 2).join("/") : ""}</span>)}</div>}
            {(conv.oss || []).filter((o: any) => ["manual", "outra_data"].includes(o.etapa)).slice(0, 2).map((o: any) => <AcaoRespostaOS key={o.id} os={Number(o.id)} />)}
          </div>
          {ck ? ((conv.cks || []).length > 0 ? <div style={{ fontSize: 12, padding: "4px 14px" }}>{conv.cks.map((k: any) => <span key={k.id} className="pill" onClick={() => abrirDetalhe?.(k.id)} title="Abrir a ficha do checklist — agendar, remarcar, registrar" style={{ marginRight: 6, cursor: "pointer", textDecoration: "underline" }}>📂 {k.id}{k.pedido ? " · venda " + k.pedido : ""}{k.etapa ? " · " + k.etapa.replace("_", " ") : ""}{k.agendadoPara ? " · " + String(k.agendadoPara).slice(8, 10) + "/" + String(k.agendadoPara).slice(5, 7) + (k.projetista ? " " + k.projetista : "") : ""}</span>)}</div>
              : <div className="hint" style={{ padding: "4px 14px" }}>Não achei checklist com o telefone deste cliente.</div>)
            : !(conv.oss || []).length && <div className="hint" style={{ padding: "4px 14px" }}>Não achei O.S. com o telefone deste cliente — busque em Montagem › Buscar cliente.</div>}
          {pendArq.length > 0 && <div style={{ padding: "8px 14px", background: "#FFF6D6", borderBottom: "1px solid var(--line)", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <b>📎 O cliente mandou {pendArq.length} arquivo{pendArq.length > 1 ? "s" : ""} que ainda não {pendArq.length > 1 ? "estão" : "está"} em nenhum ticket.</b>
            {ticketsAbertos.map((ch: any) => <button key={ch.id} className="btn sm primary" disabled={anexando} onClick={() => anexarEm(ch.id)} title={ch.motivo ? String(ch.motivo).slice(0, 200) : ""}>
              Anexar ao {ch.id} · {R?.tipoNome?.(ch.tipo) || ch.tipo}{ch.setorDestino ? " · " + (R?.setorNome?.(ch.setorDestino) || ch.setorDestino) : ""}</button>)}
            {!ticketsAbertos.length && <span className="hint">Nenhum ticket aberto deste cliente — use “↪ Encaminhar para setor” (os arquivos vão junto) ou</span>}
            <button className="btn sm ghost" disabled={anexando} onClick={naoAnexar}>Não anexar</button>
          </div>}
          <div style={{ flex: 1, overflowY: "auto", padding: 12, background: "#EFEAE2" }}>
            {msgs.map(m => m.dir === "sys" ? <div key={m.id} style={{ textAlign: "center", fontSize: 12, color: "#486356", margin: "6px 0" }}><span style={{ background: "#FFF6D6", borderRadius: 8, padding: "3px 10px" }}>{m.texto} · {hm(m.em)}</span></div>
              : <div key={m.id} style={{ display: "flex", justifyContent: m.dir === "out" ? "flex-end" : "flex-start", marginBottom: 6 }}>
              <div style={{ maxWidth: "75%", background: m.dir === "out" ? "#D9FDD3" : "#fff", borderRadius: 10, padding: "6px 9px", boxShadow: "0 1px 1px rgba(0,0,0,.08)", whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 14 }}>
                {m.anexo && <Anexo a={m.anexo} />}
                {temArquivo(m) && m.anexadoA && <div style={{ fontSize: 11, fontWeight: 800, color: m.anexadoA === "nao" ? "#6b7280" : "#1F5E3F" }}>{m.anexadoA === "nao" ? "não anexado a ticket" : "📎 está no " + m.anexadoA}</div>}
                {m.texto}
                {m.dir === "in" && m.texto && <button className="lnk" style={{ display: "block", fontSize: 11, color: "#2F86CC", background: "none", border: 0, padding: 0, marginTop: 2, cursor: "pointer" }} onClick={() => setEnc(m.texto)}>↪ encaminhar esta mensagem</button>}
                <div style={{ fontSize: 10.5, color: "#667781", textAlign: "right", marginTop: 2 }}>
                  {m.dir === "out" ? <b style={{ color: "#1F5E3F" }}>✍ {m.autor || "Kommo / automático"}</b> : null}{m.dir === "out" ? " · " : ""}{hm(m.em)}{m.status === "enviando" ? " · enviando…" : m.status === "falhou" ? " · ❌ " + (m.erro || "falhou") : ""}</div>
              </div>
            </div>)}
            <div ref={fim} />
          </div>
          {conv.janela ? <div style={{ borderTop: "1px solid var(--line)", padding: 10, display: "flex", gap: 8, alignItems: "flex-end", background: "#fff" }}>
            <input ref={arq} type="file" hidden onChange={e => { const f = e.target.files?.[0]; if (f) anexar(f); }} />
            <button className="btn" disabled={indo} title="Anexar foto, PDF ou arquivo (vai como link)" onClick={() => arq.current?.click()}>📎</button>
            <textarea rows={2} value={texto} disabled={indo} onChange={e => setTexto(e.target.value)} placeholder="Escreva para o cliente… (Enter envia, Shift+Enter quebra linha)"
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(texto); } }}
              style={{ flex: 1, resize: "none", border: "1px solid #D5D2C9", borderRadius: 12, padding: "8px 10px", font: "14px Inter,system-ui,sans-serif" }} />
            <button className="btn primary" disabled={indo || !texto.trim()} onClick={() => enviar(texto)}>{indo ? "Enviando…" : "Enviar"}</button>
          </div>
            : <div style={{ borderTop: "1px solid var(--line)", padding: 10, fontSize: 12.5, color: "#486356", background: "#fff" }}>
              Janela de 24 h fechada{conv.ultima_entrada_em ? ` — o cliente escreveu por último em ${hm(conv.ultima_entrada_em)}` : ""}.
              {ck ? <> Para falar com ele, abra a ficha do checklist (acima) e mande o modelo aprovado de data ou de retorno — quando ele responder, dá para escrever livre aqui.</> : <> Para abrir a janela, mande o modelo aprovado — quando ele responder, dá para escrever livre:
              <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <button className="btn sm" disabled={indo} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}
                  onClick={async () => { setIndo(true); try { const { error } = await sb.rpc("mt_wa_abrir", { p_id: sel }); if (error) throw error;
                    toast("📨 Enviado: \"Podemos dar continuidade na conversa?\" — quando o cliente responder, a janela abre"); await lerMsgs(); lerLista(); }
                    catch (e: any) { toast(e.message); } finally { setIndo(false); } }}>📨 Iniciar conversa (abrir janela)</button>
                <span className="hint">“Olá! Aqui é da Aliança Móveis. Podemos dar continuidade na conversa?”</span>
              </div></>}</div>}
        </>}
      </div>
    </div>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={() => null} />}
    {enc !== null && conv && <Encaminhar conv={conv} texto0={enc} fechar={() => setEnc(null)} pronto={async id => { setEnc(null); if (pendArq.length) await anexarDoWhats(id, pendArq).catch((e: any) => toast("Encaminhado, mas os arquivos não foram: " + e.message)); toast("↪ Encaminhado — " + id + (pendArq.length ? " com " + pendArq.length + " arquivo(s)" : "")); lerMsgs(); abrirDetalhe?.(id); }} />}
  </section>;
}
