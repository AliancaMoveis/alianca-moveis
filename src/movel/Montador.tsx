// 🔧 App do montador — fase de teste (começa com o Nilson Soares).
// É um perfil do app de celular (AppMovel, perfil "montador"): mesma barra de abas, mesmo "Eu" com
// notificações, tema, tamanho do texto, instalar o aplicativo e senha. As abas daqui:
//   📅 Agenda      — o que está marcado para ele (calendário do Exact + o que o 360 agendou)
//   💰 Financeiro  — quinzenas (10 a 24 → paga dia 10 · 25 a 09 → paga dia 25), a receber e já recebido
//   🧾 Histórico   — as montagens dele que já entraram no relatório de pagamento
//   🛠 Assistências — as que estão na agenda dele e as abertas a partir de montagens que ele fez
// Só o que é dele (as funções do banco filtram pelo montador ligado ao usuário).
// Próxima etapa: finalizar a montagem com fotos e GPS, e abrir assistência por aqui.
import { BotaoCamera } from "../comp/CameraNaTela";
import { EtapasFotos } from "../comp/EtapasMontagem";
import { ChecklistPapel } from "../comp/ChecklistPapel";
import { Aviso, Heroi, Numeros, Saudacao, Sec, plural } from "./pecas";
import { PdfVisor } from "../comp/PdfVisor";
import { ListagemPecas } from "../comp/ListagemPecas";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A, comprimir } from "../lib/acoes";
import { MeusExtras } from "../comp/Comprovantes";
import { sb } from "../lib/supabase";
import { ChecklistConclusao, RASCUNHO_ABERTO } from "./ChecklistConclusao";
import { FotoViewer } from "../comp/Fotos";
import { useVoltar, TopoTela } from "./voltar";
import { PedirSuporte, abrirSuporte, AvisoHorarioSuporte } from "../comp/Suporte";
import { FalarComSetor, LinhasConversa, useConversasMontador } from "./ConversasMontador";
import VisualizadorPromob from "../comp/VerPromob3D";

const COR: Record<string, string> = { projetado: "#7a5bb5", pronta: "#1f9c7a", misto: "#b45309" };
const CLASSE: Record<string, string> = { projetado: "🪵 Projetado", pronta: "📦 Linha pronta", misto: "🧩 Projetado + linha pronta" };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const card: any = { background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 14, padding: "12px 14px", marginBottom: 10 };
const suave: any = { fontSize: 13, color: "var(--ink-soft)" };
const bt = (cor: string, cheio = true): any => ({ minHeight: 44, borderRadius: 12, border: cheio ? 0 : "2px solid " + cor, background: cheio ? cor : "transparent",
  color: cheio ? "#fff" : cor, fontSize: 15, fontWeight: 800, cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 14px", flex: 1 });
const AZ = "#006A3E", VD = "#1F6B3E";
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dataBR = (d: string) => d ? String(d).slice(8, 10) + "/" + String(d).slice(5, 7) : "";
const hora = (t: string) => t ? String(t).slice(11, 16) : "";
const dataLocal = (iso: string) => iso ? new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10) : "";
const horaLocal = (iso: string) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "";
const dig = (x: any) => String(x || "").replace(/\D/g, "");
const tel = (x: any) => { const d = dig(x); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(x || ""); };
const moeda = (v: any) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nomeDia = (d: string) => { if (d === hojeIso()) return "Hoje"; const a = new Date(hojeIso() + "T12:00"); a.setDate(a.getDate() + 1); if (d === a.toISOString().slice(0, 10)) return "Amanhã"; return DIAS[new Date(d + "T12:00").getDay()]; };
const statusTxt = (s: string) => ({ ASSEMBLE_PENDING_SCHEDULE: "a agendar", ASSEMBLE_PENDING: "agendada", ASSEMBLE_WAITING_ANALYSIS: "aguardando análise", ASSEMBLE_APPROVED: "aguardando pagamento",
  ASSEMBLE_FINALIZED: "finalizada", ASSEMBLE_REJECTED: "rejeitada", ASSEMBLE_WAITING_PARTS: "aguardando peça", ASSEMBLE_TECHNICAL_ASSISTANCE: "assistência técnica" } as any)[s] || String(s || "").toLowerCase();

function Chips({ v, set, ops }: { v: any; set: (x: any) => void; ops: [any, string][] }) {
  return <div className="mv-seg">{ops.map(([k, l]) => <button key={String(k)} className={v === k ? "on" : ""} onClick={() => set(k)}>{l}</button>)}</div>;
}

function Telefones({ o }: { o: any }) {
  const l = [o.tel1, o.tel2].filter((x: any) => dig(x).length >= 10);
  if (!l.length) return null;
  return <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
    {l.map((t: string, i: number) => <div key={i} style={{ display: "flex", gap: 6, flex: "1 1 100%" }}>
      <a href={"tel:+55" + dig(t)} style={bt(AZ, false)} onClick={e => e.stopPropagation()}>📞 {tel(t)}</a>
      <a href={"https://wa.me/55" + dig(t)} target="_blank" rel="noreferrer" style={{ ...bt(VD), flex: "0 0 auto" }} onClick={e => e.stopPropagation()}>💬</a>
    </div>)}
  </div>;
}

/** 🗺 Rota do dia: o montador escolhe os clientes e o Maps abre com as paradas NA ORDEM DOS HORÁRIOS MARCADOS
 *  pela loja (ele não reordena nem muda horário — o que foi combinado com o cliente vale). Sai de onde ele está. */
const MAX_PARADAS = 9;
function RotaDoDia({ l }: { l: any[] }) {
  const comEnd = [...l].filter(x => x.endereco).sort((a, b) => String(a.inicio || "").localeCompare(String(b.inicio || "")));
  const [aberto, setAberto] = useState(false);
  const [fora, setFora] = useState<Set<string>>(() => new Set(comEnd.filter(x => x.finalizado).map(x => String(x.os))));
  if (!comEnd.length) return null;
  const escolhidos = comEnd.filter(x => !fora.has(String(x.os))).slice(0, MAX_PARADAS + 1);
  const url = () => {
    const end = escolhidos.map(x => encodeURIComponent(x.endereco));
    const dest = end[end.length - 1], meio = end.slice(0, -1);
    return "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + dest + (meio.length ? "&waypoints=" + meio.join("%7C") : "");
  };
  const troca = (k: string) => setFora(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  if (!aberto) return <button type="button" onClick={() => setAberto(true)} style={{ ...card, width: "100%", textAlign: "left", cursor: "pointer", display: "flex", gap: 10, alignItems: "center", fontWeight: 800, fontSize: 15, color: "var(--ink)" }}>
    <span style={{ fontSize: 22 }}>🗺</span><span style={{ flex: 1 }}>Montar a rota do dia<div style={{ ...suave, fontSize: 12, fontWeight: 600 }}>{plural(comEnd.length, "cliente", "clientes")} na ordem dos horários marcados</div></span><span>›</span></button>;
  return <div style={{ ...card, border: "2px solid var(--primary)" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}><b style={{ flex: 1, fontSize: 15.5 }}>🗺 Rota do dia</b>
      <button type="button" onClick={() => setAberto(false)} style={{ border: 0, background: "none", fontSize: 18, cursor: "pointer", color: "var(--ink-faint)" }}>✕</button></div>
    <div style={{ ...suave, fontSize: 12.5, margin: "4px 0 8px" }}>Marque os clientes que entram na rota. A ordem é a dos <b>horários marcados pela loja</b> — o horário combinado com o cliente não muda.</div>
    {comEnd.map((x, i) => { const k = String(x.os), on = !fora.has(k), n = escolhidos.indexOf(x);
      return <label key={k + "-" + i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", borderTop: i ? "1px solid var(--line)" : 0, cursor: "pointer", opacity: on ? 1 : .55 }}>
        <input type="checkbox" checked={on} onChange={() => troca(k)} style={{ width: 22, height: 22, marginTop: 2 }} />
        <span style={{ minWidth: 26, height: 26, borderRadius: 13, background: on && n >= 0 ? "var(--primary)" : "var(--line)", color: "#fff", fontWeight: 900, display: "grid", placeItems: "center", fontSize: 13 }}>{on && n >= 0 ? n + 1 : "–"}</span>
        <span style={{ flex: 1 }}><b style={{ color: "var(--primary)" }}>{hora(x.inicio)}{x.fim ? "–" + hora(x.fim) : ""}</b> · <b>{x.cliente}</b>{x.finalizado ? " ✅" : ""}
          <div style={{ fontSize: 13, lineHeight: 1.3 }}>📍 {x.endereco}</div></span>
      </label>; })}
    {l.length > comEnd.length && <div style={{ ...suave, fontSize: 12, marginTop: 4 }}>{plural(l.length - comEnd.length, "cliente sem endereço ficou", "clientes sem endereço ficaram")} de fora.</div>}
    {comEnd.filter(x => !fora.has(String(x.os))).length > MAX_PARADAS + 1 && <div style={{ fontSize: 12.5, color: "#b45309", fontWeight: 700, marginTop: 4 }}>O Maps aceita até {MAX_PARADAS + 1} paradas: entram as {MAX_PARADAS + 1} primeiras pelo horário.</div>}
    <a href={escolhidos.length ? url() : undefined} target="_blank" rel="noopener noreferrer" onClick={e => { if (!escolhidos.length) e.preventDefault(); }}
      style={{ ...bt(AZ), display: "flex", justifyContent: "center", alignItems: "center", minHeight: 48, marginTop: 10, fontSize: 15.5, opacity: escolhidos.length ? 1 : .5 }}>
      🧭 Abrir rota no Maps ({plural(escolhidos.length, "parada", "paradas")})</a>
    <div style={{ ...suave, fontSize: 11.5, marginTop: 6, textAlign: "center" }}>Sai de onde você está agora. Chegue no horário de cada cliente — se for atrasar, avise a loja.</div>
  </div>;
}

function Rota({ endereco }: { endereco: string }) {
  if (!endereco) return null;
  const q = encodeURIComponent(endereco);
  return <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
    <a href={"https://www.google.com/maps/dir/?api=1&destination=" + q} target="_blank" rel="noreferrer" style={bt(AZ)} onClick={e => e.stopPropagation()}>🗺 Maps</a>
    <a href={"https://waze.com/ul?navigate=yes&q=" + q} target="_blank" rel="noreferrer" style={bt("#1aa7d6")} onClick={e => e.stopPropagation()}>🚗 Waze</a>
  </div>;
}

/** localização do celular, se ele deixar (8 s no máximo); sem permissão, segue sem */
function pegarGps(): Promise<{ lat: number; lng: number; prec: number } | null> {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    const t = setTimeout(() => res(null), 9000);
    navigator.geolocation.getCurrentPosition(p => { clearTimeout(t); res({ lat: p.coords.latitude, lng: p.coords.longitude, prec: p.coords.accuracy }); },
      () => { clearTimeout(t); res(null); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
  });
}

/** sobe uma foto do celular para o 360 (bucket "montagem", pasta do próprio usuário) e devolve o caminho */
async function subirFoto(uid: string, os: number, pasta: string, file: File): Promise<string> {
  const blob = (await comprimir(file)) || file;
  const path = `campo/${uid}/${os}/${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
  const { error } = await sb.storage.from("montagem").upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error("A foto não subiu: " + error.message);
  return path;
}
/** sobe foto (comprimida), vídeo ou arquivo do celular para o 360 e devolve o caminho */
async function subirArquivo(uid: string, os: number, pasta: string, file: File): Promise<string> {
  if ((file.type || "").startsWith("image/")) return subirFoto(uid, os, pasta, file);
  if (file.size > 50 * 1024 * 1024) throw new Error(`"${file.name}" tem ${(file.size / 1048576).toFixed(0)} MB — o limite é 50 MB. Grave um vídeo mais curto.`);
  const ext = (file.name.match(/\.(\w{2,5})$/) || [, (file.type.split("/")[1] || "bin")])[1]!.toLowerCase();
  const path = `campo/${uid}/${os}/${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await sb.storage.from("montagem").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (error) throw new Error("O arquivo não subiu: " + error.message);
  return path;
}
const ehVideo = (p: string) => /\.(mp4|mov|m4v|3gp|webm|avi|mkv)$/i.test(p);
const ehFoto = (p: string) => /\.(jpe?g|png|webp|heic|gif)$/i.test(p);

/** fotos, vídeos e arquivos do pedido de assistência: câmera, gravar vídeo, galeria e arquivos */
function MidiaAssist({ paths, links, onAdd, onRemover }: { paths: string[]; links: Record<string, string>; onAdd: (f: FileList) => void; onRemover: (p: string) => void }) {
  const [ver, setVer] = useState<number | null>(null);
  const fotos = paths.filter(ehFoto);
  const bot: any = { flex: "1 1 45%", minHeight: 46, borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-2)", fontWeight: 800, fontSize: 14,
    display: "flex", alignItems: "center", justifyContent: "center", gap: 6, cursor: "pointer", color: "var(--ink)" };
  const inp = (accept: string, capture?: "environment" | "user") => <input type="file" accept={accept} {...(capture ? { capture } : {})} multiple={!capture} style={{ display: "none" }}
    onChange={e => { if (e.target.files?.length) onAdd(e.target.files); e.target.value = ""; }} />;
  return <div style={{ marginTop: 8 }}>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      <label style={bot}>📷 Tirar foto{inp("image/*", "environment")}</label>
      <label style={bot}>🎥 Gravar vídeo{inp("video/*", "environment")}</label>
      <label style={bot}>🖼 Galeria{inp("image/*,video/*")}</label>
      <label style={bot}>📎 Arquivos{inp("image/*,video/*,application/pdf,*/*")}</label>
    </div>
    {paths.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      {paths.map(p => <div key={p} style={{ position: "relative" }}>
        {ehFoto(p) && links[p] ? <img src={links[p]} onClick={() => setVer(fotos.indexOf(p))} style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)", cursor: "zoom-in" }} />
          : <a href={links[p] || "#"} target="_blank" rel="noreferrer" style={{ width: 84, height: 84, borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--line)", display: "grid", placeItems: "center", textAlign: "center", fontSize: 11, fontWeight: 800, color: "var(--ink)", textDecoration: "none" }}>
            {ehVideo(p) ? "🎥" : "📎"}<br />{ehVideo(p) ? "vídeo" : "arquivo"}</a>}
        <button onClick={() => onRemover(p)} style={{ position: "absolute", top: -6, right: -6, width: 24, height: 24, borderRadius: 12, border: 0, background: "#c0392b", color: "#fff", fontWeight: 900, cursor: "pointer" }}>✕</button>
      </div>)}
    </div>}
    {ver !== null && ver >= 0 && <FotoViewer fotos={fotos.map(p => ({ url: links[p] || "", nome: p.split("/").pop() }))} inicio={ver} onFechar={() => setVer(null)} />}
  </div>;
}

async function linksDe(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await sb.storage.from("montagem").createSignedUrls(paths, 3600);
  const m: Record<string, string> = {}; (data || []).forEach((x: any) => { if (x.signedUrl) m[x.path] = x.signedUrl; });
  return m;
}

/** fotos tiradas agora: botão de câmera + miniaturas (toque para ver; ✕ para tirar enquanto não finalizou) */
function FotosCampo({ paths, links, onAdd, onRemover, travado, titulo }: { paths: string[]; links: Record<string, string>; onAdd: (f: FileList) => void; onRemover?: (p: string) => void; travado?: boolean; titulo: string }) {
  const [ver, setVer] = useState<number | null>(null);
  const lista = paths.map(p => ({ url: links[p] || "", nome: p.split("/").pop() }));
  return <div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      {paths.map((p, i) => <div key={p} style={{ position: "relative" }}>
        {links[p] ? <img src={links[p]} onClick={() => setVer(i)} style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)", cursor: "zoom-in" }} />
          : <div style={{ width: 84, height: 84, borderRadius: 10, background: "var(--surface-2)", display: "grid", placeItems: "center" }}>…</div>}
        {!travado && onRemover && <button onClick={() => onRemover(p)} style={{ position: "absolute", top: -6, right: -6, width: 24, height: 24, borderRadius: 12, border: 0, background: "#c0392b", color: "#fff", fontWeight: 900, cursor: "pointer" }}>✕</button>}
      </div>)}
      {!travado && <BotaoCamera varias onFotos={onAdd} style={{ width: 84, height: 84, borderRadius: 10, border: "2px dashed var(--line)", background: "none", display: "grid", placeItems: "center", cursor: "pointer", textAlign: "center", fontSize: 12, fontWeight: 800, color: "var(--ink-soft)" }}>
        📷<br />{titulo}</BotaoCamera>}
    </div>
    {ver !== null && <FotoViewer fotos={lista} inicio={ver} onFechar={() => setVer(null)} />}
  </div>;
}

/** os dois botões grandes do montador: Iniciar e Finalizar */
function Execucao({ os, mudou, info }: { os: number; mudou?: () => void; info?: any }) {
  const { toast } = useApp() as any;
  const { R } = useApp() as any;
  const [x, setX] = useState<any>(undefined);
  const [indo, setIndo] = useState("");
  const [fotos, setFotos] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [conc, setConc] = useState<any>(null);
  // reabre sozinho se o app foi fechado no meio do checklist (câmera / pouca memória)
  const [checklist, setChecklist] = useState(() => { try { return localStorage.getItem(RASCUNHO_ABERTO) === String(os); } catch { return false; } });
  // etapas das fotos: null = todas feitas
  const [falta, setFalta] = useState<string | null>("?"); const [nEt, setNEt] = useState(0); const [papel, setPapel] = useState(false);
  const subirEtapa = (f: File) => subirFoto(R.currentUserId, os, hojeIso(), f);
  const mudouEt = (x: string | null, n: number) => { setFalta(x); setNEt(n); };
  const lerConc = () => A.mtMinhaConclusao(os).then(c => setConc(c || null)).catch(() => {});
  useEffect(() => { lerConc(); }, [os]);
  // entrega de assistência: este serviço é entrega de peça, não montagem?
  const [ent, setEnt] = useState<any>(undefined);
  const lerEnt = () => A.mtMinhaEntrega(os).then((r: any) => setEnt(r || null)).catch(() => setEnt(null));
  useEffect(() => { lerEnt(); }, [os]);
  const ler = () => A.mtMinhaExecucao(os).then(r => setX(r || null)).catch(() => setX(null));
  const lerFotos = async () => { try { const l = (await A.mtMinhasFotos(os) || []).map((f: any) => f.path); setFotos(l); setLinks(await linksDe(l)); } catch { /* sem fotos */ } };
  useEffect(() => { ler(); lerFotos(); }, [os]);
  // enquanto o Exact não responde, confere sozinho
  useEffect(() => { if (x?.exact !== "enviando") return; const t = setTimeout(ler, 4000); return () => clearTimeout(t); }, [x]);
  const addFotos = async (fl: FileList) => {
    setIndo("Enviando " + fl.length + " foto(s)…");
    try {
      for (const f of Array.from(fl)) { const p = await subirFoto(R.currentUserId, os, hojeIso(), f); await A.mtFotoAdd(os, p, f.name); }
      await lerFotos();
    } catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  const remover = async (p: string) => { try { await A.mtFotoRemover(p); await lerFotos(); } catch (e: any) { toast(e.message); } };
  const hoje = hojeIso();
  // já finalizada (hoje ou antes): mostra como finalizada; senão vale só a execução de hoje
  const deHoje = x && (x.dia === hoje || x.finalizado_em) ? x : null;
  const iniciar = async () => {
    setIndo("Pegando a localização…");
    const g = await pegarGps();
    setIndo("Registrando…");
    try { await A.mtIniciarMontagem(os, g); toast("▶ Montagem iniciada" + (g ? "" : " (sem localização)")); await ler(); mudou?.(); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  const finalizar = async () => {
    if (!confirm("Finalizar a montagem e enviar para a análise da loja?")) return;
    const obs = conc?.obs || "";
    setIndo("Pegando a localização…");
    const g = await pegarGps();
    setIndo("Registrando…");
    try { await A.mtFinalizarMontagem(os, g, obs); toast("✅ Montagem finalizada"); await ler(); mudou?.();
      // a tela encolhe ao finalizar: traz de volta para o resultado
      setTimeout(() => document.querySelector(".mt-exec")?.scrollIntoView({ block: "center", behavior: "smooth" }), 350); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  if (x === undefined) return null;
  const ehEntrega = ent && !ent.erro && (ent.natureza === "entrega" || ent.natureza === "entrega_montagem");
  const jaRespondeu = !!ent?.entrega;
  const marcarEntrega = async (montou: boolean) => {
    const q = montou
      ? "Você entregou a peça E montou?"
      : "Você só entregou a peça, sem montar?\n\nA O.S. volta para a fila da loja para alguém montar depois.";
    if (!confirm(q)) return;
    setIndo("Registrando…");
    try { await A.mtEntregaRegistrar(os, montou, "");
      toast(montou ? "✅ Entrega e montagem registradas" : "📦 Entrega registrada — a loja vai agendar a montagem");
      await lerEnt(); mudou?.(); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  const grande = (cor: string): any => ({ ...bt(cor), width: "100%", minHeight: 64, fontSize: 20, borderRadius: 16, boxShadow: "0 4px 14px rgba(0,0,0,.18)" });
  if (ehEntrega && !jaRespondeu && !indo) return <div style={{ ...card, padding: 14 }}>
    <div style={{ background: "rgba(180,83,9,.10)", border: "2px solid #b45309", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
      <div style={{ fontWeight: 900, color: "#b45309", fontSize: 16 }}>📦 Entrega de peça da assistência</div>
      <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>Depois de ir até o cliente, diga o que aconteceu. É isso que define o seu pagamento.</div>
    </div>
    <button style={{ ...grande("#b45309") }} onClick={() => marcarEntrega(false)}>📦 Só entreguei a peça</button>
    <div style={{ ...suave, fontSize: 12.5, textAlign: "center", margin: "6px 0 14px" }}>A peça fica com o cliente e a loja agenda a montagem com outro montador.</div>
    <button style={{ ...grande("#1f9c4d") }} onClick={() => marcarEntrega(true)}>🔧 Entreguei e montei</button>
    <div style={{ ...suave, fontSize: 12.5, textAlign: "center", marginTop: 6 }}>Aí segue o caminho normal: fotos e assinatura do cliente para finalizar.</div>
  </div>;

  return <div className="mt-exec" style={{ ...card, padding: 14 }}>
    {ehEntrega && jaRespondeu && <div style={{ background: ent.entrega.montou ? "var(--st-concluida-bg)" : "rgba(180,83,9,.10)", border: "2px solid " + (ent.entrega.montou ? "var(--st-concluida)" : "#b45309"), borderRadius: 12, padding: "8px 12px", marginBottom: 10, fontWeight: 800 }}>
      {ent.entrega.montou ? "🔧 Entregou e montou" : "📦 Peça entregue — a loja vai agendar a montagem"}
    </div>}
    {indo ? <div style={{ textAlign: "center", fontWeight: 800, padding: 12 }}>{indo}</div>
      : x?.analise === "devolvida" ? <>
        <div style={{ background: "rgba(192,57,43,.10)", border: "2px solid #c0392b", borderRadius: 12, padding: "10px 12px", marginBottom: 10 }}>
          <div style={{ fontWeight: 900, color: "#c0392b", fontSize: 16 }}>↩️ Montagem devolvida para ajuste</div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6, whiteSpace: "pre-wrap" }}>{x.motivo}</div>
          <div style={{ ...suave, fontSize: 12, marginTop: 4 }}>{x.analisePor ? "por " + x.analisePor + " · " : ""}{x.analiseEm ? dataBR(x.analiseEm) + " " + horaLocal(x.analiseEm) : ""}</div>
        </div>
        <b>📷 Fotos do ajuste</b>
        <div style={{ ...suave, fontSize: 12 }}>Resolva o que foi pedido e tire as fotos novas na etapa certa. As já enviadas continuam valendo.</div>
        {/* montagem de antes das etapas: continua com as fotos soltas */}
        {x.dia < "2026-12-18" ? <FotosCampo paths={fotos} links={links} onAdd={addFotos} onRemover={remover} titulo="Tirar foto" />
          : <EtapasFotos os={os} subir={subirEtapa} toast={toast} remover={p => A.mtFotoRemover(p)} mudou={mudouEt} ajuste />}
        <button style={{ ...grande(AZ), marginTop: 12 }} onClick={async () => {
          const obs = prompt("O que foi ajustado? (opcional se mandou fotos novas)") ?? null;
          if (obs === null) return;
          setIndo("Reenviando…");
          try { await A.mtReenviarAnalise(os, obs); toast("🔁 Reenviada para análise"); await ler(); await lerFotos(); mudou?.(); }
          catch (e: any) { toast(e.message); } finally { setIndo(""); }
        }}>🔁 Reenviar para análise</button>
      </>
      : !deHoje?.iniciado_em ? <>
        <button style={grande("#1f9c4d")} onClick={iniciar}>▶ Iniciar montagem</button>
        <div style={{ ...suave, fontSize: 12, textAlign: "center", marginTop: 6 }}>Toque quando chegar e começar. A loja fica sabendo na hora.</div>
      </>
      : !deHoje.finalizado_em ? <>
        <div style={{ textAlign: "center", fontWeight: 900, color: "#b45309", marginBottom: 8 }}>🔧 Em andamento desde {horaLocal(deHoje.iniciado_em)}</div>
        <EtapasFotos os={os} subir={subirEtapa} toast={toast} remover={p => A.mtFotoRemover(p)} mudou={mudouEt} />
        {falta !== null && !conc ? <div className="et-depois">Depois das fotos, o cliente assina a conferência e você finaliza.</div> : <div style={{ marginTop: 14, padding: 10, borderRadius: 12, border: "2px solid " + (conc ? "var(--st-concluida)" : "#d97706"), background: conc ? "var(--st-concluida-bg)" : "rgba(217,119,6,.08)" }}>
          <b>📋 Checklist de conclusão com o cliente</b>
          {conc ? <div style={{ fontSize: 13.5, marginTop: 4 }}>{conc.manual ? <>📄 Checklist em papel salvo</> : <>✍️ Assinado por <b>{conc.cliente_nome}</b></>} às {horaLocal(conc.criado_em)}{conc.assistencia ? " · com assistência/pendência" : ""}
            <button onClick={() => setConc(null)} style={{ marginLeft: 8, background: "none", border: "1px solid var(--line)", borderRadius: 8, padding: "3px 8px", cursor: "pointer" }}>refazer</button></div>
            : papel ? <ChecklistPapel os={os} cliente={info?.cliente || ""} subir={subirEtapa} toast={toast} salvo={() => { setPapel(false); lerConc(); }} cancelar={() => setPapel(false)} />
            : <>
              <div style={{ ...suave, fontSize: 12.5, margin: "4px 0 8px" }}>Confira os itens, assine e passe o celular para o cliente assinar e tirar a selfie. Sem isso não finaliza.</div>
              <button style={{ ...bt("#d97706"), width: "100%", minHeight: 50 }} onClick={() => setChecklist(true)}>Preencher e colher a assinatura do cliente</button>
              <button style={{ ...bt("#d97706", false), width: "100%", minHeight: 50, marginTop: 8 }} onClick={() => setPapel(true)}>📄 O cliente assinou no papel</button>
            </>}
        </div>}
        <button style={{ ...grande(AZ), marginTop: 12, opacity: falta === null && conc ? 1 : .45 }} disabled={falta !== null || !conc} onClick={finalizar}>
          ✅ Finalizar montagem{nEt ? " (" + nEt + " foto" + (nEt > 1 ? "s" : "") + ")" : ""}</button>
        {checklist && <ChecklistConclusao info={{ ...(info || {}), os }} montador={(R.me() as any)?.nome || ""} gps={pegarGps}
          fechar={() => { try { localStorage.removeItem(RASCUNHO_ABERTO); } catch { /* ok */ } setChecklist(false); }} salvo={() => { setChecklist(false); lerConc(); lerFotos(); }} />}
      </>
      : <div style={{ textAlign: "center", fontWeight: 900, color: "var(--st-concluida)", fontSize: 17 }}>
        ✅ Montagem finalizada {deHoje.dia !== hoje ? "em " + dataBR(deHoje.dia) + " " : ""}às {horaLocal(deHoje.finalizado_em)}
        <div style={{ ...suave, fontWeight: 600, fontSize: 12.5, marginTop: 6 }}>
          {deHoje.analise === "aprovada" ? <span style={{ color: "var(--st-concluida)" }}>✓ Aprovada pela loja — segue para pagamento</span>
            : deHoje.exact === "ok" ? "Fotos enviadas · aguardando análise da loja ✓"
            : deHoje.exact === "enviando" ? "⏳ Enviando as fotos para a análise…"
            : deHoje.exact === "erro" ? <span style={{ color: "#c0392b" }}>A loja vai conferir o envio das fotos.</span>
            : "A loja recebeu o aviso da finalização."}</div>
        {fotos.length > 0 && <FotosCampo paths={fotos} links={links} onAdd={() => {}} travado titulo="" />}
      </div>}
  </div>;
}

/** o montador pede assistência / peça / avisa avaria — com produto, descrição e fotos */
function PedirAssistencia({ os, produtos }: { os: number; produtos: any[] }) {
  const { R, toast } = useApp() as any;
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<"assistencia" | "peca" | "avaria">("peca");
  const [produto, setProduto] = useState("");
  // 29/12/2026: a peça certa — escolhida no projeto 3D (projetado) ou na lista de itens da venda (linha pronta)
  const [peca, setPeca] = useState<any>(null);
  const [itens, setItens] = useState<any[]>([]);
  const [ver3d, setVer3d] = useState(false);
  useEffect(() => { if (aberto) A.mtItensDaOs(os).then(l => setItens(l || [])).catch(() => setItens([])); }, [aberto, os]);
  const [desc, setDesc] = useState("");
  const [fotos, setFotos] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [indo, setIndo] = useState("");
  const add = async (fl: FileList) => {
    setIndo("Enviando " + fl.length + " arquivo(s)… (vídeo pode levar um pouco)");
    try { const novos: string[] = []; for (const f of Array.from(fl)) novos.push(await subirArquivo(R.currentUserId, os, "assistencia", f));
      const todas = [...fotos, ...novos]; setFotos(todas); setLinks(await linksDe(todas)); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  const enviar = async () => {
    if (!desc.trim()) { toast("Escreva o que aconteceu"); return; }
    setIndo("Enviando…");
    try { await A.mtAssistAbrir(os, tipo, produto, desc, fotos, peca); toast("🛠 Pedido enviado — abrindo a assistência no Exact"); setAberto(false); setDesc(""); setFotos([]); setProduto(""); setPeca(null); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };
  if (!aberto) return <button style={{ ...bt("#b45309", false), width: "100%", marginBottom: 10 }} onClick={() => setAberto(true)}>🛠 Abrir assistência (peça ou retorno)</button>;
  return <div style={{ ...card, borderLeft: "4px solid #b45309" }}>
    <b>🛠 Abrir assistência</b>
    <AvisoHorarioSuporte />
    <div className="mv-seg" style={{ marginTop: 8 }}>{([["peca", "Peça faltando"], ["avaria", "Avaria / defeito"], ["assistencia", "Outra assistência"]] as [any, string][]).map(([k, l]) =>
      <button key={k} className={tipo === k ? "on" : ""} onClick={() => setTipo(k)}>{l}</button>)}</div>
    {produtos.length > 1 && <select value={produto} onChange={e => setProduto(e.target.value)} style={{ width: "100%", minHeight: 42, marginTop: 8 }}>
      <option value="">Qual produto da O.S.?</option>
      {produtos.map((p: any, i: number) => <option key={i} value={p.nome}>{p.nome}</option>)}
    </select>}
    {/* qual é a peça: no projeto 3D (toca na peça) ou na lista de itens da venda */}
    <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--line)" }}>
      <b style={{ fontSize: 14 }}>Qual é a peça?</b>
      {peca ? <div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ flex: 1, fontSize: 14 }}><b>{[peca.ambiente, peca.modulo, peca.nome].filter(Boolean).join(" › ")}</b>
            <div style={{ ...suave, fontSize: 12.5 }}>{[peca.codigo && "cód. " + peca.codigo, peca.medidas, peca.acabamento].filter(Boolean).join(" · ")}</div></div>
          <button style={{ ...bt("var(--ink-soft)", false), flex: "0 0 auto", minHeight: 36 }} onClick={() => setPeca(null)}>Trocar</button></div>
        : <>
          <button style={{ ...bt("#0f766e"), width: "100%", marginTop: 6 }} onClick={() => setVer3d(true)}>🧊 Escolher a peça no projeto 3D</button>
          {itens.length > 0 && <select value="" onChange={e => { const it = itens[Number(e.target.value)]; if (it) setPeca({ nome: it.nome, codigo: it.codigo || "" }); }} style={{ width: "100%", minHeight: 42, marginTop: 8 }}>
            <option value="">…ou escolha o item da venda</option>
            {itens.map((it: any, i: number) => <option key={i} value={i}>{it.nome}{it.codigo ? " · cód. " + it.codigo : ""}</option>)}
          </select>}
          <div style={{ ...suave, fontSize: 12, marginTop: 6 }}>No 3D: toque na peça com problema e em "É esta peça". Se não achar, descreva abaixo.</div>
        </>}
    </div>
    {ver3d && <VisualizadorPromob os={os} escolher={p => { setPeca(p); toast("Peça escolhida: " + p.nome); }} onFechar={() => setVer3d(false)} />}
    <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={3} placeholder="O que aconteceu? Ex.: faltou a porta do armário 2 · lateral chegou riscada"
      style={{ width: "100%", marginTop: 8, fontSize: 15, padding: 8, borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }} />
    <MidiaAssist paths={fotos} links={links} onAdd={add} onRemover={p => setFotos(f => f.filter(x => x !== p))} />
    {indo ? <div style={{ fontWeight: 800, marginTop: 8 }}>{indo}</div>
      : <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button style={bt("#b45309")} onClick={enviar}>Enviar para a assistência</button>
        <button style={{ ...bt("var(--ink-soft)", false), flex: "0 0 auto" }} onClick={() => setAberto(false)}>Cancelar</button>
      </div>}
    <div style={{ ...suave, fontSize: 12, marginTop: 6 }}>A equipe de assistência recebe na hora e abre o ticket de assistência no Exact.</div>
  </div>;
}

/** a ficha da O.S. por cima do app */
export function FichaMontador({ os, fechar, mudou }: { os: number; fechar: () => void; mudou?: () => void }) {
  const { R } = useApp() as any;
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [foto, setFoto] = useState<number | null>(null);
  const [arq, setArq] = useState<any>(null);
  const [buscando, setBuscando] = useState(false);
  const [vendo, setVendo] = useState<any>(null);
  const [ver3d, setVer3d] = useState(false);
  const voltar = useVoltar(fechar);
  const [baixando, setBaixando] = useState(false);
  const [erroPdf, setErroPdf] = useState("");
  const baixarPdf = async () => { setBaixando(true); setErroPdf(""); try { await A.mtFichaPdf(os); } catch (e: any) { setErroPdf(e.message); } finally { setBaixando(false); } };
  useEffect(() => { A.mtMinhaOs(os).then(setD).catch((e: any) => setErro(e.message)); }, [os]);
  // o projeto (imagens e desenhos da venda): a mesma busca da tela do escritório, sem o orçamento
  const buscarProjeto = async () => {
    setBuscando(true);
    try {
      for (let volta = 0; volta < 4; volta++) {
        const req = await A.mtMeusArquivos(os);
        let r: any = null;
        for (let i = 0; i < 80 && !r; i++) { await new Promise(s => setTimeout(s, 2000)); r = await A.mtMeusArquivosResultado(req); }
        if (!r) { setArq((a: any) => a || { erro: "O Exact demorou demais" }); return; }
        if (r.erro) { setArq((a: any) => a || { erro: r.erro }); return; }
        setArq(r);
        if (!Number(r.faltam)) return;
      }
    } catch (e: any) { setArq((a: any) => a || { erro: e.message }); } finally { setBuscando(false); }
  };
  useEffect(() => { if (d?.venda && !arq) buscarProjeto(); }, [d?.venda]);
  // O.S. sem venda: só o que o suporte subiu no 360
  useEffect(() => { if (!d || d.venda) return;
    A.mtMinhasExtras(os).then((l: any[]) => setArq({ imagens: l.filter(x => /^image\//i.test(x.mime)), outros: l.filter(x => !/^image\//i.test(x.mime)) })).catch(() => null); }, [d]);
  const ehPdf = (x: any) => /pdf/i.test(x?.mime || "") || /\.pdf($|\?)/i.test(x?.url || "");
  const fotos = [...(arq?.imagens || []), ...(d?.fotos || [])].filter((x: any) => x?.url && !ehPdf(x));
  const pdfs = [...(arq?.outros || []).filter((x: any) => x.mime === "application/pdf"), ...(d?.fotos || []).filter(ehPdf)]
    .sort((a: any, b: any) => (/imagem|imagens|projeto/i.test(b.nome) ? 1 : 0) - (/imagem|imagens|projeto/i.test(a.nome) ? 1 : 0));
  useEffect(() => { if (!vendo && pdfs.length) setVendo(pdfs[0]); }, [arq]);
  const ag = d?.agendamento;
  const diasAg: string[] = (ag?.dias?.length ? ag.dias : d?.dias) || [];
  const horaDe = (dia: string) => { const h = (d?.horarios || []).find((x: any) => dataLocal(x.inicio) === dia);
    return h ? horaLocal(h.inicio) + (h.fim ? " às " + horaLocal(h.fim) : "") : ag?.hora && String(ag.hora).slice(0, 10) === dia ? String(ag.hora).slice(11, 16) : ag?.hora ? String(ag.hora).slice(11, 16) : ""; };
  return <div style={{ position: "fixed", inset: 0, background: "var(--bg)", zIndex: 300, overflow: "auto" }}>
    <TopoTela titulo={"O.S. " + (d?.numero || "") + (d?.cliente ? " · " + d.cliente : "")} voltar={voltar} />
    <div style={{ padding: 12, maxWidth: 640, margin: "0 auto" }}>
      {erro ? <div style={card}>{erro}</div> : !d ? <div style={card}>Carregando…</div> : <>
        <div style={{ ...card, borderLeft: "5px solid var(--primary)", background: "var(--surface)" }}>
          <b>📅 Seu agendamento</b>
          {diasAg.length ? diasAg.map(dia => <div key={dia} style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
            <span style={{ fontSize: 20, fontWeight: 900, color: "var(--primary)" }}>{dataBR(dia)}</span>
            <span style={{ ...suave, textTransform: "capitalize" }}>{nomeDia(dia)}</span>
            <span style={{ marginLeft: "auto", fontSize: 18, fontWeight: 900 }}>{horaDe(dia) ? "🕗 " + horaDe(dia) : ""}</span>
          </div>) : <div style={{ ...suave, marginTop: 4 }}>Data ainda não definida.</div>}
          <div style={{ ...suave, fontSize: 12.5, marginTop: 6 }}>⏱ {ag?.horas || d.horas} h de montagem{ag?.por ? " · agendado por " + ag.por : ""}{ag?.em ? " em " + dataBR(ag.em) : ""}</div>
        </div>
        <button onClick={baixarPdf} disabled={baixando} style={{ ...bt(AZ, true), width: "100%", marginBottom: 12, padding: "12px 14px", fontSize: 15.5, fontWeight: 800 }}>
          {baixando ? "⏳ Gerando o PDF no Exact…" : "📄 Baixar a ficha da montagem (PDF)"}</button>
        {erroPdf && <div style={{ ...card, borderLeft: "4px solid var(--danger, #dc2626)", marginTop: -4 }}>{erroPdf}</div>}
        <PedirSuporte os={os} d={d} />
        <FalarComSetor d={d} />
        <Execucao os={os} mudou={mudou} info={d} />
        <div style={card}>
          <div style={{ fontSize: 19, fontWeight: 900 }}>{d.cliente}</div>
          <div style={suave}>{d.venda ? "venda " + d.venda + " · " : ""}{CLASSE[d.classe] || ""} · ⏱ {d.horas} h</div>
          <div style={{ marginTop: 10, fontSize: 16, fontWeight: 700, lineHeight: 1.35 }}>📍 {d.endereco || "sem endereço de entrega"}</div>
          <Rota endereco={d.endereco} />
          <Telefones o={d} />
        </div>
        {(d.obs360 || d.obsExact) && <div style={{ ...card, borderLeft: "4px solid var(--warn)" }}>
          <b>📝 Observações</b>
          {d.obs360 && <div style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{d.obs360}</div>}
          {d.obsExact && <div style={{ whiteSpace: "pre-wrap", marginTop: 6, fontSize: 14 }}>{d.obsExact}</div>}
        </div>}
        <div style={card}>
          <b>🧱 O que montar</b>
          {(d.produtos || []).map((p: any, i: number) => <div key={i} style={{ borderLeft: "4px solid " + (COR[p.classe] || "#999"), padding: "6px 10px", marginTop: 8, background: "var(--surface-2)", borderRadius: 8 }}>
            <div style={{ fontWeight: 700 }}>{p.nome || "—"}</div>
            <div style={suave}>{p.qtd} un · {p.horas} h</div>
          </div>)}
          {!(d.produtos || []).length && <div style={{ ...suave, marginTop: 6 }}>O Exact não trouxe a lista de produtos.</div>}
        </div>
        <div style={card}>
          <b>🖼 O projeto {d.venda ? <span style={{ ...suave, fontWeight: 400, fontSize: 12.5 }}>· venda {d.venda}</span> : null}</b>
          {d.venda && <button onClick={() => setVer3d(true)} style={{ ...bt(AZ, true), width: "100%", marginTop: 8, fontWeight: 800 }}>🧊 Ver o projeto em 3D (com medidas)</button>}
          {d.venda && <ListagemPecas os={os} />}
          {fotos.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            {fotos.map((f: any, i: number) => <img key={i} src={f.url} alt={f.nome} loading="lazy" onClick={() => setFoto(i)}
              style={{ width: 104, height: 104, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)", cursor: "zoom-in" }} />)}
          </div>}
          {pdfs.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {pdfs.map((f: any, i: number) => <button key={"p" + i} onClick={() => setVendo(vendo?.url === f.url ? null : f)}
              style={{ ...bt(AZ, vendo?.url === f.url), flex: "0 0 auto", fontSize: 13 }}>📄 {f.nome}</button>)}
          </div>}
          {vendo && <PdfVisor url={vendo.url} nome={vendo.nome} />}
          {!d.venda && !fotos.length && !pdfs.length ? <div style={{ ...suave, marginTop: 6 }}>Esta O.S. não tem venda ligada, então não há projeto anexado.</div>
            : arq?.erro && !fotos.length && !pdfs.length ? <div style={{ marginTop: 6 }}>{arq.erro} <button style={{ ...bt(AZ, false), flex: "0 0 auto" }} onClick={() => { setArq(null); buscarProjeto(); }}>Tentar de novo</button></div>
            : buscando && !fotos.length && !pdfs.length ? <div style={{ ...suave, marginTop: 6 }}>⏳ Trazendo as imagens do projeto… na primeira vez demora um pouco.</div>
            : !buscando && !fotos.length && !pdfs.length ? <div style={{ ...suave, marginTop: 6 }}>Esta venda não tem imagem nem desenho anexado.</div>
            : buscando ? <div style={{ ...suave, fontSize: 12, marginTop: 6 }}>trazendo o resto…</div> : null}
        </div>
        <div style={card}>
          <b>💰 O que você recebe por esta O.S.</b>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>{moeda(d.valor)}</div>
          <MeusExtras os={os} subir={f => subirArquivo(R.currentUserId, os, "comprovante", f)} />
        </div>
        <PedirAssistencia os={os} produtos={d.produtos || []} />
      </>}
      <button onClick={voltar} style={{ ...bt("#06402A", true), width: "100%", marginTop: 8, marginBottom: "calc(16px + env(safe-area-inset-bottom, 0px))", fontWeight: 800 }}>‹ Voltar para a agenda</button>
    </div>
    {foto !== null && <FotoViewer fotos={fotos.map((f: any) => ({ url: f.url, nome: f.nome }))} inicio={foto} onFechar={() => setFoto(null)} />}
    {ver3d && <VisualizadorPromob os={os} onFechar={() => setVer3d(false)} />}
  </div>;
}

/* ═══════════════ 📅 AGENDA */
/** montagens de dias que já passaram e continuam abertas (status agendada no Exact e sem finalizar no app):
 *  ficam no topo da agenda e no painel até o montador finalizar — antes só apareciam clicando no dia do calendário */
const DIAS_ATRASO = 60;
function useAtrasadas() {
  const [l, setL] = useState<any[]>([]);
  useEffect(() => {
    const f = () => { const h = hojeIso(), ini = new Date(h + "T12:00"); ini.setDate(ini.getDate() - DIAS_ATRASO); const ontem = new Date(h + "T12:00"); ontem.setDate(ontem.getDate() - 1);
      A.mtMinhasMontagens(ini.toISOString().slice(0, 10), ontem.toISOString().slice(0, 10)).then((d: any) => {
        const vistos = new Set<number>(), out: any[] = [];
        // a mais recente primeiro; a mesma O.S. em vários dias aparece uma vez só (no último dia marcado)
        [...(d?.itens || [])].sort((a: any, b: any) => String(b.dia).localeCompare(String(a.dia)))
          .forEach((x: any) => { if (x.finalizado || x.status !== "ASSEMBLE_PENDING" || vistos.has(x.os)) return; vistos.add(x.os); out.push(x); });
        setL(out.sort((a: any, b: any) => String(a.dia).localeCompare(String(b.dia))));
      }).catch(() => {}); };
    f(); const t = setInterval(f, 5 * 60e3); window.addEventListener("mt-execucao", f);
    return () => { clearInterval(t); window.removeEventListener("mt-execucao", f); };
  }, []);
  return l;
}
const diasAtras = (dia: string) => Math.round((+new Date(hojeIso() + "T12:00") - +new Date(String(dia).slice(0, 10) + "T12:00")) / 864e5);

export function MontAgenda({ abrir }: { abrir: (os: number) => void }) {
  const atrasadas = useAtrasadas();
  const { toast } = useApp() as any;
  const [modo, setModo] = useState<"lista" | "mes">("lista");
  const [dias, setDias] = useState(7);
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [mes, setMes] = useState(hojeIso().slice(0, 7));
  const [diaSel, setDiaSel] = useState(hojeIso());
  const iniMes = mes + "-01";
  const fimMes = (() => { const x = new Date(iniMes + "T12:00"); x.setMonth(x.getMonth() + 1, 0); return x.toISOString().slice(0, 10); })();
  const carregar = () => { setErro(""); (modo === "mes" ? A.mtMinhasMontagens(iniMes, fimMes) : A.mtMinhasMontagens(hojeIso(), null, dias)).then(setD).catch((e: any) => setErro(e.message)); };
  useEffect(() => {
    carregar(); const t = setInterval(carregar, 5 * 60e3);
    const f = () => carregar(); window.addEventListener("mt-execucao", f);
    return () => { clearInterval(t); window.removeEventListener("mt-execucao", f); };
  }, [dias, modo, mes]);
  const itens: any[] = d?.itens || [];
  const porDia: Record<string, any[]> = {};
  itens.forEach(x => (porDia[x.dia] = porDia[x.dia] || []).push(x));
  const [devol, setDevol] = useState<any[]>([]);
  useEffect(() => { A.mtMinhasDevolvidas().then(l => setDevol(l || [])).catch(() => {}); }, [d]);
  // clientes que a loja confirmou e mandou para ele: precisa marcar "Estou ciente"
  const [enviados, setEnviados] = useState<any[]>([]);
  const carregarEnviados = () => A.mtMeusEnviados().then(l => setEnviados(l || [])).catch(() => {});
  useEffect(() => { carregarEnviados(); }, [d]);
  // conversas de suporte em aberto (ajuda pedida na obra)
  const [sup, setSup] = useState<any[]>([]);
  useEffect(() => { const f = () => A.mtSuporteMeus().then((l: any) => setSup((l || []).filter((x: any) => x.estado !== "resolvido"))).catch(() => {}); f(); const t = setInterval(f, 20000); window.addEventListener("suporte-mudou", f); return () => { clearInterval(t); window.removeEventListener("suporte-mudou", f); }; }, []);
  // conversas com os setores: ficam no início enquanto tiver mensagem nova ou dos últimos 7 dias
  const conv = useConversasMontador(), recentes = conv.l.filter(c => c.nao_lidas > 0 || Date.now() - +new Date(c.ultima_em) < 7 * 864e5).slice(0, 4);
  const ciente = async (os: number) => { try { await A.mtCiente(os); toast("Ciência registrada ✓"); carregarEnviados(); } catch (e: any) { toast(e.message); } };
  const blocoEnviados = enviados.length > 0 && <div style={{ marginBottom: 8 }}>
    <div className="mv-sec" style={{ color: "var(--primary)" }}>📨 Clientes enviados para você <i>{enviados.length}</i></div>
    {enviados.map((x: any) => <div key={x.os} style={{ ...card, borderLeft: "5px solid var(--primary)" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <b style={{ color: "var(--primary)" }}>{dataBR(x.dia)} · {x.hora}</b><span style={{ ...suave, fontSize: 12 }}>O.S. {x.externo || x.os} · ⏱ {x.horas} h</span>
        {x.confirmado_cliente && <span style={{ fontSize: 12, fontWeight: 800, color: "var(--st-concluida)" }}>✔ confirmado pelo cliente</span>}
      </div>
      <div style={{ fontSize: 16, fontWeight: 900, marginTop: 2 }} onClick={() => abrir(x.os)}>{x.cliente}</div>
      <div style={{ fontSize: 13.5 }}>📍 {x.endereco || "—"}</div>
      <button onClick={() => ciente(x.os)} style={{ marginTop: 8, width: "100%", padding: "12px", borderRadius: 10, border: 0, background: "var(--primary)", color: "#fff", fontWeight: 900, fontSize: 15 }}>✅ Estou ciente</button>
    </div>)}
  </div>;
  const blocoDevol = devol.length > 0 && <div style={{ marginBottom: 8 }}>
    <div className="mv-sec" style={{ color: "#c0392b" }}>↩️ Devolvidas para ajuste <i>{devol.length}</i></div>
    {devol.map((x: any) => <div key={x.os} onClick={() => abrir(x.os)} style={{ ...card, borderLeft: "5px solid #c0392b", cursor: "pointer" }}>
      <b>{x.cliente}</b> <span style={{ ...suave, fontSize: 12 }}>O.S. {x.numero}</span>
      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#c0392b", marginTop: 4 }}>{x.motivo}</div>
      <div style={{ ...suave, fontSize: 12 }}>📍 {x.endereco || "—"} · toque para ajustar e reenviar</div>
    </div>)}
  </div>;
  const cartao = (x: any, i: number) => <div key={x.os + "-" + i} style={{ ...card, borderLeft: "5px solid " + (COR[x.classe] || "var(--ink-faint)"), cursor: x.temFicha ? "pointer" : "default" }}
    onClick={() => { if (x.temFicha) abrir(x.os); else toast("O 360 ainda não tem a ficha desta O.S. — veja no Exact."); }}>
    <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
      <b style={{ fontSize: 15, color: "var(--primary)" }}>{hora(x.inicio)}{x.fim ? "–" + hora(x.fim) : ""}</b>
      <span style={{ ...suave, fontSize: 12 }}>O.S. {x.numero} · ⏱ {x.horas ?? "?"} h</span>
    </div>
    {x.finalizado ? <div style={{ fontSize: 12.5, fontWeight: 900, color: "var(--st-concluida)", marginTop: 4 }}>✅ Finalizada</div>
      : x.iniciado ? <div style={{ fontSize: 12.5, fontWeight: 900, color: "#b45309", marginTop: 4 }}>🔧 Em andamento</div> : null}
    <div style={{ fontSize: 16, fontWeight: 900, marginTop: 4 }}>{x.cliente}</div>
    <div style={{ fontSize: 13.5, marginTop: 2 }}>📍 {x.endereco || "—"}</div>
  </div>;
  if (modo === "mes") {
    const porD: Record<string, any[]> = {};
    itens.forEach(x => (porD[x.dia] = porD[x.dia] || []).push(x));
    const g0 = new Date(iniMes + "T12:00"); const pad = (g0.getDay() + 6) % 7;
    const nDias = Number(fimMes.slice(8, 10));
    const celulas = [...Array(pad).fill(null), ...Array.from({ length: nDias }, (_, i) => mes + "-" + String(i + 1).padStart(2, "0"))];
    const mudarMes = (k: number) => { const x = new Date(iniMes + "T12:00"); x.setMonth(x.getMonth() + k, 1); setMes(x.toISOString().slice(0, 7)); };
    return <div style={{ padding: "4px 2px" }}>
      <Chips v={modo} set={setModo} ops={[["lista", "☰ Lista"], ["mes", "🗓 Calendário"]]} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 8px" }}>
        <button className="mv-voltar" style={{ margin: 0 }} onClick={() => mudarMes(-1)}>‹</button>
        <b style={{ flex: 1, textAlign: "center", textTransform: "capitalize" }}>{new Date(iniMes + "T12:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</b>
        <button className="mv-voltar" style={{ margin: 0 }} onClick={() => mudarMes(1)}>›</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(n => <div key={n} style={{ ...suave, fontSize: 11, textAlign: "center", fontWeight: 800 }}>{n}</div>)}
        {celulas.map((dia, i) => {
          if (!dia) return <div key={"v" + i} />;
          const l = porD[dia] || [], n = new Set(l.map(x => x.os)).size, fin = l.filter(x => x.finalizado).length;
          const sel = dia === diaSel, hj = dia === hojeIso();
          return <button key={dia} onClick={() => setDiaSel(dia)} style={{ minHeight: 52, borderRadius: 10, border: sel ? "2px solid var(--primary)" : "1px solid var(--line)",
            background: hj ? "var(--primary-soft, rgba(43,90,168,.1))" : "var(--surface)", color: "var(--ink)", cursor: "pointer", padding: 2 }}>
            <div style={{ fontWeight: 800, fontSize: 13 }}>{Number(dia.slice(8))}</div>
            {n > 0 && <div style={{ fontSize: 11, fontWeight: 900, color: fin && fin >= n ? "var(--st-concluida)" : "var(--primary)" }}>{n} 🔧</div>}
          </button>;
        })}
      </div>
      <div className="mv-sec" style={{ textTransform: "none", fontSize: 14 }}><span style={{ textTransform: "capitalize" }}>{nomeDia(diaSel)}</span> · {dataBR(diaSel)} <i>{(porD[diaSel] || []).length}</i></div>
      {d === null ? <div style={card}>Carregando…</div> : (porD[diaSel] || []).length ? (porD[diaSel] || []).map(cartao) : <div style={{ ...card, ...suave }}>Nada marcado neste dia.</div>}
    </div>;
  }
  // o que fazer agora: a que está em andamento; senão, a próxima de hoje que ainda não terminou
  const deHoje = itens.filter(x => x.dia === hojeIso()), faltam = deHoje.filter(x => !x.finalizado);
  const agora = faltam.find(x => x.iniciado) || faltam[0];
  const horas = faltam.reduce((t, x) => t + Number(x.horas || 0), 0);
  return <div style={{ padding: "4px 2px" }}>
    <Saudacao resumo={!d ? "Carregando suas montagens…" : faltam.length ? plural(faltam.length, "montagem hoje", "montagens hoje") + (horas ? ", " + String(horas).replace(".", ",") + " h no total." : ".") : deHoje.length ? "Tudo feito por hoje. 👏" : "Nada marcado para hoje."} />
    {devol.length > 0 && <Aviso tom="verm" ic="↩️" t={plural(devol.length, "montagem devolvida", "montagens devolvidas") + " para ajuste"} s={devol[0].cliente + ": " + (devol[0].motivo || "veja o que falta")} on={() => abrir(devol[0].os)} />}
    {atrasadas.length > 0 && <div style={{ marginBottom: 10 }}>
      <div className="mv-sec" style={{ color: "#c0392b" }}>⏰ Montagens que passaram e não foram finalizadas <i>{atrasadas.length}</i></div>
      {atrasadas.map((x: any) => <div key={"at" + x.os} style={{ ...card, borderLeft: "5px solid #c0392b", background: "rgba(192,57,43,.05)", cursor: x.temFicha ? "pointer" : "default" }}
        onClick={() => { if (x.temFicha) abrir(x.os); else toast("O 360 ainda não tem a ficha desta O.S. — veja no Exact."); }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
          <b style={{ fontSize: 14.5, color: "#c0392b" }}>Era {nomeDia(x.dia)}, {dataBR(x.dia)}{x.inicio ? " · " + hora(x.inicio) : ""}</b>
          <span style={{ ...suave, fontSize: 12 }}>O.S. {x.numero} · há {plural(diasAtras(x.dia), "dia", "dias")}</span>
        </div>
        {x.iniciado ? <div style={{ fontSize: 12.5, fontWeight: 900, color: "#b45309", marginTop: 4 }}>🔧 Iniciada e ainda não finalizada</div> : <div style={{ fontSize: 12.5, fontWeight: 800, color: "#c0392b", marginTop: 4 }}>Não finalizada no app — toque para abrir e finalizar</div>}
        <div style={{ fontSize: 17, fontWeight: 900, marginTop: 4 }}>{x.cliente}</div>
        <div style={{ fontSize: 14, marginTop: 4, lineHeight: 1.35 }}>📍 {x.endereco || "—"}</div>
        {x.tipo && x.tipo !== "normal" && <div style={{ fontSize: 12, fontWeight: 800, color: "#a67c00", marginTop: 4 }}>🛠 {x.tipo === "assistencia" ? "Assistência" : "Avulsa"}</div>}
        <Telefones o={x} />
      </div>)}
      <div style={{ ...suave, fontSize: 12 }}>Se a montagem já foi feita, abra e finalize com as fotos. Se não foi feita, fale com a loja para reagendar.</div>
    </div>}
    {recentes.length > 0 && <div style={{ marginBottom: 10 }}><div className="mv-sec">💬 Suas conversas <i>{recentes.length}</i></div><LinhasConversa l={recentes} eu={conv.eu} /></div>}
    {sup.map(x => <Aviso key={x.id} tom={x.novasMontador ? "verm" : "ouro"} ic="🛟" t={x.novasMontador ? "O suporte respondeu" : x.estado === "atendendo" ? "Suporte em atendimento" : "Ajuda pedida, esperando resposta"} s={x.cliente + " · O.S. " + x.numero} on={() => abrirSuporte(x.id)} />)}
    {agora && <Heroi des="armario" rot={(agora.iniciado ? "Em andamento" : "Agora") + " · " + hora(agora.inicio) + (agora.fim ? " às " + hora(agora.fim) : "")} t={agora.cliente} s={<>O.S. {agora.numero}{agora.horas ? " · " + agora.horas + " h" : ""}<br />{agora.endereco || "sem endereço"}</>}
      on={agora.temFicha ? () => abrir(agora.os) : undefined}>
      {agora.temFicha ? <button type="button" className="pc-b" onClick={() => abrir(agora.os)}>{agora.iniciado ? "Continuar a montagem" : "▶️ Iniciar montagem"}</button> : <div style={{ fontSize: 13 }}>O 360 ainda não tem a ficha desta O.S. Veja no Exact.</div>}
      {agora.endereco && <a className="pc-b v" href={"https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(agora.endereco)} target="_blank" rel="noopener">🗺 Abrir rota</a>}
    </Heroi>}
    {d && d.montador && <Numeros itens={[{ n: faltam.length, l: "a fazer hoje", ic: "🔧" }, { n: deHoje.length - faltam.length, l: "feitas hoje", ic: "✅" }, { n: devol.length, l: devol.length === 1 ? "voltou para você" : "voltaram para você", ic: "📦", tom: devol.length ? "verm" : "ouro" }]} />}
    {blocoEnviados}
    {devol.length > 1 && blocoDevol}
    <Sec t="Sua agenda" />
    <Chips v={modo} set={setModo} ops={[["lista", "☰ Lista"], ["mes", "🗓 Calendário"]]} />
    <Chips v={dias} set={setDias} ops={[[1, "Hoje"], [7, "7 dias"], [15, "15 dias"]]} />
    {erro ? <div style={card}>{erro}</div>
      : !d ? <div style={card}>Carregando suas montagens…</div>
      : !d.montador ? <div style={card}>Seu usuário ainda não está ligado a um montador. Fale com a Gestão.</div>
      : !itens.length ? <div style={{ ...card, textAlign: "center", padding: 30 }}><div style={{ fontSize: 36 }}>🗓</div><b>Nada marcado {dias === 1 ? "para hoje" : "nos próximos " + dias + " dias"}.</b></div>
      : Object.keys(porDia).sort().map(dia => <div key={dia}>
        <div className="mv-sec" style={{ textTransform: "none", fontSize: 14 }}>
          <span style={{ textTransform: "capitalize" }}>{nomeDia(dia)}</span> · {dataBR(dia)} <i>{porDia[dia].length} · {porDia[dia].reduce((s, x) => s + Number(x.horas || 0), 0)} h</i>
        </div>
        <RotaDoDia l={porDia[dia]} />
        {porDia[dia].map((x: any, i: number) => <div key={x.os + "-" + i} style={{ ...card, borderLeft: "5px solid " + (COR[x.classe] || "var(--ink-faint)"), cursor: x.temFicha ? "pointer" : "default" }}
          onClick={() => { if (x.temFicha) abrir(x.os); else toast("O 360 ainda não tem a ficha desta O.S. — veja no Exact."); }}>
          <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
            <b style={{ fontSize: 15, color: "var(--primary)" }}>{hora(x.inicio)}{x.fim ? "–" + hora(x.fim) : ""}</b>
            <span style={{ ...suave, fontSize: 12 }}>O.S. {x.numero} · ⏱ {x.horas ?? "?"} h</span>
          </div>
          {x.finalizado ? <div style={{ fontSize: 12.5, fontWeight: 900, color: "var(--st-concluida)", marginTop: 4 }}>✅ Finalizada</div>
            : x.iniciado ? <div style={{ fontSize: 12.5, fontWeight: 900, color: "#b45309", marginTop: 4 }}>🔧 Em andamento</div>
            : x.dia === hojeIso() && x.temFicha ? <div style={{ fontSize: 12.5, fontWeight: 800, color: "#1f9c4d", marginTop: 4 }}>▶ Toque para abrir e iniciar</div> : null}
          <div style={{ fontSize: 17, fontWeight: 900, marginTop: 4 }}>{x.cliente}</div>
          <div style={{ fontSize: 14, marginTop: 4, lineHeight: 1.35 }}>📍 {x.endereco || "—"}</div>
          {x.tipo && x.tipo !== "normal" && <div style={{ fontSize: 12, fontWeight: 800, color: "#a67c00", marginTop: 4 }}>🛠 {x.tipo === "assistencia" ? "Assistência" : "Avulsa"}</div>}
          <Rota endereco={x.endereco} />
          <Telefones o={x} />
        </div>)}
      </div>)}
  </div>;
}

/* ═══════════════ 💰 FINANCEIRO */
/** nota fiscal: aparece quando a loja libera o fechamento; ele anexa o PDF, o XML ou a foto */
function MinhasNotas() {
  const [l, setL] = useState<any[]>([]); const [indo, setIndo] = useState(""); const [erro, setErro] = useState(""); const [todas, setTodas] = useState(false);
  const inp = useRef<HTMLInputElement>(null); const alvo = useRef<any>(null);
  const ler = () => A.mtMinhasNfs().then(x => setL(x || [])).catch((e: any) => setErro(e.message));
  useEffect(() => { ler(); }, []);
  const enviar = async (f?: File | null) => {
    const n = alvo.current; if (inp.current) inp.current.value = ""; if (!f || !n) return;
    setIndo(n.de); setErro("");
    try { await A.mtMinhaNfEnviar(n.de, n.ate, f); await ler(); } catch (e: any) { setErro(e.message); } finally { setIndo(""); }
  };
  if (!l.length) return erro ? <div style={{ ...card, color: "#c0392b" }}>{erro}</div> : null;
  const falta = (n: any) => !n.recebida_em && (!n.arquivo || n.devolvida_em);
  const ord = [...l.filter(falta), ...l.filter(n => !falta(n))]; const ver = todas ? ord : ord.slice(0, Math.max(2, l.filter(falta).length));
  return <>
    <div className="mv-sec">Nota fiscal {l.filter(falta).length > 0 && <i>{l.filter(falta).length}</i>}</div>
    <div style={{ ...suave, fontSize: 12.5, margin: "-4px 2px 8px" }}>Emita a nota com o valor total e anexe aqui: PDF, XML ou foto.</div>
    {erro && <div style={{ ...card, color: "#c0392b", fontWeight: 700 }}>{erro}</div>}
    <input ref={inp} type="file" accept="application/pdf,.pdf,.xml,text/xml,application/xml,image/*" style={{ display: "none" }} onChange={e => enviar(e.target.files?.[0])} />
    {ver.map(n => <div key={n.de + n.ate} style={{ ...card, borderLeft: "4px solid " + (n.recebida_em ? "var(--st-concluida)" : n.devolvida_em ? "#c0392b" : n.arquivo ? "var(--primary)" : "#b45309") }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}><b style={{ flex: 1 }}>{dataBR(n.de)} a {dataBR(n.ate)}</b><b style={{ fontSize: 18 }}>{moeda(n.valor)}</b></div>
      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 3, color: n.recebida_em ? "var(--st-concluida)" : n.devolvida_em ? "#c0392b" : n.arquivo ? "var(--primary)" : "#b45309" }}>
        {n.recebida_em ? "✅ Nota conferida pela loja" : n.devolvida_em ? "↩️ A loja pediu ajuste: " + n.devolvida_motivo : n.arquivo ? "📨 Enviada em " + dataBR(n.arquivo_em) + ". A loja vai conferir" : "Falta enviar a nota"}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {!n.recebida_em && <button style={bt(AZ, falta(n))} disabled={!!indo} onClick={() => { alvo.current = n; inp.current?.click(); }}>{indo === n.de ? "⏳ Enviando…" : n.arquivo ? "📎 Enviar outra no lugar" : "📎 Enviar nota fiscal"}</button>}
        {String(n.arquivo || "").startsWith("campo/") && <button style={bt(AZ, false)} onClick={() => A.abrirArquivoMontagem(n.arquivo).catch((e: any) => setErro(e.message))}>📄 Ver</button>}
      </div></div>)}
    {ord.length > ver.length && <button style={{ ...bt(AZ, false), width: "100%", marginBottom: 12 }} onClick={() => setTodas(true)}>Ver as outras ({ord.length - ver.length})</button>}
  </>;
}

export function MontFinanceiro() {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  useEffect(() => { A.mtMeuFinanceiro(8).then(setD).catch((e: any) => setErro(e.message)); }, []);
  if (erro) return <div style={card}>{erro}</div>;
  if (!d) return <div style={card}>Carregando seu financeiro…</div>;
  if (!d.montador) return <div style={card}>Seu usuário ainda não está ligado a um montador. Fale com a Gestão.</div>;
  const qs: any[] = d.quinzenas || [];
  const hoje = d.hoje;
  const proxima = qs.filter(q => q.pagar >= hoje && Number(q.receber) > 0).sort((a, b) => a.pagar.localeCompare(b.pagar))[0];
  const SIT: Record<string, [string, string]> = { aberta: ["em andamento", "var(--ink-soft)"], a_fechar: ["aguardando fechamento", "#b45309"], fechada: ["fechada", "#b45309"],
    enviada: ["enviada ao financeiro", "var(--primary)"], paga: ["paga", "var(--st-concluida)"] };
  return <div style={{ padding: "4px 2px" }}>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      <div style={{ ...card, marginBottom: 0 }}><div style={suave}>A receber</div><div style={{ fontSize: 22, fontWeight: 900 }}>{moeda(d.aReceber)}</div>
        <div style={{ ...suave, fontSize: 12 }}>{proxima ? "próximo: " + dataBR(proxima.pagar) + " · " + moeda(proxima.receber) : "nada pendente"}</div></div>
      <div style={{ ...card, marginBottom: 0 }}><div style={suave}>Na sua agenda</div><div style={{ fontSize: 22, fontWeight: 900 }}>{moeda(d.agenda?.valor)}</div>
        <div style={{ ...suave, fontSize: 12 }}>{d.agenda?.os || 0} O.S. ainda a montar</div></div>
    </div>
    <MinhasNotas />
    <div className="mv-sec">Quinzenas</div>
    <div style={{ ...suave, fontSize: 12, margin: "-4px 2px 8px" }}>Finalizadas de 10 a 24 → pagas no dia 10 · de 25 a 09 → pagas no dia 25.</div>
    {qs.map(q => {
      const [txt, cor] = SIT[q.situacao] || [q.situacao, "var(--ink-soft)"];
      const on = aberta === q.ref;
      return <div key={q.ref} style={{ ...card, cursor: "pointer" }} onClick={() => setAberta(on ? null : q.ref)}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1 }}>
            <b>{dataBR(q.de)} a {dataBR(q.ate)}</b>
            <div style={{ ...suave, fontSize: 12 }}>pagamento em {dataBR(q.pagar)} · {q.n} montagem(ns)</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 18, fontWeight: 900 }}>{moeda(q.receber)}</div>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: cor }}>{txt}</div>
          </div>
        </div>
        {on && <div style={{ marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
          {Number(q.aguardando) > 0 && <div style={{ ...suave, color: "#b45309" }}>⏳ {moeda(q.aguardando)} ainda aguardando aprovação</div>}
          {Number(q.descontos) > 0 && <div style={{ ...suave, color: "#c0392b" }}>− {moeda(q.descontos)} em descontos</div>}
          {(q.ordens || []).map((o: any, i: number) => <div key={i} style={{ display: "flex", gap: 8, padding: "5px 0", borderBottom: "1px solid var(--line-soft)", fontSize: 13.5 }}>
            <span style={{ flex: 1 }}>{o.os}{o.desc ? " · " + o.desc : ""}<br /><span style={{ ...suave, fontSize: 11.5 }}>{dataBR(o.dia)} · {String(o.status || "").toLowerCase()}</span></span>
            <b>{moeda(o.total)}</b>
          </div>)}
          {!(q.ordens || []).length && <div style={suave}>Nenhuma montagem finalizada nesta quinzena ainda.</div>}
        </div>}
      </div>;
    })}
  </div>;
}

/* ═══════════════ 🧾 HISTÓRICO */
export function MontHistorico({ abrir }: { abrir?: (os: number) => void } = {}) {
  const [dias, setDias] = useState(30);
  const [l, setL] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { setL(null); A.mtMeuHistorico(dias).then(x => setL(x || [])).catch((e: any) => setErro(e.message)); }, [dias]);
  const total = (l || []).reduce((s, x) => s + Number(x.total || 0), 0);
  return <div style={{ padding: "4px 2px" }}>
    <Chips v={dias} set={setDias} ops={[[30, "30 dias"], [90, "90 dias"], [180, "6 meses"]]} />
    {erro ? <div style={card}>{erro}</div> : l === null ? <div style={card}>Carregando…</div>
      : !l.length ? <div style={{ ...card, textAlign: "center" }}>Nenhuma montagem neste período.</div>
      : <>
        <div style={{ ...suave, margin: "2px 2px 8px" }}>{l.length} montagem(ns) · {moeda(total)}</div>
        {l.map((x, i) => {
          const pago = /PAGAMENTO EFETUADO/i.test(x.status);
          return <div key={i} onClick={() => x.app && x.osId && abrir?.(x.osId)} style={{ ...card, borderLeft: "4px solid " + (pago ? "var(--st-concluida)" : x.app ? "var(--primary)" : "#b45309"), cursor: x.app ? "pointer" : "default" }}>
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{x.cliente || x.desc || x.os}</b>
                <div style={{ ...suave, fontSize: 12 }}>O.S. {x.os} · montada {dataBR(x.montagem)}{x.app && x.hora ? " às " + horaLocal(x.hora) : ""}{x.finalizada && x.finalizada !== x.montagem ? " · finalizada " + dataBR(x.finalizada) : ""}</div>
                {x.app && <div style={{ fontSize: 12, fontWeight: 800, color: "var(--primary)", marginTop: 2 }}>📱 finalizada por você no app · 📷 {x.fotos} foto{x.fotos === 1 ? "" : "s"}</div>}
              </div>
              <div style={{ textAlign: "right" }}><b>{moeda(x.total)}</b>
                <div style={{ fontSize: 11, fontWeight: 800, color: pago ? "var(--st-concluida)" : "#b45309" }}>{pago ? "paga" : String(x.status || "").toLowerCase()}</div></div>
            </div>
          </div>;
        })}
      </>}
  </div>;
}

/* ═══════════════ 🛠 ASSISTÊNCIAS */
export function MontAssistencias({ abrir }: { abrir: (os: number) => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { A.mtMinhasAssistencias().then(setD).catch((e: any) => setErro(e.message)); }, []);
  if (erro) return <div style={card}>{erro}</div>;
  if (!d) return <div style={card}>Carregando…</div>;
  const hoje = hojeIso();
  const proximas = (d.agenda || []).filter((x: any) => x.dia >= hoje), feitas = (d.agenda || []).filter((x: any) => x.dia < hoje);
  const linha = (x: any, i: number) => <div key={i} style={{ ...card, borderLeft: "4px solid #d9a400", cursor: x.temFicha ? "pointer" : "default" }} onClick={() => x.temFicha && abrir(x.os)}>
    <div style={{ display: "flex", gap: 8 }}><b style={{ flex: 1 }}>{x.cliente || "—"}</b><span style={{ ...suave, fontSize: 12 }}>{dataBR(x.dia)} {hora(x.inicio)}</span></div>
    <div style={{ ...suave, fontSize: 12 }}>O.S. {x.numero} · {x.tipo === "avulsa" ? "avulsa" : "assistência"} · {statusTxt(x.status)}</div>
    {x.endereco && <div style={{ fontSize: 13.5, marginTop: 4 }}>📍 {x.endereco}</div>}
  </div>;
  return <div style={{ padding: "4px 2px" }}>
    <div className="mv-sec">Na sua agenda <i>{proximas.length}</i></div>
    {proximas.length ? proximas.map(linha) : <div style={{ ...card, ...suave }}>Nenhuma assistência marcada para você.</div>}
    <div className="mv-sec">Abertas a partir das suas montagens <i>{(d.abertas || []).length}</i></div>
    <div style={{ ...suave, fontSize: 12, margin: "-4px 2px 8px" }}>Chamados de assistência que nasceram de O.S. que você montou e ainda não foram resolvidos.</div>
    {(d.abertas || []).length ? d.abertas.map((x: any, i: number) => <div key={i} style={{ ...card, borderLeft: "4px solid #c0392b" }}>
      <b>{x.cliente || "—"}</b>
      <div style={{ ...suave, fontSize: 12 }}>{String(x.titulo || "").split("|")[0].trim()} · aberta {dataBR(x.criada)} · {statusTxt(x.status)}</div>
      {x.motivo && <div style={{ fontSize: 13.5, marginTop: 4 }}>{x.motivo}</div>}
    </div>) : <div style={{ ...card, ...suave }}>Nenhuma assistência aberta das suas montagens. 👏</div>}
    {feitas.length > 0 && <><div className="mv-sec">Últimos 30 dias <i>{feitas.length}</i></div>{feitas.reverse().map(linha)}</>}
  </div>;
}

/* ═══════════════ 📊 PAINEL DO MONTADOR */
export function MontPainel({ ir }: { ir: (aba: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { A.mtMeuPainel().then(setD).catch((e: any) => setErro(e.message)); }, []);
  const atrasadas = useAtrasadas();
  if (erro) return <div style={card}>{erro}</div>;
  if (!d) return <div style={card}>Carregando seu painel…</div>;
  if (!d.montador) return <div style={card}>Seu usuário ainda não está ligado a um montador. Fale com a Gestão.</div>;
  const k = (n: any, t: string, cor = "var(--ink)", sub?: string, onClick?: () => void) => <div onClick={onClick} style={{ ...card, marginBottom: 0, cursor: onClick ? "pointer" : "default" }}>
    <div style={{ fontSize: 24, fontWeight: 900, color: cor, lineHeight: 1.1 }}>{n}</div>
    <div style={{ fontSize: 12.5, fontWeight: 700 }}>{t}</div>{sub && <div style={{ ...suave, fontSize: 11.5 }}>{sub}</div>}</div>;
  const g = (c: any[]) => <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{c}</div>;
  const nomeMes = new Date().toLocaleDateString("pt-BR", { month: "long" });
  const dif = Number(d.mes.valor) - Number(d.mesAnterior.valor);
  const ST: Record<string, string> = { ASSEMBLE_PENDING_SCHEDULE: "voltou para você · a agendar", ASSEMBLE_WAITING_PARTS: "aguardando peça", ASSEMBLE_TECHNICAL_ASSISTANCE: "com a assistência técnica", ASSEMBLE_PENDING: "agendada" };
  return <div style={{ padding: "4px 2px" }}>
    {atrasadas.length > 0 && <Aviso tom="verm" ic="⏰" t={plural(atrasadas.length, "montagem passou e não foi finalizada", "montagens passaram e não foram finalizadas")} s={atrasadas[0].cliente + " · era " + dataBR(atrasadas[0].dia) + " — toque para ver na agenda"} on={() => ir("magenda")} />}
    <div className="mv-sec">Hoje</div>
    {g([k(d.hoje.total - d.hoje.andamento - d.hoje.finalizadas, "a fazer", "var(--primary)", undefined, () => ir("magenda")),
        k(d.hoje.andamento, "🔧 em andamento", "#b45309"), k(d.hoje.finalizadas, "✅ finalizadas", "var(--st-concluida)"), k(d.aFazer.os, "na agenda daqui pra frente", "var(--ink)", moeda(d.aFazer.valor))])}
    <div className="mv-sec" style={{ textTransform: "none" }}>Seu mês ({nomeMes})</div>
    {g([k(d.mes.n, "montagens finalizadas", "var(--ink)", moeda(d.mes.valor)),
        k(d.mes.pagas, "já aprovadas/pagas", "var(--st-concluida)", d.mes.aguardando + " aguardando aprovação"),
        k(d.mesAnterior.n, "no mês passado", "var(--ink-soft)", moeda(d.mesAnterior.valor)),
        k((dif >= 0 ? "+" : "") + moeda(dif), "comparado ao mês passado", dif >= 0 ? "var(--st-concluida)" : "#c0392b", undefined, () => ir("mfin"))])}
    <div className="mv-sec">Assistências</div>
    {g([k(d.pedidos.total, "pedidas por você no app", "var(--ink)", d.pedidos.abertos + " aguardando a assistência", () => ir("massist")),
        k(d.assist.voltaram, "voltaram para você", "#c0392b", "prontas para agendar e finalizar", () => ir("massist")),
        k(d.assist.peca, "aguardando peça", "#b45309"),
        k(d.assist.tecnica, "com a assistência técnica", "var(--ink-soft)")])}
    {(d.assist.lista || []).length > 0 && <div style={{ marginTop: 10 }}>
      {(d.assist.lista || []).map((x: any, i: number) => <div key={i} style={{ ...card, borderLeft: "4px solid " + (x.status === "ASSEMBLE_PENDING_SCHEDULE" ? "#c0392b" : "#d9a400") }}>
        <b>{x.cliente || "—"}</b>
        <div style={{ ...suave, fontSize: 12 }}>O.S. {x.numero} · aberta {dataBR(x.criada)} · <b>{ST[x.status] || x.status}</b></div>
      </div>)}
      <div style={{ ...suave, fontSize: 12 }}>As que "voltaram para você" já podem ser agendadas: combine com o cliente ou peça para a loja agendar.</div>
    </div>}
  </div>;
}
