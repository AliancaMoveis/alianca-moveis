// 🎛️ PAINEL DO ORQUESTRADOR — o controle completo da equipe de agentes dos anúncios, num visual moderno (escuro, vidro).
// Tudo vem das tabelas orq_* (as mesmas das outras telas) e atualiza sozinho. Uma tela só: menu à esquerda, painel que preenche a janela.
// Abas: Visão geral, Equipe, Tarefas, Aprovações, Verba e testes, Galeria, Atividade, Ajustes.
import { useEffect, useMemo, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { api, quando, Conversa, CartaoTarefa, type Agente, type Tarefa } from "./Orquestrador";
import Campanhas, { useTestes } from "../comp/Campanhas";
import Orientacoes from "../comp/Orientacoes";
import Renderizador from "../comp/Renderizador";
import { useUrls, CartaoArquivo } from "./Galeria";

const POS: Record<string, [number, number]> = {
  lucas: [80, 235], diretor: [235, 235], analista: [420, 75], estrategista: [420, 235], copy: [605, 75], imagem: [605, 190], video: [605, 305],
  revisor: [790, 190], aprovacao: [945, 120], midia: [945, 270],
};
const NOME: Record<string, string> = { lucas: "Você", diretor: "Diretor", analista: "Analista", estrategista: "Estrategista", copy: "Copywriter", imagem: "Designer", video: "Vídeo", revisor: "Revisor", aprovacao: "Sua aprovação", midia: "Gestor de mídia" };
const ICO: Record<string, string> = { lucas: "👤", diretor: "🧭", analista: "📊", estrategista: "♟️", copy: "✍️", imagem: "🎨", video: "🎬", revisor: "🔎", aprovacao: "🛂", midia: "📡" };
const CRIATIVOS = ["copy", "imagem", "video"];
const ATIVO = ["pendente", "trabalhando", "revisao"];
const FEITO = ["concluida", "aprovada"];
const ABAS: [string, string, string][] = [
  ["geral", "▦", "Visão geral"], ["equipe", "👥", "Equipe"], ["tarefas", "☑", "Tarefas"], ["aprov", "✔", "Aprovações"],
  ["verba", "◎", "Verba e testes"], ["galeria", "▣", "Galeria"], ["atividade", "∿", "Atividade"], ["ajustes", "⚙", "Ajustes"],
];

const curva = (a: [number, number], b: [number, number]) => { const mx = (a[0] + b[0]) / 2; return `M${a[0] + 62},${a[1]} C${mx},${a[1]} ${mx},${b[1]} ${b[0] - 62},${b[1]}`; };
function proximoCiclo(agora: Date) {
  const d = new Date(agora); d.setSeconds(0, 0);
  for (let i = 0; i < 24 * 60; i++) { d.setMinutes(d.getMinutes() + (i === 0 ? 0 : 1)); const h = d.getHours(), m = d.getMinutes(); if (d > agora && m % 10 === 9 && h >= 8 && h < 20) return d; }
  return null;
}
const dia = (d: Date) => d.toISOString().slice(0, 10);
const pct = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export default function PainelOrquestrador() {
  const { R, toast } = useApp() as any;
  const [aba, setAba] = useState("geral");
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [ciclos, setCiclos] = useState<any[]>([]);
  const [cfg, setCfg] = useState<any>(null);
  const [arqs, setArqs] = useState<any[]>([]);
  const [recs, setRecs] = useState<any[]>([]);
  const [dirs, setDirs] = useState<any[]>([]);
  const [camp, setCamp] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);
  const [agora, setAgora] = useState(new Date());
  const [rodando, setRodando] = useState(false);
  const [dias, setDias] = useState(14);
  const [ordem, setOrdem] = useState(""); const [enviando, setEnviando] = useState(false); const [resposta, setResposta] = useState("");
  const [filtro, setFiltro] = useState("abertas");
  const { testes } = useTestes();

  async function carregar() {
    const [a, t, cy, c, ar, rc, dr] = await Promise.all([
      sb.from("orq_agentes").select("*").eq("ativo", true).order("ordem"),
      sb.from("orq_tarefas").select("*").order("id", { ascending: false }).limit(300),
      sb.from("orq_ciclos").select("*").order("id", { ascending: false }).limit(200),
      sb.from("orq_config").select("*").maybeSingle(),
      sb.from("orq_arquivos").select("id,tipo,status,agente_id,tarefa_id,nome,path,origem,criado_em,erro,pasta,mime,prompt,obs,tamanho,atualizado_em,pessoa_id,modelo,runway_task,criado_por_nome,fonte_path").eq("origem", "ia").order("id", { ascending: false }).limit(300),
      sb.from("orq_recomendacoes").select("*").order("id", { ascending: false }).limit(30),
      sb.from("orq_diretrizes").select("*").eq("ativa", true).order("criado_em"),
    ]);
    const e = a.error || t.error; if (e) { setErro(e.message); return; }
    setErro(""); setAgentes((a.data || []) as any); setTarefas((t.data || []) as any); setCiclos(cy.data || []); setCfg(c.data);
    setArqs(ar.data || []); setRecs(rc.data || []); setDirs(dr.data || []);
  }
  async function carregarCamp() {
    try {
      const { data } = await sb.auth.getSession();
      const r = await fetch("/api/plataformas?acao=campanhas", { headers: { Authorization: "Bearer " + (data.session?.access_token || "") } });
      if (r.ok) setCamp(await r.json()); else setCamp([]);
    } catch { setCamp([]); }
  }
  useEffect(() => {
    carregar(); carregarCamp();
    const iv = setInterval(carregar, 8000), ic = setInterval(carregarCamp, 180000), rl = setInterval(() => setAgora(new Date()), 1000);
    const h = document.documentElement, o = h.style.overflow; h.style.overflow = "hidden"; window.scrollTo(0, 0);
    return () => { clearInterval(iv); clearInterval(ic); clearInterval(rl); h.style.overflow = o; };
  }, []);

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
  const ag = (id: string) => agentes.find(a => a.id === id);
  const aguardando = tarefas.filter(t => t.status === "aguardando_aprovacao");
  const aprovadasMidia = tarefas.filter(t => t.status === "aprovada" && t.agente_id === "midia");
  const pecasProntas = arqs.filter(a => a.status === "pronto");
  const temAtivo = (id: string) => tarefas.some(t => t.agente_id === id && ATIVO.includes(t.status));
  const revisandoDe = (orig: string) => tarefas.some(t => t.agente_id === "revisor" && ATIVO.includes(t.status) && t.pai_id && porId[t.pai_id]?.agente_id === orig);
  const arestas = [
    { de: "lucas", para: "diretor", ativo: true },
    ...["analista", "estrategista"].map(x => ({ de: "diretor", para: x, ativo: temAtivo(x) })),
    ...CRIATIVOS.map(x => ({ de: "estrategista", para: x, ativo: tarefas.some(t => t.agente_id === x && ATIVO.includes(t.status)) })),
    { de: "analista", para: "estrategista", ativo: tarefas.some(t => t.agente_id === "estrategista" && ATIVO.includes(t.status) && (t.depende_de || []).some(d => porId[d]?.agente_id === "analista")) },
    ...CRIATIVOS.map(x => ({ de: x, para: "revisor", ativo: revisandoDe(x) })),
    { de: "revisor", para: "aprovacao", ativo: aguardando.length > 0 },
    { de: "aprovacao", para: "midia", ativo: temAtivo("midia") },
  ];

  // ---- números ----
  const hojeStr = dia(agora);
  const geradasHoje = arqs.filter(a => dia(new Date(a.criado_em)) === hojeStr).length;
  const limite = cfg?.limite_geracoes_dia || 30;
  const abertas = tarefas.filter(t => ATIVO.includes(t.status)).length;
  const novasHoje = tarefas.filter(t => dia(new Date(t.criado_em)) === hojeStr).length;
  const trabalhando = agentes.filter(a => estadoAg(a.id) === "trabalhando").length;
  const maisAntigaAprov = aguardando.reduce((m, t) => Math.max(m, (+agora - +new Date(t.atualizado_em)) / 36e5), 0);
  const serie = useMemo(() => {
    const out: { d: string; conc: number; pec: number; err: number }[] = [];
    for (let i = dias - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5); out.push({ d: dia(d), conc: 0, pec: 0, err: 0 }); }
    const ix = (iso: string) => out.findIndex(o => o.d === dia(new Date(iso)));
    tarefas.filter(t => FEITO.includes(t.status)).forEach(t => { const i = ix(t.atualizado_em); if (i >= 0) out[i].conc++; });
    arqs.forEach(a => { const i = ix(a.criado_em); if (i >= 0) out[i].pec++; });
    ciclos.filter(c => c.erro).forEach(c => { const i = ix(c.em); if (i >= 0) out[i].err++; });
    return out;
  }, [tarefas, arqs, ciclos, dias]);
  const saude = useMemo(() => {
    const cs = ciclos.slice(0, 40);
    const okC = cs.length ? 100 * (1 - cs.filter(c => c.erro).length / cs.length) : 100;
    const fim = tarefas.filter(t => FEITO.includes(t.status)).length, ruins = tarefas.filter(t => t.status === "rejeitada" || t.status === "erro").length;
    const taxa = fim + ruins ? 100 * fim / (fim + ruins) : 100;
    const velhas = tarefas.filter(t => ATIVO.includes(t.status) && +agora - +new Date(t.atualizado_em) > 864e5).length;
    const fila = abertas ? 100 * (1 - velhas / abertas) : 100;
    return { geral: pct((okC + taxa + fila) / 3), okC: pct(okC), taxa: pct(taxa), fila: pct(fila), cota: pct(100 * geradasHoje / limite) };
  }, [ciclos, tarefas, agora, abertas, geradasHoje, limite]);
  const alertas = useMemo(() => {
    const l: { k: "red" | "amb" | "cia" | "vio"; t: string; em: string }[] = [];
    ciclos.filter(c => c.erro).slice(0, 3).forEach(c => l.push({ k: "red", t: "Ciclo falhou: " + String(c.erro).slice(0, 90), em: c.em }));
    aguardando.slice(0, 3).forEach(t => l.push({ k: "amb", t: `#${t.id} ${t.titulo} espera a sua aprovação`, em: t.atualizado_em }));
    arqs.filter(a => a.status === "erro").slice(0, 2).forEach(a => l.push({ k: "red", t: `Peça #${a.id} (${a.tipo}) falhou: ${String(a.erro || "").slice(0, 70)}`, em: a.atualizado_em || a.criado_em }));
    testes.filter(t => t.status === "rodando" && Number(t.gasto) / Number(t.verba_total) > 0.8).forEach(t => l.push({ k: "cia", t: `Teste "${t.nome}" já usou ${Math.round(100 * Number(t.gasto) / Number(t.verba_total))}% da verba`, em: t.ultimo_check || t.criado_em }));
    recs.filter(r => r.status === "nova").slice(0, 2).forEach(r => l.push({ k: "vio", t: `${r.titulo}`, em: r.criado_em }));
    tarefas.filter(t => t.status === "pendente" && bloqueiosDe(t).length && +agora - +new Date(t.atualizado_em) > 864e5).slice(0, 1).forEach(t => l.push({ k: "amb", t: `#${t.id} parada há mais de 1 dia esperando outra tarefa`, em: t.atualizado_em }));
    if (cfg?.ativo && cfg.ultimo_passo && agora.getHours() >= 8 && agora.getHours() < 20 && +agora - +new Date(cfg.ultimo_passo) > 40 * 60e3) l.push({ k: "red", t: "A rotina não roda há mais de 40 minutos", em: cfg.ultimo_passo });
    return l.sort((a, b) => +new Date(b.em) - +new Date(a.em)).slice(0, 8);
  }, [ciclos, aguardando, arqs, testes, recs, tarefas, cfg, agora]);
  const porAgente = useMemo(() => agentes.map(a => {
    const ts = tarefas.filter(t => t.agente_id === a.id);
    const feitas = ts.filter(t => FEITO.includes(t.status)), apr = ts.filter(t => t.status === "aprovada").length, rej = ts.filter(t => t.status === "rejeitada").length;
    const min = feitas.length ? feitas.reduce((s, t) => s + (+new Date(t.atualizado_em) - +new Date(t.criado_em)) / 6e4, 0) / feitas.length : null;
    return { a, total: ts.length, feitas: feitas.length, aprov: apr + rej ? pct(100 * apr / (apr + rej)) : null, min, st: estadoAg(a.id), n: contagem(a.id) };
  }), [agentes, tarefas]);
  const prox = proximoCiclo(agora);
  const falta = prox ? Math.max(0, Math.round((+prox - +agora) / 1000)) : null;
  const mm = falta != null ? `${String(Math.floor(falta / 60)).padStart(2, "0")}:${String(falta % 60).padStart(2, "0")}` : "--:--";
  const gasto7 = (camp || []).reduce((s, c) => s + (c.gasto_7d || 0), 0), conv7 = (camp || []).reduce((s, c) => s + (c.conversas_7d || 0), 0);
  const noAr = (camp || []).filter(c => c.status === "ACTIVE").length;

  async function rodar(acao: "passo" | "replanejar") {
    setRodando(true);
    try { const r = await api({ acao }); toast(r.feito === "plano" ? "O Diretor planejou o trabalho." : r.feito === "execucao" ? "A equipe entregou " + (r.log || []).length + " tarefa(s)." : "Nada pronto para rodar agora."); }
    catch (e: any) { toast(e.message); }
    setRodando(false); carregar();
  }
  async function ligar(v: boolean) { const { error } = await sb.rpc("orq_ligar", { p_ativo: v }); if (error) toast(error.message); else { toast(v ? "Equipe ligada: trabalha sozinha a cada 10 minutos (8h às 20h)." : "Equipe pausada."); carregar(); } }
  async function decidir(id: number, decisao: string, obs?: string) {
    const { error } = await sb.rpc("orq_decidir", { p_id: id, p_decisao: decisao, p_obs: obs || null });
    if (error) toast(error.message); else { toast("Registrado."); carregar(); }
  }
  async function darOrdem() {
    const m = ordem.trim(); if (!m) return; setEnviando(true); setResposta("");
    try { const r = await api({ acao: "chat", agente: "diretor", mensagem: m }); setResposta(r.texto || "Ordem recebida."); setOrdem(""); carregar(); }
    catch (e: any) { setResposta("⚠ " + e.message); }
    setEnviando(false);
  }
  async function salvarLimite(v: number) {
    const { error } = await sb.from("orq_config").update({ limite_geracoes_dia: v }).eq("id", cfg.id);
    if (error) toast("Não consegui salvar: " + error.message); else { toast("Limite salvo."); carregar(); }
  }

  if (erro) return <div className="po"><div className="po-vz">Não consegui abrir o painel: {erro}</div><Estilo /></div>;
  if (!cfg) return <div className="po"><div className="po-vz">Conectando ao Orquestrador…</div><Estilo /></div>;

  const selAg = sel && ag(sel) ? ag(sel)! : null;
  const verAprov = aguardando.length + pecasProntas.length + aprovadasMidia.length;

  // ---------- gráfico de linhas ----------
  const Grafico = () => {
    const W = 640, H = 190, pL = 28, pB = 20, pT = 8, pR = 8;
    const max = Math.max(4, ...serie.map(s => Math.max(s.conc, s.pec, s.err)));
    const x = (i: number) => pL + (i * (W - pL - pR)) / Math.max(1, serie.length - 1), y = (v: number) => pT + (H - pT - pB) * (1 - v / max);
    const sm = (k: "conc" | "pec" | "err") => serie.map((s, i) => [x(i), y(s[k])] as [number, number]).reduce((p, c, i, a) => {
      if (!i) return `M${c[0]},${c[1]}`; const q = a[i - 1], mx = (q[0] + c[0]) / 2; return p + ` C${mx},${q[1]} ${mx},${c[1]} ${c[0]},${c[1]}`;
    }, "");
    const area = sm("conc") + ` L${x(serie.length - 1)},${H - pB} L${x(0)},${H - pB} Z`;
    return <svg viewBox={`0 0 ${W} ${H}`} className="po-graf" role="img" aria-label="Tarefas concluídas, peças geradas e ciclos com erro por dia">
      <defs><linearGradient id="pgf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8b5cf6" stopOpacity=".35" /><stop offset="1" stopColor="#8b5cf6" stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2, 3].map(i => { const v = Math.round(max * i / 3); return <g key={i}><line x1={pL} x2={W - pR} y1={y(v)} y2={y(v)} className="po-gl" /><text x={pL - 6} y={y(v) + 4} className="po-gt" textAnchor="end">{v}</text></g>; })}
      {serie.map((s, i) => (i % Math.ceil(serie.length / 7) === 0) && <text key={s.d} x={x(i)} y={H - 4} className="po-gt" textAnchor="middle">{s.d.slice(8)}/{s.d.slice(5, 7)}</text>)}
      <path d={area} fill="url(#pgf)" />
      <path d={sm("pec")} className="po-ln c" /><path d={sm("conc")} className="po-ln v" /><path d={sm("err")} className="po-ln r" />
      {serie.map((s, i) => <circle key={i} cx={x(i)} cy={y(s.conc)} r={2.6} className="po-pt"><title>{`${s.d.slice(8)}/${s.d.slice(5, 7)}: ${s.conc} concluídas · ${s.pec} peças · ${s.err} erros`}</title></circle>)}
    </svg>;
  };

  // ---------- rede dos agentes ----------
  const Rede = () => <svg viewBox="0 0 1030 380" className="po-rede" role="img" aria-label="Fluxo de trabalho entre os agentes">
    <defs>
      <linearGradient id="prg" x1="0" x2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset="1" stopColor="#22d3ee" /></linearGradient>
      <filter id="prb"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
    </defs>
    {[[80, "ENTRADA"], [235, "COMANDO"], [420, "INTELIGÊNCIA"], [605, "CRIAÇÃO"], [790, "QUALIDADE"], [945, "SAÍDA"]].map(([cx, t]) => <text key={t as string} x={cx as number} y={16} className="po-col" textAnchor="middle">{t}</text>)}
    {arestas.map((e, i) => { const d = curva(POS[e.de], POS[e.para]); return <g key={i}>
      <path d={d} className={"po-ar" + (e.ativo ? " on" : "")} />
      {e.ativo && <><circle r={3.5} className="po-part" filter="url(#prb)"><animateMotion dur={`${2 + (i % 3) * 0.5}s`} repeatCount="indefinite" path={d} /></circle>
        <circle r={2.5} className="po-part b" filter="url(#prb)"><animateMotion dur={`${2 + (i % 3) * 0.5}s`} begin="1s" repeatCount="indefinite" path={d} /></circle></>}
    </g>; })}
    {Object.keys(POS).map(id => {
      const [x, y] = POS[id]; const isAp = id === "aprovacao", isL = id === "lucas";
      const st = isL || isAp ? (isAp && aguardando.length ? "alerta" : "parado") : estadoAg(id);
      const t = !isL && !isAp ? atual(id) : null, n = isAp ? aguardando.length : isL ? 0 : contagem(id);
      const sub = isL ? "dá a direção" : isAp ? (n ? `${n} esperando` : "nada pendente") : st === "trabalhando" ? "▶ " + (t?.titulo || "").slice(0, 20) : st === "fila" ? `${n} na fila` : st === "bloqueado" ? "⛓ aguardando" : "livre";
      return <g key={id} transform={`translate(${x - 62},${y - 29})`} className={"po-no " + st + (sel === id ? " sel" : "")} onClick={() => setSel(id === "lucas" ? "diretor" : id === "aprovacao" ? "aprovacao" : id)} style={{ cursor: "pointer" }}>
        <rect width={124} height={58} rx={12} className="po-card" />
        {st === "trabalhando" && <rect width={124} height={58} rx={12} className="po-pulso" />}
        <text x={20} y={36} className="po-emo">{ICO[id]}</text>
        <text x={40} y={26} className="po-nm">{NOME[id]}</text>
        <text x={40} y={43} className="po-sub">{sub}</text>
        {n > 0 && <g transform="translate(116,0)"><circle r={10} className={"po-bdg" + (isAp ? " al" : "")} /><text className="po-bdgt" y={4} textAnchor="middle">{n}</text></g>}
      </g>;
    })}
    <g transform="translate(1030,0)" />
  </svg>;

  // ---------- telas ----------
  const Geral = () => <div className="po-geral">
    <div className="po-kpis">
      <div className="po-k"><i style={{ background: "#2d2478" }}>🤖</i><span><small>Agentes ativos</small><b>{agentes.length}</b><em>{trabalhando} trabalhando agora</em></span></div>
      <div className="po-k"><i style={{ background: "#173a63" }}>☑</i><span><small>Tarefas abertas</small><b>{abertas}</b><em>{novasHoje} criadas hoje</em></span></div>
      <div className={"po-k" + (verAprov ? " alerta" : "")}><i style={{ background: "#5a3a0a" }}>✋</i><span><small>Esperando você</small><b>{verAprov}</b><em>{maisAntigaAprov > 2 ? "a mais antiga há " + Math.round(maisAntigaAprov) + " h" : "tarefas, peças e programações"}</em></span></div>
      <div className="po-k"><i style={{ background: "#0e4a52" }}>🖼️</i><span><small>Peças geradas hoje</small><b>{geradasHoje}<u> / {limite}</u></b><em>{pct(100 * geradasHoje / limite)}% do limite diário</em></span></div>
      <div className="po-k"><i style={{ background: "#14452e" }}>💰</i><span><small>Meta · 7 dias</small><b>{camp == null ? "…" : camp.length ? gasto7.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "—"}</b><em>{camp && camp.length ? `${Math.round(conv7)} conversas · ${noAr} no ar` : "sem leitura do Meta agora"}</em></span></div>
    </div>
    <div className="po-ordem">
      <span>🧭</span>
      <input value={ordem} placeholder="Dê uma ordem ao Diretor. Ex.: 3 artes de cozinha planejada para stories com a condição de Natal." onChange={e => setOrdem(e.target.value)} onKeyDown={e => { if (e.key === "Enter") darOrdem(); }} />
      <button className="po-bt" disabled={enviando || !ordem.trim()} onClick={darOrdem}>{enviando ? "Planejando…" : "Enviar ordem"}</button>
    </div>
    {resposta && <div className="po-resp"><b>🧭 Diretor:</b> {resposta}<button onClick={() => setResposta("")}>✕</button></div>}
    <div className="po-lin">
      <div className="po-pn rede"><div className="po-ph"><h3>Fluxo da equipe</h3><small>Trabalho passando entre os agentes, ao vivo. Clique para abrir.</small></div><Rede /></div>
      <div className="po-pn saude">
        <div className="po-ph"><h3>Saúde da operação</h3><small>Ciclos, conclusão e fila</small></div>
        <div className="po-don">
          <svg viewBox="0 0 120 120" role="img" aria-label={`Saúde geral ${saude.geral}%`}><circle cx="60" cy="60" r="48" className="po-dtr" /><circle cx="60" cy="60" r="48" className="po-dpr" strokeDasharray={`${3.017 * saude.geral} 400`} transform="rotate(-90 60 60)" /><text x="60" y="58" textAnchor="middle" className="po-dn">{saude.geral}%</text><text x="60" y="76" textAnchor="middle" className="po-dl">saúde geral</text></svg>
          <div className="po-leg">
            {[["Ciclos sem erro", saude.okC], ["Tarefas concluídas", saude.taxa], ["Fila em dia", saude.fila], ["Cota de peças usada", saude.cota]].map(([t, v]) => <div key={t as string}><span>{t}</span><b>{v}%</b><i><s style={{ width: v + "%" }} /></i></div>)}
          </div>
        </div>
      </div>
    </div>
    <div className="po-lin b">
      <div className="po-pn graf">
        <div className="po-ph"><div><h3>Desempenho</h3><small>Tarefas concluídas, peças geradas e ciclos com erro por dia</small></div>
          <div className="po-sw"><span><i className="v" />Concluídas {serie.reduce((s, x) => s + x.conc, 0)}</span><span><i className="c" />Peças {serie.reduce((s, x) => s + x.pec, 0)}</span><span><i className="r" />Erros {serie.reduce((s, x) => s + x.err, 0)}</span>
            <select value={dias} onChange={e => setDias(Number(e.target.value))}><option value={7}>7 dias</option><option value={14}>14 dias</option><option value={30}>30 dias</option></select></div></div>
        <Grafico />
      </div>
      <div className="po-pn alert">
        <div className="po-ph"><h3>Alertas recentes</h3><small>O que merece atenção</small></div>
        <div className="po-al">{alertas.length ? alertas.map((a, i) => <div key={i} className={"po-a " + a.k}><i>{a.k === "red" ? "⛔" : a.k === "amb" ? "⚠" : a.k === "cia" ? "◎" : "✦"}</i><span>{a.t}<small>{quando(a.em)}</small></span></div>) : <div className="po-vz">Tudo em ordem. Nenhum alerta agora.</div>}</div>
      </div>
    </div>
    <div className="po-pn tab">
      <div className="po-ph"><h3>Desempenho por agente</h3><small>Clique numa linha para abrir o agente</small></div>
      <div className="po-tb">
        <div className="po-tr h"><span>Agente</span><span>Na fila</span><span>Concluídas</span><span>Aprovação</span><span>Tempo médio</span><span>Estado</span></div>
        {porAgente.map(p => <div key={p.a.id} className="po-tr" onClick={() => setSel(p.a.id)}><span><i>{p.a.emoji}</i> {p.a.nome.split(" (")[0]}</span><span>{p.n}</span><span>{p.feitas}</span><span>{p.aprov == null ? "—" : p.aprov + "%"}</span><span>{p.min == null ? "—" : p.min < 1 ? "<1 min" : Math.round(p.min) + " min"}</span>
          <span><em className={"po-st " + p.st}>{p.st === "trabalhando" ? "trabalhando" : p.st === "fila" ? "na fila" : p.st === "bloqueado" ? "bloqueado" : "livre"}</em></span></div>)}
      </div>
    </div>
  </div>;

  const Equipe = () => <div className="po-eq">{agentes.map(a => { const st = estadoAg(a.id), t = atual(a.id); const p = porAgente.find(x => x.a.id === a.id);
    return <button key={a.id} className={"po-ag " + st} onClick={() => setSel(a.id)}>
      <span className="po-agh"><i>{a.emoji}</i><b>{a.nome.split(" (")[0]}</b><em className={"po-st " + st}>{st === "trabalhando" ? "trabalhando" : st === "fila" ? "na fila" : st === "bloqueado" ? "bloqueado" : "livre"}</em></span>
      <small>{a.papel}</small>
      <span className="po-agt">{st === "trabalhando" || st === "fila" ? (t?.titulo || "") : a.ultima_acao || "Sem atividade recente"}</span>
      <span className="po-agn"><b>{p?.n ?? 0}</b> na fila · <b>{p?.feitas ?? 0}</b> feitas · <b>{p?.aprov == null ? "—" : p.aprov + "%"}</b> aprovação</span>
    </button>; })}</div>;

  const lista = tarefas.filter(t => filtro === "abertas" ? ATIVO.includes(t.status) || t.status === "aguardando_aprovacao" : filtro === "feitas" ? FEITO.includes(t.status) : filtro === "rejeitadas" ? t.status === "rejeitada" : true).slice(0, 60);
  const Tarefas = () => <div className="po-sc">
    <div className="po-fil">{[["abertas", "Em andamento"], ["feitas", "Concluídas"], ["rejeitadas", "Rejeitadas"], ["todas", "Todas"]].map(([k, t]) => <button key={k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{t}</button>)}</div>
    {lista.map(t => <CartaoTarefa key={t.id} t={t} ag={ag(t.agente_id)} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
    {!lista.length && <div className="po-vz">Nenhuma tarefa aqui.</div>}
  </div>;

  const Aprovacoes = () => <div className="po-sc">
    <div className="po-sec">Peças prontas para o seu OK</div>
    <ArquivosGrade lista={pecasProntas.slice(0, 24)} aoMudar={carregar} />
    <div className="po-sec">Tarefas esperando você</div>
    {[...aguardando, ...aprovadasMidia].map(t => <CartaoTarefa key={t.id} t={t} ag={ag(t.agente_id)} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
    {!aguardando.length && !aprovadasMidia.length && !pecasProntas.length && <div className="po-vz">Nada esperando você agora. 🎉</div>}
    {recs.filter(r => r.status === "nova").length > 0 && <><div className="po-sec">Recomendações dos agentes</div>
      {recs.filter(r => r.status === "nova").map(r => <div key={r.id} className="po-rec"><b>{ag(r.agente_id)?.emoji} {r.titulo}</b><small>{r.motivo}</small></div>)}</>}
  </div>;

  const Verba = () => <div className="po-sc"><Campanhas escuro /></div>;
  const Galeria = () => <div className="po-sc">
    <Renderizador aoTerminar={carregar} />
    <div className="po-sec">Gerações da IA · {geradasHoje} hoje de {limite}</div>
    <ArquivosGrade lista={arqs.slice(0, 60)} aoMudar={carregar} />
    {!arqs.length && <div className="po-vz">Ainda não há peças geradas.</div>}
  </div>;
  const feed = useMemo(() => tarefas.slice().sort((a, b) => +new Date(b.atualizado_em) - +new Date(a.atualizado_em)).slice(0, 40).map(t => {
    const a = ag(t.agente_id); const verbo = t.status === "trabalhando" ? "está trabalhando em" : t.status === "pendente" ? "recebeu" : t.status === "revisao" ? "entregou para revisão" : t.status === "aguardando_aprovacao" ? "deixou para você aprovar" : t.status === "aprovada" ? "teve aprovado" : t.status === "rejeitada" ? "teve rejeitado" : "concluiu";
    return { em: t.atualizado_em, quem: a?.nome.split(" (")[0] || t.agente_id, emoji: a?.emoji || "•", txt: `${verbo} #${t.id} ${t.titulo}` };
  }), [tarefas, agentes]);
  const Atividade = () => <div className="po-sc po-2c">
    <div><div className="po-sec">Transcrição da equipe</div>{feed.map((f, i) => <div key={i} className="po-fd"><small>{quando(f.em)}</small><span>{f.emoji} <b>{f.quem}</b> {f.txt}</span></div>)}</div>
    <div><div className="po-sec">Rotina automática</div>{ciclos.slice(0, 40).map(c => <div key={c.id} className={"po-fd" + (c.erro ? " err" : "")}><small>{quando(c.em)}</small><span>⚙ {c.tipo === "plano" ? "Diretor planejou o dia" : c.tipo === "passo" ? "Passo da equipe" : c.tipo}{c.erro ? " — falhou: " + String(c.erro).slice(0, 120) : c.resumo ? " — " + String(c.resumo).slice(0, 120) : ""}</span></div>)}</div>
  </div>;
  const Ajustes = () => <div className="po-sc">
    <div className="po-cx"><div><b>{cfg.ativo ? "Equipe trabalhando sozinha" : "Equipe pausada"}</b><small>{cfg.ativo ? "Roda a cada 10 minutos, das 8h às 20h. Último passo: " + quando(cfg.ultimo_passo) : "Nada roda sozinho até você ligar."}</small></div>
      <button className="po-bt" onClick={() => ligar(!cfg.ativo)}>{cfg.ativo ? "⏸ Pausar equipe" : "⏵ Ligar equipe"}</button></div>
    <div className="po-cx"><div><b>Limite diário de peças geradas por IA</b><small>Trava de custo: o Designer e o Vídeo param ao chegar nele. Hoje: {geradasHoje} de {limite}.</small></div>
      <input type="number" min={1} max={500} defaultValue={limite} className="po-num" onBlur={e => { const v = Number(e.target.value); if (v > 0 && v !== limite) salvarLimite(v); }} /></div>
    <div className="po-cx"><div><b>Diretrizes ativas</b><small>{dirs.length ? dirs.map((d: any) => "• " + d.texto).join("  ") : "Nenhuma diretriz ativa. Dê a direção pelo campo de ordem na visão geral."}</small></div></div>
    <Orientacoes escuro max={6} />
  </div>;

  const corpo = aba === "geral" ? Geral() : aba === "equipe" ? Equipe() : aba === "tarefas" ? Tarefas() : aba === "aprov" ? Aprovacoes() : aba === "verba" ? Verba() : aba === "galeria" ? Galeria() : aba === "atividade" ? Atividade() : Ajustes();

  return <div className="po">
    <Estilo />
    <aside className="po-side">
      <div className="po-brand"><i>🧭</i><span><b>Orquestrador</b><small>Anúncios · Aliança</small></span></div>
      <nav>{ABAS.map(([k, ic, t]) => <button key={k} className={aba === k ? "on" : ""} onClick={() => setAba(k)}><i>{ic}</i>{t}{k === "aprov" && verAprov > 0 && <b>{verAprov}</b>}</button>)}</nav>
      <div className="po-me"><i>{(R.me()?.nome || "?").charAt(0).toUpperCase()}</i><span><b>{(R.me()?.nome || "").split(" ")[0]}</b><small>direção dos anúncios</small></span></div>
      <div className="po-sys"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="48" className="po-dtr" /><circle cx="60" cy="60" r="48" className="po-dpr" strokeDasharray={`${3.017 * saude.geral} 400`} transform="rotate(-90 60 60)" /><text x="60" y="68" textAnchor="middle" className="po-dn s">{saude.geral}%</text></svg><span><b>Status do sistema</b><small>{cfg.ativo ? "operando" : "pausado"}</small></span></div>
    </aside>
    <section className="po-main">
      <header className="po-top">
        <div><h2>{ABAS.find(a => a[0] === aba)![2] === "Visão geral" ? "Painel do Orquestrador" : ABAS.find(a => a[0] === aba)![2]}</h2><small>Visão em tempo real da sua equipe de agentes de anúncios</small></div>
        <div className="po-acoes">
          <span className={"po-live" + (cfg.ativo ? " on" : "")}>{cfg.ativo ? "● ao vivo" : "❚❚ pausada"}</span>
          <span className="po-chip">próximo ciclo <b>{cfg.ativo ? mm : "—"}</b></span>
          <button className="po-bt" disabled={rodando} onClick={() => rodar("passo")}>{rodando ? "Processando…" : "▶ Rodar agora"}</button>
          <button className="po-bt g" disabled={rodando} onClick={() => rodar("replanejar")}>↻ Replanejar o dia</button>
        </div>
      </header>
      <div className="po-corpo">{corpo}</div>
    </section>
    {selAg || sel === "aprovacao" ? <div className="po-gav">
      <button className="po-x" onClick={() => setSel(null)}>✕</button>
      {selAg ? <>
        <div className="po-gh"><i>{selAg.emoji}</i><div><b>{selAg.nome}</b><small>{selAg.missao}</small></div></div>
        <div className="po-gt">{tarefas.filter(t => t.agente_id === selAg.id).slice(0, 8).map(t => <CartaoTarefa key={t.id} t={t} ag={selAg} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}</div>
        <Conversa agente={selAg} aoFim={carregar} />
      </> : <>
        <div className="po-gh"><i>🛂</i><div><b>Suas decisões</b><small>Nada vai para o Meta/Google sem o seu OK.</small></div></div>
        <div className="po-gt">{[...aguardando, ...aprovadasMidia].map(t => <CartaoTarefa key={t.id} t={t} ag={ag(t.agente_id)} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}
          {!aguardando.length && !aprovadasMidia.length && <div className="po-vz">Nada esperando você agora.</div>}</div>
        {ag("diretor") && <Conversa agente={ag("diretor")!} aoFim={carregar} />}
      </>}
    </div> : null}
  </div>;
}

function ArquivosGrade({ lista, aoMudar }: { lista: any[]; aoMudar: () => void }) {
  const urls = useUrls(lista.map(a => a.path));
  return <div className="po-arqs">{lista.map(a => <CartaoArquivo key={a.id} a={a} url={a.path ? urls[a.path] : undefined} aoMudar={aoMudar} compacto />)}</div>;
}

function Estilo() { return <style>{CSS}</style>; }
const CSS = `
.po{--v:#8b5cf6;--c:#22d3ee;--ink:#e8e6ff;--mut:#9a96c8;--bd:rgba(139,120,255,.22);--gl:rgba(24,20,70,.72);
  --surface:#13113a;--surface-2:#1a174a;--line:rgba(139,120,255,.25);--line-soft:rgba(139,120,255,.14);--primary:#6d4df0;--primary-ink:#fff;--primary-soft:rgba(109,77,240,.2);--ink-soft:#b5b1e6;--ink-faint:#8f8bc4;--bg:#0a0920;
  position:relative;display:grid;grid-template-columns:224px minmax(0,1fr);height:calc(100dvh - 32px);min-height:560px;border-radius:18px;overflow:hidden;color:var(--ink);font-family:Inter,system-ui,sans-serif;font-size:13.5px;
  background:radial-gradient(1200px 600px at 78% -10%,#2a1b73 0%,transparent 60%),radial-gradient(900px 500px at 0% 100%,#0e2a5c 0%,transparent 55%),#080720;border:1px solid var(--bd)}
.po *{box-sizing:border-box}
.po button{font:inherit;color:inherit;cursor:pointer}
.po small{color:var(--mut);font-size:11.5px}
.po-vz{padding:24px;text-align:center;color:var(--mut)}
.po-side{display:flex;flex-direction:column;gap:12px;padding:16px 12px;border-right:1px solid var(--bd);background:rgba(10,8,36,.55);backdrop-filter:blur(10px);min-height:0}
.po-brand{display:flex;gap:10px;align-items:center;padding:4px 8px 10px} .po-brand i{font-style:normal;font-size:22px;width:38px;height:38px;display:grid;place-items:center;border-radius:11px;background:linear-gradient(135deg,#6d4df0,#22d3ee)} .po-brand b{display:block;font-size:15px}
.po-side nav{display:flex;flex-direction:column;gap:4px;flex:1;overflow:auto}
.po-side nav button{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:11px;border:1px solid transparent;background:transparent;color:#b5b1e6;text-align:left;font-size:13.5px}
.po-side nav button i{font-style:normal;width:20px;text-align:center;opacity:.9}
.po-side nav button:hover{background:rgba(139,120,255,.12)}
.po-side nav button.on{background:linear-gradient(90deg,#5b3fd6,#7c5cf0);color:#fff;box-shadow:0 6px 22px rgba(109,77,240,.45)}
.po-side nav button b{margin-left:auto;background:#f87171;color:#2b0a0a;border-radius:10px;padding:0 7px;font-size:11px}
.po-me,.po-sys{display:flex;gap:10px;align-items:center;padding:10px;border-radius:13px;background:var(--gl);border:1px solid var(--bd)}
.po-me i{font-style:normal;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:#3b2ea8;font-weight:600}
.po-me b,.po-sys b{display:block;font-size:13px}
.po-sys svg{width:46px;height:46px}
.po-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.po-top{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 20px 8px;flex-wrap:wrap}
.po-top h2{margin:0;font-size:21px;font-weight:600;letter-spacing:-.01em}
.po-acoes{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.po-live{font-size:12px;color:#fbbf24;font-weight:600} .po-live.on{color:#34d399}
.po-chip{font-size:12px;color:var(--mut);padding:6px 11px;border-radius:99px;border:1px solid var(--bd);background:var(--gl)} .po-chip b{color:#fff;font-family:ui-monospace,Menlo,monospace}
.po-bt{border:1px solid #7c5cf0;background:linear-gradient(135deg,#6d4df0,#8b5cf6);color:#fff;padding:8px 14px;border-radius:11px;font-weight:600;font-size:13px;box-shadow:0 6px 18px rgba(109,77,240,.4)}
.po-bt.g{background:var(--gl);border-color:var(--bd);box-shadow:none;color:var(--ink)} .po-bt:disabled{opacity:.55;cursor:default}
.po-corpo{flex:1;min-height:0;overflow:auto;padding:6px 20px 20px}
.po-geral{display:flex;flex-direction:column;gap:12px}
.po-pn{background:var(--gl);border:1px solid var(--bd);border-radius:16px;padding:14px;backdrop-filter:blur(8px);box-shadow:0 10px 36px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.05);min-width:0}
.po-ph{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;margin-bottom:8px} .po-ph h3{margin:0;font-size:14.5px;font-weight:600}
.po-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.po-k{display:flex;gap:12px;align-items:center;padding:14px;border-radius:16px;background:var(--gl);border:1px solid var(--bd);box-shadow:0 10px 36px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.05)}
.po-k.alerta{border-color:#fbbf24;box-shadow:0 0 0 1px #fbbf2455,0 10px 36px rgba(0,0,0,.3)}
.po-k i{font-style:normal;font-size:22px;width:46px;height:46px;border-radius:13px;display:grid;place-items:center;flex:none}
.po-k b{display:block;font-size:26px;font-weight:600;line-height:1.1;color:#fff} .po-k b u{text-decoration:none;font-size:15px;color:var(--mut);font-weight:500}
.po-k em{font-style:normal;font-size:11.5px;color:#34d399} .po-k.alerta em{color:#fbbf24}
.po-ordem{display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:14px;background:var(--gl);border:1px solid var(--bd)}
.po-ordem input{flex:1;min-width:0;background:rgba(0,0,0,.25);border:1px solid var(--bd);border-radius:10px;padding:10px 12px;color:var(--ink);font:inherit}
.po-resp{padding:10px 14px;border-radius:12px;background:rgba(91,63,214,.18);border:1px solid var(--bd);position:relative;padding-right:34px} .po-resp button{position:absolute;right:8px;top:6px;background:none;border:0;color:var(--mut)}
.po-lin{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:12px} .po-lin.b{grid-template-columns:minmax(0,1.75fr) minmax(0,1fr)}
.po-rede{width:100%;height:auto;max-height:340px;display:block}
.po-col{font:600 10px ui-monospace,Menlo,monospace;letter-spacing:.18em;fill:#6f6aa8}
.po-ar{fill:none;stroke:rgba(139,120,255,.28);stroke-width:1.4} .po-ar.on{stroke:url(#prg);stroke-width:2;opacity:.95}
.po-part{fill:#c4b5fd} .po-part.b{fill:#67e8f9}
.po-card{fill:rgba(28,24,84,.92);stroke:rgba(139,120,255,.4);stroke-width:1}
.po-no.trabalhando .po-card{stroke:#34d399} .po-no.alerta .po-card{stroke:#fbbf24} .po-no.fila .po-card{stroke:#22d3ee} .po-no.sel .po-card{stroke:#fff;stroke-width:1.6} .po-no:hover .po-card{fill:rgba(44,38,120,.95)}
.po-pulso{fill:none;stroke:#34d399;stroke-width:1.5;animation:populso 1.8s ease-out infinite} @keyframes populso{0%{opacity:.9;stroke-width:1}100%{opacity:0;stroke-width:9}}
.po-emo{font-size:19px;text-anchor:middle} .po-nm{font:600 12.5px Inter,system-ui,sans-serif;fill:#fff} .po-sub{font:11px Inter,system-ui,sans-serif;fill:#a8a3df}
.po-bdg{fill:#3b82f6} .po-bdg.al{fill:#f59e0b} .po-bdgt{font:700 11px Inter,sans-serif;fill:#fff}
.po-don{display:flex;gap:14px;align-items:center;flex-wrap:wrap} .po-don svg{width:132px;height:132px;flex:none}
.po-dtr{fill:none;stroke:rgba(139,120,255,.2);stroke-width:11} .po-dpr{fill:none;stroke:#8b5cf6;stroke-width:11;stroke-linecap:round;filter:drop-shadow(0 0 6px #8b5cf6aa)}
.po-dn{font:700 25px Inter,sans-serif;fill:#fff} .po-dn.s{font-size:26px} .po-dl{font:11px Inter,sans-serif;fill:#9a96c8}
.po-leg{flex:1;min-width:150px;display:flex;flex-direction:column;gap:9px} .po-leg div{display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:12px;color:var(--ink-soft)} .po-leg b{color:#fff} .po-leg i{grid-column:1/3;height:5px;border-radius:9px;background:rgba(139,120,255,.18);overflow:hidden} .po-leg s{display:block;height:100%;background:linear-gradient(90deg,#8b5cf6,#22d3ee);border-radius:9px}
.po-graf{width:100%;height:auto;max-height:230px;display:block} .po-gl{stroke:rgba(139,120,255,.15)} .po-gt{font:10px Inter,sans-serif;fill:#8f8bc4}
.po-ln{fill:none;stroke-width:2.2;stroke-linecap:round} .po-ln.v{stroke:#8b5cf6;filter:drop-shadow(0 0 5px #8b5cf6)} .po-ln.c{stroke:#22d3ee;stroke-dasharray:2 4} .po-ln.r{stroke:#f87171;stroke-width:1.6;stroke-dasharray:7 4} .po-pt{fill:#8b5cf6;stroke:#13113a;stroke-width:1.5}
.po-sw{display:flex;gap:12px;align-items:center;font-size:11.5px;color:var(--ink-soft);flex-wrap:wrap} .po-sw i{display:inline-block;width:12px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle} .po-sw i.v{background:#8b5cf6} .po-sw i.c{background:#22d3ee} .po-sw i.r{background:#f87171}
.po-sw select{background:rgba(0,0,0,.3);border:1px solid var(--bd);color:var(--ink);border-radius:8px;padding:4px 8px;font:inherit;font-size:12px}
.po-al{display:flex;flex-direction:column;max-height:250px;overflow:auto}
.po-a{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line-soft);line-height:1.35} .po-a:first-child{border-top:0} .po-a i{font-style:normal;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;flex:none;font-size:13px}
.po-a.red i{background:#4a1b24;color:#fca5a5} .po-a.amb i{background:#4a3410;color:#fcd34d} .po-a.cia i{background:#0e3c47;color:#67e8f9} .po-a.vio i{background:#33246e;color:#c4b5fd} .po-a span{font-size:12.5px} .po-a small{display:block;margin-top:1px}
.po-tb{display:flex;flex-direction:column;overflow:auto}
.po-tr{display:grid;grid-template-columns:minmax(150px,1.5fr) repeat(4,minmax(70px,.7fr)) minmax(100px,.9fr);gap:8px;align-items:center;padding:9px 6px;border-top:1px solid var(--line-soft);font-size:13px;cursor:pointer} .po-tr.h{cursor:default;color:var(--mut);font-size:11.5px;border-top:0} .po-tr:not(.h):hover{background:rgba(139,120,255,.1)} .po-tr i{font-style:normal;margin-right:4px}
.po-st{font-style:normal;font-size:11.5px;padding:3px 9px;border-radius:99px;border:1px solid var(--bd);color:var(--ink-soft);white-space:nowrap} .po-st.trabalhando{color:#6ee7b7;border-color:#34d39966;background:#34d3991a} .po-st.fila{color:#67e8f9;border-color:#22d3ee66;background:#22d3ee1a} .po-st.bloqueado{color:#fcd34d;border-color:#fbbf2466;background:#fbbf241a}
.po-eq{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.po-ag{text-align:left;display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:16px;background:var(--gl);border:1px solid var(--bd);box-shadow:0 10px 30px rgba(0,0,0,.3)} .po-ag.trabalhando{border-color:#34d399aa} .po-ag:hover{border-color:#a78bfa}
.po-agh{display:flex;gap:10px;align-items:center} .po-agh i{font-style:normal;font-size:22px;width:42px;height:42px;display:grid;place-items:center;background:#241f66;border-radius:12px} .po-agh b{flex:1;font-size:15px} .po-agt{font-size:12.5px;color:var(--ink);min-height:34px} .po-agn{font-size:11.5px;color:var(--mut)} .po-agn b{color:#fff}
.po-sc{display:flex;flex-direction:column;gap:10px} .po-2c{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
.po-sec{font:600 11px ui-monospace,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:#8f8bc4;margin:8px 0 2px}
.po-fil{display:flex;gap:6px;flex-wrap:wrap} .po-fil button{padding:6px 12px;border-radius:99px;border:1px solid var(--bd);background:var(--gl);color:var(--ink-soft);font-size:12.5px} .po-fil button.on{background:#5b3fd6;color:#fff;border-color:#7c5cf0}
.po-fd{display:flex;gap:10px;padding:7px 0;border-top:1px solid var(--line-soft);font-size:12.5px} .po-fd small{width:78px;flex:none} .po-fd.err{color:#fca5a5}
.po-arqs{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.po-rec{padding:10px 12px;border-radius:12px;background:var(--gl);border:1px solid var(--bd);display:flex;flex-direction:column;gap:3px}
.po-cx{display:flex;gap:14px;justify-content:space-between;align-items:center;padding:14px;border-radius:14px;background:var(--gl);border:1px solid var(--bd)} .po-cx b{display:block} .po-num{width:90px;background:rgba(0,0,0,.3);border:1px solid var(--bd);color:var(--ink);border-radius:9px;padding:8px;font:inherit}
.po-gav{position:absolute;top:0;right:0;bottom:0;width:min(470px,100%);background:rgba(10,8,36,.97);border-left:1px solid var(--bd);box-shadow:-20px 0 50px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:10px;padding:16px;overflow:auto;z-index:5}
.po-x{position:absolute;right:12px;top:10px;background:none;border:0;font-size:18px;color:var(--mut)}
.po-gh{display:flex;gap:12px;align-items:center;padding-right:28px} .po-gh i{font-style:normal;font-size:26px;width:50px;height:50px;display:grid;place-items:center;background:#241f66;border-radius:14px} .po-gh b{display:block;font-size:16px}
.po-gt{display:flex;flex-direction:column;gap:8px}
.po input,.po select,.po textarea{color-scheme:dark}
@media (max-width:1180px){.po-lin,.po-lin.b{grid-template-columns:1fr}.po-2c{grid-template-columns:1fr}}
@media (max-width:860px){
  .po{grid-template-columns:1fr;height:calc(100dvh - 120px)}
  .po-side{flex-direction:row;align-items:center;padding:8px;overflow:auto;border-right:0;border-bottom:1px solid var(--bd)}
  .po-brand,.po-me,.po-sys{display:none} .po-side nav{flex-direction:row;overflow:auto} .po-side nav button{white-space:nowrap;padding:8px 10px}
  .po-tr{grid-template-columns:minmax(120px,1.4fr) 60px 60px 70px} .po-tr span:nth-child(5),.po-tr span:nth-child(6){display:none}
}
`;
