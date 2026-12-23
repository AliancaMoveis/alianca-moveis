// 💬 WhatsApp da montagem (3316-9063) a partir do TELEFONE — para o call center conversar com o cliente ANTES de abrir
// o ticket, e para levar o que o cliente mandou (fotos, vídeos, PDFs) para dentro do ticket (histórico do cliente).
import { useEffect, useRef, useState } from "react";
import { sb } from "../lib/supabase";
import { A, enviarArquivos, enviarFotos } from "../lib/acoes";

export type MsgWa = { id: string; dir: string; tipo?: string; texto?: string; anexo?: any; em: string; autor?: string; status?: string; erro?: string; anexadoA?: string | null };
const hm = (s: string) => { const d = new Date(s); return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
export const temArquivo = (m: MsgWa) => m.dir === "in" && !!m.anexo?.path;
const ehAudio = (m: MsgWa) => /^audio\//.test(String(m.anexo?.mime || "")) || ["voice", "audio"].includes(String(m.tipo || ""));

/** Leva para o ticket o que o cliente mandou no WhatsApp da montagem. Áudio fica só no WhatsApp (o ticket não guarda áudio). */
export async function anexarDoWhats(chamadoId: string, msgs: MsgWa[]): Promise<{ ok: number; pulados: number }> {
  const lista = msgs.filter(m => temArquivo(m) && !ehAudio(m));
  const fotos: any[] = [], outros: any[] = [];
  for (const m of lista) {
    const { data } = await sb.storage.from("lead-chat").createSignedUrl(m.anexo.path, 600);
    if (!data?.signedUrl) continue;
    const blob = await (await fetch(data.signedUrl)).blob();
    const mime = String(m.anexo.mime || blob.type || "");
    const nome = String(m.anexo.nome || "whatsapp_" + new Date(m.em).toISOString().slice(0, 16).replace(/\D/g, ""));
    if (mime.startsWith("image/")) fotos.push({ nome, blob, original: true });
    else if (mime.startsWith("video/")) outros.push({ nome, blob, tipo: "video" });
    else if (mime === "application/pdf") outros.push({ nome, blob, tipo: "pdf" });
  }
  const itens = [...(fotos.length ? await enviarFotos(chamadoId, fotos) : []), ...(outros.length ? await enviarArquivos(chamadoId, outros) : [])];
  if (itens.length) {
    await A.adicionarAnexos(chamadoId, itens, false);
    await A.adicionarNota(chamadoId, `📲 ${itens.length} arquivo(s) que o cliente mandou pelo WhatsApp da montagem foram anexados a este atendimento.`).catch(() => null);
  }
  const ids = msgs.filter(temArquivo).map(m => m.id);
  if (ids.length) await sb.rpc("wa_msg_anexado", { p_msgs: ids, p_chamado: chamadoId });
  return { ok: itens.length, pulados: msgs.filter(temArquivo).length - itens.length };
}

export function MidiaWa({ a, mini }: { a: any; mini?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let vivo = true; if (a?.path) sb.storage.from("lead-chat").createSignedUrl(a.path, 3600).then(({ data }) => { if (vivo) setUrl(data?.signedUrl || null); }); return () => { vivo = false; }; }, [a?.path]);
  if (!a?.path) return null;
  if (!url) return <div style={{ fontSize: 12, opacity: .7 }}>📎 carregando…</div>;
  const m = String(a.mime || ""), tam = mini ? 90 : 220;
  return m.startsWith("image/") ? <a href={url} target="_blank" rel="noreferrer"><img src={url} style={{ maxWidth: tam, maxHeight: tam, borderRadius: 8, display: "block" }} /></a>
    : m.startsWith("audio/") ? <audio controls src={url} style={{ maxWidth: 240 }} />
    : m.startsWith("video/") ? <video controls src={url} style={{ maxWidth: tam, borderRadius: 8 }} />
    : <a href={url} target="_blank" rel="noreferrer">📎 {a.nome || "arquivo"}</a>;
}

/** Botão "💬 Conversa 360" pelo telefone (antes de existir o ticket). `sel` = arquivos do cliente marcados para irem ao ticket. */
export function ConversaPorTelefone({ tel, sel, setSel, toast }: { tel: string; sel: MsgWa[]; setSel: (l: MsgWa[]) => void; toast: (m: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const [conv, setConv] = useState<any>(undefined);
  const [msgs, setMsgs] = useState<MsgWa[]>([]);
  const [texto, setTexto] = useState("");
  const [indo, setIndo] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const dig = String(tel || "").replace(/\D/g, "");
  useEffect(() => { setConv(undefined); if (dig.length < 10) return;
    const h = setTimeout(() => sb.rpc("wa_conversa_por_tel", { p_tel: dig }).then(({ data }) => setConv(data || null)), 400); return () => clearTimeout(h); }, [dig]);
  const ler = async () => { if (!conv?.id) return; const { data, error } = await sb.rpc("mt_wa_msgs", { p_id: conv.id }); if (error) { toast(error.message); return; }
    const l = (data as MsgWa[]) || []; setMsgs(l);
    // marca sozinho o que o cliente mandou nos últimos 3 dias e ainda não foi para nenhum ticket
    if (!sel.length) setSel(l.filter(m => temArquivo(m) && !m.anexadoA && +new Date(m.em) > Date.now() - 3 * 864e5)); };
  useEffect(() => { if (!aberto) return; ler(); const t = setInterval(ler, 5000); return () => clearInterval(t); }, [aberto, conv?.id]);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  if (dig.length < 10) return null;
  const enviar = async () => { if (!texto.trim()) return; setIndo(true);
    try { const { error } = await sb.rpc("mt_wa_enviar", { p_id: conv.id, p_texto: texto.trim() }); if (error) throw error; setTexto(""); await ler(); } catch (e: any) { toast(e.message); } finally { setIndo(false); } };
  const iniciar = async () => { setIndo(true);
    try { const { error } = await sb.rpc("mt_wa_abrir", { p_id: conv.id }); if (error) throw error; toast("📨 Mensagem para abrir a conversa enviada — quando o cliente responder, dá para escrever"); await ler(); } catch (e: any) { toast(e.message); } finally { setIndo(false); } };
  const marcado = (m: MsgWa) => sel.some(x => x.id === m.id);
  const nArq = msgs.filter(temArquivo).length;
  return <>
    <button type="button" className="btn sm" onClick={() => setAberto(true)} disabled={conv === undefined}
      style={conv?.janela ? { borderColor: "#1AA06D", boxShadow: "0 0 0 2px rgba(26,160,109,.28)" } : conv ? { borderColor: "#E07A1F" } : undefined}
      title={conv ? (conv.janela ? "Janela de 24 h aberta — dá para escrever" : "Janela fechada — dá para mandar o modelo de abrir a conversa") : "Este telefone ainda não falou com o WhatsApp da montagem"}>
      💬 Conversa 360{sel.length ? ` · 📎 ${sel.length} para o ticket` : ""}</button>
    {aberto && <div className="overlay on" onMouseDown={e => { if (e.target === e.currentTarget) setAberto(false); }}>
      <div className="modal" style={{ maxWidth: 720, width: "96vw" }}>
        <div className="mh"><div className="tid">💬 WhatsApp da montagem · {conv?.nome || tel}</div><button type="button" className="x" onClick={() => setAberto(false)}>&times;</button></div>
        <div className="mb" style={{ padding: 0 }}>
          {!conv ? <div style={{ padding: 16 }}>Este telefone ainda não conversou com o WhatsApp da montagem (3316-9063). Abra o ticket e use <b>💬 Conversa 360</b> dentro dele para chamar o cliente — o 360 cria a conversa.</div> : <>
            <div style={{ padding: "8px 14px", background: "#FFF6D6", fontSize: 13 }}>📎 Marque o que o cliente mandou para ir junto para o ticket {nArq ? `(${nArq} arquivo${nArq > 1 ? "s" : ""} nesta conversa)` : ""}. O que já foi para outro ticket aparece indicado.</div>
            <div style={{ height: "52vh", overflowY: "auto", padding: 12, background: "#EFEAE2" }}>
              {msgs.map(m => m.dir === "sys" ? <div key={m.id} style={{ textAlign: "center", fontSize: 12, margin: "6px 0" }}><span style={{ background: "#FFF6D6", borderRadius: 8, padding: "3px 10px" }}>{m.texto}</span></div>
                : <div key={m.id} style={{ display: "flex", justifyContent: m.dir === "out" ? "flex-end" : "flex-start", marginBottom: 6 }}>
                  <div style={{ maxWidth: "78%", background: m.dir === "out" ? "#D9FDD3" : "#fff", borderRadius: 10, padding: "6px 9px", whiteSpace: "pre-wrap", fontSize: 14, outline: marcado(m) ? "3px solid #1AA06D" : undefined }}>
                    {m.anexo && <MidiaWa a={m.anexo} />}
                    {m.texto}
                    {temArquivo(m) && <label style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 12, fontWeight: 800, marginTop: 4, color: "#1F5E3F", cursor: "pointer" }}>
                      <input type="checkbox" checked={marcado(m)} onChange={e => setSel(e.target.checked ? [...sel, m] : sel.filter(x => x.id !== m.id))} /> anexar ao ticket
                      {m.anexadoA && m.anexadoA !== "nao" && <span style={{ fontWeight: 400, color: "#92400e" }}> · já está no {m.anexadoA}</span>}</label>}
                    <div style={{ fontSize: 10.5, color: "#667781", textAlign: "right" }}>{m.dir === "out" ? "✍ " + (m.autor || "automático") + " · " : ""}{hm(m.em)}</div>
                  </div></div>)}
              <div ref={fim} />
            </div>
            {conv.janela || msgs.some(m => m.dir === "in" && +new Date(m.em) > Date.now() - 24 * 3600e3)
              ? <div style={{ display: "flex", gap: 8, padding: 10 }}><textarea rows={2} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escreva para o cliente…" style={{ flex: 1 }}
                  onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} /><button type="button" className="btn primary" disabled={indo || !texto.trim()} onClick={enviar}>Enviar</button></div>
              : <div style={{ padding: 10, fontSize: 13 }}>Janela de 24 h fechada. <button type="button" className="btn sm" disabled={indo} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }} onClick={iniciar}>📨 Iniciar conversa (abrir janela)</button></div>}
          </>}
        </div></div></div>}
  </>;
}
