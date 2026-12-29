// 🚨 CHECKLIST CHEGANDO SEM MEDIDA APROVADA — alerta de tela para a Supervisão de Medidas e do Checklist.
// Faixa fixa enquanto houver caso; a lista abre sozinha de manhã, depois do almoço e quando aparece um caso novo
// (para a Supervisão de Medidas, também toda vez que a página é aberta ou atualizada).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { sb } from "../lib/supabase";

type Caso = { id: string; cliente: string; pedido: string; quando: string; projetista: string | null; medida: string | null; etapa: string; medidor: string | null; data_medida: string | null; limite: string | null; cobrada: string | null; reaberta: string | null };
const LS = "a360-ck-sem-medida";
const iso = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const vez = () => { const d = new Date(); return iso(d) + (d.getHours() < 13 ? "m" : "t"); };
const ddmm = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dia = (s: string) => { const h = new Date(), a = new Date(h); a.setDate(a.getDate() + 1); const d = s.slice(0, 10);
  return d === iso(h) ? "Hoje" : d === iso(a) ? "Amanhã" : DIAS[new Date(d + "T12:00").getDay()][0].toUpperCase() + DIAS[new Date(d + "T12:00").getDay()].slice(1) + " " + ddmm(s); };
const primeiro = (n: string) => n.replace(/^.*—\s*/, "").split(" ")[0];

/** o que está travando e o que fazer, em uma frase */
function situacao(c: Caso): { t: string; s: string; acao: "aprovar" | "cobrar" | "direcionar" | "remarcar" | "ficha" } {
  if (c.etapa === "realizada" || c.etapa === "validar") return { t: "Medida feita, falta aprovar", s: c.medidor ? "Medida por " + c.medidor : "Feita na visita do consultor", acao: "aprovar" };
  if (c.etapa === "em_obra") return { t: "Cliente em obra", s: "Sem como medir agora. Avise o cliente e remarque o checklist.", acao: "remarcar" };
  if (c.etapa === "sem_ficha") return { t: "Sem ficha de medida", s: "Abra o checklist e peça a medida.", acao: "ficha" };
  if (c.etapa === "agendada" && c.medidor) return { t: "Com " + c.medidor + ", ainda não mediu", s: c.data_medida ? "Marcada para " + ddmm(c.data_medida) + " às " + c.data_medida.slice(11, 16) : "Sem data combinada com o cliente", acao: "cobrar" };
  return { t: "Ninguém direcionado para medir", s: "Escolha quem vai medir.", acao: "direcionar" };
}
const BOTAO = { aprovar: "Conferir e aprovar", cobrar: "Abrir a medida", direcionar: "Direcionar agora", remarcar: "Abrir o checklist", ficha: "Abrir o checklist" };

export default function AlertaMedidaCk() {
  const { R, abrirDetalhe, toast, detalheId } = useApp() as any;
  const vale = R.mySetores().includes("medidas_supervisao");
  const [l, setL] = useState<Caso[]>([]);
  const [ab, setAb] = useState(false);
  const [indo, setIndo] = useState("");
  const aberto = useRef(false); aberto.current = ab || !!detalheId;
  // 29/12: para quem agenda as medidas (Supervisão de Medidas), abre toda vez que entra ou atualiza a página
  const cadaCarga = R.mySetores().includes("medidas_supervisao");
  const primeira = useRef(true);

  const ler = async () => {
    const { data, error } = await sb.rpc("ck_sem_medida");
    if (error) return;
    const n: Caso[] = Array.isArray(data) ? data as any : [];
    setL(n);
    if (!n.length) { setAb(false); return; }
    let v: any = {}; try { v = JSON.parse(localStorage.getItem(LS) || "{}"); } catch { /* sem histórico */ }
    const novo = (cadaCarga && primeira.current) || v.vez !== vez() || n.some(c => !(v.ids || []).includes(c.id));
    primeira.current = false;
    if (novo && !aberto.current) setAb(true); // não atropela quem está com uma ficha aberta
  };
  useEffect(() => {
    if (!vale) return;
    ler(); const iv = setInterval(ler, 180000), foco = () => document.visibilityState === "visible" && ler();
    document.addEventListener("visibilitychange", foco);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", foco); };
  }, [vale]);
  // voltou da ficha: relê para o caso resolvido sair da lista
  useEffect(() => { if (vale && !detalheId) ler(); }, [detalheId]);
  if (!vale || !l.length) return null;

  const fechar = () => { try { localStorage.setItem(LS, JSON.stringify({ vez: vez(), ids: l.map(c => c.id) })); } catch { /* segue sem lembrar */ } setAb(false); };
  const abrir = (id: string) => { fechar(); abrirDetalhe(id); };
  const cobrar = async (c: Caso) => {
    if (!c.medida) return;
    setIndo(c.id);
    try { const r = await A.medidaCobrar(c.medida, "O checklist deste cliente é " + dia(c.quando).toLowerCase() + " às " + c.quando.slice(11, 16) + " e a medida ainda não foi enviada."); toast("Cobrança enviada para " + r.quem); await ler(); }
    catch (e: any) { toast(e.message); }
    setIndo("");
  };
  const ate = l.filter(c => ["Hoje", "Amanhã"].includes(dia(c.quando))).length;
  const grupos = [...new Set(l.map(c => c.quando.slice(0, 10)))];
  return <>
    <style>{CSS}</style>
    <button type="button" className="acm-f" onClick={() => setAb(true)}><i aria-hidden="true">!</i><span><b>{l.length === 1 ? "1 checklist chegando sem medida aprovada" : l.length + " checklists chegando sem medida aprovada"}</b><small>{ate ? (ate === 1 ? "1 deles é" : ate + " deles são") + " até amanhã" : "Nos próximos dias"}</small></span><em>Resolver</em></button>
    {ab && createPortal(<div className="acm-m"><div role="alertdialog" aria-label="Checklists sem medida aprovada">
      <header><i aria-hidden="true">!</i><div><h2>{l.length === 1 ? "1 checklist sem medida aprovada" : l.length + " checklists sem medida aprovada"}</h2><p>Sem a medida, o projetista não fecha o projeto com o cliente.</p></div></header>
      <div className="acm-l">{grupos.map(g => <section key={g}><h3 className={["Hoje", "Amanhã"].includes(dia(g)) ? "ja" : ""}>{dia(g)}{["Hoje", "Amanhã"].includes(dia(g)) ? ", " + ddmm(g) : ""}</h3>
        {l.filter(c => c.quando.slice(0, 10) === g).map(c => { const s = situacao(c); const ck = s.acao === "remarcar" || s.acao === "ficha"; return <article key={c.id}>
          <span className="h">{c.quando.slice(11, 16)}</span>
          <div className="t"><b>{c.cliente}</b><small>Venda {c.pedido}{c.projetista ? " · checklist com " + c.projetista : ""}</small>
            <p><strong>{s.t}</strong>{s.s}</p>{c.reaberta && <p className="r">Reaberta: {c.reaberta}</p>}
            {c.cobrada && <small>Última cobrança: {new Date(c.cobrada).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>}</div>
          <div className="b">{s.acao === "cobrar" && <button type="button" className="p" disabled={indo === c.id} onClick={() => cobrar(c)}>{indo === c.id ? "Enviando…" : "Cobrar " + primeiro(c.medidor!)}</button>}
            <button type="button" className={s.acao === "cobrar" ? "" : "p"} onClick={() => abrir(ck || !c.medida ? c.id : c.medida)}>{BOTAO[s.acao]}</button>
            {!ck && c.medida && <button type="button" className="k" onClick={() => abrir(c.id)}>Ver o checklist</button>}</div></article>; })}</section>)}</div>
      <footer><button type="button" onClick={fechar}>Ver depois</button></footer></div></div>, document.body)}
  </>;
}

const CSS = `
.acm-f i,.acm-f i *,.acm-m header i,.acm-m header i *{color:#fff!important}
.acm-f{display:flex;align-items:center;gap:13px;width:100%;text-align:left;border:0;border-radius:20px;padding:12px 16px;margin:0 0 14px;background:linear-gradient(120deg,#B3261E,#7E1612);color:#fff;font:inherit;cursor:pointer;box-shadow:0 12px 26px rgba(126,22,18,.28)}
.acm-f i{font-style:normal;width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.18);display:grid;place-items:center;font-size:26px;font-weight:800;flex:none}.acm-f span{flex:1;min-width:0}.acm-f b{display:block;font-size:17px;line-height:1.25}.acm-f small{font-size:14px}.acm-f em{font-style:normal;font-weight:800;font-size:15px;background:#fff;color:#8C1B15;border-radius:99px;padding:10px 18px;flex:none}
.acm-m{position:fixed;inset:0;z-index:1150;background:rgba(40,8,6,.55);display:grid;place-items:center;padding:18px}.acm-m>div{width:min(860px,100%);max-height:92vh;display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border-radius:26px;overflow:hidden;box-shadow:0 30px 80px rgba(40,8,6,.45)}
.acm-m header{display:flex;gap:14px;align-items:center;padding:20px 22px;background:linear-gradient(120deg,#B3261E,#7E1612);color:#fff}.acm-m header i{font-style:normal;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.18);display:grid;place-items:center;font-size:30px;font-weight:800;flex:none}.acm-m h2{margin:0;font-size:22px;color:#fff;letter-spacing:-.02em}.acm-m header p{margin:2px 0 0;font-size:15px}
.acm-l{overflow:auto;min-height:0;padding:4px 22px 14px}.acm-l h3{font-size:16px;margin:16px 0 6px}.acm-l h3.ja{color:var(--danger)}
.acm-l article{display:grid;grid-template-columns:66px minmax(0,1fr) 190px;gap:14px;padding:14px 0;border-top:1px solid var(--line)}.acm-l .h{font-size:19px;font-weight:800}.acm-l .t b{display:block;font-size:17px;line-height:1.25;overflow-wrap:anywhere}.acm-l small{font-size:13.5px;color:var(--ink-soft)}.acm-l p{margin:6px 0 0;font-size:14.5px;line-height:1.4}.acm-l p strong{display:block;color:var(--danger)}.acm-l p.r{color:var(--warn)}
.acm-l .b{display:flex;flex-direction:column;gap:7px}.acm-m button{font:inherit;font-size:15px;font-weight:700;min-height:44px;border-radius:14px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer;padding:0 12px}.acm-m button.p{background:var(--verde);color:#fff;border-color:transparent}.acm-m button.k{border:0;background:transparent;color:var(--primary);min-height:34px;text-decoration:underline}.acm-m button:disabled{opacity:.6}
.acm-m footer{border-top:1px solid var(--line);padding:12px 22px;display:flex;justify-content:flex-end}.acm-m footer button{padding:0 26px}
@media(max-width:760px){.acm-f{padding:11px 12px;gap:10px}.acm-f b{font-size:15.5px}.acm-f em{padding:9px 13px;font-size:14px}.acm-m{padding:0;place-items:end stretch}.acm-m>div{border-radius:26px 26px 0 0}.acm-l article{grid-template-columns:64px minmax(0,1fr);gap:8px 10px}.acm-l .b{grid-column:1/3}.acm-l{padding:4px 16px 14px}.acm-m header{padding:16px}.acm-m h2{font-size:19px}.acm-m footer button{width:100%}}
`;
