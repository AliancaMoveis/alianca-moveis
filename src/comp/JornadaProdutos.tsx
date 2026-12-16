// O QUE O CLIENTE COMPROU — recolhido na Jornada: uma linha com o resumo; ao abrir, a lista com fotos,
// as imagens do projeto (as mesmas do montador, anexadas à venda no Exact) e o 3D do Promob.
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { A } from "../lib/acoes";
import { FotoViewer } from "./Fotos";
import VerPromob3D from "./VerPromob3D";

type Item = { nome: string; codigo: string | null; qtd: number | null; foto: number | null; cor: string | null; fabricante: string | null; imagem: string | null };
type Arq = { id: number; nome: string; venda: string; url: string };
export type VendaRef = { numero: string; rotulo: string };

const ehPlanejado = (i: Item) => /^(promob|#cupom)/i.test(i.nome);
/** "Promob2185373 CASA BRASILEIRA" e "#Cupom123" são códigos internos: mostra em português */
const nomeDe = (i: Item) => /^promob/i.test(i.nome) ? "Projeto planejado" + (i.nome.replace(/^promob\s*\d*\s*/i, "") ? " · " + i.nome.replace(/^promob\s*\d*\s*/i, "") : "")
  : /^#cupom/i.test(i.nome) ? "Planejado (cupom, antes do projeto final)" : i.nome;
const curto = (t: string) => t.length > 34 ? t.slice(0, 33).trimEnd() + "…" : t;

async function chamar(fn: string, body: any) {
  const { data, error } = await sb.functions.invoke(fn, { body });
  if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* sem corpo */ } throw new Error(m); }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

function Foto({ i, abrir }: { i: Item; abrir: (url: string) => void }) {
  const [url, setUrl] = useState<string>(i.imagem || "");
  useEffect(() => {
    if (i.imagem) return;
    let vivo = true;
    (async () => {
      const item = i.foto || (i.codigo ? (await A.produtoFotoTatico([i.codigo]))?.[i.codigo] : null);
      if (item) { const u = await A.exactFotoItem(Number(item)); if (vivo) setUrl(u); }
    })().catch(() => { /* sem foto no cadastro */ });
    return () => { vivo = false; };
  }, [i]);
  return url ? <button type="button" className="jp-f" onClick={() => abrir(url)} aria-label={"Ver a foto: " + i.nome}><img src={url} alt="" loading="lazy" /></button>
    : <span className="jp-f">{ehPlanejado(i) ? "📐" : "🛋"}</span>;
}

export default function JornadaProdutos({ vendas }: { vendas: VendaRef[] }) {
  const chave = vendas.map(v => v.numero).join(",");
  const [p, setP] = useState<Record<string, { itens: Item[]; obs: string | null }> | null>(null);
  const [erro, setErro] = useState("");
  const [ab, setAb] = useState(false);
  const [arq, setArq] = useState<{ imagens: Arq[]; pdfs: Arq[]; faltam: number } | null>(null);
  const [erroArq, setErroArq] = useState("");
  const [tresD, setTresD] = useState<{ venda: string; n: number } | null | undefined>(undefined); // undefined = procurando
  const [ver3d, setVer3d] = useState(false);
  const [foto, setFoto] = useState<{ l: { url: string; nome?: string }[]; i: number } | null>(null);

  useEffect(() => {
    let vivo = true; setP(null); setErro(""); setAb(false); setArq(null); setErroArq(""); setTresD(undefined);
    sb.rpc("jornada_produtos", { p_vendas: chave.split(",") }).then(({ data, error }) => { if (!vivo) return; if (error) setErro(error.message); setP((data as any) || {}); });
    return () => { vivo = false; };
  }, [chave]);

  // imagens e 3D só quando abre: o Exact demora alguns segundos na primeira vez
  useEffect(() => {
    if (!ab) return;
    let vivo = true; const nums = chave.split(",");
    (async () => {
      const pular: number[] = [];
      try { for (let volta = 0; volta < 15; volta++) { const r = await chamar("venda-projeto", { vendas: nums, pular }); if (!vivo) return; pular.push(...(r.falhou || [])); setArq(volta === 14 ? { ...r, faltam: 0 } : r); if (!r.faltam) break; } }
      catch (e: any) { if (vivo) { setErroArq(e.message || "Não consegui buscar as imagens"); setArq(a => a && { ...a, faltam: 0 }); } }
    })();
    (async () => {
      for (const v of nums) { try { const r = await chamar("promob-ler", { acao: "lista", chamado: "venda:" + v }); if (!vivo) return; const l = (r.arquivos || []).filter((x: any) => !x.vazio); if (l.length) { setTresD({ venda: v, n: l.length }); return; } } catch { /* tenta a outra venda */ } }
      if (vivo) setTresD(null);
    })();
    return () => { vivo = false; };
  }, [ab, chave]);

  const grupos = vendas.map(v => ({ ...v, itens: p?.[v.numero]?.itens || [], obs: p?.[v.numero]?.obs })).filter(g => g.itens.length);
  // o resumo usa a venda que vale (a final vem primeiro na lista); as outras aparecem ao abrir
  const it = grupos[0]?.itens || [];
  const nomes = [...new Set(it.map(nomeDe))];
  const imgs = arq?.imagens || [];
  return <section className={"jp" + (ab ? " ab" : "")}>
    <style>{CSS}</style>
    <button type="button" className="jp-c" aria-expanded={ab} onClick={() => setAb(!ab)}>
      <i>🛋</i><span><small>O que o cliente comprou</small>
        <b>{!p ? "Buscando os produtos…" : it.length ? nomes.slice(0, 3).map(curto).join(" · ") + (nomes.length > 3 ? " e mais " + (nomes.length - 3) : "") : "Produtos não encontrados"}</b>
        <em>{it.length ? it.length + (it.length === 1 ? " produto" : " produtos") + " · toque para ver fotos, projeto e 3D" : "toque para ver as imagens e o 3D da venda"}</em></span><u aria-hidden="true">⌄</u></button>
    {ab && <div className="jp-b">
      {erro && <p className="jr-nota">{erro}</p>}
      {p && !grupos.length && !erro && <p className="jr-nota">O Exact não tem os itens desta venda.</p>}
      {grupos.map(g => <div key={g.numero}>
        {grupos.length > 1 && <h4>{g.rotulo} nº {g.numero}</h4>}
        <ul className="jp-l">{g.itens.map((i, k) => <li key={k}><Foto i={i} abrir={url => setFoto({ l: [{ url, nome: i.nome }], i: 0 })} />
          <span><b>{nomeDe(i)}</b><small>{[i.fabricante, i.cor, i.codigo && "cód. " + i.codigo].filter(Boolean).join(" · ")}</small></span>{(i.qtd || 0) > 1 && <strong>{i.qtd}×</strong>}</li>)}</ul>
        {g.itens.some(i => !i.qtd && !ehPlanejado(i)) && <p className="jr-nota" style={{ marginTop: 8 }}>O relatório de vendas do Exact não informa a quantidade. Ela só aparece nos produtos que já têm O.S. de montagem.</p>}
        {g.obs && <p className="jp-o"><b>Observação da venda:</b> {g.obs}</p>}</div>)}

      <div className="jp-p"><h4>Projeto e imagens da venda</h4>
        {tresD && <button type="button" className="jp-3d" onClick={() => setVer3d(true)}><i>🧊</i><span><b>Abrir o projeto em 3D</b><small>{tresD.n === 1 ? "1 arquivo do Promob" : tresD.n + " arquivos do Promob"}</small></span></button>}
        {tresD === undefined && <p className="jr-nota">Procurando o projeto em 3D…</p>}
        {imgs.length > 0 && <div className="jp-g">{imgs.map((x, k) => <button type="button" key={x.id} onClick={() => setFoto({ l: imgs, i: k })} aria-label={"Abrir imagem " + (k + 1)}><img src={x.url} alt="" loading="lazy" /></button>)}</div>}
        {(arq?.pdfs || []).length > 0 && <div className="jp-d">{arq!.pdfs.map(x => <a key={x.id} href={x.url} target="_blank" rel="noreferrer">📄 {x.nome}</a>)}</div>}
        {erroArq ? <p className="jr-nota">{erroArq}</p> : !arq ? <p className="jr-nota">Buscando as imagens no Exact…</p> : arq.faltam > 0 ? <p className="jr-nota">Trazendo mais {arq.faltam} {arq.faltam === 1 ? "arquivo" : "arquivos"}…</p>
          : !imgs.length && !arq.pdfs.length && <p className="jr-nota">Nenhuma imagem de projeto anexada {vendas.length > 1 ? "nestas vendas" : "nesta venda"}.</p>}
        {tresD === null && <p className="jr-nota">Sem arquivo 3D do Promob.</p>}</div>
    </div>}
    {foto && <FotoViewer fotos={foto.l} inicio={foto.i} onFechar={() => setFoto(null)} />}
    {ver3d && tresD && <VerPromob3D chamado={"venda:" + tresD.venda} onFechar={() => setVer3d(false)} />}
  </section>;
}

const CSS = `
.jp{background:var(--vidro);border:1px solid var(--vidro-b);border-radius:22px;box-shadow:var(--shadow);margin:0 0 14px}
.jp button{font:inherit;color:inherit;cursor:pointer}.jp-c{width:100%;display:flex;align-items:center;gap:14px;padding:14px 18px;border:0;background:transparent;text-align:left;border-radius:22px}
.jp-c>i{font-style:normal;width:46px;height:46px;border-radius:50%;background:var(--primary-soft);color:var(--primary);display:grid;place-items:center;font-size:21px;flex:none}.jp-c>span{flex:1;min-width:0}.jp-c small{font-size:13px;color:var(--ink-soft)}
.jp-c b{display:block;font-size:17px;line-height:1.3;overflow-wrap:anywhere}.jp-c em{font-style:normal;font-size:13.5px;color:var(--primary);font-weight:600}.jp-c u{text-decoration:none;font-size:24px;line-height:1;color:var(--ink-soft);transition:transform .2s;flex:none}.jp.ab .jp-c u{transform:rotate(180deg)}
.jp-b{padding:0 18px 18px}.jp h4{font-size:15px;margin:14px 0 8px}.jp-l{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:8px 18px}
.jp-l li{display:flex;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line-soft)}.jp-l span{min-width:0}.jp-l li>span:nth-of-type(1):not(.jp-f){flex:1}.jp-l b{display:block;font-size:14.5px;line-height:1.35;overflow-wrap:anywhere}.jp-l small{font-size:13px;color:var(--ink-soft)}.jp-l strong{margin-left:auto;font-size:17px}
.jp-f{width:64px;height:64px;border-radius:14px;border:1px solid var(--line);background:#fff;padding:0;overflow:hidden;flex:none;display:grid;place-items:center;font-size:22px}span.jp-f{background:var(--surface-2);color:var(--ink-soft)}.jp-f img{width:100%;height:100%;object-fit:contain;display:block}
.jp-o{font-size:14px;line-height:1.45;background:var(--warn-bg);border-radius:14px;padding:10px 14px;margin:10px 0 0;white-space:pre-line}
.jp-p{border-top:1px solid var(--line);margin-top:14px}.jp-3d{display:flex;gap:13px;align-items:center;border:0;border-radius:18px;background:var(--verde);color:#fff!important;padding:12px 22px 12px 14px;margin-bottom:12px;text-align:left}.jp-3d i{font-style:normal;width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.2);display:grid;place-items:center;font-size:20px}.jp-3d b{display:block;font-size:16px}.jp-3d small{font-size:13px}
.jp-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px;margin-bottom:10px}.jp-g button{padding:0;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:#fff;aspect-ratio:1}.jp-g img{width:100%;height:100%;object-fit:cover;display:block}
.jp-d{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.jp-d a{border:1px solid var(--line);background:var(--surface);border-radius:99px;padding:9px 15px;font-size:14px;font-weight:600;color:var(--primary);text-decoration:none;max-width:100%;overflow:hidden;text-overflow:ellipsis}
@media(max-width:760px){.jp-l{grid-template-columns:minmax(0,1fr)}.jp-g{grid-template-columns:repeat(3,minmax(0,1fr))}}
`;
