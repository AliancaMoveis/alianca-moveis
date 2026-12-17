// Fotos da montagem no padrão da loja, uma etapa por vez:
// 1 caixas fechadas · 2 caixas abertas · 3 móvel montado · 4 cliente segurando a plaquinha.
// O montador não pula etapa; quem analisa vê a plaquinha primeiro.
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { FotoViewer } from "./Fotos";

export const ETAPAS: Record<string, { t: string; d: string; b: string }> = {
  fechada: { t: "Caixas fechadas", d: "Todas as caixas, antes de abrir.", b: "Fotografar as caixas" },
  aberta: { t: "Caixas abertas", d: "As peças para fora, na hora de montar.", b: "Fotografar as peças" },
  montado: { t: "Móvel montado", d: "De frente, do lado direito e do lado esquerdo. Em cada ambiente.", b: "Fotografar o móvel" },
  plaquinha: { t: "Cliente com a plaquinha", d: "O cliente segurando a plaquinha na frente do móvel.", b: "Fotografar o cliente" },
};
export type FotoEtapa = { path: string; etapa: string; aprovado: boolean | null; motivo: string | null; em: string; enviada?: boolean };
const hora = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function Rosto({ feliz, tam = 44 }: { feliz: boolean; tam?: number }) {
  return <svg width={tam} height={tam} viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill={feliz ? "#1c7c3a" : "#c5321f"} /><circle cx="17" cy="19" r="2.8" fill="#fff" /><circle cx="31" cy="19" r="2.8" fill="#fff" />
    <path d={feliz ? "M13 27c2 13 20 13 22 0" : "M15 35c3-9 15-9 18 0"} fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" /></svg>;
}
export async function linksFotos(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await sb.storage.from("montagem").createSignedUrls(paths, 3600);
  return Object.fromEntries((data || []).filter((x: any) => x.signedUrl).map((x: any) => [x.path, x.signedUrl]));
}

/** aplicativo do montador: etapas travadas na ordem */
export function EtapasFotos({ os, subir, toast, remover, mudou, ajuste }: { os: number; subir: (f: File) => Promise<string>; toast: (t: string) => void; remover: (p: string) => Promise<any>; mudou: (falta: string | null, n: number) => void; ajuste?: boolean }) {
  const [d, setD] = useState<{ etapas: string[]; falta: string | null; fotos: FotoEtapa[] } | null>(null), [links, setLinks] = useState<Record<string, string>>({});
  const [indo, setIndo] = useState(""), [feliz, setFeliz] = useState<boolean | null>(null), [motivo, setMotivo] = useState(""), [ver, setVer] = useState<{ l: FotoEtapa[]; i: number } | null>(null), [erro, setErro] = useState("");
  const ler = async () => {
    const { data, error } = await sb.rpc("mt_minhas_etapas", { p_os: os });
    if (error || !data) { setErro("Não consegui abrir as etapas. Confira a internet."); return; }
    const x = data as any; setErro(""); setD(x); mudou(x.falta, x.fotos.length); setLinks(await linksFotos(x.fotos.map((f: any) => f.path)));
  };
  useEffect(() => { ler(); }, [os]);
  if (erro) return <div className="et-erro">{erro} <button className="btn sm" onClick={ler}>Tentar de novo</button></div>;
  if (!d) return <div className="et-erro">Abrindo as etapas…</div>;
  const add = async (e: string, fl: FileList) => {
    setIndo(e);
    try {
      for (const f of Array.from(e === "plaquinha" ? [fl[0]] : fl)) {
        const p = await subir(f);
        const { error } = await sb.rpc("mt_foto_etapa", { p_os: os, p_path: p, p_etapa: e, p_aprovado: e === "plaquinha" ? feliz : null, p_motivo: e === "plaquinha" && !feliz ? motivo : null });
        if (error) throw new Error(error.message);
      }
      if (e === "plaquinha") { setFeliz(null); setMotivo(""); }
    } catch (x: any) { toast(x.message); }
    await ler(); setIndo("");
  };
  const tirar = async (p: string) => { if (!confirm("Apagar esta foto?")) return; try { await remover(p); await ler(); } catch (x: any) { toast(x.message); } };
  const pos = d.falta ? d.etapas.indexOf(d.falta) : d.etapas.length;
  return <ol className="et-l">{d.etapas.map((e, i) => {
    const fs = d.fotos.filter(f => f.etapa === e), feita = fs.length > 0, livre = i <= pos, placa = e === "plaquinha", p = placa ? fs[fs.length - 1] : null;
    const pronto = !placa || (feliz !== null && (feliz || motivo.trim().length >= 5));
    return <li key={e} className={"et" + (feita ? " ok" : livre ? " vez" : " trava")}>
      <div className="et-c"><i>{feita ? "✓" : i + 1}</i><div><b>{ETAPAS[e].t}</b><small>{livre ? ETAPAS[e].d : "Abre depois da etapa " + i + "."}</small></div></div>
      {feita && <div className="et-fs">{fs.map((f, k) => <div key={f.path}>{links[f.path] ? <img src={links[f.path]} alt={ETAPAS[e].t} onClick={() => setVer({ l: fs, i: k })} /> : <span />}
        {!f.enviada && <button type="button" aria-label="Apagar esta foto" onClick={() => tirar(f.path)}>✕</button>}</div>)}</div>}
      {p && <div className={"et-sel " + (p.aprovado ? "sim" : "nao")}><Rosto feliz={!!p.aprovado} tam={30} /><span>{p.aprovado ? "Cliente feliz com o móvel" : "Cliente não está feliz: " + (p.motivo || "")}</span></div>}
      {livre && (!feita || !placa || ajuste) && <>
        {placa && <div className="et-placas"><p>Qual plaquinha o cliente segurou?</p>
          <button type="button" aria-pressed={feliz === true} className={"sim" + (feliz === true ? " on" : "")} onClick={() => setFeliz(true)}><Rosto feliz /><span>Estou feliz com meu móvel montado</span></button>
          <button type="button" aria-pressed={feliz === false} className={"nao" + (feliz === false ? " on" : "")} onClick={() => setFeliz(false)}><Rosto feliz={false} /><span>Não estou feliz com meu móvel montado</span></button>
          {feliz === false && <textarea rows={3} value={motivo} onChange={x => setMotivo(x.target.value)} placeholder="O que o cliente reclamou?" />}</div>}
        {indo === e ? <div className="et-indo">Enviando a foto…</div>
          : <label className={"et-bt" + (pronto ? "" : " off") + (feita ? " mais" : "")}>{feita ? "Mais uma foto" : ETAPAS[e].b}
            <input type="file" accept="image/*" capture="environment" disabled={!pronto || !!indo} onChange={x => { if (x.target.files?.length) add(e, x.target.files); x.target.value = ""; }} /></label>}
        {placa && !pronto && <small className="et-dica">{feliz === null ? "Primeiro marque qual plaquinha." : "Escreva o que o cliente reclamou."}</small>}
      </>}
    </li>;
  })}{ver && <FotoViewer fotos={ver.l.map(f => ({ url: links[f.path] || "", nome: ETAPAS[f.etapa]?.t }))} inicio={ver.i} onFechar={() => setVer(null)} />}</ol>;
}

/** ordem das fotos que vêm do aplicativo do Exact: a placa primeiro, depois o móvel, as peças e a embalagem */
export const ordemCat = (c: string) => /placa|aprova/i.test(c) ? 0 : /montado/i.test(c) ? 1 : /pe[çc]as/i.test(c) ? 2 : /embalagem/i.test(c) ? 3 : 4;
export const nomeCat = (c: string) => /placa|aprova/i.test(c) ? "Plaquinha do cliente" : /pe[çc]as/i.test(c) ? "Caixas abertas" : /embalagem/i.test(c) ? "Caixas fechadas" : c;

/** análise: a plaquinha grande em primeiro lugar, depois as outras etapas tiradas no aplicativo do 360 */
export function useEtapasAnalise(os: number) {
  const [l, setL] = useState<(FotoEtapa & { url: string })[]>([]);
  useEffect(() => { let vivo = true;
    sb.rpc("mt_analise_etapas", { p_os: os }).then(async ({ data }: any) => { const f = (data || []) as FotoEtapa[]; if (!f.length) return; const k = await linksFotos(f.map(x => x.path)); if (vivo) setL(f.map(x => ({ ...x, url: k[x.path] || "" }))); });
    return () => { vivo = false; }; }, [os]);
  return l;
}
export function PlacaAnalise({ url, feliz, motivo, abrir, em }: { url?: string; feliz?: boolean | null; motivo?: string | null; abrir?: () => void; em?: string }) {
  if (!url) return <div className="et-placa falta"><b>Sem a foto da plaquinha</b><span>O cliente segurando a plaquinha é obrigatório. Peça ao montador antes de aprovar.</span></div>;
  return <div className={"et-placa" + (feliz === true ? " sim" : feliz === false ? " nao" : "")}>
    <button type="button" onClick={abrir}><img src={url} alt="Cliente com a plaquinha" /></button>
    <div>{feliz == null ? <><b>Plaquinha do cliente</b><span>Confira na foto qual plaquinha ele está segurando: verde (feliz) ou vermelha (não feliz).</span></>
      : <><Rosto feliz={feliz} /><b>{feliz ? "Cliente feliz com o móvel montado" : "Cliente NÃO está feliz"}</b>{motivo && <span>Reclamou: {motivo}</span>}<small>Marcado pelo montador{em ? " em " + hora(em) : ""}. Confira com a foto.</small></>}</div>
  </div>;
}
