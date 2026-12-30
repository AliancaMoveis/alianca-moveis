import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { STATUS_CLIENTE, TIPO_REEMBOLSO, VENDA_STATUS, fmtDate, fmtDateTime, fmtMoeda, itensVenda } from "../lib/regras";
import { Kpi } from "./Dashboard";
import { SituacaoNoExact, useDecidirItem } from "../comp/DecidirItem";
import { DocCliente, QuadroExact, temQuadro, type AcoesQuadro } from "../comp/QuadroExact";
import { marcar360, situacaoExact, type ValorExact } from "../lib/situacaoExact";
import { PromissoriasAbertas, ValidarVenda, VendasRepetidas, decidirPendentesLote } from "../comp/VendaValidar";
import { promAbertas, itensPendentes, parseMoeda } from "../lib/regras";

export function Pendencias() {
  const { R, abrirDetalhe, executar } = useApp() as any;
  const { grupos, total } = R.minhasPendencias();
  const u = R.me()!;
  const urgentes = grupos.filter((g: any) => ["visitaatrasada", "semAtualizacaoMkt", "meusatrasados", "criticos", "devolvido"].includes(g.chave)).reduce((s: number, g: any) => s + g.itens.length, 0);
  const aguardando = grupos.filter((g: any) => ["aceite", "apvendas", "appromis", "aptransf", "direcionar", "designar"].includes(g.chave)).reduce((s: number, g: any) => s + g.itens.length, 0);
  return (
    <section className="view active" id="view-pendencias">
      <div className="view-head"><div><h2>Minhas pendências</h2><p id="pdSub">O que depende de você, {u.nome}. O que chega para o seu setor fica em “Minha fila”.</p></div></div>
      <div className="kpis" id="pdKpis">
        <Kpi n={total} l="Pendências" />
        <Kpi n={urgentes} l="Precisam de ação urgente" cls={urgentes ? "alert" : ""} cor={urgentes ? "var(--danger)" : undefined} />
        <Kpi n={aguardando} l="Aguardando sua decisão" />
        <Kpi n={grupos.length} l="Tipos de pendência" />
      </div>
      {!total && <div id="pdVazio" className="empty"><div className="big">Tudo em dia</div>Nenhuma pendência pessoal no momento.</div>}
      <div className={total ? "pc-dois" : ""}>{total > 0 && <aside className="pc-resumo"><b>Precisa de você</b>
        {grupos.map((g: any) => <button type="button" key={g.chave} onClick={() => document.getElementById("pd-" + g.chave)?.scrollIntoView({ behavior: "smooth", block: "start" })}><span>{g.titulo}</span><em>{g.itens.length}</em></button>)}
        <small>Some daqui assim que for resolvido.</small></aside>}
      <div id="pdSecoes">
        {grupos.map((g: any) => (
          <div className="ap-sec" key={g.chave} id={"pd-" + g.chave} style={{ scrollMarginTop: 90 }}>
            <h3>{g.titulo} <span className="badge b-tratativa">{g.itens.length}</span></h3>
            <div className="sub">{g.desc}</div>
            {g.itens.map((c: any) => {
              const dom = R.domMarketing(c);
              const sc = R.statusClienteDe(c);
              const linha = dom
                ? `${sc ? STATUS_CLIENTE[sc] : ""}${c.dataVisita && !c.dataLoja ? " · visita " + fmtDateTime(c.dataVisita) : ""}${c.dataLoja ? " · loja " + fmtDateTime(c.dataLoja) : ""}${c.venda ? " · venda " + c.venda.numero : ""}`
                : `${R.tipoNome(c.tipo)} · ${R.setorNome(c.setorDestino)}${c.pedido ? " · pedido " + c.pedido : ""}`;
              return (
                <div className="ap-item" key={c.id} style={{ borderLeftColor: g.cor }} onClick={() => abrirDetalhe(c.id)}>
                  <div><div className="nm">{c.cliente}</div><div className="meta">{linha}</div></div>
                  <div className="acoes">{["visitacanc", "lojacanc"].includes(g.chave) && <button className="btn primary sm" onClick={e => { e.stopPropagation(); executar(() => A.cienteCancelamento(c.id), "Ciente registrado"); }}>✓ Estou ciente</button>}<span className="pill">{c.id}</span></div>
                </div>
              );
            })}
          </div>
        ))}
      </div></div>
    </section>
  );
}

export function Aprovacoes() {
  const { R, abrirDetalhe, executar } = useApp();
  const p = R.pendenciasGestao();
  const [abrindo, setAbrindo] = useState("");
  const nProm = p.promissorias.reduce((n: number, c: any) => n + promAbertas(c.venda).length, 0);
  const reembPend = (R.state.reembolsos || []).filter((r: any) => r.status === "pendente");
  const decidirVenda = (id: string, ns: string) => executar(() => A.decidirVenda(id, ns, "aprovacoes"), "Venda " + VENDA_STATUS[ns].toLowerCase());
  const decidirTransf = (id: string, aceitar: boolean) => executar(() => A.responderTransferencia(id, aceitar, "aprovacoes"), aceitar ? "Transferência aprovada" : "Transferência recusada");
  const linhaVenda = (c: any, classe: string) => {
    const v = c.venda || {};
    return (
      <div className={"ap-item " + classe} key={c.id}>
        <div><div className="nm" onClick={() => abrirDetalhe(c.id)}>{c.cliente}</div>
          <div className="meta">Venda <b>{(Array.isArray(v.itens) ? itensPendentes(v).map((i: any) => i.numero).join(", ") : "") || v.numero || "—"}</b> · {v.dataVenda ? fmtDate(v.dataVenda) : "—"} · vendedor <b>{v.vendedor || "—"}</b>{c.consultorId ? " · consultor " + R.nomeUser(c.consultorId) : " · origem Marketing"}</div></div>
        <div><div className="val">{v.valor ? "R$ " + v.valor : "—"}</div>
          <div className="acoes">
            {abrindo !== c.id && <button className="btn primary sm" onClick={() => setAbrindo(c.id)}>Validar</button>}
          </div></div>
        {abrindo === c.id && <div style={{ gridColumn: "1/-1", marginTop: 8 }}><ValidarVenda c={c} onFeito={() => setAbrindo("")} /><button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setAbrindo("")}>Fechar</button></div>}
      </div>
    );
  };
  return (
    <section className="view active" id="view-aprovacoes">
      <div className="view-head"><div><h2>Aprovações</h2><p>Tudo que depende de uma decisão sua. Aja direto daqui, sem precisar abrir cada cliente.</p></div></div>
      <div className="kpis" id="apKpis">
        <Kpi n={p.vendasConfirmar.length} l="Pendentes de análise" cls={p.vendasConfirmar.length ? "alert" : ""} cor={p.vendasConfirmar.length ? "var(--warn)" : undefined} />
        <Kpi n={nProm} l="Promissórias em aberto" cor={nProm ? "var(--st-tratativa)" : undefined} />
        <Kpi n={p.transferencias.length} l="Transferências" cor={p.transferencias.length ? "var(--primary)" : undefined} />
        <Kpi n={reembPend.length} l="Reembolsos" cor={reembPend.length ? "var(--warn)" : undefined} />
        <Kpi n={p.total + reembPend.length} l="Total pendente" />
      </div>
      <ReembolsosGestao />
      {!p.total && !reembPend.length && <div id="apVazio" className="empty"><div className="big">Nada pendente</div>Não há nenhuma decisão aguardando você.</div>}
      <div id="apSecoes">
        {p.vendasConfirmar.length > 0 && <VendasLote lista={p.vendasConfirmar} linha={linhaVenda} />}
        <VendasRepetidas />
        <PromissoriasAbertas titulo="Promissórias em aberto — clique no cliente para registrar o pagamento" />
        {p.transferencias.length > 0 && <div className="ap-sec"><h3>Transferências de vendedor <span className="badge b-aberta">{p.transferencias.length}</span></h3>
          <div className="sub">Pedidos feitos <b>entre vendedores</b>. Gestão, Supervisão de Marketing e Suporte trocam direto, sem passar por aqui. Enquanto não houver aceite ou aprovação, o cliente segue com o vendedor atual.</div>
          {p.transferencias.map(c => { const tr = c.transferencia; return (
            <div className="ap-item transf" key={c.id}>
              <div><div className="nm" onClick={() => abrirDetalhe(c.id)}>{c.cliente}</div><div className="meta"><b>{R.nomeUser(tr.de)}</b> → <b>{R.nomeUser(tr.para)}</b> · solicitada por {R.nomeUser(tr.solicitadoPor)} em {fmtDateTime(tr.quando)}</div></div>
              <div className="acoes"><button className="btn primary sm" onClick={() => decidirTransf(c.id, true)}>Aprovar</button><button className="btn danger sm" onClick={() => decidirTransf(c.id, false)}>Recusar</button></div>
            </div>); })}
        </div>}
      </div>
    </section>
  );
}

// Reembolsos (pedágio, estacionamento…) pedidos por consultores e medidores — a Gestão aprova ou recusa
export function ReembolsosGestao() {
  const { R, executar, toast } = useApp() as any;
  const [motivo, setMotivo] = useState<Record<string, string>>({});
  const [ver, setVer] = useState<string>("");
  const [sel, setSel] = useState<Record<string, boolean>>({}); const [quem, setQuem] = useState("");
  const todos = (R.state.reembolsos || []).filter((r: any) => r.status === "pendente").sort((a: any, b: any) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
  if (!todos.length) return null;
  const lista = todos.filter((r: any) => !quem || r.usuarioId === quem);
  const pessoasR = Array.from(new Set(todos.map((r: any) => r.usuarioId))) as string[];
  const marc = lista.filter((r: any) => sel[r.id]);
  const somaR = marc.reduce((s: number, r: any) => s + r.valor, 0);
  const aprovarMarc = () => {
    if (!marc.length) { toast("Marque os reembolsos conferidos"); return; }
    if (!confirm(`Aprovar ${marc.length} reembolso(s) · ${fmtMoeda(somaR)}?`)) return;
    executar(() => A.aprovarReembolsosLote(marc.map((r: any) => r.id)), marc.length + " reembolso(s) aprovado(s)").then((ok: boolean) => ok && setSel({}));
  };
  const abrir = async (r: any) => { const u = await A.urlComprovante(r.path); if (!u) { toast("Não foi possível abrir o comprovante"); return; } if (/\.pdf$/i.test(r.path || "")) window.open(u, "_blank", "noopener"); else setVer(u); };
  return (
    <div className="ap-sec"><h3>Reembolsos <span className="badge b-tratativa">{lista.length}</span></h3>
      <div className="sub">Despesas de consultores e medidores (pedágio, estacionamento…). Aprovado entra no valor a receber do mês da despesa.</div>
      <div className="lote-bar">
        <select value={quem} onChange={e => { setQuem(e.target.value); setSel({}); }}><option value="">Todas as pessoas ({todos.length})</option>{pessoasR.map(u => <option key={u} value={u}>{R.nomeUser(u)} ({todos.filter((r: any) => r.usuarioId === u).length})</option>)}</select>
        <label style={{ fontSize: 13 }}><input type="checkbox" checked={lista.length > 0 && lista.every((r: any) => sel[r.id])} onChange={e => { const n = { ...sel }; lista.forEach((r: any) => (n[r.id] = e.target.checked)); setSel(n); }} /> marcar todos</label>
        <div className="lote-res"><b>{marc.length}</b> marcado(s) · <b>{fmtMoeda(somaR)}</b></div>
        <button className="btn primary sm" disabled={!marc.length} onClick={aprovarMarc}>✅ Aprovar marcados</button>
      </div>
      {lista.map((r: any) => (
        <div className="ap-item" key={r.id}>
          <div><div className="nm"><input type="checkbox" checked={!!sel[r.id]} onChange={() => setSel({ ...sel, [r.id]: !sel[r.id] })} style={{ marginRight: 8 }} />{R.nomeUser(r.usuarioId)} · {TIPO_REEMBOLSO[r.tipo] || r.tipo}</div>
            <div className="meta">{fmtDate(r.data)}{r.descricao ? " · " + r.descricao : ""}{r.chamadoId ? " · cliente " + r.chamadoId : ""} · <a href="#" onClick={e => { e.preventDefault(); abrir(r); }}>ver comprovante</a></div></div>
          <div><div className="val">{fmtMoeda(r.valor)}</div>
            <div className="acoes">
              <button className="btn primary sm" onClick={() => executar(() => A.decidirReembolso(r.id, true), "Reembolso aprovado")}>Aprovar</button>
              <input placeholder="Motivo da recusa" value={motivo[r.id] || ""} onChange={e => setMotivo({ ...motivo, [r.id]: e.target.value })} style={{ maxWidth: 160 }} />
              <button className="btn danger sm" onClick={() => { const m = (motivo[r.id] || "").trim(); if (m.length < 3) { toast("Escreva o motivo da recusa"); return; } executar(() => A.decidirReembolso(r.id, false, m), "Reembolso recusado"); }}>Recusar</button>
            </div></div>
        </div>))}
      {ver && <div className="overlay on" onMouseDown={e => { if (e.target === e.currentTarget) setVer(""); }}><div className="modal" style={{ maxWidth: 560 }}><div className="mh"><b>Comprovante</b><button className="x" onClick={() => setVer("")}>&times;</button></div><div className="mb"><img src={ver} alt="comprovante" style={{ width: "100%", borderRadius: 8 }} /></div></div></div>}
    </div>
  );
}

// uma venda pendente, com as mesmas ações da Confirmação de vendas
function LinhaVendaPend({ c, i, e, vendedor, marca, sel, n }: { c: any; i: any; e?: ValorExact; vendedor: string; marca: any; sel: boolean; n: number }) {
  const { R, abrirDetalhe, executar } = useApp() as any;
  const d = useDecidirItem(c, i || { id: "", numero: c.venda.numero, valor: 0, tipo: "pago" }, e);
  const data = i?.dataVenda || c.venda.dataVendaReal || c.venda.dataVenda || c.venda.quando;
  // venda antiga, sem lançamento nº a nº: só dá para efetivar ou cancelar inteira
  const inteira = (st: string, ok: string) => { if (confirm((st === "efetivada" ? "Validar" : "Cancelar") + " a venda " + c.venda.numero + " de " + c.cliente + "?")) executar(() => A.validarVenda(c.id, st, 0, []), ok); };
  return <><tr className={"cv-l pendente" + (sel ? " sel" : "") + (n > 1 ? " nog" : "")}>
    <td>{marca}</td>
    <td><b>{i ? i.numero : c.venda.numero}</b><div className="hint">{data ? fmtDate(data) : ""}{c.venda.dataVendaReal && c.venda.dataVendaReal !== c.venda.dataVenda ? <span title="Venda de mês anterior: conta no mês da aprovação"> ↻</span> : null}</div>
      <span className={"cv-tipo " + (c.consultorId ? "consultor" : "marketing")}>{c.consultorId ? "🧭 Consultor" : "🏬 Marketing"}</span>
      {i?.tipo === "promissoria" && <div className="hint" style={{ color: "var(--warn)" }}>📄 lançada como promissória{i.vencimento ? " · vence " + fmtDate(i.vencimento) : ""}</div>}</td>
    <td><a href="#" onClick={ev => { ev.preventDefault(); abrirDetalhe(c.id); }}><b>{c.cliente}</b></a>{R.verProspeccao(c) ? " 🧭" : ""} <span className="hint">{c.id}</span>
      {c.venda.status !== "registrada" ? <div className="hint">cliente já com venda efetivada</div> : null}{!temQuadro(e) && <DocCliente doc={e?.doc} />}<SituacaoNoExact e={e} semLista /></td>
    <td>{c.consultorId ? R.nomeUser(c.consultorId) : "—"}</td>
    <td>{vendedor}{c.venda.gerenteNome ? <div className="hint">gerente {c.venda.gerenteNome}</div> : null}</td>
    <td>{i ? d.valor : <b>{c.venda.valor ? "R$ " + c.venda.valor : "—"}</b>}</td>
    <td>{i ? d.botoes : <div className="cv-dec"><button className="btn sm" onClick={() => inteira("efetivada", "Venda efetivada")}>✅ Validar</button><button className="btn sm" style={{ color: "var(--danger)" }} onClick={() => inteira("cancelada", "Venda cancelada")}>❌ Cancelar</button></div>}</td>
  </tr>{d.painel && <tr className="cv-prom-row"><td colSpan={7}>{d.painel}</td></tr>}</>;
}

// Vendas pendentes: conferência coletiva com filtro por pessoa e ação em massa
function VendasLote({ lista, linha }: { lista: any[]; linha: (c: any, cl: string) => any }) {
  const { R, executar, abrirDetalhe, toast } = useApp() as any;
  const [quem, setQuem] = useState(""); const [sel, setSel] = useState<Record<string, boolean>>({}); const [modo, setModo] = useState<"tabela" | "cartoes">("tabela");
  // o que o Exact diz de cada nº; se não vier, a tela funciona igual, só sem o "conferido"
  const [valEx, setValEx] = useState<Record<string, ValorExact>>({});
  const chave = lista.flatMap((c: any) => itensVenda(c.venda).filter((i: any) => i.status === "registrada").map((i: any) => i.id)).join();
  useEffect(() => { A.vendaConfValores().then(v => setValEx(v || {})).catch(() => {}); }, [chave]);
  const [ocupQ, setOcupQ] = useState(false);
  // validar pelo quadro do cliente: a entrada no número dela, e a promissória só com o que falta
  const acoesDe = (c: any, its: any[]): AcoesQuadro => {
    const it = (n: string) => its.find((i: any) => i && String(i.numero) === n);
    const fazer = async (n: string, fn: () => Promise<any>, no: any, ok: string) => { setOcupQ(true); try { const foi = !!(await executar(fn, ok)); if (foi) setValEx(m => marcar360(m, n, no)); return foi; } finally { setOcupQ(false); } };
    return { valor: n => it(n) ? Number(it(n).valor) : null, ocupado: () => ocupQ,
      entrada: async n => { const i = it(n); return i ? fazer(n, () => A.decidirItensVenda(c.id, [{ id: i.id, status: "efetivada" }]), { pago: Number(i.valor), reg: null }, "Entrada " + n + " validada") : false; },
      prom: async (n, v) => { const i = it(n); return i ? fazer(n, () => A.itemPromissoria(i.id, v, 0), { prom: v, reg: null }, "Promissória " + n + " registrada") : false; } };
  };
  const vendedorDe = (c: any) => c.atendenteId ? R.nomeUser(c.atendenteId) : (c.venda.vendedor || "—");
  const pessoas: Record<string, string> = {};
  lista.forEach((c: any) => { pessoas["v:" + vendedorDe(c)] = "Vendedor · " + vendedorDe(c); if (c.consultorId) pessoas["c:" + c.consultorId] = "Consultor · " + R.nomeUser(c.consultorId); if (c.venda.gerenteNome) pessoas["g:" + c.venda.gerenteNome] = "Gerente · " + c.venda.gerenteNome; });
  // filtros: origem (consultor × marketing), consultor e período da venda
  const [origem, setOrigem] = useState<"" | "consultor" | "marketing">(""); const [cons, setCons] = useState(""); const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const dataDe = (c: any) => String(c.venda.dataVendaReal || c.venda.dataVenda || c.venda.quando || "").slice(0, 10);
  const consultores = Array.from(new Set(lista.filter((c: any) => c.consultorId).map((c: any) => c.consultorId))) as string[];
  const passaFiltros = (c: any, semCons = false) => (!origem || (origem === "consultor" ? !!c.consultorId : !c.consultorId))
    && (semCons || !cons || c.consultorId === cons) && (!de || dataDe(c) >= de) && (!ate || dataDe(c) <= ate);
  const filtra = (c: any) => passaFiltros(c) && (!quem || (quem.startsWith("v:") ? "v:" + vendedorDe(c) === quem : quem.startsWith("c:") ? "c:" + c.consultorId === quem : "g:" + c.venda.gerenteNome === quem));
  const limpar = () => { setOrigem(""); setCons(""); setDe(""); setAte(""); setQuem(""); setSel({}); };
  const vis = lista.filter(filtra).sort((a: any, b: any) => String(a.venda.dataVenda || a.venda.quando).localeCompare(String(b.venda.dataVenda || b.venda.quando)));
  const marcados = vis.filter((c: any) => sel[c.id]);
  // valor a confirmar: soma dos lançamentos pendentes (vendas pagas + promissórias)
  const pend = (c: any) => itensPendentes(c.venda);
  const val = (c: any) => Array.isArray(c.venda.itens) ? pend(c).reduce((s: number, i: any) => s + i.valor, 0) : c.venda.valorNum != null ? Number(c.venda.valorNum) : parseMoeda(c.venda.valor);
  const nums = (c: any) => Array.isArray(c.venda.itens) ? pend(c).map((i: any) => i.numero).join(", ") : c.venda.numero;
  const soma = marcados.reduce((s: number, c: any) => s + val(c), 0);
  const todosOk = vis;
  const tudo = todosOk.length > 0 && todosOk.every((c: any) => sel[c.id]);
  const alternarTudo = () => { const n = { ...sel }; todosOk.forEach((c: any) => (n[c.id] = !tudo)); setSel(n); };
  /** o que o Exact avisa sobre as vendas pagas deste cliente (promissória, sumiu do relatório…), para a confirmação em lote */
  const alerta = (c: any) => { const l = pend(c).filter((i: any) => i.tipo === "pago").map((i: any) => situacaoExact(valEx[i.numero])).filter(s => s && s.k !== "efetivada").map(s => s!.rotulo); return l.length ? "  ⚠️ " + Array.from(new Set(l)).join(", ") : ""; };
  const agir = (status: "efetivada" | "cancelada") => {
    if (!marcados.length) { toast("Marque as vendas conferidas"); return; }
    const txt = status === "efetivada" ? "EFETIVAR" : "CANCELAR";
    if (!confirm(`${txt} ${marcados.length} venda(s) · ${fmtMoeda(soma)}?\n\n${marcados.map((c: any) => "• " + nums(c) + " · " + c.cliente + " · " + fmtMoeda(val(c)) + alerta(c)).join("\n")}`)) return;
    executar(() => decidirPendentesLote(marcados, status), marcados.length + (status === "efetivada" ? " venda(s) efetivada(s)" : " venda(s) cancelada(s)")).then((ok: boolean) => ok && setSel({}));
  };
  return (
    <div className="ap-sec"><h3>Vendas pendentes de análise <span className="badge b-tratativa">{lista.length}</span></h3>
      <div className="sub">Confira em conjunto (por vendedor, consultor ou gerente), marque as conferidas e efetive de uma vez. Venda paga gera comissão; <b>promissória</b> vira valor pendente (comissão quando for paga). Em cada venda dá para mudar o valor, validar, lançar como promissória ou cancelar.</div>
      <div className="lote-bar" style={{ flexWrap: "wrap" }}>
        <select value={origem} onChange={e => { const v = e.target.value as any; setOrigem(v); if (v === "marketing") setCons(""); setSel({}); }}>
          <option value="">Consultor e marketing ({lista.length})</option>
          <option value="consultor">🧭 Só consultor ({lista.filter((c: any) => c.consultorId).length})</option>
          <option value="marketing">📣 Só marketing ({lista.filter((c: any) => !c.consultorId).length})</option></select>
        {origem !== "marketing" && <select value={cons} onChange={e => { setCons(e.target.value); setSel({}); }}><option value="">Todos os consultores</option>
          {consultores.map(u => ({ u, n: R.nomeUser(u) })).sort((a, b) => a.n.localeCompare(b.n)).map(({ u, n }) => <option key={u} value={u}>{n} ({lista.filter((c: any) => c.consultorId === u && passaFiltros(c, true)).length})</option>)}</select>}
        <label className="hint" style={{ display: "flex", gap: 4, alignItems: "center" }}>de <input type="date" value={de} onChange={e => { setDe(e.target.value); setSel({}); }} style={{ width: "auto" }} /></label>
        <label className="hint" style={{ display: "flex", gap: 4, alignItems: "center" }}>até <input type="date" value={ate} onChange={e => { setAte(e.target.value); setSel({}); }} style={{ width: "auto" }} /></label>
        {(origem || cons || de || ate || quem) && <button className="btn ghost sm" onClick={limpar}>✕ Limpar filtros</button>}
        <select value={quem} onChange={e => { setQuem(e.target.value); setSel({}); }}><option value="">Todas as pessoas ({lista.filter((c: any) => passaFiltros(c)).length})</option>{Object.entries(pessoas).sort((a, b) => a[1].localeCompare(b[1])).map(([k, l]) => <option key={k} value={k}>{l} ({lista.filter((c: any) => passaFiltros(c) && (k.startsWith("v:") ? "v:" + vendedorDe(c) === k : k.startsWith("c:") ? "c:" + c.consultorId === k : "g:" + c.venda.gerenteNome === k)).length})</option>)}</select>
        <div className="lote-res"><b>{marcados.length}</b> marcada(s) · <b>{fmtMoeda(soma)}</b></div>
        <button className="btn primary sm" disabled={!marcados.length} onClick={() => agir("efetivada")}>✅ Efetivar marcadas</button>
        <button className="btn danger sm" disabled={!marcados.length} onClick={() => agir("cancelada")}>❌ Cancelar marcadas</button>
        <button className="btn ghost sm" onClick={() => setModo(modo === "tabela" ? "cartoes" : "tabela")}>{modo === "tabela" ? "Ver em cartões" : "Ver em tabela"}</button>
      </div>
      {modo === "cartoes" ? vis.map((c: any) => linha(c, "")) :
        <div className="panel cv-tabela" style={{ overflowX: "auto", padding: 0 }}><table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", minWidth: 940 }}>
          <colgroup><col style={{ width: 30 }} /><col style={{ width: "15%" }} /><col style={{ width: "28%" }} /><col style={{ width: "14%" }} /><col /><col style={{ width: 150 }} /><col style={{ width: 140 }} /></colgroup>
          <thead><tr><th><input type="checkbox" style={{ width: "auto" }} checked={tudo} onChange={alternarTudo} title="Marcar todas" /></th><th>Venda</th><th>Cliente</th><th>Consultor</th><th>Vendedor</th><th>Valor</th><th>Decisão</th></tr></thead>
          <tbody>{vis.map((c: any) => { const its = Array.isArray(c.venda.itens) ? pend(c) : [null];
            return its.map((i: any, k: number) => <LinhaVendaPend key={c.id + (i?.id || "")} c={c} i={i} e={i ? valEx[i.numero] : undefined} vendedor={vendedorDe(c)} n={its.length} marca={k ? null : <input type="checkbox" style={{ width: "auto" }} title={its.length > 1 ? "Marca as " + its.length + " vendas deste cliente" : "Marcar"} checked={!!sel[c.id]} onChange={() => setSel({ ...sel, [c.id]: !sel[c.id] })} />} sel={!!sel[c.id]} />).concat(its.filter((i: any, k: number) => i && temQuadro(valEx[i.numero]) && !its.slice(0, k).some((o: any) => temQuadro(valEx[o.numero]) && !!valEx[o.numero].doc && valEx[o.numero].doc === valEx[i.numero].doc))
              .map((i: any) => <tr key={"qx" + i.id} className="qx-linha"><td colSpan={7}><QuadroExact numero={String(i.numero)} e={valEx[i.numero]} marcar={its.map((o: any) => String(o.numero))} acoes={acoesDe(c, its)} /></td></tr>)); })}</tbody>
          <tfoot><tr><td colSpan={5}><b>Total na tela ({vis.length} cliente{vis.length === 1 ? "" : "s"})</b></td><td colSpan={2}><b>{fmtMoeda(vis.reduce((s: number, c: any) => s + val(c), 0))}</b></td></tr></tfoot>
        </table></div>}
    </div>
  );
}
