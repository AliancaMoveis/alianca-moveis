// ESPIÃO — pesquisa o mercado na internet e mostra o que está funcionando, o que não está e o que dá para aproveitar.
// A ordem vira tarefa do agente "espiao" (orq_tarefas) e roda na hora; o resultado fica guardado para consultar depois.
import { useEffect, useState, type ReactNode } from "react";
import { sb } from "../lib/supabase";
import { api, quando, type Tarefa } from "../telas/Orquestrador";
import { IcA } from "./IcA";

const IDEIAS = ["O que as lojas de planejados de Curitiba estão anunciando para o Natal?", "Quais formatos de anúncio de cozinha planejada estão chamando mais atenção agora?", "Do que os clientes mais reclamam nas lojas de móveis concorrentes?"];

// texto do agente: títulos, listas, negrito e links (nada de HTML vindo de fora)
function linha(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g).filter(Boolean).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <b key={i}>{p.slice(2, -2)}</b>;
    const m = p.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    return m ? <a key={i} href={m[2]} target="_blank" rel="noopener noreferrer">{m[1]}</a> : p;
  });
}
function Relato({ t }: { t: string }) {
  const sec: { h: string; l: string[] }[] = [{ h: "", l: [] }];
  t.split("\n").forEach(x => { const m = x.match(/^#{1,4}\s+(.*)/); if (m) sec.push({ h: m[1].replace(/\*/g, ""), l: [] }); else if (x.trim()) sec[sec.length - 1].l.push(x.trim()); });
  const cls = (h: string) => /não est/i.test(h) ? "ruim" : /funcionando/i.test(h) ? "bom" : /aliança|fazer/i.test(h) ? "esp-fz" : /fonte/i.test(h) ? "fonte" : "";
  return <div className="esp-rel">{sec.filter(s => s.h || s.l.length).map((s, i) => <section key={i} className={cls(s.h)}>{s.h && <h4>{s.h}</h4>}
    {s.l.map((x, j) => { const li = x.match(/^(?:[-*•]|\d+[.)])\s+(.*)/); return li ? <p key={j} className="li">{linha(li[1])}</p> : <p key={j}>{linha(x)}</p>; })}</section>)}</div>;
}

export default function Espiao({ aoFim }: { aoFim?: () => void }) {
  const [l, setL] = useState<Tarefa[]>([]);
  const [ordem, setOrdem] = useState("");
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const ler = () => sb.from("orq_tarefas").select("*").eq("agente_id", "espiao").order("id", { ascending: false }).limit(12).then(({ data }) => setL((data || []) as any));
  useEffect(() => { ler(); const iv = setInterval(ler, 10000); return () => clearInterval(iv); }, []);
  const rodando = indo || l.some(t => t.status === "trabalhando" && Date.now() - new Date(t.atualizado_em).getTime() < 360_000);
  const prontas = l.filter(t => t.resultado && t.status !== "trabalhando");
  const ver = prontas.find(t => t.id === sel) || prontas[0];
  async function mandar(txt = ordem) {
    const o = txt.trim(); if (o.length < 5 || rodando) return;
    setIndo(true); setErro(""); setSel(null); setTimeout(ler, 1500);
    try { const r = await api({ acao: "espionar", ordem: o }); setOrdem(""); setSel(r.tarefa); aoFim?.(); }
    catch (e: any) { setErro(e.message || "O Espião não conseguiu terminar."); }
    setIndo(false); ler();
  }
  return <div className={"esp"}>
    <style>{CSS}</style>
    <div className="esp-h"><i><IcA n="espiao" s={22} /></i><div><b>Espião do mercado</b><small>{rodando ? "Em missão: pesquisando na internet. Leva de 1 a 3 minutos." : "Pesquisa concorrentes, ofertas e formatos e conta o que está funcionando."}</small></div>{rodando && <span className="esp-pulso" aria-hidden="true" />}</div>
    <div className="esp-o"><textarea rows={2} value={ordem} disabled={rodando} aria-label="Ordem para o Espião" placeholder="O que você quer descobrir? Ex.: o que as lojas de móveis de Curitiba estão oferecendo este mês" onChange={e => setOrdem(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); mandar(); } }} />
      <button disabled={rodando || ordem.trim().length < 5} onClick={() => mandar()}>{rodando ? "Espionando…" : "Mandar espionar"}</button></div>
    {!rodando && <div className="esp-i">{IDEIAS.map(x => <button key={x} onClick={() => mandar(x)}>{x}</button>)}</div>}
    {erro && <p className="esp-e">{erro}</p>}
    {ver && <div className="esp-r"><div className="esp-rt"><b>{ver.titulo}</b><small>{quando(ver.atualizado_em)}</small></div><Relato t={ver.resultado || ""} /></div>}
    {!ver && !rodando && <p className="esp-v">Nenhuma missão ainda. Mande uma ordem acima e o resultado aparece aqui.</p>}
    {prontas.length > 1 && <div className="esp-a"><small>Missões anteriores</small>{prontas.filter(t => t.id !== ver?.id).slice(0, 8).map(t => <button key={t.id} onClick={() => setSel(t.id)}>{t.titulo}<em>{quando(t.atualizado_em)}</em></button>)}</div>}
  </div>;
}

const CSS = `
.esp{--b:var(--surface);--l:var(--line);--t:var(--ink);--s:var(--ink-soft);--p:var(--primary);background:var(--b);color:var(--t);border:1px solid var(--l);border-radius:20px;padding:18px;margin:14px 0;position:relative}
.esp button{font:inherit;cursor:pointer}.esp button:disabled{opacity:.55;cursor:default}
.esp-h{display:flex;gap:12px;align-items:center}.esp-h>i{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:#0B3B26;color:#F0AE2B;flex:none}.esp-h b{display:block;font-size:18px}.esp-h small{font-size:14px;color:var(--s)}
.esp-pulso{margin-left:auto;width:14px;height:14px;border-radius:50%;background:#F0AE2B;animation:espp 1.4s ease-out infinite}@keyframes espp{0%{box-shadow:0 0 0 0 rgba(240,174,43,.6)}100%{box-shadow:0 0 0 18px rgba(240,174,43,0)}}@media(prefers-reduced-motion:reduce){.esp-pulso{animation:none}}
.esp-o{display:flex;gap:10px;margin-top:14px}.esp-o textarea{flex:1;min-width:0;resize:vertical;padding:12px 14px;border-radius:14px;border:1px solid var(--l);background:transparent;color:var(--t);font:inherit;font-size:16px}.esp-o textarea::placeholder{color:var(--s);opacity:1}
.esp-o button{border:0;border-radius:14px;padding:0 20px;min-height:48px;font-weight:800;background:#00864E;color:#fff}
.esp-i{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.esp-i button{border:1px solid var(--l);background:transparent;color:var(--t);border-radius:99px;padding:8px 14px;font-size:14px;text-align:left}
.esp-e{color:var(--danger);font-weight:700}.esp-v{color:var(--s)}
.esp-r{margin-top:16px;border-top:1px solid var(--l);padding-top:14px}.esp-rt{display:flex;justify-content:space-between;gap:12px;align-items:baseline}.esp-rt b{font-size:17px}.esp-rt small,.esp-a small{font-size:13px;color:var(--s)}
.esp-rel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:10px}.esp-rel section{grid-column:1/-1;min-width:0}.esp-rel :is(.bom,.ruim){grid-column:auto;border:1px solid var(--l);border-radius:16px;padding:14px}.esp-rel .esp-fz{border-radius:16px;padding:14px;background:color-mix(in srgb,#00864E 14%,transparent)}
.esp-rel h4{margin:0 0 6px;font-size:16px}.esp-rel .bom h4{color:var(--primary)}.esp-rel .ruim h4{color:var(--danger)}.esp-rel p{margin:0 0 7px;font-size:15px;line-height:1.5;overflow-wrap:anywhere}.esp-rel .li{padding-left:16px;position:relative}.esp-rel .li::before{content:"";position:absolute;left:2px;top:.62em;width:6px;height:6px;border-radius:50%;background:var(--p)}.esp-rel a{color:var(--p);font-weight:600}.esp-rel .fonte p{font-size:14px;margin-bottom:4px}
.esp-a{margin-top:14px;display:flex;flex-direction:column;gap:6px}.esp-a button{display:flex;justify-content:space-between;gap:12px;text-align:left;border:1px solid var(--l);background:transparent;color:var(--t);border-radius:12px;padding:10px 14px}.esp-a em{font-style:normal;color:var(--s);font-size:13px;flex:none}
@media(max-width:760px){.esp-o{flex-direction:column}.esp-rel{grid-template-columns:minmax(0,1fr)}}
`;
