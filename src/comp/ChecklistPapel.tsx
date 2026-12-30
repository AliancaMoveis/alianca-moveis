// Checklist de conclusão em papel: a foto da folha assinada vale no lugar da conferência digital (por enquanto).
import { BotaoCamera } from "./CameraNaTela";
import { useState } from "react";
import { sb } from "../lib/supabase";

export function ChecklistPapel({ os, cliente, subir, toast, salvo, cancelar }: { os: number; cliente: string; subir: (f: File) => Promise<string>; toast: (t: string) => void; salvo: () => void; cancelar: () => void }) {
  const [fs, setFs] = useState<{ path: string; url: string }[]>([]), [pend, setPend] = useState<boolean | null>(null), [desc, setDesc] = useState(""), [indo, setIndo] = useState("");
  const add = async (l: File[]) => {
    setIndo("Enviando a foto…");
    try { for (const f of l) { const path = await subir(f); setFs(a => [...a, { path, url: URL.createObjectURL(f) }]); } } catch (e: any) { toast(e.message); }
    setIndo("");
  };
  const falta = !fs.length ? "Tire a foto da folha assinada." : pend === null ? "Diga se ficou alguma pendência." : pend && desc.trim().length < 5 ? "Escreva qual é a pendência." : "";
  const salvar = async () => {
    setIndo("Salvando…");
    const { error } = await sb.rpc("mt_conclusao_papel", { p_os: os, p_paths: fs.map(f => f.path), p_cliente: cliente, p_assistencia: pend, p_desc: pend ? desc : null });
    setIndo("");
    if (error) { toast(error.message); return; }
    toast("Checklist em papel salvo"); salvo();
  };
  return <div className="cp">
    <p>Fotografe a folha inteira, com todos os itens marcados e a assinatura do cliente legível.</p>
    {fs.map((f, i) => <div key={f.path} className="cp-f"><img src={f.url} alt={"Folha " + (i + 1)} /><button type="button" aria-label="Tirar esta folha" onClick={() => setFs(a => a.filter(x => x !== f))}>✕</button></div>)}
    {indo ? <div className="et-indo">{indo}</div> : <>
      {fs.length < 6 && <BotaoCamera className={"et-bt" + (fs.length ? " mais" : "")} onFotos={fl => add(Array.from(fl))}>{fs.length ? "Mais uma folha" : "📷 Fotografar o checklist de papel"}</BotaoCamera>}
      {fs.length > 0 && <div className="et-placas"><p>No papel ficou assistência ou pendência?</p>
        <button type="button" aria-pressed={pend === false} className={"sim" + (pend === false ? " on" : "")} onClick={() => setPend(false)}>Não</button>
        <button type="button" aria-pressed={pend === true} className={"nao" + (pend === true ? " on" : "")} onClick={() => setPend(true)}>Sim</button>
        {pend && <textarea rows={2} value={desc} onChange={x => setDesc(x.target.value)} placeholder="Qual é a pendência?" />}</div>}
      {fs.length > 0 && <button type="button" className={"et-bt" + (falta ? " off" : "")} disabled={!!falta} onClick={salvar}>Salvar o checklist</button>}
      {falta && fs.length > 0 && <small className="et-dica">{falta}</small>}
      <button type="button" className="cp-v" onClick={cancelar}>Voltar</button>
    </>}
  </div>;
}
