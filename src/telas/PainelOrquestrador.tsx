// PAINEL DO ORQUESTRADOR — o controle completo da equipe de agentes dos anúncios, num visual moderno (vidro claro, padrão Aliança).
// Tudo vem das tabelas orq_* (as mesmas das outras telas) e atualiza sozinho. Uma tela só: menu à esquerda, painel que preenche a janela.
// Abas: Visão geral, Equipe, Tarefas, Aprovações, Verba e testes, Galeria, Atividade, Ajustes.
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

type No = { x: number; y: number; w: number; h: number };
const NOS: Record<string, No> = {
  lucas: { x: 40, y: 36, w: 190, h: 60 }, diretor: { x: 395, y: 16, w: 320, h: 108 }, espiao: { x: 880, y: 20, w: 190, h: 100 },
  analista: { x: 40, y: 196, w: 190, h: 100 }, estrategista: { x: 250, y: 196, w: 190, h: 100 }, copy: { x: 460, y: 196, w: 190, h: 100 }, imagem: { x: 670, y: 196, w: 190, h: 100 }, video: { x: 880, y: 196, w: 190, h: 100 },
  revisor: { x: 460, y: 366, w: 190, h: 100 }, aprovacao: { x: 670, y: 366, w: 190, h: 100 }, midia: { x: 880, y: 366, w: 190, h: 100 },
};
const NOME: Record<string, string> = { lucas: "Você", diretor: "Diretor", espiao: "Espião", analista: "Analista", estrategista: "Estrategista", copy: "Copywriter", imagem: "Designer", video: "Vídeo", revisor: "Revisor", aprovacao: "Sua aprovação", midia: "Mídia" };
const CRIATIVOS = ["copy", "imagem", "video"];
const ATIVO = ["pendente", "trabalhando", "revisao"];
const FEITO = ["concluida", "aprovada"];
const ABAS: [string, string, string][] = [
  ["geral", "geral", "Visão geral"], ["equipe", "equipe", "Equipe"], ["tarefas", "tarefas", "Tarefas"], ["aprov", "aprov", "Aprovações"],
  ["verba", "verba", "Verba e testes"], ["galeria", "galeria", "Galeria"], ["atividade", "atividade", "Atividade"], ["ajustes", "ajustes", "Ajustes"],
];

// linha curva entre dois cartões: "v" sai de baixo e entra por cima; "h" sai pela direita e entra pela esquerda
const ligacao = (de: string, para: string, tipo: "v" | "h"): { d: string; mx: number; my: number } => {
  const A = NOS[de], B = NOS[para];
  if (tipo === "h") { const ax = A.x + A.w, ay = A.y + A.h / 2, bx = B.x, by = B.y + B.h / 2, mx = (ax + bx) / 2; return { d: `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx},${by}`, mx, my: (ay + by) / 2 }; }
  const ax = A.x + A.w / 2, ay = A.y + A.h, bx = B.x + B.w / 2, by = B.y, my = (ay + by) / 2;
  return { d: `M${ax},${ay} C${ax},${my} ${bx},${my} ${bx},${by}`, mx: (ax + bx) / 2, my };
};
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
  const arestas: { de: string; para: string; tipo: "v" | "h"; rot?: string; ativo: boolean }[] = [
    { de: "lucas", para: "diretor", tipo: "h", rot: "Sua ordem", ativo: true },
    { de: "diretor", para: "espiao", tipo: "h", rot: "Mercado", ativo: temAtivo("espiao") },
    { de: "diretor", para: "analista", tipo: "v", rot: "Números", ativo: temAtivo("analista") },
    { de: "diretor", para: "estrategista", tipo: "v", rot: "Estratégia", ativo: temAtivo("estrategista") },
    { de: "diretor", para: "copy", tipo: "v", rot: "Textos", ativo: temAtivo("copy") },
    { de: "diretor", para: "imagem", tipo: "v", rot: "Artes", ativo: temAtivo("imagem") },
    { de: "diretor", para: "video", tipo: "v", rot: "Vídeos", ativo: temAtivo("video") },
    { de: "copy", para: "revisor", tipo: "v", rot: "Revisão", ativo: revisandoDe("copy") },
    { de: "imagem", para: "revisor", tipo: "v", ativo: revisandoDe("imagem") },
    { de: "video", para: "revisor", tipo: "v", ativo: revisandoDe("video") },
    { de: "revisor", para: "aprovacao", tipo: "h", ativo: aguardando.length > 0 },
    { de: "aprovacao", para: "midia", tipo: "h", ativo: temAtivo("midia") },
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
    catch (e: any) { setResposta("Atenção: " + e.message); }
    setEnviando(false);
  }
  async function salvarLimite(v: number) {
    const { error } = await sb.from("orq_config").update({ limite_geracoes_dia: v }).eq("id", cfg.id);
    if (error) toast("Não consegui salvar: " + error.message); else { toast("Limite salvo."); carregar(); }
  }

  const feed = useMemo(() => tarefas.slice().sort((a, b) => +new Date(b.atualizado_em) - +new Date(a.atualizado_em)).slice(0, 40).map(t => {
    const a = ag(t.agente_id); const verbo = t.status === "trabalhando" ? "está trabalhando em" : t.status === "pendente" ? "recebeu" : t.status === "revisao" ? "entregou para revisão" : t.status === "aguardando_aprovacao" ? "deixou para você aprovar" : t.status === "aprovada" ? "teve aprovado" : t.status === "rejeitada" ? "teve rejeitado" : "concluiu";
    return { em: t.atualizado_em, quem: a?.nome.split(" (")[0] || t.agente_id, emoji: a?.emoji || "•", txt: `${verbo} #${t.id} ${t.titulo}` };
  }), [tarefas, agentes]);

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
      <defs><linearGradient id="pgf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#00864E" stopOpacity=".35" /><stop offset="1" stopColor="#00864E" stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2, 3].map(i => { const v = Math.round(max * i / 3); return <g key={i}><line x1={pL} x2={W - pR} y1={y(v)} y2={y(v)} className="po-gl" /><text x={pL - 6} y={y(v) + 4} className="po-gt" textAnchor="end">{v}</text></g>; })}
      {serie.map((s, i) => (i % Math.ceil(serie.length / 7) === 0) && <text key={s.d} x={x(i)} y={H - 4} className="po-gt" textAnchor="middle">{s.d.slice(8)}/{s.d.slice(5, 7)}</text>)}
      <path d={area} fill="url(#pgf)" />
      <path d={sm("pec")} className="po-ln c" /><path d={sm("conc")} className="po-ln v" /><path d={sm("err")} className="po-ln r" />
      {serie.map((s, i) => <circle key={i} cx={x(i)} cy={y(s.conc)} r={2.6} className="po-pt"><title>{`${s.d.slice(8)}/${s.d.slice(5, 7)}: ${s.conc} concluídas · ${s.pec} peças · ${s.err} erros`}</title></circle>)}
    </svg>;
  };

  // ---------- fluxo da equipe (árvore com linhas curvas) ----------
  const TXT: Record<string, string> = { trabalhando: "Em execução", fila: "Na fila", bloqueado: "Aguardando", parado: "Livre", alerta: "Revisão final" };
  const corta = (x: string, m: number) => x.length > m ? x.slice(0, m - 1).trimEnd() + "…" : x;
  const Rede = () => <svg viewBox="0 0 1100 490" className="po-rede" role="img" aria-label="Fluxo de trabalho entre os agentes">
    <defs>
      <linearGradient id="prg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1100" y2="0"><stop offset="0" stopColor="#00864E" /><stop offset="1" stopColor="#F0AE2B" /></linearGradient>
      <linearGradient id="prb2" x1="0" x2="1"><stop offset="0" stopColor="#00864E" /><stop offset="1" stopColor="#F0AE2B" /></linearGradient>
      <filter id="prb"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
    </defs>
    {arestas.map((e, i) => { const l = ligacao(e.de, e.para, e.tipo); return <g key={i}>
      <path d={l.d} className={"po-ar" + (e.ativo ? " on" : "")} />
      {e.ativo && <><circle r={4} className="po-part" filter="url(#prb)"><animateMotion dur={`${2.4 + (i % 3) * 0.5}s`} repeatCount="indefinite" path={l.d} /></circle>
        <circle r={3} className="po-part b" filter="url(#prb)"><animateMotion dur={`${2.4 + (i % 3) * 0.5}s`} begin="1.2s" repeatCount="indefinite" path={l.d} /></circle></>}
    </g>; })}
    {arestas.filter(e => e.rot).map(e => { const l = ligacao(e.de, e.para, e.tipo), w = e.rot!.length * 6.8 + 24; return <g key={"r" + e.para} transform={`translate(${l.mx},${l.my})`} className={"po-rot" + (e.ativo ? " on" : "")}>
      <rect x={-w / 2} y={-11} width={w} height={22} rx={11} /><circle cx={-w / 2 + 11} cy={0} r={3} /><text x={-w / 2 + 19} y={4}>{e.rot}</text></g>; })}
    {Object.keys(NOS).map(id => {
      const { x, y, w, h } = NOS[id]; const isAp = id === "aprovacao", isL = id === "lucas", isD = id === "diretor";
      const st = isL ? "parado" : isD ? (cfg.ativo ? "trabalhando" : "parado") : isAp ? (aguardando.length ? "alerta" : "parado") : estadoAg(id);
      const t = !isL && !isAp && !isD ? atual(id) : null, n = isAp ? aguardando.length : isL ? 0 : isD ? abertas : contagem(id);
      const p = porAgente.find(q => q.a.id === id), feitas = p?.feitas || 0, prog = isD ? saude.geral : isAp ? (verAprov ? pct(100 * aprovadasMidia.length / verAprov) : 0) : (feitas + n ? pct(100 * feitas / (feitas + n)) : 0);
      const papel = ag(id)?.papel || "";
      const sub = isL ? "Dá a direção" : isD ? "Coordena · Delega · Otimiza" : isAp ? "Valida e libera" : st === "trabalhando" && t ? corta(t.titulo, 19) : corta(papel, 20);
      const chip = isD ? (cfg.ativo ? "Ativo" : "Pausado") : isL ? "" : TXT[st];
      const cw = chip.length * 6.4 + 22;
      const esq = isD ? `${abertas} tarefas · ${agentes.length} agentes` : "";
      const cy = isD ? 38 : isL ? 30 : 32;
      return <g key={id} transform={`translate(${x},${y})`} className={"po-no " + st + (isD ? " dir" : "") + (sel === id ? " sel" : "")} onClick={() => !isL && setSel(id)} style={{ cursor: isL ? "default" : "pointer" }}>
        <rect width={w} height={h} rx={16} className="po-card" />
        {st === "trabalhando" && <rect width={w} height={h} rx={16} className="po-pulso" />}
        <circle cx={32} cy={cy} r={isD ? 24 : 19} className="po-ico" /><g transform={`translate(${32 - (isD ? 13 : 11)},${cy - (isD ? 13 : 11)})`} className="po-emo"><IcAg id={id} s={isD ? 26 : 22} /></g>
        <text x={isD ? 70 : 60} y={isD ? 34 : isL ? 27 : 28} className="po-nm">{NOME[id]}</text>
        <text x={isD ? 70 : 60} y={isD ? 55 : isL ? 45 : 47} className="po-sub">{sub}</text>
        {chip && <g transform={isD ? `translate(${w - cw - 12},12)` : `translate(16,${h - 29})`}><rect width={cw} height={20} rx={10} className={"po-ch " + st} /><circle cx={10} cy={10} r={3} className={"po-chd " + st} /><text x={19} y={14} className={"po-cht " + st}>{chip}</text></g>}
        {!isL && <><rect x={16} y={h - 40} width={w - 32} height={5} rx={3} className="po-bar" /><rect x={16} y={h - 40} width={Math.max(0, (w - 32) * prog / 100)} height={5} rx={3} fill="url(#prb2)" />
          {esq && <text x={16} y={h - 12} className="po-sub">{esq}</text>}
          {!isAp && <text x={w - 16} y={h - (isD ? 12 : 14)} className="po-sub" textAnchor="end">{isD ? "saúde " : "feitas "}{prog}%</text>}</>}
        {n > 0 && !isD && <g transform={`translate(${w - 4},4)`}><circle r={10} className={"po-bdg" + (isAp ? " al" : "")} /><text className="po-bdgt" y={4} textAnchor="middle">{n}</text></g>}
      </g>;
    })}
    <g transform="translate(40,400)" className="po-lgd">
      <line x1={0} x2={34} y1={0} y2={0} stroke="url(#prg)" strokeWidth={2.4} /><text x={44} y={4}>Fluxo ativo</text>
      <line x1={0} x2={34} y1={24} y2={24} className="po-ar" /><text x={44} y={28}>Em espera</text>
      <circle cx={17} cy={48} r={4} className="po-part" /><text x={44} y={52}>Tarefa em movimento</text>
      <text x={0} y={80} className="po-dica">Clique num cartão para abrir o agente.</text>
    </g>
  </svg>;

  // ---------- telas ----------
  const Geral = () => <div className="po-geral">
    <div className="po-kpis">
      <div className="po-k"><i className="k1"><IcA n="agentes" s={22} /></i><span><small>Agentes ativos</small><b>{agentes.length}</b><em>{trabalhando} trabalhando agora</em></span></div>
      <div className="po-k"><i className="k2"><IcA n="tarefas" s={22} /></i><span><small>Tarefas abertas</small><b>{abertas}</b><em>{novasHoje} criadas hoje</em></span></div>
      <div className={"po-k" + (verAprov ? " alerta" : "")}><i className="k3"><IcA n="mao" s={22} /></i><span><small>Esperando você</small><b>{verAprov}</b><em>{maisAntigaAprov > 2 ? "a mais antiga há " + Math.round(maisAntigaAprov) + " h" : "tarefas, peças e programações"}</em></span></div>
      <div className="po-k"><i className="k4"><IcA n="imagem" s={22} /></i><span><small>Peças geradas hoje</small><b>{geradasHoje}<u> / {limite}</u></b><em>{pct(100 * geradasHoje / limite)}% do limite diário</em></span></div>
      <div className="po-k"><i className="k5"><IcA n="verba" s={22} /></i><span><small>Meta · 7 dias</small><b>{camp == null ? "…" : camp.length ? gasto7.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "—"}</b><em>{camp && camp.length ? `${Math.round(conv7)} conversas · ${noAr} no ar` : "sem leitura do Meta agora"}</em></span></div>
    </div>
    <div className="po-ordem">
      <span className="po-ordem-i"><IcA n="diretor" s={20} /></span>
      <input value={ordem} placeholder="Dê uma ordem ao Diretor. Ex.: 3 artes de cozinha planejada para stories com a condição de Natal." onChange={e => setOrdem(e.target.value)} onKeyDown={e => { if (e.key === "Enter") darOrdem(); }} />
      <button className="po-bt" disabled={enviando || !ordem.trim()} onClick={darOrdem}>{enviando ? "Planejando…" : "Enviar ordem"}</button>
    </div>
    {resposta && <div className="po-resp"><b>Diretor:</b> {resposta}<button onClick={() => setResposta("")}><IcA n="fechar" s={16} /></button></div>}
    <Espiao aoFim={carregar} />
      <div className="po-pn rede"><div className="po-ph"><h3>Fluxo da equipe</h3><small>Trabalho passando entre os agentes, ao vivo. Clique para abrir.</small></div><Rede /></div>
    <div className="po-lin t3">
      <div className="po-pn saude">
        <div className="po-ph"><h3>Saúde da operação</h3><small>Ciclos, conclusão e fila</small></div>
        <div className="po-don">
          <svg viewBox="0 0 120 120" role="img" aria-label={`Saúde geral ${saude.geral}%`}><circle cx="60" cy="60" r="48" className="po-dtr" /><circle cx="60" cy="60" r="48" className="po-dpr" strokeDasharray={`${3.017 * saude.geral} 400`} transform="rotate(-90 60 60)" /><text x="60" y="58" textAnchor="middle" className="po-dn">{saude.geral}%</text><text x="60" y="76" textAnchor="middle" className="po-dl">saúde geral</text></svg>
          <div className="po-leg">
            {[["Ciclos sem erro", saude.okC], ["Tarefas concluídas", saude.taxa], ["Fila em dia", saude.fila], ["Cota de peças usada", saude.cota]].map(([t, v]) => <div key={t as string}><span>{t}</span><b>{v}%</b><i><s style={{ width: v + "%" }} /></i></div>)}
          </div>
        </div>
      </div>
      <div className="po-pn graf">
        <div className="po-ph"><div><h3>Desempenho</h3><small>Tarefas concluídas, peças geradas e ciclos com erro por dia</small></div>
          <div className="po-sw"><span><i className="v" />Concluídas {serie.reduce((s, x) => s + x.conc, 0)}</span><span><i className="c" />Peças {serie.reduce((s, x) => s + x.pec, 0)}</span><span><i className="r" />Erros {serie.reduce((s, x) => s + x.err, 0)}</span>
            <select value={dias} onChange={e => setDias(Number(e.target.value))}><option value={7}>7 dias</option><option value={14}>14 dias</option><option value={30}>30 dias</option></select></div></div>
        <Grafico />
      </div>
      <div className="po-pn alert">
        <div className="po-ph"><h3>Alertas recentes</h3><small>O que merece atenção</small></div>
        <div className="po-al">{alertas.length ? alertas.map((a, i) => <div key={i} className={"po-a " + a.k}><i>{<IcA n={a.k === "red" ? "parar" : a.k === "amb" ? "alerta" : a.k === "cia" ? "alvo" : "estrela"} s={15} />}</i><span>{a.t}<small>{quando(a.em)}</small></span></div>) : <div className="po-vz">Tudo em ordem. Nenhum alerta agora.</div>}</div>
      </div>
    </div>
    <div className="po-pn tab">
      <div className="po-ph"><h3>Desempenho por agente</h3><small>Clique numa linha para abrir o agente</small></div>
      <div className="po-tb">
        <div className="po-tr h"><span>Agente</span><span>Na fila</span><span>Concluídas</span><span>Aprovação</span><span>Tempo médio</span><span>Estado</span></div>
        {porAgente.map(p => <div key={p.a.id} className="po-tr" onClick={() => setSel(p.a.id)}><span><i><IcAg id={p.a.id} s={16} /></i> {p.a.nome.split(" (")[0]}</span><span>{p.n}</span><span>{p.feitas}</span><span>{p.aprov == null ? "—" : p.aprov + "%"}</span><span>{p.min == null ? "—" : p.min < 1 ? "<1 min" : Math.round(p.min) + " min"}</span>
          <span><em className={"po-st " + p.st}>{p.st === "trabalhando" ? "trabalhando" : p.st === "fila" ? "na fila" : p.st === "bloqueado" ? "bloqueado" : "livre"}</em></span></div>)}
      </div>
    </div>
  </div>;

  const Equipe = () => <div className="po-eq">{agentes.map(a => { const st = estadoAg(a.id), t = atual(a.id); const p = porAgente.find(x => x.a.id === a.id);
    return <button key={a.id} className={"po-ag " + st} onClick={() => setSel(a.id)}>
      <span className="po-agh"><i><IcAg id={a.id} s={22} /></i><b>{a.nome.split(" (")[0]}</b><em className={"po-st " + st}>{st === "trabalhando" ? "trabalhando" : st === "fila" ? "na fila" : st === "bloqueado" ? "bloqueado" : "livre"}</em></span>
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
    {!aguardando.length && !aprovadasMidia.length && !pecasProntas.length && <div className="po-vz">Nada esperando você agora.</div>}
    {recs.filter(r => r.status === "nova").length > 0 && <><div className="po-sec">Recomendações dos agentes</div>
      {recs.filter(r => r.status === "nova").map(r => <div key={r.id} className="po-rec"><b>{r.titulo}</b><small>{r.motivo}</small></div>)}</>}
  </div>;

  const Verba = () => <div className="po-sc"><Campanhas escuro /></div>;
  const Galeria = () => <div className="po-sc">
    <Renderizador aoTerminar={carregar} />
    <div className="po-sec">Gerações da IA · {geradasHoje} hoje de {limite}</div>
    <ArquivosGrade lista={arqs.slice(0, 60)} aoMudar={carregar} />
    {!arqs.length && <div className="po-vz">Ainda não há peças geradas.</div>}
  </div>;
  const Atividade = () => <div className="po-sc po-2c">
    <div><div className="po-sec">Transcrição da equipe</div>{feed.map((f, i) => <div key={i} className="po-fd"><small>{quando(f.em)}</small><span><b>{f.quem}</b> {f.txt}</span></div>)}</div>
    <div><div className="po-sec">Rotina automática</div>{ciclos.slice(0, 40).map(c => <div key={c.id} className={"po-fd" + (c.erro ? " err" : "")}><small>{quando(c.em)}</small><span>{c.tipo === "plano" ? "Diretor planejou o dia" : c.tipo === "passo" ? "Passo da equipe" : c.tipo}{c.erro ? " — falhou: " + String(c.erro).slice(0, 120) : c.resumo ? " — " + String(c.resumo).slice(0, 120) : ""}</span></div>)}</div>
  </div>;
  const Ajustes = () => <div className="po-sc">
    <div className="po-cx"><div><b>{cfg.ativo ? "Equipe trabalhando sozinha" : "Equipe pausada"}</b><small>{cfg.ativo ? "Roda a cada 10 minutos, das 8h às 20h. Último passo: " + quando(cfg.ultimo_passo) : "Nada roda sozinho até você ligar."}</small></div>
      <button className="po-bt" onClick={() => ligar(!cfg.ativo)}>{cfg.ativo ? "Pausar equipe" : "Ligar equipe"}</button></div>
    <div className="po-cx"><div><b>Limite diário de peças geradas por IA</b><small>Trava de custo: o Designer e o Vídeo param ao chegar nele. Hoje: {geradasHoje} de {limite}.</small></div>
      <input type="number" min={1} max={500} defaultValue={limite} className="po-num" onBlur={e => { const v = Number(e.target.value); if (v > 0 && v !== limite) salvarLimite(v); }} /></div>
    <div className="po-cx"><div><b>Diretrizes ativas</b><small>{dirs.length ? dirs.map((d: any) => "• " + d.texto).join("  ") : "Nenhuma diretriz ativa. Dê a direção pelo campo de ordem na visão geral."}</small></div></div>
    <Orientacoes escuro max={6} />
  </div>;

  const corpo = aba === "geral" ? Geral() : aba === "equipe" ? Equipe() : aba === "tarefas" ? Tarefas() : aba === "aprov" ? Aprovacoes() : aba === "verba" ? Verba() : aba === "galeria" ? Galeria() : aba === "atividade" ? Atividade() : Ajustes();

  return <div className="po">
    <Estilo />
    <aside className="po-side">
      <div className="po-brand"><i><IcA n="diretor" s={22} /></i><span><b>Orquestrador</b><small>Anúncios · Aliança</small></span></div>
      <nav>{ABAS.map(([k, ic, t]) => <button key={k} className={aba === k ? "on" : ""} onClick={() => setAba(k)}><IcA n={ic} s={18} />{t}{k === "aprov" && verAprov > 0 && <b>{verAprov}</b>}</button>)}</nav>
      <div className="po-me"><i>{(R.me()?.nome || "?").charAt(0).toUpperCase()}</i><span><b>{(R.me()?.nome || "").split(" ")[0]}</b><small>direção dos anúncios</small></span></div>
      <div className="po-sys"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="48" className="po-dtr" /><circle cx="60" cy="60" r="48" className="po-dpr" strokeDasharray={`${3.017 * saude.geral} 400`} transform="rotate(-90 60 60)" /><text x="60" y="68" textAnchor="middle" className="po-dn s">{saude.geral}%</text></svg><span><b>Status do sistema</b><small>{cfg.ativo ? "operando" : "pausado"}</small></span></div>
    </aside>
    <section className="po-main">
      <header className="po-top">
        <div><h2>{ABAS.find(a => a[0] === aba)![2] === "Visão geral" ? "Painel do Orquestrador" : ABAS.find(a => a[0] === aba)![2]}</h2><small>Visão em tempo real da sua equipe de agentes de anúncios</small></div>
        <div className="po-acoes">
          <span className={"po-live" + (cfg.ativo ? " on" : "")}>{cfg.ativo ? "Ao vivo" : "Pausada"}</span>
          <span className="po-chip">próximo ciclo <b>{cfg.ativo ? mm : "—"}</b></span>
          <button className="po-bt" disabled={rodando} onClick={() => rodar("passo")}>{rodando ? "Processando…" : "Rodar agora"}</button>
          <button className="po-bt g" disabled={rodando} onClick={() => rodar("replanejar")}>Replanejar o dia</button>
        </div>
      </header>
      <div className="po-corpo">{corpo}</div>
    </section>
    {selAg || sel === "aprovacao" ? <div className="po-gav">
      <button className="po-x" onClick={() => setSel(null)}><IcA n="fechar" s={18} /></button>
      {selAg ? <>
        <div className="po-gh"><i><IcAg id={selAg.id} s={26} /></i><div><b>{selAg.nome}</b><small>{selAg.missao}</small></div></div>
        <div className="po-gt">{tarefas.filter(t => t.agente_id === selAg.id).slice(0, 8).map(t => <CartaoTarefa key={t.id} t={t} ag={selAg} aberta={aberta === t.id} abrir={() => setAberta(aberta === t.id ? null : t.id)} decidir={decidir} aoFim={carregar} />)}</div>
        <Conversa agente={selAg} aoFim={carregar} />
      </> : <>
        <div className="po-gh"><i><IcA n="aprovacao" s={24} /></i><div><b>Suas decisões</b><small>Nada vai para o Meta/Google sem o seu OK.</small></div></div>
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
.po{--v:#00864E;--c:#F0AE2B;--ink:#e9f2ec;--mut:#8fb0a0;--bd:rgba(52,160,110,.22);--gl:rgba(8,32,23,.76);
  --surface:#0a2219;--surface-2:#0e2a1f;--line:rgba(52,160,110,.25);--line-soft:rgba(52,160,110,.14);--primary:#0f7a4b;--primary-ink:#fff;--primary-soft:rgba(15,122,75,.2);--ink-soft:#b6cfc2;--ink-faint:#7fa08f;--bg:#0a0920;
  position:relative;display:grid;grid-template-columns:224px minmax(0,1fr);height:calc(100dvh - 32px);min-height:560px;border-radius:18px;overflow:hidden;color:var(--ink);font-family:Inter,system-ui,sans-serif;font-size:13.5px;
  background:radial-gradient(1200px 600px at 78% -10%,#0f4a31 0%,transparent 60%),radial-gradient(900px 500px at 0% 100%,#3d2d0a 0%,transparent 55%),#06130d;border:1px solid var(--bd)}
.po *{box-sizing:border-box}
.po button{font:inherit;color:inherit;cursor:pointer}
.po small{color:var(--mut);font-size:11.5px}
.po-vz{padding:24px;text-align:center;color:var(--mut)}
.po-side{display:flex;flex-direction:column;gap:12px;padding:16px 12px;border-right:1px solid var(--bd);background:rgba(5,20,14,.55);backdrop-filter:blur(10px);min-height:0}
.po-brand{display:flex;gap:10px;align-items:center;padding:4px 8px 10px} .po-brand i{font-style:normal;font-size:22px;width:38px;height:38px;display:grid;place-items:center;border-radius:11px;background:linear-gradient(135deg,#0f7a4b,#F0AE2B)} .po-brand b{display:block;font-size:15px}
.po-side nav{display:flex;flex-direction:column;gap:4px;flex:1;overflow:auto}
.po-side nav button{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:11px;border:1px solid transparent;background:transparent;color:#b6cfc2;text-align:left;font-size:13.5px}
.po-side nav button i{font-style:normal;width:20px;text-align:center;opacity:.9}
.po-side nav button:hover{background:rgba(52,160,110,.12)}
.po-side nav button.on{background:linear-gradient(90deg,#0e6b43,#19905a);color:#fff;box-shadow:0 6px 22px rgba(15,122,75,.45)}
.po-side nav button b{margin-left:auto;background:#f87171;color:#2b0a0a;border-radius:10px;padding:0 7px;font-size:11px}
.po-me,.po-sys{display:flex;gap:10px;align-items:center;padding:10px;border-radius:13px;background:var(--gl);border:1px solid var(--bd)}
.po-me i{font-style:normal;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:#0e6b43;font-weight:600}
.po-me b,.po-sys b{display:block;font-size:13px}
.po-sys svg{width:46px;height:46px}
.po-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.po-top{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 20px 8px;flex-wrap:wrap}
.po-top h2{margin:0;font-size:21px;font-weight:600;letter-spacing:-.01em}
.po-acoes{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.po-live{font-size:12px;color:#fbbf24;font-weight:600} .po-live.on{color:#3fb985}
.po-chip{font-size:12px;color:var(--mut);padding:6px 11px;border-radius:99px;border:1px solid var(--bd);background:var(--gl)} .po-chip b{color:#fff;font-family:ui-monospace,Menlo,monospace}
.po-bt{border:1px solid #19905a;background:linear-gradient(135deg,#0f7a4b,#00864E);color:#fff;padding:8px 14px;border-radius:11px;font-weight:600;font-size:13px;box-shadow:0 6px 18px rgba(15,122,75,.4)}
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
.po-k em{font-style:normal;font-size:11.5px;color:#3fb985} .po-k.alerta em{color:#fbbf24}
.po-ordem{display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:14px;background:var(--gl);border:1px solid var(--bd)}
.po-ordem input{flex:1;min-width:0;background:rgba(0,0,0,.25);border:1px solid var(--bd);border-radius:10px;padding:10px 12px;color:var(--ink);font:inherit}
.po-resp{padding:10px 14px;border-radius:12px;background:rgba(15,122,75,.2);border:1px solid var(--bd);position:relative;padding-right:34px} .po-resp button{position:absolute;right:8px;top:6px;background:none;border:0;color:var(--mut)}
.po-lin{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:12px} .po-lin.t3{grid-template-columns:minmax(260px,1fr) minmax(0,1.8fr) minmax(250px,1.05fr)}
.po-rede{width:100%;height:auto;max-height:560px;display:block}
.po-ar{fill:none;stroke:rgba(52,160,110,.34);stroke-width:1.6;stroke-dasharray:5 6} .po-ar.on{stroke:url(#prg);stroke-width:2.4;stroke-dasharray:none;opacity:.98;filter:drop-shadow(0 0 4px rgba(63,185,133,.55))}
.po-part{fill:#8fe0b5} .po-part.b{fill:#f0cf7a}
.po-card{fill:rgba(8,34,24,.96);stroke:rgba(52,160,110,.38);stroke-width:1.2}
.po-no.dir .po-card{stroke:#3fb985;stroke-width:1.6;filter:drop-shadow(0 0 14px rgba(63,185,133,.4))}
.po-ico{fill:rgba(31,157,99,.16);stroke:rgba(63,185,133,.55);stroke-width:1.2}
.po-no.trabalhando .po-card{stroke:#3fb985} .po-no.alerta .po-card{stroke:#fbbf24} .po-no.fila .po-card{stroke:#F0AE2B} .po-no.sel .po-card{stroke:#fff;stroke-width:1.6} .po-no:hover .po-card{fill:rgba(8,34,24,.96);stroke:rgba(52,160,110,.38);stroke-width:1.2}
.po-no.dir .po-card{stroke:#3fb985;stroke-width:1.6;filter:drop-shadow(0 0 14px rgba(63,185,133,.4))}
.po-ico{fill:rgba(31,157,99,.16);stroke:rgba(63,185,133,.55);stroke-width:1.2}
.po-pulso{fill:none;stroke:#3fb985;stroke-width:1.5;animation:populso 1.8s ease-out infinite} @keyframes populso{0%{opacity:.9;stroke-width:1}100%{opacity:0;stroke-width:9}}
.po-emo{font-size:20px;text-anchor:middle} .po-nm{font:600 17px Inter,system-ui,sans-serif;fill:#fff} .po-sub{font:12.5px Inter,system-ui,sans-serif;fill:#9fbfae}
.po-ch{fill:rgba(63,185,133,.1);stroke:rgba(63,185,133,.4)} .po-ch.fila{fill:rgba(212,160,58,.12);stroke:rgba(212,160,58,.5)} .po-ch.bloqueado{fill:rgba(224,138,69,.12);stroke:rgba(224,138,69,.5)} .po-ch.parado{fill:rgba(143,176,160,.08);stroke:rgba(143,176,160,.3)} .po-ch.alerta{fill:rgba(230,179,77,.14);stroke:rgba(230,179,77,.6)}
.po-chd{fill:#3fb985} .po-chd.fila{fill:#F0AE2B} .po-chd.bloqueado{fill:#e08a45} .po-chd.parado{fill:#8fb0a0} .po-chd.alerta{fill:#e6b34d}
.po-cht{font:600 11.5px Inter,sans-serif;fill:#8fe0b5} .po-cht.fila{fill:#f0cf7a} .po-cht.bloqueado{fill:#f1a977} .po-cht.parado{fill:#9fbfae} .po-cht.alerta{fill:#f5d27a}
.po-bar{fill:rgba(52,160,110,.16)}
.po-rot rect{fill:rgba(6,26,18,.96);stroke:rgba(52,160,110,.4)} .po-rot circle{fill:#5f8a75} .po-rot text{font:500 12px Inter,sans-serif;fill:#b6cfc2} .po-rot.on rect{stroke:#3fb985} .po-rot.on circle{fill:#3fb985} .po-rot.on text{fill:#fff}
.po-lgd text{font:12.5px Inter,sans-serif;fill:#9fbfae} .po-lgd .po-dica{fill:#5f8a75;font-size:11.5px}
.po-bdg{fill:#00864E} .po-bdg.al{fill:#f59e0b} .po-bdgt{font:700 11px Inter,sans-serif;fill:#fff}
.po-don{display:flex;gap:14px;align-items:center;flex-wrap:wrap} .po-don svg{width:132px;height:132px;flex:none}
.po-dtr{fill:none;stroke:rgba(52,160,110,.2);stroke-width:11} .po-dpr{fill:none;stroke:#00864E;stroke-width:11;stroke-linecap:round;filter:drop-shadow(0 0 6px #00864Eaa)}
.po-dn{font:700 25px Inter,sans-serif;fill:#fff} .po-dn.s{font-size:26px} .po-dl{font:11px Inter,sans-serif;fill:#8fb0a0}
.po-leg{flex:1;min-width:150px;display:flex;flex-direction:column;gap:9px} .po-leg div{display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:12px;color:var(--ink-soft)} .po-leg b{color:#fff} .po-leg i{grid-column:1/3;height:5px;border-radius:9px;background:rgba(52,160,110,.18);overflow:hidden} .po-leg s{display:block;height:100%;background:linear-gradient(90deg,#00864E,#F0AE2B);border-radius:9px}
.po-graf{width:100%;height:auto;max-height:230px;display:block} .po-gl{stroke:rgba(52,160,110,.15)} .po-gt{font:10px Inter,sans-serif;fill:#7fa08f}
.po-ln{fill:none;stroke-width:2.2;stroke-linecap:round} .po-ln.v{stroke:#00864E;filter:drop-shadow(0 0 5px #00864E)} .po-ln.c{stroke:#F0AE2B;stroke-dasharray:2 4} .po-ln.r{stroke:#f87171;stroke-width:1.6;stroke-dasharray:7 4} .po-pt{fill:#00864E;stroke:#0a2219;stroke-width:1.5}
.po-sw{display:flex;gap:12px;align-items:center;font-size:11.5px;color:var(--ink-soft);flex-wrap:wrap} .po-sw i{display:inline-block;width:12px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle} .po-sw i.v{background:#00864E} .po-sw i.c{background:#F0AE2B} .po-sw i.r{background:#f87171}
.po-sw select{background:rgba(0,0,0,.3);border:1px solid var(--bd);color:var(--ink);border-radius:8px;padding:4px 8px;font:inherit;font-size:12px}
.po-al{display:flex;flex-direction:column;max-height:250px;overflow:auto}
.po-a{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line-soft);line-height:1.35} .po-a:first-child{border-top:0} .po-a i{font-style:normal;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;flex:none;font-size:13px}
.po-a.red i{background:#4a1b24;color:#fca5a5} .po-a.amb i{background:#4a3410;color:#fcd34d} .po-a.cia i{background:#4a3a10;color:#f0cf7a} .po-a.vio i{background:#0f3d2a;color:#8fe0b5} .po-a span{font-size:12.5px} .po-a small{display:block;margin-top:1px}
.po-tb{display:flex;flex-direction:column;overflow:auto}
.po-tr{display:grid;grid-template-columns:minmax(150px,1.5fr) repeat(4,minmax(70px,.7fr)) minmax(100px,.9fr);gap:8px;align-items:center;padding:9px 6px;border-top:1px solid var(--line-soft);font-size:13px;cursor:pointer} .po-tr.h{cursor:default;color:var(--mut);font-size:11.5px;border-top:0} .po-tr:not(.h):hover{background:rgba(52,160,110,.1)} .po-tr i{font-style:normal;margin-right:4px}
.po-st{font-style:normal;font-size:11.5px;padding:3px 9px;border-radius:99px;border:1px solid var(--bd);color:var(--ink-soft);white-space:nowrap} .po-st.trabalhando{color:#6ee7b7;border-color:#3fb98566;background:#3fb9851a} .po-st.fila{color:#f0cf7a;border-color:#F0AE2B66;background:#F0AE2B1a} .po-st.bloqueado{color:#fcd34d;border-color:#fbbf2466;background:#fbbf241a}
.po-eq{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.po-ag{text-align:left;display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:16px;background:var(--gl);border:1px solid var(--bd);box-shadow:0 10px 30px rgba(0,0,0,.3)} .po-ag.trabalhando{border-color:#3fb985aa} .po-ag:hover{border-color:#3fb985}
.po-agh{display:flex;gap:10px;align-items:center} .po-agh i{font-style:normal;font-size:22px;width:42px;height:42px;display:grid;place-items:center;background:#0f3a2a;border-radius:12px} .po-agh b{flex:1;font-size:15px} .po-agt{font-size:12.5px;color:var(--ink);min-height:34px} .po-agn{font-size:11.5px;color:var(--mut)} .po-agn b{color:#fff}
.po-sc{display:flex;flex-direction:column;gap:10px} .po-2c{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
.po-sec{font:600 11px ui-monospace,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:#7fa08f;margin:8px 0 2px}
.po-fil{display:flex;gap:6px;flex-wrap:wrap} .po-fil button{padding:6px 12px;border-radius:99px;border:1px solid var(--bd);background:var(--gl);color:var(--ink-soft);font-size:12.5px} .po .po-fil button.on{background:#0e6b43;color:#fff;border-color:#19905a}
.po-fd{display:flex;gap:10px;padding:7px 0;border-top:1px solid var(--line-soft);font-size:12.5px} .po-fd small{width:78px;flex:none} .po-fd.err{color:#fca5a5}
.po-arqs{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.po-rec{padding:10px 12px;border-radius:12px;background:var(--gl);border:1px solid var(--bd);display:flex;flex-direction:column;gap:3px}
.po-cx{display:flex;gap:14px;justify-content:space-between;align-items:center;padding:14px;border-radius:14px;background:var(--gl);border:1px solid var(--bd)} .po-cx b{display:block} .po-num{width:90px;background:rgba(0,0,0,.3);border:1px solid var(--bd);color:var(--ink);border-radius:9px;padding:8px;font:inherit}
.po-gav{position:absolute;top:0;right:0;bottom:0;width:min(470px,100%);background:rgba(5,20,14,.97);border-left:1px solid var(--bd);box-shadow:-20px 0 50px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:10px;padding:16px;overflow:auto;z-index:5}
.po-x{position:absolute;right:12px;top:10px;background:none;border:0;font-size:18px;color:var(--mut)}
.po-gh{display:flex;gap:12px;align-items:center;padding-right:28px} .po-gh i{font-style:normal;font-size:26px;width:50px;height:50px;display:grid;place-items:center;background:#0f3a2a;border-radius:14px} .po-gh b{display:block;font-size:16px}
.po-gt{display:flex;flex-direction:column;gap:8px}
.po input,.po select,.po textarea{color-scheme:dark}
.po .cp.escuro{color:#dcebe2} .po .cp.escuro .cp-kpis div,.po .cp.escuro .cp-teste{background:rgba(8,34,24,.85);border-color:rgba(52,160,110,.25)} .po .cp.escuro .cp-kpis small,.po .cp.escuro .cp-row.cab{color:#8fb0a0} .po .cp.escuro .cp-row{border-color:rgba(52,160,110,.14)} .po .cp.escuro .cp-barra{background:#06190f}
.po .orz.escuro{background:rgba(6,26,18,.7);border-color:rgba(212,160,58,.4);color:#dcebe2} .po .orz.escuro .orz-c{border-color:rgba(52,160,110,.25);border-left-color:#3fb985;background:rgba(8,34,24,.85)} .po .orz.escuro .orz-c.alta{border-left-color:#ef4444} .po .orz.escuro .orz-tx small,.po .orz.escuro .orz-vz{color:#8fb0a0}

/* ===== PADRÃO ALIANÇA (claro, vidro) — sobrepõe o tema escuro acima ===== */
.po{--v:#00864E;--c:#F0AE2B;--ink:#0D2A1D;--mut:#486356;--bd:#fff;--gl:linear-gradient(150deg,rgba(255,255,255,.9),rgba(255,255,255,.55));
  --surface:#fff;--surface-2:#F4FBF7;--line:#D5EADD;--line-soft:#E3F1E9;--primary:#00864E;--primary-ink:#fff;--primary-soft:#E0F5E9;--ink-soft:#486356;--ink-faint:#6B8576;--bg:#E9F8F0;
  font-family:'Plus Jakarta Sans',Inter,system-ui,sans-serif;font-size:14px;color:var(--ink);border:1px solid #fff;
  background:radial-gradient(330px 270px at 92% 4%,rgba(128,222,174,.62),transparent 72%),radial-gradient(320px 320px at -6% 38%,rgba(246,214,134,.30),transparent 70%),radial-gradient(360px 340px at 108% 74%,rgba(140,220,184,.42),transparent 72%),linear-gradient(180deg,#E9F8F0,#F8FCF9 46%,#E8F6EE);
  box-shadow:0 10px 28px rgba(6,64,42,.08)}
.po input,.po select,.po textarea{color-scheme:light}
.po small{color:var(--mut)}
.po-side{background:rgba(255,255,255,.62);border-right:1px solid #fff;backdrop-filter:blur(18px)}
.po-brand i{background:linear-gradient(135deg,#00935A,#006A3E);color:#fff;box-shadow:0 8px 18px rgba(0,106,62,.28)} .po-brand b{color:#06402A;font-weight:800}
.po .po-side nav button{color:#2F5543;font-weight:600} .po-side nav button:hover{background:rgba(0,134,78,.08)}
.po .po-side nav button.on{background:linear-gradient(135deg,#00935A,#006A3E);color:#fff;box-shadow:0 10px 22px rgba(0,106,62,.28)}
.po .po-side nav button b{background:#F0AE2B;color:#3B2600}
.po .ica{flex:none}
.po-me i{background:linear-gradient(135deg,#00935A,#006A3E);color:#fff}
.po-me,.po-sys,.po-pn,.po-k,.po-ordem,.po-ag,.po-rec,.po-cx{background:var(--gl);border:1px solid #fff;box-shadow:0 10px 28px rgba(6,64,42,.08);backdrop-filter:blur(18px);border-radius:22px}
.po-pn{padding:16px} .po-me,.po-sys{border-radius:18px}
.po-top h2{font-size:27px;font-weight:800;letter-spacing:-.025em;color:#06402A} .po-ph h3{font-size:17.5px;font-weight:700;color:#06402A}
.po-live{color:#7A4E00} .po-live.on{color:#006A3E}
.po-chip{background:rgba(255,255,255,.8);border:1px solid #BFE0CE;color:#486356} .po-chip b{color:#06402A;font-family:inherit;font-weight:800}
.po .po-bt{border:0;background:linear-gradient(135deg,#00935A,#006A3E);color:#fff;border-radius:17px;padding:12px 18px;font-weight:700;font-size:14px;box-shadow:0 10px 22px rgba(0,106,62,.28);min-height:44px}
.po .po-bt.g{background:rgba(255,255,255,.8);color:#006A3E;border:1px solid #BFE0CE;box-shadow:none}
.po-k.alerta{border-color:#F0AE2B;box-shadow:0 0 0 2px rgba(240,174,43,.35),0 10px 28px rgba(6,64,42,.08)}
.po-k i{border-radius:50%;width:44px;height:44px;color:#006A3E;background:#E0F5E9} .po-k i.k2{background:#E4F1FD;color:#155C9C} .po-k i.k3{background:#FFF0CF;color:#7A4E00} .po-k i.k4{background:#F2E8FB;color:#642A97} .po-k i.k5{background:#E0F5E9;color:#05663C}
.po-k b{color:#0D2A1D;font-size:23px;font-weight:800} .po-k b u{color:#6B8576} .po-k em{color:#05663C;font-weight:600} .po-k.alerta em{color:#7A4E00}
.po-ordem{background:linear-gradient(125deg,#019A5B 0%,#00774A 48%,#064B31 100%);border:0;border-radius:26px;box-shadow:0 18px 36px rgba(0,90,54,.3);padding:12px 14px;color:#fff}
.po-ordem-i{width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.18);display:grid;place-items:center;flex:none;color:#F7C659}
.po-ordem input{background:rgba(255,255,255,.95);border:0;color:#0D2A1D;border-radius:15px;padding:13px 14px;min-height:44px} .po-ordem input::placeholder{color:#6B8576}
.po .po-ordem .po-bt{background:linear-gradient(135deg,#F7C659,#EBA21C);color:#3B2600;box-shadow:0 8px 18px rgba(235,162,28,.35)}
.po-resp{background:#E0F5E9;border:1px solid #BFE0CE;color:#06402A;border-radius:16px} .po .po-resp button{color:#486356}
.po-ar{stroke:rgba(0,134,78,.28)} .po-ar.on{filter:none}
.po-part{fill:#F0AE2B} .po-part.b{fill:#00864E}
.po-card{fill:#fff;stroke:#CFE8DA;stroke-width:1.2;filter:drop-shadow(0 8px 14px rgba(6,64,42,.10))}
.po-no.dir .po-card{stroke:#00864E;stroke-width:1.8;filter:drop-shadow(0 10px 18px rgba(0,134,78,.25))}
.po-no.trabalhando .po-card{stroke:#00864E} .po-no.alerta .po-card{stroke:#F0AE2B} .po-no.fila .po-card{stroke:#E8C36B} .po-no.sel .po-card{stroke:#06402A;stroke-width:2}
.po-no:hover .po-card{fill:#F4FBF7;stroke:#00864E;stroke-width:1.5}
.po-ico{fill:#E0F5E9;stroke:#9FD4B7;stroke-width:1.2} .po-emo{color:#006A3E}
.po-pulso{stroke:#00864E}
.po-nm{font-family:'Plus Jakarta Sans',Inter,sans-serif;fill:#06402A;font-weight:800;font-size:16px} .po-sub{fill:#486356;font-family:'Plus Jakarta Sans',Inter,sans-serif}
.po-ch{fill:#E0F5E9;stroke:#9FD4B7} .po-ch.fila{fill:#FFF0CF;stroke:#EBC570} .po-ch.bloqueado{fill:#FDE6E3;stroke:#E8A9A2} .po-ch.parado{fill:#EEF3F0;stroke:#CBD8D0} .po-ch.alerta{fill:#FFF0CF;stroke:#E0B04F}
.po-chd{fill:#00864E} .po-chd.fila{fill:#EBA21C} .po-chd.bloqueado{fill:#C9453B} .po-chd.parado{fill:#8BA394} .po-chd.alerta{fill:#EBA21C}
.po-cht{fill:#05663C} .po-cht.fila{fill:#7A4E00} .po-cht.bloqueado{fill:#9A2A23} .po-cht.parado{fill:#486356} .po-cht.alerta{fill:#7A4E00}
.po-bar{fill:rgba(6,64,42,.1)}
.po-rot rect{fill:#fff;stroke:#BFE0CE} .po-rot circle{fill:#9FB8A9} .po-rot text{fill:#486356} .po-rot.on rect{stroke:#00864E} .po-rot.on circle{fill:#00864E} .po-rot.on text{fill:#06402A}
.po-lgd text{fill:#486356} .po-lgd .po-dica{fill:#6B8576}
.po-bdg{fill:#00864E} .po-bdg.al{fill:#EBA21C}
.po-dtr{stroke:rgba(6,64,42,.1);stroke-width:10} .po-dpr{stroke:#00864E;stroke-width:10;filter:none}
.po-dn{fill:#06402A;font-family:'Plus Jakarta Sans',Inter,sans-serif;font-weight:800} .po-dl{fill:#6B8576}
.po-leg b{color:#06402A} .po-leg i{background:rgba(6,64,42,.1)} .po-leg s{background:linear-gradient(90deg,#0A9A5E,#00774A)}
.po-gl{stroke:rgba(6,64,42,.1)} .po-gt{fill:#6B8576}
.po-ln.v{stroke:#00864E;filter:none} .po-ln.c{stroke:#EBA21C} .po-ln.r{stroke:#C9453B} .po-pt{fill:#00864E;stroke:#fff}
.po-sw i.v{background:#00864E} .po-sw i.c{background:#EBA21C} .po-sw i.r{background:#C9453B}
.po-sw select{background:#fff;border:1px solid #BFE0CE;color:#0D2A1D}
.po-a.red i{background:#FDE6E3;color:#9A2A23} .po-a.amb i{background:#FFF0CF;color:#7A4E00} .po-a.cia i{background:#FFF0CF;color:#7A4E00} .po-a.vio i{background:#E0F5E9;color:#05663C}
.po-tr.h{color:#6B8576} .po-tr:not(.h):hover{background:rgba(0,134,78,.07)}
.po-st{background:#fff;border-color:#D5EADD;color:#486356;font-weight:700} .po-st.trabalhando{color:#05663C;border-color:#9FD4B7;background:#E0F5E9} .po-st.fila{color:#7A4E00;border-color:#EBC570;background:#FFF0CF} .po-st.bloqueado{color:#9A2A23;border-color:#E8A9A2;background:#FDE6E3}
.po-ag.trabalhando{border-color:#9FD4B7} .po-ag:hover{border-color:#00864E}
.po-agh i,.po-gh i{background:#E0F5E9;color:#006A3E;border-radius:50%} .po-agh i{width:40px;height:40px} .po-agn b{color:#06402A} .po-agt{color:#0D2A1D}
.po-sec{color:#486356;font:800 11.5px 'Plus Jakarta Sans',Inter,sans-serif;letter-spacing:.1em}
.po .po-fil button{background:rgba(255,255,255,.8);border:1px solid #BFE0CE;color:#006A3E;font-weight:700} .po-fil button.on{background:linear-gradient(135deg,#00935A,#006A3E);color:#fff;border-color:transparent}
.po-fd.err{color:#9A2A23}
.po-num{background:#fff;border:1px solid #BFE0CE;color:#0D2A1D}
.po-gav{background:rgba(250,254,251,.98);border-left:1px solid #D5EADD;box-shadow:-20px 0 50px rgba(6,64,42,.16)}
.po .po-x{color:#486356}
.po .cp.escuro,.po .orz.escuro{color:#0D2A1D} .po .cp.escuro .cp-kpis div,.po .cp.escuro .cp-teste{background:#fff;border-color:#D5EADD} .po .cp.escuro .cp-kpis small,.po .cp.escuro .cp-row.cab{color:#6B8576} .po .cp.escuro .cp-row{border-color:#E3F1E9} .po .cp.escuro .cp-barra{background:#E3F1E9}
.po .orz.escuro{background:#FFF8E6;border-color:#EBC570} .po .orz.escuro .orz-c{border-color:#D5EADD;border-left-color:#00864E;background:#fff} .po .orz.escuro .orz-c.alta{border-left-color:#C9453B} .po .orz.escuro .orz-tx small,.po .orz.escuro .orz-vz{color:#486356}
@media (max-width:1180px){.po-lin,.po-lin.t3{grid-template-columns:1fr}.po-2c{grid-template-columns:1fr}}
@media (max-width:860px){
  .po{grid-template-columns:1fr;height:calc(100dvh - 120px)}
  .po-side{flex-direction:row;align-items:center;padding:8px;overflow:auto;border-right:0;border-bottom:1px solid var(--bd)}
  .po-brand,.po-me,.po-sys{display:none} .po-side nav{flex-direction:row;overflow:auto} .po-side nav button{white-space:nowrap;padding:8px 10px}
  .po-tr{grid-template-columns:minmax(120px,1.4fr) 60px 60px 70px} .po-tr span:nth-child(5),.po-tr span:nth-child(6){display:none}
}
`;
