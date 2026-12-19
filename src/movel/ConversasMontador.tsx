// 💬 Conversas do montador: tudo que ele abriu fica aqui (ajuda na obra e conversa com os setores), com o que chegou de novo.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { chat, abrirChat, type Conversa } from "../lib/chat";
import { SETORES_MONTADOR } from "../lib/chatMontador";
import { MeusSuportes, AvisoHorarioSuporte } from "../comp/Suporte";

const quando = (iso: string) => { const d = new Date(iso), h = new Date(); return d.toDateString() === h.toDateString() ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };
const MUDOU = "a360-chat-mont";

/** conversas com os setores que já têm mensagem, e quantas não foram lidas */
export function useConversasMontador() {
  const { R } = useApp() as any; const eu = R.currentUserId;
  const [l, setL] = useState<Conversa[]>([]);
  useEffect(() => {
    const ler = () => chat.minhas(eu).then(x => setL(x.filter(c => c.tipo !== "setor" && c.ultima_txt))).catch(() => null);
    ler(); const t = setInterval(() => { if (document.visibilityState === "visible") ler(); }, 30000); const off = chat.ouvir(() => setTimeout(ler, 400));
    window.addEventListener("focus", ler); window.addEventListener(MUDOU, ler);
    return () => { clearInterval(t); off(); window.removeEventListener("focus", ler); window.removeEventListener(MUDOU, ler); };
  }, [eu]);
  return { l, novas: l.reduce((s, c) => s + (c.nao_lidas || 0), 0), eu };
}
const nomeDe = (c: Conversa) => SETORES_MONTADOR.find(s => s.id === c.setor_id)?.nome || c.nome;
const icDe = (c: Conversa) => SETORES_MONTADOR.find(s => s.id === c.setor_id)?.ic || "💬";

export function LinhasConversa({ l, eu }: { l: Conversa[]; eu: string }) {
  return <>{l.map(c => <button key={c.id} type="button" className={"cm-lin" + (c.nao_lidas ? " nova" : "")} onClick={() => { abrirChat(c.id); setTimeout(() => window.dispatchEvent(new Event(MUDOU)), 1500); }}>
    <i>{icDe(c)}</i><span><b>{nomeDe(c)}</b><small>{c.ultima_autor === eu ? "Você: " : ""}{c.ultima_txt}</small></span><em>{quando(c.ultima_em)}{c.nao_lidas > 0 && <u>{c.nao_lidas}</u>}</em></button>)}</>;
}

/** escolher o setor; dentro da O.S. a mensagem já começa com o nº e o cliente */
export function EscolherSetor({ texto = "", fechar }: { texto?: string; fechar?: () => void }) {
  const { toast } = useApp() as any; const [indo, setIndo] = useState("");
  const ir = async (id: string) => { setIndo(id); try { const c = await chat.abrirSetor(id); fechar?.(); abrirChat(c, texto); } catch (e: any) { toast(e.message || "Não foi possível abrir a conversa"); } finally { setIndo(""); } };
  return <div className="cm-set">{SETORES_MONTADOR.map(s => <button key={s.id} type="button" disabled={!!indo} onClick={() => ir(s.id)}><i>{s.ic}</i><span><b>{s.nome}</b><small>{indo === s.id ? "Abrindo…" : s.para}</small></span></button>)}</div>;
}

/** dentro da O.S. */
export function FalarComSetor({ d }: { d: any }) {
  const [ab, setAb] = useState(false);
  return <div style={{ marginBottom: 12 }}><button type="button" className="cm-abrir" aria-expanded={ab} onClick={() => setAb(v => !v)}>💬 Falar com um setor sobre esta O.S.<em>{ab ? "▴" : "▾"}</em></button>
    {ab && <EscolherSetor texto={"O.S. " + (d.numero || d.os) + " · " + (d.cliente || "") + (d.venda ? " · venda " + d.venda : "") + "\n"} fechar={() => setAb(false)} />}</div>;
}

/** aba Conversas */
export function ConversasMontador() {
  const { l, eu } = useConversasMontador();
  return <>
    {l.length > 0 && <><div className="mv-sec">💬 Suas conversas <i>{l.length}</i></div><LinhasConversa l={l} eu={eu} /></>}
    <MeusSuportes />
    <div className="mv-sec">Falar com um setor</div><AvisoHorarioSuporte curto /><EscolherSetor />
  </>;
}
