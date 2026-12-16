// 🛟 Suporte à montagem: ajuda imediata que o montador pede na obra, ligada à O.S. e ao cliente.
// Não é assistência (que pede peça e abre ticket no Exact) nem pós-venda projetados (reclamação do cliente).
// Montador: botão na O.S. → descreve, foto e vídeo se quiser → segue pelo chat daqui ou pelo WhatsApp de quem atende.
// Equipe: faixa de aviso em qualquer tela, fila "Suporte à montagem" e a conversa com as fotos guardadas na O.S.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A, comprimir } from "../lib/acoes";
import { sb } from "../lib/supabase";
import { abrirWhats, fmtDateTime, linkWhats } from "../lib/regras";
import { FotoViewer } from "./Fotos";
import { TopoTela, useVoltar } from "../movel/voltar";

const EV = "abrir-suporte", MUDOU = "suporte-mudou";
export const abrirSuporte = (id: number) => window.dispatchEvent(new CustomEvent(EV, { detail: id }));
const mudou = () => window.dispatchEvent(new Event(MUDOU));
export const podeVerSuporte = (R: any) => R.mySetores().includes("posvenda") || R.ehGestao();
const atende = (R: any) => podeVerSuporte(R) && !(R.mySetores().includes("proprietario") && !R.mySetores().includes("gestao"));
const EST: Record<string, [string, string]> = { aberto: ["Esperando resposta", "verm"], atendendo: ["Em atendimento", "ouro"], resolvido: ["Resolvido", "verde"] };
const ehFoto = (p: string) => /\.(jpe?g|png|webp|heic|gif)$/i.test(p), ehVideo = (p: string) => /\.(mp4|mov|m4v|3gp|webm|avi|mkv)$/i.test(p);
const ehAudio = (p: string) => /\.(m4a|weba|ogg|mp3)$/i.test(p);
const espera = (d: string) => { const m = Math.max(0, Math.round((Date.now() - +new Date(d)) / 60000)); return m < 1 ? "agora" : m < 60 ? "há " + m + " min" : m < 1440 ? "há " + Math.floor(m / 60) + " h" : "há " + Math.floor(m / 1440) + " d"; };
const soMontador = (R: any) => R.mySetores().includes("montador") && !R.ehGestao();

async function subir(raiz: string, os: number, f: File): Promise<string> {
  const foto = (f.type || "").startsWith("image/");
  if (!foto && f.size > 50 * 1048576) throw new Error(`"${f.name}" passa de 50 MB. Grave um vídeo mais curto.`);
  const blob = foto ? (await comprimir(f)) || f : f;
  const ext = foto ? "jpg" : ((f.name.match(/\.(\w{2,5})$/) || [])[1] || (f.type.split("/")[1] || "bin")).replace("quicktime", "mov").toLowerCase();
  const path = `${raiz}/${os}/suporte/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await sb.storage.from("montagem").upload(path, blob, { contentType: foto ? "image/jpeg" : f.type || "application/octet-stream", upsert: false });
  if (error) throw new Error("O arquivo não subiu: " + error.message);
  return path;
}
async function links(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await sb.storage.from("montagem").createSignedUrls(paths, 3600);
  const m: Record<string, string> = {}; (data || []).forEach((x: any) => { if (x.signedUrl) m[x.path] = x.signedUrl; }); return m;
}

/** miniaturas: foto amplia aqui mesmo; vídeo toca; arquivo abre */
function Midias({ paths, url, tirar }: { paths: string[]; url: Record<string, string>; tirar?: (p: string) => void }) {
  const [ver, setVer] = useState<number | null>(null);
  const fotos = paths.filter(ehFoto);
  if (!paths.length) return null;
  return <div className="sup-mid">{paths.map(p => <div key={p}>
    {ehAudio(p) ? <audio src={url[p] || undefined} controls preload="metadata" /> : ehFoto(p) ? <button type="button" onClick={() => url[p] && setVer(fotos.indexOf(p))} aria-label="Ampliar a foto">{url[p] ? <img src={url[p]} alt="Foto da obra" /> : "…"}</button>
      : ehVideo(p) && url[p] && !tirar ? <video src={url[p]} controls preload="metadata" playsInline /> : <a href={url[p] || undefined} target="_blank" rel="noreferrer">{ehVideo(p) ? "🎥 vídeo" : "📎 arquivo"}</a>}
    {tirar && <button type="button" className="x" aria-label="Tirar" onClick={() => tirar(p)}>✕</button>}</div>)}
    {ver !== null && <FotoViewer fotos={fotos.map(p => ({ url: url[p] || "", nome: p.split("/").pop() }))} inicio={ver} onFechar={() => setVer(null)} />}
  </div>;
}

/** caixa de mensagem com câmera, vídeo e galeria (o mesmo para o pedido e para a conversa) */
function useAnexos(os: number, aoGravar?: (path: string) => void) {
  const { R, toast } = useApp() as any;
  const [paths, setPaths] = useState<string[]>([]); const [url, setUrl] = useState<Record<string, string>>({}); const [indo, setIndo] = useState("");
  const add = async (fl: FileList | null) => {
    if (!fl || !fl.length) return;
    setIndo("Enviando " + (fl.length === 1 ? "o arquivo" : fl.length + " arquivos") + "… vídeo pode levar um pouco");
    const raiz = (soMontador(R) ? "campo/" : "suporte/") + R.currentUserId; const novos: string[] = [];
    try { for (const f of Array.from(fl)) novos.push(await subir(raiz, os, f)); } catch (e: any) { toast(e.message); }
    if (novos.length === 1 && ehAudio(novos[0]) && aoGravar) { setIndo(""); aoGravar(novos[0]); return; } // na conversa o áudio já vai, como no WhatsApp
    if (novos.length) { const l = await links(novos).catch(() => ({})); setPaths(p => [...p, ...novos]); setUrl(u => ({ ...u, ...l })); }
    setIndo("");
  };
  // áudio: toca para gravar, toca de novo para terminar
  const rec = useRef<{ mr: MediaRecorder; t: any; fora?: boolean } | null>(null); const [seg, setSeg] = useState(-1);
  const parar = (fora = false) => { if (rec.current) { rec.current.fora = fora; clearInterval(rec.current.t); try { rec.current.mr.stop(); } catch { /* */ } } };
  useEffect(() => () => parar(true), []);
  const gravar = async () => {
    if (rec.current) return parar();
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/mp4", "audio/webm;codecs=opus"].find(x => MediaRecorder.isTypeSupported(x)), mr = new MediaRecorder(st, mime ? { mimeType: mime } : undefined), partes: Blob[] = [], ini = Date.now();
      mr.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
      mr.onstop = () => { const fora = rec.current?.fora; rec.current = null; st.getTracks().forEach(x => x.stop()); setSeg(-1);
        if (fora) return; if (Date.now() - ini < 900) { toast("Áudio muito curto. Toque para gravar e toque de novo para terminar."); return; }
        const t = (mr.mimeType || "audio/webm").split(";")[0]; const dt = new DataTransfer(); dt.items.add(new File(partes, "audio." + (t.includes("mp4") ? "m4a" : t.includes("ogg") ? "ogg" : "weba"), { type: t })); add(dt.files); };
      rec.current = { mr, t: setInterval(() => { const s = Math.round((Date.now() - ini) / 1000); setSeg(s); if (s >= 180) parar(); }, 500) }; mr.start(); setSeg(0);
    } catch { toast("Libere o microfone para este aplicativo nas permissões do celular"); }
  };
  const campo = (rot: string, accept: string, cam?: boolean) => <label>{rot}<input type="file" accept={accept} {...(cam ? { capture: "environment" as const } : { multiple: true })} onChange={e => { add(e.target.files); e.target.value = ""; }} /></label>;
  const botoes = <div className="sup-anx"><button type="button" className={seg >= 0 ? "rec" : ""} disabled={!!indo} onClick={gravar}>{seg >= 0 ? "⏹ Terminar " + Math.floor(seg / 60) + ":" + String(seg % 60).padStart(2, "0") : "🎤 Áudio"}</button>{campo("📷 Foto", "image/*", true)}{campo("🎥 Vídeo", "video/*", true)}{campo("🖼 Galeria", "image/*,video/*,application/pdf")}</div>;
  return { paths, botoes, indo: indo || (seg >= 0 ? "gravando" : ""), previa: <><Midias paths={paths} url={url} tirar={p => setPaths(l => l.filter(x => x !== p))} />{indo && <div className="sup-nota">{indo}</div>}</>, limpar: () => setPaths([]) };
}

/** abre esta conversa no 360 (é por aqui que quem atende vê as fotos: o link do WhatsApp não leva arquivo) */
const linkSuporte = (id: number) => location.origin + "/?suporte=" + id;
/** primeira mensagem do WhatsApp: o resumo de tudo que o montador preencheu, com os dados da O.S. */
export const resumoWhats = (s: any, desc: string) => ["Oi! Abri o chamado " + s.id + " de suporte no 360 e preciso de ajuda agora na obra.", "", "Montador: " + (s.montador || "—"), "Cliente: " + (s.cliente || "—"), "O.S. " + s.numero + (s.venda ? " · venda " + s.venda : ""),
  s.endereco && "Endereço: " + s.endereco, s.produtos && "Montando: " + s.produtos, "", "*O que está acontecendo:*", desc, "",
  s.arquivos ? "Fotos, vídeos e áudios: " + (s.arquivos === 1 ? "1 arquivo" : s.arquivos + " arquivos") + " no 360: " + linkSuporte(s.id) : "Abrir no 360: " + linkSuporte(s.id)].filter(x => typeof x === "string").join("\n");
const textoWhats = (s: any) => s.whats ? `Olá! Continuando sobre a O.S. ${s.numero} (${s.cliente}): ` : resumoWhats(s, s.descricao);
/** no celular vai direto ao aplicativo: aba nova aberta depois do envio é bloqueada em alguns aparelhos */
const irWhats = (url: string) => { const m = url.match(/^https:\/\/wa\.me\/(\d+)\??(.*)$/); if (m) window.location.href = "whatsapp://send?phone=" + m[1] + (m[2] ? "&" + m[2] : ""); else abrirWhats(url); };

// ---------------- MONTADOR ----------------
/** botão dentro da O.S.: pedir ajuda agora (ou voltar para a conversa que já está aberta) */
export function PedirSuporte({ os, d }: { os: number; d: any }) {
  const { R, toast } = useApp() as any;
  const [meu, setMeu] = useState<any>(null);
  const [contato, setContato] = useState<any>(null);
  const [aberto, setAberto] = useState(false);
  const [tx, setTx] = useState(""); const [env, setEnv] = useState(false);
  const X = useAnexos(os);
  const ler = () => A.mtSuporteMeus().then((l: any[]) => setMeu((l || []).find(x => x.os === os && x.estado !== "resolvido") || null)).catch(() => null);
  useEffect(() => { ler(); A.mtSuporteContato().then(setContato).catch(() => null); window.addEventListener(MUDOU, ler); return () => window.removeEventListener(MUDOU, ler); }, [os]);
  const nome = contato?.nome || "Suporte";
  const enviar = async (whats: boolean) => {
    const desc = tx.trim().length >= 3 ? tx.trim() : X.paths.some(ehAudio) ? "Explicou por áudio" : X.paths.length ? "Mandou foto ou vídeo" : "";
    if (!desc) { toast("Escreva ou grave um áudio do que está acontecendo"); return; }
    setEnv(true);
    try {
      const id = await A.mtSuporteAbrir(os, desc, X.paths);
      const link = whats && contato?.telefone ? linkWhats(contato.telefone, resumoWhats({ id, montador: R.me()?.nomeCompleto || R.me()?.nome, cliente: d?.cliente, numero: d?.numero || os, venda: d?.venda, endereco: d?.endereco, arquivos: X.paths.length,
        produtos: (d?.produtos || []).map((p: any) => p.nome).filter(Boolean).slice(0, 4).join(", ") }, desc)) : "";
      setTx(""); X.limpar(); setAberto(false); mudou(); abrirSuporte(id);
      if (link) { A.mtSuporteContato(id).catch(() => null); irWhats(link); } else toast("Pedido enviado. " + nome + " recebeu agora.");
    } catch (e: any) { toast(e.message); } finally { setEnv(false); }
  };
  if (meu) return <button type="button" className="sup-cta aberto" onClick={() => abrirSuporte(meu.id)}><i>🛟</i><span><b>{meu.novasMontador ? nome + " respondeu" : meu.estado === "atendendo" ? nome + " está atendendo" : "Ajuda pedida, esperando resposta"}</b><small>Toque para abrir a conversa desta O.S.</small></span>{meu.novasMontador > 0 && <em>{meu.novasMontador}</em>}</button>;
  if (!aberto) return <button type="button" className="sup-cta" onClick={() => setAberto(true)}><i>🛟</i><span><b>Preciso de ajuda agora</b><small>{contato?.telefone ? "Fale com " + nome + " pelo WhatsApp ou aqui no 360. Não abre assistência." : "Fala direto com o suporte pelo chat. Não abre assistência."}</small></span></button>;
  return <div className="sup-form">
    <h3>Ajuda agora · {d?.cliente || "O.S. " + os}</h3>
    <p>{nome} recebe na hora. Isto não abre assistência: para pedir peça com retorno, use o botão de assistência no fim da O.S.</p>
    <label className="sup-l" htmlFor="sup-tx">O que está acontecendo? Escreva ou grave um áudio.</label>
    <textarea id="sup-tx" rows={4} value={tx} onChange={e => setTx(e.target.value)} placeholder="Ex.: a lateral do armário não encaixa na parede, sobra 3 cm" autoFocus />
    <div className="sup-l">Áudio, foto ou vídeo</div>{X.botoes}{X.previa}
    <div className="sup-env">{contato?.telefone && <button type="button" className="wa" disabled={env || !!X.indo} onClick={() => enviar(true)}>{env ? "Enviando…" : "📲 Falar com " + nome + " no WhatsApp"}</button>}
      <button type="button" className={contato?.telefone ? "chat" : "sim"} disabled={env || !!X.indo} onClick={() => enviar(false)}>{env ? "Enviando…" : "💬 " + (contato?.telefone ? "Falar pelo chat do 360" : "Enviar e falar pelo chat")}</button>
      <button type="button" className="nao" onClick={() => setAberto(false)}>Cancelar</button></div>
  </div>;
}

/** aba "Suporte" do montador: conversas abertas e as resolvidas */
export function MeusSuportes() {
  const [l, setL] = useState<any[] | null>(null); const [erro, setErro] = useState("");
  const ler = () => A.mtSuporteMeus().then((x: any) => { setL(x || []); setErro(""); }).catch((e: any) => setErro(e.message));
  useEffect(() => { ler(); const t = setInterval(ler, 20000); window.addEventListener(MUDOU, ler); return () => { clearInterval(t); window.removeEventListener(MUDOU, ler); }; }, []);
  if (!l) return <div className="mv-vazio">{erro || "Carregando…"}</div>;
  const ab = l.filter(x => x.estado !== "resolvido"), fim = l.filter(x => x.estado === "resolvido");
  return <><div className="mv-sec">Suporte na obra <i>{ab.length}</i></div>
    {ab.length ? ab.map(x => <LinhaSup key={x.id} x={x} montador />) : <div className="mv-vazio">Nenhum pedido aberto. Para pedir ajuda, abra a O.S. e toque em “Preciso de ajuda agora”.</div>}
    {fim.length > 0 && <><div className="mv-sec">Resolvidos <i>{fim.length}</i></div>{fim.map(x => <LinhaSup key={x.id} x={x} montador />)}</>}</>;
}

function LinhaSup({ x, montador }: { x: any; montador?: boolean }) {
  const [rot, tom] = EST[x.estado]; const novas = montador ? x.novasMontador : x.novasEquipe;
  return <button type="button" className={"sup-lin " + x.estado} onClick={() => abrirSuporte(x.id)}>
    <span><b>{montador ? x.cliente || "O.S. " + x.numero : x.montador}</b><small>{montador ? "O.S. " + x.numero : (x.cliente || "—") + " · O.S. " + x.numero}</small>
      <q>{x.estado === "resolvido" && x.solucao ? x.solucao : x.descricao}</q>
      <small>{x.estado === "resolvido" ? "resolvido em " + fmtDateTime(x.resolvido) : "pediu " + espera(x.criado)}{x.arquivos ? " · 🖼 " + x.arquivos : ""}{x.atendente && x.estado !== "aberto" ? " · " + x.atendente : ""}{x.whats ? " · seguiu pelo WhatsApp" : ""}</small></span>
    <em className={"t-" + tom}>{rot}</em>{novas > 0 && x.estado !== "resolvido" && <strong>{novas}</strong>}
  </button>;
}

// ---------------- CONVERSA (os dois lados) ----------------
const RAPIDAS = { montador: ["Estou esperando aqui", "Mandei a foto", "Pode me ligar?", "Deu certo, obrigado"], equipe: ["Já estou vendo", "Manda uma foto?", "Vou te ligar", "Deu certo?"] };
const SOLUCOES = ["Orientei pelo chat", "Orientei pelo WhatsApp", "Peça enviada de Uber", "Projetista esclareceu o projeto", "Combinado com o cliente"];
function Conversa({ id, fechar }: { id: number; fechar: () => void }) {
  const { toast } = useApp() as any;
  const voltar = useVoltar(fechar);
  const [s, setS] = useState<any>(null); const [erro, setErro] = useState(""); const [url, setUrl] = useState<Record<string, string>>({});
  const [contato, setContato] = useState<any>(null);
  const [tx, setTx] = useState(""); const [env, setEnv] = useState(false); const [fim, setFim] = useState(false); const [sol, setSol] = useState("");
  const X = useAnexos(s?.os || 0, p => fazer(() => A.mtSuporteResponder(id, "", [p])));
  const pe = useRef<HTMLDivElement>(null); const tem = useRef<Record<string, string>>({}); const n = useRef(0);
  const ler = async () => {
    try { const r = await A.mtSuporteVer(id); setS(r); setErro("");
      const faltam = r.msgs.flatMap((m: any) => m.arquivos || []).filter((p: string) => !tem.current[p]);
      if (faltam.length) { const l = await links(faltam).catch(() => ({})); tem.current = { ...tem.current, ...l }; setUrl(tem.current); }
      if (r.msgs.length !== n.current) { n.current = r.msgs.length; mudou(); setTimeout(() => pe.current?.scrollIntoView({ block: "end" }), 60); }
    } catch (e: any) { setErro(e.message); }
  };
  useEffect(() => { ler(); A.mtSuporteContato().then(setContato).catch(() => null); const t = setInterval(() => { if (document.visibilityState === "visible") ler(); }, 5000); return () => clearInterval(t); }, [id]);
  const fazer = async (f: () => Promise<any>, ok?: string) => { setEnv(true); try { await f(); if (ok) toast(ok); await ler(); mudou(); return true; } catch (e: any) { toast(e.message); return false; } finally { setEnv(false); } };
  const mandar = async () => { if (!tx.trim() && !X.paths.length) return; if (await fazer(() => A.mtSuporteResponder(id, tx.trim(), X.paths))) { setTx(""); X.limpar(); } };
  const podeEscrever = s && (s.meu || s.atende) && s.estado !== "resolvido";
  const wa = !s ? "" : s.meu ? (contato?.telefone ? linkWhats(contato.telefone, textoWhats(s)) : "") : s.atende && s.telMontador ? linkWhats(s.telMontador, `Olá, ${String(s.montador).split(" ")[0]}! Sobre a O.S. ${s.numero} (${s.cliente}): `) : "";
  return <div className="sup-tela" role="dialog" aria-label="Suporte à montagem"><div className="sup-cx">
    <TopoTela titulo={s ? (s.meu ? contato?.nome || "Suporte" : s.montador) + " · " + (s.cliente || "O.S. " + s.numero) : "Suporte à montagem"} voltar={voltar} />
    {!s ? <div className="mv-vazio">{erro || "Abrindo a conversa…"}</div> : <>
      <div className="sup-cab"><div><em className={"t-" + EST[s.estado][1]}>{EST[s.estado][0]}</em><span>O.S. {s.numero}{s.venda ? " · venda " + s.venda : ""}</span></div>{!s.meu && s.endereco && <small>📍 {s.endereco}</small>}
        <div className="sup-cab-b">{wa && <a className="wa" href={wa} target="_blank" rel="noopener" onClick={() => { if (s.meu) A.mtSuporteContato(id).catch(() => null); }}>📲 {s.meu ? "Continuar no WhatsApp" : "WhatsApp"}</a>}
          {s.atende && !s.meu && s.estado === "aberto" && <button type="button" disabled={env} onClick={() => fazer(() => A.mtSuporteEstado(id, "atendendo"), "Você está atendendo")}>Atender</button>}
          {s.atende && !s.meu && s.estado !== "resolvido" && <button type="button" disabled={env} onClick={() => setFim(v => !v)}>✅ Resolver</button>}
          {s.atende && !s.meu && s.estado === "resolvido" && <button type="button" disabled={env} onClick={() => fazer(() => A.mtSuporteEstado(id, "atendendo"), "Pedido reaberto")}>Reabrir</button>}</div>
        {fim && <div className="sup-fim"><label className="sup-l" htmlFor="sup-sol">Como foi resolvido?</label><div className="sup-rap">{SOLUCOES.map(x => <button type="button" key={x} onClick={() => setSol(x)}>{x}</button>)}</div>
          <textarea id="sup-sol" rows={2} value={sol} onChange={e => setSol(e.target.value)} /><button type="button" className="sim" disabled={env || sol.trim().length < 3} onClick={async () => { if (await fazer(() => A.mtSuporteEstado(id, "resolvido", sol.trim()), "Suporte resolvido")) { setFim(false); setSol(""); } }}>Marcar como resolvido</button></div>}
      </div>
      <div className="sup-msgs">{s.msgs.map((m: any) => m.sistema ? <div key={m.id} className="sis">{m.texto} · {fmtDateTime(m.em)}</div>
        : <div key={m.id} className={"bal" + ((s.meu ? m.montador : !m.montador) ? " eu" : "")}><small>{m.autor}</small>{m.texto && <p>{m.texto}</p>}<Midias paths={m.arquivos || []} url={url} /><small>{fmtDateTime(m.em)}</small></div>)}<div ref={pe} /></div>
      {podeEscrever ? <div className="sup-esc"><div className="sup-rap">{RAPIDAS[s.meu ? "montador" : "equipe"].map(t => <button type="button" key={t} disabled={env} onClick={() => fazer(() => A.mtSuporteResponder(id, t, []))}>{t}</button>)}</div>{X.previa}<div><textarea rows={2} value={tx} onChange={e => setTx(e.target.value)} placeholder="Escreva ou grave um áudio" aria-label="Mensagem" onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 820) { e.preventDefault(); if (!env && !X.indo) mandar(); } }} />
        <button type="button" className="sim" disabled={env || !!X.indo || (!tx.trim() && !X.paths.length)} onClick={mandar}>Enviar</button></div>{X.botoes}</div>
        : s.estado === "resolvido" && s.meu ? <div className="sup-nota" style={{ padding: 14 }}>Pedido resolvido. Se precisar de novo, abra a O.S. e peça ajuda.</div> : null}
    </>}
  </div></div>;
}

// ---------------- EQUIPE ----------------
/** monta uma vez no app: abre a conversa de qualquer lugar e avisa na hora quando um montador pede ajuda */
export function SuporteGlobal() {
  const { R } = useApp() as any;
  const [id, setId] = useState(0); const [c, setC] = useState<any>(null); const [oculto, setOculto] = useState(0);
  const equipe = atende(R);
  // aberto pelo link que vai no WhatsApp (/?suporte=ID)
  useEffect(() => { const n = Number(new URLSearchParams(location.search).get("suporte")); if (n > 0) { setId(n); history.replaceState(null, "", location.pathname); } }, []);
  useEffect(() => { const f = (e: any) => setId(Number(e.detail) || 0); window.addEventListener(EV, f); return () => window.removeEventListener(EV, f); }, []);
  useEffect(() => {
    if (!equipe) { setC(null); return; }
    const ler = () => A.mtSuporteContagem().then((x: any) => { setC(x); (window as any).__suporte = x; window.dispatchEvent(new Event("suporte-n")); }).catch(() => null);
    ler(); const t = setInterval(() => { if (document.visibilityState === "visible") ler(); }, 15000);
    window.addEventListener(MUDOU, ler); window.addEventListener("focus", ler);
    return () => { clearInterval(t); window.removeEventListener(MUDOU, ler); window.removeEventListener("focus", ler); };
  }, [equipe, R.currentUserId]);
  // montador: aviso fixo em qualquer tela quando o suporte responde
  const mont = !equipe && soMontador(R); const [resp, setResp] = useState<any>(null); const visto = useRef(0);
  useEffect(() => {
    if (!mont) return;
    const ler = () => A.mtSuporteMeus().then((l: any[]) => { const t = (l || []).reduce((s, x) => s + (x.estado !== "resolvido" ? Number(x.novasMontador || 0) : 0), 0);
      setResp((l || []).find(x => x.estado !== "resolvido" && x.novasMontador > 0) || null); if (t > visto.current) { try { navigator.vibrate?.(250); } catch { /* */ } } visto.current = t;
      (window as any).__suporte = { novos: t }; window.dispatchEvent(new Event("suporte-n")); }).catch(() => null);
    ler(); const t = setInterval(() => { if (document.visibilityState === "visible") ler(); }, 12000);
    window.addEventListener(MUDOU, ler); window.addEventListener("focus", ler);
    return () => { clearInterval(t); window.removeEventListener(MUDOU, ler); window.removeEventListener("focus", ler); };
  }, [mont, R.currentUserId]);
  const p = c?.primeiro;
  return <>
    {p && !id && p.id !== oculto && R.mySetores().includes("posvenda") && !R.mySetores().includes("juridico") && <div className="sup-faixa" role="alert"><button type="button" className="ab" onClick={() => abrirSuporte(p.id)}><i>🛟</i><span><b>{String(p.montador).split(" ").slice(0, 2).join(" ")} pede ajuda na obra</b><small>{p.cliente || "O.S. " + p.numero} · {espera(p.criado)} · {p.descricao}</small></span><em>Atender</em></button><button type="button" className="fx" aria-label="Esconder este aviso" onClick={() => setOculto(p.id)}>✕</button></div>}
    {resp && !id && <div className="sup-faixa resp" role="alert"><button type="button" className="ab" onClick={() => abrirSuporte(resp.id)}><i>💬</i><span><b>O suporte respondeu</b><small>{resp.cliente || "O.S. " + resp.numero}</small></span><em>Abrir</em></button></div>}
    {id > 0 && <Conversa key={id} id={id} fechar={() => setId(0)} />}
  </>;
}
/** nº de pedidos esperando, para o menu */
export function useSuporteN() {
  const ver = () => Number(((window as any).__suporte || {}).novos || 0);
  const [n, setN] = useState(ver);
  useEffect(() => { const f = () => setN(ver()); window.addEventListener("suporte-n", f); return () => window.removeEventListener("suporte-n", f); }, []);
  return n;
}

export default function SuporteMontagem({ resolvidos }: { resolvidos?: boolean }) {
  const { R } = useApp() as any;
  const [l, setL] = useState<any[] | null>(null); const [erro, setErro] = useState(""); const [q, setQ] = useState(""); const [cfg, setCfg] = useState(false);
  const ler = () => A.mtSuporteLista(resolvidos ? "resolvidos" : "abertos", q).then((x: any) => { setL(x || []); setErro(""); }).catch((e: any) => { setErro(e.message); });
  useEffect(() => { const i = setTimeout(ler, q ? 350 : 0); const t = setInterval(ler, 15000); window.addEventListener(MUDOU, ler); return () => { clearTimeout(i); clearInterval(t); window.removeEventListener(MUDOU, ler); }; }, [resolvidos, q]);
  const esp = (l || []).filter(x => x.estado === "aberto"), and = (l || []).filter(x => x.estado === "atendendo");
  return <section className="view active" id="view-suporte-mont">
    <div className="view-head"><div><h2>🛟 Suporte à montagem{resolvidos ? " · resolvidos" : ""}</h2><p>{resolvidos ? "Ajudas já resolvidas, com a conversa e as fotos guardadas na O.S." : "Montador na obra pedindo ajuda agora, pelo aplicativo. Não abre assistência nem mexe no pós-venda do cliente."}</p></div>
      {R.mySetores().includes("gestao") && !resolvidos && <button className="btn ghost sm" onClick={() => setCfg(v => !v)}>⚙ Quem atende e telefone</button>}</div>
    {cfg && <Config fechar={() => setCfg(false)} />}
    <div className="toolbar"><div className="search"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar montador, cliente, O.S. ou venda" /></div></div>
    {erro && <div className="aviso-anexo">{erro} <button className="btn sm ghost" onClick={ler}>Tentar de novo</button></div>}
    {l === null ? (erro ? null : <div className="empty">Carregando…</div>) : !l.length ? <div className="empty"><div className="big">{q ? "Nada encontrado" : resolvidos ? "Nenhum suporte resolvido ainda" : "Nenhum montador esperando"}</div></div>
      : resolvidos ? l.map(x => <LinhaSup key={x.id} x={x} />) : <>
        {esp.length > 0 && <><h3 className="sup-h">Esperando resposta <span className="pill">{esp.length}</span></h3>{esp.map(x => <LinhaSup key={x.id} x={x} />)}</>}
        {and.length > 0 && <><h3 className="sup-h">Em atendimento <span className="pill">{and.length}</span></h3>{and.map(x => <LinhaSup key={x.id} x={x} />)}</>}</>}
  </section>;
}
function Config({ fechar }: { fechar: () => void }) {
  const { R, st, toast } = useApp() as any;
  const [f, setF] = useState<any>(null);
  useEffect(() => { A.mtSuporteContato().then((c: any) => setF({ telefone: c.telefone || "", nome: c.nome || "", avisar: c.avisar || [] })).catch((e: any) => toast(e.message)); }, []);
  if (!f) return null;
  const gente = st.usuarios.filter((u: any) => u.ativo && (u.setores || []).includes("posvenda"));
  return <div className="card" style={{ marginBottom: 14, padding: 16 }}><div className="grid">
    <div className="field"><label>WhatsApp que o montador abre</label><input value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} placeholder="(41) 99999-9999" inputMode="tel" /></div>
    <div className="field"><label>Nome de quem atende</label><input value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} /></div>
    <div className="field full"><label>Quem recebe o aviso no celular</label>{gente.map((u: any) => <label key={u.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 36 }}><input type="checkbox" style={{ width: 18 }} checked={f.avisar.includes(u.id)} onChange={e => setF({ ...f, avisar: e.target.checked ? [...f.avisar, u.id] : f.avisar.filter((x: string) => x !== u.id) })} />{u.nome} · {R.setoresLabel(u)}</label>)}</div></div>
    <p className="hint">Sem telefone, o montador usa só o chat. Sem ninguém marcado, o aviso vai para todo o setor.</p>
    <div style={{ display: "flex", gap: 8 }}><button className="btn primary" onClick={async () => { try { await A.mtSuporteCfgSalvar(f.telefone, f.nome, f.avisar); toast("Salvo"); fechar(); } catch (e: any) { toast(e.message); } }}>Salvar</button><button className="btn ghost" onClick={fechar}>Cancelar</button></div></div>;
}
/** histórico na ficha da O.S.: separado das assistências */
export function SuporteDaOs({ os }: { os: number }) {
  const [l, setL] = useState<any[]>([]);
  useEffect(() => { const ler = () => A.mtSuporteDaOs(os).then((x: any) => setL(x || [])).catch(() => null); ler(); window.addEventListener(MUDOU, ler); return () => window.removeEventListener(MUDOU, ler); }, [os]);
  if (!l.length) return null;
  return <div className="panel" style={{ marginTop: 12 }}><h3>🛟 Suporte na obra <span className="pill">{l.length}</span></h3><p className="hint">Ajudas que o montador pediu durante a montagem. Não são assistência.</p>{l.map(x => <LinhaSup key={x.id} x={x} />)}</div>;
}
