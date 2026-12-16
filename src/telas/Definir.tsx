// Definir vendedor: tela de trabalho do Suporte Consultores (Carla), Supervisão Marketing e Gestão.
// Clientes com data na loja e sem vendedor, agrupados por dia, com a agenda de cada vendedor ao lado.
import { useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { SelVendedor, confirmarDisp, registrarIndisp, sugestaoVendedor , SeloFreela } from "../comp/SelVendedor";
import { SeloLitoral } from "../comp/Ticket";
import { DIAS_SEMANA, TURNOS, hojeISO, isoLocal, parseData } from "../lib/regras";

const dia = (c: any) => String(c.dataLoja || "").slice(0, 10);
const hora = (c: any) => { const s = String(c.dataLoja || ""); return s.length > 10 ? s.slice(11, 16) : "—"; };
const minutos = (c: any) => { const h = hora(c); return h === "—" ? null : +h.slice(0, 2) * 60 + +h.slice(3, 5); };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const rotuloDia = (iso: string) => { const d = parseData(iso + "T12:00"); return DIAS[d.getDay()] + ", " + d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };

export default function Definir() {
  const { R, st, abrirDetalhe } = useApp() as any;
  const [aba, setAba] = useState<"sem" | "definidos" | "parecer" | "passaram">("sem");
  const [orig, setOrig] = useState<"" | "marketing" | "externo">("");
  // começou a valer em 14/10/2026: o que é anterior ficou da migração e não aparece aqui
  const MARCO = "2026-10-14";
  const hoje = hojeISO();
  const d = new Date(); d.setDate(d.getDate() + 1); const amanha = isoLocal(d);
  const d7 = new Date(); d7.setDate(d7.getDate() + 7); const ate7 = isoLocal(d7);

  const mkt = st.chamados.filter((c: any) => R.domMarketing(c) && R.podeVer(c) && (!orig || R.origemLoja(c) === orig));
  const valida = (c: any) => c.dataLoja ? dia(c) >= MARCO : String(c.criadoEm || "").slice(0, 10) >= MARCO;
  const semTodos = mkt.filter((c: any) => c.setorDestino === "suporte_consultores" && !c.atendenteId && valida(c) && R.statusClienteDe(c) === "agendado_loja" && R.precisaDefinirVendedor(c));
  // "já passaram": data da loja vencida (a partir de 14/10) e ainda sem vendedor
  const passaram = semTodos.filter((c: any) => c.dataLoja && dia(c) < hoje).sort((a: any, b: any) => String(b.dataLoja).localeCompare(String(a.dataLoja)));
  const sem = semTodos.filter((c: any) => !(c.dataLoja && dia(c) < hoje))
    .sort((a: any, b: any) => String(a.dataLoja || "9").localeCompare(String(b.dataLoja || "9")));
  const comVend = mkt.filter((c: any) => c.atendenteId && c.dataLoja && dia(c) >= hoje && !c.venda && R.statusClienteDe(c) !== "nao_compareceu");
  const definidos = comVend.filter((c: any) => dia(c) <= ate7).sort((a: any, b: any) => String(a.dataLoja).localeCompare(String(b.dataLoja)));
  const vendedores = R.vendAgenda();
  const semParecer = mkt.filter((c: any) => R.semParecer(c) && c.dataLoja && dia(c) >= MARCO).sort((a: any, b: any) => String(a.dataLoja).localeCompare(String(b.dataLoja)));

  const passou: any[] = [], nHoje = sem.filter((c: any) => dia(c) === hoje), nAm = sem.filter((c: any) => dia(c) === amanha);
  // grupos por dia (data vencida primeiro)
  const grupos: [string, string, any[]][] = [];
  if (passou.length) grupos.push(["passou", "Data da loja já passou", passou]);
  const semData = sem.filter((c: any) => !c.dataLoja);
  const futuros: Record<string, any[]> = {};
  sem.filter((c: any) => c.dataLoja && dia(c) >= hoje).forEach((c: any) => (futuros[dia(c)] = futuros[dia(c)] || []).push(c));
  Object.keys(futuros).sort().forEach(k => grupos.push([k, k === hoje ? "Hoje · " + rotuloDia(k) : k === amanha ? "Amanhã · " + rotuloDia(k) : rotuloDia(k), futuros[k]]));
  if (semData.length) grupos.push(["semdata", "Sem data na loja", semData]);

  const agendaDe = (uid: string) => comVend.filter((c: any) => c.atendenteId === uid);

  return (
    <section className="view active" id="view-definir">
      <div className="view-head"><div><h2>Definir vendedor</h2>
        <p>Clientes com vinda à loja agendada (a partir de 14/10) que ainda não têm vendedor. <b>Marketing direto na loja não precisa de vendedor</b> — defina se quiser; os marcados <b>🙋 Pediu vendedor</b> foram pedidos pelas operadoras. Escolha quem atende: o cliente vai para a fila do vendedor na hora. <b>Externos</b> (do consultor) ficam com o Suporte Consultores; <b>Marketing</b> com a Supervisão Marketing ou o Gerente de Loja.</p></div></div>

      <div className="dv-kpis">
        <button className={"dv-kpi" + (sem.length ? " on" : "")} onClick={() => setAba("sem")}><b>{sem.length}</b><span>Sem vendedor</span></button>
        <button className={"dv-kpi" + (passaram.length ? " alerta" : "")} onClick={() => setAba("passaram")}><b>{passaram.length}</b><span>Já passaram — sem vendedor</span></button>
        <div className={"dv-kpi" + (nHoje.length ? " hoje" : "")}><b>{nHoje.length}</b><span>Vêm hoje</span></div>
        <div className="dv-kpi"><b>{nAm.length}</b><span>Vêm amanhã</span></div>
        <button className={"dv-kpi" + (semParecer.length ? " alerta" : "")} onClick={() => setAba("parecer")}><b>{semParecer.length}</b><span>Já vieram — sem parecer</span></button>
      </div>

      <div className="subnav" style={{ marginBottom: 14 }}>
        <button className={aba === "sem" ? "on" : ""} onClick={() => setAba("sem")}>Sem vendedor{sem.length ? ` (${sem.length})` : ""}</button>
        <button className={aba === "parecer" ? "on" : ""} onClick={() => setAba("parecer")}>Sem parecer do vendedor{semParecer.length ? ` (${semParecer.length})` : ""}</button>
        <button className={aba === "definidos" ? "on" : ""} onClick={() => setAba("definidos")}>Já definidos — próximos 7 dias ({definidos.length})</button>
        <button className={aba === "passaram" ? "on" : ""} onClick={() => setAba("passaram")}>Já passaram ({passaram.length})</button>
      </div>
      <div className="subnav" style={{ marginBottom: 14 }}>
        <button className={orig === "" ? "on" : ""} onClick={() => setOrig("")}>Todos</button>
        <button className={orig === "marketing" ? "on" : ""} onClick={() => setOrig("marketing")}>🏬 Marketing (direto na loja)</button>
        <button className={orig === "externo" ? "on" : ""} onClick={() => setOrig("externo")}>📍 Consultor externo</button>
      </div>

      <div className="dv-grid">
        <div>
          {aba === "sem" ? (
            grupos.length ? grupos.map(([k, titulo, arr]) => (
              <div key={k} className="dv-dia">
                <div className={"dv-dia-tit" + (k === "passou" ? " alerta" : k === hoje ? " hoje" : "")}>{titulo}<span>{arr.length}</span></div>
                {arr.map((c: any) => <Cartao key={c.id} c={c} vendedores={vendedores} comVend={comVend} abrir={() => abrirDetalhe(c.id)} />)}
              </div>
            )) : <div className="empty"><div className="big">Tudo definido</div>Nenhum cliente agendado está sem vendedor.</div>
          ) : aba === "passaram" ? (
            passaram.length ? <div className="dv-dia"><div className="dv-dia-tit alerta">Data da loja já passou e ninguém foi definido<span>{passaram.length}</span></div>{passaram.map((c: any) => <Cartao key={c.id} c={c} vendedores={vendedores} comVend={comVend} abrir={() => abrirDetalhe(c.id)} />)}</div>
              : <div className="empty"><div className="big">Nada aqui</div>Nenhum cliente com data já passada ficou sem vendedor.</div>
          ) : aba === "parecer" ? (
            semParecer.length ? <div className="dv-dia"><CobrarTodos lista={semParecer} />{semParecer.map((c: any) => <CartaoParecer key={c.id} c={c} abrir={() => abrirDetalhe(c.id)} />)}</div>
              : <div className="empty"><div className="big">Tudo em dia</div>Todos os clientes que já vieram têm parecer do vendedor.</div>
          ) : (
            definidos.length ? <div className="dv-dia">{definidos.map((c: any) => <Cartao key={c.id} c={c} vendedores={vendedores} comVend={comVend} abrir={() => abrirDetalhe(c.id)} troca />)}</div>
              : <div className="empty"><div className="big">Nada nos próximos 7 dias</div>Nenhum cliente com vendedor definido vem à loja nesse período.</div>
          )}
        </div>

        <aside className="dv-side">
          <div className="dv-side-tit">Agenda dos vendedores</div>
          <div className="dv-side-sub">Para distribuir melhor: quantos clientes cada um já tem.</div>
          {vendedores.length ? vendedores.map((v: any) => {
            const ag = agendaDe(v.id), h = ag.filter((c: any) => dia(c) === hoje), s = ag.filter((c: any) => dia(c) <= ate7);
            const prox = ag.slice().sort((a: any, b: any) => String(a.dataLoja).localeCompare(String(b.dataLoja))).slice(0, 3);
            return (
              <div key={v.id} className="dv-vend">
                <div className="dv-vend-top"><b>{v.nome}</b>{v.fazProjeto !== false ? <span className="pill" style={{ background: "var(--primary)", color: "#fff", whiteSpace: "nowrap" }}>📐 projetista</span> : <span className="pill" style={{ whiteSpace: "nowrap" }}>só vendedor</span>}<SeloFreela u={v} /><span className="dv-n" title="Hoje">{h.length} hoje</span><span className="dv-n cinza" title="Próximos 7 dias">{s.length} na semana</span></div>
                {(v.folga !== null && v.folga !== undefined) || v.turno ? <div className="dv-vend-l" style={{ cursor: "default", color: "var(--ink-faint)" }}>{v.folga !== null && v.folga !== undefined ? "Folga " + DIAS_SEMANA[v.folga] : ""}{v.turno && TURNOS[v.turno] ? (v.folga !== null && v.folga !== undefined ? " · " : "") + TURNOS[v.turno].rot : ""}</div> : null}
                {prox.length ? prox.map((c: any) => <div key={c.id} className="dv-vend-l" onClick={() => abrirDetalhe(c.id)}>{dia(c) === hoje ? "hoje" : rotuloDia(dia(c)).split(",")[1].trim()} {hora(c)} · {c.cliente}</div>)
                  : <div className="dv-vend-l vazio">Sem clientes agendados</div>}
              </div>
            );
          }) : <div className="dv-vend-l vazio">Nenhum vendedor cadastrado.</div>}
        </aside>
      </div>
    </section>
  );
}

function CartaoParecer({ c, abrir }: any) {
  const { R, executar: ex } = useApp() as any;
  const t = c.tratativa || {};
  return (
    <div className="dv-card" style={{ borderLeftColor: t.cobradoEm ? "var(--critico)" : "var(--danger)" }}>
      <div className="dv-hora" style={{ color: "var(--danger)" }}><b>{hora(c)}</b><span>{dia(c) === hojeISO() ? "hoje" : rotuloDia(dia(c)).split(",")[1].trim()}</span></div>
      <div className="dv-info" onClick={abrir}>
        <div className="dv-nome"><span className={"origem " + R.origemLoja(c)}>{R.origemLoja(c) === "marketing" ? "Marketing" : "Externo"}</span> {c.cliente} <span className="dv-id">{c.id}</span></div>
        <div className="dv-meta">vendedor <b>{R.nomeUser(c.atendenteId)}</b>{c.consultorId ? " · consultor " + R.nomeUser(c.consultorId) : ""}{t.parecerEm ? " · último parecer antes da vinda" : " · nenhum parecer"}</div>
        {t.cobradoEm && <div className="dv-tags"><span className="badge b-critico">Cobrado {fmtCurto(t.cobradoEm)} por {t.cobradoPor}</span></div>}
      </div>
      <div className="dv-acao"><button className="btn primary sm" style={{ gridColumn: "1/-1" }} onClick={() => ex(() => A.cobrarParecer(c.id), "Parecer cobrado — o vendedor vê nas pendências")}>{t.cobradoEm ? "Cobrar de novo" : "Cobrar parecer do vendedor"}</button></div>
    </div>
  );
}
// Cobrar o parecer de todo mundo da aba de uma vez. Pede confirmação porque cada cobrança cai nas
// pendências de um vendedor — disparar sem querer enche a tela de meia loja.
function CobrarTodos({ lista }: { lista: any[] }) {
  const { executar: ex } = useApp() as any;
  const [indo, setIndo] = useState(false);
  const novos = lista.filter((c: any) => !(c.tratativa || {}).cobradoEm);
  const disparar = async (alvo: any[], rotulo: string) => {
    if (!alvo.length) return;
    if (!window.confirm(`Cobrar o parecer de ${alvo.length} ${alvo.length === 1 ? "cliente" : "clientes"} (${rotulo})?\n\nCada um cai nas pendências do vendedor responsável.`)) return;
    setIndo(true);
    try { await ex(() => A.cobrarParecerLote(alvo.map((c: any) => c.id)), `Parecer cobrado de ${alvo.length} ${alvo.length === 1 ? "cliente" : "clientes"}`); }
    finally { setIndo(false); }
  };
  return (
    <div className="dv-card" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", borderLeftColor: "var(--primary)" }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <b>Cobrar de uma vez</b>
        <div className="dv-meta">
          {lista.length} na lista{novos.length ? ` · ${novos.length} nunca ${novos.length === 1 ? "foi cobrado" : "foram cobrados"}` : " · todos já foram cobrados ao menos uma vez"}
        </div>
      </div>
      {novos.length > 0 && novos.length < lista.length &&
        <button className="btn sm" disabled={indo} onClick={() => disparar(novos, "nunca cobrados")}>
          Só os nunca cobrados ({novos.length})
        </button>}
      <button className="btn primary sm" disabled={indo} onClick={() => disparar(lista, "todos da lista")}>
        {indo ? "Cobrando…" : `Cobrar todos (${lista.length})`}
      </button>
    </div>
  );
}

const fmtCurto = (v: any) => new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Cartao({ c, vendedores, comVend, abrir, troca }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [v, setV] = useState(troca ? c.atendenteId : "");
  const hoje = hojeISO();
  const noDia = (uid: string) => comVend.filter((x: any) => x.atendenteId === uid && x.id !== c.id && dia(x) === dia(c));
  // sugestão: quem tem menos clientes no dia
  const { st } = useApp() as any;
  const sug = !troca ? sugestaoVendedor(R, st.chamados, c, vendedores) : null;
  const imgs = (c.anexos || []).filter((a: any) => a.tipo === "img").length;
  const t = c.tratativa || {};
  const cor = !c.dataLoja ? "var(--ink-faint)" : dia(c) < hoje ? "var(--danger)" : dia(c) === hoje ? "var(--warn)" : "var(--primary)";
  const definir = async () => {
    if (!v) { toast("Escolha o vendedor"); return; }
    if (troca && v === c.atendenteId) { toast("Já é este vendedor"); return; }
    const d = confirmarDisp(R, v, c.dataLoja, c); if (!d.ok) return;
    const ok = troca ? await ex(() => A.trocarVendedor(c.id, v), "Vendedor alterado") : await ex(() => A.designarProjetista(c.id, v), "Vendedor definido — cliente na fila dele");
    if (ok) registrarIndisp(c.id, v, d.motivo);
  };
  return (
    <div className="dv-card" style={{ borderLeftColor: cor }}>
      <div className="dv-hora" style={{ color: cor }}><b>{hora(c)}</b><span>{c.dataLoja ? (dia(c) === hoje ? "hoje" : rotuloDia(dia(c)).split(",")[1].trim()) : "sem data"}</span></div>
      <div className="dv-info" onClick={abrir}>
        <div className="dv-nome"><span className={"origem " + R.origemLoja(c)}>{R.origemLoja(c) === "marketing" ? "Marketing" : "Externo"}</span> {c.cliente} <span className="dv-id">{c.id}</span></div>
        <div className="dv-meta">{c.produto || "—"}{c.consultorId ? " · consultor " + R.nomeUser(c.consultorId) : " · agendado pelo marketing"}{c.telefone ? " · " + c.telefone : ""}</div>
        <div className="dv-tags"><SeloLitoral c={c} />{R.semAnexo(c) && <span className="badge b-semanexo">⚠️ Sem anexo</span>}{t.querProjeto === "sim" && <span className="marca-loja sim">📐 Quer projeto pronto</span>}{t.querProjeto === "nao" && <span className="marca-loja">Não quer projeto pronto</span>}{imgs > 0 && <span className="pill">planta/fotos ({imgs})</span>}{t.medidas && <span className="pill">medidas</span>}{t.obs && <span className="pill" title={t.obs}>obs. do consultor</span>}{troca && <span className="pill">com {R.nomeUser(c.atendenteId)}</span>}</div>
      </div>
      <div className="dv-acao">
        {!troca && t.pedidoAtend && <div className="dv-pedido">🙋 <b>{t.pedidoAtendNome || R.nomeUser(t.pedidoAtend)}</b> está atendendo — aguardando aprovação
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}><button className="btn primary sm" onClick={() => ex(() => A.responderPedidoAtendimento(c.id, true), "Aprovado — cliente com o vendedor")}>Aprovar</button>
            <button className="btn ghost sm" onClick={() => ex(() => A.responderPedidoAtendimento(c.id, false), "Pedido recusado")}>Recusar</button></div></div>}
        <SelVendedor value={v} onChange={setV} quando={c.dataLoja} c={c} lista={vendedores} placeholder={troca ? "Trocar para…" : "Escolher vendedor…"} extra={(x: any) => (c.dataLoja ? ` (${noDia(x.id).length} no dia)` : "") + (sug && sug.id === x.id ? " (sugerido)" : "")} />
        <button className="btn primary sm" onClick={definir}>{troca ? "Trocar" : "Definir"}</button>
      </div>
    </div>
  );
}
