// ORQUESTRADOR — a equipe de agentes de IA dos anúncios.
// O Lucas dá a direção (diretrizes e conversa com o Diretor); o Diretor distribui o trabalho; cada agente entrega;
// peças passam pelo Revisor e chegam aqui para o Lucas aprovar. Nada vai para o Meta/Google sem a aprovação dele.
// Dados: tabelas orq_* (só quem vê anúncios). Trabalho dos agentes: /api/orquestrador (chave do Claude fica no servidor).
import { IcAg } from "../comp/IcA";
import { useEffect, useMemo, useRef, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { ConexoesPlataformas, PublicarMeta } from "../comp/PublicarMeta";
import Campanhas from "../comp/Campanhas";
import Orientacoes from "../comp/Orientacoes";
import Renderizador from "../comp/Renderizador";
import { CartaoArquivo, useUrls, type Arq } from "./Galeria";

export type Agente = { id: string; nome: string; emoji: string; papel: string; missao: string; status: string; ultima_acao: string | null; ultima_em: string | null };
export type Tarefa = { id: number; agente_id: string; titulo: string; pedido: string; resultado: string | null; status: string; precisa_aprovacao: boolean; origem: string; pai_id: number | null; plataforma: string | null; obs_decisao: string | null; decidido_por_nome: string | null; criado_em: string; atualizado_em: string; depende_de?: number[]; publicacao?: any };
type Msg = { id: number; agente_id: string; papel: "user" | "assistant"; texto: string; usuario_nome: string | null; criado_em: string };

const STATUS: Record<string, [string, string]> = {
  pendente: ["Na fila", "#6B8576"], trabalhando: ["Trabalhando", "#00864E"], revisao: ["Com o Revisor", "#9b59b6"],
  aguardando_aprovacao: ["Aguardando o Lucas", "#d98a00"], aprovada: ["Aprovada", "#1f9d6b"], rejeitada: ["Rejeitada", "#c0392b"],
  concluida: ["Concluída", "#1f9d6b"], erro: ["Erro", "#c0392b"],
};
export const quando = (v: string | null) => { if (!v) return "—"; const d = new Date(v); const h = new Date(); const mesmoDia = d.toDateString() === h.toDateString();
  return mesmoDia ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

export async function api(body: any) {
  const { data } = await sb.auth.getSession();
  const r = await fetch("/api/orquestrador", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token || "") }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || "O Orquestrador não respondeu. Tente de novo.");
  return j;
}

export function Pill({ s }: { s: string }) { const [t, c] = STATUS[s] || [s, "#6B8576"]; return <span className="oq-pill" style={{ color: c, borderColor: c }}>{t}</span>; }

export default function Orquestrador() {
  const { toast } = useApp() as any;
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [diretrizes, setDiretrizes] = useState<any[]>([]);
  const [cfg, setCfg] = useState<any>(null);
  const [ciclos, setCiclos] = useState<any[]>([]);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<string>("diretor");
  const [aberta, setAberta] = useState<number | null>(null);
  const [rodando, setRodando] = useState(false);
  const [novaDir, setNovaDir] = useState("");
  const [filtro, setFiltro] = useState<"ativas" | "todas">("ativas");

  async function carregar() {
    const [a, t, d, c, cy] = await Promise.all([
      sb.from("orq_agentes").select("*").eq("ativo", true).order("ordem"),
      sb.from("orq_tarefas").select("*").order("id", { ascending: false }).limit(150),
      sb.from("orq_diretrizes").select("*").eq("ativa", true).order("criado_em"),
      sb.from("orq_config").select("*").maybeSingle(),
      sb.from("orq_ciclos").select("*").order("id", { ascending: false }).limit(8),
    ]);
    const e = a.error || t.error || d.error; if (e) { setErro(e.message); return; }
    setErro(""); setAgentes((a.data || []) as any); setTarefas((t.data || []) as any); setDiretrizes(d.data || []); setCfg(c.data); setCiclos(cy.data || []);
  }
  useEffect(() => { carregar(); const iv = setInterval(carregar, 15000); return () => clearInterval(iv); }, []);

  const porAgente = useMemo(() => { const m: Record<string, Tarefa[]> = {}; tarefas.forEach(t => (m[t.agente_id] = m[t.agente_id] || []).push(t)); return m; }, [tarefas]);
  const aprovar = tarefas.filter(t => t.status === "aguardando_aprovacao");
  const aprovadasMidia = tarefas.filter(t => t.status === "aprovada" && t.agente_id === "midia");
  const fila = tarefas.filter(t => ["pendente", "trabalhando", "revisao"].includes(t.status));

  async function rodar(acao: "passo" | "replanejar") {
    setRodando(true);
    try { const r = await api({ acao }); toast(r.feito === "plano" ? "O Diretor planejou o trabalho da equipe." : r.feito === "execucao" ? "A equipe entregou: " + (r.log || []).length + " tarefa(s)." : "Nada na fila agora."); }
    catch (e: any) { toast(e.message); }
    setRodando(false); carregar();
  }
  async function decidir(id: number, decisao: string, obs?: string) {
    const { error } = await sb.rpc("orq_decidir", { p_id: id, p_decisao: decisao, p_obs: obs || null });
    if (error) toast(error.message); else { toast(decisao === "aprovada" ? "Aprovado." : decisao === "rejeitada" ? (obs ? "Rejeitado: voltou para o agente refazer." : "Rejeitado.") : "Marcado como feito."); carregar(); }
  }
  async function salvarDir() {
    const t = novaDir.trim(); if (!t) return;
    const { error } = await sb.rpc("orq_diretriz", { p_seg: null, p_texto: t });
    if (error) toast(error.message); else { setNovaDir(""); toast("Diretriz gravada. O Diretor usa no próximo planejamento."); carregar(); }
  }
  async function tirarDir(id: number) { const { error } = await sb.rpc("orq_diretriz_off", { p_id: id }); if (error) toast(error.message); else carregar(); }
  async function ligar(v: boolean) { const { error } = await sb.rpc("orq_ligar", { p_ativo: v }); if (error) toast(error.message); else { toast(v ? "Equipe ligada: trabalha sozinha a cada 10 minutos (8h às 20h)." : "Equipe pausada."); carregar(); } }

  if (erro) return <div className="dn-vazio">Não consegui abrir o Orquestrador: {erro}</div>;
  if (!cfg) return <div className="dn-vazio">Carregando a equipe…</div>;
  const ag = agentes.find(a => a.id === sel) || agentes[0];

  return <div className="oq">
    <Renderizador aoTerminar={carregar} />
    <ConexoesPlataformas />
    <div className="oq-topo">
      <div className="oq-estado">
        <span className={"oq-luz" + (cfg.ativo ? " on" : "")} />
        <div><b>{cfg.ativo ? "Equipe trabalhando sozinha" : "Equipe pausada"}</b>
          <small>Último planejamento: {cfg.ultimo_plano ? cfg.ultimo_plano.split("-").reverse().join("/") : "ainda não"} · último passo: {quando(cfg.ultimo_passo)}</small></div>
      </div>
      <div className="oq-botoes">
        <button className="btn primary" disabled={rodando} onClick={() => rodar("passo")}>{rodando ? "Trabalhando…" : "Rodar agora"}</button>
        <button className="btn ghost" disabled={rodando} onClick={() => rodar("replanejar")}>Replanejar o dia</button>
        <button className="btn ghost" onClick={() => ligar(!cfg.ativo)}>{cfg.ativo ? "Pausar" : "Ligar"}</button>
      </div>
    </div>

    <div className="oq-resumo">
      <div><b>{aprovar.length}</b><span>aguardando sua aprovação</span></div>
      <div><b>{fila.length}</b><span>na fila da equipe</span></div>
      <div><b>{aprovadasMidia.length}</b><span>aprovadas para subir no Meta/Google</span></div>
      <div><b>{tarefas.filter(t => t.status === "concluida" && new Date(t.atualizado_em) > new Date(Date.now() - 7 * 864e5)).length}</b><span>entregas em 7 dias</span></div>
    </div>

    <Orientacoes />
    <details className="oq-camp" open><summary>Campanhas e verbas</summary><Campanhas /></details>

    <div className="oq-cols">
      <div className="oq-esq">
        <h3>Equipe</h3>
        <div className="oq-agentes">
          {agentes.map(a => { const ts = porAgente[a.id] || []; const nf = ts.filter(t => ["pendente", "trabalhando"].includes(t.status)).length;
            const st = ts.some(t => t.status === "trabalhando") ? "trabalhando" : nf ? "na fila" : "parado";
            return <button key={a.id} className={"oq-ag" + (sel === a.id ? " sel" : "") + (a.id === "diretor" ? " dir" : "")} onClick={() => setSel(a.id)}>
              <span className="oq-em"><IcAg id={a.id} s={22} /></span>
              <span className="oq-agt"><b>{a.nome}</b><small>{a.papel}</small><i className={"oq-st " + st.replace(" ", "")}>{st === "trabalhando" ? "Trabalhando" : st === "na fila" ? `${nf} na fila` : "Parado"}</i>
                {a.ultima_acao && <em>{a.ultima_acao.slice(0, 90)} · {quando(a.ultima_em)}</em>}</span>
            </button>; })}
        </div>

        <h3>Diretrizes do Lucas</h3>
        <div className="oq-dirs">
          {!diretrizes.length && <div className="dn-vazio">Nenhuma diretriz ainda. Escreva a direção da equipe (foco, verba, meta, campanhas com data) — ou fale com o Diretor.</div>}
          {diretrizes.map(d => <div key={d.id} className="oq-dir"><span>{d.texto}</span><small>{d.criado_por_nome} · {quando(d.criado_em)}</small><button title="Desativar" onClick={() => tirarDir(d.id)}>Remover</button></div>)}
          <div className="oq-novadir"><textarea rows={2} placeholder="Ex.: Dezembro: foco em cozinhas planejadas em Curitiba e São José; custo por conversa até R$ 25; campanha de Natal até 24/12." value={novaDir} onChange={e => setNovaDir(e.target.value)} />
            <button className="btn primary" onClick={salvarDir} disabled={!novaDir.trim()}>Gravar diretriz</button></div>
        </div>

        <h3>Últimos passos</h3>
        <div className="oq-ciclos">{ciclos.map(c => <div key={c.id} className={c.erro ? "err" : ""}><small>{quando(c.em)} · {c.tipo}</small><span>{(c.erro || c.resumo || "").slice(0, 220)}</span></div>)}
          {!ciclos.length && <div className="dn-vazio">A equipe ainda não rodou. Clique em “Rodar agora” para o primeiro planejamento.</div>}</div>
      </div>

      <div className="oq-dir-col">
        {aprovar.length > 0 && <>
          <h3>Aguardando sua aprovação</h3>
          {aprovar.map(t => <CartaoTarefa key={t.id} t={t} ag={agentes.find(a => a.id === t.agente_id)} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
        </>}
        {aprovadasMidia.length > 0 && <>
          <h3>Aprovadas — subir no Meta/Google</h3>
          {aprovadasMidia.map(t => <CartaoTarefa key={t.id} t={t} ag={agentes.find(a => a.id === t.agente_id)} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
        </>}

        {ag && <div className="oq-painel">
          <div className="oq-ph"><span className="oq-em"><IcAg id={ag.id} s={22} /></span><div><b>{ag.nome}</b><small>{ag.missao}</small></div></div>
          <Conversa agente={ag} aoFim={carregar} />
          <div className="oq-trabs">
            <div className="oq-trabs-h"><b>Trabalhos de {ag.nome.split(" (")[0]}</b>
              <span>{(["ativas", "todas"] as const).map(f => <button key={f} className={"chip" + (filtro === f ? " on" : "")} onClick={() => setFiltro(f)}>{f === "ativas" ? "Em andamento" : "Todos"}</button>)}</span></div>
            {(porAgente[ag.id] || []).filter(t => filtro === "todas" || !["concluida", "rejeitada"].includes(t.status)).slice(0, 30).map(t =>
              <CartaoTarefa key={t.id} t={t} ag={ag} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
            {!(porAgente[ag.id] || []).length && <div className="dn-vazio">Sem trabalhos ainda.</div>}
          </div>
        </div>}
      </div>
    </div>
  </div>;
}

export function CartaoTarefa({ t, ag, aberta, abrir, decidir, aoFim }: { t: Tarefa; ag?: Agente; aberta: boolean; abrir: () => void; decidir: (id: number, d: string, obs?: string) => void; aoFim?: () => void }) {
  const [obs, setObs] = useState("");
  const [pub, setPub] = useState(false);
  const [arqs, setArqs] = useState<Arq[]>([]);
  const lerArqs = () => sb.from("orq_arquivos").select("*").or(`tarefa_id.eq.${t.id}${t.pai_id ? `,tarefa_id.eq.${t.pai_id}` : ""}`).order("id").then(({ data }) => setArqs((data || []) as any));
  useEffect(() => { if (aberta) lerArqs(); }, [aberta, t.status]);
  useEffect(() => { if (!aberta || !arqs.some(a => a.status === "gerando")) return; const iv = setInterval(lerArqs, 15000); return () => clearInterval(iv); }, [aberta, arqs]);
  const urlsA = useUrls(arqs.map(a => a.path));
  const copiar = () => { try { navigator.clipboard.writeText(t.resultado || ""); } catch { /* */ } };
  return <div className={"oq-t" + (aberta ? " ab" : "")}>
    <button className="oq-th" onClick={abrir}>
      <span><b>#{t.id} {t.titulo}</b>{t.plataforma && <small> · {t.plataforma === "ambas" ? "Meta e Google" : t.plataforma === "meta" ? "Meta" : "Google"}</small>}</span>
      <span><Pill s={t.status} /> <small>{quando(t.atualizado_em)}</small></span>
    </button>
    {aberta && <div className="oq-tb">
      <details><summary>Pedido ({t.origem === "lucas" ? "do Lucas" : t.origem === "diretor" ? "do Diretor" : "de outro agente"})</summary><pre>{t.pedido}</pre></details>
      {arqs.length > 0 && <div className="oq-arqs">{arqs.map(a => <CartaoArquivo key={a.id} a={a} url={a.path ? urlsA[a.path] : undefined} aoMudar={lerArqs} compacto />)}</div>}
      {t.resultado ? <pre className="oq-res">{t.resultado}</pre> : <div className="dn-vazio">Ainda sem entrega.</div>}
      {t.publicacao && <div className={"oq-pub " + (t.publicacao.ok ? "bom" : "ruim")}>{t.publicacao.ok ? "Criada pausada no Meta" : "Publicação " + t.publicacao.status + ": " + (t.publicacao.erro || "")} · {t.publicacao.por}{t.publicacao.gerenciador && <> · <a href={t.publicacao.gerenciador} target="_blank" rel="noreferrer">abrir no Gerenciador</a></>}</div>}
      {pub && <PublicarMeta tarefa={t} pecas={arqs.filter(a => a.tipo === "imagem" && a.path && a.status !== "reprovado" && a.status !== "gerando")} urls={urlsA} fechar={() => setPub(false)} aoFim={() => aoFim?.()} />}
      {t.obs_decisao && <div className="oq-obs">Obs. de {t.decidido_por_nome}: {t.obs_decisao}</div>}
      <div className="oq-acoes">
        {t.resultado && <button className="btn ghost" onClick={copiar}>Copiar</button>}
        {t.status === "aguardando_aprovacao" && <>
          <button className="btn primary" onClick={() => decidir(t.id, "aprovada")}>Aprovar</button>
          <input placeholder="O que mudar? (volta para o agente refazer)" value={obs} onChange={e => setObs(e.target.value)} />
          <button className="btn ghost" onClick={() => decidir(t.id, "rejeitada", obs)}>Rejeitar</button>
        </>}
        {t.status === "aprovada" && <button className="btn primary" onClick={() => setPub(true)}>Publicar no Meta (pausada)</button>}
        {t.status === "aprovada" && <button className="btn ghost" onClick={() => decidir(t.id, "concluida")}>Já subi / feito</button>}
        {t.status === "erro" && <button className="btn ghost" onClick={() => decidir(t.id, "pendente")}>Tentar de novo</button>}
      </div>
    </div>}
  </div>;
}

export function Conversa({ agente, aoFim }: { agente: Agente; aoFim: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  async function ler() {
    const { data } = await sb.from("orq_mensagens").select("*").eq("agente_id", agente.id).order("id", { ascending: false }).limit(30);
    setMsgs(((data || []) as Msg[]).reverse());
  }
  useEffect(() => { setMsgs([]); ler(); const iv = setInterval(ler, 20000); return () => clearInterval(iv); }, [agente.id]);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs.length, pensando]);
  async function enviar() {
    const m = texto.trim(); if (!m || pensando) return;
    setTexto(""); setPensando(true);
    setMsgs(v => [...v, { id: -Date.now(), agente_id: agente.id, papel: "user", texto: m, usuario_nome: "você", criado_em: new Date().toISOString() }]);
    try { await api({ acao: "chat", agente: agente.id, mensagem: m }); }
    catch (e: any) { setMsgs(v => [...v, { id: -Date.now(), agente_id: agente.id, papel: "assistant", texto: "" + e.message, usuario_nome: null, criado_em: new Date().toISOString() }]); }
    setPensando(false); await ler(); aoFim();
  }
  const sugest = agente.id === "diretor"
    ? ["Como estão os anúncios essa semana?", "Quero foco em cozinhas planejadas este mês", "Crie 3 anúncios novos para o melhor público do Meta"]
    : ["Como está o seu trabalho?", "O que você recomenda agora?"];
  return <div className="oq-chat">
    <div className="oq-msgs">
      {!msgs.length && <div className="oq-vazio">Fale com {agente.nome.split(" (")[0]}. {agente.id === "diretor" ? "Dê a direção: ele grava como diretriz e distribui o trabalho para a equipe." : "Pergunte como está o trabalho ou peça uma explicação."}
        <div className="oq-sug">{sugest.map(s => <button key={s} className="chip" onClick={() => setTexto(s)}>{s}</button>)}</div></div>}
      {msgs.map(m => <div key={m.id} className={m.papel === "user" ? "oq-u" : "oq-ia"}>{m.papel === "user" && m.usuario_nome && <small>{m.usuario_nome}</small>}<div>{m.texto}</div></div>)}
      {pensando && <div className="oq-ia"><div className="oq-pens">Pensando…</div></div>}
      <div ref={fim} />
    </div>
    <div className="oq-env">
      <textarea rows={2} value={texto} placeholder={`Mensagem para ${agente.nome.split(" (")[0]}…`} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
      <button className="btn primary" onClick={enviar} disabled={pensando || !texto.trim()}>Enviar</button>
    </div>
  </div>;
}
