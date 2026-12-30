// 🧊 Checklist → Adicionar projeto 3D
// Ação em massa (estagiários): os checklists já realizados, com a data, a situação (fábrica / montagem) e o cliente.
// Clicando no cliente, abrem os .promob dele; ao lado de cada um, "Anexar projeto 3D" recebe o DXF exportado do
// Promob (Exportar → Arquivo 3D). O 3D fica ligado ao checklist e às vendas dele — aparece para o montador.
// Servidor: RPC ck3d_lista (lista) e função promob-ler (lista dos arquivos, 3d-salvar, 3d-apagar).
import { useEffect, useMemo, useRef, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { anexar3d, apagar3d, baixarPromob, listarArquivos, type Alvo } from "../lib/promob/anexar3d";
import VisualizadorPromob from "../comp/VerPromob3D";

type Ck = { id: string; cliente: string; telefone: string; pedido: string; quando: string; projetista: string | null; vendas: string[];
  os: number | null; osStatus: string | null; montador: string | null; situacao: string; n3d: number; ultimo3d: string | null;
  vendaOrig?: { numero: string; vendedor: string | null; projetou: string | null; data: string | null } | null; montagemData?: string | null;
  leitura?: { promobs: number; legiveis: number; vazios: number; revisado_em: string; erro?: string | null; nomes?: any[] } | null;
  fechamento?: { ambientes: string[] | null; finalizado: string | null; assinado: string | null; realizado: string | null } | null };
/** já tem acesso ao 3D: DXF anexado, ou todos os .promob finais abrem no 3D (Casa Brasileira) */
const abre3d = (c: Ck) => !c.n3d && !!c.leitura && !c.leitura.erro && c.leitura.promobs > 0 && c.leitura.legiveis === c.leitura.promobs;
// 30/12/2026: projeto com Casa Brasileira + Luciane — o Casa Brasileira abre direto no 3D; o Luciane precisa do DXF.
// Pode subir só um: o checklist fica "3D parcial" (o montador já vê o que subiu) e só sai de "Faltam" quando todos estiverem.
const faltamLu = (c: Ck) => c.leitura && !c.leitura.erro ? Math.max(0, (c.leitura.vazios || 0) - c.n3d) : 0;
const tem3d = (c: Ck) => c.n3d > 0 ? faltamLu(c) === 0 : abre3d(c);
const parcial = (c: Ck) => c.n3d > 0 && faltamLu(c) > 0;
type Arq = { ref: string; nome: string; em: string; venda: string; origem: string; quem: string; final?: boolean; titulo?: string; vazio?: boolean; promob?: string; pecas?: number };

const SIT: Record<string, [string, string, string, number]> = { // rótulo, cor do texto, fundo, prioridade (menor = mais urgente)
  agendada: ["🔧 Montagem agendada", "#7a2e00", "#ffe2cc", 0],
  a_agendar: ["📅 Montagem a agendar", "#6b4a00", "#ffefb8", 1],
  pendencia: ["⚠️ Montagem com pendência", "#7a0019", "#ffe0e6", 2],
  fabrica: ["🏭 Em fábrica", "#1f3d75", "#e3ecff", 3],
  montado: ["✅ Montado", "#2f6f3c", "#e3f4e7", 4],
  cancelada: ["Montagem cancelada", "#555", "#eee", 5],
};
const dataBR = (s?: string | null) => { if (!s) return ""; const [d] = s.split("T"); const [a, m, dd] = d.split("-"); return `${dd}/${m}/${a.slice(2)}`; };
const dataHora = (s?: string) => { const d = new Date(s || ""); return isNaN(+d) ? "" : d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const copiar = (t: string, toast: (x: string) => void) => { navigator.clipboard?.writeText(t).then(() => toast("📋 Nome copiado: " + t), () => toast(t)); };
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Projeto3D() {
  const { toast } = useApp() as any;
  const [lista, setLista] = useState<Ck[] | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<"faltam" | "com" | "todos">("faltam");
  const [sit, setSit] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<"urgente" | "data" | "montagem">("urgente");
  const [projs, setProjs] = useState<string[]>([]);   // grupo de projetistas
  const [aberto, setAberto] = useState("");
  const [comoFazer, setComoFazer] = useState(() => { try { return localStorage.getItem("p3d_como") !== "0"; } catch { return true; } });

  const carregar = () => sb.rpc("ck3d_lista").then(({ data, error }: any) => { if (error) setErro(error.message); else { setErro(""); setLista(data || []); } });
  useEffect(() => { carregar(); }, []);

  // montado e cancelado ficam em segundo plano: fora do placar e da lista, a não ser que o chip seja escolhido
  const atras = (c: Ck) => c.situacao === "montado" || c.situacao === "cancelada";
  const ativos = (lista || []).filter(c => !atras(c));
  const tot = ativos.length, com = ativos.filter(tem3d).length, casaB = ativos.filter(abre3d).length;
  const vis = useMemo(() => {
    let l = lista || [];
    // o cliente aberto fica na lista mesmo depois de ganhar o 3D (ele ainda pode ter outros .promob para fazer)
    if (filtro === "faltam") l = l.filter(c => !tem3d(c) || c.id === aberto); else if (filtro === "com") l = l.filter(c => tem3d(c) || c.id === aberto);
    l = sit ? l.filter(c => c.situacao === sit) : l.filter(c => !atras(c));
    if (projs.length) l = l.filter(c => projs.includes(c.projetista || "—"));
    const q = semAcento(busca.trim());
    if (q) l = l.filter(c => semAcento([c.cliente, c.pedido, ...(c.vendas || []), c.projetista || "", c.montador || "", c.telefone || "", c.vendaOrig?.vendedor || ""].join(" ")).includes(q));
    if (ordem === "montagem") l = [...l].sort((a, b) => String(a.montagemData || "9999").localeCompare(String(b.montagemData || "9999")) || String(b.quando).localeCompare(String(a.quando)));
    if (ordem === "urgente") l = [...l].sort((a, b) => (SIT[a.situacao]?.[3] ?? 9) - (SIT[b.situacao]?.[3] ?? 9) || String(b.quando).localeCompare(String(a.quando)));
    return l;
  }, [lista, filtro, sit, busca, ordem, aberto, projs]);
  const listaProj = useMemo(() => { const m: Record<string, number> = {}; for (const c of lista || []) if (!atras(c) && !tem3d(c)) m[c.projetista || "—"] = (m[c.projetista || "—"] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); }, [lista]);
  const porSit = useMemo(() => { const m: Record<string, number> = {}; for (const c of lista || []) if (filtro === "todos" || (filtro === "faltam" ? !tem3d(c) : tem3d(c))) m[c.situacao] = (m[c.situacao] || 0) + 1; return m; }, [lista, filtro]);
  const [limite, setLimite] = useState(60);
  useEffect(() => setLimite(60), [filtro, sit, busca, ordem, projs]);

  const marcar3d = (id: string, n: number) => setLista(l => l && l.map(c => c.id === id ? { ...c, n3d: n } : c));

  return <div className="p3d">
    <style>{CSS}</style>
    <div className="topo">
      <div><h1>🧊 Adicionar projeto 3D</h1>
        <p>Checklists já realizados. Abra o cliente, veja os .promob dele e anexe o <b>projeto 3D (DXF)</b> de cada um. O 3D vai para o montador.</p></div>
      <button className="lnk" onClick={() => { const v = !comoFazer; setComoFazer(v); try { localStorage.setItem("p3d_como", v ? "1" : "0"); } catch { /* */ } }}>{comoFazer ? "Esconder o passo a passo" : "Ver o passo a passo"}</button>
    </div>
    {comoFazer && <ol className="como">
      <li><b>Escolha o cliente</b> na lista (os de montagem agendada vêm primeiro) e clique para abrir os .promob dele.</li>
      <li>No <b>Promob</b>, abra o projeto do cliente (o mesmo nome do .promob da lista).</li>
      <li>Vá em <b>Arquivo → Exportar → Arquivo 3D</b> e salve o <b>.dxf</b> do jeito aprovado (peça por peça), com o nome do cliente.</li>
      <li>Aqui, clique em <b>⬆ Anexar projeto 3D</b> ao lado daquele .promob e escolha o .dxf (pode escolher vários de uma vez). O 360 confere se o arquivo está certo.</li>
      <li>Clique em <b>Ver 3D</b> para conferir e passe para o próximo .promob. Cliente com vários .promob: um 3D para cada.</li>
    </ol>}

    <div className="placar">
      <div><b>{tot}</b><span>checklists em fábrica ou montagem</span></div>
      <div className="ok"><b>{com}</b><span>com 3D{casaB ? ` (${casaB} já abrem — Casa Brasileira)` : ""}</span></div>
      <div className="falta"><b>{tot - com}</b><span>faltam</span></div>
      <div className="barra"><i style={{ width: tot ? (com / tot) * 100 + "%" : 0 }} /><small>{tot ? Math.round((com / tot) * 100) : 0}% feito</small></div>
    </div>

    <div className="filtros">
      <div className="seg">{([["faltam", "Faltam 3D"], ["com", "Com 3D"], ["todos", "Todos"]] as const).map(([k, t]) => <button key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t}</button>)}</div>
      <input className="busca" placeholder="🔎 Cliente, venda, telefone, vendedor, projetista…" value={busca} onChange={e => setBusca(e.target.value)} />
      <select value={ordem} onChange={e => setOrdem(e.target.value as any)} aria-label="Ordem">
        <option value="urgente">Mais urgentes primeiro</option><option value="montagem">📅 Próxima montagem primeiro</option><option value="data">Data do checklist (mais novo)</option></select>
    </div>
    <div className="chips"><span style={{ alignSelf: "center", fontSize: 13, fontWeight: 700 }}>👷 Projetistas:</span>
      <button className="chip" aria-pressed={!projs.length} onClick={() => setProjs([])}>Todos</button>
      {listaProj.map(([n, q]) => <button key={n} className="chip" aria-pressed={projs.includes(n)} onClick={() => setProjs(p => p.includes(n) ? p.filter(x => x !== n) : [...p, n])}>{n} <small>({q} sem 3D)</small></button>)}
    </div>
    <div className="chips">
      <button className="chip" aria-pressed={!sit} onClick={() => setSit("")}>Em fábrica e montagem</button>
      {Object.entries(SIT).filter(([k]) => porSit[k]).map(([k, [t, cor, bg]]) =>
        <button key={k} className={"chip" + (k === "montado" || k === "cancelada" ? " atras" : "")} aria-pressed={sit === k} style={sit === k ? { background: bg, color: cor, borderColor: cor } : undefined} onClick={() => setSit(sit === k ? "" : k)}>{t} <small>({porSit[k]})</small></button>)}
    </div>

    {erro && <div className="aviso">{erro}</div>}
    {!lista && !erro && <div className="vazio">Carregando os checklists…</div>}
    {lista && !vis.length && <div className="vazio">{filtro === "faltam" && !busca && !sit ? "🎉 Todos os checklists já têm projeto 3D." : "Nenhum checklist com esse filtro."}</div>}

    <div className="lista">
      {vis.slice(0, limite).map(c => <Linha key={c.id} c={c} aberto={aberto === c.id} onAbrir={() => setAberto(aberto === c.id ? "" : c.id)} toast={toast} marcar3d={marcar3d} />)}
    </div>
    {vis.length > limite && <button className="mais" onClick={() => setLimite(limite + 60)}>Mostrar mais ({vis.length - limite} restantes)</button>}
  </div>;
}

function Linha({ c, aberto, onAbrir, toast, marcar3d }: { c: Ck; aberto: boolean; onAbrir: () => void; toast: (t: string) => void; marcar3d: (id: string, n: number) => void }) {
  const s = SIT[c.situacao] || [c.situacao, "#333", "#eee", 9];
  return <div className={"linha" + (aberto ? " aberta" : "") + (c.n3d ? " tem" : "")}>
    <button className="cab" onClick={onAbrir} aria-expanded={aberto}>
      <span className="data">{dataBR(c.quando)}<small>checklist</small></span>
      <span className="cli"><b>{c.cliente} <span role="button" tabIndex={0} className="copiar" title="Copiar o nome do cliente (para salvar o .dxf com ele)" onClick={e => { e.stopPropagation(); copiar(c.cliente, toast); }}>📋 copiar nome</span></b><small>{["venda " + [...new Set([c.pedido, ...(c.vendas || [])].filter(Boolean))].join(", "), c.projetista && "projetista do checklist " + c.projetista].filter(Boolean).join(" · ")}</small>
        {c.fechamento && (c.fechamento.ambientes || []).length > 0 && <small className="orig" style={{ color: "#486356" }}>🧾 Fechamento: <b>{c.fechamento.ambientes!.length} ambiente{c.fechamento.ambientes!.length > 1 ? "s" : ""}</b> ({c.fechamento.ambientes!.join(", ")}){c.leitura && !c.leitura.erro ? <> · <b>{c.leitura.promobs} .promob</b></> : null}{c.fechamento.finalizado ? " · finalizado " + dataBR(c.fechamento.finalizado) : ""}{c.fechamento.assinado ? " · contrato assinado" : ""}</small>}
        {c.vendaOrig && <small className="orig" title="Para achar o projeto original na pasta">📁 <b>{c.cliente}</b> · vendedor <b>{c.vendaOrig.vendedor || "—"}</b>
          {c.vendaOrig.projetou && !/^vendas\d*$/i.test(c.vendaOrig.projetou) ? <> · projeto de <b>{c.vendaOrig.projetou}</b></> : null}
          · venda {c.vendaOrig.numero} de <b>{c.vendaOrig.data ? dataBR(c.vendaOrig.data) : "—"}</b>
          {c.vendaOrig.vendedor && <span role="button" tabIndex={0} className="copiar" title="Copiar o nome do vendedor" onClick={e => { e.stopPropagation(); copiar(String(c.vendaOrig!.vendedor), toast); }}> 📋</span>}</small>}</span>
      <span className="sit" style={{ color: s[1], background: s[2] }}>{s[0]}{c.montagemData ? <small>📅 montagem {dataBR(c.montagemData)}</small> : null}{c.montador && c.situacao !== "fabrica" ? <small>{c.montador}</small> : null}</span>
      <span className={"d3 " + (tem3d(c) ? "sim" : "nao")}>{parcial(c) ? `⏳ 3D parcial · ${c.n3d} enviado${c.n3d > 1 ? "s" : ""}, falta ${faltamLu(c)}` : c.n3d ? `✓ ${c.n3d} projeto${c.n3d > 1 ? "s" : ""} 3D` : abre3d(c) ? "✓ abre no 3D (Casa Brasileira)" : "Sem 3D"}
        {c.leitura && !c.leitura.erro ? <small style={{ display: "block", fontWeight: 500 }}>{c.leitura.promobs} .promob{c.leitura.vazios ? ` · ${c.leitura.vazios} precisa(m) do DXF` : ""}</small> : null}</span>
      <span className="seta">{aberto ? "▲" : "▼"}</span>
    </button>
    {aberto && <Arquivos alvo={{ ck3d: c.id }} cliente={c.cliente} toast={toast} aoContar={n => marcar3d(c.id, n)} />}
  </div>;
}

/** os .promob do cliente e o projeto 3D de cada um (tela dos estagiários e aba "Projeto 3D" da ficha do projetista) */
export function Arquivos({ alvo, cliente, toast, aoContar }: { alvo: Alvo; cliente: string; toast: (t: string) => void; aoContar?: (n: number) => void }) {
  const { setModal } = useApp() as any;
  const [arqs, setArqs] = useState<Arq[] | null>(null);
  const [erro, setErro] = useState("");
  const [subindo, setSubindo] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);
  const escolhido = useRef<{ ref: string; nome: string }>({ ref: "", nome: "" });
  const chave = JSON.stringify(alvo);
  const carregar = () => listarArquivos(alvo).then(d => { setArqs(d.arquivos || []); setErro(""); aoContar?.((d.arquivos || []).filter((a: Arq) => a.origem === "3d").length); }).catch(e => setErro(e.message));
  useEffect(() => { carregar(); }, [chave]);

  // só os .promob da venda final do checklist (a que foi para a fábrica); o do vendedor não entra
  const doCk = (arqs || []).filter(a => a.origem !== "3d" && a.origem !== "venda");
  const promobs = doCk.some(a => a.final) ? doCk.filter(a => a.final) : doCk;
  const [baixando, setBaixando] = useState("");
  const nomeArq = (p: Arq) => /^anexoos_?-?\.promob$/i.test(p.nome) ? `${cliente} - ${p.titulo || "projeto"}.promob` : p.nome;
  const baixar = async (p: Arq) => { setBaixando(p.ref); try { await baixarPromob(alvo, p.ref, nomeArq(p)); toast("⬇ " + nomeArq(p) + " baixado — abra no Promob"); } catch (e: any) { toast(e.message); } setBaixando(""); };
  const tres = (arqs || []).filter(a => a.origem === "3d");
  const soltos = tres.filter(t => !t.promob || !promobs.some(p => p.ref === t.promob));

  const escolher = (ref: string, nome: string) => { escolhido.current = { ref, nome }; input.current?.click(); };
  // vários .dxf de uma vez (um projeto pode ter mais de um arquivo 3D): sobem um por um
  const subirVarios = async (fs: File[]) => {
    const erros: string[] = []; let ok = 0;
    for (let i = 0; i < fs.length; i++) { const r = await subir(fs[i], fs.length > 1 ? `(${i + 1} de ${fs.length}) ` : ""); if (r === true) ok++; else erros.push(r); }
    if (fs.length > 1) toast(`${ok} de ${fs.length} projetos 3D anexados`);
    if (erros.length) alert((fs.length > 1 ? "Não entrou:\n\n" : "") + erros.join("\n\n"));
  };
  const subir = async (f: File, pre = ""): Promise<true | string> => {
    const { ref, nome } = escolhido.current; const k = ref || "_";
    setSubindo(s => ({ ...s, [k]: pre + "Lendo o arquivo… 0%" }));
    let res: true | string = true;
    try {
      const r = await anexar3d(alvo, f, { promobRef: ref || undefined, promobNome: nome || undefined, titulo: (nome || f.name).replace(/\.(promob|dxf)$/i, ""),
        aoProgresso: p => setSubindo(s => ({ ...s, [k]: pre + (p >= 1 ? "Montando as peças…" : `Lendo o arquivo… ${Math.round(p * 100)}%`) })) });
      toast(`✓ ${f.name}: ${r.pecas} peças`);
      await carregar();
    } catch (e: any) { res = e.message || String(e); }
    setSubindo(s => { const x = { ...s }; delete x[k]; return x; });
    return res;
  };
  const ver = (ref: string) => setModal(<VisualizadorPromob {...alvo} refInicial={ref} onFechar={() => setModal(null)} />);
  const remover = async (t: Arq) => {
    if (!confirm(`Remover o projeto 3D "${t.nome}" deste cliente?\n\nO montador deixa de ver este 3D.`)) return;
    try { await apagar3d(alvo, t.ref.slice(3)); toast("Projeto 3D removido"); carregar(); } catch (e: any) { toast(e.message); }
  };
  const Tres = ({ t }: { t: Arq }) => <div className="tres">
    <span>✓ <b>{t.nome}</b> · {t.pecas || "?"} peças · {dataHora(t.em)}{t.quem ? " · " + t.quem : ""}</span>
    <button className="btn ver" onClick={() => ver(t.ref)}>🧊 Ver 3D</button>
    <button className="lnk red" onClick={() => remover(t)}>remover</button>
  </div>;
  const Botao = ({ refP, nome, temJa }: { refP: string; nome: string; temJa: boolean }) => {
    const st = subindo[refP || "_"];
    return st ? <span className="subindo">⏳ {st}</span>
      : <button className={"btn " + (temJa ? "sec" : "pri")} onClick={() => escolher(refP, nome)}>⬆ {temJa ? "Anexar mais arquivos 3D" : "Anexar projeto 3D"}</button>;
  };

  return <div className="p3d"><style>{CSS}</style><div className="corpo">
    <input ref={input} type="file" accept=".dxf" multiple style={{ display: "none" }} onChange={e => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) subirVarios(fs); }} />
    {erro && <div className="aviso">{erro}</div>}
    {!arqs && !erro && <div className="vazio">Buscando os .promob da venda no Exact…</div>}
    {arqs && <div className="conta"><b>{promobs.length} .promob</b> na venda final do checklist{promobs.length > 1 ? " — anexe o 3D de cada Luciane; o Casa Brasileira abre direto no 3D. Pode subir um agora e o outro depois: o que subir já aparece para o montador" : ""}
      <button className="lnk" onClick={() => copiar(cliente, toast)}>📋 copiar nome do cliente</button></div>}
    {arqs && !promobs.length && <div className="vazio">Nenhum .promob na venda do checklist. Procure o projeto no Promob pelo nome do cliente e anexe o 3D abaixo.</div>}
    {promobs.map(p => {
      const ts = tres.filter(t => t.promob === p.ref);
      return <div key={p.ref} className={"promob" + (ts.length || p.vazio === false ? " feito" : "")}>
        <div className="info">
          <b>📦 {p.titulo || p.nome.replace(/\.promob$/i, "")}</b>
          <small>{[p.nome, p.final ? "★ final do checklist" : p.origem === "venda" ? "do vendedor" : "checklist", p.venda && "venda " + p.venda, dataHora(p.em)].filter(Boolean).join(" · ")}</small>
          {p.vazio ? <span className="tag lu">{ts.length ? "Luciane · 3D enviado" : "Luciane · só a chave do Connect — precisa do 3D (⏳ pendente)"}</span> : p.vazio === false ? <span className="tag cb">✓ Casa Brasileira · abre direto no 3D — não precisa anexar</span> : null}
        </div>
        <div className="acoes"><button className="btn" disabled={baixando === p.ref} onClick={() => baixar(p)}>{baixando === p.ref ? "Baixando…" : "⬇ Baixar .promob"}</button>
          <Botao refP={p.ref} nome={p.nome} temJa={ts.length > 0} /></div>
        {ts.map(t => <Tres key={t.ref} t={t} />)}
      </div>;
    })}
    {arqs && (!promobs.length || soltos.length > 0) && <div className={"promob solto" + (soltos.length ? " feito" : "")}>
      <div className="info"><b>Projeto 3D sem .promob</b><small>{promobs.length ? "Anexado antes, sem escolher o .promob." : "Use só quando a venda não tem .promob."}</small></div>
      {!promobs.length ? <Botao refP="" nome="" temJa={soltos.length > 0} /> : <span />}
      {soltos.map(t => <Tres key={t.ref} t={t} />)}
    </div>}
  </div></div>;
}

const CSS = `
.p3d{max-width:1100px;color:#111}.p3d h1{margin:0 0 4px;font-size:24px}.p3d .topo{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}.p3d .topo p{margin:0;color:#555}
.p3d .como{background:#f4f7ff;border:2px solid #c9d6f5;border-radius:10px;padding:12px 14px 12px 34px;margin:12px 0;line-height:1.55}.p3d .como li{margin:2px 0}
.p3d .placar{display:grid;grid-template-columns:repeat(3,auto) 1fr;gap:10px;align-items:stretch;margin:12px 0}
.p3d .placar>div{border:2px solid #e3e3e3;border-radius:10px;padding:8px 14px}.p3d .placar b{display:block;font-size:26px;line-height:1.1}.p3d .placar span{font-size:13px;color:#555}
.p3d .placar .ok b{color:#2f6f3c}.p3d .placar .falta b{color:#c2002a}
.p3d .placar .barra{position:relative;display:flex;align-items:center;background:#f1f1f1;overflow:hidden;min-width:160px}.p3d .placar .barra i{position:absolute;left:0;top:0;bottom:0;background:#bfe5c8}.p3d .placar .barra small{position:relative;font-weight:800;font-size:15px}
.p3d .filtros{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0}
.p3d .seg{display:flex;border:2px solid #111;border-radius:8px;overflow:hidden}.p3d .seg button{min-height:40px;padding:0 14px;border:0;background:#fff;font-weight:700;cursor:pointer;color:#111}.p3d .seg button+button{border-left:2px solid #111}.p3d .seg button[aria-pressed=true]{background:#111;color:#fff}
.p3d .busca{flex:1 1 260px;min-height:40px;border:2px solid #ccc;border-radius:8px;padding:0 10px;font-size:15px}.p3d select{min-height:40px;border:2px solid #ccc;border-radius:8px;padding:0 8px;font-size:14px;background:#fff}
.p3d .chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 12px}.p3d .chip{min-height:34px;padding:0 12px;border:2px solid #e3e3e3;border-radius:999px;background:#fff;cursor:pointer;font-weight:600;font-size:13.5px;color:#111}.p3d .chip[aria-pressed=true]{border-color:#111}.p3d .chip small{opacity:.65}
.p3d .aviso{background:#fff1f3;border:2px solid #e4002b;border-radius:8px;padding:10px 12px;margin:8px 0}.p3d .vazio{color:#666;padding:14px;text-align:center}
.p3d .linha{border:2px solid #e3e3e3;border-radius:10px;margin-bottom:8px;background:#fff}.p3d .linha.tem{border-color:#bfe5c8}.p3d .linha.aberta{border-color:#111;box-shadow:0 2px 10px #0001}
.p3d .cab{width:100%;display:grid;grid-template-columns:72px minmax(0,1fr) auto auto 20px;gap:12px;align-items:center;padding:10px 12px;border:0;background:none;text-align:left;cursor:pointer;color:#111;font:inherit}
.p3d .cab .data{font-weight:800;font-size:15px;display:grid}.p3d .cab small{font-weight:500;font-size:12px;color:#666}
.p3d .cab .cli{display:grid;min-width:0}.p3d .cab .cli b{font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p3d .cab .cli small.orig{color:#155C9C;white-space:normal}.p3d .cab .cli small.orig b{font-size:12px;white-space:normal}
.p3d .cab .sit{border-radius:8px;padding:5px 10px;font-weight:700;font-size:13px;display:grid;white-space:nowrap}.p3d .cab .sit small{color:inherit;opacity:.8}
.p3d .cab .d3{border-radius:999px;padding:5px 11px;font-weight:800;font-size:13px;white-space:nowrap}.p3d .d3.sim{background:#e3f4e7;color:#2f6f3c}.p3d .d3.nao{background:#fff1f3;color:#c2002a}
.p3d .corpo{border-top:2px solid #eee;padding:10px 12px 12px;display:grid;gap:8px;background:#fafafa;border-radius:0 0 10px 10px}
.p3d .promob{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 12px;align-items:center;background:#fff;border:2px solid #e3e3e3;border-radius:10px;padding:10px 12px}.p3d .promob.feito{border-color:#bfe5c8;background:#f6fbf7}.p3d .promob.solto{border-style:dashed}
.p3d .promob .info{display:grid;gap:2px;min-width:0}.p3d .promob .info small{color:#666;overflow-wrap:anywhere}
.p3d .tag{justify-self:start;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:700;margin-top:2px}.p3d .tag.lu{background:#fff1d6;color:#7a4a00}.p3d .tag.cb{background:#e3ecff;color:#1f3d75}
.p3d .tres{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#e9f6ec;border-radius:8px;padding:6px 10px;font-size:14px}.p3d .tres span{flex:1 1 240px}
.p3d .btn{min-height:40px;padding:0 14px;border-radius:8px;font-weight:800;cursor:pointer;border:2px solid #111;background:#fff;color:#111;font-size:14px}.p3d .btn.pri{background:#e4002b;border-color:#e4002b;color:#fff}.p3d .btn.ver{min-height:34px;background:#111;color:#fff}
.p3d .subindo{font-weight:700;color:#7a4a00}
.p3d .lnk{background:none;border:0;color:#0b5cff;cursor:pointer;font-weight:700;min-height:36px}.p3d .lnk.red{color:#c2002a}
.p3d .copiar{font-size:12px;font-weight:700;color:#0b5cff;margin-left:8px;cursor:pointer;white-space:nowrap}.p3d .chip.atras{opacity:.6}
.p3d .conta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px}.p3d .acoes{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.p3d .mais{display:block;margin:10px auto;min-height:42px;padding:0 18px;border:2px solid #111;border-radius:8px;background:#fff;font-weight:800;cursor:pointer}
@media(max-width:760px){.p3d .placar{grid-template-columns:repeat(3,1fr)}.p3d .placar .barra{grid-column:1/-1;min-height:34px}
 .p3d .cab{grid-template-columns:56px minmax(0,1fr) 18px}.p3d .cab .sit,.p3d .cab .d3{grid-column:2/3;justify-self:start}.p3d .cab .seta{grid-row:1;grid-column:3}
 .p3d .promob{grid-template-columns:1fr}}
`;
