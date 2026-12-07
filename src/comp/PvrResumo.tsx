// ⚡ Resumo do pós-venda rápido na ficha do chamado: o que o setor já falou com o cliente desta venda
// (ou do mesmo CPF) — prazo que o vendedor prometeu, erros de venda e a solução dada. Sem valores.
import { useEffect, useState } from "react";
import { A } from "../lib/acoes";
import { fmtDate, fmtDateTime } from "../lib/regras";

const ETAPA: Record<string, string> = { a_contatar: "na fila, ainda não contatado", tentando: "tentando contato", aguardando: "mensagem enviada, aguardando o cliente",
  concluido: "contato feito", sem_contato: "sem contato (não atendeu)" };

export default function PvrResumo({ pedido, doc }: { pedido?: string; doc?: string }) {
  const [l, setL] = useState<any[]>([]);
  useEffect(() => { if (!pedido && !doc) return; A.pvrResumo(String(pedido || ""), String(doc || "")).then(x => setL(x || [])).catch(() => setL([])); }, [pedido, doc]);
  if (!l.length) return null;
  return <div style={{ margin: "8px 0", padding: "10px 12px", borderRadius: 10, border: "1px solid #1f9c7a55", background: "#1f9c7a0d" }}>
    <b style={{ color: "#1f9c7a" }}>⚡ Pós-venda rápido</b>
    {l.map(p => <div key={p.numero} style={{ fontSize: 13, marginTop: 6 }}>
      <div>Venda <b>{p.numero}</b> ({fmtDate(p.dia_venda)}, {p.vendedor || "—"}) · <b>{ETAPA[p.etapa] || p.etapa}</b>
        {p.concluido_em ? ` · ${p.concluido_por || ""} em ${fmtDateTime(p.concluido_em)}` : ""}</div>
      {(p.produtos || []).length > 0 && <div>Produtos conferidos: {p.produtos.join(" · ")}</div>}
      {p.prazo_prometido && <div>Prazo que o vendedor prometeu: <b>{p.prazo_prometido}</b></div>}
      {(p.divergencias || []).map((d: any, i: number) => <div key={i} style={{ marginTop: 2 }}>
        <span style={{ color: "#b91c1c", fontWeight: 700 }}>✖ {d.item === "produto" ? "Produto: " + (d.produto || "") : (p.titulos || {})[d.item] || d.item}</span>{d.oque ? `: ${d.oque}` : ""}
        {d.solucao && <div style={{ color: "#1f9c7a" }}>↳ solução: {d.solucao}</div>}</div>)}
      {p.obs && <div className="hint" style={{ margin: 0 }}>📝 {p.obs}</div>}
    </div>)}
  </div>;
}
