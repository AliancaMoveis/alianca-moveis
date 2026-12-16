// SALA DE OPERAÇÃO — a mesma equipe do Orquestrador, mostrada ao vivo e de forma visual.
// Mapa da operação (quem passa trabalho para quem, com o fluxo andando), a "daily" dos agentes (quem está falando/trabalhando),
// dependências reais entre tarefas (orq_tarefas.depende_de + revisão), próximos passos com previsão pelo relógio da rotina,
// e conversa com cada agente. Tudo lido das tabelas orq_* (as mesmas da tela de lista).
import Espiao from "../comp/Espiao";
import { IcA, IcAg } from "../comp/IcA";
import { useEffect, useMemo, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { api, quando, Conversa, CartaoTarefa, type Agente, type Tarefa } from "./Orquestrador";
import Campanhas, { useTestes } from "../comp/Campanhas";
import Orientacoes from "../comp/Orientacoes";
import Renderizador from "../comp/Renderizador";
import { useUrls, CartaoArquivo } from "./Galeria";

// posições no mapa (viewBox 1100 x 440)
const POS: Record<string, [number, number]> = {
  lucas: [95, 70], diretor: [105, 215], espiao: [105, 365], analista: [295, 130], estrategista: [295, 340],
  copy: [490, 90], imagem: [490, 225], video: [490, 360], revisor: [670, 225], aprovacao: [845, 225], midia: [845, 370], meta: [1010, 320], google: [1010, 405],
};
const COLUNAS: [number, string][] = [[105, "COMANDO"], [295, "INTELIGÊNCIA"], [490, "CRIAÇÃO"], [670, "QUALIDADE"], [845, "APROVAÇÃO · MÍDIA"], [1010, "PLATAFORMAS"]];
const CRIATIVOS = ["copy", "imagem", "video"];
const ATIVO = ["pendente", "trabalhando", "revisao"];
const FEITO = ["concluida", "aprovada"];

function curva(a: [number, number], b: [number, number]) {
  const mx = (a[0] + b[0]) / 2;
  return `M${a[0]},${a[1]} C${mx},${a[1]} ${mx},${b[1]} ${b[0]},${b[1]}`;
}
// próximo disparo da rotina: minuto 9, 19, ... 59, das 8h às 19h59 (Brasília)
function proximoCiclo(agora: Date) {

  const d = new Date(agora); d.setSeconds(0, 0);
  for (let i = 0; i < 24 * 60; i++) {
    d.setMinutes(d.getMinutes() + (i === 0 ? 0 : 1));
    const h = d.getHours(), m = d.getMinutes();
    if (d > agora && m % 10 === 9 && h >= 8 && h < 20) return d;
  }
  return null;
}

// peças criadas pela IA esperando o OK (dentro da gaveta "Suas decisões")
function GaleriaAprovar() {
  const [l, setL] = useState<any[]>([]);
  const ler = () => sb.from("orq_arquivos").select("*").eq("origem", "ia").eq("status", "pronto").order("id", { ascending: false }).limit(20).then(({ data }) => setL(data || []));
  useEffect(() => { ler(); }, []);
  const urls = useUrls(l.map(a => a.path));
  if (!l.length) return null;
  return <div className="oq-arqs">{l.map(a => <CartaoArquivo key={a.id} a={a} url={a.path ? urls[a.path] : undefined} aoMudar={ler} compacto />)}</div>;
}

export default function OrquestradorVisual() {
  const { toast } = useApp() as any;
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [ciclos, setCiclos] = useState<any[]>([]);
  const [cfg, setCfg] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);
  const [agora, setAgora] = useState(new Date());
  const [rodando, setRodando] = useState(false);
  const [ordem, setOrdem] = useState(""); const [enviando, setEnviando] = useState(false); const [resposta, setResposta] = useState("");
  async function darOrdem() {
    const m = ordem.trim(); if (!m) return; setEnviando(true); setResposta("");
    try { const r = await api({ acao: "chat", agente: "diretor", mensagem: m }); setResposta(r.texto || "Ordem recebida."); setOrdem(""); carregar(); }
    catch (e: any) { setResposta("Atenção: " + e.message); }
    setEnviando(false);
  }
  const { testes } = useTestes();
  const [gerados, setGerados] = useState<any[]>([]);
  const lerGerados = () => sb.from("orq_arquivos").select("id,tipo,status,agente_id,tarefa_id,nome,path").eq("origem", "ia").order("id", { ascending: false }).limit(40).then(({ data }) => setGerados(data || []));
  useEffect(() => { lerGerados(); const iv = setInterval(lerGerados, 12000); return () => clearInterval(iv); }, []);
  const urlsG = useUrls(gerados.filter(g => g.tipo === "imagem" && g.status !== "gerando").map(g => g.path));

  async function carregar() {
    const [a, t, c, cy] = await Promise.all([
      sb.from("orq_agentes").select("*").eq("ativo", true).order("ordem"),
      sb.from("orq_tarefas").select("*").order("id", { ascending: false }).limit(120),
      sb.from("orq_config").select("*").maybeSingle(),
      sb.from("orq_ciclos").select("*").order("id", { ascending: false }).limit(6),
    ]);
    const e = a.error || t.error; if (e) { setErro(e.message); return; }
    setErro(""); setAgentes((a.data || []) as any); setTarefas((t.data || []) as any); setCfg(c.data); setCiclos(cy.data || []);
  }
  useEffect(() => { carregar(); const iv = setInterval(carregar, 8000); const rl = setInterval(() => setAgora(new Date()), 1000); return () => { clearInterval(iv); clearInterval(rl); }; }, []);

  const porId = useMemo(() => { const m: Record<number, Tarefa> = {}; tarefas.forEach(t => (m[t.id] = t)); return m; }, [tarefas]);
  const bloqueiosDe = (t: Tarefa) => (t.depende_de || []).map(id => porId[id]).filter(d => d && !FEITO.includes(d.status));
  const estadoAg = (id: string) => {
    const ts = tarefas.filter(t => t.agente_id === id);
    if (ts.some(t => t.status === "trabalhando")) return "trabalhando";
    const prontas = ts.filter(t => t.status === "pendente" && !bloqueiosDe(t).length).length;
    if (prontas) return "fila";
    if (ts.some(t => t.status === "pendente")) return "bloqueado";
    return "parado";
  };
  const contagem = (id: string) => tarefas.filter(t => t.agente_id === id && ATIVO.includes(t.status)).length;
  const atual = (id: string) => tarefas.find(t => t.agente_id === id && t.status === "trabalhando") || tarefas.filter(t => t.agente_id === id && t.status === "pendente").sort((x, y) => x.id - y.id)[0];
  const aguardando = tarefas.filter(t => t.status === "aguardando_aprovacao");
  const aprovadasMidia = tarefas.filter(t => t.status === "aprovada" && t.agente_id === "midia");

  // fluxos ativos (arestas que acendem)
  const temAtivo = (id: string) => tarefas.some(t => t.agente_id === id && ATIVO.includes(t.status));
  const revisandoDe = (orig: string) => tarefas.some(t => t.agente_id === "revisor" && ATIVO.includes(t.status) && t.pai_id && porId[t.pai_id]?.agente_id === orig);
  const arestas: { de: string; para: string; ativo: boolean; tipo?: "dep" }[] = [
    { de: "lucas", para: "diretor", ativo: true },
    { de: "diretor", para: "espiao", ativo: temAtivo("espiao") },
    ...["analista", "estrategista", "copy", "imagem", "video"].map(x => ({ de: "diretor", para: x, ativo: temAtivo(x) })),
    { de: "analista", para: "estrategista", ativo: tarefas.some(t => t.agente_id === "estrategista" && ATIVO.includes(t.status) && (t.depende_de || []).some(d => porId[d]?.agente_id === "analista")), tipo: "dep" },
    ...CRIATIVOS.map(x => ({ de: "estrategista", para: x, ativo: tarefas.some(t => t.agente_id === x && ATIVO.includes(t.status) && (t.depende_de || []).some(d => porId[d]?.agente_id === "estrategista")), tipo: "dep" as const })),
    ...CRIATIVOS.map(x => ({ de: x, para: "revisor", ativo: revisandoDe(x) })),
    { de: "revisor", para: "aprovacao", ativo: aguardando.length > 0 },
    { de: "aprovacao", para: "midia", ativo: temAtivo("midia") },
    { de: "midia", para: "meta", ativo: aprovadasMidia.some(t => t.plataforma !== "google") },
    { de: "midia", para: "google", ativo: aprovadasMidia.some(t => t.plataforma === "google" || t.plataforma === "ambas") },
  ];

  // próximos passos: em execução → prontas (ordem da fila) → bloqueadas → com você
  const passos = useMemo(() => {
    const exec = tarefas.filter(t => t.status === "trabalhando");
    const pend = tarefas.filter(t => t.status === "pendente").sort((a, b) => a.id - b.id);
    const prontas = pend.filter(t => !bloqueiosDe(t).length), bloq = pend.filter(t => bloqueiosDe(t).length);
    return { exec, prontas, bloq };
  }, [tarefas]);
  const prox = proximoCiclo(agora);
  const falta = prox ? Math.max(0, Math.round((+prox - +agora) / 1000)) : null;
  const previsao = (i: number) => { if (!prox) return "amanhã às 8h"; const d = new Date(+prox + Math.floor(i / 3) * 600_000); return d.getHours() >= 20 ? "amanhã" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

  // cadeias de dependência (tarefas ainda vivas)
  const cadeias = useMemo(() => {
    const vivos = tarefas.filter(t => !["rejeitada"].includes(t.status) && new Date(t.criado_em) > new Date(Date.now() - 3 * 864e5));
    const filhosDe = (id: number) => vivos.filter(t => (t.depende_de || []).includes(id) || t.pai_id === id);
    const temPai = (t: Tarefa) => (t.depende_de || []).some(d => porId[d]) || (t.pai_id && porId[t.pai_id]);
    const raizes = vivos.filter(t => !temPai(t) && (filhosDe(t.id).length || ATIVO.includes(t.status) || t.status === "aguardando_aprovacao")).sort((a, b) => a.id - b.id);
    const nivel = (t: Tarefa, vis = new Set<number>()): Tarefa[][] => {
      if (vis.has(t.id)) return []; vis.add(t.id);
      const f = filhosDe(t.id); if (!f.length) return [[t]];
      return f.flatMap(x => nivel(x, vis).map(c => [t, ...c]));
    };
    return raizes.flatMap(r => nivel(r)).filter(c => c.some(t => !FEITO.includes(t.status) || c.length > 1)).slice(0, 12);
  }, [tarefas, porId]);

  // transcrição ao vivo (o que aconteceu por último)
  const feed = useMemo(() => {
    const ev = tarefas.slice().sort((a, b) => +new Date(b.atualizado_em) - +new Date(a.atualizado_em)).slice(0, 8).map(t => {
      const ag = agentes.find(a => a.id === t.agente_id);
      const verbo = t.status === "trabalhando" ? "está trabalhando em" : t.status === "pendente" ? "recebeu" : t.status === "revisao" ? "entregou para revisão" : t.status === "aguardando_aprovacao" ? "deixou para o Lucas aprovar" : t.status === "aprovada" ? "teve aprovado" : t.status === "rejeitada" ? "teve rejeitado" : t.status === "erro" ? "travou em" : "concluiu";
      return { em: t.atualizado_em, quem: ag?.nome.split(" (")[0] || t.agente_id, emoji: ag?.emoji || "•", txt: `${verbo} #${t.id} ${t.titulo}` };
    });
    return ev;
  }, [tarefas, agentes]);

  async function rodar() { setRodando(true); try { const r = await api({ acao: "passo" }); toast(r.feito === "plano" ? "O Diretor planejou o trabalho." : r.feito === "execucao" ? "A equipe entregou " + (r.log || []).length + " tarefa(s)." : "Nada pronto para rodar agora."); } catch (e: any) { toast(e.message); } setRodando(false); carregar(); }
  async function decidir(id: number, decisao: string, obs?: string) {
    const { error } = await sb.rpc("orq_decidir", { p_id: id, p_decisao: decisao, p_obs: obs || null });
    if (error) toast(error.message); else { toast("Registrado."); carregar(); }
  }

  if (erro) return <div className="dn-vazio">Não consegui abrir a sala: {erro}</div>;
  if (!cfg) return <div className="sala sala-carr"><div className="sala-scan" />Conectando à sala de operação…</div>;
  const ag = (id: string) => agentes.find(a => a.id === id);
  const selAg = sel && sel !== "lucas" && sel !== "aprovacao" && sel !== "meta" && sel !== "google" ? ag(sel) : null;
  const mm = falta != null ? `${String(Math.floor(falta / 60)).padStart(2, "0")}:${String(falta % 60).padStart(2, "0")}` : "--:--";

  const No = ({ id }: { id: string }) => {
    const [x, y] = POS[id]; const a = ag(id);
    if (id === "lucas" || id === "aprovacao") {
      const n = id === "aprovacao" ? aguardando.length : 0;
      return <g className={"sl-no lucas" + (n ? " alerta" : "")} transform={`translate(${x},${y})`} onClick={() => setSel(id)}>
        <circle r={id === "lucas" ? 30 : 34} className="sl-anel" /><g className="sl-em" transform="translate(-12,-12)"><IcA n={id === "lucas" ? "lucas" : "aprovacao"} s={24} /></g>
        {n > 0 && <g transform="translate(24,-24)"><circle r={12} className="sl-bdg al" /><text className="sl-bdgt" y={4}>{n}</text></g>}
        <text className="sl-nm" y={id === "lucas" ? 48 : 54}>{id === "lucas" ? "Você · Lucas" : "Sua aprovação"}</text>
        <text className="sl-sub" y={id === "lucas" ? 63 : 69}>{id === "lucas" ? "dá a direção" : n ? `${n} esperando você` : "nada pendente"}</text>
      </g>;
    }
    if (id === "meta" || id === "google") {
      return <g className="sl-no plat" transform={`translate(${x},${y})`}><rect x={-46} y={-20} width={92} height={40} rx={10} className="sl-plat" /><text className="sl-pt" y={5}>{id === "meta" ? "Meta" : "Google"}</text></g>;
    }
    if (!a) return null;
    const st = estadoAg(id), n = contagem(id), t = atual(id), r = id === "diretor" ? 42 : 32;
    return <g className={"sl-no " + st + (sel === id ? " sel" : "")} transform={`translate(${x},${y})`} onClick={() => setSel(id)}>
      {st === "trabalhando" && <circle r={r + 12} className="sl-onda" />}
      {st === "trabalhando" && <circle r={r + 12} className="sl-onda d2" />}
      <circle r={r} className="sl-anel" />
      <circle r={r - 6} className="sl-nucleo" />
      <g className="sl-em" transform={`translate(${id === "diretor" ? -15 : -12},${id === "diretor" ? -15 : -12})`}><IcAg id={id} s={id === "diretor" ? 30 : 24} /></g>
      {n > 0 && <g transform={`translate(${r - 6},${-r + 6})`}><circle r={11} className="sl-bdg" /><text className="sl-bdgt" y={4}>{n}</text></g>}
      <text className="sl-nm" y={r + 18}>{a.nome.split(" (")[0]}</text>
      <text className="sl-sub" y={r + 33}>{st === "trabalhando" ? (t?.titulo || "").slice(0, 26) : st === "fila" ? `${n} na fila` : st === "bloqueado" ? "esperando dependência" : "livre"}</text>
    </g>;
  };

  return <div className="sala">
    <div className="sala-grid" />
    <div className="sala-hud">
      <div className="sala-tit"><span className={"sala-live" + (cfg.ativo ? " on" : "")}>{cfg.ativo ? "AO VIVO" : "PAUSADA"}</span><b>SALA DE OPERAÇÃO</b><small>Orquestrador de anúncios · Aliança Móveis</small></div>
      <div className="sala-kpis">
        <div><small>em execução</small><b className="c1">{passos.exec.length}</b></div>
        <div><small>prontas</small><b className="c2">{passos.prontas.length}</b></div>
        <div><small>bloqueadas</small><b className="c3">{passos.bloq.length}</b></div>
        <div className={aguardando.length ? "pisca" : ""}><small>esperando você</small><b className="c4">{aguardando.length}</b></div>
        <div><small>verba de teste</small><b className="c2">{testes.filter(t => t.status === "rodando").length ? Math.round(testes.filter(t => t.status === "rodando").reduce((s, t) => s + Number(t.gasto), 0)) + "/" + Math.round(testes.filter(t => t.status === "rodando").reduce((s, t) => s + Number(t.verba_total), 0)) : "—"}</b></div>
        <div><small>gerando mídia</small><b className="c1">{gerados.filter(g => g.status === "gerando").length}</b></div>
        <div><small>próximo ciclo</small><b className="mono">{cfg.ativo ? mm : "—"}</b></div>
        <div><small>agora</small><b className="mono">{agora.toLocaleTimeString("pt-BR")}</b></div>
      </div>
      <button className="sala-btn" disabled={rodando} onClick={rodar}>{rodando ? "Processando…" : "Rodar agora"}</button>
    </div>

    <Renderizador aoTerminar={() => { lerGerados(); carregar(); }} />
    <div className="sala-ordem">
      <div className="sala-sec">DÊ UMA ORDEM PARA O DIRETOR</div>
      <div className="sl-ord"><span className="sl-ordav"><IcA n="diretor" s={24} /></span>
        <textarea rows={2} value={ordem} placeholder="Ex.: Quero 3 artes de cozinha planejada para stories com a condição de Natal, e veja se alguma campanha está cara demais." onChange={e => setOrdem(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); darOrdem(); } }} />
        <button className="sala-btn" disabled={enviando || !ordem.trim()} onClick={darOrdem}>{enviando ? "O Diretor está planejando…" : "Enviar ordem"}</button></div>
      {resposta && <div className="sl-resp"><b>Diretor:</b> {resposta}<button onClick={() => setResposta("")}><IcA n="fechar" s={16} /></button></div>}
      <div className="sl-passos">{[
        ["1", "Você dá a ordem", "aqui em cima", 0],
        ["2", "Diretor distribui", "cria as tarefas e as dependências", passos.prontas.length + passos.bloq.length],
        ["3", "Equipe cria", "análise, plano, textos, artes", passos.exec.length],
        ["4", "Revisor confere", "texto e imagens", tarefas.filter(t => t.status === "revisao").length],
        ["5", "Você aprova", "no painel abaixo", aguardando.length + gerados.filter(g => g.status === "pronto").length],
        ["6", "Publica e testa", "Meta pausado → verba de teste", testes.filter(t => t.status === "rodando").length],
      ].map(([n, t, d, q]) => <div key={n as string} className={"sl-passo-e" + ((q as number) > 0 ? " on" : "")}><i>{n}</i><b>{t}</b><small>{d}</small>{(q as number) > 0 && <em>{q}</em>}</div>)}</div>
    </div>

    <Espiao aoFim={carregar} />

    <div className="sala-aprov">
      <div className="sala-sec">PARA VOCÊ APROVAR</div>
      <div className="sl-ap">
        {aguardando.map(t => <button key={t.id} className="sl-apc" onClick={() => setSel("aprovacao")}><span>#{t.id}</span><b>{t.titulo}</b><small>{ag(t.agente_id)?.nome.split(" (")[0]} · revisado</small></button>)}
        {gerados.filter(g => g.status === "pronto" && g.tipo === "imagem").slice(0, 12).map(g => <button key={"g" + g.id} className="sl-apc img" onClick={() => setSel("aprovacao")}>{g.path && urlsG[g.path] ? <img src={urlsG[g.path]} alt="" /> : <span><IcA n="imagem" s={22} /></span>}<small>arte #{g.id}{g.tarefa_id ? " · tarefa #" + g.tarefa_id : ""}</small></button>)}
        {gerados.filter(g => g.status === "gerando").map(g => <div key={"x" + g.id} className="sl-apc ger"><span className="gl-spin" /><small>criando arte #{g.id}</small></div>)}
        {!aguardando.length && !gerados.some(g => g.status === "pronto" || g.status === "gerando") && <div className="sl-vz">Nada esperando você. Dê uma ordem ao Diretor acima.</div>}
      </div>
    </div>

    <Orientacoes escuro max={6} />

    <div className="sala-mapa">
      <svg viewBox="0 0 1100 450" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="slg" x1="0" x2="1"><stop offset="0" stopColor="#00864E" /><stop offset="1" stopColor="#F0AE2B" /></linearGradient>
          <filter id="slglow"><feGaussianBlur stdDeviation="3.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {COLUNAS.map(([x, t]) => <text key={t} x={x} y={22} className="sl-col">{t}</text>)}
        {arestas.map((e, i) => { const d = curva(POS[e.de], POS[e.para]); return <g key={i}>
          <path d={d} className={"sl-ar" + (e.ativo ? " on" : "") + (e.tipo === "dep" ? " dep" : "")} />
          {e.ativo && <>
            <circle r={3.5} className="sl-part" filter="url(#slglow)"><animateMotion dur={`${2.2 + (i % 3) * 0.5}s`} repeatCount="indefinite" path={d} /></circle>
            <circle r={2.5} className="sl-part b" filter="url(#slglow)"><animateMotion dur={`${2.2 + (i % 3) * 0.5}s`} begin="1.1s" repeatCount="indefinite" path={d} /></circle>
          </>}
        </g>; })}
        {Object.keys(POS).map(id => <g key={id}>{No({ id })}</g>)}
      </svg>
      <div className="sala-leg"><span><i className="lg-on" /> trabalho passando</span><span><i className="lg-dep" /> dependência</span><span><i className="lg-tr" /> trabalhando</span><span><i className="lg-bl" /> bloqueado</span></div>
    </div>

    <div className="sala-daily">
      <div className="sala-sec">DAILY DA EQUIPE</div>
      <div className="sala-tiles">
        {agentes.map(a => { const st = estadoAg(a.id), t = atual(a.id);
          return <button key={a.id} className={"sl-tile " + st + (sel === a.id ? " sel" : "")} onClick={() => setSel(a.id)}>
            <span className="sl-tav"><IcAg id={a.id} s={24} /></span>
            {st === "trabalhando" && <span className="sl-eq"><i /><i /><i /><i /></span>}
            <b>{a.nome.split(" (")[0]}</b>
            <small>{st === "trabalhando" ? t?.titulo : st === "fila" ? "próximo: " + (t?.titulo || "") : st === "bloqueado" ? "esperando outra tarefa terminar" : a.ultima_acao || "livre"}</small>
          </button>; })}
      </div>
      <div className="sala-cap">
        {feed[0] ? <><span className="sl-capq">{feed[0].quem}</span><span className="sl-capt" key={feed[0].txt}>{feed[0].txt}</span></> : <span className="sl-capt">A equipe ainda não começou. Clique em RODAR AGORA.</span>}
      </div>
    </div>

    <div className="sala-verba">
      <div className="sala-sec">VERBA · CAMPANHAS · TESTES</div>
      {testes.filter(t => t.status === "rodando").map(t => { const pct = Math.min(100, Number(t.gasto) / Number(t.verba_total) * 100); const ads: any[] = t.anuncios || [];
        return <div key={t.id} className="sl-teste"><div className="sl-tt"><b>{t.nome}</b><span className="mono">R$ {Math.round(Number(t.gasto))} / {Math.round(Number(t.verba_total))} · {Math.round(Number(t.conversas))} conversas</span></div>
          <div className="sl-tb"><i style={{ width: pct + "%" }} /></div>
          <div className="sl-tads">{ads.map((a: any) => <span key={a.id} className={"sl-tad " + (a.status === "ACTIVE" ? "on" : "off")} style={{ flex: Math.max(1, a.gasto) }} title={`${a.nome}: R$ ${a.gasto?.toFixed?.(2)} · ${a.conversas} conv.`}>{a.status === "ACTIVE" ? "Ativo · " : "Pausado · "}{String(a.nome).slice(0, 18)}</span>)}</div>
          {(t.log || []).slice(-1).map((l: any, i: number) => <small key={i} className="sl-tlog">{l.txt}</small>)}</div>; })}
      {gerados.some(g => g.status === "gerando") && <div className="sl-gerando">{gerados.filter(g => g.status === "gerando").map(g => <span key={g.id}><IcA n={g.tipo === "video" ? "video" : g.tipo === "audio" ? "mic" : "imagem"} s={14} /> {g.agente_id || "manual"} gerando #{g.id}</span>)}</div>}
      <details className="sl-camp"><summary>Ver todas as campanhas e iniciar testes</summary><Campanhas escuro /></details>
    </div>

    <div className="sala-baixo">
      <div className="sala-box">
        <div className="sala-sec">PRÓXIMOS PASSOS</div>
        {passos.exec.map(t => <div key={t.id} className="sl-passo exec" onClick={() => setSel(t.agente_id)}><span className="sl-pt">AGORA</span><span><b>{ag(t.agente_id)?.nome.split(" (")[0]}</b> · #{t.id} {t.titulo}</span></div>)}
        {passos.prontas.map((t, i) => <div key={t.id} className="sl-passo" onClick={() => setSel(t.agente_id)}><span className="sl-pt">≈ {previsao(i + passos.exec.length)}</span><span><b>{ag(t.agente_id)?.nome.split(" (")[0]}</b> · #{t.id} {t.titulo}</span></div>)}
        {passos.bloq.map(t => <div key={t.id} className="sl-passo bloq" onClick={() => setSel(t.agente_id)}><span className="sl-pt">ESPERA</span><span><b>{ag(t.agente_id)?.nome.split(" (")[0]}</b> · #{t.id} {t.titulo} <em>depois de {bloqueiosDe(t).map(d => "#" + d.id).join(", ")}</em></span></div>)}
        {aguardando.map(t => <div key={t.id} className="sl-passo voce" onClick={() => setSel("aprovacao")}><span className="sl-pt">VOCÊ</span><span>aprovar #{t.id} {t.titulo}</span></div>)}
        {aprovadasMidia.map(t => <div key={t.id} className="sl-passo voce" onClick={() => setSel("midia")}><span className="sl-pt">VOCÊ</span><span>subir no Meta/Google: #{t.id} {t.titulo}</span></div>)}
        {!passos.exec.length && !passos.prontas.length && !passos.bloq.length && !aguardando.length && <div className="sl-vz">Fila vazia. O Diretor planeja de novo no primeiro ciclo de amanhã — ou dê uma direção na conversa com ele.</div>}
      </div>

      <div className="sala-box">
        <div className="sala-sec">DEPENDÊNCIAS</div>
        {cadeias.map((c, i) => <div key={i} className="sl-cad">
          {c.map((t, k) => { const st = FEITO.includes(t.status) ? "ok" : t.status === "trabalhando" ? "run" : t.status === "aguardando_aprovacao" ? "voce" : t.status === "pendente" && bloqueiosDe(t).length ? "bloq" : t.status === "erro" ? "err" : "fila";
            return <span key={t.id} className="sl-elo-w">{k > 0 && <span className="sl-seta">→</span>}
              <span className={"sl-elo " + st} title={t.titulo} onClick={() => setSel(t.agente_id)}>#{t.id}<small>{st === "ok" ? "feito" : st === "run" ? "rodando" : st === "voce" ? "com você" : st === "bloq" ? "bloqueada" : st === "err" ? "erro" : "na fila"}</small></span></span>; })}
        </div>)}
        {!cadeias.length && <div className="sl-vz">Nenhuma cadeia ativa. Quando uma tarefa depende de outra (ex.: plano depois da análise, revisão depois da peça), ela aparece aqui.</div>}
      </div>

      <div className="sala-box">
        <div className="sala-sec">TRANSCRIÇÃO</div>
        {feed.map((f, i) => <div key={i} className="sl-feed"><small>{quando(f.em)}</small><span><b>{f.quem}</b> {f.txt}</span></div>)}
        {ciclos.slice(0, 2).map(c => <div key={"c" + c.id} className={"sl-feed sis" + (c.erro ? " err" : "")}><small>{quando(c.em)}</small><span>{c.tipo === "plano" ? "Diretor planejou o dia" : c.erro ? "Falha: " + c.erro.slice(0, 120) : (c.resumo || "").split("\n")[0].slice(0, 120)}</span></div>)}
      </div>
    </div>

    {sel && <div className="sala-gaveta">
      <button className="sala-x" onClick={() => setSel(null)}><IcA n="fechar" s={18} /></button>
      {selAg ? <>
        <div className="sl-gh"><span className="sl-tav g"><IcAg id={selAg.id} s={24} /></span><div><b>{selAg.nome}</b><small>{selAg.missao}</small></div></div>
        <div className="sl-gt">
          {tarefas.filter(t => t.agente_id === selAg.id).slice(0, 8).map(t => <CartaoTarefa key={t.id} t={t} ag={selAg} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
        </div>
        <Conversa agente={selAg} aoFim={carregar} />
      </> : sel === "aprovacao" || sel === "lucas" ? <>
        <div className="sl-gh"><span className="sl-tav g"><IcA n="aprovacao" s={24} /></span><div><b>Suas decisões</b><small>Peças revisadas e programações esperando o seu OK. Nada vai para o Meta/Google sem você.</small></div></div>
        <div className="sl-gt">
          <GaleriaAprovar />
          {[...aguardando, ...aprovadasMidia].map(t => <CartaoTarefa key={t.id} t={t} ag={ag(t.agente_id)} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
          {!aguardando.length && !aprovadasMidia.length && <div className="sl-vz">Nada esperando você agora.</div>}
        </div>
        {ag("diretor") && <Conversa agente={ag("diretor")!} aoFim={carregar} />}
      </> : null}
    </div>}
  </div>;
}
