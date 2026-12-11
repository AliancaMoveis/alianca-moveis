import { SeloVenda } from "./VendaValidar";
import { useSelos, TOM } from "../lib/selos";
import { useApp } from "../estado";
import { SeloVinda } from "./Situacao";
import { jaResolvido } from "../lib/resolvido";
import { prazoMedida } from "../movel/Medidas";
import { fmtTel } from "../lib/baseClientes";
import { LITORAL_TXT, litoralDe, ETAPA_MEDIDA, STATUS, STATUS_CLIENTE, diasRestantes, fmtDate, fmtDateTime, fmtDiaHora, hojeISO } from "../lib/regras";

export function ScBadge({ c }: { c: any }) {
  const { R } = useApp();
  const k = R.statusClienteDe(c);
  return <span className={"sc sc-" + k}>{STATUS_CLIENTE[k] || "—"}</span>;
}

/** selo "litoral" (aguarda aprovação / aprovado / recusado) e "pediu vendedor" do agendamento do marketing */
export function SeloLitoral({ c }: { c: any }) {
  const l = litoralDe(c);
  const pv = c && c.tratativa && c.tratativa.pedeVendedor && !c.atendenteId;
  if (!l && !pv) return null;
  return <>{l ? <span className={"selo-litoral " + l}>{LITORAL_TXT[l]}</span> : null}{pv ? <span className="selo-pedevend">🙋 Pediu vendedor</span> : null}</>;
}

/** o que esta ficha tem: O.S. e em que pé está, montagem já feita, ou ticket do cliente em outro
 *  setor / outra venda. Serve para separar na lista sem abrir cada uma. Busca em lote (lib/selos). */
export function SelosFicha({ c }: { c: any }) {
  const selos = useSelos(c && c.status !== "concluida" ? c.id : "");
  if (!selos.length) return null;
  return <>{selos.map((s, i) => { const t = TOM[s.tom] || TOM.info;
    return <span key={i} className="badge" style={{ background: t.bg, color: t.cor, marginLeft: 6 }}>{s.t}</span>; })}</>;
}

export function Ticket({ c, resposta }: { c: any; resposta?: boolean }) {
  const { R, abrirDetalhe, st: est } = useApp() as any;
  const presale = R.domMarketing(c);
  const resolv = presale ? null : jaResolvido(R, est, c);
  const pr = R.prioridade(c), st = STATUS[c.status], dr = diasRestantes(c);
  const slaTxt = pr === "informar" ? "Avisar o cliente" : pr === "respondida" ? "Respondido — falta concluir" : pr === "concluida" ? "Concluído" : pr === "critico" ? "Crítico — sem resposta há +24h" : pr === "atrasado" ? "Atrasado" : (dr <= 0 ? "Vence hoje" : `Responder em ${dr} ${dr === 1 ? "dia" : "dias"}`);
  const slaCls = pr === "informar" ? "warn" : pr === "critico" ? "critico" : pr === "atrasado" ? "late" : pr === "perto" ? "warn" : "";
  // um único selo por chamado, conforme a faixa de prioridade
  const urg = presale
    ? (pr === "critico" ? <span className="badge b-critico" title={Math.floor(R.horasSemAtualizar(c)) + "h sem atualização"}>🔴 Crítico — sem atualização</span> : null)
    : pr === "critico" ? <span className="badge b-critico">🔴 Crítico</span>
    : pr === "atrasado" ? <span className="badge b-urgente">⏰ Atrasado</span>
    : pr === "urgente" ? <span className="badge b-urgente">⚠ Urgente</span> : null;
  const att = c.anexos && c.anexos.length ? <span className="att-count">📎 {c.anexos.length}</span> : null;
  // agendamento na loja: origem, sem anexo, quer projeto, parecer
  const t = c.tratativa || {};
  const marcas = presale && (c.dataLoja || c.setorDestino === "suporte_consultores" || c.setorDestino === "atendente_cliente") ? <>
    <span className={"origem " + R.origemLoja(c)}>{R.origemLoja(c) === "marketing" ? "Marketing" : "Externo"}</span>{" "}
    <SeloLitoral c={c} />{" "}
    {R.semAnexo(c) && <><span className="badge b-semanexo">⚠️ Sem anexo</span>{" "}</>}
    {t.querProjeto === "sim" && <><span className="marca-loja sim">📐 Quer projeto</span>{" "}</>}
    {t.linhaPronta === "sim" && <><span className="marca-loja">🛋 Linha pronta</span>{" "}</>}
    {c.tipo === "medidas" ? <><span className="badge" style={{ background: R.etapaMedida(c) === "agendada" ? "var(--warn)" : R.etapaMedida(c) === "liberada" ? "var(--st-concluida)" : "var(--primary)", color: "#fff" }}>📐 {ETAPA_MEDIDA[R.etapaMedida(c)]}{c.medidorId && R.etapaMedida(c) === "agendada" ? " · " + R.nomeUser(c.medidorId) : ""}</span>{" "}</> : null}
    {R.acompAtivo(c) ? <><span className="badge b-critico">🚨 {c.tratativa.acomp.status === "pendente" ? "Supervisão chamada" : "Em acompanhamento"}</span>{" "}</> : null}
    {R.parecerCobrado(c) ? <><span className="badge b-critico">Parecer cobrado</span>{" "}</> : R.semParecer(c) ? <><span className="badge b-urgente">Sem parecer</span>{" "}</> : null}
  </> : presale ? <><SeloLitoral c={c} />{" "}{R.semAnexo(c) ? <><span className="badge b-semanexo">⚠️ Sem anexo</span>{" "}</> : null}</> : null;

  let linha2: React.ReactNode;
  if (presale && c.setorDestino === "atendente_cliente") {
    linha2 = <><ScBadge c={c} />{c.venda ? <> <SeloVenda c={c} /></> : null}{c.atendenteId ? " · vendedor " + R.nomeUser(c.atendenteId) : ""}{c.tratativa && c.tratativa.assumidoFila ? <> <span className="marca-loja assumido">assumido na fila</span></> : null}{c.dataLoja ? <> · loja <b>{fmtDiaHora(c.dataLoja)}</b> <SeloVinda c={c} /></> : null}</>;
  } else if (presale && c.setorDestino === "suporte_consultores") {
    linha2 = <>Vinda à loja <b>{fmtDateTime(c.dataLoja)}</b> <SeloVinda c={c} /> · {c.tratativa && c.tratativa.atendenteExterno ? <b style={{ color: "#8a4b00" }}>Freelancer {c.tratativa.atendenteExterno} assumiu na fila — definir responsável</b> : c.tratativa && c.tratativa.pedidoAtend ? <b style={{ color: "var(--primary)" }}>{c.tratativa.pedidoAtendNome || "vendedor"} pediu — aguardando aprovação</b> : <b style={{ color: "var(--warn)" }}>Sem vendedor · fila</b>}</>;
  } else if (presale) {
    const dv = c.dataVisita ? fmtDiaHora(c.dataVisita) : "sem data";
    linha2 = <>Visita <b>{dv}</b>{c.tratativa && c.tratativa.contatoIniciado ? <> <span className="pill">contato iniciado</span></> : null} · Consultor {c.consultorId ? R.nomeUser(c.consultorId) : "—"}{c.endereco ? " · " + c.endereco : ""}</>;
  } else {
    linha2 = <>Pedido <b>{c.pedido}</b> · {c.produto}{c.tipo === "medidas" && (() => { const pz = prazoMedida(est, c); if (!pz) return null; const aFazer = !["liberada", "em_obra"].includes(R.etapaMedida(c)); const atras = aFazer && hojeISO() > pz.limite;
      return <> <span className="pill" style={{ fontWeight: 700, background: atras ? "var(--danger)" : "#7c3aed", color: "#fff" }}>{atras ? "⚠️ ATRASADA · " : "📐 "}{pz.ck ? "checklist " + fmtDate(pz.ck).slice(0, 5) + " · " : ""}medir até {fmtDate(pz.limite).slice(0, 5)}</span></>; })()}</>;
  }
  return (
    <div className={"ticket" + (!presale && t.porGerencia && !t.aguardaEntrega && c.status !== "concluida" ? " ger" : "")} data-id={c.id} data-prazo={pr === "urgente" ? "atrasado" : pr} onClick={() => abrirDetalhe(c.id)}>
      <span className="bar"></span>
      <div className="idcol"><span className="tid">{c.id}</span><span className="tdate">{fmtDateTime(c.criadoEm)}</span></div>
      <div className="main">
        <div className="cli">{presale ? <>{c.cliente} {c.telefone ? <span className="cli-tel">📞 {fmtTel(c.telefone)}</span> : null} {marcas}{urg}</> : <>{t.aguardaEntrega?.previsao ? <><span className="badge" style={{ background: "#e8f0fe", color: "#1d4ed8", border: "1px solid #1d4ed8" }}>📦 AGUARDANDO ENTREGA {String(t.aguardaEntrega.previsao).slice(8, 10)}/{String(t.aguardaEntrega.previsao).slice(5, 7)}</span>{" "}</> : t.porGerencia && <><span className="badge b-gerencia">🚨 SOLICITADO PELA GERÊNCIA</span>{" "}</>}{c.cliente} {c.telefone ? <span className="cli-tel">📞 {fmtTel(c.telefone)}</span> : null}{R.ehFabrica(c) && c.fabrica ? <> · <b>{R.nomeFab(c.fabrica)}</b></> : null} {urg}<SelosFicha c={c} /></>}</div>
        <div className="meta"><span className="pill">{R.tipoNome(c.tipo)}</span> <span className="pill setor">{R.setorNome(c.setorDestino)}</span>{!presale && t.retorno && t.retorno.atendenteId ? <> <span className="pill" style={{ background: "var(--primary)", color: "#fff", fontWeight: 700 }}>→ {R.nomeUser(t.retorno.atendenteId)}</span></> : null}{!presale && c.tipo === "entrega" && t.aguardandoCompra && c.status !== "concluida" ? <> <span className="pill" style={{ background: "#e0a84a", color: "#fff", fontWeight: 700 }} title="Interno — não informar assim ao cliente">🛒 Aguardando compra</span></> : null}{!presale && c.tipo === "solicitacao_medida" ? <> <span className="pill" style={{ fontWeight: 700 }}>{t.ordemMedida ? "📐 Encaminhado para medir · " + t.ordemMedida : "📐 Ainda não encaminhado"}</span></> : null}{!presale && c.tipo === "desmontagem_estofado" ? <> <span className="pill" style={{ fontWeight: 700 }}>{t.estofadorEnviado ? "🛋 Enviado ao estofador" : "🛋 Enviar ao estofador"}</span></> : null}{!presale && c.tipo === "erro_venda" && t.erroVenda && t.erroVenda.vendedorId ? <> <span className="pill" style={{ background: "var(--primary)", color: "#fff", fontWeight: 700 }}>→ {R.nomeUser(t.erroVenda.vendedorId)}</span>{(t.erroVenda.respostas || []).length ? <span className="pill" style={{ marginLeft: 4, background: "var(--st-concluida)", color: "#fff" }}>💬 vendedor respondeu</span> : null}</> : null} · {linha2} {att}</div>
        {resolv && <div className="ja-resolvido" title="Resolvido em outro atendimento do mesmo pedido/telefone — confira e finalize este">{resolv.txt} · <a href="#" onClick={e => { e.preventDefault(); e.stopPropagation(); abrirDetalhe(resolv.id); }}>ver</a></div>}
        {resposta && c.resposta && (
          <div className="resp-inline"><b>Retorno:</b> {c.resposta.texto || "—"}{c.resposta.previsao ? " · previsão " + fmtDate(c.resposta.previsao) : ""} <span style={{ color: "var(--ink-faint)" }}>({c.resposta.quem || "—"})</span></div>
        )}
      </div>
      <div className="right">{presale ? <ScBadge c={c} /> : <span className={"badge " + st.cls}>{st.label}</span>}{presale ? null : <span className={"sla " + slaCls}>{slaTxt}</span>}</div>
    </div>
  );
}

export const Vazio = ({ big, children }: { big: string; children?: React.ReactNode }) => <div className="empty"><div className="big">{big}</div>{children}</div>;
