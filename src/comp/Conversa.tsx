// Conversa com o cliente dentro do 360, para a equipe parar de abrir a Kommo a cada resposta.
//
// Usa o mesmo visual do Assistente (classes .as-*): abre pela lateral, com o nome do cliente
// em cima, o histórico como bate-papo e a caixa de escrever embaixo.
//
// A regra que manda aqui é a janela de 24h da Meta, contada a partir da ÚLTIMA mensagem DO
// CLIENTE. Dentro dela o WhatsApp entrega texto livre; fora dela, não entrega nada que não
// seja modelo aprovado. Por isso, com a janela fechada a caixa de texto nem aparece: a pessoa
// não escreve, não clica, não fica achando que o sistema engoliu a mensagem.
import { useEffect, useRef, useState } from "react";
import { A } from "../lib/acoes";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";

const ENTER_CHAVE = "ck.conversa.enterEnvia";
const GRANDE_CHAVE = "ck.conversa.grande";

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};
/** quanto falta para a janela fechar, em palavras que servem para decidir ("faltam 3h")
 *  Escrito com "min" no fim de propósito: "fecha em 22h29" era lido como o HORÁRIO 22:29,
 *  e a janela de 24h parecia ser de 12. */
function restante(fechaEm: string | null): string {
  if (!fechaEm) return "";
  const ms = +new Date(fechaEm) - Date.now();
  if (ms <= 0) return "";
  const h = Math.floor(ms / 3600e3), m = Math.round((ms % 3600e3) / 60e3);
  return h >= 1 ? `${h}h${m ? String(m).padStart(2, "0") + "min" : ""}` : `${m}min`;
}
/** o relógio de quando a janela fecha — some com qualquer dúvida sobre o tempo restante */
function quandoFecha(fechaEm: string | null): string {
  if (!fechaEm) return "";
  const d = new Date(fechaEm), hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  const hh = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return mesmoDia ? `hoje às ${hh}` : `amanhã às ${hh}`;
}

export function Conversa({ c, onFechar, onModelo, onJanela, ler, mandar, rodapeFechada, iniciar, titulo }:
  { c: any; onFechar: () => void; onModelo?: () => void; onJanela?: (j: { aberta: boolean; fechaEm: string | null }) => void;
    /** montagem: lê e envia pelas funções dela (número da montagem) em vez das do checklist */
    ler?: () => Promise<any>; mandar?: (texto: string) => Promise<void>; rodapeFechada?: string;
    /** Conversa 360: janela fechada → botão "Iniciar conversa" (modelo aprovado) */
    iniciar?: () => Promise<void>; titulo?: string }) {
  const { R, toast, recarregar } = useApp() as any;
  const [v, setV] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  // a preferência fica no aparelho de cada uma: quem digita rápido quer Enter, quem escreve
  // textos longos prefere o botão. Ligado por padrão, que é o hábito do WhatsApp.
  const [enterEnvia, setEnterEnvia] = useState(() => {
    try { return localStorage.getItem(ENTER_CHAVE) !== "0"; } catch { return true; }
  });
  const fim = useRef<HTMLDivElement>(null);
  // maximizar fica guardado no aparelho: quem gosta da conversa grande não reabre toda vez
  const [grande, setGrande] = useState(() => { try { return localStorage.getItem(GRANDE_CHAVE) === "1"; } catch { return false; } });
  const alternarTamanho = () => setGrande(g => { const n = !g; try { localStorage.setItem(GRANDE_CHAVE, n ? "1" : "0"); } catch { /* aparelho sem storage: vale só nesta sessão */ } return n; });

  const carregar = async () => {
    try {
      const d = await (ler ? ler() : A.ckConversa(c.id));
      setV(d); setErro("");
      // devolve o estado REAL da janela para quem abriu o painel, para o botão não ficar
      // laranja do lado de um painel que diz "janela aberta"
      if (d?.janela) onJanela?.({ aberta: !!d.janela.aberta, fechaEm: d.janela.fechaEm || null });
    } catch (e: any) { setErro(e.message || "Não consegui carregar a conversa"); }
  };
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, [c.id]);
  // Tempo real (11/12/2026): com o painel aberto, a conversa se atualiza sozinha a cada 4 s — a resposta, a foto
  // ou o áudio do cliente aparecem sem fechar e abrir. Vale para todas as conversas de WhatsApp do 360
  // (checklist, montagem e Conversa 360), que usam este mesmo painel. Com a aba do navegador escondida, não consulta.
  const ultimo = useRef("");
  useEffect(() => {
    let vivo = true;
    const t = setInterval(async () => {
      if (document.hidden) return;
      try {
        const d = await (ler ? ler() : A.ckConversa(c.id));
        if (!vivo) return;
        const chave = JSON.stringify([d?.mensagens?.length, d?.mensagens?.[d.mensagens.length - 1], d?.janela]);
        if (chave === ultimo.current) return;
        ultimo.current = chave;
        setV(d);
        if (d?.janela) onJanela?.({ aberta: !!d.janela.aberta, fechaEm: d.janela.fechaEm || null });
      } catch { /* a próxima volta tenta de novo */ }
    }, 4000);
    return () => { vivo = false; clearInterval(t); };
    /* eslint-disable-next-line */
  }, [c.id]);
  // desce para o fim só quando chega mensagem nova (não a cada atualização)
  const qtd = v?.mensagens?.length || 0;
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [qtd]);
  // Instalado como app no iPhone não existe botão "voltar" do navegador: sem isto, quem abre a
  // conversa fica preso nela. Esc fecha no computador; tocar fora fecha no celular.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  async function enviar() {
    const t = texto.trim();
    if (!t) return;
    setEnviando(true);
    try {
      if (mandar) await mandar(t);
      else await A.kommoMensagem({
        chamado: c.id, cliente: c.cliente, telefone: c.telefone, pedido: c.pedido || null,
        texto: t, por: R.me()?.nome || "", assunto: "conversa",
      });
      setTexto("");
      await carregar();
      recarregar?.();
    } catch (e: any) { toast(e.message || "Não consegui enviar"); }
    finally { setEnviando(false); }
  }

  // 📎 anexar (22/12/2026): o arquivo sobe para o 360 e vai ao cliente como link no WhatsApp (a Kommo só manda
  // texto livre; é o mesmo jeito do contrato). O link vale 30 dias. O que estiver escrito vai junto, antes do link.
  const arqRef = useRef<HTMLInputElement>(null);
  async function anexar(f: File) {
    if (f.size > 30 * 1024 * 1024) { toast("Arquivo grande demais (máximo 30 MB)"); return; }
    setEnviando(true);
    try {
      const limpo = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80) || "arquivo";
      const path = `wa_enviados/${c.id}/${Date.now()}_${limpo}`;
      const up = await sb.storage.from("anexos").upload(path, f, { contentType: f.type || undefined, upsert: false });
      if (up.error) throw new Error("Não consegui subir o arquivo: " + up.error.message);
      const { data, error } = await sb.storage.from("anexos").createSignedUrl(path, 30 * 24 * 3600);
      if (error || !data?.signedUrl) throw new Error("Não consegui gerar o link do arquivo");
      const msg = (texto.trim() ? texto.trim() + "\n\n" : "") + `📎 ${f.name}:\n${data.signedUrl}\n\n(Abra o link para ver ou baixar. O link vale 30 dias.)`;
      if (mandar) await mandar(msg);
      else await A.kommoMensagem({ chamado: c.id, cliente: c.cliente, telefone: c.telefone, pedido: c.pedido || null, texto: msg, por: R.me()?.nome || "", assunto: "conversa" });
      setTexto(""); toast("Arquivo enviado");
      await carregar(); recarregar?.();
    } catch (e: any) { toast(e.message || "Não consegui enviar o arquivo"); }
    finally { setEnviando(false); if (arqRef.current) arqRef.current.value = ""; }
  }

  async function iniciarAgora() {
    if (!iniciar) return;
    setEnviando(true);
    try { await iniciar(); toast("Enviado: \"Podemos dar continuidade na conversa?\" — quando o cliente responder, a janela abre aqui"); await carregar(); recarregar?.(); }
    catch (e: any) { toast(e.message || "Não consegui iniciar a conversa"); }
    finally { setEnviando(false); }
  }

  const aberta = !!v?.janela?.aberta;
  const falta = restante(v?.janela?.fechaEm || null);

  return (
    <>
    <div className="as-fundo" onClick={onFechar} aria-hidden="true" />
    <div className={"as-painel" + (grande ? " grande" : "")} role="dialog" aria-label={"Conversa com " + c.cliente}>
      <div className="as-topo">
        <div className="as-av">💬</div>
        <div className="as-tt">
          <b style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v?.cliente || c.cliente}</b>
          <span>{titulo ? titulo + " · " : ""}{(v?.pedido || c.pedido) ? "Venda " + (v?.pedido || c.pedido) + " · " : ""}{v?.telefone || c.telefone || "sem telefone"}</span>
        </div>
        <button className="as-ic" onClick={alternarTamanho}
          title={grande ? "Voltar ao tamanho normal" : "Maximizar a conversa"}
          aria-label={grande ? "Voltar ao tamanho normal" : "Maximizar a conversa"}>{grande ? "⤡" : "⤢"}</button>
        <button className="as-ic" onClick={onFechar} title="Fechar">✕</button>
      </div>

      {/* a janela é a primeira coisa que a pessoa precisa ver: decide o que ela pode fazer */}
      <div style={{
        padding: "7px 12px", fontSize: 12.5, lineHeight: 1.35,
        background: aberta ? "#E8F5EE" : "#FDEEE9", color: aberta ? "#17543F" : "#8A2E13",
        borderBottom: "1px solid #E4E2DB", fontWeight: 600,
      }}>
        {!v ? "Carregando…" : aberta
          ? `🟢 Janela aberta — dá para escrever o que quiser${falta ? ` · ainda faltam ${falta}, fecha ${quandoFecha(v?.janela?.fechaEm || null)}` : ""}`
          : "🔴 Janela fechada — o WhatsApp só entrega modelo aprovado"}
      </div>

      {v?.ofertas?.length > 0 && <div style={{ padding: "7px 12px", fontSize: 12.5, background: "#FFF7E6", borderBottom: "1px solid #E4E2DB", color: "#7A4B00" }}>
        <b>📅 Datas já oferecidas</b> (não repita):{" "}
        {v.ofertas.map((o: any, i: number) => <span key={i}>{i ? " · " : ""}<b>{(o.dias || []).map((d: string) => d.slice(8, 10) + "/" + d.slice(5, 7)).join(", ")}</b> com {String(o.montador || "").split(" ")[0]}{o.por ? " (" + String(o.por).split(" ")[0] + ")" : ""}</span>)}
      </div>}
      <div className="as-msgs">
        {erro && <div className="as-txt" style={{ color: "#8A2E13" }}>{erro}</div>}
        {v && !v.mensagens.length && <div className="as-txt">Nenhuma mensagem registrada com este cliente ainda.</div>}
        {v?.mensagens?.map((m: any, i: number) => (
          <div key={i} className={m.de === "cliente" ? "as-txt" : "as-u"}>
            {m.anexo && <AnexoMsg a={m.anexo} />}
            {m.texto}
            <div style={{ fontSize: 10.5, opacity: .65, marginTop: 4 }}>
              {hhmm(m.em)}{m.de === "loja" && m.por ? " · " + m.por : ""}
            </div>
          </div>
        ))}
        {v?.parcial && !!v.mensagens.length && (
          <div style={{ fontSize: 11, color: "#486356", textAlign: "center", padding: "2px 10px" }}>
            {v.outrosPedidos > 0 && <>Esta é a conversa do telefone, então inclui {v.outrosPedidos === 1
              ? "mais um pedido deste mesmo número" : `mais ${v.outrosPedidos} pedidos deste mesmo número`}.<br /></>}
            Aqui aparece o que passou pelo 360. Mensagem digitada à mão dentro da Kommo não entra nesta lista.
          </div>
        )}
        <div ref={fim} />
      </div>

      {aberta ? (
        <div style={{ borderTop: "1px solid #E4E2DB", background: "#fff", padding: 10 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={2}
              placeholder="Escreva para o cliente…" disabled={enviando}
              onKeyDown={e => {
                if (e.key !== "Enter") return;
                // Enter manda quando a pessoa escolheu isso; Shift+Enter sempre quebra linha,
                // como no WhatsApp. Ctrl+Enter continua mandando dos dois jeitos.
                if (e.shiftKey) return;
                if (enterEnvia || e.ctrlKey || e.metaKey) { e.preventDefault(); enviar(); }
              }}
              style={{ flex: 1, resize: "none", border: "1px solid #D5D2C9", borderRadius: 12, padding: "8px 10px", font: "14px Inter,system-ui,sans-serif" }} />
            <input ref={arqRef} type="file" hidden accept="image/*,application/pdf,video/*,audio/*,.doc,.docx,.xls,.xlsx,.dxf,.zip"
              onChange={e => { const f = e.target.files?.[0]; if (f) anexar(f); }} />
            <button className="btn" disabled={enviando} title="Anexar foto, PDF ou arquivo (vai como link para o cliente)"
              onClick={() => arqRef.current?.click()}>📎</button>
            <button className="btn primary" disabled={enviando || !texto.trim()} onClick={enviar}>
              {enviando ? "Enviando…" : "Enviar"}
            </button>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 7, fontSize: 12, color: "#486356", cursor: "pointer" }}>
            <input type="checkbox" checked={enterEnvia}
              onChange={e => { setEnterEnvia(e.target.checked); try { localStorage.setItem(ENTER_CHAVE, e.target.checked ? "1" : "0"); } catch { /* sem localStorage, vale só nesta sessão */ } }} />
            Enviar com Enter <span style={{ opacity: .75 }}>(Shift+Enter quebra linha)</span>
          </label>
        </div>
      ) : (
        <div style={{ borderTop: "1px solid #E4E2DB", background: "#fff", padding: 10, fontSize: 12.5, color: "#486356" }}>
          {v?.janela?.ultimaDoCliente
            ? `O cliente não escreve desde ${hhmm(v.janela.ultimaDoCliente)}.`
            : "Este cliente ainda não respondeu nenhuma mensagem."}
          {iniciar ? <>
              {v?.abriuEm ? ` Já pedimos para continuar a conversa em ${hhmm(v.abriuEm)}.` : ""} Para falar com ele, envie o modelo aprovado:
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                <button className="btn primary sm" disabled={enviando || !v} onClick={iniciarAgora}>
                  {enviando ? "Enviando…" : "👋 Iniciar conversa"}
                </button>
              </div>
              <div style={{ fontSize: 11.5, marginTop: 6 }}>Vai: “Olá! Aqui é da Aliança Móveis. Podemos dar continuidade na conversa?” — quando o cliente responder, a janela abre e dá para escrever.</div>
              {v?.docsPendentes && <div style={{ fontSize: 11.5, marginTop: 4, color: "#7A4B00" }}>📄 Contrato pedido: sai sozinho assim que o cliente responder.</div>}
            </>
            : rodapeFechada ? " " + rodapeFechada : onModelo
            ? <> Para falar com ele agora, use um modelo aprovado:
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  <button className="btn sm" onClick={() => { onFechar(); onModelo(); }}>📅 Enviar nova data</button>
                </div>
              </>
            : " Para falar com ele agora, use um modelo aprovado pelo botão de enviar data, no cartão do cliente."}
        </div>
      )}
    </div>
    </>
  );
}

/**
 * A janela de 24h calculada direto do cartão, sem ir ao servidor: o banco grava
 * `respostaCliente.em` a cada resposta do cliente, qualquer que seja o tipo. É isso que
 * permite acender o botão nos 142 cartões da lista sem 142 consultas.
 * (Uma exceção conhecida: quando a resposta libera os documentos, o webhook entrega e sai
 * antes de passar por aqui, então o cartão pode mostrar a luz laranja por engano até a
 * próxima mensagem. O painel, esse, sempre mostra o estado certo, porque pergunta ao banco.)
 */
export function janelaCk(c: any): { aberta: boolean; fechaEm: string | null } {
  const em = c?.tratativa?.checklist?.respostaCliente?.em;
  if (!em) return { aberta: false, fechaEm: null };
  const fecha = new Date(+new Date(em) + 24 * 3600e3);
  return { aberta: +fecha > Date.now(), fechaEm: fecha.toISOString() };
}

/** Botão que abre a conversa. Substitui o "Abrir conversa na Kommo": mesmo lugar, mesmo gesto,
 *  só que sem jogar a pessoa para fora do sistema.
 *  A borda acesa diz, antes de clicar, se dá para escrever: verde a janela está aberta,
 *  laranja está fechada e só sai modelo aprovado. */
export function BotaoConversa({ c, rotulo = "💬 Conversa com o cliente", onModelo }:
  { c: any; rotulo?: string; onModelo?: () => void }) {
  const [aberto, setAberto] = useState(false);
  // O cartão calcula a janela pelo que está na lista, que pode ser de antes da última resposta
  // do cliente. O painel pergunta ao banco. Quando os dois discordavam na MESMA tela, o botão
  // ficava laranja com o painel dizendo "janela aberta" do lado. Agora o painel avisa o estado
  // real e ele manda: nunca mais laranja com a janela aberta.
  const [real, setReal] = useState<{ aberta: boolean; fechaEm: string | null } | null>(null);
  const j = real || janelaCk(c);
  const falta = restante(j.fechaEm);
  return <>
    <button className="btn sm" onClick={ev => { ev.stopPropagation(); setAberto(true); }}
      title={j.aberta
        ? `Janela de 24h aberta${falta ? " · fecha em " + falta : ""} — dá para escrever o que quiser`
        : "Janela de 24h fechada — só sai modelo aprovado"}
      style={j.aberta
        ? { borderColor: "#1AA06D", boxShadow: "0 0 0 2px rgba(26,160,109,.28), 0 0 9px 1px rgba(26,160,109,.45)" }
        : { borderColor: "#E07A1F", boxShadow: "0 0 0 2px rgba(224,122,31,.25), 0 0 9px 1px rgba(224,122,31,.40)" }}>
      {rotulo}
    </button>
    {aberto && <Conversa c={c} onFechar={() => setAberto(false)} onModelo={onModelo} onJanela={setReal} />}
  </>;
}

/** CONVERSA 360 — call center e checklist pelo WhatsApp da MONTAGEM (3316-9063). Não usa o número
 *  do checklist, e a resposta do cliente aqui não conta como resposta de agendamento. */
export function BotaoConversa360({ c, rotulo = "💬 Conversa 360" }: { c: any; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const [j, setJ] = useState<{ aberta: boolean; fechaEm: string | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    A.conversaMtLer(c.id).then((d: any) => { if (vivo && d?.janela) setJ({ aberta: !!d.janela.aberta, fechaEm: d.janela.fechaEm || null }); }).catch(() => null);
    return () => { vivo = false; };
  }, [c.id]);
  const aberta = !!j?.aberta;
  return <>
    <button className="btn sm" onClick={ev => { ev.stopPropagation(); setAberto(true); }}
      title={aberta ? "Janela de 24h aberta — dá para escrever (WhatsApp da montagem)" : "Janela fechada — use \"Iniciar conversa\" (WhatsApp da montagem)"}
      style={aberta
        ? { borderColor: "#1AA06D", boxShadow: "0 0 0 2px rgba(26,160,109,.28), 0 0 9px 1px rgba(26,160,109,.45)" }
        : { borderColor: "#E07A1F", boxShadow: "0 0 0 2px rgba(224,122,31,.25), 0 0 9px 1px rgba(224,122,31,.40)" }}>
      {rotulo}
    </button>
    {aberto && <Conversa c={c} titulo="WhatsApp da montagem" onFechar={() => setAberto(false)} onJanela={setJ}
      ler={() => A.conversaMtLer(c.id)}
      mandar={async (t) => { await A.conversaMtTexto(c.id, t); }}
      iniciar={async () => { await A.conversaMtAbrir(c.id); }} />}
  </>;
}

/** 📎 foto, vídeo, áudio ou arquivo que o cliente mandou (Conversa 360). O arquivo fica no 360 (balde "anexos");
 *  mensagens antigas, de antes de o 360 guardar, abrem pelo link da Kommo. */
function AnexoMsg({ a }: { a: any }) {
  const [url, setUrl] = useState<string | null>(a?.path ? null : a?.link || null);
  useEffect(() => {
    let vivo = true;
    if (a?.path) sb.storage.from("anexos").createSignedUrl(a.path, 3600).then(({ data }) => { if (vivo) setUrl(data?.signedUrl || a.link || null); });
    return () => { vivo = false; };
  }, [a?.path]);
  const t = String(a?.tipo || ""), mime = String(a?.mime || "");
  const img = t === "picture" || mime.startsWith("image/"), vid = t === "video" || mime.startsWith("video/");
  const aud = t === "voice" || t === "audio" || mime.startsWith("audio/");
  if (a?.erro && !url) return <div style={{ fontSize: 12, color: "#8A2E13", marginBottom: 4 }}>📎 O cliente mandou um arquivo, mas não consegui trazer: {a.erro}</div>;
  if (!url) return <div style={{ fontSize: 12, opacity: .7, marginBottom: 4 }}>📎 carregando arquivo…</div>;
  return <div style={{ marginBottom: 4 }}>
    {img ? <a href={url} target="_blank" rel="noreferrer" title="Abrir em tamanho grande"><img src={url} alt={a?.nome || "foto"} style={{ maxWidth: "100%", maxHeight: 260, borderRadius: 8, display: "block" }} /></a>
      : vid ? <video src={url} controls style={{ maxWidth: "100%", maxHeight: 260, borderRadius: 8 }} />
      : aud ? <audio src={url} controls style={{ width: "100%" }} />
      : <a href={url} target="_blank" rel="noreferrer">📎 {a?.nome || "arquivo"}</a>}
  </div>;
}
