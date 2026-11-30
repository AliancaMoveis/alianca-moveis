// 📍 Clientes visitados — a consulta de quem recebeu a visita do consultor.
//
// Para quem acompanha a operação pela agenda offline (Washington, Weverton, Gestão e os gerentes):
// uma busca direta por nome, telefone, CPF/CNPJ ou nº da venda que devolve TODO cliente que teve
// visita — tenha ele agendado a loja depois ou não. A tela "Clientes" do Marketing abre no mês
// atual e mistura quem nunca foi visitado; aqui o período já começa aberto (tudo) e a lista só
// tem visita feita, que é o que serve para conferir a visita, as fotos e as medidas do cliente.
//
// Não cria acesso novo: a lista passa pelo mesmo R.podeVer(c) das outras telas.
import { useMemo, useState } from "react";
import { useApp } from "../estado";
import { STATUS_CLIENTE, fmtDate, fmtDateTime, soDigitos } from "../lib/regras";
import { fmtTel } from "../lib/baseClientes";

const tel8 = (x: any) => soDigitos(x).slice(-8);
/** etapa da medida em uma palavra, para caber na linha da lista */
const ETAPA_CURTA: Record<string, string> = { liberada: "aprovada", agendada: "a medir", pendente: "pendente", realizada: "em análise", validar: "a validar", em_obra: "em obra", cancelada: "cancelada", fora: "antiga" };
type Filtro = "todos" | "semloja" | "comloja" | "vendidos";

export default function ClientesVisitados({ movel }: { movel?: boolean }) {
  const { R, st, abrirDetalhe } = useApp() as any;
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filtro>("todos");
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [mostrar, setMostrar] = useState(60);

  // visita feita = o consultor marcou a visita como realizada (é o que o 360 grava em tratativa.realizada)
  const visitados = useMemo(() => (st.chamados || []).filter((c: any) =>
    c.tipo === "visita_consultor" && !!(c.tratativa && c.tratativa.realizada) && R.podeVer(c)), [st.chamados]);

  // medidas do mesmo cliente (pelo telefone ou pelo nº da venda): é o que ele quer ver ao abrir a ficha
  const medPorTel = useMemo(() => {
    const m: Record<string, any[]> = {};
    (st.chamados || []).forEach((c: any) => { if (c.tipo !== "medidas") return;
      [tel8(c.telefone), tel8(c.telefone2)].filter(x => x.length === 8).forEach(k => (m[k] = m[k] || []).push(c)); });
    return m;
  }, [st.chamados]);
  const medidasDo = (c: any) => {
    const vistos = new Set<string>(); const out: any[] = [];
    [tel8(c.telefone), tel8(c.telefone2)].filter(x => x.length === 8).forEach(k => (medPorTel[k] || []).forEach(m => { if (!vistos.has(m.id)) { vistos.add(m.id); out.push(m); } }));
    return out;
  };

  const quando = (c: any) => String((c.tratativa && c.tratativa.visitaRealizadaEm) || c.dataVisita || c.criadoEm || "").slice(0, 10);
  const porPeriodo = (c: any) => { const d = quando(c); return (!de || d >= de) && (!ate || d <= ate); };
  const base = visitados.filter(porPeriodo);
  const vendido = (c: any) => String(R.statusClienteDe(c) || "").startsWith("vendido");
  const cont = {
    todos: base.length,
    semloja: base.filter((c: any) => !c.dataLoja).length,
    comloja: base.filter((c: any) => !!c.dataLoja).length,
    vendidos: base.filter(vendido).length,
  };

  const t = q.trim().toLowerCase(), dg = soDigitos(q);
  let arr = base;
  if (f === "semloja") arr = arr.filter((c: any) => !c.dataLoja);
  else if (f === "comloja") arr = arr.filter((c: any) => !!c.dataLoja);
  else if (f === "vendidos") arr = arr.filter(vendido);
  if (t) arr = arr.filter((c: any) =>
    (c.cliente || "").toLowerCase().includes(t)
    || (c.endereco || "").toLowerCase().includes(t)
    || (dg.length >= 3 && (soDigitos(c.telefone).includes(dg) || soDigitos(c.telefone2).includes(dg)
      || soDigitos(c.clienteDoc).includes(dg) || soDigitos(c.pedido).includes(dg)
      || (c.venda && soDigitos(c.venda.numero).includes(dg)))));
  arr = arr.slice().sort((a: any, b: any) => quando(b).localeCompare(quando(a)));
  const total = arr.length;
  const lista = arr.slice(0, mostrar);

  const chips: [Filtro, string][] = [["todos", "Todos os visitados"], ["semloja", "Não agendou a loja"], ["comloja", "Agendou a loja"], ["vendidos", "Vendidos"]];

  const linha = (c: any) => {
    const md = medidasDo(c);
    const fotos = (c.anexos || []).filter((a: any) => a.tipo === "img").length;
    const cons = c.consultorId ? R.nomeUser(c.consultorId) : (c.tratativa && c.tratativa.visitaRealizadaPor) || "";
    const obs = (c.tratativa && c.tratativa.visitaRealizadaObs) || "";
    const marcas = [
      fotos ? "📷 " + fotos + (fotos === 1 ? " foto" : " fotos") : "",
      md.length ? "📐 " + (md.length === 1 ? "medida" : md.length + " medidas") + " · "
        + md.map((m: any) => ETAPA_CURTA[R.etapaMedida(m)] || R.etapaMedida(m))
            .filter((e: string, i: number, l: string[]) => l.indexOf(e) === i).join(", ") : "",
      c.dataLoja ? "🏬 loja " + fmtDate(String(c.dataLoja).slice(0, 10)) : "— não agendou a loja",
    ].filter(Boolean);
    return { md, fotos, cons, obs, marcas };
  };

  if (movel) return <>
    <form className="gr-busca" onSubmit={e => e.preventDefault()}>
      <input value={q} onChange={e => { setQ(e.target.value); setMostrar(60); }} placeholder="Nome, telefone, CPF ou nº da venda" />
      <button type="button" onClick={() => setQ("")}>{q ? "✕" : "🔎"}</button>
    </form>
    <div className="mv-seg" style={{ marginBottom: 8 }}>
      {chips.map(([k, l]) => <button key={k} className={f === k ? "on" : ""} onClick={() => { setF(k); setMostrar(60); }}>{l}<i>{cont[k]}</i></button>)}
    </div>
    <div className="mv-sec">📍 Clientes visitados <i>{total}</i></div>
    {!lista.length ? <div className="mv-vazio">{t ? "Nenhum cliente visitado com essa busca." : "Nenhum cliente visitado neste filtro."}</div>
      : lista.map((c: any) => { const x = linha(c);
        return <button key={c.id} className="mv-linha" onClick={() => abrirDetalhe(c.id)}>
          <b>{c.cliente}</b>
          <span>{[fmtTel(c.telefone || ""), x.cons ? "consultor " + x.cons : "", "visita " + fmtDate(quando(c))].filter(Boolean).join(" · ")}</span>
          <span>{x.marcas.join(" · ")}</span>
          <span style={{ color: "var(--ink-faint)" }}>{STATUS_CLIENTE[R.statusClienteDe(c)] || ""}{x.obs ? " · " + x.obs.slice(0, 70) : ""}</span>
        </button>; })}
    {total > lista.length && <button className="mv-mais" style={{ width: "100%" }} onClick={() => setMostrar(n => n + 60)}>Ver mais ({total - lista.length})</button>}
  </>;

  return (
    <section className="view active" id="view-cli-visitados">
      <div className="view-head"><div><h2>📍 Clientes visitados</h2>
        <p>Todo cliente que recebeu a visita do consultor — tenha agendado a loja depois ou não. Busque por nome, telefone, CPF/CNPJ ou nº da venda e abra a ficha para ver as fotos, as medidas e o histórico.</p></div></div>
      <div className="toolbar">
        <div className="search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input placeholder="Buscar por nome, telefone, CPF/CNPJ, endereço ou nº da venda" value={q} onChange={e => { setQ(e.target.value); setMostrar(60); }} /></div>
        <input type="date" style={{ maxWidth: 160 }} title="Visita de" value={de} onChange={e => setDe(e.target.value)} />
        <input type="date" style={{ maxWidth: 160 }} title="Visita até" value={ate} onChange={e => setAte(e.target.value)} />
        {(de || ate) && <button className="btn ghost sm" onClick={() => { setDe(""); setAte(""); }}>Todo o período</button>}
      </div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {chips.map(([k, l]) => <button key={k} className={"chip" + (f === k ? " on" : "")} onClick={() => { setF(k); setMostrar(60); }}>{l}<span className="n">{cont[k]}</span></button>)}
      </div>
      <div className="list">
        {lista.length ? lista.map((c: any) => { const x = linha(c);
          return <div className="cli-row" key={c.id} onClick={() => abrirDetalhe(c.id)}>
            <div>
              <div className="nome">{c.cliente}</div>
              <div className="meta">{[fmtTel(c.telefone || "") || "sem telefone", x.cons ? "consultor " + x.cons : "", c.endereco || ""].filter(Boolean).join(" · ")}</div>
              <div className="meta">{x.marcas.join(" · ")}{x.obs ? " · " + x.obs.slice(0, 120) : ""}</div>
            </div>
            <div className="dir">
              <span className="pill">{STATUS_CLIENTE[R.statusClienteDe(c)] || ""}</span>
              <div className="venda">Visita <b>{fmtDate(quando(c))}</b>{c.tratativa && c.tratativa.visitaRealizadaEm ? <><br />marcada {fmtDateTime(c.tratativa.visitaRealizadaEm)}</> : null}</div>
            </div>
          </div>; })
          : <div className="empty"><div className="big">Nenhum cliente visitado</div>{t ? "Nenhum resultado para essa busca." : "Ajuste o filtro ou o período."}</div>}
      </div>
      {total > lista.length && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setMostrar(n => n + 60)}>Ver mais ({total - lista.length} restantes)</button>}
    </section>
  );
}
