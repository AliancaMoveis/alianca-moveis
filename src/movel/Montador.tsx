// 🔧 App do montador — fase de teste (começa com o Nilson Soares).
// É um perfil do app de celular (AppMovel, perfil "montador"): mesma barra de abas, mesmo "Eu" com
// notificações, tema, tamanho do texto, instalar o aplicativo e senha. As abas daqui:
//   📅 Agenda      — o que está marcado para ele (calendário do Exact + o que o 360 agendou)
//   💰 Financeiro  — quinzenas (10 a 24 → paga dia 10 · 25 a 09 → paga dia 25), a receber e já recebido
//   🧾 Histórico   — as montagens dele que já entraram no relatório de pagamento
//   🛠 Assistências — as que estão na agenda dele e as abertas a partir de montagens que ele fez
// Só o que é dele (as funções do banco filtram pelo montador ligado ao usuário).
// Próxima etapa: finalizar a montagem com fotos e GPS, e abrir assistência por aqui.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { FotoViewer } from "../comp/Fotos";

const COR: Record<string, string> = { projetado: "#7a5bb5", pronta: "#1f9c7a", misto: "#b45309" };
const CLASSE: Record<string, string> = { projetado: "🪵 Projetado", pronta: "📦 Linha pronta", misto: "🧩 Projetado + linha pronta" };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const card: any = { background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 14, padding: "12px 14px", marginBottom: 10 };
const suave: any = { fontSize: 13, color: "var(--ink-soft)" };
const bt = (cor: string, cheio = true): any => ({ minHeight: 44, borderRadius: 12, border: cheio ? 0 : "2px solid " + cor, background: cheio ? cor : "transparent",
  color: cheio ? "#fff" : cor, fontSize: 15, fontWeight: 800, cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 14px", flex: 1 });
const AZ = "#2b5aa8", VD = "#1F6B3E";
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dataBR = (d: string) => d ? String(d).slice(8, 10) + "/" + String(d).slice(5, 7) : "";
const hora = (t: string) => t ? String(t).slice(11, 16) : "";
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

function Rota({ endereco }: { endereco: string }) {
  if (!endereco) return null;
  const q = encodeURIComponent(endereco);
  return <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
    <a href={"https://www.google.com/maps/dir/?api=1&destination=" + q} target="_blank" rel="noreferrer" style={bt(AZ)} onClick={e => e.stopPropagation()}>🗺 Maps</a>
    <a href={"https://waze.com/ul?navigate=yes&q=" + q} target="_blank" rel="noreferrer" style={bt("#1aa7d6")} onClick={e => e.stopPropagation()}>🚗 Waze</a>
  </div>;
}

/** a ficha da O.S. por cima do app */
export function FichaMontador({ os, fechar }: { os: number; fechar: () => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [foto, setFoto] = useState<number | null>(null);
  useEffect(() => { A.mtMinhaOs(os).then(setD).catch((e: any) => setErro(e.message)); }, [os]);
  const fotos = (d?.fotos || []).filter((x: any) => !/pdf/i.test(x.mime || ""));
  const pdfs = (d?.fotos || []).filter((x: any) => /pdf/i.test(x.mime || ""));
  return <div style={{ position: "fixed", inset: 0, background: "var(--bg)", zIndex: 300, overflow: "auto" }}>
    <div style={{ position: "sticky", top: 0, background: "#15233f", color: "#fff", padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, zIndex: 2 }}>
      <button onClick={fechar} style={{ background: "none", border: 0, color: "#fff", fontSize: 24, cursor: "pointer", lineHeight: 1 }}>‹</button>
      <b style={{ fontSize: 16 }}>O.S. {d?.numero || ""}</b>
    </div>
    <div style={{ padding: 12, maxWidth: 640, margin: "0 auto" }}>
      {erro ? <div style={card}>{erro}</div> : !d ? <div style={card}>Carregando…</div> : <>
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
        {(fotos.length > 0 || pdfs.length > 0) && <div style={card}>
          <b>📷 Fotos e anexos</b>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            {fotos.map((f: any, i: number) => <img key={i} src={f.url} alt={f.nome} loading="lazy" onClick={() => setFoto(i)}
              style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)", cursor: "zoom-in" }} />)}
            {pdfs.map((f: any, i: number) => <a key={"p" + i} href={f.url} target="_blank" rel="noreferrer" style={bt(AZ, false)}>📄 {f.nome}</a>)}
          </div>
        </div>}
        <div style={card}>
          <b>💰 O que você recebe por esta O.S.</b>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>{moeda(d.valor)}</div>
        </div>
        <div style={{ ...card, ...suave }}>Em breve: <b>finalizar a montagem</b> com fotos e localização, e <b>abrir assistência</b> por aqui.</div>
      </>}
    </div>
    {foto !== null && <FotoViewer fotos={fotos.map((f: any) => ({ url: f.url, nome: f.nome }))} inicio={foto} onFechar={() => setFoto(null)} />}
  </div>;
}

/* ═══════════════ 📅 AGENDA */
export function MontAgenda({ abrir }: { abrir: (os: number) => void }) {
  const { toast } = useApp() as any;
  const [dias, setDias] = useState(7);
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const carregar = () => { setErro(""); A.mtMinhasMontagens(hojeIso(), null, dias).then(setD).catch((e: any) => setErro(e.message)); };
  useEffect(() => { carregar(); const t = setInterval(carregar, 5 * 60e3); return () => clearInterval(t); }, [dias]);
  const itens: any[] = d?.itens || [];
  const porDia: Record<string, any[]> = {};
  itens.forEach(x => (porDia[x.dia] = porDia[x.dia] || []).push(x));
  return <div style={{ padding: "4px 2px" }}>
    <Chips v={dias} set={setDias} ops={[[1, "Hoje"], [7, "7 dias"], [15, "15 dias"]]} />
    {erro ? <div style={card}>{erro}</div>
      : !d ? <div style={card}>Carregando suas montagens…</div>
      : !d.montador ? <div style={card}>Seu usuário ainda não está ligado a um montador. Fale com a Gestão.</div>
      : !itens.length ? <div style={{ ...card, textAlign: "center", padding: 30 }}><div style={{ fontSize: 36 }}>🗓</div><b>Nada marcado {dias === 1 ? "para hoje" : "nos próximos " + dias + " dias"}.</b></div>
      : Object.keys(porDia).sort().map(dia => <div key={dia}>
        <div className="mv-sec" style={{ textTransform: "none", fontSize: 14 }}>
          <span style={{ textTransform: "capitalize" }}>{nomeDia(dia)}</span> · {dataBR(dia)} <i>{porDia[dia].length} · {porDia[dia].reduce((s, x) => s + Number(x.horas || 0), 0)} h</i>
        </div>
        {porDia[dia].map((x: any, i: number) => <div key={x.os + "-" + i} style={{ ...card, borderLeft: "5px solid " + (COR[x.classe] || "var(--ink-faint)"), cursor: x.temFicha ? "pointer" : "default" }}
          onClick={() => { if (x.temFicha) abrir(x.os); else toast("O 360 ainda não tem a ficha desta O.S. — veja no Exact."); }}>
          <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
            <b style={{ fontSize: 15, color: "var(--primary)" }}>{hora(x.inicio)}{x.fim ? "–" + hora(x.fim) : ""}</b>
            <span style={{ ...suave, fontSize: 12 }}>O.S. {x.numero} · ⏱ {x.horas ?? "?"} h</span>
          </div>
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
export function MontHistorico() {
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
          return <div key={i} style={{ ...card, borderLeft: "4px solid " + (pago ? "var(--st-concluida)" : "#b45309") }}>
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{x.cliente || x.desc || x.os}</b>
                <div style={{ ...suave, fontSize: 12 }}>{x.os} · montada {dataBR(x.montagem)}{x.finalizada && x.finalizada !== x.montagem ? " · finalizada " + dataBR(x.finalizada) : ""}</div>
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
