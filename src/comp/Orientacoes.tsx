// Orientações da equipe: o que o Analista, o Estrategista e o Diretor recomendam — com botão de ação.
// Pausar/ligar/mudar orçamento executam no Meta (com confirmação). Ideias e testes viram tarefa para o Diretor.
import { IcA } from "./IcA";
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { quando } from "../telas/Orquestrador";

const ICONE: Record<string, string> = { pausar: "pausa", ativar: "play", orcamento: "verba", testar: "teste", criar: "estrela", alerta: "alerta", ideia: "estrela" };
const QUEM: Record<string, string> = { analista: "Analista", estrategista: "Estrategista", diretor: "Diretor", midia: "Gestor de mídia" };
const R$ = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function plat(acao: string, body: any) {
  const { data } = await sb.auth.getSession();
  const r = await fetch("/api/plataformas", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token || "") }, body: JSON.stringify({ acao, ...body }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || "Falha no Meta"); return j;
}

export function useOrientacoes() {
  const [l, setL] = useState<any[]>([]);
  const ler = () => sb.from("orq_recomendacoes").select("*").order("id", { ascending: false }).limit(60).then(({ data }) => setL(data || []));
  useEffect(() => { ler(); const iv = setInterval(ler, 15000); return () => clearInterval(iv); }, []);
  return { lista: l, ler };
}

export default function Orientacoes({ escuro, max = 8 }: { escuro?: boolean; max?: number }) {
  const { toast } = useApp() as any;
  const { lista, ler } = useOrientacoes();
  const [ver, setVer] = useState<"novas" | "todas">("novas"); const [env, setEnv] = useState<number | null>(null);
  const novas = lista.filter(r => r.status === "nova").sort((a, b) => ({ alta: 0, media: 1, baixa: 2 } as any)[a.prioridade] - ({ alta: 0, media: 1, baixa: 2 } as any)[b.prioridade]);
  const mostra = (ver === "novas" ? novas : lista).slice(0, ver === "novas" ? max : 40);

  async function agir(r: any) {
    const camp = r.campanha_nome || r.campanha_id;
    try {
      setEnv(r.id);
      if (r.tipo === "pausar" || r.tipo === "ativar") {
        if (!confirm(`${r.tipo === "pausar" ? "Pausar" : "Ligar"} a campanha "${camp}" no Meta agora?\n\nMotivo: ${r.motivo}`)) return;
        await plat("campanha_status", { campanha_id: r.campanha_id, status: r.tipo === "pausar" ? "PAUSED" : "ACTIVE", recomendacao_id: r.id });
        toast(`Campanha ${r.tipo === "pausar" ? "pausada" : "ligada"}.`);
      } else if (r.tipo === "orcamento") {
        const v = prompt(`Novo orçamento por dia para "${camp}" (R$):`, String(r.valor || ""));
        if (!v) return;
        const x = await plat("campanha_orcamento", { campanha_id: r.campanha_id, valor: Number(v.replace(",", ".")), recomendacao_id: r.id });
        toast(`Orçamento: ${R$(x.de)} → ${R$(x.para)}.`);
      } else {
        const { error } = await sb.rpc("orq_tarefa_nova", { p_seg: null, p_agente: "diretor", p_titulo: "Executar orientação: " + r.titulo, p_pedido: `O Lucas aceitou esta orientação do ${r.agente_id}. Distribua o trabalho para a equipe.\n\n${r.titulo}\n${r.motivo}${camp ? "\nCampanha: " + camp : ""}`, p_aprovacao: false, p_origem: "lucas", p_pai: null, p_plataforma: null, p_depende: [] });
        if (error) throw error;
        await sb.rpc("orq_recomendacao_decidir", { p_id: r.id, p_status: "aceita", p_resposta: "Virou tarefa para o Diretor" });
        toast("Aceita: o Diretor vai distribuir o trabalho.");
      }
    } catch (e: any) { toast(e.message); }
    finally { setEnv(null); ler(); }
  }
  async function ignorar(r: any) { const m = prompt("Por que ignorar? (opcional — ajuda a equipe a acertar mais)") ?? null; if (m === null) return; await sb.rpc("orq_recomendacao_decidir", { p_id: r.id, p_status: "ignorada", p_resposta: m || null }); ler(); }

  return <div className={"orz" + (escuro ? " escuro" : "")}>
    <div className="orz-h"><b>Orientações da equipe</b>{novas.length > 0 && <span className="orz-n">{novas.length} nova(s)</span>}
      <span className="orz-f">{(["novas", "todas"] as const).map(f => <button key={f} className={"chip" + (ver === f ? " on" : "")} onClick={() => setVer(f)}>{f === "novas" ? "Para decidir" : "Histórico"}</button>)}</span></div>
    {!mostra.length && <div className="orz-vz">{ver === "novas" ? "Nenhuma orientação esperando você. Quando o Analista ou o Estrategista acharem algo (campanha cara, verba mal distribuída, ideia de teste), aparece aqui com botão de ação." : "Sem histórico ainda."}</div>}
    <div className="orz-l">{mostra.map(r => <div key={r.id} className={"orz-c " + r.prioridade + " " + r.status}>
      <div className="orz-ic"><IcA n={ICONE[r.tipo] || "estrela"} s={18} /></div>
      <div className="orz-tx"><b>{r.titulo}</b>{r.campanha_nome && <small className="orz-camp">{r.campanha_nome}</small>}<p>{r.motivo}</p>
        <small>{QUEM[r.agente_id] || r.agente_id} · {quando(r.criado_em)}{r.prioridade === "alta" ? " · prioridade alta" : ""}{r.status !== "nova" ? ` · ${r.status}${r.resposta ? ": " + r.resposta : ""}` : ""}</small></div>
      {r.status === "nova" && <div className="orz-ac">
        <button className="btn primary" disabled={env === r.id} onClick={() => agir(r)}>{r.tipo === "pausar" ? "Pausar campanha" : r.tipo === "ativar" ? "Ligar campanha" : r.tipo === "orcamento" ? `Mudar orçamento${r.valor ? " p/ " + R$(Number(r.valor)) : ""}` : "Aceitar (vira tarefa)"}</button>
        <button className="btn ghost" onClick={() => ignorar(r)}>Ignorar</button></div>}
    </div>)}</div>
  </div>;
}
