// 🎓 Treinamento dos Anúncios: o manual da operação + os ajustes atuais de cada agente (editáveis).
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { TREINAMENTO } from "../lib/treinamentoAnuncios";

export default function TreinamentoAnuncios() {
  const { toast } = useApp() as any;
  const [sec, setSec] = useState(TREINAMENTO[0].id);
  const [ags, setAgs] = useState<any[]>([]); const [novo, setNovo] = useState<Record<string, string>>({});
  const ler = () => sb.from("orq_agentes").select("id,nome,emoji,instrucoes").eq("ativo", true).order("ordem").then(({ data }) => setAgs(data || []));
  useEffect(() => { ler(); }, []);
  async function ajustar(id: string, modo: "acrescentar" | "substituir", texto: string) {
    const { error } = await sb.rpc("orq_agente_instrucao", { p_seg: null, p_agente: id, p_texto: texto, p_modo: modo });
    if (error) toast(error.message); else { toast("Ajuste gravado: vale nas próximas tarefas."); setNovo({ ...novo, [id]: "" }); ler(); }
  }
  const s = TREINAMENTO.find(x => x.id === sec)!;
  const agDaSecao = ags.find(a => a.id === sec);
  return <div className="tr">
    <nav className="tr-nav">{TREINAMENTO.map(x => <button key={x.id} className={"tr-it" + (sec === x.id ? " on" : "")} onClick={() => setSec(x.id)}><span>{x.icone}</span>{x.titulo}</button>)}</nav>
    <article className="tr-art">
      <h3>{s.icone} {s.titulo}</h3>
      <div className="tr-txt">{s.texto}</div>
      {agDaSecao && <div className="tr-aj">
        <h4>🛠️ Ajustes atuais deste agente</h4>
        {agDaSecao.instrucoes ? <pre>{agDaSecao.instrucoes}</pre> : <p className="dn-vazio">Nenhum ajuste ainda.</p>}
        <textarea rows={2} placeholder={`Novo ajuste para ${agDaSecao.nome} (ex.: sempre usar o logo no canto inferior direito)`} value={novo[agDaSecao.id] || ""} onChange={e => setNovo({ ...novo, [agDaSecao.id]: e.target.value })} />
        <div className="oq-acoes"><button className="btn primary" disabled={!(novo[agDaSecao.id] || "").trim()} onClick={() => ajustar(agDaSecao.id, "acrescentar", novo[agDaSecao.id])}>Gravar ajuste</button>
          {agDaSecao.instrucoes && <button className="btn ghost" onClick={() => { if (confirm("Apagar todos os ajustes deste agente?")) ajustar(agDaSecao.id, "substituir", ""); }}>Limpar ajustes</button>}</div>
      </div>}
      {sec === "ajustes" && <div className="tr-aj"><h4>Ajustes de todos os agentes</h4>{ags.map(a => <div key={a.id} className="tr-ajl"><b>{a.emoji} {a.nome}</b>{a.instrucoes ? <pre>{a.instrucoes}</pre> : <small> — sem ajustes</small>}</div>)}</div>}
      <p className="tr-dica">💬 Dúvida sobre a operação? Pergunte ao Assistente (botão no canto): ele conhece este manual, vê a situação da equipe e pode gravar ajustes nos agentes com a sua confirmação.</p>
    </article>
  </div>;
}
