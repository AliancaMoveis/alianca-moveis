// Comprovante para reembolso do montador (hospedagem, compra de material…).
// Regra do Bruno: o montador não pede nada por conta própria. A loja libera na O.S., ele anexa, e vira um adicional a aprovar.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtMoeda } from "../lib/regras";

type Comp = { id: number; motivo: string; teto: number | null; por: string; em: string; valor: number | null; descricao: string | null; paths: string[]; estado: "liberado" | "enviado" | "aprovado" | "recusado" };
// "150", "150,50", "150.50" e "1.250,00" valem o que parecem
const numero = (s: string) => { const t = String(s).replace(/[^\d,.]/g, ""); return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, "")); };
const EST: Record<string, string> = { liberado: "esperando o montador enviar", enviado: "enviado, aguardando aprovação", aprovado: "aprovado", recusado: "recusado" };

/** botões para abrir os arquivos anexados */
export function VerAnexos({ paths, rotulo = "Ver comprovante" }: { paths?: string[] | null; rotulo?: string }) {
  const { toast } = useApp() as any;
  if (!paths?.length) return null;
  return <span className="nf-arq">{paths.map((p, i) => <button key={p} type="button" className="btn sm nf-ver" onClick={e => { e.stopPropagation(); A.abrirArquivoMontagem(p).catch((x: any) => toast(x.message)); }}>📎 {rotulo}{paths.length > 1 ? " " + (i + 1) : ""}</button>)}</span>;
}

/** na ficha da O.S. (loja): libera o reembolso e acompanha */
export function ComprovantesOS({ os, mudou }: { os: number; mudou?: () => void }) {
  const { toast } = useApp() as any;
  const [l, setL] = useState<Comp[]>([]); const [ab, setAb] = useState(false); const [motivo, setMotivo] = useState(""); const [teto, setTeto] = useState(""); const [indo, setIndo] = useState(false);
  const ler = () => A.mtComprovantesOs(os).then((x: any[]) => setL(x || [])).catch((e: any) => toast(e.message));
  useEffect(() => { ler(); }, [os]);
  const liberar = async () => {
    const t = teto.trim() ? numero(teto) : null; if (t !== null && !(t > 0)) { toast("Confira o limite"); return; }
    setIndo(true); try { await A.mtComprovanteLiberar(os, motivo, t); toast("Reembolso liberado. O montador foi avisado"); setMotivo(""); setTeto(""); setAb(false); await ler(); mudou?.(); } catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  return <>
    <h4 style={{ margin: "14px 0 6px" }}>📎 Reembolso com comprovante <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>— o montador só consegue enviar depois que você liberar aqui</small></h4>
    {l.map(c => <div key={c.id} className="meta nf-arq" style={{ marginBottom: 6 }}><span>• {c.motivo}{c.teto ? " (até " + fmtMoeda(Number(c.teto)) + ")" : ""}{c.valor ? <> · <b>{fmtMoeda(Number(c.valor))}</b></> : null} · {EST[c.estado]} · liberado por {c.por}</span>
      <VerAnexos paths={c.paths} />
      {c.estado === "liberado" && <button className="btn sm ghost" onClick={async () => { if (!confirm("Cancelar esta liberação?")) return; try { await A.mtComprovanteCancelar(c.id); ler(); } catch (e: any) { toast(e.message); } }}>cancelar</button>}</div>)}
    {!ab ? <button className="btn sm" onClick={() => setAb(true)}>Liberar reembolso</button>
      : <div className="nf-arq"><input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Para quê? Ex.: hospedagem em Guaratuba" style={{ flex: 1, minWidth: 220 }} autoFocus />
        <input value={teto} onChange={e => setTeto(e.target.value)} inputMode="decimal" placeholder="Limite R$ (opcional)" style={{ width: 170 }} />
        <button className="btn sm primary" disabled={indo || motivo.trim().length < 3} onClick={liberar}>{indo ? "Liberando…" : "Liberar"}</button><button className="btn sm ghost" onClick={() => setAb(false)}>Cancelar</button></div>}
  </>;
}

/** no aplicativo do montador: só aparece quando a loja liberou (ou quando há adicional aprovado) */
export function MeusExtras({ os, subir }: { os: number; subir: (f: File) => Promise<string> }) {
  const [d, setD] = useState<any>(null);
  const ler = () => A.mtMeusExtras(os).then(setD).catch(() => null);
  useEffect(() => { ler(); }, [os]);
  const ad: any[] = d?.adicionais || [], cs: Comp[] = d?.comprovantes || [];
  if (!ad.length && !cs.length) return null;
  return <div className="cx-extra">
    {ad.length > 0 && <><b>➕ Adicionais aprovados</b>{ad.map((x, i) => <p key={i}><span>{x.descricao}</span><b>{fmtMoeda(Number(x.valor))}</b></p>)}</>}
    {cs.filter(c => c.estado !== "aprovado").map(c => <Enviar key={c.id} c={c} paga={!!d.paga} subir={subir} pronto={ler} />)}
  </div>;
}

function Enviar({ c, paga, subir, pronto }: { c: Comp; paga: boolean; subir: (f: File) => Promise<string>; pronto: () => any }) {
  const [valor, setValor] = useState(""); const [obs, setObs] = useState(""); const [arqs, setArqs] = useState<File[]>([]); const [indo, setIndo] = useState(false); const [erro, setErro] = useState("");
  const inp = useRef<HTMLInputElement>(null); const pode = (c.estado === "liberado" || c.estado === "recusado") && !paga;
  const ir = async () => {
    const v = numero(valor); if (!(v > 0)) { setErro("Escreva o valor do comprovante"); return; } if (c.teto && v > Number(c.teto)) { setErro("A loja liberou até " + fmtMoeda(Number(c.teto))); return; }
    if (!arqs.length) { setErro("Anexe a foto ou o PDF do comprovante"); return; }
    setIndo(true); setErro("");
    try { const ps: string[] = []; for (const f of arqs) ps.push(await subir(f)); await A.mtComprovanteEnviar(c.id, v, obs, ps); await pronto(); } catch (e: any) { setErro(e.message); } finally { setIndo(false); }
  };
  return <div className="cx-comp"><b>📎 Reembolso liberado: {c.motivo}</b>
    {c.teto ? <small>Limite: {fmtMoeda(Number(c.teto))}</small> : null}
    {c.estado === "enviado" && <p className="ok">Enviado: {fmtMoeda(Number(c.valor))}. Aguardando a aprovação da loja.</p>}
    {c.estado === "recusado" && <p className="nao">A loja recusou o comprovante anterior. Confira o valor e a foto e envie de novo.</p>}
    {paga && c.estado !== "enviado" && <p className="nao">Esta O.S. já foi aprovada para pagamento. Fale com a loja.</p>}
    {pode && <>
      <label>Valor do comprovante<input inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} placeholder="R$ 0,00" /></label>
      <label>Observação (opcional)<input value={obs} onChange={e => setObs(e.target.value)} /></label>
      <input ref={inp} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => { const n = Array.from(e.target.files || []); e.target.value = ""; setArqs(a => [...a, ...n].slice(0, 10)); }} />
      <button type="button" className="sec" onClick={() => inp.current?.click()}>📷 {arqs.length ? "Adicionar outro" : "Foto ou PDF do comprovante"}</button>
      {arqs.map((f, i) => <p key={i}><span>{f.name}</span><button type="button" onClick={() => setArqs(a => a.filter((_, j) => j !== i))}>tirar</button></p>)}
      <button type="button" className="pri" disabled={indo} onClick={ir}>{indo ? "⏳ Enviando…" : "Enviar comprovante"}</button></>}
    {erro && <p className="nao">{erro}</p>}
  </div>;
}
