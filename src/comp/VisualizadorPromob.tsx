// Visualizador 3D do Promob — tela cheia, aberto pela área do projetista (id = chamado do checklist)
// ou pelo app do montador (os = O.S.), ou por qualquer atendimento com venda (chamado = id do atendimento). Abre sozinho o .promob FINAL (o que o projetista subiu na venda
// lançada pelo checklist); os outros .promob da venda ficam na lista para escolher.
// Servidor: função promob-ler (acao "lista" e "abrir"). Núcleo 3D: src/lib/promob/visualizador.ts
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { criarVisualizador } from "../lib/promob/visualizador";
import { sb } from "../lib/supabase";

// mesmo critério da função promob-ler: ambiente pelo tipo de módulo que ele tem
const NAO_MOVEL = /^(default|geometria|prateleiras|acess[oó]rios|decore|pontos|portas de passagem|rodap|ilumina|luz|catalog|teto|piso|parede|janela|porta|item \d)/i;
function tituloAmbiente(a: any): string {
  const n = new Map<string, number>();
  for (const p of a?.pecas || []) {
    if (p.nivel !== 0 || p.oculta) continue;
    let c = String(p.camada || "").replace(/\s*-\s*(frentes|simbologia|portas.*|vista.*)$/i, "").trim();
    if (!c || NAO_MOVEL.test(c)) continue;
    if (!/\s/.test(c)) c = c.replace(/s$/i, "");
    n.set(c, (n.get(c) || 0) + 1);
  }
  return [...n].sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]).join(" + ");
}
type Arq = { ref: string; nome: string; em: string; venda: string; origem: "checklist" | "venda" | "360" | "3d"; quem: string; final?: boolean; titulo?: string; vazio?: boolean; pecas?: number };
type Info = { i: number; nome: string; codigo: string; grupo: string; largura: number; altura: number; profundidade: number; doChao: number; topo: number; abre: string; modulo: { i: number; nome: string } | null; caminho: { i: number; nome: string }[]; acabamento?: string; descricao?: string };
type Medida = { total: number; vertical: number; horizontal: number };

const VISTAS = [["3d", "3D"], ["frente", "Frente"], ["planta", "Planta"], ["promob", "Igual ao Promob"]] as const;
const GRUPOS = [
  ["frente", "Portas e frentes", "#b98a5e"], ["caixa", "Caixa", "#efe9df"], ["ferragem", "Ferragens", "#8c9196"],
  ["eletrica", "Pontos elétricos/hidráulicos", "#ffb400"], ["abertura", "Portas/janelas da casa", "#c9d6df"],
  ["paredes", "Paredes", "#e4e1db"], ["teto", "Teto/forro", "#dedbd5"],
] as const;
const ABRE: Record<string, string> = { Sliding: "de correr", Door: "de giro", Drawer: "gaveta" };
const n = (v: number) => Math.round(v).toLocaleString("pt-BR");
const dataHora = (s: string) => { const d = new Date(s); return isNaN(+d) ? "" : d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const ORIGEM: Record<string, string> = { checklist: "final do checklist", "360": "subido no 360 pelo checklist", venda: "da venda (vendedor)", "3d": "projeto 3D (DXF do Promob)" };

async function chamar(body: any) {
  const { data, error } = await sb.functions.invoke("promob-ler", { body });
  if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* */ } throw new Error(m || "Não foi possível abrir o projeto"); }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

// escolher: modo "qual é a peça?" (assistência no app do montador) — toca na peça e usa ela no pedido
export default function VisualizadorPromob({ id, os, chamado, ck3d, refInicial, onFechar, escolher }: { id?: string; os?: number; chamado?: string; ck3d?: string; refInicial?: string; onFechar: () => void; escolher?: (p: any) => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const viz = useRef<any>(null);
  const [arqs, setArqs] = useState<Arq[] | null>(null);
  const [ref, setRef] = useState(refInicial || "");
  const [cena, setCena] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [abrindo, setAbrindo] = useState(false);
  const [amb, setAmb] = useState(0);
  const [vista, setVista] = useState("3d");
  const [mostra, setMostra] = useState<Record<string, boolean>>({ frente: true, caixa: true, ferragem: true, eletrica: true, abertura: true, paredes: true, teto: false, fora: false });
  const [sel, setSel] = useState<Info | null>(null);
  const [medindo, setMedindo] = useState(false);
  const [medidas, setMedidas] = useState<Medida[]>([]);
  const [dica, setDica] = useState("");
  const [tiradas, setTiradas] = useState(0);
  const [tirando, setTirando] = useState(false);
  const [modulos, setModulos] = useState<any[]>([]);
  const [acabs, setAcabs] = useState<{ nome: string; n: number; cor: string; vidro: boolean }[]>([]);
  const [acabSel, setAcabSel] = useState("");
  const [fora, setFora] = useState(0);
  const [verImagem, setVerImagem] = useState(false);
  const [painel, setPainel] = useState(true);

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);

  // 1) quais .promob existem (venda + vendas do checklist do mesmo cliente) — o final já vem marcado
  useEffect(() => {
    let vivo = true;
    chamar({ acao: "lista", id, os, chamado, ck3d }).then(d => {
      if (!vivo) return;
      const l: Arq[] = d.arquivos || [];
      setArqs(l);
      if (!refInicial) { const f = l.find(a => a.final) || l[0]; if (f) setRef(f.ref); }
    }).catch(e => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [id, os, chamado, ck3d]);

  // 2) lê o arquivo escolhido
  useEffect(() => {
    if (!ref) return;
    let vivo = true; setAbrindo(true); setCena(null); setErro(""); setAmb(0);
    chamar({ acao: "abrir", id, os, chamado, ck3d, ref }).then(d => {
      if (!vivo) return;
      setCena(d);
      const t = [...new Set((d?.ambientes || []).map(tituloAmbiente).filter(Boolean))].join(" · ");
      setArqs(l => l && l.map(x => x.ref === ref ? { ...x, titulo: x.titulo || t, vazio: !!d?.vazio } : x));
    }).catch(e => vivo && setErro(e.message)).finally(() => vivo && setAbrindo(false));
    return () => { vivo = false; };
  }, [ref]);

  // 3) monta o 3D do ambiente
  useEffect(() => {
    const a = cena?.ambientes?.[amb];
    if (!a || !caixa.current) return;
    const inicial = a.camera ? "promob" : "3d"; // abre no mesmo ângulo em que o projeto foi salvo no Promob
    const v = criarVisualizador(caixa.current, a, {
      THREE, OrbitControls, vistaInicial: inicial,
      aoSelecionar: (p: Info | null) => { setSel(p); if (p) setPainel(true); },
      aoMedir: (m: any) => {
        if (m.etapa === 1) setDica(m.canto ? "Primeiro ponto no canto da peça. Toque no segundo." : "Primeiro ponto marcado. Toque no segundo.");
        if (m.etapa === 2) setDica("Medida feita. Toque em mais dois pontos para outra.");
        if (m.lista) setMedidas(m.lista);
      },
      aoTirar: (k: number) => setTiradas(k),
    });
    viz.current = v;
    Object.entries(mostra).forEach(([k, on]) => v.mostrar(k, on));
    setModulos(v.modulos().filter((m: any) => m.pecas > 0).sort((x: any, y: any) => x.abertura - y.abertura || x.fora - y.fora || y.largura - x.largura));
    setFora(v.pecas.filter((p: any) => p.desenhar && p.fora).length);
    setAcabs(v.acabamentos?.() || []); setAcabSel("");
    setSel(null); setTiradas(0); setTirando(false); setMedidas([]); setVista(inicial); setMedindo(false); setDica("");
    return () => { v.destruir(); viz.current = null; };
  }, [cena, amb]);

  const alternar = (k: string) => setMostra(m => { const on = !m[k]; viz.current?.mostrar(k, on); return { ...m, [k]: on }; });
  const trocarVista = (k: string) => { setVista(k); viz.current?.vista(k); };
  const trena = () => { const on = !medindo; setMedindo(on); setTirando(false); viz.current?.medir(on); setDica(on ? "Toque no primeiro ponto. Perto de um canto, a trena encaixa nele." : ""); };
  // modo para o montador ver por dentro: cada toque tira a peça tocada (porta, frente, granito, tampo, prateleira…)
  const modoTirar = () => { const on = !tirando; setTirando(on); setMedindo(false); viz.current?.medir(false); viz.current?.tirarModo(on); setSel(null);
    setDica(on ? "Toque nas peças que quer tirar da vista (porta, granito, tampo…). Toque em “Pronto” para voltar." : ""); };

  const atual = arqs?.find(x => x.ref === ref);
  const a = cena?.ambientes?.[amb];
  const temFinal = !!arqs?.some(x => x.final);
  const legivel = (t?: string) => !!t && /[\p{L}\d]/u.test(t) ? t : "";
  // vários arquivos com o mesmo nome (ex.: AnexoOS_-.promob): mostra o que tem em cada um
  const rotulo = (x: Arq, k: number) => (x.origem === "3d" ? "🧊 PROJETO 3D · " : x.final ? "★ FINAL · " : x.origem === "venda" ? "vendedor · " : "checklist · ")
    + (x.titulo || (arqs!.filter(y => y.nome === x.nome).length > 1 ? `Arquivo ${arqs!.length - k} (abrir para ver)` : x.nome.replace(/\.promob$/i, "")))
    + (x.vazio ? " · sem desenho" : "") + (x.em ? " · " + dataHora(x.em) : "");

  return <div className="pmb">
    <style>{CSS}</style>
    <header>
      <div className="tt">
        <h2>🧊 {legivel(a?.nome) || (a && tituloAmbiente(a)) || atual?.titulo || legivel(atual?.nome?.replace(/\.(promob|dxf)$/i, "").replace(/^AnexoOS_?-?$/i, "")) || "Projeto em 3D"}</h2>
        <small>{[atual && ORIGEM[atual.origem], atual?.venda && "venda " + atual.venda, atual?.quem && atual.origem !== "venda" ? atual.quem.replace(/^checklist\./i, "") : "", atual?.em && dataHora(atual.em), cena?.info?.biblioteca].filter(Boolean).join(" · ")}</small>
      </div>
      {arqs && arqs.length > 1 && <select value={ref} onChange={e => setRef(e.target.value)} aria-label="Arquivo .promob">
        {arqs.map((x, k) => <option key={x.ref} value={x.ref}>{rotulo(x, k)}</option>)}
      </select>}
      {cena?.ambientes?.length > 1 && <select value={amb} onChange={e => setAmb(+e.target.value)} aria-label="Ambiente">
        {cena.ambientes.map((x: any, k: number) => <option key={k} value={k}>{legivel(x.nome) || `Ambiente ${k + 1}`}</option>)}</select>}
      {cena?.miniatura && <button className="lnk" onClick={() => setVerImagem(true)}>Imagem do Promob</button>}
      <button className="fechar" onClick={onFechar} aria-label="Fechar">✕</button>
    </header>

    {atual && atual.origem === "venda" && <p className="aviso">⚠️ {temFinal ? "Este é o projeto do vendedor, não o final." : "Ainda não tem .promob final do checklist nesta venda — este é o projeto do vendedor e pode ter mudado no checklist."}</p>}
    {erro && <p className="aviso">{erro}</p>}
    {!erro && arqs && !arqs.length && <p className="aviso neutro">Nenhum arquivo .promob anexado nesta venda nem na venda do checklist.</p>}
    {!erro && (!arqs || abrindo) && <p className="aviso neutro">{!arqs ? "Procurando os arquivos .promob da venda…" : "Abrindo o projeto em 3D… (arquivo grande demora uns segundos na primeira vez)"}</p>}
    {cena?.vazio && <p className="aviso">Este .promob não traz o desenho: tem só o cabeçalho e uma chave{cena.info?.bibliotecaId ? ` (biblioteca ${cena.info.bibliotecaId})` : ""}. O projeto ficou só na nuvem do Promob Connect (acontece com a Luciane). {arqs?.some(x => x.origem === "3d") ? "Abra o PROJETO 3D na lista acima." : "Falta anexar o projeto 3D (DXF) deste cliente."}</p>}

    {a && <>
      <div className="barra">
        <div className="seg">{VISTAS.map(([k, t]) => <button key={k} aria-pressed={vista === k} onClick={() => trocarVista(k)}>{t}</button>)}</div>
        {GRUPOS.map(([k, t, c]) => <button key={k} className="chip" aria-pressed={mostra[k]} onClick={() => alternar(k)}><i style={{ background: c }} />{t}</button>)}
        {fora > 0 && <button className="chip" aria-pressed={mostra.fora} onClick={() => alternar("fora")}><i style={{ background: "#ffd2d9" }} />Fora do ambiente ({fora})</button>}
        <button className="acao tira" aria-pressed={tirando} onClick={modoTirar}>{tirando ? "✔ Pronto" : "✋ Tirar peças"}</button>
        <button className="acao" aria-pressed={medindo} onClick={trena}>{medindo ? "Medindo…" : "📏 Medir"}</button>
      </div>
      {acabs.length > 0 && <div className="barra acabs"><span className="rot">Acabamentos:</span>
        {acabs.map(x => <button key={x.nome} className="chip" aria-pressed={acabSel === x.nome}
          title={acabSel === x.nome ? "Mostrar tudo" : "Destacar só " + x.nome}
          onClick={() => { const v = acabSel === x.nome ? "" : x.nome; setAcabSel(v); viz.current?.destacarAcabamento(v); }}>
          <i style={{ background: x.cor, opacity: x.vidro ? 0.6 : 1, outline: x.vidro ? "1px dashed #7a8b90" : undefined }} />{x.nome} <small>({x.n})</small></button>)}
      </div>}
    </>}
    <div className="corpo" style={{ display: a ? undefined : "none" }}>
      <div className="v3d" ref={caixa}>{dica && <div className="dica">{dica}</div>}
        <button className="mostrapainel" onClick={() => setPainel(p => !p)}>{painel ? "Esconder medidas" : "Ver medidas"}</button>
        <div className="tirar">
          {escolher && sel && <button style={{ background: "#b45309", color: "#fff", fontWeight: 800 }} onClick={() => {
            const ambNome = cena?.ambientes?.[amb]?.nome || "";
            escolher({ nome: sel.nome, codigo: sel.codigo || "", modulo: sel.modulo && sel.modulo.i !== sel.i ? sel.modulo.nome : "", ambiente: legivel(ambNome) || "",
              medidas: `${n(sel.largura)} × ${n(sel.altura)} × ${n(sel.profundidade)} mm`, acabamento: sel.acabamento || "" }); onFechar(); }}>✅ É esta peça: {sel.nome}</button>}
          {escolher && !sel && <span style={{ background: "#fff7ed", color: "#92400e", fontWeight: 700, padding: "6px 10px", borderRadius: 8 }}>Toque na peça com problema</span>}
          {sel && !tirando && <button onClick={() => setTiradas(viz.current?.tirar(sel.i) || 0)}>✋ Tirar esta peça (ver dentro)</button>}
          {tiradas > 0 && <button className="sec" onClick={() => { viz.current?.recolocar(); setTiradas(0); }}>↩ Recolocar {tiradas === 1 ? "a peça tirada" : `as ${tiradas} peças tiradas`}</button>}
        </div></div>
      {painel && <aside>
        <section>{sel ? <>
          <h3>{sel.nome}</h3>
          <div className="grande"><div><b>{n(sel.largura)}</b><span>largura mm</span></div><div><b>{n(sel.altura)}</b><span>altura mm</span></div><div><b>{n(sel.profundidade)}</b><span>profund. mm</span></div></div>
          <dl>{sel.acabamento && <><dt>Acabamento</dt><dd><i className="amostra" style={{ background: acabs.find(x => x.nome === sel.acabamento)?.cor }} />{sel.acabamento}</dd></>}
            <dt>Tipo</dt><dd>{sel.grupo}{sel.abre ? " · " + (ABRE[sel.abre] || sel.abre) : ""}</dd>
            <dt>Do chão</dt><dd>{n(sel.doChao)} mm até {n(sel.topo)} mm</dd>
            {sel.codigo && <><dt>Código</dt><dd>{sel.codigo}</dd></>}
            {sel.modulo && sel.modulo.i !== sel.i && <><dt>Módulo</dt><dd>{sel.modulo.nome}</dd></>}</dl>
          <button className="tirarp" onClick={() => setTiradas(viz.current?.tirar(sel.i) || 0)}>✋ Tirar esta peça para ver dentro</button>
          <div className="cam">{sel.caminho.map(c => <button key={c.i} onClick={() => viz.current?.selecionar(c.i)}>{c.nome}</button>)}</div>
        </> : <><h3>Peça</h3><p className="vazio">Toque numa peça para ver as medidas. Toque de novo para pegar o conjunto (gaveta → módulo). Para ver dentro do móvel, use “✋ Tirar peças” e toque nas portas, no granito ou no que estiver na frente — ou desligue “Portas e frentes”.</p></>}</section>
        <section><h3>Medidas da trena</h3>{medidas.length ? <>
          {medidas.map((m, k) => <div className="med" key={k}><span>{k + 1}ª · horiz. {n(m.horizontal)} · vert. {n(m.vertical)}</span><b>{n(m.total)} mm</b></div>)}
          <button className="lnk" onClick={() => viz.current?.limparMedidas()}>Apagar medidas</button></>
          : <p className="vazio">Aperte Medir e toque em dois pontos. Perto de um canto, a trena encaixa nele.</p>}</section>
        <section><h3>Módulos do ambiente ({modulos.length})</h3><ul className="lista">{modulos.map(m =>
          <li key={m.i}><button onClick={() => viz.current?.selecionar(m.i)}><b>{m.nome}</b><small>{n(m.largura)} × {n(m.altura)} × {n(m.profundidade)} mm · {m.pecas} peças{m.fora ? " · fora do ambiente" : ""}</small></button></li>)}</ul></section>
        <section><p className="vazio">Cada peça aparece como um bloco com a medida exata do projeto. O acabamento fino (puxador, textura) fica no catálogo online da Promob e não vem no arquivo.</p></section>
      </aside>}
    </div>
    {verImagem && cena?.miniatura && <div className="img" onClick={() => setVerImagem(false)}><img src={cena.miniatura} alt="Imagem salva pelo Promob" /></div>}
  </div>;
}

const CSS = `.pmb .acabs{padding-top:0}.pmb .acabs .rot{font-size:12px;font-weight:700;color:#555;margin-right:2px}.pmb .acabs small{opacity:.6;font-weight:500}
.pmb .amostra{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px;border:1px solid rgba(0,0,0,.2)}

.pmb{position:fixed;inset:0;z-index:1200;display:flex;flex-direction:column;background:#fff;color:#111;font-size:15px;line-height:1.45}
.pmb header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 14px;border-top:5px solid #111;padding-top:calc(10px + env(safe-area-inset-top,0px))}
.pmb .tt{flex:1 1 220px;min-width:0}.pmb h2{margin:0;font-size:20px;line-height:1.15;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pmb header small{color:#5d5d5d;font-size:13px}
.pmb select{min-height:40px;font-size:15px;border-radius:8px;border:2px solid #111;padding:0 8px;max-width:100%;background:#fff;color:#111}
.pmb .fechar{min-width:44px;min-height:44px;border:0;background:#f1f1f1;border-radius:8px;font-size:18px;cursor:pointer;color:#111}
.pmb .aviso{margin:0 14px 8px;padding:10px 12px;border-radius:8px;background:#fff1f3;border:2px solid #e4002b;font-size:14px}.pmb .aviso.neutro{background:#f4f4f4;border-color:#ddd}
.pmb .barra{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 8px;align-items:center}
.pmb .seg{display:flex;border:2px solid #111;border-radius:8px;overflow:hidden}
.pmb .seg button,.pmb .chip,.pmb .acao{min-height:38px;padding:0 11px;border:0;background:transparent;cursor:pointer;font-weight:600;font-size:13.5px;color:#111}
.pmb .seg button+button{border-left:2px solid #111}.pmb .seg button[aria-pressed=true]{background:#111;color:#fff}
.pmb .chip{border:2px solid #e3e3e3;border-radius:999px;display:inline-flex;align-items:center;gap:6px}
.pmb .chip i{width:12px;height:12px;border-radius:3px;border:1px solid #0003;display:inline-block}.pmb .chip[aria-pressed=false]{opacity:.45;text-decoration:line-through}
.pmb .acao{border-radius:8px;background:#e4002b;color:#fff}.pmb .acao.tira{margin-left:auto;background:#ffd84d;color:#111;border:2px solid #111}.pmb .acao.tira[aria-pressed=true]{background:#111;color:#ffd84d}.pmb .acao[aria-pressed=true]{background:#9c001d}
.pmb .corpo{flex:1;display:grid;grid-template-columns:minmax(0,1fr) auto;border-top:2px solid #111;min-height:0}
.pmb .v3d{position:relative;background:#f7f6f3;min-height:300px;overflow:hidden}
.pmb .dica{position:absolute;left:10px;bottom:10px;z-index:2;background:#fff;border:2px solid #111;border-radius:8px;padding:6px 10px;font-size:13px;pointer-events:none;max-width:calc(100% - 20px)}
.pmb .tirar{position:absolute;left:10px;top:10px;z-index:2;display:flex;flex-direction:column;gap:6px;align-items:flex-start;max-width:calc(100% - 140px)}
.pmb .tirar button,.pmb .tirarp{border:2px solid #111;background:#ffd84d;border-radius:8px;min-height:38px;padding:0 12px;font-weight:800;font-size:13px;cursor:pointer;color:#111}
.pmb .tirar button.sec{background:#fff}
.pmb .tirarp{width:100%;margin:8px 0}
.pmb .mostrapainel{position:absolute;right:10px;top:10px;z-index:2;border:2px solid #111;background:#fff;border-radius:8px;min-height:36px;padding:0 10px;font-weight:600;font-size:13px;cursor:pointer;color:#111}
.pmb aside{width:330px;border-left:2px solid #111;overflow:auto}.pmb aside section{padding:12px 14px;border-bottom:1px solid #e3e3e3}
.pmb h3{margin:0 0 8px;font-size:15px;font-weight:800}.pmb .vazio{color:#5d5d5d;font-size:14px;margin:0}
.pmb .grande{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0}
.pmb .grande div{background:#f4f4f4;border-radius:8px;padding:8px}.pmb .grande b{display:block;font-size:22px;line-height:1.1}.pmb .grande span{font-size:12px;color:#5d5d5d}
.pmb dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:3px 10px;margin:6px 0 0;font-size:14px}.pmb dt{color:#5d5d5d}.pmb dd{margin:0;overflow-wrap:anywhere}
.pmb .cam{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}.pmb .cam button{border:1px solid #e3e3e3;background:#f4f4f4;border-radius:6px;padding:4px 8px;font-size:13px;min-height:32px;cursor:pointer;color:#111}
.pmb .lista{list-style:none;margin:0;padding:0}.pmb .lista button{width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #e3e3e3;padding:8px 0;cursor:pointer;display:grid;color:#111}
.pmb .lista small{color:#5d5d5d;font-size:13px}
.pmb .med{display:flex;justify-content:space-between;align-items:baseline;gap:8px;border-bottom:1px solid #e3e3e3;padding:6px 0;font-size:14px}.pmb .med b{font-size:20px;color:#e4002b;white-space:nowrap}
.pmb .lnk{background:none;border:0;color:#00864E;cursor:pointer;font-weight:600;min-height:40px}
.pmb .img{position:absolute;inset:0;background:#000c;display:grid;place-items:center;z-index:5;cursor:zoom-out}.pmb .img img{max-width:95%;max-height:90%}
@media(max-width:820px){.pmb .corpo{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(300px,1fr) auto}.pmb aside{width:auto;border-left:0;border-top:2px solid #111;max-height:42vh}}
`;
