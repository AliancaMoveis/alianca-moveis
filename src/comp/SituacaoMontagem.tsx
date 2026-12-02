// Call center × montagem: pelo pedido (ou telefone), a O.S. de montagem e onde ela está — em destaque para a operadora.
// Sem O.S.: o pedido ainda não consta como entregue (a montagem só é agendada depois da entrega).
import { useEffect, useState } from "react";
import { A } from "../lib/acoes";

/** motivos da solicitação em que a operadora vê a situação da montagem do pedido */
export const TIPOS_COM_MONTAGEM = ["montagem", "retorno_montador", "horario_montagem", "assistencia", "previsao_assistencia"];
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const quando = (iso: string) => { const d = new Date(iso); return `${DIA[d.getDay()]} ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`; };
const SIT: Record<string, { ic: string; cor: string; bg: string; t: string }> = {
  agendada: { ic: "📅", cor: "#14632f", bg: "#e3f5e9", t: "Montagem AGENDADA" },
  pendente: { ic: "⏳", cor: "#9a5b00", bg: "#fff3dc", t: "PENDENTE DE AGENDAMENTO" },
  indisponivel: { ic: "🚫", cor: "#9a5b00", bg: "#fff3dc", t: "Pendente — cliente marcado como INDISPONÍVEL" },
  montada: { ic: "✅", cor: "#14632f", bg: "#e3f5e9", t: "Montagem JÁ REALIZADA (em análise / pagamento)" },
  finalizada: { ic: "✅", cor: "#14632f", bg: "#e3f5e9", t: "Montagem FINALIZADA" },
  encerrada: { ic: "✅", cor: "#3b4a63", bg: "#eef1f6", t: "O.S. encerrada no quadro da montagem" },
  peca: { ic: "🛠", cor: "#7a3e00", bg: "#ffe9d6", t: "AGUARDANDO PEÇA / ASSISTÊNCIA TÉCNICA" },
  rejeitada: { ic: "↩️", cor: "#9b1c1c", bg: "#fde8e8", t: "Montagem REJEITADA na análise — volta para agendar" },
};

export default function SituacaoMontagem({ pedido, telefone, compacto }: { pedido?: string; telefone?: string; compacto?: boolean }) {
  const [s, setS] = useState<any>(undefined);
  const [aberta, setAberta] = useState<Record<number, boolean>>({});
  useEffect(() => {
    const p = String(pedido || "").replace(/\D/g, ""), t = String(telefone || "").replace(/\D/g, "");
    if (p.length < 5 && t.length < 8) { setS(undefined); return; }
    setS(null);
    const h = setTimeout(() => A.mtSituacaoPedido(pedido || "", telefone || "").then(r => setS(r || undefined)).catch(() => setS(undefined)), 400);
    return () => clearTimeout(h);
  }, [pedido, telefone]);
  if (s === undefined) return null;
  const box = (cor: string, bg: string, filhos: any, k?: any, onClick?: () => void) => <div key={k} onClick={onClick} title={onClick ? "Clique para ver os produtos" : undefined} style={{ cursor: onClick ? "pointer" : undefined, border: "2px solid " + cor, background: bg, color: cor, borderRadius: 12, padding: compacto ? "8px 10px" : "10px 14px", marginBottom: 8 }}>{filhos}</div>;
  if (s === null) return <div className="hint" style={{ margin: "6px 0" }}>Consultando a montagem deste pedido…</div>;
  const l: any[] = s.os || [];
  return <div style={{ margin: "8px 0 12px" }}>
    <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 4 }}>🔧 Situação na montagem {s.porTelefone ? "· achada pelo telefone (confira o cliente)" : ""}</div>
    {!l.length ? box("#9b1c1c", "#fde8e8", <>
      <div style={{ fontSize: 17, fontWeight: 900 }}>⚠️ O pedido ainda NÃO CONSTA COMO ENTREGUE</div>
      <div style={{ fontSize: 13.5, marginTop: 4, color: "#5b1212" }}>Não existe O.S. de montagem para {s.pedido ? "o pedido " + s.pedido : "este cliente"}. A montagem só é agendada depois que a entrega é feita e a O.S. entra na montagem. Confira o número do pedido e a entrega com o cliente.</div>
    </>) : l.map((o: any) => { const x = SIT[o.situacao] || SIT.pendente; const ag = o.agendamento; const passou = ag && new Date(ag.inicio).getTime() < Date.now() - 12 * 3600e3;
      return box(x.cor, x.bg, <>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
          <span style={{ fontSize: 17, fontWeight: 900 }}>{x.ic} {x.t}</span>
          <span style={{ fontSize: 12.5, opacity: .85 }}>O.S. {o.numero}{o.tipo !== "normal" ? " · " + (o.tipo === "assistencia" ? "assistência" : "avulsa") : ""} · entrou na montagem em {new Date(o.entrada + "T12:00").toLocaleDateString("pt-BR")}</span>
        </div>
        {ag && <div style={{ fontSize: 16, fontWeight: 800, marginTop: 4 }}>{passou ? "Estava marcada para " : "📅 "}{quando(ag.inicio)}{ag.montador ? " · montador " + ag.montador : ""}{passou && o.situacao === "agendada" ? " — data já passou, confirme com o setor de montagem" : ""}</div>}
        {o.situacao === "pendente" && <div style={{ fontSize: 13.5, marginTop: 4 }}>Aguardando o setor de montagem agendar · {o.diasParado} dia(s) na fila.</div>}
        {o.situacao === "indisponivel" && o.motivoIndisp && <div style={{ fontSize: 13.5, marginTop: 4 }}>Motivo: {o.motivoIndisp}</div>}
        <div style={{ fontSize: 12.5, fontWeight: 800, marginTop: 6, textDecoration: "underline" }}>{aberta[o.os] ? "▲ esconder os produtos" : "▼ ver os produtos (" + (o.produtos || []).length + ")"}</div>
        {aberta[o.os] && <div onClick={e => e.stopPropagation()} style={{ marginTop: 8, background: "#fff", color: "#1f2937", borderRadius: 10, padding: "8px 10px", cursor: "default" }}>
          <div style={{ fontWeight: 900, marginBottom: 4 }}>🧱 O que vai ser montado {o.horas ? <span style={{ fontWeight: 400, color: "#6b7280" }}>· ⏱ {o.horas} h de montagem</span> : null}</div>
          {(o.produtos || []).length ? (o.produtos || []).map((p: any, i: number) => <div key={i} style={{ display: "flex", gap: 8, padding: "5px 0", borderTop: i ? "1px solid #eee" : undefined, fontSize: 14 }}>
            <span style={{ flex: 1 }}>{p.qtd > 1 ? <b>{p.qtd}× </b> : null}{p.nome || "—"}</span>
            <span style={{ fontSize: 12, color: "#6b7280", whiteSpace: "nowrap" }}>{p.classe === "projetado" ? "🪵 projetado" : "📦 linha pronta"}{p.codigo ? " · cód. " + p.codigo : ""}</span>
          </div>) : <div style={{ color: "#6b7280" }}>O Exact não trouxe a lista de produtos desta O.S.</div>}
          {o.endereco && <div style={{ marginTop: 6, fontSize: 13 }}>📍 Entrega: {o.endereco}</div>}
          {o.obs && <div style={{ marginTop: 4, fontSize: 13, whiteSpace: "pre-wrap" }}>📝 {o.obs}</div>}
        </div>}
      </>, o.os, () => setAberta(a => ({ ...a, [o.os]: !a[o.os] }))); })}
  </div>;
}
