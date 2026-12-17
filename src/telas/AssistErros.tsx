import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtMoeda } from "../lib/regras";

// Assistências · o que está errado
//
// Por que esta tela existe (16/12/2026): quando o avulso é criado no Exact já no nome de um montador
// de assistência, ele passa a ser o "montador de origem" daquele ticket. O Devolver do Exact então o
// manda de volta para ele mesmo — não existe para onde voltar. E o ticket FILHO legítimo, nascido do
// pedido de peça, continua aberto em paralelo. Dois caminhos abertos para o mesmo problema, e nenhum
// dos dois fecha sozinho.
//
// A tela não conserta nada automaticamente — mostra, para a pessoa fechar o duplicado no Exact.
// Nada aqui apaga evento nem ticket.

type Tk = { os: number; externo: number | null; tipo: string; status: string; montador: string | null; pai: number | null; assistTec: number | null; dias: number; valor: number };
type Dup = { venda: string; cliente: string; tickets: number; filhos: number; avulsos: number; lista: Tk[] };
type Av = { os: number; externo: number | null; venda: string; cliente: string; montador: string; status: string; dias: number; valor: number; caso: "com_filho" | "sem_filho" | "orfao"; filhoOs: number | null; montagemOs: number | null };

const CASO: Record<string, { t: string; c: string; ex: string }> = {
  com_filho: { t: "tem o filho", c: "#b91c1c", ex: "O ticket filho legítimo existe e está aberto. Traga o filho para o agendamento e feche um dos dois." },
  sem_filho: { t: "sem filho, com montagem", c: "#b45309", ex: "Não nasceu filho, mas a montagem de origem existe. O certo seria o filho; decida qual fica." },
  orfao: { t: "único registro", c: "#475569", ex: "Não há filho nem montagem de origem na venda. Este avulso é o único rastro do serviço — não exclua." },
};

const ST: Record<string, string> = {
  ASSEMBLE_PENDING_SCHEDULE: "a agendar",
  ASSEMBLE_PENDING: "agendada",
  ASSEMBLE_WAITING_PARTS: "aguardando peça",
  ASSEMBLE_TECHNICAL_ASSISTANCE: "assistência técnica",
};
const TIPO: Record<string, string> = { assistencia: "filho (assistência)", avulsa: "avulso", normal: "montagem" };

function Selo({ t, c }: { t: string; c: string }) {
  return <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 9px", borderRadius: 999, background: c + "22", color: c, whiteSpace: "nowrap" }}>{t}</span>;
}

export function AssistErros() {
  const { irPara } = useApp() as any;
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<"dup" | "avulso" | "morto">("dup");

  const carregar = async () => {
    setD(null); setErro("");
    const { data, error } = await sb.rpc("mt_assist_erros");
    if (error) { setErro(error.message); return; }
    setD(data);
  };
  useEffect(() => { carregar(); }, []);

  const dups: Dup[] = d?.duplicados || [];
  const avs: Av[] = d?.avulso_assist || [];
  const morto = d?.evento_morto || { n: 0, velhos: 0, recentes: 0 };

  return <div className="view active">
    <div className="view-head">
      <div>
        <h2>🧩 Assistências · o que está errado</h2>
        <p className="hint">
          Avulso criado no Exact já no nome do montador de assistência faz dele o montador de origem — e o
          Devolver passa a mandar o ticket de volta para ele mesmo. Enquanto isso o ticket filho continua aberto.
          Esta tela só mostra; quem fecha o duplicado é você, no Exact.
        </p>
      </div>
      <button className="btn sm" onClick={carregar}>Atualizar</button>
    </div>

    {erro && <div className="card" style={{ borderLeft: "4px solid #b91c1c", color: "#b91c1c" }}>{erro}</div>}
    {!d && !erro && <div className="vazio">Carregando…</div>}

    {d && <>
      <div className="toolbar" style={{ gap: 8, marginBottom: 10 }}>
        <button className={"btn sm" + (aba === "dup" ? " primary" : "")} onClick={() => setAba("dup")}>
          Vendas com ticket duplicado <b>{d.duplicados_n}</b>
        </button>
        <button className={"btn sm" + (aba === "avulso" ? " primary" : "")} onClick={() => setAba("avulso")}>
          Avulso no nome da assistência <b>{d.avulso_assist_n}</b>
        </button>
        <button className={"btn sm" + (aba === "morto" ? " primary" : "")} onClick={() => setAba("morto")}>
          Data vencida na fila <b>{morto.n}</b>
        </button>
      </div>

      {aba === "dup" && <>
        <p className="hint" style={{ marginBottom: 8 }}>
          Mesma venda com mais de um ticket aberto, tendo assistência no meio. O cliente aparece duas, três ou
          quatro vezes na operação — e cada ticket desses pode gerar uma visita.
        </p>
        {dups.length === 0 ? <div className="vazio">Nenhuma venda duplicada agora. 🎉</div> :
          dups.map(v => <div key={v.venda} className="card" style={{ marginBottom: 10, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
              <b>{v.cliente}</b>
              <span className="hint">venda {v.venda}</span>
              <Selo t={`${v.tickets} tickets abertos`} c={v.tickets >= 3 ? "#b91c1c" : "#b45309"} />
              {v.filhos > 0 && <Selo t={`${v.filhos} filho${v.filhos > 1 ? "s" : ""}`} c="#7c3aed" />}
              {v.avulsos > 0 && <Selo t={`${v.avulsos} avulso${v.avulsos > 1 ? "s" : ""}`} c="#b91c1c" />}
            </div>
            <table className="tab">
              <thead><tr><th>O.S.</th><th>tipo</th><th>situação</th><th>montador</th><th>nº assist.</th><th>pai</th><th>aberto há</th><th>valor</th><th /></tr></thead>
              <tbody>{v.lista.map(t => <tr key={t.os}>
                <td><b>{t.externo || t.os}</b></td>
                <td>{TIPO[t.tipo] || t.tipo}</td>
                <td>{ST[t.status] || t.status}</td>
                <td>{t.montador || <span className="hint">sem montador</span>}</td>
                <td>{t.assistTec || "—"}</td>
                <td>{t.pai || <span className="hint">nenhum</span>}</td>
                <td style={{ color: t.dias > 90 ? "#b91c1c" : undefined, fontWeight: t.dias > 90 ? 700 : 400 }}>{t.dias} dias</td>
                <td>{fmtMoeda(t.valor)}</td>
                <td><button className="btn sm ghost" onClick={() => irPara("mt_motivo", { os: t.os })}>ver motivo</button></td>
              </tr>)}</tbody>
            </table>
          </div>)}
      </>}

      {aba === "avulso" && <>
        <p className="hint" style={{ marginBottom: 8 }}>
          Avulso aberto no nome de um dos cinco montadores de assistência. Quase sempre é o caso errado: o
          certo é o ticket filho, que nasce do pedido de peça e o próprio Exact abre.
        </p>
        {avs.length === 0 ? <div className="vazio">Nenhum avulso no nome da assistência. 🎉</div> :
          (["com_filho", "sem_filho", "orfao"] as const).map(k => {
            const g = avs.filter(a => a.caso === k);
            if (!g.length) return null;
            return <div key={k} style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <Selo t={`${g.length} · ${CASO[k].t}`} c={CASO[k].c} />
              </div>
              <p className="hint" style={{ margin: "0 0 8px" }}>{CASO[k].ex}</p>
              <table className="tab">
                <thead><tr><th>O.S. avulsa</th><th>cliente</th><th>venda</th><th>montador</th><th>situação</th><th>aberto há</th><th>valor</th><th>o filho</th><th /></tr></thead>
                <tbody>{g.map(a => <tr key={a.os}>
                  <td><b>{a.externo || a.os}</b></td>
                  <td>{a.cliente}</td>
                  <td>{a.venda}</td>
                  <td>{a.montador}</td>
                  <td>{ST[a.status] || a.status}</td>
                  <td style={{ color: a.dias > 90 ? "#b91c1c" : undefined, fontWeight: a.dias > 90 ? 700 : 400 }}>{a.dias} dias</td>
                  <td>{fmtMoeda(a.valor)}</td>
                  <td>{a.filhoOs ? <b style={{ color: "#7c3aed" }}>{a.filhoOs}</b> : a.montagemOs ? <span className="hint">montagem {a.montagemOs}</span> : <span className="hint">não existe</span>}</td>
                  <td><button className="btn sm ghost" onClick={() => irPara("mt_motivo", { os: a.os })}>ver motivo</button></td>
                </tr>)}</tbody>
              </table>
            </div>;
          })}
      </>}

      {aba === "morto" && <div className="card" style={{ padding: 14 }}>
        <b>Ticket em “a agendar” carregando data que já passou: {morto.n}</b>
        <p className="hint" style={{ marginTop: 6, lineHeight: 1.6 }}>
          Boa parte disso <b>não é sujeira</b>: é peça entregue que ninguém voltou para montar. Veja em
          <b> Entregas de assistência</b>, que separa o que foi entregue do que só tem data vencida.
        </p>
        <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
          <Selo t={`${morto.velhos} com mais de 30 dias`} c="#b91c1c" />
          <Selo t={`${morto.recentes} dos últimos 7 dias`} c="#b45309" />
        </div>
        <p className="hint" style={{ marginTop: 10, lineHeight: 1.6 }}>
          A rota para limpar no Exact existe (<code>DELETE /events/assemble/&#123;id&#125;</code>), mas
          <b> nada é apagado automaticamente</b> — e apagar aqui destruiria o rastro da entrega.
        </p>
      </div>}

      <p className="hint" style={{ marginTop: 14 }}>
        Levantado em {new Date(d.em).toLocaleString("pt-BR")}. Esta tela não altera nada no Exact.
      </p>
    </>}
  </div>;
}
