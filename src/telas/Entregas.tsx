import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtMoeda } from "../lib/regras";

// Entregas de assistência
//
// Medido em 16/12/2026: 275 O.S. de assistência foram agendadas, a data passou e ninguém finalizou —
// 198 delas nos cinco montadores de assistência, paradas em média 20 dias. A causa é que o sistema só
// sabia dizer "agendado" e "finalizado". O caso real — foi lá, entregou a peça, não montou — não tinha
// onde existir, então a O.S. ficava pendurada numa data morta.
//
// Aqui o estado que faltava fica visível, e a operadora trabalha a lista do que precisa voltar para a fila.
// Esta tela NÃO escreve no Exact.

type Item = {
  os: number; externo: number | null; venda: string; cliente: string; titulo: string;
  montador: string | null; natureza: string; chute: boolean; valor: number; status: string;
  pai: number | null; agendadoPara: string | null; dias: number | null;
  entrega: { montou: boolean; entregue_em: string; obs: string | null; por: string } | null;
  situacao: string;
};

const COR: Record<string, string> = {
  "a apurar — data passou, ninguém finalizou": "#b91c1c",
  "peça entregue — falta montar": "#b45309",
  "entregue e montado": "#15803d",
  "finalizado sem registro de entrega": "#475569",
  "agendado": "#1d4ed8",
  "sem data": "#475569",
};
const fmtD = (v: any) => v ? new Date(v).toLocaleDateString("pt-BR") : "—";

export function Entregas() {
  const { executar: ex, irPara } = useApp() as any;
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("");
  const [dias, setDias] = useState(120);

  const carregar = async () => {
    setD(null); setErro("");
    const { data, error } = await sb.rpc("mt_entregas", { p_dias: dias });
    if (error) { setErro(error.message); return; }
    setD(data);
  };
  useEffect(() => { carregar(); }, [dias]);

  const lista: Item[] = d?.lista || [];
  const resumo: Record<string, number> = d?.resumo || {};
  const vistos = filtro ? lista.filter(i => i.situacao === filtro) : lista;

  const registrar = async (i: Item, montou: boolean) => {
    const q = montou ? "Marcar como ENTREGUE E MONTADO?" : "Marcar como PEÇA ENTREGUE, falta montar?\n\nA O.S. volta para a fila de agendamento.";
    if (!window.confirm(`${i.cliente} · O.S. ${i.externo || i.os}\n\n${q}`)) return;
    await ex(() => sb.rpc("mt_entrega_registrar", { p_os: i.os, p_montou: montou, p_obs: "" }).then((r: any) => { if (r.error) throw new Error(r.error.message); return r.data; }),
      montou ? "Marcado como entregue e montado" : "Marcado — a peça está com o cliente, falta montar");
    carregar();
  };

  return <div className="view active">
    <div className="view-head">
      <div>
        <h2>📦 Entregas de assistência</h2>
        <p className="hint">
          O que sai como <b>peça entregue</b> e não como montagem. A linha vermelha é o buraco: foi agendado,
          a data passou e ninguém finalizou — pode ser peça entregue sem ninguém ter voltado para montar.
        </p>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <select value={dias} onChange={e => setDias(Number(e.target.value))}>
          <option value={30}>30 dias</option><option value={90}>90 dias</option>
          <option value={120}>120 dias</option><option value={365}>1 ano</option>
        </select>
        <button className="btn sm" onClick={carregar}>Atualizar</button>
      </div>
    </div>

    {erro && <div className="card" style={{ borderLeft: "4px solid #b91c1c", color: "#b91c1c" }}>{erro}</div>}
    {!d && !erro && <div className="vazio">Carregando…</div>}

    {d && <>
      <div className="toolbar" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <button className={"btn sm" + (filtro === "" ? " primary" : "")} onClick={() => setFiltro("")}>Tudo ({lista.length})</button>
        {Object.entries(resumo).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
          <button key={k} className={"btn sm" + (filtro === k ? " primary" : "")} onClick={() => setFiltro(k)}
            style={filtro === k ? undefined : { borderLeft: `4px solid ${COR[k] || "#475569"}` }}>
            {k} <b>{n}</b>
          </button>
        ))}
      </div>

      {(d.por_montador || []).length > 0 && <div className="card" style={{ padding: 12, marginBottom: 12 }}>
        <b>Por montador</b>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {(d.por_montador || []).slice(0, 10).map((m: any) => (
            <span key={m.montador} style={{ fontSize: 12.5, padding: "4px 10px", borderRadius: 999, background: m.parados > 0 ? "#fee2e2" : "#f1f5f9", color: m.parados > 0 ? "#b91c1c" : "#475569", fontWeight: 600 }}>
              {m.montador}: {m.os}{m.parados > 0 ? ` · ${m.parados} parados` : ""}
            </span>
          ))}
        </div>
      </div>}

      {vistos.length === 0 ? <div className="vazio">Nada nessa situação.</div> :
        <table className="tab">
          <thead><tr><th>O.S.</th><th>cliente</th><th>montador</th><th>agendado</th><th>situação</th><th>valor</th><th style={{ width: 230 }}>registrar</th></tr></thead>
          <tbody>{vistos.slice(0, 300).map(i => <tr key={i.os}>
            <td><b>{i.externo || i.os}</b>{i.chute && <span className="hint" title="a natureza foi o palpite do sistema; a confirmação do montador corrige"> ·&nbsp;?</span>}</td>
            <td>{i.cliente}<div className="hint">venda {i.venda || "—"}</div></td>
            <td>{i.montador || <span className="hint">sem montador</span>}</td>
            <td>{fmtD(i.agendadoPara)}{i.dias != null && i.dias > 0 && <div className="hint" style={{ color: i.dias > 30 ? "#b91c1c" : undefined }}>há {i.dias} dias</div>}</td>
            <td><span style={{ fontSize: 12, fontWeight: 700, color: COR[i.situacao] || "#475569" }}>{i.situacao}</span>
              {i.entrega && <div className="hint">{i.entrega.por} · {fmtD(i.entrega.entregue_em)}</div>}</td>
            <td>{fmtMoeda(i.valor)}</td>
            <td>
              {!i.entrega ? <div style={{ display: "flex", gap: 6 }}>
                <button className="btn sm" onClick={() => registrar(i, false)}>Só entregou</button>
                <button className="btn sm primary" onClick={() => registrar(i, true)}>Entregou e montou</button>
              </div> : <button className="btn sm ghost" onClick={() => irPara("mt_motivo", { os: i.os })}>ver motivo</button>}
            </td>
          </tr>)}</tbody>
        </table>}

      <p className="hint" style={{ marginTop: 14, lineHeight: 1.6 }}>
        Levantado em {new Date(d.em).toLocaleString("pt-BR")}. “Só entregou” devolve a O.S. para a fila de
        agendamento com a peça já na casa do cliente — ela deixa de ser um fantasma agendado e vira pendência
        viva. Nada é escrito no Exact por esta tela.
      </p>
    </>}
  </div>;
}
