// Montagem · POR QUE A ASSISTÊNCIA NASCEU. O motivo quem escreve é o montador, em texto livre,
// dentro do pedido de peça no Exact. Aqui a gestão lê esse texto junto com as fotos do problema
// e carimba de quem foi: projetista, montagem, fábrica ou cliente.
// Sem isso o número de assistências existe, mas ninguém sabe o que corrigir.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { FotoViewer } from "../comp/Fotos";

const CLASSES: [string, string, string][] = [
  ["projetista", "📐 Projetista", "#6a4bb8"],
  ["montagem", "🔧 Montagem", "#b8762b"],
  ["fabrica", "🏭 Fábrica", "#1f7a9c"],
  ["cliente", "🙋 Cliente / mudança", "#5c6370"],
  ["indefinido", "❓ A apurar", "#8a8f98"],
];
const COR: Record<string, string> = Object.fromEntries(CLASSES.map(([k, , c]) => [k, c]));
const ROT: Record<string, string> = Object.fromEntries(CLASSES.map(([k, n]) => [k, n]));

// palpite a partir do que o montador escreveu — é só um atalho, quem decide é a pessoa
function sugestao(itens: any[]): string {
  const t = itens.map(i => (i.motivo || "") + " " + (i.peca || "")).join(" ").toLowerCase();
  if (/projetista|erro de venda|n[ãa]o solicitou|pediram menos|pediu errado|errou na medida/.test(t)) return "projetista";
  if (/mudan[çc]a de projeto|cliente quer|segundo a cliente/.test(t)) return "cliente";
  if (/furac[ãa]o que eu fiz|que eu fiz|recorte/.test(t)) return "montagem";
  if (/faltou|n[ãa]o veio|n[ãa]o foi|danificad|rachad|batid|molhad|estufa|defeito|soltando|menor|cor errada|veio inox/.test(t)) return "fabrica";
  return "";
}

type Per = "mes" | "ant" | "30" | "90" | "livre";
const iso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const br = (t: string) => t.slice(0, 10).split("-").reverse().join("/");
function periodo(p: Per): [string, string] {
  const h = iso(new Date()), atras = (n: number) => iso(new Date(Date.now() - n * 864e5));
  if (p === "ant") { const u = new Date(h.slice(0, 8) + "01T12:00:00"); u.setDate(0); const f = iso(u); return [f.slice(0, 8) + "01", f]; }
  return p === "30" ? [atras(29), h] : p === "90" ? [atras(89), h] : [h.slice(0, 8) + "01", h];
}
const PERS: [Per, string][] = [["mes", "Este mês"], ["ant", "Mês passado"], ["30", "30 dias"], ["90", "90 dias"], ["livre", "Escolher datas"]];
const ST: Record<string, string> = { ASSEMBLE_PENDING_SCHEDULE: "a agendar", ASSEMBLE_PENDING: "agendada", ASSEMBLE_WAITING_PARTS: "aguardando peça",
  ASSEMBLE_TECHNICAL_ASSISTANCE: "em assistência", ASSEMBLE_WAITING_ANALYSIS: "em análise", ASSEMBLE_APPROVED: "aprovada", ASSEMBLE_REJECTED: "reprovada", ASSEMBLE_SAIU: "encerrada" };
const SEM = "—";
const plural = (n: number, um: string, v: string) => n + " " + (n === 1 ? um : v);

async function exact(body: any) {
  const { data, error } = await sb.functions.invoke("assist-motivo", { body });
  if (error) { let m = "Não consegui ler o Exact agora"; try { m = (await (error as any).context?.json?.())?.erro || m; } catch { /* sem corpo */ } throw new Error(m); }
  if (data?.erro) throw new Error(data.erro);
  return data;
}
/** o que se sabe do problema: pedido de peça do montador → Tático → item da O.S. */
function linhas(x: any): { motivo: string; peca: string }[] {
  if (x.itens?.length) return x.itens;
  if (x.tatico?.length) return x.tatico.map((t: any) => ({ motivo: t.texto, peca: t.nome }));
  return (x.pecas || []).map((p: string) => ({ motivo: "", peca: p }));
}

function Fotos({ os }: { os: number }) {
  const { toast } = useApp() as any;
  const [l, setL] = useState<any[]>([]), [ver, setVer] = useState(false), [indo, setIndo] = useState(false);
  async function abrir() {
    if (l.length) return setVer(true);
    setIndo(true);
    try { const r = await exact({ fotos: os }); setL(r.fotos || []); if (r.fotos?.length) setVer(true); else toast("Esta assistência não tem foto do problema no Exact"); } catch (e: any) { toast(e.message); }
    setIndo(false);
  }
  return <><button className="btn ghost sm" disabled={indo} onClick={abrir}>{indo ? "Buscando…" : "📷 Fotos do problema"}</button>
    {ver && <FotoViewer fotos={l as any} onFechar={() => setVer(false)} />}</>;
}

export function AssistMotivo() {
  const { toast, preset } = useApp() as any;
  const [per, setPer] = useState<Per>("30");
  const [[de, ate], setDatas] = useState<[string, string]>(() => periodo("30"));
  const [lista, setLista] = useState<any[] | null>(null);
  const [tipo, setTipo] = useState<"proj" | "linha" | "">("proj");
  const [filtro, setFiltro] = useState(""), [proj, setProj] = useState(""), [vend, setVend] = useState(""), [mont, setMont] = useState(""), [sit, setSit] = useState("");
  const [q, setQ] = useState(""), [max, setMax] = useState(20);
  const [obs, setObs] = useState<Record<number, string>>({});
  const [indo, setIndo] = useState(0);
  const [lendo, setLendo] = useState<{ n: number; de: number } | null>(null), [falha, setFalha] = useState("");
  const tentou = useRef(new Set<number>()), ocupado = useRef(false), vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  // veio da jornada do cliente clicando na assistência: abre procurando aquela O.S.
  useEffect(() => { if (preset?.os) { setQ(String(preset.os)); setFiltro(""); setProj(""); setVend(""); setMont(""); setSit(""); setTipo(""); setPer("livre"); setDatas([iso(new Date(Date.now() - 364 * 864e5)), iso(new Date())]); } }, [preset?.os]);
  useEffect(() => {
    let ok = true; setLista(null); setFalha(""); tentou.current.clear();
    if (!de || !ate || ate < de) { setLista([]); return; }
    sb.rpc("mt_assist_painel", { p_de: de, p_ate: ate }).then(({ data, error }: any) => { if (!ok) return; if (error) { toast(error.message); setLista([]); } else setLista(data || []); });
    return () => { ok = false; };
  }, [de, ate]);
  useEffect(() => { setMax(20); }, [de, ate, tipo, filtro, proj, vend, mont, sit, q]);

  async function classificar(os: number, classe: string) {
    setIndo(os);
    const { error } = await sb.rpc("mt_assist_classificar", { p_os: os, p_classe: classe, p_obs: obs[os] || null });
    setIndo(0);
    if (error) return toast(error.message);
    toast("Responsabilidade registrada");
    setLista(l => (l || []).map(x => x.os === os ? { ...x, classe, classe_obs: obs[os] || null, classe_quem: "você", classe_em: new Date().toISOString() } : x));
  }

  const fechada = (x: any) => !!x.saiu || x.status === "ASSEMBLE_APPROVED";
  const doTipo = useMemo(() => (lista || []).filter(x => !tipo || (tipo === "proj") === !!x.planejado), [lista, tipo]);
  // tudo menos o projetista: é a base do quadro de projetistas
  const base = useMemo(() => {
    const t = q.trim().toLowerCase();
    return doTipo.filter(x => (!filtro || (filtro === "sem" ? !x.classe : x.classe === filtro)) && (!vend || (x.vendedor || SEM) === vend) && (!mont || (x.montador || SEM) === mont)
      && (!sit || (sit === "fechada") === fechada(x))
      && (!t || [x.cliente, x.venda, x.os, x.montador, x.projetista, x.titulo, ...linhas(x).flatMap(i => [i.motivo, i.peca])].join(" ").toLowerCase().includes(t)));
  }, [doTipo, filtro, vend, mont, sit, q]);
  const vistas = useMemo(() => base.filter(x => !proj || (x.projetista || SEM) === proj), [base, proj]);
  const quadro = useMemo(() => {
    const m = new Map<string, any>();
    base.forEach(x => { const k = x.projetista || SEM, g = m.get(k) || { k, n: 0, aberta: 0, resp: 0, cli: new Set() }; g.n++; if (!fechada(x)) g.aberta++; if (x.classe === "projetista") g.resp++; g.cli.add(x.cliente); m.set(k, g); });
    return [...m.values()].sort((a, b) => Number(a.k === SEM) - Number(b.k === SEM) || b.n - a.n);
  }, [base]);
  const conta = (k: string) => doTipo.filter(x => k === "sem" ? !x.classe : x.classe === k).length;
  const opcoes = (campo: string) => [...doTipo.reduce((m, x) => m.set(x[campo] || SEM, (m.get(x[campo] || SEM) || 0) + 1), new Map<string, number>())].sort((a: any, b: any) => a[0].localeCompare(b[0])) as [string, number][];

  // o texto do montador fica no Exact: lê de 12 em 12 e o 360 guarda
  async function ler(ids: number[]) {
    if (ocupado.current || !ids.length) return;
    ocupado.current = true; ids.forEach(i => tentou.current.add(i)); setFalha("");
    try {
      for (let i = 0; i < ids.length && vivo.current; i += 12) {
        setLendo({ n: i, de: ids.length });
        const r = (await exact({ os: ids.slice(i, i + 12) })).os || {};
        setLista(l => l && l.map(x => r[x.os] ? { ...x, lido: true, itens: r[x.os].pedidos || [], tatico: r[x.os].tatico || [] } : x));
      }
    } catch (e: any) { setFalha(e.message); }
    ocupado.current = false; setLendo(null);
  }
  const naTela = vistas.slice(0, max);
  const faltaTela = naTela.filter(x => !x.lido && !tentou.current.has(x.os)).map(x => x.os).join(",");
  useEffect(() => { if (!faltaTela || lendo || falha) return; const t = setTimeout(() => ler(faltaTela.split(",").map(Number)), 500); return () => clearTimeout(t); }, [faltaTela, lendo, falha]);
  const porLer = vistas.filter(x => !x.lido && !tentou.current.has(x.os)).map(x => x.os);
  const temFiltro = !!(filtro || proj || vend || mont || sit || q);
  const limpar = () => { setFiltro(""); setProj(""); setVend(""); setMont(""); setSit(""); setQ(""); };

  return <section className="view active">
    <style>{CSS}</style>
    <div className="view-head"><div><h2>🧩 Assistências: motivo e responsabilidade</h2>
      <p className="hint">Todas as assistências abertas no período, por projetista. O motivo é o que o montador escreveu no Exact.</p></div></div>

    <div className="am-filtros">
      <div className="am-l1">
        <div className="am-seg">{PERS.map(([k, n]) => <button key={k} className={per === k ? "on" : ""} onClick={() => { setPer(k); if (k !== "livre") setDatas(periodo(k)); }}>{n}</button>)}</div>
        {per === "livre" ? <div className="am-datas"><label>De <input type="date" value={de} max={ate} onChange={e => e.target.value && setDatas([e.target.value, ate])} /></label><label>até <input type="date" value={ate} min={de} onChange={e => e.target.value && setDatas([de, e.target.value])} /></label></div>
          : <span className="am-de">{br(de)} a {br(ate)}</span>}
      </div>
      <div className="am-grade">
        <label className="am-busca"><span>Buscar</span><input type="search" placeholder="Cliente, venda, O.S., peça ou motivo" value={q} onChange={e => setQ(e.target.value)} /></label>
        <label><span>Tipo de venda</span><select value={tipo} onChange={e => { setTipo(e.target.value as any); setProj(""); }}><option value="proj">Planejado (projeto)</option><option value="linha">Linha pronta</option><option value="">Todas</option></select></label>
        <label><span>Projetista</span><select value={proj} onChange={e => setProj(e.target.value)}><option value="">Todos</option>{opcoes("projetista").map(([v, n]) => <option key={v} value={v}>{v === SEM ? "Não identificado" : v} ({n})</option>)}</select></label>
        <label><span>Vendedor</span><select value={vend} onChange={e => setVend(e.target.value)}><option value="">Todos</option>{opcoes("vendedor").map(([v, n]) => <option key={v} value={v}>{v === SEM ? "Sem vendedor" : v} ({n})</option>)}</select></label>
        <label><span>Montador</span><select value={mont} onChange={e => setMont(e.target.value)}><option value="">Todos</option>{opcoes("montador").map(([v, n]) => <option key={v} value={v}>{v === SEM ? "Sem montador" : v} ({n})</option>)}</select></label>
        <label><span>Andamento</span><select value={sit} onChange={e => setSit(e.target.value)}><option value="">Todos</option><option value="aberta">Em aberto</option><option value="fechada">Encerrada</option></select></label>
        <label><span>De quem foi</span><select value={filtro} onChange={e => setFiltro(e.target.value)}><option value="">Todas</option><option value="sem">A classificar ({conta("sem")})</option>{CLASSES.map(([k, n]) => <option key={k} value={k}>{n} ({conta(k)})</option>)}</select></label>
      </div>
    </div>

    {lista === null ? <p className="hint">Carregando…</p> : <>
      {tipo !== "linha" && quadro.length > 0 && <div className="am-quadro">
        {quadro.map(g => <button key={g.k} className={"am-pj" + (proj === g.k ? " on" : "") + (g.k === SEM ? " nid" : "")} onClick={() => setProj(proj === g.k ? "" : g.k)}>
          <b>{g.k === SEM ? "Não identificado" : g.k}</b><strong>{g.n}</strong>
          <small>{plural(g.cli.size, "cliente", "clientes")} · {g.aberta} em aberto</small>
          {g.resp > 0 && <small className="am-resp">{plural(g.resp, "marcada", "marcadas")} como erro do projetista</small>}
        </button>)}
      </div>}

      <div className="am-conta"><span><b>{plural(vistas.length, "assistência", "assistências")}</b>{proj ? " · " + (proj === SEM ? "projetista não identificado" : proj) : ""}</span>
        {temFiltro && <button className="am-link" onClick={limpar}>Limpar filtros</button>}
        <i />
        {lendo ? <span className="hint">Lendo motivos no Exact… {lendo.n} de {lendo.de}</span>
          : falha ? <button className="am-link" onClick={() => { tentou.current.clear(); setFalha(""); }}>{falha}. Tentar de novo</button>
          : porLer.length > 0 && <button className="btn ghost sm" onClick={() => ler(porLer)}>Ler o motivo de todas ({porLer.length})</button>}
      </div>

      {vistas.length === 0 ? <p className="hint">Nenhuma assistência com esses filtros.</p> : naTela.map(x => {
        const ls = linhas(x), sug = x.classe ? "" : sugestao(ls);
        return <div key={x.os} className="am-cx">
          <div className="am-cab">
            <div><b>{x.cliente}</b><small>Venda {x.venda || "—"} · {x.titulo} · aberta em {br(iso(new Date(x.criado)))} · {ST[x.status] || (fechada(x) ? "encerrada" : "em aberto")}</small></div>
            {x.classe ? <span className="am-sel" style={{ background: COR[x.classe] }}>{ROT[x.classe]}</span> : <span className="am-sel am-pend">a classificar</span>}
          </div>
          <div className="am-ids">
            {x.planejado && <span>Projetista <b>{x.projetista || "não identificado"}</b>{x.fonte === "ficha" && <em title="A venda não diz quem incluiu; o nome veio da ficha de checklist deste cliente"> (pela ficha do checklist)</em>}</span>}
            <span>Vendedor <b>{x.vendedor || "—"}</b></span><span>Montador <b>{x.montador || "—"}</b></span>
          </div>
          {ls.length ? <div className="am-mot">{ls.map((i, k) => <div key={k}><p>{i.motivo || i.peca || "—"}</p>{i.motivo && i.peca && <small>Peça: {i.peca}</small>}</div>)}</div>
            : <p className="am-vazio">{x.lido ? "O montador não escreveu motivo no pedido de peça." : tentou.current.has(x.os) && !lendo ? "Não consegui ler o motivo no Exact." : "Motivo ainda não lido no Exact."}</p>}
          <div className="am-acao">
            <span className="am-lab">De quem foi?</span>
            {CLASSES.map(([k, n, c]) => <button key={k} disabled={indo === x.os} className={"am-b" + (x.classe === k ? " on" : "") + (sug === k ? " sug" : "")} title={sug === k ? "Sugestão pelo texto do montador" : undefined}
              style={x.classe === k ? { background: c, borderColor: c, color: "#fff" } : undefined} onClick={() => classificar(x.os, k)}>{n}{sug === k ? " · sugestão" : ""}</button>)}
            <input className="am-obs" placeholder="Observação (opcional)" value={obs[x.os] ?? x.classe_obs ?? ""} onChange={e => setObs(o => ({ ...o, [x.os]: e.target.value }))} />
            <Fotos os={x.os} />
          </div>
          {x.classe && <div className="am-quem">Marcado por {x.classe_quem || "—"} em {new Date(x.classe_em).toLocaleString("pt-BR")}</div>}
        </div>;
      })}
      {vistas.length > max && <button className="btn ghost am-mais" onClick={() => setMax(m => m + 20)}>Mostrar mais ({vistas.length - max})</button>}
    </>}
  </section>;
}

const CSS = `
.am-filtros{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin:10px 0 14px;display:grid;gap:13px}
.am-l1{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.am-seg{display:flex;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:3px;gap:2px;max-width:100%;overflow-x:auto}
.am-seg button{border:0;background:none;color:var(--ink-soft);font:inherit;font-size:13px;font-weight:600;padding:7px 13px;border-radius:8px;cursor:pointer;white-space:nowrap}
.am-seg button.on{background:var(--primary);color:var(--primary-ink)}
.am-de{font-size:13px;color:var(--ink-faint)}
.am-datas{display:flex;gap:10px;flex-wrap:wrap}.am-datas label{font-size:13px;color:var(--ink-soft);display:flex;gap:6px;align-items:center}
.am-grade{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}
.am-grade label{display:grid;gap:4px;min-width:0}.am-grade .am-busca{grid-column:span 2}
.am-grade label>span{font-size:12px;font-weight:600;color:var(--ink-soft)}
.am-filtros input,.am-filtros select{width:100%;box-sizing:border-box;height:40px;padding:0 11px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:14px;min-width:0}
.am-datas input{width:auto}
.am-quadro{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:10px;margin-bottom:14px}
.am-pj{text-align:left;display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:baseline;align-content:start;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:11px 13px;cursor:pointer;color:var(--ink);font:inherit}
.am-pj.on{border-color:var(--primary);box-shadow:0 0 0 1px var(--primary)}
.am-pj.nid{border-style:dashed}.am-pj b{font-size:14px}.am-pj strong{font-size:21px}
.am-pj small{grid-column:1/-1;font-size:12px;color:var(--ink-faint)}.am-pj small.am-resp{color:var(--danger)}
.am-conta{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:10px;font-size:14px}.am-conta i{flex:1}
.am-link{border:0;background:none;color:var(--primary);font:inherit;font-size:13px;font-weight:600;cursor:pointer;padding:4px 0;text-align:left}
.am-cx{border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:14px 16px;margin-bottom:12px}
.am-cab{display:flex;gap:10px;align-items:flex-start;justify-content:space-between}
.am-cab b{font-size:15.5px;display:block}.am-cab small{color:var(--ink-faint);font-size:12.5px}
.am-ids{display:flex;gap:4px 18px;flex-wrap:wrap;margin:7px 0 10px;font-size:13px;color:var(--ink-soft)}.am-ids b{color:var(--ink)}.am-ids em{font-style:normal;color:var(--ink-faint)}
.am-sel{color:#fff;border-radius:99px;padding:4px 11px;font-size:12px;font-weight:700;white-space:nowrap}
.am-sel.am-pend{background:var(--surface-2);color:var(--ink-faint);border:1px dashed var(--line)}
.am-mot{display:grid;gap:8px;background:var(--surface-2);border-radius:10px;padding:10px 13px;margin-bottom:11px}
.am-mot p{margin:0;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}.am-mot small{font-size:12.5px;color:var(--ink-faint)}
.am-vazio{font-size:13px;color:var(--ink-faint);margin:0 0 11px}
.am-acao{display:flex;gap:7px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--line-soft);padding-top:11px}
.am-lab{font-size:13px;font-weight:600;color:var(--ink-soft);margin-right:3px}
.am-b{border:1px solid var(--line);background:var(--surface-2);color:var(--ink);padding:7px 12px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer}
.am-b.sug{border-style:dashed;border-color:var(--primary)}
.am-obs{flex:1;min-width:180px;padding:7px 11px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:13px}
.am-quem{font-size:12px;color:var(--ink-faint);margin-top:7px}
.am-mais{display:block;margin:4px auto 20px}
@media(max-width:1000px){.am-grade{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.am-quadro{grid-template-columns:1fr 1fr}.am-cab{flex-wrap:wrap}}
`;
