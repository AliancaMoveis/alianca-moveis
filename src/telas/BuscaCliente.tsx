// 🔎 BUSCA ÚNICA DE CLIENTE (29/12/2026): uma caixa só — nome, telefone, CPF, nº da venda ou da O.S. — e o cliente aparece
// em qualquer etapa em que estiver (loja, visita, medida, checklist, montagem, assistência, pós-venda, call center).
// Todo mundo vê o ESTÁGIO (sem valores; telefone e CPF mascarados). Abrir e operar só onde a pessoa já tem a tela
// daquela área — e o banco confere de novo lá dentro.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { telasDoMenu } from "../lib/menuNovo";
import { FichaOS } from "./MontagemAgendar";

const ST_OS: Record<string, string> = {
  ASSEMBLE_PENDING_SCHEDULE: "A agendar", ASSEMBLE_PENDING: "Agendada / aguardando montagem", ASSEMBLE_WAITING_PARTS: "Aguardando peça",
  ASSEMBLE_TECHNICAL_ASSISTANCE: "Assistência solicitada", ASSEMBLE_WAITING_ANALYSIS: "Montada — em análise", ASSEMBLE_APPROVED: "Montada — aprovada",
  ASSEMBLE_PAYMENT_APPROVED: "Paga", ASSEMBLE_FINALIZED: "Finalizada", ASSEMBLE_REJECTED: "Rejeitada (refazer)", ASSEMBLE_CANCELLED: "Cancelada", ASSEMBLE_SAIU: "Finalizada / saiu do quadro",
};
const ST_CK: Record<string, string> = { a_contatar: "A contatar", aguardando: "Data oferecida — aguardando o cliente", agendado: "Agendado", realizado: "Realizado",
  em_obras: "Cliente em obra", desistiu: "Desistiu", outra_data: "Pediu outra data", espera: "Em espera", sem_resposta: "Sem resposta", sem_retorno: "Sem retorno" };
const ST_GERAL: Record<string, string> = { aberta: "Aberta", tratativa: "Em tratativa", respondida: "Respondida", concluida: "Concluída", informar: "Informar o cliente",
  agendado_loja: "Agendado na loja", compareceu: "Veio à loja", nao_compareceu: "Não veio à loja", vendido: "Vendido", venda_cancelada: "Venda cancelada",
  nao_vai_comprar: "Não vai comprar", reprovado: "Reprovado", atendido: "Atendido", visitado: "Visitado", agendado: "Agendado" };
const rot = (e: any) => e.fonte === "os" ? ST_OS[e.situacao] || e.situacao : e.tipo === "checklist" ? ST_CK[e.situacao] || e.situacao : ST_GERAL[e.situacao] || String(e.situacao || "").replace(/_/g, " ");
const COR: Record<string, string> = { "Loja": "#2563eb", "Visita do consultor": "#0891b2", "Medida": "#7c3aed", "Checklist": "#b45309", "Montagem": "#15803d", "Assistência": "#dc2626", "Pós-venda": "#be185d", "Fábrica": "#475569", "Call center": "#334155" };
const ORDEM = ["Loja", "Visita do consultor", "Medida", "Checklist", "Montagem", "Assistência", "Pós-venda", "Fábrica", "Call center"];
const data = (s: any) => { if (!s) return ""; const d = new Date(String(s).length === 10 ? s + "T12:00" : String(s).replace(" ", "T")); return isNaN(+d) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) + (String(s).length > 10 && /T\d\d:\d\d|\s\d\d:\d\d/.test(String(s)) && !/00:00/.test(String(s).slice(11, 16)) ? " " + String(s).replace(" ", "T").slice(11, 16) : ""); };

// telas que dão direito de ABRIR o registro de cada área (se a pessoa tem alguma delas no menu)
const TELAS_AREA: Record<string, string[]> = {
  "Loja": ["agenda", "acompmkt", "carteira", "clientes", "cli_visitados", "presenca", "definir"],
  "Visita do consultor": ["ce_realizadas", "ce_visitas", "carteira", "cli_visitados", "acompmkt", "ce_agenda"],
  "Medida": ["md_busca", "md_minhas", "md_pendentes"],
  "Checklist": ["ck_busca", "ck_agendar", "projetista_ck"],
  "Pós-venda": ["pv_clientes", "novopv_cli"],
  "Fábrica": ["st_prazo_fabrica_fila", "st_prazo_fabrica_mim"],
  "Call center": ["fila", "consulta"],
  "Montagem": ["mt_buscar", "mt_fila", "as_etapas"],
  "Assistência": ["as_etapas", "mt_buscar"],
};

export default function BuscaCliente() {
  const { R, irPara, abrirDetalhe, preset, toast } = useApp() as any;
  const [q, setQ] = useState(""); const [res, setRes] = useState<any[] | null>(null); const [indo, setIndo] = useState(false); const [ficha, setFicha] = useState<number | null>(null);
  const telas = new Set(telasDoMenu(R.menuPerfil()));
  const pode = (area: string) => (TELAS_AREA[area] || []).some(t => telas.has(t));
  const temJornada = telas.has("jornada");
  async function buscar(texto?: string) {
    const t = (texto ?? q).trim(); if (t.length < 3) return toast("Digite pelo menos 3 letras ou números");
    setIndo(true); setRes(null);
    const { data: d, error } = await sb.rpc("busca_cliente", { p_q: t });
    setIndo(false); if (error) return toast(error.message);
    setRes((d as any[]) || []);
  }
  useEffect(() => { if (preset?.busca) { setQ(preset.busca); buscar(preset.busca); } }, [preset?.busca, preset?.em]);
  const abrir = (e: any) => { if (e.fonte === "os") setFicha(Number(e.id)); else abrirDetalhe(e.id); };

  return <section className="view active">
    <div className="view-head"><div><h2>🔎 Buscar cliente</h2>
      <p className="hint">Uma busca só: nome, telefone, CPF, nº da venda ou da O.S. Mostra em que pé o cliente está em cada área. Você abre o que for da sua área; o resto aparece só para consulta.</p></div></div>
    <form onSubmit={e => { e.preventDefault(); buscar(); }} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, telefone, CPF, nº da venda ou da O.S." style={{ flex: "1 1 320px", fontSize: 16, padding: "10px 12px" }} />
      <button className="btn primary" disabled={indo}>{indo ? "Procurando…" : "Buscar"}</button>
    </form>
    {res && !res.length && <div className="empty" style={{ padding: 20 }}>Nenhum cliente com “{q}”. Tente o telefone, o CPF ou o nº da venda.</div>}
    {res && res.length >= 25 && <div className="hint" style={{ marginBottom: 8 }}>Mostrando os 25 mais recentes. Se não achou, busque pelo telefone, CPF ou nº da venda.</div>}
    {(res || []).map((p: any, i: number) => {
      const porArea: Record<string, any[]> = {};
      (p.etapas || []).forEach((e: any) => { (porArea[e.area] = porArea[e.area] || []).push(e); });
      const areas = ORDEM.filter(a => porArea[a]);
      return <div key={i} className="card" style={{ padding: 14, marginBottom: 12, borderRadius: 12, border: "1px solid var(--line,#e5e7eb)", background: "#fff" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
          <b style={{ fontSize: 17 }}>{p.nome}</b>
          {p.tel && <span className="hint">📞 {p.tel}</span>}{p.doc && <span className="hint">CPF {p.doc}</span>}
          {(p.vendas || []).filter((v: string) => v !== "1111111").map((v: string) => <span key={v} className="badge" style={{ background: "#f1f5f9" }}>venda {v}</span>)}
          {temJornada && <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => irPara("jornada", { busca: (p.vendas || []).find((v: string) => v !== "1111111") || p.nome })}>🗺 Jornada completa</button>}
        </div>
        {/* linha do tempo por área: a etapa mais recente em destaque, as outras abaixo */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 8, marginTop: 10 }}>
          {areas.map(a => { const l = porArea[a], ok = pode(a); return (
            <div key={a} style={{ borderLeft: "4px solid " + (COR[a] || "#64748b"), background: "#f8fafc", borderRadius: 8, padding: "8px 10px" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: COR[a] || "#334155", textTransform: "uppercase", letterSpacing: .3 }}>{a}{l.length > 1 ? " · " + l.length : ""}</div>
              {l.slice(0, 3).map((e: any, k: number) => <div key={k} style={{ marginTop: 4, fontSize: 13.5, opacity: k ? .75 : 1 }}>
                <b>{rot(e)}</b>{e.data ? <span className="hint"> · {data(e.data)}</span> : null}{e.quem ? <span className="hint"> · {e.quem}</span> : null}
                {e.assistTec ? <span className="hint"> · nº assist. {e.assistTec}</span> : null}
                {ok ? <button className="btn ghost sm" style={{ marginLeft: 6, padding: "0 6px" }} onClick={() => abrir(e)}>abrir</button> : null}
              </div>)}
              {!ok && <div className="hint" style={{ fontSize: 11, marginTop: 4 }}>só consulta — é de outra área</div>}
            </div>); })}
        </div>
      </div>;
    })}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} />}
  </section>;
}
