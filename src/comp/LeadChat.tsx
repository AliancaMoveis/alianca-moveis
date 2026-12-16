// CHAT DOS LEADS (marketing): as atendentes conversam com os clientes do WhatsApp do marketing dentro do 360.
// Três telas: Chat (estilo WhatsApp), Painel (números do atendimento) e Controle (regras da supervisão).
// Tudo que o banco devolve já vem filtrado pelo que a pessoa pode ver (RLS); aqui só se desenha.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { somLigado } from "../lib/preferencias";
import { A } from "../lib/acoes";
import { SelRespMkt } from "./RespMkt";

const SUPA = (import.meta as any).env?.VITE_SUPABASE_URL || "https://byunwadtkvgwqnlxhpcn.supabase.co";
const KOMMO_LEAD = (id: any) => `https://aliancamoveis.kommo.com/leads/detail/${id}`;

const hhmm = (iso: string) => { const d = new Date(iso); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const quando = (iso: string) => {
  if (!iso) return ""; const d = new Date(iso), h = new Date();
  if (d.toDateString() === h.toDateString()) return hhmm(iso);
  const o = new Date(); o.setDate(o.getDate() - 1); if (d.toDateString() === o.toDateString()) return "ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
const diaRot = (iso: string) => {
  const d = new Date(iso), h = new Date(); if (d.toDateString() === h.toDateString()) return "Hoje";
  const o = new Date(); o.setDate(o.getDate() - 1); if (d.toDateString() === o.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
};
const fone = (s: string) => { const d = String(s || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) { const x = d.slice(2); return `(${x.slice(0, 2)}) ${x.slice(2, x.length - 4)}-${x.slice(-4)}`; } return d || ""; };
const CORES = ["#00864E", "#8e44ad", "#0f8a8a", "#c2410c", "#00864E", "#b8802a", "#d1478f", "#4b6bd6", "#7a5bb5", "#0e7490"];
const cor = (s: string) => { let h = 0; for (const ch of s || "") h = (h * 31 + ch.charCodeAt(0)) >>> 0; return CORES[h % CORES.length]; };
const nomeDe = (c: any) => c.nome || fone(c.telefone) || "Cliente " + String(c.chat_id || "").slice(0, 6);
const horasDesde = (iso: string) => (Date.now() - new Date(iso).getTime()) / 36e5;
const espera = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? m + " min" : m < 1440 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : Math.floor(m / 1440) + " d"; };

let bip: AudioContext | null = null;
function tocar() { // "gotinha" suave (duas notas curtas e macias); só toca com a tela do chat aberta
  try {
    if (!somLigado()) return;
    bip = bip || new (window as any).AudioContext();
    const c = bip!, t0 = c.currentTime;
    [[659, 0], [880, 0.11]].forEach(([f, d]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.06, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.28);
      o.connect(g); g.connect(c.destination); o.start(t0 + d); o.stop(t0 + d + 0.3);
    });
  } catch { /* sem som */ }
}

async function enviarPeloChat(corpo: any, funcao = "chat-leads-enviar") {
  const { data } = await sb.auth.getSession();
  const r = await fetch(`${SUPA}/functions/v1/${funcao}`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token || ""), apikey: (sb as any).supabaseKey || "" },
    body: JSON.stringify(corpo),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || "Não foi possível enviar");
  return d;
}

// WhatsApp não aceita webm: converte a gravação do navegador para MP3 antes de mandar
async function paraMp3(b: Blob): Promise<Blob> {
  const lame: any = await import("lamejs");
  const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ctx = new Ctx();
  const ab = await ctx.decodeAudioData(await b.arrayBuffer());
  const f = ab.getChannelData(0), pcm = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
  const enc = new (lame.Mp3Encoder || lame.default.Mp3Encoder)(1, ab.sampleRate, 96);
  const partes: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += 1152) { const x = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (x.length) partes.push(new Uint8Array(x)); }
  const fim = enc.flush(); if (fim.length) partes.push(new Uint8Array(fim));
  ctx.close?.();
  return new Blob(partes as BlobPart[], { type: "audio/mpeg" });
}

const CSS = `
.lc{display:grid;grid-template-columns:340px minmax(0,1fr) 270px;grid-template-rows:minmax(0,1fr);height:var(--lc-h,calc(100dvh - 32px));background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden;box-shadow:var(--shadow)}
.lc>*{min-height:0;min-width:0}
.lc.sem-ficha{grid-template-columns:340px minmax(0,1fr)}
.lc-lista{border-right:1px solid var(--line);display:flex;flex-direction:column;min-width:0;background:var(--surface)}
.lc-top{flex:none;padding:10px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:7px}
.lc-top input,.lc-top select{width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:13.5px}
.lc-abas{display:flex;gap:5px;flex-wrap:wrap}
.lc-abas button{border:1px solid var(--line);background:var(--surface);color:var(--ink-soft);padding:5px 10px;border-radius:99px;font-size:12.5px;font-weight:600}
.lc-abas button.on{background:var(--primary);color:var(--primary-ink);border-color:var(--primary)}
.lc-abas button i{font-style:normal;opacity:.75;margin-left:4px}
.lc-itens{overflow-y:auto;flex:1;min-height:0;overscroll-behavior:contain;scrollbar-gutter:stable}
.lc-item{display:flex;gap:10px;padding:10px 12px;border:0;border-bottom:1px solid var(--line-soft);width:100%;text-align:left;background:transparent;color:var(--ink);cursor:pointer;border-left:3px solid transparent}
.lc-item:hover{background:var(--surface-2)} .lc-item.on{background:var(--primary-soft)}
.lc-item.espera{border-left-color:#e08a00}
.lc-av{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;flex:none}
.lc-corpo{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px}
.lc-l1{display:flex;gap:6px;align-items:baseline} .lc-l1 b{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14.5px} .lc-l1 small{color:var(--ink-faint);font-size:11.5px}
.lc-l2{display:flex;gap:6px;align-items:center} .lc-l2 span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink-soft);font-size:13px}
.lc-n{background:#00864E;color:#fff;border-radius:99px;min-width:19px;height:19px;font-size:11.5px;font-weight:700;display:grid;place-items:center;padding:0 5px}
.lc-tag{font-size:10.5px;color:var(--ink-faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lc-vazio{padding:30px 16px;text-align:center;color:var(--ink-faint);font-size:13.5px}
.lc-conv{display:flex;flex-direction:column;min-width:0;background:#EDF7F1}
:root[data-tema="escuro"] .lc-conv,.escuro .lc-conv{background:#0d141a}
.lc-cab{flex:none;background:var(--surface);border-bottom:1px solid var(--line);padding:9px 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.lc-cab .t{flex:1;min-width:140px} .lc-cab .t b{display:block;font-size:15px} .lc-cab .t small{color:var(--ink-faint);font-size:12px}
.lc-cab .bt{display:flex;gap:6px;flex-wrap:wrap}
.lc-b{border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:6px 10px;border-radius:8px;font-size:12.5px;font-weight:600;cursor:pointer}
.lc-b.pri{background:var(--primary);color:var(--primary-ink);border-color:var(--primary)} .lc-b:disabled{opacity:.5}
.lc-msgs{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;display:flex;flex-direction:column;gap:3px}
.lc-dia{align-self:center;background:var(--surface);color:var(--ink-soft);font-size:11.5px;padding:3px 10px;border-radius:8px;margin:8px 0;box-shadow:0 1px 1px #0002}
.lc-sys{align-self:center;background:#fff7d6;color:#6b5a00;font-size:12px;padding:3px 10px;border-radius:8px;margin:4px 0;text-align:center;max-width:80%}
.lc-m{max-width:min(78%,560px);padding:8px 11px 5px;border-radius:10px;font-size:15.5px;line-height:1.35;box-shadow:0 1px 1px #0002;word-break:break-word;white-space:pre-wrap;position:relative}
.lc-m.in{align-self:flex-start;background:#fff;color:#111;border-top-left-radius:2px}
.lc-m.out{align-self:flex-end;background:#D3F3DF;color:#111;border-top-right-radius:2px}
.lc-m.kommo{background:#F1F8F4;font-size:12.5px;color:#555}
.lc-m .au{display:block;font-size:11.5px;font-weight:700;color:#0f7a5c;margin-bottom:1px}
.lc-m .h{display:block;text-align:right;font-size:10.5px;color:#667;margin-top:1px;white-space:nowrap}
.lc-m .h.err{color:#c0392b;font-weight:700}
.lc-m img,.lc-m video{max-width:100%;max-height:340px;border-radius:7px;display:block;cursor:pointer}
.lc-m img.fig{max-height:140px;cursor:default}
.lc-m audio{width:240px;max-width:100%;height:38px;display:block}
.lc-arq{display:flex;gap:8px;align-items:center;background:#0001;border-radius:7px;padding:8px 10px;color:inherit;text-decoration:none;font-size:13.5px}
.lc-comp{flex:none;background:var(--surface);border-top:1px solid var(--line);padding:12px 14px 14px;display:flex;gap:8px;align-items:flex-end}
.lc-cx{flex:1;min-width:0;display:flex;align-items:flex-end;gap:2px;background:var(--surface-2);border:1.5px solid var(--line);border-radius:26px;padding:4px 6px;transition:border-color .15s,box-shadow .15s}
.lc-cx:focus-within{border-color:var(--primary);box-shadow:0 0 0 4px color-mix(in srgb,var(--primary) 14%,transparent);background:var(--surface)}
.lc-nota{flex:none;background:var(--surface-2);color:var(--ink-soft);font-size:12px;padding:5px 14px;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap}
.lc-nota b{color:var(--ink)}
.lc-comp textarea{flex:1;min-width:0;resize:none;border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;padding:11px 6px!important;text-indent:0;font:inherit;font-size:16px;line-height:1.4;color:var(--ink);height:45px;max-height:180px;min-height:45px;overflow-y:auto}
.lc-ic{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:0;background:transparent;color:var(--ink-soft);font-size:19px;flex:none;cursor:pointer}
.lc-ic:hover{background:var(--surface-2)} .lc-ic.env{background:#00864E;color:#fff;width:52px;height:52px;box-shadow:0 6px 16px #00864e44} .lc-ic.env:disabled{opacity:.6} .lc-ic.rec{background:#d6342c;color:#fff}
.lc-aviso{flex:none;background:#fff3cd;color:#7a5b00;padding:9px 14px;font-size:13px;text-align:center;border-top:1px solid #ecd98a}
.lc-aviso.ver{background:#E4F1FD;color:#155C9C;border-color:#B5D6F2}
.lc-ficha{border-left:1px solid var(--line);padding:14px;overflow:auto;background:var(--surface);font-size:13.5px}
.lc-ficha h4{margin:14px 0 5px;font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-faint)}
.lc-ficha .nm{display:flex;gap:10px;align-items:center} .lc-ficha .nm b{font-size:16px}
.lc-ficha code{font-size:11.5px;background:var(--surface-2);padding:1px 5px;border-radius:5px;word-break:break-all}
.lc-ficha a.lc-b{display:block;text-align:center;text-decoration:none;margin-top:8px}
.lc-voltar{display:none}
.lc-mod{position:fixed;inset:0;background:#0007;display:grid;place-items:center;z-index:60;padding:16px}
.lc-mod-cx{background:var(--surface);border:1px solid var(--line);border-radius:14px;width:min(520px,100%);max-height:90vh;display:flex;flex-direction:column;box-shadow:0 18px 50px #0004}
.lc-mod-cab{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 16px;border-bottom:1px solid var(--line);font-size:16px}
.lc-mod-corpo{padding:14px 16px;overflow:auto;display:flex;flex-direction:column;gap:4px}
.lc-mod-corpo label{font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-faint);margin-top:9px;font-weight:700}
.lc-mod-corpo input,.lc-mod-corpo textarea,.lc-mod-corpo select{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:15px}
.lc-opc{display:flex;gap:7px;flex-wrap:wrap;margin-top:3px}
.lc-opc button{flex:1;min-width:120px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);padding:10px;border-radius:9px;font-size:14px;font-weight:600;cursor:pointer}
.lc-opc button.on{background:var(--primary);color:var(--primary-ink);border-color:var(--primary)}
.lc-mod-pe{display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid var(--line)}
.lc-vazio-conv{margin:auto;color:var(--ink-faint);text-align:center;padding:30px}
@media (max-width:1100px){.lc{grid-template-columns:320px minmax(0,1fr)} .lc-ficha{display:none}}
@media (max-width:760px){
  .lc,.lc.sem-ficha{grid-template-columns:1fr;height:var(--lc-h,calc(100dvh - 175px));border-radius:0;border-left:0;border-right:0}
  .lc.mostra-conv .lc-lista{display:none} .lc:not(.mostra-conv) .lc-conv{display:none}
  .lc-voltar{display:inline-block}
}
.lcp-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin:12px 0}
.lcp-t{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.lcp-t b{display:block;font-size:26px;line-height:1.1} .lcp-t span{font-size:12.5px;color:var(--ink-soft)}
.lcp-t.alerta b{color:#c0392b}
.lcp-barras{display:flex;align-items:flex-end;gap:6px;height:130px;padding:8px 0}
.lcp-barras div{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:0}
.lcp-barras i{display:block;width:100%;border-radius:4px 4px 0 0;min-height:2px}
.lcp-barras small{font-size:10.5px;color:var(--ink-faint)}
.lcp-tab{width:100%;border-collapse:collapse;font-size:13.5px;background:var(--surface);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.lcp-tab th{background:var(--surface-2);text-align:left;font-size:11.5px;text-transform:uppercase;letter-spacing:.03em;color:var(--ink-faint);padding:8px 10px}
.lcp-tab td{padding:8px 10px;border-top:1px solid var(--line-soft)}
.lcc-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px;margin:12px 0}
.lcc-card h3{margin:0 0 4px;font-size:16px} .lcc-card p{margin:0 0 10px;color:var(--ink-soft);font-size:13px}
.lcc-linha{display:grid;grid-template-columns:minmax(160px,1.4fr) minmax(130px,1fr) minmax(130px,1fr) 70px;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line-soft)}
.lcc-linha input,.lcc-linha select,.lcc-card input[type=number],.lcc-card select{padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:13.5px;min-width:0}
.lcc-linha small{color:var(--ink-faint);font-size:11.5px;display:block}
.lcc-eq{display:grid;grid-template-columns:minmax(120px,1.2fr) repeat(5,minmax(70px,.6fr));gap:8px;align-items:center;padding:7px 0;border-top:1px solid var(--line-soft);font-size:13px}
.lcc-eq label{display:flex;gap:5px;align-items:center;justify-content:center;font-size:12px;color:var(--ink-soft)}
.lcc-eq.h{font-size:11px;text-transform:uppercase;color:var(--ink-faint);border-top:0}
@media (max-width:760px){.lcc-linha{grid-template-columns:1fr 1fr} .lcc-eq{grid-template-columns:1fr 1fr 1fr}}
`;
function Estilo() { return <style>{CSS}</style>; }

// ---------- anexos: link assinado do balde privado ----------
function useUrls() {
  const cache = useRef<Record<string, string>>({});
  const [, forca] = useState(0);
  const pedir = useCallback(async (paths: string[]) => {
    const falta = paths.filter(p => p && !cache.current[p]);
    if (!falta.length) return;
    const { data } = await sb.storage.from("lead-chat").createSignedUrls(falta, 3600);
    (data || []).forEach((x: any) => { if (x.signedUrl && x.path) cache.current[x.path] = x.signedUrl; });
    forca(n => n + 1);
  }, []);
  return { url: (p: string) => cache.current[p] || "", pedir };
}

function Balao({ m, url }: { m: any; url: (p: string) => string }) {
  const a = m.anexo || {}, src = a.path ? url(a.path) : a.link || "";
  const t = m.tipo || "text";
  const midia = (() => {
    if (t === "text" && !a.path && !a.link) return null;
    if (a.erro && !src) return <span className="lc-arq">⚠ {a.erro}</span>;
    if (t === "picture") return src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={a.nome || "foto"} loading="lazy" /></a> : <span className="lc-arq">📷 carregando…</span>;
    if (t === "sticker") return src ? <img className="fig" src={src} alt="figurinha" loading="lazy" /> : <span>Figurinha</span>;
    if (t === "voice" || t === "audio") return src ? <audio controls preload="none" src={src} /> : <span className="lc-arq">🎤 carregando áudio…</span>;
    if (t === "video") return src ? <video controls preload="metadata" src={src} /> : <span className="lc-arq">🎥 carregando…</span>;
    if (a.path || a.link) return <a className="lc-arq" href={src || "#"} target="_blank" rel="noreferrer">📎 {a.nome || "Arquivo"}</a>;
    return null;
  })();
  const kommo = m.autor_nome === "Kommo";
  const ehSaida = m.dir === "out";
  const texto = m.texto && !(m.dir === "out" && (t === "picture" || t === "voice" || t === "audio" || t === "video" || t === "file") && false) ? m.texto : "";
  return <div className={"lc-m " + (ehSaida ? "out" : "in") + (kommo ? " kommo" : "")}>
    {ehSaida && m.autor_nome && !kommo && <span className="au">{m.autor_nome}</span>}
    {midia}{texto && <div>{texto}</div>}
    <span className={"h" + (m.status === "falhou" ? " err" : "")} title={m.erro || ""}>
      {m.status === "falhou" ? "⚠ não enviada — " + (m.erro || "") : hhmm(m.criada_em)}{ehSaida && m.status === "ok" ? " ✓" : ""}{m.status === "enviando" ? " ⏳" : ""}</span>
  </div>;
}

// ================= CHAT =================

/** Agendar o cliente sem sair da conversa: mesma sequência do "Novo cliente" do marketing,
 *  já com o nome e o telefone do lead preenchidos. Ao terminar, deixa o aviso na conversa. */
function AgendarAqui({ conv, fechar, feito }: { conv: any; fechar: () => void; feito: (id: string) => void }) {
  const { R, toast, recarregar } = useApp() as any;
  const tipos = Object.entries(R.TIPOS).filter(([k, t]: any) => t.presale && R.podeCriarTipo(k)) as [string, any][];
  const tDireto = tipos.find(([, t]) => t.direto), tCons = tipos.find(([, t]) => !t.direto);
  const [tipo, setTipo] = useState<string>(tDireto ? tDireto[0] : tCons ? tCons[0] : "");
  const direto = !!(R.TIPOS[tipo] && R.TIPOS[tipo].direto);
  const [f, setF] = useState<any>({ cliente: nomeDe(conv), telefone: conv.telefone || "", produto: "", motivo: "", email: "", dataVisita: "", endereco: "" });
  const [linha, setLinha] = useState(""); const [querProj, setQuerProj] = useState(""); const [resp, setResp] = useState("");
  const [env, setEnv] = useState(false);
  const set = (k: string) => (e: any) => setF((x: any) => ({ ...x, [k]: e.target.value }));

  async function salvar() {
    if (!tipo) return toast("Escolha o tipo de agendamento");
    if (!f.cliente.trim()) return toast("Informe o nome do cliente");
    if (String(f.telefone).replace(/\D/g, "").length < 10) return toast("Informe o telefone com DDD");
    if (!f.produto.trim()) return toast("Informe o ambiente de interesse");
    if (direto && !f.dataVisita) return toast("Informe a data e o horário na loja");
    if (direto && !linha) return toast("Informe se o cliente procura linha pronta ou planejado");
    if (direto && !querProj) return toast("Informe se o cliente quer projeto pronto");
    setEnv(true);
    try {
      const id = await A.criarChamado({ tipo, cliente: f.cliente.trim(), telefone: f.telefone, produto: f.produto.trim(),
        motivo: f.motivo.trim(), email: f.email, dataVisita: f.dataVisita, endereco: direto ? "" : f.endereco,
        consultorId: "", clienteDoc: "", pedido: "", dataVenda: "", pedidoFabrica: "", fabrica: "", prazoTatico: "", slaManual: "",
        querProjeto: direto ? querProj : "", linhaPronta: direto ? linha : "", responsavelId: resp });
      await sb.rpc("lc_nota", { p_id: conv.id, p_texto: "📅 Cliente agendado por " + (R.me()?.nome || "") + " · ficha " + id, p_chamado: id })
        .then(() => null, () => null);   // o aviso é um extra: se falhar, o agendamento vale do mesmo jeito
      toast("Cliente agendado ✓ " + id);
      recarregar?.();
      feito(id);
    } catch (e: any) { toast(e?.message || "Não foi possível agendar"); }
    finally { setEnv(false); }
  }

  return <div className="lc-mod" onClick={e => { if (e.target === e.currentTarget) fechar(); }}>
    <div className="lc-mod-cx">
      <div className="lc-mod-cab"><b>📅 Agendar {nomeDe(conv)}</b><button className="lc-b" onClick={fechar}>✕</button></div>
      <div className="lc-mod-corpo">
        <label>Tipo de agendamento</label>
        <div className="lc-opc">
          {tDireto && <button className={tipo === tDireto[0] ? "on" : ""} onClick={() => setTipo(tDireto[0])}>🏬 Direto na loja</button>}
          {tCons && <button className={tipo === tCons[0] ? "on" : ""} onClick={() => setTipo(tCons[0])}>📍 Visita do consultor</button>}
        </div>
        <label>Nome do cliente *</label><input value={f.cliente} onChange={set("cliente")} />
        <label>Telefone *</label><input value={f.telefone} onChange={set("telefone")} />
        <label>Ambiente de interesse *</label><input value={f.produto} onChange={set("produto")} placeholder="Cozinha, quarto, sala…" />
        {direto && <>
          <label>Data e horário na loja *</label><input type="datetime-local" value={f.dataVisita} onChange={set("dataVisita")} />
          <label>O cliente procura o quê? *</label>
          <div className="lc-opc">
            <button className={linha === "sim" ? "on" : ""} onClick={() => setLinha("sim")}>🛋 Linha pronta</button>
            <button className={linha === "nao" ? "on" : ""} onClick={() => setLinha("nao")}>📐 Planejado</button>
          </div>
          <label>Cliente quer projeto pronto? *</label>
          <div className="lc-opc">
            <button className={querProj === "sim" ? "on" : ""} onClick={() => setQuerProj("sim")}>Sim</button>
            <button className={querProj === "nao" ? "on" : ""} onClick={() => setQuerProj("nao")}>Não</button>
          </div>
        </>}
        {!direto && <><label>Endereço da visita</label><input value={f.endereco} onChange={set("endereco")} /></>}
        <label>Responsável do marketing</label><SelRespMkt valor={resp} mudar={setResp} />
        <label>Observação</label><textarea rows={2} value={f.motivo} onChange={set("motivo")} placeholder="O que o cliente contou no WhatsApp" />
      </div>
      <div className="lc-mod-pe">
        <button className="lc-b" onClick={fechar} disabled={env}>Cancelar</button>
        <button className="lc-b pri" onClick={salvar} disabled={env}>{env ? "Agendando…" : "Agendar cliente"}</button>
      </div>
    </div>
  </div>;
}

export function LeadChat() {
  const { R, toast } = useApp() as any;
  const eu: string = R.currentUserId;
  const [convs, setConvs] = useState<any[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [equipe, setEquipe] = useState<any[]>([]);
  const [regras, setRegras] = useState<Record<string, string>>({});
  const [aba, setAba] = useState<"minhas" | "fila" | "todas" | "fim">("todas");
  const [aberto, setAberto] = useState(true);
  const [camp, setCamp] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string>("");
  const [msgs, setMsgs] = useState<any[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [gravando, setGravando] = useState<number>(-1);
  const [agendando, setAgendando] = useState(false);
  const urls = useUrls();
  const fimRef = useRef<HTMLDivElement>(null);
  const convRef = useRef<any[]>([]); convRef.current = convs;
  const selRef = useRef(""); selRef.current = sel;
  const rec = useRef<{ mr: MediaRecorder; partes: Blob[]; t: any; cancelado?: boolean } | null>(null);
  const arqRef = useRef<HTMLInputElement>(null);
  const txtRef = useRef<HTMLTextAreaElement>(null);
  // a caixa cresce com o texto e volta ao tamanho de uma linha depois de enviar
  useEffect(() => { const t = txtRef.current; if (t) { t.style.height = "45px"; t.style.height = Math.min(180, t.scrollHeight) + "px"; } }, [texto, sel]);
  useEffect(() => { if (sel && window.innerWidth > 760) setTimeout(() => txtRef.current?.focus({ preventScroll: true }), 60); }, [sel]);
  const gerencia = R.ehGestao() || R.mySetores().includes("marketing_supervisao");
  const [focoTime, setFocoTime] = useState<string>("");   // campanha única definida pela supervisão
  useEffect(() => { sb.rpc("lc_modo_aberto").then(({ data }: any) => { if (typeof data === "boolean") setAberto(data); }); }, []);
  useEffect(() => { const h = document.documentElement; const o = h.style.overflow; h.style.overflow = "hidden"; window.scrollTo(0, 0); return () => { h.style.overflow = o; }; }, []);
  // a altura fixa em 100dvh empurrava a caixa de digitação para fora da tela, porque o cabeçalho
  // do sistema fica acima. Mede onde o bloco realmente começa e ocupa só o que sobra.
  const caixaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const medir = () => {
      const el = caixaRef.current; if (!el) return;
      const topo = el.getBoundingClientRect().top + window.scrollY;
      const vis = window.visualViewport?.height || window.innerHeight;   // no celular, desconta o teclado aberto
      const barra = document.querySelector(".mv-tabs") as HTMLElement | null;
      el.style.setProperty("--lc-h", Math.max(300, vis - topo - (barra && vis > window.innerHeight - 120 ? barra.offsetHeight + 34 : 10)) + "px");
    };
    // faixa de aviso que aparece ou some acima do chat muda onde ele começa
    const ro = new ResizeObserver(medir); const pai = caixaRef.current?.closest("main"); if (pai) Array.from(pai.children).forEach(x => ro.observe(x));
    window.visualViewport?.addEventListener("resize", medir);
    medir();
    const t = setTimeout(medir, 120);            // depois que as fontes e o menu assentam
    window.addEventListener("resize", medir);
    return () => { clearTimeout(t); ro.disconnect(); window.visualViewport?.removeEventListener("resize", medir); window.removeEventListener("resize", medir); };
  }, []);

  const carregarLista = useCallback(async () => {
    const { data } = await sb.from("lc_conversa").select("*").eq("numero", "marketing").neq("estado", "pausada").order("ultima_em", { ascending: false, nullsFirst: false }).limit(400);
    setConvs(data || []); setCarregado(true);
    // campanha em foco: a supervisão manda o time trabalhar só uma
    const f = await sb.rpc("lc_foco"); setFocoTime(f.data || "");
  }, []);
  const carregarMsgs = useCallback(async (id: string) => {
    if (!id) return;
    const { data } = await sb.from("lc_mensagem").select("*").eq("conversa_id", id).order("criada_em", { ascending: true }).limit(600);
    if (selRef.current === id) setMsgs(data || []);
  }, []);

  useEffect(() => {
    carregarLista();
    sb.rpc("lc_equipe").then(({ data }: any) => setEquipe(data || []));
    sb.from("lc_regra").select("campanha_id,campanha_nome").then(({ data }: any) => { const m: Record<string, string> = {}; (data || []).forEach((r: any) => { if (r.campanha_nome) m[r.campanha_id] = r.campanha_nome; }); setRegras(m); });
    const t = setInterval(() => { if (document.visibilityState === "visible") { carregarLista(); if (selRef.current) carregarMsgs(selRef.current); } }, 20000);
    return () => clearInterval(t);
  }, []);

  // tempo real: conversa nova/alterada e mensagem nova
  useEffect(() => {
    const ch = sb.channel("lc-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "lc_conversa" }, (p: any) => {
        if (p.eventType === "DELETE" || !p.new || p.new.numero !== "marketing") return;
        const c = p.new, antes = convRef.current.find(x => x.id === c.id);
        const nova = c.ultima_dir === "in" && c.estado !== "encerrada" && (!antes || +new Date(c.ultima_em) > +new Date(antes.ultima_em || 0)) && c.id !== selRef.current;
        setConvs(prev => { const i = prev.findIndex(x => x.id === c.id); const o = i >= 0 ? prev.map(x => x.id === c.id ? { ...x, ...c } : x) : [c, ...prev]; return o.sort((a, b) => String(b.ultima_em || "").localeCompare(String(a.ultima_em || ""))); });
        if (nova && c.atendente_id === eu) tocar(); // só nas conversas da própria pessoa
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "lc_mensagem" }, (p: any) => {
        const m = p.new; if (!m || m.conversa_id !== selRef.current) return;
        setMsgs(prev => { const i = prev.findIndex(x => x.id === m.id); if (i >= 0) { const o = [...prev]; o[i] = m; return o; } return [...prev.filter(x => !x.tmp), m]; });
        if (m.dir === "in") sb.rpc("lc_lida", { p_id: m.conversa_id }).then(() => null, () => null);
      }).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [eu]);

  const total = convs.filter(c => c.nao_lidas > 0 && c.estado !== "encerrada" && (c.atendente_id === eu || !c.atendente_id)).reduce((s, c) => s + 1, 0);
  useEffect(() => { const t0 = document.title.replace(/^\(\d+\) /, ""); document.title = total ? `(${total}) ${t0}` : t0; return () => { document.title = t0; }; }, [total]);

  const abrir = (id: string) => {
    setSel(id); selRef.current = id; setMsgs([]); setTexto("");
    carregarMsgs(id);
    const c = convRef.current.find(x => x.id === id);
    if (c && c.nao_lidas > 0) { setConvs(p => p.map(x => x.id === id ? { ...x, nao_lidas: 0 } : x)); sb.rpc("lc_lida", { p_id: id }).then(() => null, () => null); }
  };
  useEffect(() => {
    const p = msgs.filter(m => m.anexo?.path).map(m => m.anexo.path); if (p.length) urls.pedir(p);
    const cx = fimRef.current?.parentElement; if (cx) cx.scrollTop = cx.scrollHeight;
  }, [msgs.length, sel]);

  const conv = convs.find(c => c.id === sel);
  const nomeEq = (id: string) => equipe.find(e => e.id === id)?.nome || "";
  // os IDs de campanha da Meta terminam quase iguais (…0720): com 5 dígitos duas campanhas
  // diferentes viravam o mesmo rótulo. 8 dígitos separam todas as que existem hoje.
  const campNome = (id: string) => (id ? regras[id] || "Campanha " + id.slice(-8) : "Sem campanha");
  const eAtend = equipe.find(e => e.id === eu);
  const verTudo = gerencia || !!eAtend?.ve_tudo;

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase(), dg = t.replace(/\D/g, "");
    return convs.filter(c => {
      if (camp && (c.campanha_id || "") !== camp) return false;
      if (focoTime && !verTudo && (c.campanha_id || "") !== focoTime) return false;
      if (t && !((nomeDe(c) + " " + (c.ultima_texto || "")).toLowerCase().includes(t) || (dg.length >= 3 && String(c.telefone || "").includes(dg)))) return false;
      if (aba === "fim") return c.estado === "encerrada";
      if (c.estado === "encerrada") return false;
      if (aba === "minhas") return c.atendente_id === eu;
      if (aba === "fila") return !c.atendente_id;
      return true;
    });
  }, [convs, aba, camp, q, eu, focoTime, verTudo]);
  const cont = useMemo(() => ({
    minhas: convs.filter(c => c.estado !== "encerrada" && c.atendente_id === eu && c.nao_lidas > 0).length,
    fila: convs.filter(c => c.estado !== "encerrada" && !c.atendente_id).length,
  }), [convs, eu]);
  const campanhas = useMemo(() => { const m = new Map<string, number>(); convs.forEach(c => { const k = c.campanha_id || ""; m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [convs]);

  const meu = conv && conv.atendente_id === eu;
  const deOutro = conv && conv.atendente_id && conv.atendente_id !== eu;
  const janelaOk = conv?.ultima_entrada_em && horasDesde(conv.ultima_entrada_em) < 24;
  // quem decide de verdade se o envio passa é o servidor (lc_pode_enviar). Aqui a caixa fica
  // sempre aberta — esconder a digitação só fazia a pessoa ter que clicar em "Assumir" antes.

  async function agir(fn: () => any, ok?: string) { try { const r = await fn(); if (r?.error) throw new Error(r.error.message); if (ok) toast(ok); carregarLista(); if (sel) carregarMsgs(sel); } catch (e: any) { toast(e?.message || "Não foi possível"); } }

  async function mandar(corpo: any) {
    setEnviando(true);
    const tmp = { id: "tmp" + Date.now(), tmp: true, conversa_id: sel, dir: "out", tipo: corpo.tipo || "text", texto: corpo.texto || "", autor_nome: R.me()?.nome, criada_em: new Date().toISOString(), status: "enviando", anexo: corpo.path ? { path: corpo.path, nome: corpo.nome } : null };
    setMsgs(p => [...p, tmp]);
    try { await enviarPeloChat({ conversa_id: sel, ...corpo }); }
    catch (e: any) { toast(e?.message || "Falha ao enviar"); }
    finally { setEnviando(false); await carregarMsgs(sel); carregarLista(); }
  }
  async function abrirJanela() {
    if (!conv || enviando) return;
    setEnviando(true);
    try { await enviarPeloChat({ conversa_id: conv.id }, "chat-leads-janela"); toast("Convite enviado. Quando o cliente responder, a janela abre."); }
    catch (e: any) { toast(e?.message || "Não foi possível enviar o convite"); }
    finally { setEnviando(false); await carregarMsgs(conv.id); carregarLista(); }
  }
  // quem responde uma conversa da fila passa a ser o dono dela no próprio envio (lc_pode_enviar)
  async function enviarTexto() {
    const t = texto.trim(); if (!t || enviando || !conv) return;
    setTexto("");
    await mandar({ tipo: "text", texto: t });
  }
  async function subir(f: File | Blob, nome: string, tipo: string) {
    const ext = (nome.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase();
    const path = `${sel}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`;
    const { error } = await sb.storage.from("lead-chat").upload(path, f, { contentType: (f as File).type || undefined, upsert: false });
    if (error) throw new Error("Não consegui enviar o arquivo: " + error.message);
    await mandar({ tipo, path, nome, mime: (f as File).type || "", tamanho: (f as File).size, texto: tipo === "voice" ? "" : texto.trim() });
    if (tipo !== "voice") setTexto("");
  }
  async function escolheu(e: any) {
    const fs: File[] = Array.from(e.target.files || []); e.target.value = ""; if (!conv) return;
    for (const f of fs) {
      if (f.size > 40e6) { toast(f.name + " passa de 40 MB"); continue; }
      const tipo = f.type.startsWith("image/") ? "picture" : f.type.startsWith("video/") ? "video" : f.type.startsWith("audio/") ? "audio" : "file";
      try { await subir(f, f.name, tipo); } catch (er: any) { toast(er.message); }
    }
  }
  async function gravar() {
    if (gravando >= 0) { rec.current?.mr.stop(); return; }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const mr = new MediaRecorder(st, mime ? { mimeType: mime } : undefined); const partes: Blob[] = [];
      mr.ondataavailable = ev => ev.data.size && partes.push(ev.data);
      mr.onstop = async () => {
        clearInterval(rec.current?.t); st.getTracks().forEach(t => t.stop()); const canc = rec.current?.cancelado; setGravando(-1);
        if (canc || !partes.length) return;
        const tipoMime = (mr.mimeType || "audio/webm").split(";")[0], ext = tipoMime.includes("mp4") ? ".m4a" : ".webm";
        let blob = new Blob(partes, { type: tipoMime }), extF = ext, mimeF = tipoMime;
        try {
          if (!tipoMime.includes("mp4")) { blob = await paraMp3(blob); extF = ".mp3"; mimeF = "audio/mpeg"; } // o WhatsApp não toca webm
          await subir(new File([blob], "audio" + extF, { type: mimeF }), "audio" + extF, "voice"); } catch (er: any) { toast(er.message); }
      };
      let seg = 0; setGravando(0); const t = setInterval(() => { seg++; setGravando(seg); if (seg >= 180) mr.stop(); }, 1000);
      rec.current = { mr, partes, t }; mr.start();
    } catch { toast("Não consegui usar o microfone — permita o acesso no navegador"); }
  }
  function cancelarGravacao() { if (rec.current) { rec.current.cancelado = true; rec.current.mr.stop(); } }

  const diasOrdenados = msgs.reduce((acc: any[], m, i) => { const d = new Date(m.criada_em).toDateString(); if (i === 0 || d !== new Date(msgs[i - 1].criada_em).toDateString()) acc.push({ sep: m.criada_em, k: "d" + m.criada_em }); acc.push(m); return acc; }, []);

  return <div>
    <Estilo />
    <div ref={caixaRef} className={"lc" + (conv ? " mostra-conv" : "")}>
      <div className="lc-lista">
        <div className="lc-top">
          {focoTime && !verTudo && <div style={{ background: "#E0F5E9", border: "1.5px solid var(--st-concluida)", borderRadius: 10, padding: "7px 10px", marginBottom: 6, fontSize: 13 }}>
            ▶ <b>Hoje o time está só na campanha {campNome(focoTime)}</b> — as outras continuam chegando e voltam quando a supervisão liberar.</div>}
          <input type="search" placeholder="🔎 Buscar nome, telefone, mensagem…" value={q} onChange={e => setQ(e.target.value)} />
          <select value={camp} onChange={e => setCamp(e.target.value)}>
            <option value="">Todas as campanhas</option>
            {campanhas.map(([k, n]) => <option key={k} value={k}>{campNome(k)} ({n})</option>)}
          </select>
          <div className="lc-abas">
            <button className={aba === "minhas" ? "on" : ""} onClick={() => setAba("minhas")}>Minhas{cont.minhas ? <i>{cont.minhas}</i> : null}</button>
            <button className={aba === "fila" ? "on" : ""} onClick={() => setAba("fila")}>Fila<i>{cont.fila}</i></button>
            {(verTudo || aberto) && <button className={aba === "todas" ? "on" : ""} onClick={() => setAba("todas")}>Todas</button>}
            <button className={aba === "fim" ? "on" : ""} onClick={() => setAba("fim")}>Encerradas</button>
          </div>
        </div>
        <div className="lc-itens">
          {!carregado ? <div className="lc-vazio">Carregando…</div> : filtradas.length === 0 ? <div className="lc-vazio">{aba === "minhas" ? "Nenhuma conversa com você agora." : aba === "fila" ? "Fila vazia. 🎉" : "Nada por aqui."}</div> :
            filtradas.slice(0, 150).map(c => {
              const esp = c.ultima_dir === "in" && c.estado !== "encerrada";
              return <button key={c.id} className={"lc-item" + (c.id === sel ? " on" : "") + (esp ? " espera" : "")} onClick={() => abrir(c.id)}>
                <div className="lc-av" style={{ background: cor(nomeDe(c)) }}>{nomeDe(c).charAt(0).toUpperCase()}</div>
                <div className="lc-corpo">
                  <div className="lc-l1"><b>{nomeDe(c)}</b><small>{quando(c.ultima_em)}</small></div>
                  <div className="lc-l2"><span>{c.ultima_dir === "out" ? "✓ " : ""}{c.ultima_texto || "—"}</span>{c.nao_lidas > 0 && <em className="lc-n">{c.nao_lidas}</em>}</div>
                  <div className="lc-tag">{campNome(c.campanha_id)}{c.atendente_id ? " · " + (c.atendente_id === eu ? "você" : nomeEq(c.atendente_id)) : " · na fila"}{esp && c.ultima_entrada_em ? " · espera " + espera(c.ultima_entrada_em) : ""}</div>
                </div>
              </button>;
            })}
        </div>
      </div>

      <div className="lc-conv">
        {!conv ? <div className="lc-vazio-conv"><div style={{ fontSize: 40 }}>💬</div><b>Chat dos leads</b><br />Escolha uma conversa à esquerda.<br /><small>As conversas novas aparecem aqui na hora.</small></div> : <>
          <div className="lc-cab">
            <button className="lc-b lc-voltar" onClick={() => setSel("")}>‹</button>
            <div className="lc-av" style={{ background: cor(nomeDe(conv)), width: 38, height: 38 }}>{nomeDe(conv).charAt(0).toUpperCase()}</div>
            <div className="t"><b>{nomeDe(conv)}</b><small>{fone(conv.telefone)}{conv.telefone ? " · " : ""}{campNome(conv.campanha_id)}{conv.atendente_id ? " · com " + (conv.atendente_id === eu ? "você" : nomeEq(conv.atendente_id)) : " · na fila"}</small></div>
            <div className="bt">
              <button className="lc-b pri" onClick={() => setAgendando(true)} title="Abrir o agendamento deste cliente sem sair da conversa">📅 Agendar este cliente</button>
              {(meu || gerencia) && conv.atendente_id && <select className="lc-b" value="" onChange={e => { if (e.target.value) agir(() => sb.rpc("lc_transferir", { p_id: conv.id, p_para: e.target.value }), "Conversa transferida"); }} disabled={!gerencia && !eAtend?.pode_transferir}>
                <option value="">Passar para…</option>{equipe.filter(x => x.ativo && x.id !== conv.atendente_id).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>}
              {(meu || gerencia) && conv.atendente_id && <button className="lc-b" onClick={() => agir(() => sb.rpc("lc_devolver", { p_id: conv.id }), "Devolvida para a fila")}>Devolver</button>}
              {(meu || gerencia) && (conv.estado === "encerrada" ? <button className="lc-b" onClick={() => agir(() => sb.rpc("lc_encerrar", { p_id: conv.id, p_reabrir: true }), "Reaberta")}>Reabrir</button> : <button className="lc-b" onClick={() => agir(() => sb.rpc("lc_encerrar", { p_id: conv.id, p_reabrir: false }), "Encerrada")}>Encerrar</button>)}
            </div>
          </div>
          <div className="lc-msgs">
            {diasOrdenados.map((m: any) => m.sep ? <div key={m.k} className="lc-dia">{diaRot(m.sep)}</div> : m.dir === "sys" ? <div key={m.id} className="lc-sys">{m.texto} · {hhmm(m.criada_em)}</div> : <Balao key={m.id} m={m} url={urls.url} />)}
            <div ref={fimRef} />
          </div>
          {deOutro && <div className="lc-nota">👥 Conversa de <b>{nomeEq(conv.atendente_id)}</b> — você pode responder junto; ela continua com {nomeEq(conv.atendente_id)}.</div>}
          {!conv.atendente_id && conv.estado !== "encerrada" && <div className="lc-nota">✍️ É só responder: a conversa passa a ser sua.</div>}
          {conv.estado === "encerrada" && <div className="lc-nota">🔁 Conversa encerrada — se você escrever, ela reabre com você.</div>}
          {conv.canal !== "waba" ? <div className="lc-aviso">Este canal ({conv.canal || "?"}) ainda não responde pelo 360 — responda pela Kommo. <a href={KOMMO_LEAD(conv.lead_id)} target="_blank" rel="noreferrer">Abrir na Kommo</a></div>
            : !janelaOk ? <div className="lc-aviso">⏰ A janela de 24 h fechou (o cliente não escreve desde {conv.ultima_entrada_em ? new Date(conv.ultima_entrada_em).toLocaleString("pt-BR") : "—"}). <button className="lc-b pri" style={{ marginLeft: 8 }} disabled={enviando} onClick={abrirJanela}>📨 Abrir janela de conversa</button></div>
            : gravando >= 0 ? <div className="lc-comp"><button className="lc-ic" onClick={cancelarGravacao} title="Cancelar">🗑</button><div style={{ flex: 1, color: "#d6342c", fontWeight: 600, padding: "10px 4px" }}>● Gravando… {Math.floor(gravando / 60)}:{String(gravando % 60).padStart(2, "0")}</div><button className="lc-ic env" onClick={gravar} title="Parar e enviar">➤</button></div>
            : <div className="lc-comp">
              <input ref={arqRef} type="file" multiple hidden accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" onChange={escolheu} />
              <div className="lc-cx">
                <button className="lc-ic" onClick={() => arqRef.current?.click()} title="Anexar foto, vídeo, áudio ou arquivo" aria-label="Anexar arquivo" disabled={enviando}>📎</button>
                <textarea ref={txtRef} rows={1} value={texto} placeholder={"Escreva para " + nomeDe(conv).split(" ")[0] + "…"} onChange={e => setTexto(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarTexto(); } }} />
                {!texto.trim() && <button className="lc-ic" onClick={gravar} title="Gravar áudio" aria-label="Gravar áudio" disabled={enviando}>🎤</button>}
              </div>
              <button className="lc-ic env" onClick={enviarTexto} disabled={enviando || !texto.trim()} title="Enviar" aria-label="Enviar">➤</button>
            </div>}
        </>}
      </div>

      {conv && agendando && <AgendarAqui conv={conv} fechar={() => setAgendando(false)}
        feito={() => { setAgendando(false); carregarLista(); carregarMsgs(conv.id); }} />}
      {conv && <div className="lc-ficha">
        <div className="nm"><div className="lc-av" style={{ background: cor(nomeDe(conv)) }}>{nomeDe(conv).charAt(0).toUpperCase()}</div><div><b>{nomeDe(conv)}</b><br /><small>{fone(conv.telefone) || "sem telefone"}</small></div></div>
        <h4>Origem</h4>
        <div>{campNome(conv.campanha_id)}</div>
        {conv.conjunto_id && <div style={{ marginTop: 3 }}><small>Conjunto <code>{conv.conjunto_id}</code></small></div>}
        {conv.anuncio_id && <div style={{ marginTop: 3 }}><small>Anúncio <code>{conv.anuncio_id}</code></small></div>}
        {!conv.campanha_id && <small>Não veio de anúncio (ou a Kommo não trouxe a campanha).</small>}
        <h4>Agendamento</h4>
        <button className="lc-b pri" style={{ width: "100%" }} onClick={() => setAgendando(true)}>📅 Agendar este cliente</button>
        {conv.chamado_id && <small style={{ display: "block", marginTop: 5, color: "var(--ink-faint)" }}>Já agendado nesta conversa: ficha <b>{conv.chamado_id}</b></small>}
        <h4>Atendimento</h4>
        <div>{conv.atendente_id ? "Com " + (conv.atendente_id === eu ? "você" : nomeEq(conv.atendente_id)) : "Na fila"}</div>
        <div><small>Cliente chegou {new Date(conv.criada_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small></div>
        {conv.ultima_entrada_em && <div><small>Última mensagem dele há {espera(conv.ultima_entrada_em)}{horasDesde(conv.ultima_entrada_em) < 24 ? " · janela aberta" : " · janela fechada"}</small></div>}
        {conv.canal === "waba" && !janelaOk && <><h4>Janela de conversa</h4>
          <button className="lc-b pri" style={{ width: "100%" }} disabled={enviando} onClick={abrirJanela}>📨 Abrir janela de conversa</button>
          <small style={{ display: "block", marginTop: 5, color: "var(--ink-faint)" }}>Manda o modelo aprovado “Olá! Aqui é da Aliança Móveis. Podemos dar continuidade na conversa?”. Quando o cliente responde, dá para escrever de novo.</small></>}
        <h4>Atalhos</h4>
        {conv.lead_id && <a className="lc-b" href={KOMMO_LEAD(conv.lead_id)} target="_blank" rel="noreferrer">Abrir o lead na Kommo</a>}
      </div>}
    </div>
  </div>;
}

// ================= PAINEL =================
export function PainelChat() {
  const [per, setPer] = useState<"hoje" | "7" | "30">("hoje");
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    const ini = new Date(); ini.setHours(0, 0, 0, 0); if (per === "7") ini.setDate(ini.getDate() - 6); if (per === "30") ini.setDate(ini.getDate() - 29);
    const fim = new Date(); fim.setDate(fim.getDate() + 1); fim.setHours(0, 0, 0, 0);
    const { data, error } = await sb.rpc("lc_painel", { p_de: ini.toISOString(), p_ate: fim.toISOString() });
    if (error) setErro(error.message); else { setErro(""); setD(data); }
  }, [per]);
  useEffect(() => { setD(null); carregar(); const t = setInterval(() => { if (document.visibilityState === "visible") carregar(); }, 30000); return () => clearInterval(t); }, [carregar]);
  const max = Math.max(1, ...((d?.por_dia || []).map((x: any) => Math.max(x.in, x.out))));
  const min = (v: any) => v == null ? "—" : Number(v) < 60 ? Number(v).toFixed(1).replace(".", ",") + " min" : Math.floor(Number(v) / 60) + " h " + Math.round(Number(v) % 60) + " min";
  return <div><Estilo />
    <div className="lc-abas" style={{ margin: "4px 0 6px" }}>{([["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"]] as const).map(([k, n]) => <button key={k} className={per === k ? "on" : ""} onClick={() => setPer(k)}>{n}</button>)}</div>
    {erro && <div className="lc-vazio">{erro}</div>}
    {!d && !erro && <div className="lc-vazio">Carregando…</div>}
    {d && <>
      <div className="lcp-tiles">
        <div className="lcp-t"><b>{d.recebidas}</b><span>Mensagens recebidas</span></div>
        <div className="lcp-t"><b>{d.enviadas}</b><span>Mensagens enviadas pelo 360</span></div>
        <div className="lcp-t"><b>{d.novas}</b><span>Conversas novas</span></div>
        <div className={"lcp-t" + (d.sem_resposta ? " alerta" : "")}><b>{d.sem_resposta}</b><span>Sem resposta agora</span></div>
        <div className="lcp-t"><b>{d.na_fila}</b><span>Na fila (ninguém pegou)</span></div>
        <div className={"lcp-t" + (d.espera_max_min > 30 ? " alerta" : "")}><b>{min(d.espera_max_min)}</b><span>Maior espera agora</span></div>
        <div className="lcp-t"><b>{min(d.tempo_medio_min)}</b><span>Tempo médio de 1ª resposta</span></div>
      </div>
      {(d.por_dia || []).length > 1 && <div className="lcc-card"><h3>Mensagens por dia</h3>
        <div className="lcp-barras">{d.por_dia.map((x: any) => <div key={x.dia} title={`${x.in} recebidas · ${x.out} enviadas`}><i style={{ height: x.in / max * 100 + "%", background: "#00864E" }} /><i style={{ height: x.out / max * 100 + "%", background: "#00864E" }} /><small>{String(x.dia).slice(8, 10)}/{String(x.dia).slice(5, 7)}</small></div>)}</div>
        <small style={{ color: "var(--ink-faint)" }}>🟦 recebidas · 🟩 enviadas</small></div>}
      <h3 style={{ margin: "18px 0 6px" }}>Por atendente</h3>
      <table className="lcp-tab"><thead><tr><th>Atendente</th><th>Abertas</th><th>Sem resposta</th><th>Enviadas</th><th>Tempo médio</th></tr></thead>
        <tbody>{(d.por_atendente || []).map((a: any) => <tr key={a.id}><td><b>{a.nome}</b></td><td>{a.abertas}</td><td style={{ color: a.sem_resposta ? "#c0392b" : undefined, fontWeight: a.sem_resposta ? 700 : 400 }}>{a.sem_resposta}</td><td>{a.enviadas}</td><td>{min(a.tempo_medio_min)}</td></tr>)}</tbody></table>
      <h3 style={{ margin: "18px 0 6px" }}>Por campanha (conversas novas no período)</h3>
      <table className="lcp-tab"><thead><tr><th>Campanha</th><th>Conversas</th><th>Já respondidas</th></tr></thead>
        <tbody>{(d.por_campanha || []).length ? d.por_campanha.map((c: any) => <tr key={c.campanha_id}><td>{c.nome || (c.campanha_id === "*" ? "Sem campanha" : "Campanha " + String(c.campanha_id).slice(-6))}</td><td>{c.conversas}</td><td>{c.respondidas}</td></tr>) : <tr><td colSpan={3} style={{ color: "var(--ink-faint)" }}>Nenhuma conversa nova no período.</td></tr>}</tbody></table>
      <p style={{ color: "var(--ink-faint)", fontSize: 12.5, marginTop: 12 }}>Os tempos contam as respostas dadas pelo chat do 360. Mensagens enviadas direto pela Kommo aparecem na conversa, mas não entram na média.</p>
    </>}
  </div>;
}

// ================= CONTROLE (supervisão) =================
export function ControleChat() {
  const { st, toast } = useApp() as any;
  const [camps, setCamps] = useState<any[]>([]);
  const [foco, setFoco] = useState<string>("");   // campanha única que o time deve trabalhar
  const [eq, setEq] = useState<any[]>([]);
  const [cfg, setCfg] = useState<any>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [novo, setNovo] = useState("");
  const carregar = useCallback(async () => {
    const a = await sb.rpc("lc_campanhas");
    setCamps(a.data?.campanhas || []); setFoco(a.data?.foco || "");
    const b = await sb.rpc("lc_equipe"); setEq(b.data || []);
    const c = await sb.rpc("lc_config_ler"); setCfg(c.data);
  }, []);
  useEffect(() => { carregar(); }, []);
  const ativos = eq.filter(x => x.ativo);
  async function regra(c: any, modo: string, pessoa: string | null, nome?: string) {
    const { error } = await sb.rpc("lc_regra_set", { p_campanha: c.campanha_id, p_nome: nome ?? c.nome ?? "", p_modo: modo, p_pessoa: pessoa });
    if (error) toast(error.message); else { toast("Regra salva"); carregar(); }
  }
  /** liga ou desliga a campanha: pausada, ninguém recebe e ela some da fila (as mensagens continuam chegando) */
  async function ligar(c: any, ativa: boolean) {
    if (!ativa && !confirm(`Pausar “${c.nome || c.campanha_id}”?\n\nAs conversas dela saem da fila e ninguém do time recebe. As mensagens continuam chegando e voltam quando você ligar de novo.`)) return;
    const { data, error } = await sb.rpc("lc_campanha_ativa", { p_campanha: c.campanha_id, p_ativa: ativa });
    if (error) toast(error.message);
    else { toast(ativa ? `Campanha ligada · ${data?.conversas || 0} conversa(s) voltaram para a fila` : `Campanha pausada · ${data?.conversas || 0} conversa(s) saíram da fila`); carregar(); }
  }
  /** trabalhar só esta campanha: o time inteiro passa a ver só ela (quem vê tudo continua vendo tudo) */
  async function focar(campanha: string | null) {
    const { error } = await sb.rpc("lc_foco_set", { p_campanha: campanha });
    if (error) toast(error.message);
    else { toast(campanha ? "O time agora trabalha só esta campanha" : "O time voltou a ver todas as campanhas"); carregar(); }
  }
  async function pessoa(p: any, ch: Partial<any>) {
    const x = { ...p, ...ch };
    const { error } = await sb.rpc("lc_atendente_set", { p_usuario: p.id, p_ativo: x.ativo, p_ve_tudo: x.ve_tudo, p_autonomo: x.autonomo, p_transferir: x.pode_transferir, p_roleta: x.na_roleta, p_kommo_user: x.kommo_user_id ? Number(x.kommo_user_id) : null });
    if (error) toast(error.message); else carregar();
  }
  const candidatos = (st.usuarios || []).filter((u: any) => u.ativo !== false && !eq.some(e => e.id === u.id));
  return <div><Estilo />
    {foco && <div className="lcc-card" style={{ background: "#E0F5E9", border: "1.5px solid var(--st-concluida)" }}>
      <h3 style={{ margin: 0 }}>▶ O time está trabalhando só uma campanha</h3>
      <p style={{ margin: "6px 0 8px" }}><b>{camps.find(c => c.campanha_id === foco)?.nome || foco}</b> — as outras campanhas continuam chegando, mas não aparecem no chat delas. Quem tem “vê tudo” continua vendo todas.</p>
      <button className="btn sm" onClick={() => focar(null)}>Voltar a ver todas as campanhas</button>
    </div>}
    <div className="lcc-card"><h3>Como cada campanha distribui as conversas</h3>
      <p>O nome que você escrever aqui é o que aparece no chat e no filtro por campanha. <b>Roleta:</b> a conversa vai para a próxima da fila, uma por vez. <b>Todas veem:</b> aparece na fila para todas e quem responder primeiro fica com ela. <b>Uma pessoa:</b> sempre vai para ela. A linha “Demais campanhas” vale para o que não tem regra própria. Mudar a regra já reorganiza o que está na fila.</p>
      <p><b>⏸ Pausar:</b> a campanha para de distribuir e sai da fila — ninguém do time recebe. Nada se perde: ao ligar de novo, as conversas voltam e são distribuídas. <b>▶ Só esta:</b> o time inteiro passa a trabalhar só essa campanha.</p>
      {camps.map(c => <div className="lcc-linha" key={c.campanha_id}>
        <div>{c.campanha_id === "*" ? <b>{c.nome}</b> : <input style={!(nomes[c.campanha_id] ?? c.nome ?? "") ? { borderColor: "var(--warn)" } : undefined} placeholder={"Campanha " + c.campanha_id.slice(-8)} value={nomes[c.campanha_id] ?? c.nome ?? ""} onChange={e => setNomes({ ...nomes, [c.campanha_id]: e.target.value })} onBlur={() => { if ((nomes[c.campanha_id] ?? c.nome ?? "") !== (c.nome ?? "")) regra(c, c.modo, c.pessoa_id, nomes[c.campanha_id]); }} />}
          <small>{c.campanha_id === "*" ? "" : "ID " + c.campanha_id + " · "}{c.total30} conversas em 30 dias · {c.abertas} abertas</small>
          {c.campanha_id !== "*" && !(nomes[c.campanha_id] ?? c.nome ?? "") &&
            <small style={{ display: "block", color: "var(--warn)", fontWeight: 700 }}>⚠ sem nome — no chat as meninas veem só “Campanha {c.campanha_id.slice(-8)}”. Escreva o nome aqui.</small>}</div>
        <select value={c.modo} onChange={e => { const m = e.target.value; if (m === "pessoa") { const p = c.pessoa_id || ativos[0]?.id; if (p) regra(c, m, p); } else regra(c, m, null); }}>
          <option value="todas">Todas veem e pegam</option><option value="roleta">Roleta</option><option value="pessoa">Uma pessoa</option></select>
        {c.modo === "pessoa" ? <select value={c.pessoa_id || ""} onChange={e => regra(c, "pessoa", e.target.value)}>{ativos.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select> : <span />}
        <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn sm" title={c.ativa === false ? "Ligar: as conversas voltam para a fila" : "Pausar: sai da fila, ninguém recebe"}
            onClick={() => ligar(c, c.ativa === false)}>{c.ativa === false ? "▶ Ligar" : "⏸ Pausar"}</button>
          {c.campanha_id !== "*" && <button className={"btn sm" + (foco === c.campanha_id ? " primary" : " ghost")}
            title="O time inteiro trabalha só esta campanha"
            onClick={() => focar(foco === c.campanha_id ? null : c.campanha_id)}>{foco === c.campanha_id ? "▶ em foco" : "Só esta"}</button>}
          {c.ativa === false && <small style={{ color: "var(--warn)", fontWeight: 700 }}>pausada{c.pausadas ? ` · ${c.pausadas} parada(s)` : ""}</small>}
        </span>
      </div>)}
    </div>
    <div className="lcc-card"><h3>Equipe do chat</h3>
      <p><b>Autonomia:</b> pode pegar qualquer conversa da fila, de qualquer campanha. <b>Vê tudo:</b> acompanha as conversas das outras. <b>Roleta:</b> entra na distribuição automática. O ID da Kommo faz o responsável do lead acompanhar quem atende.</p>
      <div className="lcc-eq h"><span>Pessoa</span><span>No chat</span><span>Autonomia</span><span>Vê tudo</span><span>Transfere</span><span>Roleta</span></div>
      {eq.map(p => <div className="lcc-eq" key={p.id}>
        <span><b>{p.nome}</b><br /><input style={{ width: "100%", marginTop: 3, padding: "4px 7px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--surface-2)", color: "var(--ink)", fontSize: 12 }} placeholder="ID na Kommo" defaultValue={p.kommo_user_id || ""} onBlur={e => { if (String(e.target.value) !== String(p.kommo_user_id || "")) pessoa(p, { kommo_user_id: e.target.value }); }} /></span>
        {(["ativo", "autonomo", "ve_tudo", "pode_transferir", "na_roleta"] as const).map(k => <label key={k}><input type="checkbox" checked={!!p[k]} onChange={e => pessoa(p, { [k]: e.target.checked })} /></label>)}
      </div>)}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <select value={novo} onChange={e => setNovo(e.target.value)} style={{ flex: 1 }}><option value="">Adicionar pessoa ao chat…</option>{candidatos.map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
        <button className="lc-b pri" disabled={!novo} onClick={async () => { await pessoa({ id: novo, ativo: true, ve_tudo: false, autonomo: false, pode_transferir: true, na_roleta: true }, {}); setNovo(""); }}>Adicionar</button>
      </div>
    </div>
    {cfg && <div className="lcc-card"><h3>Conversa parada</h3>
      <p>Na campanha em <b>roleta</b>, se o cliente escreveu e ninguém respondeu dentro do tempo abaixo, a conversa passa para a próxima pessoa (até 3 vezes, das 7h às 20h).</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label><input type="checkbox" checked={cfg.aberto !== false} onChange={async e => { const { error } = await sb.rpc("lc_config_set", { p_sla: cfg.sla_min, p_redistribui: cfg.redistribui, p_aberto: e.target.checked }); if (error) toast(error.message); else { toast(e.target.checked ? "Qualquer atendente responde qualquer conversa" : "Só o dono da conversa responde"); carregar(); } }} /> Modo aberto: qualquer atendente responde qualquer conversa, sem assumir</label>
        <label><input type="checkbox" checked={!!cfg.redistribui} onChange={async e => { const { error } = await sb.rpc("lc_config_set", { p_sla: cfg.sla_min, p_redistribui: e.target.checked, p_aberto: null }); if (error) toast(error.message); else carregar(); }} /> Redistribuir sem resposta</label>
        <label>após <input type="number" min={1} max={240} style={{ width: 70 }} defaultValue={cfg.sla_min} onBlur={async e => { const { error } = await sb.rpc("lc_config_set", { p_sla: Number(e.target.value), p_redistribui: cfg.redistribui, p_aberto: null }); if (error) toast(error.message); else { toast("Salvo"); carregar(); } }} /> minutos</label>
      </div>
    </div>}
  </div>;
}

// ================= CELULAR: as três telas numa só aba =================
export function LeadChatMovel() {
  const { R } = useApp() as any;
  const gerencia = R.ehGestao() || R.mySetores().includes("marketing_supervisao");
  const [t, setT] = useState<"chat" | "painel" | "controle">("chat");
  return <div><Estilo />
    {gerencia && <div className="lc-abas" style={{ margin: "0 0 8px" }}>{([["chat", "💬 Chat"], ["painel", "📊 Painel"], ["controle", "⚙ Controle"]] as const).map(([k, n]) => <button key={k} className={t === k ? "on" : ""} onClick={() => setT(k)}>{n}</button>)}</div>}
    {t === "chat" && <LeadChat />}{t === "painel" && <PainelChat />}{t === "controle" && <ControleChat />}
  </div>;
}
