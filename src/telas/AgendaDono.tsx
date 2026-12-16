// 📅 Agenda da loja do dono: a mesma agenda da tela aberta na loja, sem senha e com tudo liberado.
// Um toque no cliente mostra quem é, quem atende e as imagens. Só leitura; a ficha completa abre num botão.
import { useState } from "react";
import { useApp } from "../estado";
import { FotoAnexo } from "../comp/FotoAnexo";
import { fmtTel } from "../lib/baseClientes";
import { fmtMoeda, hojeISO, isoLocal, parseData, parseMoeda } from "../lib/regras";

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const mais = (iso: string, n: number) => { const d = parseData(iso + "T12:00"); d.setDate(d.getDate() + n); return isoLocal(d).slice(0, 10); };
const ddmm = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const nomeCurto = (n: string) => (n || "").replace(/^(Consultora?|Vendedora?|Projetista|Suporte)\s+—\s+/, "");
const dataHora = (v: any) => { const s = String(v || "").replace(" ", "T"); return s ? ddmm(s) + (s.length > 10 ? " às " + s.slice(11, 16) : "") : ""; };
const acha = (c: any, q: string) => { const t = q.trim().toLowerCase(), n = t.replace(/\D/g, ""); return String(c.cliente || "").toLowerCase().includes(t) || (n.length >= 4 && String(c.telefone || "").replace(/\D/g, "").includes(n)); };
type Sit = "esperando" | "marcado" | "atendendo" | "venda" | "veio" | "faltou";
const SIT: Record<Sit, [string, string]> = { esperando: ["Sem vendedor", "📣"], marcado: ["Marcado", "🕒"], atendendo: ["Em atendimento", "💬"], venda: ["Comprou", "💰"], veio: ["Já veio", "✅"], faltou: ["Não veio", "🚫"] };

export default function AgendaDono({ movel }: { movel?: boolean }) {
  const { R, st, abrirDetalhe, openImg } = useApp() as any;
  const hoje = hojeISO();
  const [dia, setDia] = useState(hoje);
  const [ini, setIni] = useState(hoje);           // primeiro dia da tira
  const [q, setQ] = useState("");
  const [f, setF] = useState<"" | Sit>("");
  const [aberto, setAberto] = useState("");
  const todos = (st.chamados as any[]).filter(c => (R.domMarketing(c) || R.ehPorta(c)) && c.dataLoja);
  const doDia = (d: string) => todos.filter(c => String(c.dataLoja).slice(0, 10) === d);
  const sit = (c: any): Sit => { const s = R.statusClienteDe(c);
    if (c.venda && c.venda.status !== "cancelada") return "venda";
    if (R.atendendoAgora(c)) return "atendendo";
    if (["nao_compareceu", "loja_cancelada"].includes(s)) return "faltou";
    if (R.compareceu(c)) return "veio";
    return c.atendenteId || (c.tratativa && c.tratativa.atendenteExterno) ? "marcado" : "esperando"; };
  const l = doDia(dia).sort((a, b) => String(a.dataLoja).localeCompare(String(b.dataLoja)));
  const busca = q.trim().length >= 3;
  const lista = busca ? todos.filter(c => acha(c, q)).sort((a, b) => String(b.dataLoja).localeCompare(String(a.dataLoja))).slice(0, 40) : l.filter(c => !f || sit(c) === f);
  const origem = (c: any) => R.ehPorta(c) ? "Entrou na loja" : R.ehDireto(c) ? "Marketing" : c.consultorId ? "Consultor " + nomeCurto(R.nomeUser(c.consultorId)) : "Externo";
  const imgs = (c: any) => (c.anexos || []).filter((a: any) => a.tipo === "img");
  const tira = Array.from({ length: movel ? 5 : 7 }, (_, i) => mais(ini, i));
  const sel = aberto ? todos.find(c => c.id === aberto) : null;
  const irDia = (d: string) => { setDia(d); setF(""); setQ(""); };
  const d0 = parseData(dia + "T12:00");
  const titulo = (dia === hoje ? "Hoje, " : dia === mais(hoje, 1) ? "Amanhã, " : "") + DIAS[d0.getDay()].toLowerCase() + " " + ddmm(dia);

  return <section className={movel ? "agd cel" : "view active agd"}>
    <style>{CSS}</style>
    {!movel && <h2>Agenda da loja</h2>}
    <div className="agd-dias" role="group" aria-label="Escolher o dia">
      <button className="nav" aria-label="Dias anteriores" onClick={() => setIni(mais(ini, -tira.length))}>‹</button>
      {tira.map(d => { const n = doDia(d).length; return <button key={d} className={d === dia && !busca ? "on" : ""} onClick={() => irDia(d)}><small>{d === hoje ? "Hoje" : DIAS[parseData(d + "T12:00").getDay()].slice(0, 3)}</small><b>{d.slice(8, 10)}</b><em>{n}</em></button>; })}
      <button className="nav" aria-label="Próximos dias" onClick={() => setIni(mais(ini, tira.length))}>›</button>
    </div>
    <div className="agd-busca"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="🔎 Nome ou telefone do cliente, em qualquer dia" />
      {ini !== hoje && <button onClick={() => { setIni(hoje); irDia(hoje); }}>Voltar para hoje</button>}</div>
    {!busca && l.length > 0 && <div className="agd-nums">
      <button className={!f ? "on" : ""} onClick={() => setF("")}><b>{l.length}</b>todos</button>
      {(Object.keys(SIT) as Sit[]).map(k => { const n = l.filter(c => sit(c) === k).length; return n > 0 && <button key={k} className={"s-" + k + (f === k ? " on" : "")} onClick={() => setF(f === k ? "" : k)}><b>{n}</b>{SIT[k][0].toLowerCase()}</button>; })}
    </div>}
    <h3>{busca ? lista.length + (lista.length === 1 ? " cliente encontrado" : " clientes encontrados") : titulo}</h3>
    {!lista.length && <div className="agd-vz">{busca ? "Ninguém com esse nome ou telefone na agenda da loja." : "Nenhum cliente marcado para este dia."}</div>}
    <div className="agd-l">{lista.map(c => { const s = sit(c), fs = imgs(c), v = c.atendenteId ? nomeCurto(R.nomeUser(c.atendenteId)) : c.tratativa?.atendenteExterno || "";
      return <button key={c.id} className={"agd-c s-" + s} onClick={() => setAberto(c.id)}>
        <span className="h">{String(c.dataLoja).slice(11, 16) || "—"}{busca && <small>{ddmm(String(c.dataLoja))}</small>}</span>
        <span className="t"><b>{c.cliente}</b><span>{[c.produto, origem(c)].filter(Boolean).join(" · ")}</span><span>{v ? <>Vendedor <strong>{v}</strong></> : s === "esperando" ? <strong className="sv">Falta definir vendedor</strong> : "Sem vendedor registrado"}</span></span>
        {fs[0] ? <span className="f"><FotoAnexo a={fs[0]} /><em>{fs.length}</em></span> : <span className="f vazia">sem foto</span>}
        <span className="s">{SIT[s][1]} {SIT[s][0]}</span></button>; })}</div>

    {sel && <div className="agd-mod" onClick={() => setAberto("")}><div role="dialog" aria-label={"Cliente " + sel.cliente} onClick={e => e.stopPropagation()}>
      <div className="agd-mc"><div><small>{dataHora(sel.dataLoja)}</small><b>{sel.cliente}</b></div><button aria-label="Fechar" onClick={() => setAberto("")}>✕</button></div>
      <div className="agd-mb">
        <span className={"agd-s s-" + sit(sel)}>{SIT[sit(sel)][1]} {SIT[sit(sel)][0]}</span>
        <dl>{([["Interesse", sel.produto], ["Telefone", fmtTel(sel.telefone)], ["Endereço", sel.endereco], ["De onde veio", origem(sel)], ["Visita do consultor", sel.dataVisita && sel.consultorId ? dataHora(sel.dataVisita) : ""],
          ["Vendedor", sel.atendenteId ? nomeCurto(R.nomeUser(sel.atendenteId)) : sel.tratativa?.atendenteExterno || "ainda não definido"],
          ["Venda", sel.venda && sel.venda.status !== "cancelada" ? "nº " + (sel.venda.numero || "—") + (sel.venda.valor ? " · " + fmtMoeda(sel.venda.valorNum != null ? Number(sel.venda.valorNum) : parseMoeda(sel.venda.valor)) : "") : ""],
          ["Observação", sel.tratativa?.obs]] as [string, any][]).filter(x => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <h4>Imagens {imgs(sel).length > 0 && "(" + imgs(sel).length + ")"}</h4>
        {imgs(sel).length ? <div className="agd-fs">{imgs(sel).map((a: any, i: number) => <FotoAnexo key={a.id || i} a={a} alt={"Imagem " + (i + 1)} onClick={() => openImg(imgs(sel), i)} />)}</div> : <p>Nenhuma imagem anexada.</p>}
        {(sel.anexos || []).filter((a: any) => a.tipo !== "img" && a.url).map((a: any, i: number) => <a key={i} href={a.url} target="_blank" rel="noopener">{a.tipo === "pdf" ? "📄" : a.tipo === "video" ? "🎬" : "🔗"} {a.nome || "Arquivo"}</a>)}
      </div>
      <div className="agd-mp"><button onClick={() => { const id = sel.id; setAberto(""); abrirDetalhe(id); }}>Abrir a ficha completa</button></div>
    </div></div>}
  </section>;
}

const CSS = `
.agd h2{font-size:26px;margin:0 0 14px;letter-spacing:-.02em}.agd h3{font-size:18px;margin:18px 0 10px}.agd button{font:inherit;cursor:pointer;color:var(--ink)}
.agd-dias{display:flex;gap:8px}.agd-dias button{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:1px;padding:10px 4px;border-radius:18px;border:1px solid var(--vidro-b);background:var(--vidro);box-shadow:var(--shadow)}
.agd-dias small{font-size:13px;color:var(--ink-soft)}.agd-dias b{font-size:24px;line-height:1.1}.agd-dias em{font-style:normal;font-size:13px;font-weight:700;color:var(--primary)}
.agd-dias .on{background:var(--verde);border-color:transparent}.agd-dias .on :is(small,b,em){color:#fff}.agd-dias .nav{flex:0 0 44px;justify-content:center;font-size:24px}
.agd-busca{display:flex;gap:8px;margin:12px 0 0}.agd-busca input{flex:1;min-width:0;padding:14px 18px;border-radius:99px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-size:16px}.agd-busca button{border:0;border-radius:99px;padding:0 18px;background:var(--primary-soft);color:var(--primary);font-weight:700}
.agd-nums{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.agd-nums button{display:flex;align-items:baseline;gap:7px;padding:9px 16px;border-radius:99px;border:1.5px solid var(--line);background:var(--surface);font-size:14px}.agd-nums b{font-size:19px}.agd-nums .on{border-color:var(--primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--primary) 14%,transparent)}
.agd-l{display:grid;grid-template-columns:repeat(auto-fill,minmax(390px,1fr));gap:12px}.agd.cel .agd-l{grid-template-columns:minmax(0,1fr)}
.agd-c{--c:var(--ink-soft);display:grid;grid-template-columns:62px minmax(0,1fr) 76px;gap:4px 12px;align-items:center;text-align:left;padding:14px;border-radius:20px;border:1px solid var(--vidro-b);background:var(--vidro);box-shadow:var(--shadow)}
.agd-c:hover{border-color:var(--primary)}.agd-c .h{font-size:20px;font-weight:800;letter-spacing:-.02em}.agd-c .h small{display:block;font-size:13px;font-weight:600;color:var(--ink-soft)}
.agd-c .t{min-width:0;display:flex;flex-direction:column;gap:2px;font-size:14px;color:var(--ink-soft)}.agd-c .t b{font-size:17px;color:var(--ink);line-height:1.25;overflow-wrap:anywhere}.agd-c .t strong{color:var(--ink)}.agd-c .t strong.sv{color:var(--warn)}
.agd-c .f{position:relative;width:76px;height:76px;border-radius:14px;overflow:hidden;background:var(--surface-2)}.agd-c .f img{width:100%;height:100%;object-fit:cover;display:block}.agd-c .f em{position:absolute;right:5px;bottom:5px;font-style:normal;font-size:12px;font-weight:800;background:rgba(0,40,24,.78);color:#fff;border-radius:99px;padding:1px 8px}
.agd-c .f.vazia{display:grid;place-items:center;font-size:12px;color:var(--ink-soft)}.agd-c .s{grid-column:2/4}
.agd-c .s,.agd-s{justify-self:start;display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:700;padding:4px 12px;border-radius:99px;background:var(--surface-2);color:var(--ink-soft)}
.s-esperando .s,.agd-s.s-esperando{background:var(--warn-bg);color:var(--warn)}.s-atendendo .s,.agd-s.s-atendendo,.s-venda .s,.agd-s.s-venda{background:var(--primary-soft);color:var(--primary)}.s-faltou .s,.agd-s.s-faltou{background:var(--danger-bg);color:var(--danger)}
.agd-vz{padding:34px;text-align:center;border-radius:20px;background:var(--vidro);color:var(--ink-soft)}
.agd-mod{position:fixed;inset:0;z-index:70;background:rgba(0,30,18,.45);display:grid;place-items:center;padding:18px}.agd-mod>div{width:min(720px,100%);max-height:92vh;display:flex;flex-direction:column;background:var(--surface);border-radius:26px;overflow:hidden;box-shadow:0 30px 80px rgba(0,30,18,.35)}
.agd-mc{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:20px 22px 12px}.agd-mc small{font-size:14px;color:var(--ink-soft)}.agd-mc b{display:block;font-size:22px;line-height:1.2}.agd-mc button{width:44px;height:44px;border-radius:50%;border:0;background:var(--surface-2);flex:none}
.agd-mb{padding:0 22px 18px;overflow:auto;min-height:0}.agd-mb dl{margin:14px 0 0}.agd-mb dl div{display:flex;gap:12px;padding:7px 0;border-bottom:1px solid var(--line-soft);font-size:15px}.agd-mb dt{width:130px;flex:none;color:var(--ink-soft)}.agd-mb dd{margin:0;min-width:0;overflow-wrap:anywhere;white-space:pre-line}
.agd-mb h4{margin:18px 0 8px;font-size:16px}.agd-mb p{color:var(--ink-soft);margin:0}.agd-fs{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}.agd-fs img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px;cursor:zoom-in;background:var(--surface-2)}.agd-mb a{display:block;margin-top:8px;color:var(--primary);font-weight:700}
.agd-mp{padding:14px 22px;border-top:1px solid var(--line)}.agd-mp button{width:100%;min-height:50px;border:0;border-radius:16px;background:var(--verde);color:#fff;font-weight:800;font-size:16px}
@media(max-width:760px){.agd-dias{gap:5px}.agd-dias .nav{flex-basis:34px}.agd-mod{place-items:end stretch;padding:0}.agd-mod>div{border-radius:26px 26px 0 0}.agd-c{grid-template-columns:52px minmax(0,1fr) 68px;gap:4px 10px}.agd-c .f{width:68px;height:68px}.agd-c .h{font-size:17px}.agd-mb dt{width:104px}}
`;
