// 🔧 App do montador — fase de teste (começa com o Nilson Soares).
// Quem tem o setor "montador" entra direto aqui, no celular ou no computador.
// Mostra SÓ o que é dele: o calendário do Exact no nome dele e o que o 360 agendou para ele.
// Próxima etapa (ainda não): finalizar com fotos e GPS, e abrir assistência.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { sair as sairDoApp, simulacao, voltarGestao } from "../lib/teste";
import { FotoViewer } from "../comp/Fotos";

const AZ = "#1F3864", VD = "#1F6B3E", FUNDO = "#F4F6FA";
const COR: Record<string, string> = { projetado: "#7a5bb5", pronta: "#1f9c7a", misto: "#b45309" };
const CLASSE: Record<string, string> = { projetado: "🪵 Projetado", pronta: "📦 Linha pronta", misto: "🧩 Projetado + linha pronta" };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const card: any = { background: "#fff", border: "1px solid #DCE2EC", borderRadius: 14, padding: "12px 14px", marginBottom: 10 };
const bt = (cor: string, cheio = true): any => ({ minHeight: 44, borderRadius: 12, border: cheio ? 0 : "2px solid " + cor, background: cheio ? cor : "#fff",
  color: cheio ? "#fff" : cor, fontSize: 15, fontWeight: 800, cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 14px", flex: 1 });
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dataBR = (d: string) => d ? d.slice(8, 10) + "/" + d.slice(5, 7) : "";
const hora = (t: string) => t ? String(t).slice(11, 16) : "";
const dig = (x: any) => String(x || "").replace(/\D/g, "");
const tel = (x: any) => { const d = dig(x); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(x || ""); };
const moeda = (v: any) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nomeDia = (d: string) => { if (d === hojeIso()) return "Hoje"; const a = new Date(hojeIso() + "T12:00"); a.setDate(a.getDate() + 1); if (d === a.toISOString().slice(0, 10)) return "Amanhã"; return DIAS[new Date(d + "T12:00").getDay()]; };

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
    <a href={"https://waze.com/ul?navigate=yes&q=" + q} target="_blank" rel="noreferrer" style={bt("#33ccff")} onClick={e => e.stopPropagation()}>🚗 Waze</a>
  </div>;
}

function Detalhe({ os, fechar }: { os: number; fechar: () => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [foto, setFoto] = useState<number | null>(null);
  useEffect(() => { A.mtMinhaOs(os).then(setD).catch((e: any) => setErro(e.message)); }, [os]);
  const fotos = (d?.fotos || []).filter((x: any) => !/pdf/i.test(x.mime || ""));
  const pdfs = (d?.fotos || []).filter((x: any) => /pdf/i.test(x.mime || ""));
  return <div style={{ position: "fixed", inset: 0, background: FUNDO, zIndex: 50, overflow: "auto" }}>
    <div style={{ position: "sticky", top: 0, background: AZ, color: "#fff", padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, zIndex: 2 }}>
      <button onClick={fechar} style={{ background: "none", border: 0, color: "#fff", fontSize: 22, cursor: "pointer" }}>‹</button>
      <b style={{ fontSize: 16 }}>O.S. {d?.numero || ""}</b>
    </div>
    <div style={{ padding: 12, maxWidth: 640, margin: "0 auto" }}>
      {erro ? <div style={card}>{erro}</div> : !d ? <div style={card}>Carregando…</div> : <>
        <div style={card}>
          <div style={{ fontSize: 19, fontWeight: 900 }}>{d.cliente}</div>
          <div style={{ fontSize: 13, color: "#5b6678" }}>{d.venda ? "venda " + d.venda + " · " : ""}{CLASSE[d.classe] || ""} · ⏱ {d.horas} h</div>
          <div style={{ marginTop: 10, fontSize: 16, fontWeight: 700, lineHeight: 1.35 }}>📍 {d.endereco || "sem endereço de entrega"}</div>
          <Rota endereco={d.endereco} />
          <Telefones o={d} />
        </div>
        {(d.obs360 || d.obsExact) && <div style={{ ...card, background: "#FFF8E6", borderColor: "#F0D48A" }}>
          <b>📝 Observações</b>
          {d.obs360 && <div style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{d.obs360}</div>}
          {d.obsExact && <div style={{ whiteSpace: "pre-wrap", marginTop: 6, fontSize: 14 }}>{d.obsExact}</div>}
        </div>}
        <div style={card}>
          <b>🧱 O que montar</b>
          {(d.produtos || []).map((p: any, i: number) => <div key={i} style={{ borderLeft: "4px solid " + (COR[p.classe] || "#ccc"), padding: "6px 10px", marginTop: 8, background: "#FAFBFD", borderRadius: 8 }}>
            <div style={{ fontWeight: 700 }}>{p.nome || "—"}</div>
            <div style={{ fontSize: 13, color: "#5b6678" }}>{p.qtd} un · {p.horas} h</div>
          </div>)}
          {!(d.produtos || []).length && <div style={{ color: "#5b6678", marginTop: 6 }}>O Exact não trouxe a lista de produtos.</div>}
        </div>
        {(fotos.length > 0 || pdfs.length > 0) && <div style={card}>
          <b>📷 Fotos e anexos</b>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            {fotos.map((f: any, i: number) => <img key={i} src={f.url} alt={f.nome} loading="lazy" onClick={() => setFoto(i)}
              style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 8, border: "1px solid #DCE2EC", cursor: "zoom-in" }} />)}
            {pdfs.map((f: any, i: number) => <a key={"p" + i} href={f.url} target="_blank" rel="noreferrer" style={bt(AZ, false)}>📄 {f.nome}</a>)}
          </div>
        </div>}
        <div style={card}>
          <b>💰 O que você recebe por esta O.S.</b>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>{moeda(d.valor)}</div>
        </div>
        <div style={{ ...card, background: "#EEF2F8", color: "#5b6678", fontSize: 13 }}>
          Em breve: <b>finalizar a montagem</b> com fotos e localização, e <b>abrir assistência</b> por aqui.
        </div>
      </>}
    </div>
    {foto !== null && <FotoViewer fotos={fotos.map((f: any) => ({ url: f.url, nome: f.nome }))} inicio={foto} onFechar={() => setFoto(null)} />}
  </div>;
}

export default function AppMontador() {
  const { toast } = useApp() as any;
  const [dias, setDias] = useState(7);
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aberta, setAberta] = useState<number | null>(null);
  const sim = simulacao();
  const carregar = () => { setErro(""); A.mtMinhasMontagens(hojeIso(), null, dias).then(setD).catch((e: any) => setErro(e.message)); };
  useEffect(() => { carregar(); const t = setInterval(carregar, 5 * 60e3); return () => clearInterval(t); }, [dias]);

  const itens: any[] = d?.itens || [];
  const porDia: Record<string, any[]> = {};
  itens.forEach(x => (porDia[x.dia] = porDia[x.dia] || []).push(x));
  const sair = async () => { try { if (sim) await voltarGestao(); else await sairDoApp(); location.reload(); } catch (e: any) { toast(e.message); } };

  return <div style={{ minHeight: "100vh", background: FUNDO, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", color: "#1b2433" }}>
    <div style={{ background: AZ, color: "#fff", padding: "14px 14px 12px", position: "sticky", top: 0, zIndex: 5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, opacity: .8 }}>ALIANÇA 360 · Montagem</div>
          <div style={{ fontSize: 18, fontWeight: 900 }}>🔧 {d?.montador?.nome || "Minhas montagens"}</div>
        </div>
        <button onClick={carregar} style={{ background: "rgba(255,255,255,.15)", border: 0, color: "#fff", borderRadius: 10, padding: "8px 10px", fontWeight: 700, cursor: "pointer" }}>↻</button>
        <button onClick={sair} style={{ background: "rgba(255,255,255,.15)", border: 0, color: "#fff", borderRadius: 10, padding: "8px 10px", fontWeight: 700, cursor: "pointer" }}>{sim ? "↩ Voltar" : "Sair"}</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
        {[[1, "Hoje"], [7, "7 dias"], [15, "15 dias"]].map(([n, l]) =>
          <button key={n} onClick={() => setDias(Number(n))} style={{ flex: 1, minHeight: 34, borderRadius: 999, border: 0, fontWeight: 800, cursor: "pointer",
            background: dias === n ? "#fff" : "rgba(255,255,255,.15)", color: dias === n ? AZ : "#fff" }}>{l}</button>)}
      </div>
    </div>

    <div style={{ padding: 12, maxWidth: 640, margin: "0 auto" }}>
      {erro ? <div style={card}>{erro}</div>
        : !d ? <div style={card}>Carregando suas montagens…</div>
        : !d.montador ? <div style={card}>Seu usuário ainda não está ligado a um montador. Fale com a Gestão.</div>
        : !itens.length ? <div style={{ ...card, textAlign: "center", padding: 30 }}><div style={{ fontSize: 36 }}>🗓</div><b>Nada marcado {dias === 1 ? "para hoje" : "nos próximos " + dias + " dias"}.</b></div>
        : Object.keys(porDia).sort().map(dia => <div key={dia}>
          <div style={{ margin: "14px 4px 8px", fontWeight: 900, fontSize: 15, textTransform: "capitalize" }}>
            {nomeDia(dia)} · {dataBR(dia)} <span style={{ fontWeight: 600, color: "#5b6678", fontSize: 13 }}>· {porDia[dia].length} montagem(ns) · {porDia[dia].reduce((s, x) => s + Number(x.horas || 0), 0)} h</span>
          </div>
          {porDia[dia].map((x: any, i: number) => <div key={x.os + "-" + i} style={{ ...card, borderLeft: "5px solid " + (COR[x.classe] || "#9aa5b5"), cursor: x.temFicha ? "pointer" : "default" }}
            onClick={() => { if (x.temFicha) setAberta(x.os); else toast("O 360 ainda não tem a ficha desta O.S. — veja no Exact."); }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
              <b style={{ fontSize: 15, color: AZ }}>{hora(x.inicio)}{x.fim ? "–" + hora(x.fim) : ""}</b>
              <span style={{ fontSize: 12, color: "#5b6678" }}>O.S. {x.numero} · ⏱ {x.horas ?? "?"} h</span>
              <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 800, color: x.origem === "360" ? "#b45309" : "#5b6678" }}>{x.origem === "360" ? "360" : "Exact"}</span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 900, marginTop: 4 }}>{x.cliente}</div>
            <div style={{ fontSize: 14, marginTop: 4, lineHeight: 1.35 }}>📍 {x.endereco || "—"}</div>
            {x.tipo && x.tipo !== "normal" && <div style={{ fontSize: 12, fontWeight: 800, color: "#a67c00", marginTop: 4 }}>🛠 {x.tipo === "assistencia" ? "Assistência" : "Avulsa"}</div>}
            <Rota endereco={x.endereco} />
            <Telefones o={x} />
          </div>)}
        </div>)}
      {sim && <div style={{ ...card, background: "#FFF3D6", fontSize: 13 }}>Você está vendo como <b>{sim.comoNome}</b> (modo de teste da Gestão).</div>}
    </div>
    {aberta !== null && <Detalhe os={aberta} fechar={() => { setAberta(null); }} />}
  </div>;
}
