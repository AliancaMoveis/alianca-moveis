// Ficha do chamado/cliente — porta do abrirDetalhe() do protótipo, com os mesmos blocos e textos.
import { abrirChat } from "../lib/chat";
import { FichaOS } from "../telas/MontagemAgendar";
import { AvulsoDoChamado } from "./AvulsoNovo";
import SituacaoMontagem, { TIPOS_COM_MONTAGEM } from "./SituacaoMontagem";
import PvrResumo from "./PvrResumo";
import { jaResolvido } from "../lib/resolvido";
import { FotoAnexo } from "./FotoAnexo";
import { ImagensVenda, Anteriores } from "./MedidaArquivos";
import { ObsMedida } from "./ObsMedida";
import { DataCalendario } from "./DataCalendario";
import { confirmarConsultor, marcaConsultor, sugestaoConsultor, textoConflito } from "../lib/agendaConsultor";
import { EditarCliente, RemarcarData } from "./Remarcar";
import { CancelouLoja, ConfirmarVinda, ReabilitarVisita, SituacaoConsultor, VisitaRealizada } from "./Situacao";
import { PreviaEnvio, juntarPendentes, separarPendentes, type Pendente } from "./PreviaEnvio";
import { RespMktFicha } from "./RespMkt";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { A, ACEITA_ANEXO, comprimir, enviarArquivos, enviarFotos, prepararArquivos } from "../lib/acoes";
import {
  LITORAL_TXT, litoralDe, EM_ATENDIMENTO, ETAPA_MEDIDA, itensVenda, itensPendentes, numerosVenda, efetivadaComOutroNumero, competenciaItem, PV_DESFECHO, PV_ENCAMINHAR, PV_ORIGEM, PV_REEMB, PV_SITUACAO, pvPrazo, PV_RESP, PV_TIPOS, fmtMoeda, ORDEM, STATUS, STATUS_CLIENTE, VENDA_STATUS, estaAtrasado, fmtDate, fmtDateTime, fmtDT, hojeISO, isoLocal, mesmaPessoa, parseMoeda, situacaoPrazo,
} from "../lib/regras";
import { ScBadge } from "./Ticket";
import { BotaoConversa360 } from "./Conversa";
import { LinhasVenda, Promissorias, SeloVenda, ValidarVenda, conferirLinhas, linhasDoTipo, type Linha } from "./VendaValidar";
import { SeloMedidaVenda, ondeMedida, origemMedida } from "../telas/Medidas";
import { achar360, AprovarMedida, Galeria360, BuscarVisita360 } from "./Visita360";
import { FotoViewer } from "./Fotos";
import { baixarFotosZip } from "./Overlays";
import { BotaoWhats, msgWhatsCliente, separarTelefones } from "./Whats";
import { SelVendedor, confirmarDisp, registrarIndisp } from "./SelVendedor";
import { TratJuridico } from "../telas/Setores";
import { cfgAgenda, CONF_CK, ConfirmaExcluir, ETAPA_CK, EditorAgenda, ModalNaoPodeVir, ModalNotas, ModalFinalizarCk, ModalResultado, ModalWhats, NotasCk, TempoFinalizado, ValoresCk, ck, cidadeCk, etapaCk, motivoCk } from "../telas/Checklist";
import VerPromob3D from "./VerPromob3D";

const Row = ({ k, children, style }: any) => <div className="detail-row" style={style}><span className="k">{k}</span><span className="v">{children}</span></div>;
const RowSb = ({ k, children, pb = "4px 0", bold }: any) => <div className="detail-row" style={{ border: 0, padding: pb }}><span className="k">{k}</span><span className="v" style={bold ? { fontWeight: 700 } : undefined}>{children}</span></div>;
const corVenda = (vs: string) => vs === "efetivada" ? "var(--st-concluida)" : vs === "promissoria" ? "var(--st-tratativa)" : vs === "cancelada" ? "var(--danger)" : "var(--warn)";
const VENDA_SC = ["vendido", "vendido_revisao", "vendido_promissoria", "vendido_entrada", "venda_cancelada"];

/** Botão único de concluir a medida: mostra o que ainda falta antes de deixar enviar.
 *  Aparece no bloco "Registrar a medida" E logo abaixo das fotos — quem acabou de anexar finaliza ali mesmo. */
function FinalizarMedida({ c, med, obs }: { c: any; med: string; obs: string }) {
  const { R, executar: ex, toast } = useApp() as any;
  const m = (c.tratativa && c.tratativa.medida) || {};
  const fotos = (c.anexos || []).length;
  const faltam = (m.faltando || []).filter((x: any) => !x.ok);
  const refazendo = (m.faltando || []).length > 0;
  return <div style={{ marginTop: 10 }}>
    <div style={{ fontSize: 12.5, color: fotos ? "var(--st-concluida)" : "#8a5d00", fontWeight: 700, marginBottom: 6 }}>
      {fotos ? "📷 " + fotos + " arquivo(s) anexado(s)" : "📷 Nenhuma foto anexada ainda — anexe as fotos/planta da medição"}</div>
    <button className="btn primary" disabled={!fotos} style={{ opacity: fotos ? 1 : .5 }}
      title={fotos ? "" : "Anexe as fotos da medição primeiro"}
      onClick={() => {
        if (!fotos) { toast("Anexe as fotos/planta da medição primeiro"); return; }
        if (faltam.length && !confirm("Ainda falta marcar " + faltam.length + " item(ns) do que estava faltando:\n\n• " + faltam.map((x: any) => x.t).join("\n• ") + "\n\nEnviar mesmo assim?")) return;
        ex(() => A.medidaRealizada(c.id, med.trim(), obs.trim()), "Medida enviada para a Supervisão de Medidas ✓");
      }}>✓ {refazendo ? "Finalizar e enviar a medida completa" : "Finalizar e enviar para Medidas"}</button>
    <div className="hint" style={{ marginTop: 6 }}>A medida fica como <b>realizada</b> e vai para a Supervisão de Medidas conferir e liberar para o checklist.</div>
  </div>;
}

/** Linha pronta x planejado. É o que separa o retorno das campanhas de linha pronta do resto;
 *  quem cadastra erra às vezes, então dá para corrigir aqui — a troca vai para o histórico. */
function LinhaPronta({ c }: { c: any }) {
  const { R, executar: ex } = useApp() as any;
  const v = c.tratativa?.linhaPronta || "";
  const pode = R.ehGestao() || R.mySetores().some((x: string) => ["marketing_supervisao", "marketing_operadora", "suporte_consultores"].includes(x))
    || c.cadastradoPorId === R.currentUserId || c.responsavelMkt === R.currentUserId;
  if (!pode) return v ? <span className="marca-loja">{v === "sim" ? "🛋 Linha pronta" : "📐 Planejado"}</span> : null;
  return <select value={v} title="Linha pronta ou planejado — usado para medir as campanhas"
    style={{ fontSize: 12, padding: "2px 4px" }}
    onChange={e => ex(() => A.mktLinhaPronta(c.id, e.target.value), "Procura atualizada")}>
    <option value="">procura não informada</option>
    <option value="sim">🛋 Linha pronta</option>
    <option value="nao">📐 Planejado</option>
  </select>;
}

export default function Detalhe({ id }: { id: string }) {
  const app = useApp();
  const { R, st, fecharDetalhe, focoDetalhe, abrirDetalhe } = app;
  const c = st.chamados.find(x => x.id === id);
  const notaRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focoDetalhe === "nota") setTimeout(() => notaRef.current?.focus(), 150); }, [focoDetalhe, id]);
  if (!c) return (
    <div className="overlay on" id="overlay" onMouseDown={e => { if (e.target === e.currentTarget) fecharDetalhe(); }}>
      <div className="modal" id="modal"><div className="mh"><div className="tid">{id}</div><button className="x" onClick={fecharDetalhe}><span className="x-txt">Fechar </span>&times;</button></div>
        <div className="mb"><div className="ro-note">Este chamado não está mais visível para você.</div></div></div>
    </div>
  );

  if (c.tipo === "porta") return <FichaPorta c={c} />;

  // dados da fábrica e contato do representante só em Solicitação Fábrica (prazo de fábrica)
  const ehFab = R.ehFabrica(c);
  const st_ = STATUS[c.status], late = estaAtrasado(c), rep = R.getRep(c), fab = R.getFab(c), link = ehFab ? R.waLink(c) : null, tratar = R.podeTratar(c), anexar = R.podeAnexar(c);
  const presale = R.domMarketing(c);
  const prazoSit = situacaoPrazo(c);
  const prio = R.prioridade(c);
  const semResp = c.status === "aberta" || c.status === "tratativa";
  const t = c.tratativa || {};
  const tratResumo = [t.montador ? "Responsável: " + t.montador : "", t.peca ? "Peça: " + t.peca : "", t.agenda ? "Agenda: " + fmtDate(t.agenda) : "", t.data ? "Vistoria: " + fmtDate(t.data) : "", t.aprovada ? "Vistoria aprovada" : "", t.entregaTatico ? "No Tático" : "", t.medidas ? "Medidas: " + t.medidas : "", t.confirmado ? "Confirmado com cliente" : "", t.obs ? "Obs.: " + t.obs : "", t.realizada ? "Visita realizada" : "", c.dataLoja ? "Vinda à loja: " + fmtDateTime(c.dataLoja) : "", t.vendedor ? "Vendedor: " + t.vendedor : ""].filter(Boolean).join(" · ");
  const ex = app.executar;
  const trat = <Tratativa c={c} />;
  const temTrat = tratativaExiste(c, R);

  return (
    <div className="overlay on" id="overlay" onMouseDown={e => { if (e.target === e.currentTarget) fecharDetalhe(); }}>
      <div className="modal" id="modal">
        <div className="mh">
          <div><span className="tid">{c.id}</span>{" "}
            {presale ? <span style={{ marginLeft: 8 }}><ScBadge c={c} /></span> : <span className={"badge " + st_.cls} style={{ marginLeft: 8 }}>{st_.label}</span>}{" "}
            {!presale && c.tratativa?.aguardaEntrega?.previsao && c.status !== "concluida"
              ? <span className="badge" style={{ marginLeft: 6, background: "#E4F1FD", color: "#155C9C", border: "1px solid #155C9C" }}>📦 AGUARDANDO ENTREGA · {String(c.tratativa.aguardaEntrega.previsao).slice(8, 10)}/{String(c.tratativa.aguardaEntrega.previsao).slice(5, 7)}</span>
              : !presale && c.tratativa && c.tratativa.porGerencia && <span className="badge b-gerencia" style={{ marginLeft: 6 }}>🚨 SOLICITADO PELA GERÊNCIA · URGENTE</span>}
            {!presale && R.acompAtivo(c) && <span className="badge b-critico" style={{ marginLeft: 6 }}>🚨 {c.tratativa.acomp.status === "pendente" ? "Supervisão chamada" : "Em acompanhamento"}</span>}
            {presale && c.venda && <span style={{ marginLeft: 6 }}><SeloVenda c={c} /></span>}
            {presale && R.semAnexo(c) && <span className="badge b-semanexo" style={{ marginLeft: 6 }}>⚠️ Sem anexo</span>}
            {presale && R.ehDireto(c) && <span style={{ marginLeft: 6 }}><LinhaPronta c={c} /></span>}
            {presale ? (R.clienteCriticoInatividade(c) ? <span className="badge b-critico" style={{ marginLeft: 6 }}>🔴 Crítico — sem atualização</span> : null)
              : (prio === "critico" ? <span className="badge b-critico" style={{ marginLeft: 6 }}>🔴 Crítico</span> : prio === "atrasado" ? <span className="badge b-urgente" style={{ marginLeft: 6 }}>⏰ Atrasado</span> : prio === "urgente" ? <span className="badge b-urgente" style={{ marginLeft: 6 }}>⚠ Urgente</span> : null)}
          </div>
          <span className="mh-dir"><button className="btn ghost sm so-pc" title="Abrir o chat sem fechar a ficha" onClick={() => abrirChat()}>💬 Chat</button>
          <button className="x" id="fechar" onClick={fecharDetalhe}><span className="x-txt">Fechar </span>&times;</button></span>
        </div>
        <div className="mb">
          {presale ? <ClienteCard c={c} /> : <Row k="Motivo">{R.tipoNome(c.tipo)} <span className="pill setor" style={{ marginLeft: 6 }}>{R.setorNome(c.setorDestino)}</span></Row>}
          {!presale && (() => { const r = jaResolvido(R, st, c); return r ? <div className="ja-resolvido" style={{ display: "block", marginBottom: 14, fontSize: 13.5 }}>{r.txt} — resolvido em outro atendimento. Confira e finalize este. <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(r.id); }}>Abrir {r.id}</a></div> : null; })()}
          {c.escalonadoAuto && semResp && <div className="ro-note" style={{ marginBottom: 14 }}>Escalonado automaticamente em {fmtDateTime(c.escaladoEm || c.slaResposta)} por falta de resposta dentro do prazo.</div>}
          {tratar && temTrat && <div className="acao-etapa"><div className="acao-etapa-tit">Ação desta etapa</div>{trat}</div>}
          {presale && <>
            <LitoralBloco c={c} />
            <ReabilitarVisita c={c} />
            <VisitaRealizada c={c} />
            <TrocarConsultor c={c} />
            <StatusCliente c={c} />
            <ConfirmarVinda c={c} />
            <CancelouLoja c={c} />
            <CienteExcluir c={c} />
            <RespMktFicha c={c} />
            <Venda c={c} />
            <Vendedor c={c} />
            <DataLoja c={c} />
            <Destaque c={c} anexar={anexar} />
            <Anexos c={c} editavel={anexar} />
            <HistoricoCliente c={c} />
          </>}
          {!presale && <>
            <Row k="Cliente"><b>{c.cliente}</b> <EditarCliente c={c} /></Row>
            {/* quem pagou a venda (Exact/Tático) quando é outra pessoa: o cliente atendido continua o mesmo */}
            {Object.entries((c.tratativa || {}).pagadores || {}).map(([v, p]: any) => <Row key={v} k={"Cliente comprador"}><b>{p.nome}</b> <span className="hint">venda {v}{p.telefone1 ? " · " + p.telefone1 : ""}{p.endereco ? " · " + p.endereco : ""}</span></Row>)}
            <Row k="CPF">{c.clienteDoc || "—"}</Row>
            {!ehFab && <Row k="Contato">{(() => { const tels = separarTelefones(c.telefone); const eu = R.nomeUser(R.currentUserId); const msg = c.tipo === "medidas" ? R.msgWhatsMedida(c) : msgWhatsCliente(c, eu ? eu.split(" ")[0] : "");
              return <span style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {tels.length ? tels.map(t => <span key={t} style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><b>{t}</b></span>) : <span>{c.telefone || "—"}</span>}
                <ConversasCliente c={c} />
                <AddTelefone c={c} />
              </span>; })()}</Row>}
            {c.endereco ? <Row k="Endereço">{c.endereco}</Row> : null}
            <Row k="Pedido venda">{c.pedido}{c.dataVenda ? " · " + fmtDate(c.dataVenda) : ""}
              {c.pedido && (app as any).R?.ehGestao?.() && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => (app as any).setModal(<VerPromob3D chamado={c.id} onFechar={() => (app as any).setModal(null)} />)}>🧊 Ver projeto em 3D</button>}</Row>
            <PvrResumo pedido={c.pedido} doc={c.clienteDoc} />
            {(c.setorDestino === "montagem" || TIPOS_COM_MONTAGEM.includes(c.tipo)) && <SituacaoMontagemComFicha c={c} />}
            <Row k="Produto">{c.produto}</Row>
            {ehFab && <>
              <Row k="Pedido fábrica">{c.pedidoFabrica || "—"}</Row>
              <Row k="Fábrica">{tratar ? <DefinirFabrica c={c} atual={fab} /> : fab ? fab.nome : "—"}{fab && fab.emails ? " · " + fab.emails : ""}</Row>
            </>}
            {ehFab && <CobrancaFabrica c={c} />}
            {(ehFab || c.tipo === "entrega") && c.prazoTatico && <Row k="Prazo Tático">{fmtDate(c.prazoTatico)}</Row>}
          </>}
          {presale && <Row k="Motivo do contato">{R.tipoNome(c.tipo)}</Row>}
          <Row k="Solicitado por">{c.solicitante} · {c.setor || "—"}</Row>
          <Row k="Detalhe">{c.motivo || "—"}</Row>
          {tratResumo && <Row k="Tratativa">{tratResumo}</Row>}
          {c.resposta && <><Row k="Previsão informada">{fmtDate(c.resposta.previsao)}</Row><Row k="Observação">{c.resposta.texto || "—"}</Row></>}
          {c.status === "informar" && <div className="alerta" style={{ background: "var(--st-informar-bg)", borderColor: "var(--st-informar)" }}><b style={{ color: "var(--st-informar)" }}>Informar o cliente.</b> O setor {R.setorNome(c.setorDestino)} registrou a solução{c.resposta && c.resposta.previsao ? " (previsão " + fmtDate(c.resposta.previsao) + ")" : ""}. O call center avisa o cliente e conclui.</div>}
          {tratar && late && semResp && (prazoSit === "critico" ? (
            <div className="alerta" style={{ background: "var(--critico-bg)", borderColor: "var(--critico)" }}><b style={{ color: "var(--critico)" }}>Crítico — mais de 24h sem resposta.</b> O sistema já escalou este chamado automaticamente. Cobre agora.
              {link && <div className="row"><a className="btn wa sm" href={link} target="_blank" rel="noopener">📣 Cobrar representante no WhatsApp</a></div>}</div>
          ) : (
            <div className="alerta"><b>Atrasado — escalado automaticamente para urgente.</b> {ehFab ? "Cobre o representante ou trate agora." : "Trate agora."}
              <div className="row">{link && <a className="btn wa sm" href={link} target="_blank" rel="noopener">📣 Cobrar representante no WhatsApp</a>}
                <button className="btn sm" onClick={() => ex(() => A.alternarUrgente(c.id), c.urgente ? "Urgência removida" : "Marcado urgente")}>{c.urgente ? "Remover urgência" : "Marcar urgente"}</button></div></div>
          ))}
          {c.tipo === "medidas" && (() => { const o = origemMedida(R, c), w = ondeMedida(R, st, c); return (o.txt || w.k) ? <Row k="Medida">{o.txt ? <span className={"md-tipo " + o.cls} style={{ marginLeft: 0 }}>{o.txt}</span> : null}{o.quem ? " " + o.quem : ""}{w.k ? <span className={"md-onde " + w.k}>{w.txt}</span> : null}</Row> : null; })()}
          {c.tipo === "medidas" && <MedidaBloco c={c} />}
          {!presale && <MontagemFeita c={c} />}
          {!presale && <Anexos c={c} editavel={anexar} />}
          {!presale && <HistoricoCliente c={c} />}
          {tratar ? <AcoesGerais c={c} link={link} presale={presale} notaRef={notaRef} foco={focoDetalhe} />
            : R.podeAcompanhar(c) ? <AcompanhamentoCC c={c} link={link} notaRef={notaRef} foco={focoDetalhe} />
            : <div className="ro-note">Você tem acesso de leitura a este chamado. Quem trata é o setor <b>{R.setorNome(c.setorDestino)}</b>.{anexar ? " Você pode anexar comprovações acima." : ""}</div>}
          {!presale && <Complemento c={c} />}
          {!presale && <FinalizarAtend c={c} />}
          {!presale && <AcompSupervisao c={c} />}
          {presale && (R.veAnuncios() || R.ehGestao() || R.temMarketing()) && <div className="resp-box" style={{ marginBottom: 12 }}><h4>📣 Canal do anúncio</h4>
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 6 }}>De qual anúncio este cliente veio? Serve para o relatório de vendas por Meta e Google.</div>
            <select value={t.canalAnuncio || ""} onChange={e => ex(() => A.definirCanalAnuncio(c.id, e.target.value), "Canal salvo")}>
              <option value="">Não informado</option><option value="meta">Meta (Instagram/Facebook)</option><option value="google">Google</option><option value="outro">Outro</option></select></div>}
          <div className="hist"><h4>Histórico</h4>{c.historico.slice().reverse().map((x: any, i: number) => <div className="h" key={i}><b>{fmtDateTime(x.quando)}</b> · {x.quem} — {x.texto}</div>)}</div>
          <Vinculados c={c} />
          {c.vinculadoA && <div className="ro-note" style={{ marginTop: 10 }}>Vinculado ao atendimento <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(c.vinculadoA); }}>{c.vinculadoA}</a>.</div>}
        </div>
      </div>
    </div>
  );
}

// ---------------- blocos ----------------
function ClienteCard({ c }: any) {
  const { R } = useApp();
  const direto = !!(R.TIPOS[c.tipo] && R.TIPOS[c.tipo].direto);
  const consultor = c.consultorId ? R.getUser(c.consultorId) : null;
  const dataChave = direto ? c.dataLoja : c.dataVisita;
  const itens: [string, string][] = [["Telefone", c.telefone || "—"], ["E-mail", c.email || "—"], [direto ? "Data na loja" : "Data da visita", dataChave ? fmtDT(dataChave) : "—"], ["Ambiente de interesse", c.produto || "—"]];
  const tt0 = c.tratativa || {};
  if (!direto) itens.splice(2, 0, ["Consultor", consultor ? consultor.nome : "—"], ["Endereço", c.endereco || "—"]);
  if (R.ehImportado(c) && !tt0.realizada) { const i = itens.findIndex(x => x[0] === "Data da visita"); if (i >= 0) itens[i] = ["Origem", "Venda importada (planilha) — não conta como visita"]; }
  const tt = c.tratativa || {};
  if (c.atendenteId) itens.push(["Vendedor", R.nomeUser(c.atendenteId) + (tt.assumidoFila ? " — assumiu da fila (tela da loja)" : "")]);
  else if (tt.atendenteExterno) itens.push(["Vendedor", tt.atendenteExterno + " — freelancer, assumiu da fila (sem cadastro)"]);
  itens.push([R.ehGestao() ? "Agendado por (marketing)" : "Cadastrado por", c.solicitante || "—"]);
  const wa = R.waLinkCliente(c), maps = R.mapsLink(c), waze = R.wazeLink(c);
  return (
    <div className="cli-card">
      <div className="cli-card-nome">{c.cliente}</div>
      <div className="cli-card-sub">{c.clienteDoc ? c.clienteDoc + " · " : ""}{c.id}{R.verProspeccao(c) ? <span className="pill" style={{ marginLeft: 8, background: "var(--tn-amber)", color: "var(--tn-amber-i)" }}>🧭 Prospecção própria do consultor · sem comissão do marketing</span> : null}</div>
      <div className="cli-card-grid">{itens.map(([k, v]) => <div className="item" key={k}><span className="k">{k}</span><span className="v">{v}</span></div>)}</div>
      <div className="cli-card-acoes">
        {wa ? (() => { const tels = separarTelefones(c.telefone); return tels.length > 1 ? tels.map(t => <a key={t} className="btn wa sm" href={R.waLinkCliente(c, t)} target="_blank" rel="noopener">WhatsApp {t}</a>) : <a className="btn wa sm" href={wa} target="_blank" rel="noopener">WhatsApp do cliente</a>; })() : <button className="btn sm" disabled>Sem telefone</button>}
        {maps && <a className="btn sm" href={maps} target="_blank" rel="noopener">Abrir no Maps</a>}
        {waze && <a className="btn sm" href={waze} target="_blank" rel="noopener">Abrir no Waze</a>}
        {!direto && R.statusClienteDe(c) !== "visita_cancelada" && <RemarcarData c={c} tipo="visita" />}
        <EditarCliente c={c} />
      </div>
    </div>
  );
}

function tratativaExiste(c: any, R: any) {
  if (["montagem", "assistencia", "vistoria", "entrega", "checklist", "posvenda", "retorno_montador", "desmontagem_estofado", "erro_venda", "solicitacao_medida", "juridico"].includes(c.tipo)) return true;
  if (!R.domMarketing(c)) return false;
  return ["marketing_supervisao", "consultor_externo", "suporte_consultores", "atendente_cliente"].includes(c.setorDestino);
}

function Tratativa({ c }: any) {
  const { R, executar: ex, toast } = useApp();
  const t = c.tratativa || {};
  const [v, setV] = useState<any>({ agenda: t.agenda || "", montador: t.montador || "", peca: t.peca || "", data: t.data || "", medidas: t.medidas || "", obs: t.obs || "" });
  const [cons, setCons] = useState(c.consultorId || "");
  const [editAg, setEditAg] = useState(false);
  const [dv, setDv] = useState(c.dataVisita || ""); const [end, setEnd] = useState(c.endereco || "");
  const [dataLoja, setDataLoja] = useState(c.dataLoja ? String(c.dataLoja).slice(0, 16) : "");
  const [aten, setAten] = useState("");
  const [querProjeto, setQuerProjeto] = useState<string>(t.querProjeto || "");
  const [vs, setVs] = useState(""); const [vsData, setVsData] = useState(""); const [vsTxt, setVsTxt] = useState("");
  useEffect(() => { setV({ agenda: t.agenda || "", montador: t.montador || "", peca: t.peca || "", data: t.data || "", medidas: t.medidas || "", obs: t.obs || "" }); }, [c.id, JSON.stringify(t)]);
  const s = (k: string) => (e: any) => setV((x: any) => ({ ...x, [k]: e.target.value }));
  const salvar = (campos: string[]) => ex(() => A.salvarTratativa(c.id, Object.fromEntries(campos.map(k => [k, v[k]]))), "Tratativa salva");
  const marcar = (campo: string) => ex(() => A.alternarMarcacao(c.id, campo), "Atualizado");
  const Btn = ({ on, ids, lOn, lOff, campo }: any) => <button className={"btn " + (on ? "" : "primary") + " sm"} id={ids} onClick={() => marcar(campo)}>{on ? lOn : lOff}</button>;

  if (c.tipo === "posvenda") return <TratPosvenda c={c} />;
  if (c.tipo === "retorno_montador") return <TratRetornoMontador c={c} />;
  if (c.tipo === "montagem") return <div className="resp-box"><h4>Tratativa — Montagem (Exact)</h4><div className="grid"><div className="field"><label>Data agendada</label><input type="date" value={v.agenda} onChange={s("agenda")} /></div><div className="field"><label>Montador</label><input value={v.montador} onChange={s("montador")} placeholder="Nome do montador" /></div></div><div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={() => salvar(["agenda", "montador"])}>Salvar tratativa</button></div></div>;
  if (c.tipo === "assistencia") return <div className="resp-box"><h4>Tratativa — Assistência (peça + montador)</h4><div className="grid"><div className="field"><label>Peça solicitada</label><input value={v.peca} onChange={s("peca")} placeholder="Ex.: puxador, dobradiça…" /></div><div className="field"><label>Montador designado</label><input value={v.montador} onChange={s("montador")} /></div></div><div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={() => salvar(["peca", "montador"])}>Salvar tratativa</button></div></div>;
  if (c.tipo === "vistoria") return <div className="resp-box"><h4>Tratativa — Vistoria (aprovar e designar)</h4><div className="grid"><div className="field"><label>Montador de vistoria</label><input value={v.montador} onChange={s("montador")} /></div><div className="field"><label>Data da vistoria</label><input type="date" value={v.data} onChange={s("data")} /></div></div><div style={{ marginTop: 12, display: "flex", gap: 9, flexWrap: "wrap" }}><Btn on={t.aprovada} campo="aprovada" lOn="Vistoria aprovada ✓" lOff="Aprovar vistoria" /><button className="btn primary sm" onClick={() => salvar(["montador", "data"])}>Salvar tratativa</button></div></div>;
  if (c.tipo === "entrega") return <div className="resp-box"><h4>Tratativa — Entrega (Tático)</h4><p style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "0 0 12px" }}>Se há disponibilidade, coloque para entrega no Tático. Se não houver, encaminhe para Prazo de fábrica.</p><div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}><Btn on={t.entregaTatico} campo="entregaTatico" lOn="Enviado ao Tático ✓" lOff="Colocar para entrega (Tático)" /><button className="btn sm" onClick={() => ex(() => A.entregaParaFabrica(c.id), "Encaminhado para Prazo de fábrica")}>Sem disponibilidade → Prazo de fábrica</button></div>
    <div style={{ marginTop: 14, padding: "11px 13px", background: t.aguardandoCompra ? "var(--tn-amber)" : "var(--surface-2)", border: "1px dashed " + (t.aguardandoCompra ? "#e0a84a" : "var(--line)"), borderRadius: 9 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--tn-amber-i)", marginBottom: 6 }}>🔒 Status interno {t.aguardandoCompra && <span className="badge" style={{ background: "#e0a84a", color: "#fff", marginLeft: 6 }}>🛒 Aguardando compra</span>}</div>
      <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 8 }}>Use quando Compras ainda não comprou o produto. É só acompanhamento interno — <b>não passe ao cliente dessa forma</b>.</div>
      <Btn on={t.aguardandoCompra} campo="aguardandoCompra" lOn="Compra feita — tirar “Aguardando compra”" lOff="🛒 Marcar: aguardando compra" />
    </div></div>;
  if (c.tipo === "desmontagem_estofado") return <TratDesmontagem c={c} />;
  if (c.tipo === "solicitacao_medida") return <TratSolicitacaoMedida c={c} />;
  if (c.tipo === "juridico") return <TratJuridico c={c} />;
  if (c.tipo === "erro_venda") return <TratErroVenda c={c} />;
  if (c.tipo === "checklist") return <BlocoChecklist c={c} />;
  if (c.tipo === "medidas") return <div className="resp-box"><h4>Tratativa — Medidas</h4><div className="grid"><div className="field full"><label>Medidas informadas ao cliente</label><textarea value={v.medidas} onChange={s("medidas")} placeholder="Ex.: Largura 2,40m x altura 2,60m x profundidade 0,60m"></textarea></div></div><div style={{ marginTop: 12, display: "flex", gap: 9, flexWrap: "wrap" }}><Btn on={t.confirmado} campo="confirmado" lOn="Confirmado com o cliente ✓" lOff="Confirmar com o cliente" /><button className="btn primary sm" onClick={() => salvar(["medidas"])}>Salvar tratativa</button></div></div>;
  if (!R.domMarketing(c)) return null;

  if (c.setorDestino === "marketing_supervisao") {
    if (!(R.temMarketing() || R.ehGestao() || R.mySetores().includes("suporte_consultores"))) return <div className="resp-box"><h4>Aguardando direcionamento</h4><div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>A Supervisão Marketing ainda vai direcionar este cliente ao consultor. Depois disso aparecem aqui os campos da visita e o agendamento na loja.</div></div>;
    return (
      <div className="resp-box"><h4>Designar consultor</h4>
        <div style={{ background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 9, padding: "11px 13px", marginBottom: 14, fontSize: 13 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--ink-faint)", marginBottom: 7 }}>Dados já cadastrados</div>
          <div style={{ marginBottom: 4 }}><span style={{ color: "var(--ink-soft)" }}>Endereço:</span> <b>{c.endereco || "não informado"}</b></div>
          <div><span style={{ color: "var(--ink-soft)" }}>Visita:</span> <b>{c.dataVisita ? fmtDT(c.dataVisita) : "não informada"}</b></div>
        </div>
        <div className="grid"><div className="field full"><label>Consultor externo <span className="req-star">*</span></label>
          <select value={cons} onChange={e => setCons(e.target.value)}><option value="">Selecione…</option>{R.consultores().map(u => <option key={u.id} value={u.id}>{u.nome}{marcaConsultor(R, u.id, editAg && dv ? dv : c.dataVisita, c.id)}</option>)}</select>
          {cons && (() => { const q = editAg && dv ? dv : c.dataVisita; const t = textoConflito(R, cons, q, c.id); if (!t) return null; const s = sugestaoConsultor(R, q, cons, c.id);
            return <div className="alerta" style={{ marginTop: 8 }}>⚠️ {t}{s ? <> Sugestão: <a href="#" onClick={e => { e.preventDefault(); setCons(s.id); }}><b>{s.nome}</b></a> está livre.</> : " Nenhum outro consultor livre nesse horário."}</div>; })()}</div></div>
        <div style={{ marginTop: 12, display: "flex", gap: 9, flexWrap: "wrap" }}>
          <button className="btn primary sm" onClick={() => { if (!cons) { toast("Selecione o consultor"); return; } if (!confirmarConsultor(R, cons, editAg && dv ? dv : c.dataVisita, c.id)) return; ex(() => A.direcionarConsultor(c.id, cons, editAg ? dv : "", editAg ? end : ""), "Direcionado ao consultor"); }}>Direcionar ao consultor</button>
          <button className="btn ghost sm" onClick={() => setEditAg(x => !x)}>Corrigir endereço/data</button>
        </div>
        {editAg && <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}><div className="grid">
          <div className="field"><label>Data/horário da visita</label><input type="datetime-local" value={dv} onChange={e => setDv(e.target.value)} /></div>
          <div className="field full"><label>Endereço da visita</label><input value={end} onChange={e => setEnd(e.target.value)} placeholder="Rua, número, bairro, cidade" /></div>
        </div></div>}
      </div>
    );
  }
  if (c.setorDestino === "consultor_externo") {
    return (
      <div className="resp-box"><h4>Tratativa — Visita do consultor {t.contatoIniciado && <span className="badge b-tratativa" style={{ marginLeft: 8 }}>Contato iniciado</span>}</h4>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginBottom: 14 }}><Btn on={t.contatoIniciado} campo="contatoIniciado" lOn="Contato iniciado ✓" lOff="Marcar contato iniciado" /></div>
        <SituacaoConsultor c={c} />
        <div style={{ padding: "11px 13px", background: "var(--primary-soft)", border: "1px dashed var(--primary)", borderRadius: 9, marginBottom: 12, fontSize: 12.5, color: "var(--primary)" }}><b>Planta baixa e medidas:</b> anexe as fotos no bloco “Comprovações / anexos”, abaixo. Use o campo ao lado só para complementos.</div>
        <div className="grid">
          <div className="field full"><label>Complemento das medidas <span className="hint">(opcional — o oficial é a planta anexada)</span></label><textarea value={v.medidas} onChange={s("medidas")} placeholder="Ex.: cotas que não aparecem na planta"></textarea></div>
          <div className="field full"><label>Observação da visita</label><textarea value={v.obs} onChange={s("obs")} placeholder="Condições do local, acesso, particularidades..."></textarea></div>
        </div>
        <div style={{ marginTop: 12, display: "flex", gap: 9, flexWrap: "wrap" }}><button className="btn primary sm" onClick={() => salvar(["medidas", "obs"])}>Salvar</button><Btn on={t.realizada} campo="realizada" lOn="Visita realizada ✓" lOff="Marcar visita como realizada" /></div>
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>Agendamento na loja</div>
          <div className="grid">
            <div className="field"><label>Data e horário na loja <span className="req-star">*</span></label><DataCalendario value={dataLoja} onChange={setDataLoja} /></div>
            <div className="field"><label>Cliente quer projeto pronto? <small style={{ color: "var(--ink-faint)", fontWeight: 400 }}>(opcional)</small></label><select value={querProjeto} onChange={e => setQuerProjeto(e.target.value)}><option value="">Não informado</option><option value="sim">Sim — quer ver o projeto pronto</option><option value="nao">Não</option></select></div>
          </div>
          {!(c.anexos || []).length && <div className="aviso-anexo" style={{ marginTop: 10 }}>⚠️ <b>Sem anexo.</b> Anexe a planta baixa e as fotos antes de agendar — sem elas o vendedor atende no escuro.</div>}
          <div style={{ fontSize: 12, color: "var(--ink-soft)", margin: "8px 0 10px" }}>Ao agendar, o cliente vai para a fila do Suporte Consultores, que define o vendedor.</div>
          <button className="btn primary sm" onClick={() => { if (!dataLoja || dataLoja.length < 16) { toast("Informe a data e o horário da vinda à loja"); return; } ex(() => A.agendarLoja(c.id, dataLoja, v.medidas, v.obs, querProjeto), "Agendado — enviado para definir o vendedor"); }}>Agendar na loja e encaminhar</button>
        </div>
      </div>
    );
  }
  if (c.setorDestino === "suporte_consultores") {
    if (!R.podeEditarAgenda()) return <div className="resp-box"><h4>Aguardando definir o vendedor</h4><div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>O Suporte a Consultores, a Supervisão de Marketing ou a Gestão fazem esse direcionamento.</div></div>;
    return (
      <div className="resp-box"><h4>Definir vendedor</h4>
        {t.atendenteExterno && <div className="dv-pedido" style={{ marginBottom: 12, background: "var(--tn-amber)", borderColor: "#e0a84a", color: "var(--tn-amber-i)" }}>⚠️ <b>{t.atendenteExterno}</b> (freelancer, sem cadastro) assumiu este cliente pela tela da loja{t.assumidoEm ? " em " + fmtDateTime(t.assumidoEm) : ""}. Defina abaixo o vendedor responsável no sistema.</div>}
        {t.pedidoAtend && <div className="dv-pedido" style={{ marginBottom: 12 }}>🙋 <b>{t.pedidoAtendNome || R.nomeUser(t.pedidoAtend)}</b> informou que está atendendo este cliente — aguardando aprovação
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}><button className="btn primary sm" onClick={() => ex(() => A.responderPedidoAtendimento(c.id, true), "Aprovado — cliente com o vendedor")}>Aprovar</button>
            <button className="btn ghost sm" onClick={() => ex(() => A.responderPedidoAtendimento(c.id, false), "Pedido recusado")}>Recusar</button></div></div>}
        {t.medidas && <RowSb k="Medidas">{t.medidas}</RowSb>}
        {t.obs && <RowSb k="Observação">{t.obs}</RowSb>}
        <RowSb k="Vinda à loja" pb="4px 0 12px">{fmtDateTime(c.dataLoja)}</RowSb>
        <div className="grid"><div className="field"><label>Vendedor que vai atender</label><SelVendedor value={aten} onChange={setAten} quando={c.dataLoja} c={c} /></div></div>
        <div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={async () => { if (!aten) { toast("Selecione o vendedor"); return; } const d = confirmarDisp(R, aten, c.dataLoja, c); if (!d.ok) return; if (await ex(() => A.designarProjetista(c.id, aten), "Vendedor definido")) registrarIndisp(c.id, aten, d.motivo); }}>Definir vendedor</button></div>
      </div>
    );
  }
  if (c.setorDestino === "atendente_cliente") {
    const sc = R.statusClienteDe(c);
    const infoTop = <>{t.medidas && <RowSb k="Medidas">{t.medidas}</RowSb>}<RowSb k="Vinda à loja" pb="4px 0 12px">{fmtDateTime(c.dataLoja)}</RowSb></>;
    if (c.venda || VENDA_SC.includes(sc)) {
      const vv = c.venda || {}; const vs2 = vv.status || "registrada";
      return (
        <div className="resp-box"><h4>Atendimento concluído <ScBadge c={c} /></h4>
          {vv.numero && <RowSb k="Venda">Nº {vv.numero}{R.podeVerValor(c) && vv.valor ? " · R$ " + vv.valor : ""}</RowSb>}
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 8 }}>Situação da venda: <b>{VENDA_STATUS[vs2] || vs2}</b>{R.ehGestao() ? " — valide ou registre pagamentos em \u201cDados da venda\u201d, abaixo." : ". Só a Gestão valida."}</div>
        </div>
      );
    }
    if (["nao_compareceu", "reprovado", "nao_vai_comprar", "atendido"].includes(sc)) return <div className="resp-box"><h4>{sc === "reprovado" ? "Atendimento reprovado" : sc === "nao_vai_comprar" ? "Cliente não vai comprar" : sc === "atendido" ? "Atendimento finalizado" : "Cliente não compareceu"} <ScBadge c={c} /></h4>{infoTop}
      {t.parecer && <RowSb k="Parecer">{t.parecer}</RowSb>}
      {(sc !== "atendido" || c.setorDestino === "atendente_cliente") && <button className="btn sm" onClick={() => sc !== "nao_compareceu" ? ex(() => A.vendedorStatus(c.id, "com_vendedor", "", "Atendimento reaberto"), "Reaberto") : ex(() => A.marcarComparecimento(c.id, "voltou"), "Reaberto")}>{sc !== "nao_compareceu" ? "Reabrir atendimento" : "Cliente veio afinal — reabrir"}</button>}</div>;
    // status do atendimento do vendedor, com parecer
    const OPC: [string, string][] = [["orcamento", "Orçamento"], ["sem_resposta", "Sem resposta"], ["reagendado", "Reagendado"], ["reprovado", "Reprovado"], ["nao_vai_comprar", "Cliente não vai comprar"], ["atendido", "Atendimento finalizado"], ["nao_compareceu", "Não compareceu"], ["vendido", "Vendido — registrar a venda"], ["com_vendedor", "Em atendimento"],
      ["em_obras", "Em obras"], ["standby", "Standby"], ["em_analise", "Em análise"], ["vendido_entrada", "Vendido — entrada + promissória"], ["vendido_promissoria", "Vendido — 100% promissória"]];
    const salvarStatus = () => {
      if (!vs) { toast("Escolha o status"); return; }
      if (vs.startsWith("vendido")) { const tp = vs === "vendido_entrada" ? "entrada" : vs === "vendido_promissoria" ? "promissoria" : "efetivada"; window.dispatchEvent(new CustomEvent("tipo-venda", { detail: tp })); const alvo = document.getElementById("tVendaNumero"); if (alvo) { alvo.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => (alvo as HTMLInputElement).focus(), 350); } toast("Registre o nº e o valor da venda no bloco Dados da venda"); return; }
      if (vs === "reagendado" && (!vsData || vsData.length < 16)) { toast("Informe a nova data e horário da vinda à loja"); return; }
      if (["orcamento", "sem_resposta", "reprovado", "nao_vai_comprar", "atendido", "em_obras", "standby", "em_analise"].includes(vs) && !vsTxt.trim()) { toast("Escreva o parecer: o que aconteceu com o cliente"); return; }
      ex(() => A.vendedorStatus(c.id, vs, vs === "reagendado" ? vsData : "", vsTxt.trim()), "Status atualizado").then(ok => { if (ok) { setVs(""); setVsData(""); setVsTxt(""); } });
    };
    return (
      <div className="resp-box"><h4>Atendimento do vendedor <ScBadge c={c} /></h4>
        {t.cobradoEm && <div className="alerta" style={{ marginTop: 0 }}><b>Parecer cobrado</b> por {t.cobradoPor || "Suporte"} em {fmtDateTime(t.cobradoEm)}. Atualize o status abaixo.</div>}
        {infoTop}
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginBottom: 14 }}>
          <Btn on={t.emContato} campo="emContato" lOn="Já em contato com o cliente ✓" lOff="Marcar: já estou em contato" />
          <Btn on={t.projetoSistema} campo="projetoSistema" lOn="Projeto pronto no sistema ✓" lOff="Marcar: projeto pronto no sistema" />
        </div>
        {t.parecerEm && <div style={{ fontSize: 12.5, background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 9, padding: "9px 12px", marginBottom: 12 }}>Último parecer: <b>{STATUS_CLIENTE[t.parecerStatus] || t.parecerStatus}</b>{t.parecer ? " — " + t.parecer : ""} <span style={{ color: "var(--ink-faint)" }}>({t.parecerPor}, {fmtDateTime(t.parecerEm)})</span></div>}
        <div className="grid">
          <div className="field"><label>Status do atendimento <span className="req-star">*</span></label><select value={vs} onChange={e => setVs(e.target.value)}><option value="">Selecione…</option>{OPC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          {vs === "reagendado" && <div className="field"><label>Nova data e horário na loja <span className="req-star">*</span></label><input type="datetime-local" value={vsData} onChange={e => setVsData(e.target.value)} /></div>}
          {vs && !vs.startsWith("vendido") && <div className="field full"><label>Parecer {["orcamento", "sem_resposta", "reprovado", "nao_vai_comprar", "atendido", "em_obras", "standby", "em_analise"].includes(vs) && <span className="req-star">*</span>}</label><textarea value={vsTxt} onChange={e => setVsTxt(e.target.value)} placeholder="O que aconteceu: valor do orçamento, próximo passo, motivo da recusa…" /></div>}
        </div>
        <div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={salvarStatus}>Salvar status</button></div>
      </div>
    );
  }
  return null;
}

// Gestão e Supervisão Marketing: "Estou ciente" do cancelamento e excluir o cliente (sem venda; fica guardado em clientes_excluidos)
function CienteExcluir({ c }: any) {
  const { R, executar: ex, toast, recarregar, fecharDetalhe } = useApp() as any;
  if (!(R.ehGestao() || R.mySetores().includes("marketing_supervisao")) || R.ehProprietario()) return null;
  const sc = R.statusClienteDe(c);
  const canc = ["visita_cancelada", "loja_cancelada"].includes(sc);
  const ci = canc && c.tratativa && c.tratativa["ciente_" + sc] && c.tratativa["ciente_" + sc][R.currentUserId];
  const excluir = async () => {
    const m = (prompt("Excluir o cliente " + c.cliente + " (" + c.id + ")?\n\nEscreva o motivo (ex.: cadastro duplicado):") || "").trim();
    if (!m) return; if (m.length < 3) { toast("Escreva o motivo da exclusão"); return; }
    if (!confirm("Confirma EXCLUIR " + c.cliente + " (" + c.id + ")? O cliente some de todas as listas (fica guardado no histórico de excluídos).")) return;
    try { await A.excluirClienteMkt(c.id, m); fecharDetalhe(); await recarregar(); toast("Cliente " + c.id + " excluído"); } catch (e: any) { toast(e.message || "Não foi possível excluir"); }
  };
  return <div className="resp-box" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: "10px 14px" }}>
    {canc && (ci ? <span className="pill">✓ Ciente ({R.me()?.nome?.split(" ")[0]}) · {fmtDateTime(ci.em)}</span>
      : <button className="btn primary sm" onClick={() => ex(() => A.cienteCancelamento(c.id), "Ciente registrado")}>✓ Estou ciente que {sc === "loja_cancelada" ? "cancelou a visita na loja" : "cancelou a visita do consultor"}</button>)}
    {!c.venda && <button className="btn danger sm" style={{ marginLeft: "auto" }} onClick={excluir}>🗑 Excluir cliente</button>}
  </div>;
}

function StatusCliente({ c }: any) {
  const { R, executar: ex, toast } = useApp();
  const atual = R.statusClienteDe(c);
  const [novo, setNovo] = useState(atual);
  const [dl, setDl] = useState(c.dataLoja ? String(c.dataLoja).slice(0, 16) : "");
  useEffect(() => { setNovo(atual); setDl(c.dataLoja ? String(c.dataLoja).slice(0, 16) : ""); }, [atual, c.id, c.dataLoja]);
  const pedeData = novo === "agendado_loja";
  const pedeMotivo = novo === "loja_cancelada" && atual !== "loja_cancelada";
  const [motivo, setMotivo] = useState("");
  if (!(R.podeTratar(c) || R.ehGestao()) || R.me()?.somenteAtribuidos) return <Row k="Status do cliente"><ScBadge c={c} /></Row>;
  const g = R.ehGestao();
  const opcoes = Object.keys(STATUS_CLIENTE).filter(k => g || !VENDA_SC.includes(k) || k === atual);
  async function aplicar() {
    if (pedeData) {
      if (!dl || dl.length < 16) { toast("Agendado loja: informe a data e o horário na loja"); return; }
      const mudouData = !c.dataLoja || String(c.dataLoja).slice(0, 16) !== dl;
      if (novo === atual && !mudouData) { toast("O status já é esse"); return; }
      ex(() => A.alterarStatusCliente(c.id, novo, dl), "Agendado — vai para designar o vendedor"); return;
    }
    if (novo === atual) { toast("O status já é esse"); return; }
    if (pedeMotivo) { if (motivo.trim().length < 3) { toast("Escreva o motivo: o que o cliente disse"); return; } if (!confirm("Confirmar: o cliente CANCELOU a visita na loja?")) return; ex(() => A.cancelouLoja(c.id, motivo.trim()), "Marcado: cancelou visita na loja").then((ok: boolean) => ok && setMotivo("")); return; }
    if (["visita_realizada", "direcionado_consultor"].includes(novo) && c.dataLoja && !confirm("O agendamento na loja de " + fmtDateTime(c.dataLoja) + " será desfeito e o cliente volta para o consultor. Continuar?")) return;
    if (novo === "vendido" && !g) { toast("Só a Gestão pode confirmar a venda como efetivada"); setNovo(atual); return; }
    if (novo === "vendido" && !c.venda) {
      toast("Registre os dados da venda abaixo — número e valor são obrigatórios");
      const alvo = document.getElementById("tVendaNumero");
      if (alvo) { alvo.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => (alvo as HTMLInputElement).focus(), 350); }
      setNovo(atual); return;
    }
    ex(() => A.alterarStatusCliente(c.id, novo), "Status atualizado");
  }
  return (
    <div className="resp-box"><h4>Status do cliente</h4>
      <div className="inline-2"><div className="field"><select id="selStatusCliente" value={novo} onChange={e => setNovo(e.target.value)}>{opcoes.map(k => <option key={k} value={k} disabled={!g && VENDA_SC.includes(k)}>{STATUS_CLIENTE[k]}</option>)}</select></div><button className="btn sm" onClick={aplicar}>{pedeData ? "Salvar agendamento" : "Alterar status"}</button></div>
      {pedeMotivo && <textarea rows={2} style={{ width: "100%", marginTop: 10 }} placeholder="Motivo do cancelamento: o que o cliente disse (obrigatório)" value={motivo} onChange={e => setMotivo(e.target.value)} />}
      {pedeData && <div className="grid" style={{ marginTop: 10 }}><div className="field"><label>Data e horário na loja <span className="req-star">*</span></label><input type="datetime-local" value={dl} onChange={e => setDl(e.target.value)} /></div></div>}
      <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 8 }}>{g ? "Toda alteração fica registrada no histórico, abaixo." : "A confirmação final da venda (“Vendido”) só a Gestão pode dar — registre a venda abaixo e aguarde."}</div>
    </div>
  );
}

function Venda({ c }: any) {
  const { R, executar: ex, toast } = useApp();
  const [modo, setModo] = useState<"" | "corrigir" | "adicionar">("");
  const v = c.venda || null;
  const itensAtuais = (): Linha[] => itensVenda(v).filter((i: any) => i.tipo !== "pagamento" && i.status !== "cancelada")
    .map((i: any) => ({ tipo: i.tipo, numero: i.numero, valor: i.valor ? String(i.valor.toFixed(2)).replace(".", ",") : "", vencimento: i.vencimento || "" }));
  const iniF = () => ({ data: v?.dataVendaReal || v?.dataVenda || hojeISO(), vendedor: v?.vendedor && v.vendedor !== "Não informado" ? v.vendedor : (c.atendenteId ? R.nomeUser(c.atendenteId) : "") || R.me()?.nome || "", gerente: v?.gerenteId || "" });
  const iniG = () => ({ data: v?.dataVendaReal || v?.dataVenda || "", vendedor: v?.vendedor || "" });
  const [f, setF] = useState<any>(iniF);
  const [g, setG] = useState<any>(iniG);
  const [linhas, setLinhas] = useState<Linha[]>(() => linhasDoTipo(""));
  useEffect(() => { setF(iniF()); setG(iniG()); setModo(""); setLinhas(linhasDoTipo("")); }, [c.id, JSON.stringify(v)]);
  useEffect(() => { const h = (e: any) => setLinhas(l => (l.some(x => x.numero || x.valor) ? l : linhasDoTipo(e.detail))); window.addEventListener("tipo-venda", h); return () => window.removeEventListener("tipo-venda", h); }, []);
  if (!c.venda && !c.dataLoja) return null;
  const podeRegistrar = R.podeTratar(c) || R.ehGestao();
  const vejaVal = R.podeVerValor(c);
  const s = (k: string) => (e: any) => setF((x: any) => ({ ...x, [k]: e.target.value }));
  const sg = (k: string) => (e: any) => setG((x: any) => ({ ...x, [k]: e.target.value }));
  const tudoPendente = !!v && itensVenda(v).every((i: any) => i.status === "registrada");

  async function registrar() {
    const r = conferirLinhas(linhas);
    if (r.erro) { toast(r.erro); return; }
    if (!f.vendedor.trim()) { toast("Informe o vendedor da loja"); return; }
    if (!f.gerente) { toast("Informe o gerente que negociou a venda"); document.getElementById("tVendaGerente")?.focus(); return; }
    const sub = modo === "corrigir";
    const ok = await ex(() => A.registrarVendaItens(c.id, r.itens!, f.data, f.vendedor.trim(), f.gerente, sub),
      !v ? "Venda registrada, aguardando confirmação da Gestão" : sub ? "Venda corrigida, aguardando validação" : "Nova venda lançada, aguardando a Gestão");
    if (ok) { setModo(""); setLinhas(linhasDoTipo("")); }
  }
  const form = (tit: string) => (
    <div className="resp-box"><h4>{tit}</h4>
      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12 }}>{modo === "adicionar"
        ? "Lance aqui outro nº de venda deste mesmo cliente (nova compra, novo pagamento ou promissória). A Gestão analisa e confirma."
        : "Informe cada nº de venda com o valor. Se parte ficou em promissória, lance a promissória com o nº e o valor pendente. A Gestão analisa e confirma."}</div>
      <LinhasVenda key={modo} linhas={linhas} setLinhas={setLinhas} pedirTipo={modo === "adicionar"} />
      <div className="grid" style={{ marginTop: 10 }}>
        <div className="field"><label>Data da venda{modo === "adicionar" ? <span className="hint"> (desta nova venda — conta no mês dela)</span> : null}</label><input type="date" value={f.data || ""} onChange={s("data")} /></div>
        <div className="field"><label>Vendedor na loja</label><input placeholder="Nome de quem vendeu" value={f.vendedor || ""} onChange={s("vendedor")} /></div>
        <div className="field"><label>Gerente que negociou <span className="req-star">*</span></label><select id="tVendaGerente" value={f.gerente || ""} onChange={s("gerente")}><option value="">Selecione…</option>{R.gerentesVenda().map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></div>
      </div>
      <div style={{ marginTop: 12, display: "flex", gap: 9 }}><button className="btn primary sm" onClick={registrar}>{modo === "adicionar" ? "Lançar venda" : "Registrar venda"}</button>{modo && <button className="btn ghost sm" onClick={() => setModo("")}>Cancelar</button>}</div>
    </div>
  );
  if (v && !modo) {
    const vs = v.status || "registrada"; const cor = corVenda(vs);
    const pendG = itensPendentes(v).length;
    const nota = vs === "registrada" ? <div style={{ marginTop: 10, padding: "10px 12px", background: "var(--warn-bg)", border: "1px solid var(--warn)", borderRadius: 9, fontSize: 12.5, color: "var(--warn)" }}>Aguardando a Gestão confirmar. Não conta em nenhum relatório ainda.</div>
      : vs === "cancelada" ? <div style={{ marginTop: 10, padding: "10px 12px", background: "var(--danger-bg)", border: "1px solid var(--danger)", borderRadius: 9, fontSize: 12.5, color: "var(--danger)" }}>Venda cancelada — não conta em relatórios nem em comissão.</div>
      : pendG ? <div style={{ marginTop: 10, padding: "10px 12px", background: "var(--warn-bg)", border: "1px solid var(--warn)", borderRadius: 9, fontSize: 12.5, color: "var(--warn)" }}>{pendG} lançamento(s) novo(s) aguardando a Gestão.</div> : null;
    const nums = numerosVenda(v).map((i: any) => i.numero);
    const nLanc = itensVenda(v).filter((i: any) => i.tipo !== "pagamento" && i.status !== "cancelada").length; // com as repetidas
    return (
      <div className="resp-box" style={{ borderColor: cor }}><h4>Vendas do cliente <span className="badge" style={{ background: cor, color: "#fff" }}>{VENDA_STATUS[vs] || vs}</span></h4>
        <RowSb k={nums.length > 1 ? "Nºs da venda" : "Nº da venda"} pb="5px 0">{nums.join(" · ") || v.numero || "—"}</RowSb>
        {vejaVal && !Array.isArray(v.itens) && <RowSb k="Valor" pb="5px 0" bold>{v.valor ? "R$ " + v.valor : "—"}</RowSb>}
        {Array.isArray(v.itens) && new Set(itensVenda(v).filter((i: any) => i.tipo !== "pagamento" && i.status !== "cancelada").map((i: any) => i.dataVenda)).size > 1
          ? <RowSb k="Data de cada venda" pb="5px 0"><span style={{ display: "flex", flexDirection: "column", gap: 2 }}>{itensVenda(v).filter((i: any) => i.tipo !== "pagamento" && i.status !== "cancelada").map((i: any) => { const cp = competenciaItem(i.dataVenda, i.decididoEm, i.registradoEm); return <span key={i.numero}>nº {i.numero} · {i.dataVenda ? fmtDate(i.dataVenda) : "—"}{cp && i.dataVenda && cp.slice(0, 7) !== String(i.dataVenda).slice(0, 7) ? <span className="pill" style={{ marginLeft: 6 }}>conta em {fmtDate(cp).slice(3)}</span> : null}{efetivadaComOutroNumero(v, i) ? <span className="hint"> · já efetivada com o nº {efetivadaComOutroNumero(v, i).numero}</span> : i.status === "registrada" ? <span className="hint"> · aguardando Gestão</span> : null}</span>; })}</span></RowSb>
          : <RowSb k="Data da venda" pb="5px 0">{v.dataVendaReal ? fmtDate(v.dataVendaReal) : v.dataVenda ? fmtDate(v.dataVenda) : "—"}{v.dataVendaReal && v.dataVendaReal !== v.dataVenda ? <span className="pill" style={{ marginLeft: 6 }}>aprovada depois · conta em {fmtDate(v.dataVenda).slice(3)}</span> : null}</RowSb>}
        <RowSb k="Vendedor na loja" pb="5px 0">{v.vendedor || v.atendenteNome || "—"}</RowSb>
        <RowSb k="Gerente que negociou" pb="5px 0">{v.gerenteNome || "—"}</RowSb>
        {vejaVal && <Promissorias c={c} />}
        {nota}
        {R.podeAprovar() && pendG > 0 && <div className="resp-box" style={{ marginTop: 12, borderColor: "var(--primary)" }}><h4>Validar lançamentos</h4><ValidarVenda c={c} /></div>}
        {podeRegistrar && <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn sm" onClick={() => { setLinhas(linhasDoTipo("")); setF((x: any) => ({ ...x, data: hojeISO() })); setModo("adicionar"); }}>＋ Adicionar venda / promissória</button>
          {tudoPendente && <button className="btn ghost sm" onClick={() => { setLinhas(itensAtuais()); setModo("corrigir"); }}>Corrigir dados da venda</button>}
        </div>}
        {R.ehGestao() && nLanc === 1 && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--ink-faint)", marginBottom: 10 }}>Controle da Gestão</div>
            <div className="grid" style={{ marginTop: 4 }}>
              <div className="field"><label>Data da venda</label><input type="date" value={g.data} onChange={sg("data")} /></div>
              <div className="field"><label>Vendedor</label><input value={g.vendedor} onChange={sg("vendedor")} /></div>
            </div>
            <div style={{ marginTop: 12 }}><button className="btn sm" onClick={() => {
              const it = itensVenda(v).find((i: any) => i.tipo !== "pagamento" && i.status !== "cancelada");
              ex(() => A.corrigirVenda(c.id, it ? it.numero : v.numero, it ? it.valor : parseMoeda(v.valor), g.data, g.vendedor.trim()), "Correções salvas");
            }}>Salvar correções</button></div>
          </div>
        )}
      </div>
    );
  }
  if (!podeRegistrar) return <div className="resp-box"><h4>Dados da venda</h4><div style={{ fontSize: 12.5, color: "var(--ink-faint)" }}>Nenhuma venda registrada para este cliente ainda.</div></div>;
  return form(modo === "adicionar" ? "Adicionar venda neste cliente" : modo === "corrigir" ? "Corrigir dados da venda" : "Dados da venda");
}

function Vendedor({ c }: any) {
  const { R, executar: ex, toast } = useApp();
  const [novo, setNovo] = useState("");
  if (!c.atendenteId) return null;
  const atual = R.getUser(c.atendenteId);
  const tr = c.transferencia && c.transferencia.status === "pendente" ? c.transferencia : null;
  const autoridade = R.podeEditarAgenda(), souAtual = c.atendenteId === R.currentUserId, souDestino = tr && tr.para === R.currentUserId;
  const projs = R.vendAgenda().filter((p: any) => p.id !== c.atendenteId);
  const sel = (label: string) => <div className="field"><label>{label}</label><SelVendedor value={novo} onChange={setNovo} quando={c.dataLoja} c={c} lista={projs} /></div>;
  return (
    <div className="resp-box"><h4>Vendedor definido</h4>
      <RowSb k="Vendedor atual" pb="5px 0" bold>{atual ? atual.nome : "—"}</RowSb>
      {tr ? <>
        <div style={{ marginTop: 10, padding: "12px 14px", background: "var(--warn-bg)", border: "1px solid var(--warn)", borderRadius: 10 }}>
          <div style={{ fontWeight: 700, color: "var(--warn)", fontSize: 13 }}>Transferência pendente</div>
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 5 }}>{R.nomeUser(tr.de)} → <b style={{ color: "var(--ink)" }}>{R.nomeUser(tr.para)}</b> · solicitada por {R.nomeUser(tr.solicitadoPor)} em {fmtDateTime(tr.quando)}</div>
          <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 6 }}>Até o aceite, o cliente continua com <b>{atual ? atual.nome : "—"}</b>.</div>
          {(souDestino || autoridade) ? <div style={{ marginTop: 11, display: "flex", gap: 9, flexWrap: "wrap" }}>
            <button className="btn primary sm" onClick={() => ex(() => A.responderTransferencia(c.id, true), "Transferência confirmada")}>{souDestino ? "Aceitar transferência" : "Aprovar transferência"}</button>
            <button className="btn danger sm" onClick={() => ex(() => A.responderTransferencia(c.id, false), "Transferência recusada")}>Recusar</button>
          </div> : <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 9 }}>Aguardando aceite de {R.nomeUser(tr.para)} ou aprovação da Gestão/Supervisão/Suporte.</div>}
        </div>
        {(autoridade || souAtual) && <div style={{ marginTop: 10 }}><button className="btn ghost sm" onClick={() => ex(() => A.cancelarTransferencia(c.id), "Solicitação cancelada")}>Cancelar solicitação</button></div>}
      </> : autoridade ? <>
        <div className="inline-2" style={{ marginTop: 12 }}>{sel("Trocar para")}<button className="btn sm" onClick={async () => { if (!novo) { toast("Selecione o vendedor"); return; } const d = confirmarDisp(R, novo, c.dataLoja, c); if (!d.ok) return; if (await ex(() => A.trocarVendedor(c.id, novo), "Vendedor alterado")) registrarIndisp(c.id, novo, d.motivo); }}>Alterar vendedor</button></div>
        <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 7 }}>Como Gestão/Supervisão/Suporte, a troca é aplicada na hora.</div>
      </> : souAtual ? <>
        <div className="inline-2" style={{ marginTop: 12 }}>{sel("Indicar outro vendedor")}<button className="btn sm" onClick={async () => { if (!novo) { toast("Indique o vendedor"); return; } const d = confirmarDisp(R, novo, c.dataLoja, c); if (!d.ok) return; if (await ex(() => A.solicitarTransferencia(c.id, novo), "Solicitação enviada, aguardando aceite")) registrarIndisp(c.id, novo, d.motivo); }}>Solicitar transferência</button></div>
        <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 7 }}>A troca só vale após o aceite do outro vendedor ou aprovação da Gestão/Supervisão/Suporte.</div>
      </> : null}
    </div>
  );
}

function DataLoja({ c }: any) {
  const { R, executar: ex, toast } = useApp();
  const val = c.dataLoja ? String(c.dataLoja).slice(0, 16) : "";
  const [nova, setNova] = useState(val); const [mot, setMot] = useState("");
  useEffect(() => setNova(val), [val]);
  if (!c.dataLoja) return null;
  const quando = fmtDT(c.dataLoja);
  if (!R.podeMudarDataLoja(c)) return (
    <div className="resp-box"><h4>Agendamento na loja</h4><RowSb k="Data e hora" pb="5px 0" bold>{quando}</RowSb>
      <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 6 }}>Reagendamento feito pelo consultor, vendedor do cliente, Suporte, Supervisão de Marketing ou Gestão.</div></div>
  );
  return (
    <div className="resp-box"><h4>Reagendar vinda à loja</h4>
      <RowSb k="Data e hora atual" pb="5px 0" bold>{quando}</RowSb>
      <div className="inline-2" style={{ marginTop: 12 }}><div className="field"><label>Nova data e hora</label><input type="datetime-local" value={nova} onChange={e => setNova(e.target.value)} /></div>
        <button className="btn sm" onClick={() => { if (!nova) { toast("Informe a nova data"); return; } if (nova === val) { toast("A data já é essa"); return; } ex(() => A.reagendarLoja(c.id, nova, mot.trim()), "Vinda à loja reagendada").then(ok => ok && setMot("")); }}>Reagendar</button></div>
      <input placeholder="Motivo (ex.: cliente pediu outro dia)" value={mot} onChange={e => setMot(e.target.value)} style={{ width: "100%", marginTop: 8 }} />
      <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 7 }}>Fica registrado no histórico e o vendedor e o consultor são avisados. Se o cliente não tinha vindo, o atendimento é reaberto como “Reagendado”.</div>
    </div>
  );
}

function Destaque({ c, anexar }: any) {
  const { R, openImg, abrirGaleria, executar: exD } = useApp() as any;
  const apagarFoto = (a: any) => { if (confirm("Apagar esta foto do cliente?")) exD(() => A.removerAnexo(a.id), "Foto apagada"); };
  const sc = R.statusClienteDe(c);
  let titulo = "", valor = "", extra = "", cor = "var(--primary)";
  if (["aguardando_consultor", "direcionado_consultor"].includes(sc)) { titulo = "Data solicitada para a visita"; valor = fmtDT(c.dataVisita); extra = c.endereco || ""; cor = "var(--st-aberta)"; }
  else if (sc === "visita_realizada") { titulo = "Visita feita — falta agendar a loja"; valor = fmtDT(c.dataVisita); extra = "Próximo passo: combinar a data de ida à loja"; cor = "var(--st-respondida)"; }
  else if (["agendado_loja", ...EM_ATENDIMENTO].includes(sc)) { titulo = "Cliente vem à loja em"; valor = fmtDT(c.dataLoja); extra = c.atendenteId ? "Vendedor: " + R.nomeUser(c.atendenteId) : "Ainda sem vendedor definido"; cor = sc === "agendado_loja" ? "var(--st-aberta)" : "var(--st-respondida)"; }
  else if (sc === "reprovado") { titulo = "Atendimento reprovado"; valor = fmtDT(c.dataLoja); cor = "var(--danger)"; }
  else if (sc === "nao_vai_comprar") { titulo = "Cliente não vai comprar"; valor = fmtDT(c.dataLoja); cor = "var(--danger)"; }
  else if (VENDA_SC.includes(sc)) { const v = c.venda || {}; titulo = "Venda nº " + (v.numero || "—"); valor = R.podeVerValor(c) && v.valor ? "R$ " + v.valor : (v.dataVenda ? "Vendido em " + fmtDate(v.dataVenda) : "Vendido"); extra = (VENDA_STATUS[v.status] || "") + (v.dataVenda ? " · " + fmtDate(v.dataVenda) : ""); cor = corVenda(v.status); }
  else if (sc === "nao_compareceu") { titulo = "Cliente não compareceu"; valor = fmtDT(c.dataLoja); cor = "var(--danger)"; }
  if (!titulo) return null;
  const imgs = (c.anexos || []).filter((a: any) => a.tipo === "img"), links = (c.anexos || []).filter((a: any) => a.tipo !== "img");
  return (
    <div style={{ border: `2px solid ${cor}`, borderRadius: 13, padding: "14px 16px", margin: "0 0 18px", background: "var(--surface)" }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: cor }}>{titulo}</div>
      <div style={{ fontSize: 21, fontWeight: 700, marginTop: 4, letterSpacing: "-.02em" }}>{valor}</div>
      {extra && <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 4 }}>{extra}</div>}
      <MarcasLoja c={c} />
      {(imgs.length || links.length) ? (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-soft)" }}>Planta, fotos e vídeos do consultor ({imgs.length + links.length})</div>
            {imgs.length > 0 && <button className="btn sm" onClick={() => abrirGaleria(c.id, anexar)}>Ver e baixar</button>}
          </div>
          <div className="thumbs">{imgs.map((a: any, i: number) => <span key={a.id || i} className="thumb-del"><FotoAnexo a={a} className="thumb" onClick={() => openImg(imgs, i)} />{anexar && R.podeRemoverAnexo(a, c) && <button className="rm2" title="Apagar foto" onClick={() => apagarFoto(a)}>✕</button>}</span>)}
            {links.map((a: any, i: number) => <a key={"l" + i} className="att-link" href={a.url} target="_blank" rel="noopener" title={a.nome}>{a.tipo === "pdf" ? "📄 " + (a.nome.length > 22 ? "PDF" : a.nome) : a.tipo === "video" ? "🎬 vídeo" : "🔗 link"}</a>)}</div>
        </div>
      ) : R.semAnexo(c) ? <div className="aviso-anexo" style={{ marginTop: 12 }}>⚠️ <b>Sem anexo.</b> Nenhuma planta ou foto do cliente — {c.consultorId ? "o consultor precisa anexar" : "anexe a planta ou fotos"} antes do atendimento na loja.</div>
        : <div style={{ marginTop: 10, fontSize: 12, color: "var(--ink-faint)" }}>Nenhuma planta ou foto anexada ainda.</div>}
    </div>
  );
}

// trocar o consultor de um cliente já direcionado (mesmas pessoas que direcionam: Gestão, Supervisão Marketing, Gerente, Suporte)
function TrocarConsultor({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [aberto, setAberto] = useState(false); const [novo, setNovo] = useState(""); const [mot, setMot] = useState("");
  const pode = R.ehGestao() || R.temMarketing() || R.mySetores().includes("suporte_consultores");
  if (!pode || c.setorDestino !== "consultor_externo") return null;
  return (
    <div className="litoral-bloco" style={{ borderColor: "var(--line)" }}>
      <div className="lt-sub">Consultor: <b>{c.consultorId ? R.nomeUser(c.consultorId) : "—"}</b>{!aberto && <> · <a href="#" onClick={e => { e.preventDefault(); setAberto(true); }}>🔁 Trocar consultor</a></>}</div>
      {aberto && <div className="lt-acoes">
        <select value={novo} onChange={e => setNovo(e.target.value)}><option value="">Novo consultor…</option>{R.consultores().filter((u: any) => u.id !== c.consultorId).map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
        <input placeholder="Motivo (opcional)" value={mot} onChange={e => setMot(e.target.value)} />
        <button className="btn primary sm" onClick={() => { if (!novo) { toast("Escolha o novo consultor"); return; } if (!confirmarConsultor(R, novo, c.dataVisita, c.id)) return; ex(() => A.trocarConsultor(c.id, novo, mot), "Consultor trocado — os dois foram avisados").then((ok: boolean) => { if (ok) { setAberto(false); setNovo(""); setMot(""); } }); }}>Trocar</button>
        <button className="btn ghost sm" onClick={() => setAberto(false)}>Cancelar</button>
      </div>}
    </div>
  );
}

// litoral (agendamento com consultor em datas específicas — a Supervisão Marketing aprova) e "pediu vendedor" (direto na loja)
function LitoralBloco({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [obs, setObs] = useState("");
  const t = c.tratativa || {}, l = litoralDe(c), direto = R.ehDireto(c);
  const sup = R.ehGestao() || R.mySetores().includes("marketing_supervisao");
  const autor = c.solicitanteId === R.currentUserId;
  const podeMarcar = !direto && (sup || autor) && !c.dataLoja && !c.venda;
  const podePedir = direto && !c.atendenteId && !c.venda && (sup || autor || R.mySetores().some((x: string) => ["marketing_operadora", "suporte_consultores"].includes(x)));
  if (!l && !podeMarcar && !(direto && (t.pedeVendedor || podePedir))) return null;
  const cor = l === "pendente" ? "var(--warn)" : l === "aprovado" ? "var(--st-concluida)" : l === "recusado" ? "var(--danger)" : "var(--line)";
  return (
    <div className="litoral-bloco" style={{ borderColor: cor }}>
      {l ? <div className="lt-tit" style={{ color: cor }}>{LITORAL_TXT[l]}</div> : null}
      {l && t.litoral ? <div className="lt-sub">Marcado por {t.litoral.por || "—"}{t.litoral.decididoPor ? " · decidido por " + t.litoral.decididoPor : ""}{t.litoral.obs ? " — " + t.litoral.obs : ""}</div> : null}
      {l === "pendente" && sup && <div className="lt-acoes">
        <button className="btn primary sm" onClick={() => ex(() => A.litoralDecidir(c.id, true, obs), "Litoral aprovado")}>✅ Aprovar litoral</button>
        <input placeholder="Observação / motivo da recusa" value={obs} onChange={e => setObs(e.target.value)} />
        <button className="btn danger sm" onClick={() => { if (obs.trim().length < 3) { toast("Escreva o motivo da recusa"); return; } ex(() => A.litoralDecidir(c.id, false, obs), "Litoral recusado"); }}>Recusar</button>
      </div>}
      {podeMarcar && <button className="btn ghost sm" onClick={() => ex(() => A.marcarLitoral(c.id, !l), l ? "Desmarcado como litoral" : "Marcado como litoral — a Supervisão vai aprovar")}>{l ? "Desmarcar litoral" : "🏖 Marcar como litoral"}</button>}
      {direto && (t.pedeVendedor ? <div className="lt-sub">🙋 Pedido à Supervisão Marketing para definir um vendedor{podePedir ? <> · <a href="#" onClick={e => { e.preventDefault(); ex(() => A.pedirVendedorLoja(c.id, false), "Pedido retirado"); }}>retirar pedido</a></> : null}</div>
        : podePedir ? <button className="btn ghost sm" onClick={() => ex(() => A.pedirVendedorLoja(c.id, true), "Pedido enviado à Supervisão Marketing")}>🙋 Pedir vendedor à Supervisão</button> : null)}
    </div>
  );
}

// o que o vendedor precisa ver de relance: se o cliente quer projeto pronto e como está o preparo do atendimento
export function MarcasLoja({ c }: any) {
  const t = c.tratativa || {};
  if (!t.querProjeto && !t.emContato && !t.projetoSistema) return null;
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
      {t.querProjeto === "sim" && <span className="marca-loja sim">📐 Quer projeto pronto</span>}
      {t.querProjeto === "nao" && <span className="marca-loja">Não quer projeto pronto</span>}
      {t.emContato && <span className="marca-loja ok">Vendedor em contato</span>}
      {t.projetoSistema && <span className="marca-loja ok">Projeto pronto no sistema</span>}
    </div>
  );
}

function Anexos({ c, editavel }: any) {
  const { R, executar: ex, toast, openImg, abrirGaleria } = useApp();
  const [link, setLink] = useState(""); const [enviando, setEnviando] = useState(""); const [pend, setPend] = useState<Pendente[]>([]);
  const presale = R.domMarketing(c);
  const anexos = c.anexos || [];
  const imgs = anexos.filter((a: any) => a.tipo === "img");
  const arquivos = anexos.filter((a: any) => a.tipo === "video" || a.tipo === "pdf");
  const links = anexos.filter((a: any) => a.tipo === "link");
  // no call center não existe o quadro de destaque: as fotos aparecem aqui (uma única vez)
  const mostrarFotos = !presale;
  if (!editavel && !links.length && !arquivos.length && !(mostrarFotos && imgs.length)) return null;
  async function addArquivos(files: FileList | null) {
    if (!files || !files.length) return;
    setEnviando("Preparando…");
    try {
      const { fotos, outros, recusados } = await prepararArquivos(Array.from(files), t => setEnviando(t || "Preparando…"));
      if (recusados.length) toast("Não anexado: " + recusados.join(", "));
      setPend(p => juntarPendentes(p, fotos, outros));
    } finally { setEnviando(""); }
  }
  async function enviarPend() {
    const { fotos, outros } = separarPendentes(pend); if (!fotos.length && !outros.length) return;
    setEnviando("Enviando " + pend.length + " arquivo(s)…");
    try { const ok = await ex(async () => { const itens = [...await enviarFotos(c.id, fotos), ...await enviarArquivos(c.id, outros)]; await A.adicionarAnexos(c.id, itens, true); }, "Anexo(s) enviado(s)"); if (ok !== false) setPend([]); }
    finally { setEnviando(""); }
  }
  const apagar = (a: any) => { if (confirm("Apagar " + (a.tipo === "img" ? "esta foto" : "este anexo") + "?")) ex(() => A.removerAnexo(a.id), "Anexo apagado"); };
  const icone = (a: any) => a.tipo === "pdf" ? "📄" : a.tipo === "video" ? "🎬" : "🔗";
  const lista = [...arquivos, ...links];
  return (
    <div className="resp-box"><h4>Anexos{lista.length ? " — planta, vídeos e links (" + lista.length + ")" : ""}</h4>
      {/* cliente com vários apartamentos: o medidor separa por unidade, e aqui a supervisão vê
          quantos arquivos vieram de cada uma antes de liberar */}
      {(() => {
        const us: any[] = (c.tratativa?.medida?.unidades) || [];
        if (!us.length) return null;
        const todos = c.anexos || [];
        const soltos = todos.filter((a: any) => !a.unidade).length;
        return <div style={{ margin: "0 0 10px", padding: "8px 10px", borderRadius: 10, background: "var(--surface-2, #F3F7F4)", border: "1px solid var(--line)" }}>
          <b style={{ fontSize: 13 }}>🏢 {us.length} unidade(s) neste cliente</b>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            {us.map((u: any, i: number) => { const q = todos.filter((a: any) => a.unidade === u.nome).length;
              return <span key={i} title={u.obs || ""} style={{ fontSize: 12.5, padding: "3px 8px", borderRadius: 999,
                border: "1px solid " + (q ? "var(--st-concluida)" : "var(--warn)"), color: q ? "inherit" : "#8a5d00", fontWeight: q ? 600 : 700 }}>
                {u.nome} · {q ? q + " arquivo(s)" : "sem arquivo"}</span>; })}
            {soltos > 0 && <span style={{ fontSize: 12.5, padding: "3px 8px", borderRadius: 999, border: "1px dashed var(--line)" }}>sem unidade · {soltos}</span>}
          </div></div>;
      })()}
      {mostrarFotos && imgs.length > 0 && <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <div className="thumbs" style={{ flex: 1 }}>{imgs.map((a: any, i: number) => <span key={a.id || i} className="thumb-del"><FotoAnexo a={a} className="thumb" onClick={() => openImg(imgs, i)} />{editavel && R.podeRemoverAnexo(a, c) && <button className="rm2" title="Apagar foto" onClick={() => apagar(a)}>✕</button>}</span>)}</div>
        <button className="btn sm" onClick={() => abrirGaleria(c.id, editavel)}>Ver e baixar</button></div>}
      {lista.length ? <div className="thumbs" id="dThumbs">{lista.map((a: any) => (
        <div className="thumb-wrap" key={a.id}><a className="att-link" href={a.url} target="_blank" rel="noopener" title={a.nome}>{icone(a)} {a.tipo === "link" ? (a.nome.length > 22 ? "link" : a.nome) : (a.nome.length > 26 ? a.nome.slice(0, 24) + "…" : a.nome)}</a>{editavel && R.podeRemoverAnexo(a, c) && <button className="rm" title="Apagar" onClick={() => apagar(a)}>×</button>}</div>
      ))}</div> : (presale ? <span style={{ color: "var(--ink-faint)", fontSize: 12.5 }}>As fotos aparecem no quadro acima. Aqui ficam plantas em PDF, vídeos e links.</span> : (!imgs.length ? <span style={{ color: "var(--ink-faint)", fontSize: 12.5 }}>Nenhum anexo ainda.</span> : null))}
      {editavel && pend.length > 0 && !enviando && <PreviaEnvio itens={pend} aceita={ACEITA_ANEXO} remover={i => setPend(p => p.filter((_, j) => j !== i))} enviar={enviarPend} cancelar={() => setPend([])} mais={addArquivos} />}
      {editavel && <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <label className="btn sm" style={{ cursor: enviando ? "wait" : "pointer" }}>{enviando || "Anexar foto, vídeo ou PDF"}<input type="file" accept={ACEITA_ANEXO} multiple style={{ display: "none" }} disabled={!!enviando} onChange={e => { addArquivos(e.target.files); e.target.value = ""; }} /></label>
        <input placeholder="Colar link (Drive, YouTube…)" style={{ flex: 1, minWidth: 180 }} value={link} onChange={e => setLink(e.target.value)} />
        <button className="btn sm" onClick={async () => { const v = link.trim(); if (!v) return; if (await ex(() => A.adicionarAnexos(c.id, [{ tipo: "link", url: v }], true))) setLink(""); else toast("Não foi possível anexar"); }}>Add link</button>
      </div>}
      {editavel && <div style={{ fontSize: 11.5, color: "var(--ink-faint)", marginTop: 6 }}>Fotos são reduzidas; vídeos grandes são convertidos para uma versão leve (leva o tempo do vídeo — mantenha a tela aberta). Máx. 30 MB por arquivo.</div>}
    </div>
  );
}

function HistoricoCliente({ c }: any) {
  const { R, st, abrirDetalhe, irPara, fecharDetalhe } = useApp() as any;
  const presale = R.domMarketing(c);
  // mesmo cliente = mesmo CPF/CNPJ, telefone, nº da venda ou nome — pega também outras vendas do mesmo cliente
  const irmaos = st.chamados.filter((x: any) => x.id !== c.id && R.domMarketing(x) === presale && R.podeVer(x) && !!mesmaPessoa(x, { clienteDoc: c.clienteDoc, telefone: c.telefone, pedido: c.pedido, cliente: c.cliente }));
  const podeNova = !presale && R.podeCriarCC();
  if (!irmaos.length && !podeNova) return null;
  const todos = [c].concat(irmaos).sort((a: any, b: any) => +new Date(b.criadoEm) - +new Date(a.criadoEm));
  const nova = () => { fecharDetalhe(); irPara("nova", { prefill: { cliente: c.cliente, clienteDoc: c.clienteDoc, telefone: c.telefone, pedido: c.pedido, dataVenda: c.dataVenda, produto: c.produto, vinculadoA: c.id } }); };
  return (
    <div className="hist-cli"><h4 style={{ display: "flex", alignItems: "center", gap: 10 }}><span style={{ flex: 1 }}>Histórico deste cliente · {todos.length} {presale ? "registros" : "solicitações"}</span>
      {podeNova && <button className="btn primary sm" onClick={nova}>+ Nova solicitação</button>}</h4>
      {todos.map((x: any) => { const at = x.id === c.id; const s = presale ? (STATUS_CLIENTE[R.statusClienteDe(x)] || "") : (STATUS[x.status] || {} as any).label || "";
        return <div key={x.id} className={"l" + (at ? " atual" : "")} onClick={at ? undefined : () => abrirDetalhe(x.id)}><span className="pill">{x.id}</span><span>{R.tipoNome(x.tipo)}{!presale && x.pedido ? " · venda " + x.pedido : ""}</span><span style={{ color: "var(--ink-faint)" }}>{fmtDateTime(x.criadoEm)}</span><span style={{ marginLeft: "auto" }}>{s}{at ? <> · <b>este</b></> : ""}</span></div>; })}
      <div style={{ fontSize: 11.5, color: "var(--ink-faint)", marginTop: 9 }}>{presale ? "Cada registro tem tratativa própria." : "Inclui todas as vendas do mesmo cliente. Assunto novo (ex.: montagem depois do prazo)? Use \"+ Nova solicitação\": o histórico fica ligado a este atendimento."}</div>
    </div>
  );
}

// informar ou ALTERAR a fábrica a qualquer momento (com ou sem fábrica já definida)
function DefinirFabrica({ c, atual }: any) {
  const { st, executar: ex } = useApp() as any;
  const [f, setF] = useState(""); const [editando, setEditando] = useState(!atual);
  if (atual && !editando) return <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><b>{atual.nome}</b>
    <button className="btn ghost sm" onClick={() => { setF(atual.id); setEditando(true); }}>✏️ Alterar fábrica</button></span>;
  const fabs = (st.fabricas || []).filter((x: any) => x.ativo !== false).sort((a: any, b: any) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  return <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
    <select value={f} onChange={e => setF(e.target.value)}><option value="">{atual ? "Escolha a nova fábrica…" : "Informar a fábrica…"}</option>{fabs.map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
    <button className="btn sm" disabled={!f || (atual && f === atual.id)} onClick={async () => { if (await ex(() => A.definirFabrica(c.id, f), atual ? "Fábrica alterada" : "Fábrica definida")) setEditando(false); }}>Salvar</button>
    {atual && <button className="btn ghost sm" onClick={() => setEditando(false)}>Cancelar</button>}
  </span>;
}

function AcoesGerais({ c, link, presale, notaRef, foco }: any) {
  const { R, executar: ex, toast } = useApp();
  const u = R.me();
  const [prev, setPrev] = useState(c.resposta?.previsao || "");
  const [quem, setQuem] = useState(c.resposta ? (c.resposta.quem || u?.nome || "") : (u?.nome || ""));
  const [texto, setTexto] = useState(c.resposta?.texto || "");
  const [sla, setSla] = useState(c.slaResposta ? isoLocal(new Date(c.slaResposta)) : "");
  const [enc, setEnc] = useState(c.setorDestino);
  const [nota, setNota] = useState("");
  useEffect(() => { setEnc(c.setorDestino); }, [c.setorDestino]);
  const podeEncaminhar = R.verTudo() || (R.podeTratar(c) && c.setorDestino === "callcenter");
  return <>
    <div style={{ margin: "16px 0 6px", display: "flex", gap: 9, flexWrap: "wrap" }}>
      <button className={"btn " + (c.urgente ? "danger" : "")} onClick={() => ex(() => A.alternarUrgente(c.id), c.urgente ? "Urgência removida" : "Marcado urgente")}>{c.urgente ? "Remover urgência" : "Marcar urgente"}</button>
    </div>
    {!presale && <><div className="sec-label" style={{ marginTop: 16 }}>Etapa do atendimento <span className="hint" style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>— para encerrar, use “✓ Finalizar atendimento” abaixo</span></div>
      <div className="status-flow" id="flow">{ORDEM.filter(s => s !== "concluida" && (s !== "informar" || R.viaCC(c.setorDestino) || c.status === "informar")).map(s => <button key={s} className={c.status === s ? "cur" : ""} onClick={() => { if (s !== c.status) ex(() => A.mudarStatus(c.id, s), "Status atualizado"); }}>{STATUS[s].label}</button>)}</div></>}
    {!presale && <div className="resp-box"><h4>Registrar solução / previsão</h4><div className="grid">
      <div className="field"><label>Previsão</label><input type="date" value={prev} onChange={e => setPrev(e.target.value)} /></div>
      <div className="field"><label>Quem respondeu</label><input value={quem} onChange={e => setQuem(e.target.value)} /></div>
      <div className="field full"><label>Observação</label><textarea placeholder={R.viaCC(c.setorDestino) ? "O retorno da fábrica/representante — o call center repassa ao cliente" : "A solução ou resposta passada ao cliente (o setor fala direto com o cliente)"} value={texto} onChange={e => setTexto(e.target.value)}></textarea></div>
    </div><div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={() => { if (!prev && !texto.trim()) { toast("Preencha previsão ou observação"); return; } ex(() => A.registrarRetorno(c.id, prev, quem.trim(), texto.trim()), "Retorno salvo"); }}>Salvar retorno</button></div></div>}
    {podeEncaminhar && <div className="resp-box"><h4>Encaminhar para outro setor</h4><div className="inline-2"><div className="field"><select value={enc} onChange={e => setEnc(e.target.value)}>{R.setoresVisiveis().map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
      <button className="btn sm" onClick={() => { if (enc === c.setorDestino) { toast("Já está neste setor"); return; } ex(() => A.encaminharSetor(c.id, enc), "Encaminhado"); }}>Encaminhar</button></div></div>}
    {!presale && <div className="resp-box"><h4>Prazo para responder</h4><div className="inline-2"><div className="field"><label>Data limite</label><input type="date" value={sla} onChange={e => setSla(e.target.value)} /></div>
      <button className="btn sm" onClick={() => { if (!sla) return; ex(() => A.alterarPrazo(c.id, sla), "Prazo alterado"); }}>Alterar prazo</button></div></div>}
    <div className="resp-box"><h4>Anotação interna</h4><div className="inline-2"><div className="field"><input ref={notaRef} placeholder={foco === "nota" ? "Cliente ligou de novo — descreva o que ele pediu agora" : "Ex.: Liguei 10h, sem retorno."} value={nota} onChange={e => setNota(e.target.value)} /></div>
      <button className="btn sm" onClick={async () => { const v = nota.trim(); if (!v) return; if (await ex(() => A.adicionarNota(c.id, v), "Anotação adicionada")) setNota(""); }}>Adicionar</button></div></div>
  </>;
}

// 🔧 Quem montou e quem agendou. A solicitação de retorno do montador / assistência / vistoria
// chegava no setor sem dizer quem fez o serviço reclamado. O vínculo sai do histórico de montagem
// do Exact (onde o "Líder" é a operadora que agendou), cruzado pelo nome do cliente, e fica gravado
// na solicitação quando ela é aberta.
export const TIPOS_MONTAGEM = ["retorno_montador", "assistencia", "vistoria", "montagem", "horario_montagem", "previsao_assistencia", "desmontagem_estofado"];

function MontagemFeita({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [hist, setHist] = useState<any[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [trocar, setTrocar] = useState("");
  if (!TIPOS_MONTAGEM.includes(c.tipo)) return null;
  const m = (c.tratativa || {}).montagem;
  const buscar = async () => {
    setBuscando(true);
    try { setHist(((await A.montagemDoCliente(c.cliente, 12)) || []) as any[]); }
    catch (e: any) { toast(e.message || "Não consegui buscar o histórico de montagem"); }
    finally { setBuscando(false); }
  };
  const quando = (x: any) => x && x.data ? fmtDate(x.data) : "sem data";
  // o nome do Exact pode não ser mais quem cuida disso: a troca escolhe gente do setor de Montagem
  const doSetor = (R.state.usuarios || []).filter((u: any) => u.ativo && (u.setores || []).includes("montagem"))
    .map((u: any) => u.nome).sort((a: string, b: string) => a.localeCompare(b, "pt-BR"));
  const montadores = (R.state.montadores || []).filter((x: any) => x.ativo).map((x: any) => x.nome)
    .sort((a: string, b: string) => a.localeCompare(b, "pt-BR"));
  // função, não componente: componente declarado aqui dentro vira tipo novo a cada render e remonta
  const trocarUI = (quem: "montador" | "operadora", opcoes: string[], vazio: string) =>
    trocar !== quem ? <button className="pp-link" style={{ marginLeft: 8 }} onClick={() => setTrocar(quem)}>alterar</button>
      : <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginLeft: 8 }}>
          <select defaultValue="__" onChange={e => { const v = e.target.value; if (v === "__") return; ex(() => A.montagemPessoa(c.id, quem, v === "__setor" ? "" : v), "Alterado").then(() => setTrocar("")); }}>
            <option value="__">escolher…</option>
            <option value="__setor">{vazio}</option>
            {opcoes.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          <button className="btn ghost sm" onClick={() => setTrocar("")}>cancelar</button>
        </span>;
  return <div className="resp-box" style={{ margin: "12px 0" }}>
    <h4>🔧 Montagem deste cliente</h4>
    {m ? <>
      <RowSb k="Montador" bold>{m.montador || "—"}{trocarUI("montador", montadores, "Montador não identificado")}</RowSb>
      <RowSb k="Quem agendou">{m.operadora || "—"}{trocarUI("operadora", doSetor, "Setor de Montagem (sem pessoa)")}</RowSb>
      <RowSb k="Serviço">{m.os || "—"} · {quando(m)}{m.tipos ? " · " + m.tipos : ""}</RowSb>
      {m.de === "mao" && <div className="hint" style={{ marginTop: 6 }}>Ajustado à mão por {m.por || "—"}.</div>}
    </> : <div className="hint">Não achei no histórico uma <b>montagem de origem já feita</b> para {c.cliente}. Costuma ser venda anterior à importação do Exact, nome escrito diferente lá, ou o cliente só ter passagem de assistência — que não diz quem montou. Veja o histórico abaixo e vincule à mão se for o caso.</div>}
    <div className="row" style={{ gap: 8, marginTop: 10 }}>
      <button className="btn sm" disabled={buscando} onClick={buscar}>{buscando ? "buscando…" : hist ? "↻ Atualizar histórico" : "Ver as montagens deste cliente"}</button>
    </div>
    {hist && (hist.length ? <div style={{ marginTop: 10 }}>
      {hist.map((x: any, i: number) => <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid var(--linha)" }}>
        <span style={{ flex: "1 1 240px", fontSize: 12.5 }}>
          <b>{x.montador || "—"}</b>{x.origem ? "" : " · " + x.servico}{x.feita ? "" : " · ainda não aconteceu"}
          <small style={{ display: "block", opacity: .75 }}>{x.os} · {quando(x)} · agendou {x.operadora || "—"}</small></span>
        {m && m.os === x.os ? <span className="pill">vinculada</span>
          : <button className="btn ghost sm" onClick={() => ex(() => A.montagemVincular(c.id, x.os), "Montagem vinculada")}>vincular esta</button>}
      </div>)}
      <div className="hint" style={{ marginTop: 8 }}>O vínculo automático usa só a <b>montagem de origem</b> (O.S. própria). Assistência e entrega aparecem aqui para consulta, mas não dizem quem montou o móvel.</div>
    </div> : <div className="hint" style={{ marginTop: 8 }}>Nenhuma montagem no histórico para este nome.</div>)}
  </div>;
}

// 💬 Conversa 360 — pelo WhatsApp da MONTAGEM (pedido do Bruno, 09/12/2026): o call center e o
// checklist conversam com o cliente sem usar o número do checklist e sem abrir a Kommo.
// Janela fechada → "Iniciar conversa" (modelo aprovado); o cliente respondendo, abre a janela.
function ConversasCliente({ c }: any) {
  return <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
    <BotaoConversa360 c={c} />
  </span>;
}

// 📞 Adicionar telefone — a Supervisão de Medidas precisa cadastrar o número que o medidor
// conseguiu em campo, sem ter o "editar dados do cliente" inteiro. Só acrescenta, nunca troca.
function AddTelefone({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [abrir, setAbrir] = useState(false);
  const [tel, setTel] = useState("");
  const ehMedida = c.tipo === "medidas" || c.tipo === "solicitacao_medida";
  if (!(R.podeEditarCliente(c) || (ehMedida && R.ehSupMedidas()))) return null;
  const ok = async () => {
    const d = tel.replace(/\D/g, "");
    if (d.length < 10 || d.length > 13) { toast("Telefone com DDD, por favor"); return; }
    if (await ex(() => A.telefoneIncluir(c.id, tel), "Telefone incluído")) { setTel(""); setAbrir(false); }
  };
  if (!abrir) return <button className="btn sm" onClick={() => setAbrir(true)}>📞 Adicionar telefone</button>;
  return <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
    <input value={tel} autoFocus inputMode="tel" placeholder="(41) 9 9999-9999" style={{ maxWidth: 170 }}
      onChange={e => setTel(e.target.value)} onKeyDown={e => { if (e.key === "Enter") ok(); }} />
    <button className="btn primary sm" onClick={ok}>Incluir</button>
    <button className="btn ghost sm" onClick={() => { setAbrir(false); setTel(""); }}>cancelar</button>
  </span>;
}

// 📝 Complemento de quem ABRIU a solicitação. A anotação interna exige tratar o chamado, e quem
// pediu (gerente, loja, outro setor) não trata — ficava sem como acrescentar informação depois.
function Complemento({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [abrir, setAbrir] = useState(false);
  const [tx, setTx] = useState("");
  // quem trata e o call center já têm a "Anotação interna" no bloco de ações
  if (c.status === "concluida" || c.solicitanteId !== R.currentUserId) return null;
  if (R.podeTratar(c) || R.mySetores().includes("callcenter")) return null;
  const ok = async () => {
    const v = tx.trim();
    if (v.length < 3) { toast("Escreva o complemento"); return; }
    if (await ex(() => A.chamadoComplementar(c.id, v), "Complemento enviado ao setor")) { setTx(""); setAbrir(false); }
  };
  return <div style={{ margin: "12px 0" }}>
    {!abrir ? <button className="btn" onClick={() => setAbrir(true)}>📝 Complementar a solicitação</button>
      : <div className="resp-box"><h4>📝 Complementar a solicitação</h4>
        <p style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "0 0 8px" }}>Você abriu esta solicitação. O que escrever aqui entra no detalhe que o setor <b>{R.setorNome(c.setorDestino)}</b> lê, e fica no histórico.</p>
        <div className="field"><textarea value={tx} onChange={e => setTx(e.target.value)} placeholder="O que faltou dizer: informação nova, correção, o que o cliente contou depois…" /></div>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <button className="btn primary sm" onClick={ok}>Enviar complemento</button>
          <button className="btn sm" onClick={() => { setAbrir(false); setTx(""); }}>Cancelar</button>
        </div></div>}
  </div>;
}

// ✓ finalizar o atendimento (call center e setor responsável), em qualquer motivo.
// Medidas seguem o fluxo próprio — só a supervisão de medidas (e a Gestão) encerram o ticket por aqui,
// que é como se fecha um cliente duplicado, com dois tickets de medida para a mesma venda.
function FinalizarAtend({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const [abrir, setAbrir] = useState(false);
  const [tx, setTx] = useState("");
  const supMedidas = R.ehGestao() || R.mySetores().includes("medidas_supervisao");
  if (c.status === "concluida") return null;
  if (c.tipo === "medidas" && !supMedidas) return null;
  if (!(R.podeTratar(c) || R.mySetores().includes("callcenter") || (c.tipo === "medidas" && supMedidas))) return null;
  // desmontagem de estofado e erro de venda: só a Supervisão (Salete) / Gestão finalizam; desmontagem depois de enviada ao estofador
  if (["desmontagem_estofado", "erro_venda"].includes(c.tipo) && !(R.ehGestao() || R.mySetores().includes("supervisao"))) return null;
  if (c.tipo === "desmontagem_estofado" && !(c.tratativa || {}).estofadorEnviado) return null;
  // setor que não fala com o cliente (ex.: Solicitação Fábrica): não encerra — passa para o call center informar o cliente
  const passaCC = R.viaCC(c.setorDestino) && !R.mySetores().includes("callcenter") && !R.verTudo() && c.status !== "informar";
  const ehMedida = c.tipo === "medidas";
  const titulo = passaCC ? "✓ Solução pronta — call center informa o cliente" : ehMedida ? "✓ Encerrar este ticket de medida" : "✓ Finalizar atendimento";
  const ok = async () => {
    if (tx.trim().length < 3) { toast(passaCC ? "Escreva a solução / previsão para o call center passar ao cliente" : "Escreva o que foi resolvido / informado ao cliente"); return; }
    const feito = passaCC ? await ex(async () => { await A.adicionarNota(c.id, "Solução: " + tx.trim()); await A.mudarStatus(c.id, "concluida"); }, "Enviado ao call center para informar o cliente")
      : await ex(() => A.finalizarAtendimento(c.id, tx.trim()), "Atendimento finalizado");
    if (feito) { setAbrir(false); setTx(""); }
  };
  return (
    <div style={{ margin: "12px 0" }}>
      {!abrir ? <button className="btn primary" onClick={() => setAbrir(true)}>{titulo}</button>
        : <div className="resp-box" style={{ borderColor: "var(--st-concluida)" }}><h4>{titulo}</h4>
          {c.tipo === "solicitacao_medida" && !(c.tratativa || {}).ordemMedida && <div className="hint" style={{ marginBottom: 8 }}>Não precisa abrir ordem de medida: se foi só uma tratativa (informação, dúvida, retorno), escreva o que foi feito e finalize. Use “📐 Encaminhar para medir” só quando o cliente precisar de medição.</div>}
          {ehMedida && <div className="hint" style={{ marginBottom: 8 }}>Encerra <b>este</b> ticket, não a medida do cliente. É o caminho para fechar ticket repetido (dois na mesma venda) ou medida que não vai acontecer. Os outros tickets do cliente continuam como estão.</div>}
          <p style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "0 0 8px" }}>{passaCC ? "O chamado vai para “Informar cliente”: o call center avisa o cliente e encerra." : "Encerra o atendimento. O texto fica no histórico do cliente."}</p>
          <div className="field"><textarea value={tx} onChange={e => setTx(e.target.value)} placeholder={passaCC ? "Solução / previsão para o call center passar ao cliente" : ehMedida ? "Por que está encerrando: ticket repetido da venda X, cliente desistiu, medida já feita no outro ticket…" : "O que foi resolvido / informado ao cliente"} /></div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn primary sm" onClick={ok}>Confirmar</button>
            <button className="btn sm" onClick={() => setAbrir(false)}>Cancelar</button>
          </div></div>}
    </div>
  );
}

// 📐 medidas: venda → medidas → checklist. Supervisora valida/direciona/libera; medidor (ou consultor) mede.
function MedidaBloco({ c }: any) {
  const { R, st, executar: ex, toast, abrirDetalhe, setModal } = useApp() as any;
  const m = (c.tratativa && c.tratativa.medida) || {};
  const etapa = R.etapaMedida(c);
  const venda = c.vinculadoA ? st.chamados.find((x: any) => x.id === c.vinculadoA) : null;
  const checklist = st.chamados.find((x: any) => x.vinculadoA === c.id && x.tipo === "checklist");

  const sup = R.ehSupMedidas(), souMedidor = !!c.medidorId && c.medidorId === R.currentUserId;
  const { medidores, consultores } = R.quemMede();
  const [quem, setQuem] = useState(c.medidorId || m.consultorVisita || "");
  const [quando, setQuando] = useState(c.dataMedida ? String(c.dataMedida).slice(0, 16) : "");
  const [end, setEnd] = useState(c.endereco || "");
  const [obs, setObs] = useState(""); const [mot, setMot] = useState("");
  const [med, setMed] = useState(m.medidas || ""); const [mobs, setMobs] = useState(m.obs || "");
  const cor = etapa === "liberada" ? "var(--st-concluida)" : etapa === "agendada" ? "var(--warn)" : etapa === "em_obra" ? "var(--ink-soft)" : "var(--primary)";
  const [prevObra, setPrevObra] = useState(""); const [obsObra, setObsObra] = useState("");
  const ckVenda = checklist || st.chamados.find((x: any) => x.tipo === "checklist" && c.pedido && x.pedido === c.pedido);
  const anexosConsultor = venda ? (venda.anexos || []).length : 0;
  // fotos para o Exact: as desta ficha (medidor) + as da visita do consultor no 360 (antes da venda)
  const vis360 = achar360(R, st, c);
  const [zipando, setZipando] = useState(false); const [verFoto, setVerFoto] = useState<number | null>(null);
  const fotosTodas = [...(c.anexos || []).filter((a: any) => a.tipo === "img").map((a: any) => ({ ...a, legenda: "medida " + c.id })),
    ...vis360.flatMap((v: any) => (v.anexos || []).filter((a: any) => a.tipo === "img").map((a: any) => ({ ...a, legenda: "visita do consultor " + R.nomeUser(v.consultorId) + " (antes da venda)" })))];
  const nFotos = (c.anexos || []).length + vis360.reduce((s: number, v: any) => s + (v.anexos || []).length, 0);
  const baixarTudo = async () => { setZipando(true);
    try { const r = await baixarFotosZip("venda " + (c.pedido || "") + " " + c.cliente, [...((c.anexos || []).length ? [{ pasta: "medida " + c.id, anexos: c.anexos }] : []), ...vis360.map((v: any) => ({ pasta: "visita consultor " + v.id, anexos: v.anexos || [] }))]);
      toast(r.n + " arquivo(s) baixado(s)" + (r.falhas.length ? " · " + r.falhas.length + " não baixaram" : "") + " — é só salvar no cliente do Exact"); }
    catch (e: any) { toast(e.message || "Não foi possível baixar"); } finally { setZipando(false); } };
  const quemMediu = c.medidorId ? "medidor " + R.nomeUser(c.medidorId) + " (depois da venda)" : "";
  return (
    <div className="resp-box" style={{ borderColor: cor }}>
      {(nFotos > 0 || vis360.length > 0) && <div className="md-exact">
        <div><b>📷 Fotos para o Exact</b>
          <small>{[(c.anexos || []).length ? (c.anexos || []).length + " da medida" + (quemMediu ? " · " + quemMediu : "") : "", vis360.length ? vis360.reduce((s: number, v: any) => s + (v.anexos || []).length, 0) + " da visita do consultor " + vis360.map((v: any) => R.nomeUser(v.consultorId)).join(", ") + " (antes da venda)" : ""].filter(Boolean).join(" · ")}</small></div>
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{vis360.length > 0 && <button className="btn sm" onClick={() => setModal(<Galeria360 lista={vis360} titulo={c.cliente} />)}>Ver visita do consultor</button>}
          {nFotos > 0 && <button className="btn primary sm" disabled={zipando} onClick={baixarTudo}>{zipando ? "Preparando…" : "⬇ Baixar todas (" + nFotos + ")"}</button>}</span>
        {fotosTodas.length > 0 && <div className="md-tiras">{fotosTodas.map((a: any, k: number) => <FotoAnexo key={a.id || k} a={a} title={a.legenda} onClick={() => setVerFoto(k)} />)}</div>}
        {sup && ["pendente", "agendada"].includes(etapa) && vis360.length > 0 && <div style={{ flexBasis: "100%" }}><AprovarMedida medida={c} visita={vis360[0]} /> <span className="hint">usa as fotos da visita do consultor como medida oficial</span></div>}
      </div>}
      {verFoto !== null && <FotoViewer fotos={fotosTodas} inicio={verFoto} onFechar={() => setVerFoto(null)} acoes={<AprovarMedida medida={c} visita={vis360[0]} depois={() => setVerFoto(null)} />} />}
      <h4>📐 Medidas <span className="badge" style={{ background: cor, color: "#fff", marginLeft: 6 }}>{ETAPA_MEDIDA[etapa] || etapa}</span></h4>
      {sup && !["liberada", "em_obra"].includes(etapa) && <div style={{ margin: "-4px 0 8px" }}>
        <button className="btn sm" onClick={() => setModal(<BuscarVisita360 medida={c} />)} title="O cliente foi medido pelo consultor mas comprou no nome de outra pessoa ou com outro telefone">🔗 Vincular visita do consultor{vis360.length ? " (outra)" : ""}</button>
        <span className="hint"> — quando a venda saiu em outro nome/telefone e o 360 não achou a visita sozinho</span></div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "0 0 10px" }}>
        <span className="pill" style={{ background: "var(--st-concluida)", color: "#fff", fontWeight: 700 }}>SOLICITAÇÃO DE MEDIDA — não é visita de venda</span>
        <span className="pill">{m.semPagamento ? "sem pagamento (medida da visita de venda · Minha Visita)" : "paga " + fmtMoeda(R.cfg().pagamentoVisita) + " a quem mede · sem comissão"}</span>
      </div>
      {m.origem === "minha_visita" && <RowSb k="Origem" pb="4px 0">Cruzamento com o Minha Visita · visitado por <b>{m.consultorNome || (c.medidorId ? R.nomeUser(c.medidorId) : "consultor")}</b>{m.visitaEm ? " · " + m.visitaEm : ""}</RowSb>}
      {ckVenda && <RowSb k="Checklist" pb="4px 0"><a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(ckVenda.id); }}>{ckVenda.id}</a>{ckVenda.tratativa?.checklist?.agendadoPara ? " · agendado " + fmtDateTime(ckVenda.tratativa.checklist.agendadoPara) + (ckVenda.tratativa.checklist.projetista ? " com " + ckVenda.tratativa.checklist.projetista : "") : " · ainda não agendado"}</RowSb>}
      {etapa === "em_obra" && <div className="alerta" style={{ margin: "8px 0" }}><b>🚧 Em obra</b> — sem medida oficial{m.previsaoObra ? " · previsão de término " + String(m.previsaoObra).split("-").reverse().join("/") : ""}{m.obsObra ? " · " + m.obsObra : ""}</div>}
      {venda && <RowSb k="Venda" pb="4px 0"><a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(venda.id); }}>{venda.id}</a>{venda.venda ? " · nº " + venda.venda.numero : ""}{venda.atendenteId ? " · vendedor " + R.nomeUser(venda.atendenteId) : ""}</RowSb>}
      {(() => { const out = (st.chamados || []).filter((x: any) => x.tipo === "medidas" && x.id !== c.id && x.cliente && c.cliente
        && String(x.cliente).trim().toLowerCase() === String(c.cliente).trim().toLowerCase() && x.pedido && String(x.pedido) !== String(c.pedido || ""));
        return out.length > 0 ? <div className="alerta" style={{ margin: "8px 0" }}>
          <b>👥 Este cliente tem {out.length === 1 ? "outra venda" : out.length + " outras vendas"} com medida</b> — são medidas diferentes, não é repetição.
          <div style={{ marginTop: 3 }}>{out.map((x: any, i: number) => <span key={x.id}>{i ? " · " : ""}
            <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(x.id); }}>venda {x.pedido}</a> ({ETAPA_MEDIDA[R.etapaMedida(x)] || "—"}){x.endereco ? " · " + x.endereco : ""}</span>)}</div>
        </div> : null; })()}
      {(m.ambientes || m.qtdAmbientes || m.obsVenda) && <div className="alerta" style={{ margin: "8px 0", background: "var(--tn-blue)" }}>
        <b>🧩 O que vai ser medido</b> <span style={{ fontSize: 12, opacity: .75 }}>· escrito pelo vendedor na venda</span>
        <div style={{ marginTop: 3 }}>{[m.qtdAmbientes ? m.qtdAmbientes + (m.qtdAmbientes === 1 ? " ambiente" : " ambientes") : "", m.ambientes].filter(Boolean).join(" · ") || "—"}</div>
        {m.obsVenda && <div style={{ marginTop: 3 }}>{m.obsVenda}</div>}</div>}
      {/* o recado que quem vai medir precisa ler — a Supervisão de Medidas libera e o medidor marca que leu */}
      <ObsMedida c={c} />
      {m.consultorVisita && <RowSb k="Consultor que visitou" pb="4px 0">{R.nomeUser(m.consultorVisita)}{venda ? " · " + anexosConsultor + " anexo(s) na visita" : ""}</RowSb>}
      {(m.medidasConsultor || m.obsConsultor) && <RowSb k="Medidas do consultor" pb="4px 0">{[m.medidasConsultor, m.obsConsultor].filter(Boolean).join(" · ")}</RowSb>}
      {c.medidorId && <RowSb k="Quem mede" pb="4px 0"><b>{R.nomeUser(c.medidorId)}</b>{c.dataMedida ? " · " + fmtDateTime(c.dataMedida) : ""}</RowSb>}
      {m.realizadaEm && <RowSb k="Medida feita" pb="4px 0">{fmtDateTime(m.realizadaEm)}{m.medidas ? " · " + m.medidas : ""}{m.obs ? " · " + m.obs : ""}</RowSb>}
      {m.refazer && etapa === "agendada" && <div className="alerta" style={{ margin: "8px 0" }}><b>Refazer:</b> {m.refazer}</div>}
      {etapa === "liberada" && <div className="ro-note" style={{ marginTop: 8 }}>{m.validouConsultor ? "Medidas do consultor validadas" : "Medidas conferidas"}{m.liberadaPor ? " por " + m.liberadaPor : ""}{m.liberadaEm ? " em " + fmtDateTime(m.liberadaEm) : ""}.{checklist ? <> Checklist: <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(checklist.id); }}>{checklist.id}</a></> : null}</div>}

      {(souMedidor || sup) && etapa === "agendada" && <div className="resp-box" style={{ marginTop: 12 }}><h4>Registrar a medida</h4>
        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 8 }}>Anexe as fotos/planta da medição e finalize. A medida paga {fmtMoeda(R.cfg().pagamentoVisita)} a quem mediu.</div>
        <div className="grid"><div className="field full"><label>Medidas</label><textarea value={med} onChange={e => setMed(e.target.value)} placeholder="Ex.: parede 3,20m x pé-direito 2,60m…" /></div>
          <div className="field full"><label>Observação</label><input value={mobs} onChange={e => setMobs(e.target.value)} /></div></div>
        <FinalizarMedida c={c} med={med} obs={mobs} />
      </div>}

      {/* quem vai medir precisa ver o projeto que o cliente comprou — abre sozinho enquanto a medida não foi feita */}
      <details style={{ margin: "8px 0" }} open={(souMedidor || sup) && ["pendente", "agendada", "validar"].includes(etapa)}>
        <summary style={{ cursor: "pointer", fontWeight: 800 }}>🖼 Imagem da venda — o projeto que o cliente comprou</summary><ImagensVenda c={c} /></details>
      {/* fotos para conferir antes de aprovar: as do 360, as da medição no Exact e as da visita do consultor — abre sozinho quando a medida espera aprovação */}
      <details style={{ margin: "8px 0" }} open={sup && ["validar", "realizada"].includes(etapa)}>
        <summary style={{ cursor: "pointer", fontWeight: 800 }}>📷 Fotos da medida — do 360, da medição no Exact e da visita do consultor</summary>
        <Anteriores c={c} /></details>
      {sup && ["validar", "realizada"].includes(etapa) && <div className="resp-box" style={{ marginTop: 12, borderColor: "var(--st-concluida)" }}><h4>✅ Medidas certas — aprovar como medida oficial</h4>
        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 8 }}>O checklist da venda passa a mostrar “medida oficial” e as fotos desta ficha ficam disponíveis para o projetista.</div>
        <div className="inline-2"><div className="field"><input value={obs} onChange={e => setObs(e.target.value)} placeholder="Observação para o checklist (opcional)" /></div>
          <button className="btn primary sm" onClick={() => ex(() => A.medidaLiberar(c.id, obs.trim()), "Medida aprovada — medida oficial")}>✅ Aprovar</button></div></div>}
      {sup && etapa !== "liberada" && etapa !== "em_obra" && <div className="resp-box" style={{ marginTop: 12 }}><h4>🚧 Cliente em obra</h4>
        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 8 }}>Em obra não permite a medida oficial. Fica em “Em obra” até alguém voltar para pendente.</div>
        <div className="inline-2"><div className="field"><input type="date" value={prevObra} onChange={e => setPrevObra(e.target.value)} title="Previsão de término (opcional)" /></div>
          <div className="field"><input value={obsObra} onChange={e => setObsObra(e.target.value)} placeholder="Observação (opcional)" /></div>
          <button className="btn sm" onClick={() => ex(() => A.medidaEmObra(c.id, prevObra, obsObra.trim()), "Marcado como em obra")}>Em obra</button></div></div>}
      {sup && etapa === "em_obra" && <div style={{ marginTop: 12 }}><button className="btn sm" onClick={() => ex(() => A.medidaPendente(c.id, "obra terminou"), "Voltou para pendente para medir")}>Obra terminou → pendente para medir</button></div>}

      {sup && ["realizada", "validar"].includes(etapa) && <DevolverMedida c={c} />}
      {(sup || R.mySetores().includes("checklist")) && !["liberada", "cancelada"].includes(etapa) && <CancelarMedida id={c.id} />}
      {etapa === "cancelada" && <div className="alerta" style={{ margin: "8px 0" }}><b>🚫 Medida cancelada</b>{m.motivoCancel ? " — " + m.motivoCancel : ""}{m.canceladaPor ? " · " + m.canceladaPor : ""}</div>}

      {sup && etapa !== "liberada" && <div className="resp-box" style={{ marginTop: 12 }}><h4>📐 {etapa === "agendada" ? "Redirecionar" : "Direcionar"} a medição</h4>
        <div className="grid">
          <div className="field"><label>Quem vai medir</label><select value={quem} onChange={e => setQuem(e.target.value)}><option value="">Selecione…</option>
            <optgroup label="Medidores">{medidores.map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</optgroup>
            <optgroup label="Consultores externos">{consultores.map((u: any) => <option key={u.id} value={u.id}>{u.nome}{u.id === m.consultorVisita ? " (fez a visita)" : ""}</option>)}</optgroup></select></div>
          <div className="field"><label>Data e horário <span className="hint">(opcional)</span></label><input type="datetime-local" value={quando} onChange={e => setQuando(e.target.value)} />
            <div className="hint">Pode deixar vazio: quem vai medir entra em contato com o cliente e combina. O aviso no celular pede para combinar a data.</div></div>
          <div className="field full"><label>Endereço</label><input value={end} onChange={e => setEnd(e.target.value)} /></div>
        </div>
        <button className="btn sm" style={{ marginTop: 10 }} onClick={() => { if (!quem) { toast("Escolha quem vai medir"); return; }
          if (quando && quando.length < 16) { toast("Complete a data e o horário, ou deixe o campo vazio para combinar depois"); return; }
          ex(() => A.medidaDirecionar(c.id, quem, quando, end.trim()), "Medição direcionada — avisado no celular" + (quando ? "" : " (data a combinar)")); }}>Direcionar</button>
      </div>}
    </div>
  );
}

// 🚨 acompanhamento da supervisão: atendente do call center chama; Supervisão/Gestão assumem e encerram
function AcompSupervisao({ c }: any) {
  const { R, executar: ex, toast } = useApp();
  const [abrir, setAbrir] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const a = (c.tratativa && c.tratativa.acomp) || null;
  const ativo = a && (a.status === "pendente" || a.status === "acompanhando");
  const souSup = R.ehGestao() || R.mySetores().includes("supervisao");
  const souCC = R.mySetores().includes("callcenter");
  if (ativo) return (
    <div className="alerta acomp-box">
      <b>🚨 {a.status === "pendente" ? "Supervisão chamada — aguardando" : "Em acompanhamento pela supervisão"}</b>
      <div style={{ fontSize: 13, marginTop: 4 }}>Pedido por <b>{a.porNome}</b> em {fmtDateTime(a.em)}: {a.motivo}</div>
      {a.status === "acompanhando" && <div style={{ fontSize: 13, marginTop: 2 }}>👀 <b>{a.supNome}</b> está acompanhando desde {fmtDateTime(a.supEm)}.</div>}
      {souSup && <div className="row" style={{ flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        {a.status === "pendente" && <button className="btn primary sm" onClick={() => ex(() => A.assumirAcompanhamento(c.id), "Você está acompanhando — a atendente foi avisada")}>👀 Estou acompanhando</button>}
        <input style={{ flex: 1, minWidth: 180 }} placeholder="Como foi resolvido (opcional)" value={obs} onChange={e => setObs(e.target.value)} />
        <button className="btn sm" onClick={async () => { if (await ex(() => A.encerrarAcompanhamento(c.id, obs.trim()), "Acompanhamento encerrado")) setObs(""); }}>Encerrar acompanhamento</button>
      </div>}
    </div>
  );
  if (!souCC || c.status === "concluida") return null;
  return (
    <div style={{ margin: "12px 0" }}>
      {!abrir ? <button className="btn danger" onClick={() => setAbrir(true)}>🚨 Pedir acompanhamento da supervisão</button>
        : <div className="resp-box" style={{ borderColor: "var(--danger)" }}><h4>🚨 Pedir acompanhamento da supervisão</h4>
          <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 6 }}>A supervisão e a Gestão recebem o aviso no celular na hora. Se ninguém assumir em 15 min, a supervisão é avisada de novo.</div>
          <div className="field"><textarea placeholder="O que está acontecendo e por que precisa da supervisão? Ex.: cliente muito irritado, ameaçando Procon." value={motivo} onChange={e => setMotivo(e.target.value)} /></div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn danger sm" onClick={async () => { const m = motivo.trim(); if (m.length < 5) { toast("Escreva o motivo"); return; } if (await ex(() => A.pedirAcompanhamento(c.id, m), "Supervisão avisada")) { setMotivo(""); setAbrir(false); } }}>Chamar supervisão</button>
            <button className="btn sm" onClick={() => setAbrir(false)}>Cancelar</button>
          </div></div>}
    </div>
  );
}

// call center acompanhando uma solicitação que está com outro setor
function AcompanhamentoCC({ c, link, notaRef, foco }: any) {
  const { R, executar: ex } = useApp();
  const [nota, setNota] = useState("");
  return <>
    {c.status === "informar" ? <div className="resp-box" style={{ marginTop: 12, borderColor: "var(--st-informar)" }}><h4>Informar o cliente</h4>
      <div style={{ fontSize: 13, marginBottom: 10 }}>{c.resposta ? <>Retorno: <b>{c.resposta.texto || "—"}</b>{c.resposta.previsao ? " · previsão " + fmtDate(c.resposta.previsao) : ""}</> : "Veja o retorno no histórico abaixo."}</div>
      <div className="hint">Depois de avisar o cliente, use <b>✓ Finalizar atendimento</b> abaixo.</div></div>
    : <div className="ro-note" style={{ marginTop: 12 }}>Quem trata é o setor <b>{R.setorNome(c.setorDestino)}</b>{R.viaCC(c.setorDestino) ? <>. Quando ele registrar o retorno, o chamado volta para o call center em <b>Informar cliente</b>.</> : <>, que fala direto com o cliente e conclui.</>} Pelo call center você pode registrar um novo contato do cliente e marcar urgente.</div>}
    <div style={{ margin: "12px 0 6px", display: "flex", gap: 9, flexWrap: "wrap" }}>
      <button className={"btn " + (c.urgente ? "danger" : "")} onClick={() => ex(() => A.alternarUrgente(c.id), c.urgente ? "Urgência removida" : "Marcado urgente")}>{c.urgente ? "Remover urgência" : "Marcar urgente"}</button>
    </div>
    <div className="resp-box"><h4>Anotação interna</h4><div className="inline-2"><div className="field"><input ref={notaRef} placeholder={foco === "nota" ? "Cliente ligou de novo — descreva o que ele pediu agora" : "Ex.: Cliente ligou perguntando da previsão."} value={nota} onChange={e => setNota(e.target.value)} /></div>
      <button className="btn sm" onClick={async () => { const v = nota.trim(); if (!v) return; if (await ex(() => A.adicionarNota(c.id, v), "Anotação adicionada")) setNota(""); }}>Adicionar</button></div></div>
  </>;
}

// atendimentos abertos a partir deste (ex.: vistoria pedida pelo pós-venda) — para acompanhar tudo do cliente num lugar
function Vinculados({ c }: any) {
  const { R, st, abrirDetalhe } = useApp();
  const filhos = st.chamados.filter((x: any) => x.vinculadoA === c.id && R.podeVer(x));
  if (!filhos.length) return null;
  return (
    <div className="resp-box" style={{ marginTop: 14 }}><h4>Atendimentos ligados a este</h4>
      {filhos.map((x: any) => (
        <div key={x.id} className="detail-row" style={{ cursor: "pointer" }} onClick={() => abrirDetalhe(x.id)}>
          <span className="k">{x.id}</span>
          <span className="v">{R.tipoNome(x.tipo)} · {R.setorNome(x.setorDestino)} · <span className={"badge " + STATUS[x.status].cls}>{STATUS[x.status].label}</span>{x.resposta && x.resposta.previsao ? " · previsão " + fmtDate(x.resposta.previsao) : ""}</span>
        </div>
      ))}
    </div>
  );
}

const paraLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function BlocoChecklist({ c }: any) {
  const { R, st, setModal, toast, recarregar, irPara, fecharDetalhe } = useApp() as any;
  const [conf, setConf] = useState(false);
  async function confirmarPresenca() {
    setConf(true);
    try { await A.checklistRegistrar(c.id, { acao: "presenca_confirmada" }); await recarregar(); toast("Presença confirmada ✅"); }
    catch (x: any) { toast(x.message); } finally { setConf(false); }
  }
  const k = ck(c), e = etapaCk(c), [nome, cor] = ETAPA_CK[e] || [e, "var(--line)"], p = k.planilha || {};
  return (
    <div className="resp-box" style={{ borderColor: cor }}><h4>Checklist (revisão do projeto) <span className="badge" style={{ background: cor, color: "#fff", marginLeft: 6 }}>{nome}</span></h4>
      {["agendado", "realizado"].includes(e) && <button className="btn primary" style={{ width: "100%", margin: "4px 0 10px", fontWeight: 800 }}
        onClick={() => { fecharDetalhe(); irPara("projetista_ck", { abrirCk: c.id }); }}>🧑‍💻 Abrir a tela de trabalho do checklist</button>}
      <ValoresCk c={c} />
      <RowSb k="Venda"><b>{c.pedido || "—"}</b></RowSb>
      <RowSb k="Cidade"><b>{cidadeCk(c) || "não encontrada na base de clientes"}</b></RowSb>
      <RowSb k="Medidas"><SeloMedidaVenda pedido={c.pedido} comLink />{!st.chamados.some((x: any) => x.tipo === "medidas" && x.pedido === c.pedido) && !(st.medidasCruz || {})[c.pedido] ? <span className="hint">sem medida registrada no 360</span> : null}</RowSb>
      {p.vendedor && <RowSb k="Vendedor">{p.vendedor}</RowSb>}
      <RowSb k="Medidor">{p.medidor || "não informado na planilha"}{k.medidaId ? (k.medidaOk ? " · medidas conferidas" : " · aguardando o setor de Medidas (" + k.medidaId + ")") : ""}</RowSb>
      {k.proposta && <RowSb k="Data oferecida">{fmtDT(k.proposta)}</RowSb>}
      {k.agendadoPara && <RowSb k={Array.isArray(k.diasExtras) && k.diasExtras.length ? `Dias agendados (${k.diasExtras.length + 1})` : "Agendado para"}>{Array.isArray(k.diasExtras) && k.diasExtras.length ? <b>Dia 1: </b> : null}{fmtDT(k.agendadoPara)}{k.duracaoMin ? " · " + (k.duracaoMin % 60 ? (k.duracaoMin / 60).toFixed(1).replace(".", ",") : k.duracaoMin / 60) + "h" : ""}{k.ambiente === "pronto" ? " · ambiente pronto" : ""}</RowSb>}
      {Array.isArray(k.diasExtras) && k.diasExtras.length > 0 && <RowSb k="">{k.diasExtras.map((e: any, i: number) => <div key={i}><b>Dia {i + 2}: </b>{fmtDT(e.data)}{e.duracaoMin ? " · " + (e.duracaoMin % 60 ? (e.duracaoMin / 60).toFixed(1).replace(".", ",") : e.duracaoMin / 60) + "h" : ""}{" · " + (e.projetista || k.projetista || "sem projetista")}</div>)}</RowSb>}
      {(k.agendadoPara || k.projetista) && <RowSb k="Projetista">{k.projetista || "não informado"}</RowSb>}
      {k.naoPodeVir ? <RowSb k="Não pôde vir">{k.naoPodeVir}x (remarcado / desmarcado)</RowSb> : null}
      {e === "agendado" && <RowSb k="Presença">{(CONF_CK[k.confirmacao || ""] || CONF_CK[""])[0]}</RowSb>}
      {motivoCk(c) && <RowSb k="Aguardando">{motivoCk(c)}</RowSb>}
      {k.retornarEm && <RowSb k="Retornar em">{fmtDate(String(k.retornarEm).slice(0, 10))}</RowSb>}
      <RowSb k="Contatos">{k.contatos || 0}{k.ultimoContato ? " · último em " + fmtDT(k.ultimoContato) : ""}</RowSb>
      {R.podeChecklist() && e === "agendado" && c.status !== "concluida" && <EditorAgenda key={String(k.agendadoPara) + (k.projetista || "") + (k.duracaoMin || "")} c={c} />}
      {R.podeChecklist() && e === "realizado" && <TempoFinalizado key={"t" + (k.duracaoMin || "")} c={c} />}
      {R.podeChecklist() && <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
        {c.status !== "concluida" && <button className="btn sm" style={{ background: "var(--wa)", color: "#fff", borderColor: "var(--wa)" }} onClick={() => setModal(<ModalWhats c={c} />)}>💬 WhatsApp</button>}
        {e === "agendado" && c.status !== "concluida" && (k.confirmacao === "confirmada"
          ? <span className="pill" style={{ background: "var(--ok, #0f8a5f)", color: "#fff", fontWeight: 700, padding: "6px 12px" }}>✅ Presença confirmada</span>
          : <button className="btn sm" disabled={conf} style={{ background: "var(--ok, #0f8a5f)", color: "#fff", borderColor: "var(--ok, #0f8a5f)", fontWeight: 700 }} onClick={confirmarPresenca}>✅ Confirmou presença</button>)}
        {e === "agendado" && c.status !== "concluida" && <button className="btn sm" style={{ background: "var(--danger)", color: "#fff", borderColor: "var(--danger)" }} onClick={() => setModal(<ModalNaoPodeVir c={c} />)}>🚫 Cliente não pode vir</button>}
        <button className="btn primary sm" onClick={() => setModal(<ModalResultado c={c} />)}>{c.status === "concluida" ? "Reabrir" : "Registrar resultado"}</button>
        <button className="btn sm" onClick={() => setModal(<ModalNotas c={c} />)}>📝 Colar mensagem / anotar</button>
        {c.status !== "concluida" && <button className="btn sm" onClick={() => setModal(<ModalFinalizarCk c={c} />)}>✓ Finalizar atendimento</button>}
        <button className="btn ghost sm" style={{ color: "var(--danger)", marginLeft: "auto" }} onClick={() => setModal(<ConfirmaExcluir ids={[c.id]} rotulo={c.cliente + " (venda " + c.pedido + ")"} />)}>🗑 Excluir do checklist</button>
      </div>}
      <div style={{ marginTop: 14 }}><div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>📝 Mensagens enviadas e anotações</div><NotasCk c={c} /></div>
    </div>
  );
}

// Retorno do montador (aberto pelo call center): montador + atendente da montagem responsável
function TratSolicitacaoMedida({ c }: any) {
  const { R, st, executar: ex, abrirDetalhe } = useApp() as any;
  const t = c.tratativa || {};
  const [obs, setObs] = useState("");
  const pode = R.ehSupMedidas();
  const ordem = t.ordemMedida ? st.chamados.find((x: any) => x.id === t.ordemMedida) : null;
  const existente = !t.ordemMedida && c.pedido ? st.chamados.find((x: any) => x.tipo === "medidas" && x.pedido === c.pedido) : null;
  return (
    <div className="resp-box"><h4>📞 Solicitação de medidas (call center)</h4>
      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10 }}>Não é ordem de medida. O setor de Medidas trata; se precisar medir, encaminha para a fila de medidas. Depois <b>finaliza este ticket</b> (o call center vê a resposta).</div>
      {t.ordemMedida ? <RowSb k="Ordem de medida"><a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(t.ordemMedida); }}><b>{t.ordemMedida}</b></a>{ordem ? <span className="pill" style={{ marginLeft: 8 }}>📐 {ETAPA_MEDIDA[R.etapaMedida(ordem)] || "—"}{ordem.medidorId ? " · " + R.nomeUser(ordem.medidorId) : ""}</span> : null}</RowSb>
        : existente ? <RowSb k="Ordem de medida"><span>Já existe para esta venda: <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(existente.id); }}><b>{existente.id}</b></a> · {ETAPA_MEDIDA[R.etapaMedida(existente)] || "—"}</span></RowSb> : null}
      {pode && !t.ordemMedida && c.status !== "concluida" && <div style={{ marginTop: 10 }}>
        <div className="field"><label>Observação para a medição <span className="hint">(opcional)</span></label><input value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: cliente só pode à tarde" /></div>
        <button className="btn primary sm" style={{ marginTop: 8 }} onClick={() => ex(() => A.medidaSolicitacaoEncaminhar(c.id, obs), existente ? "Vinculado à ordem de medida " + existente.id : "Encaminhado para medir")}>📐 {existente ? "Vincular à ordem de medida existente" : "Encaminhar para medir"}</button>
      </div>}
    </div>
  );
}

function TratDesmontagem({ c }: any) {
  const { R, executar: ex } = useApp() as any;
  const t = c.tratativa || {};
  const pode = R.ehGestao() || R.mySetores().includes("supervisao");
  return (
    <div className="resp-box"><h4>🛋 Desmontagem de estofado</h4>
      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10 }}>Fluxo: a Salete encaminha para a <b>Tatiana (depósito)</b>, que aciona o <b>Valdir (estofador)</b>. Depois de enviada, a Salete finaliza.</div>
      <RowSb k="Situação">{t.estofadorEnviado ? <span className="badge" style={{ background: "var(--st-concluida)", color: "#fff" }}>✓ Solicitação enviada para o estofador</span> : <span className="badge b-urgente">Aguardando envio ao estofador</span>}</RowSb>
      {pode ? <div style={{ marginTop: 10 }}><button className={"btn sm" + (t.estofadorEnviado ? "" : " primary")} onClick={() => ex(() => A.alternarMarcacao(c.id, "estofadorEnviado"), "Atualizado")}>{t.estofadorEnviado ? "Desfazer “enviada ao estofador”" : "🛋 Solicitação enviada para o estofador"}</button></div>
        : <div className="hint" style={{ marginTop: 8 }}>A Salete (Supervisão) trata e finaliza esta solicitação.</div>}
    </div>
  );
}

function TratErroVenda({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const e = (c.tratativa || {}).erroVenda || {}; const t = c.tratativa || {};
  const pode = R.ehGestao() || R.mySetores().includes("supervisao");
  const [ed, setEd] = useState(false);
  const [v, setV] = useState(e.vendedorId || ""); const [co, setCo] = useState(e.comprado || ""); const [la, setLa] = useState(e.lancado || "");
  useEffect(() => { setV(e.vendedorId || ""); setCo(e.comprado || ""); setLa(e.lancado || ""); }, [c.id, JSON.stringify(e)]);
  const resp: any[] = e.respostas || [];
  return (
    <div className="resp-box"><h4>⚠️ Erro de venda</h4>
      <RowSb k="Vendedor">{e.vendedorId ? <b>{R.nomeUser(e.vendedorId)}</b> : <span style={{ color: "var(--danger)" }}>não informado</span>}</RowSb>
      <RowSb k="Cliente comprou">{e.comprado || "—"}</RowSb>
      <RowSb k="Foi lançado / enviado">{e.lancado || "—"}</RowSb>
      <RowSb k="Situação">{t.vendedorInformado ? <span className="badge" style={{ background: "var(--primary)", color: "#fff" }}>📣 Vendedor informado</span> : <span className="badge b-urgente">Vendedor ainda não informado</span>}{resp.length ? <span className="badge" style={{ background: "var(--st-concluida)", color: "#fff", marginLeft: 6 }}>💬 Vendedor respondeu</span> : null}</RowSb>
      {resp.length > 0 && <div style={{ marginTop: 8 }}>{resp.map((r: any, i: number) => <div key={i} style={{ padding: "8px 11px", background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 8, marginBottom: 6, fontSize: 13 }}><b>{R.nomeUser(e.vendedorId)}</b> <span className="hint">· {fmtDateTime(r.em)}</span><div>{r.texto}</div></div>)}</div>}
      {pode && <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className={"btn sm" + (t.vendedorInformado ? "" : " primary")} onClick={() => ex(() => A.alternarMarcacao(c.id, "vendedorInformado"), "Atualizado")}>{t.vendedorInformado ? "Desfazer “vendedor informado”" : "📣 Marcar: vendedor informado"}</button>
        <button className="btn ghost sm" onClick={() => setEd(x => !x)}>Corrigir dados</button>
      </div>}
      {pode && ed && <div className="grid" style={{ marginTop: 10 }}>
        <div className="field full"><label>Vendedor</label><select value={v} onChange={x => setV(x.target.value)}><option value="">Selecione…</option>{R.projetistas().map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></div>
        <div className="field full"><label>O que o cliente comprou</label><textarea value={co} onChange={x => setCo(x.target.value)} /></div>
        <div className="field full"><label>O que foi lançado / enviado</label><textarea value={la} onChange={x => setLa(x.target.value)} /></div>
        <div><button className="btn primary sm" onClick={async () => { if (!v) { toast("Selecione o vendedor"); return; } if (await ex(() => A.erroVendaDefinir(c.id, { vendedorId: v, comprado: co, lancado: la }), "Erro de venda atualizado")) setEd(false); }}>Salvar</button></div>
      </div>}
      <div className="hint" style={{ marginTop: 8 }}>O vendedor recebe no app (aba 🚨 Urgente) e registra a tratativa dele. A Salete acompanha e finaliza.</div>
    </div>
  );
}

function TratRetornoMontador({ c }: any) {
  const { R, st, executar: ex } = useApp() as any;
  const r = (c.tratativa || {}).retorno || {};
  const mAtual = r.montadorSaiu ? "saiu" : r.montadorId || "";
  const [m, setM] = useState(mAtual); const [at, setAt] = useState(r.atendenteId || ""); const [nomeSaiu, setNomeSaiu] = useState(r.montadorNome || "");
  useEffect(() => { setM(mAtual); setAt(r.atendenteId || ""); setNomeSaiu(r.montadorNome || ""); }, [c.id, mAtual, r.atendenteId, r.montadorNome]);
  const mont = (st.montadores || []).find((x: any) => x.id === (r.montadorId || m));
  const atendentes = st.usuarios.filter((u: any) => u.ativo && (u.setores || []).includes("montagem"));
  const podeMudar = R.ehGestao() || R.mySetores().includes("montagem") || R.mySetores().includes("callcenter") || R.mySetores().includes("supervisao");
  return (
    <div className="resp-box"><h4>🔧 Retorno do montador</h4>
      <RowSb k="Montador"><span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><b>{r.montadorSaiu ? "🚪 Montador saiu da loja" + (r.montadorNome ? " (" + r.montadorNome + ")" : "") : r.montadorId ? R.nomeMontador(r.montadorId) : "não informado"}</b>{mont && mont.telefone ? <BotaoWhats tel={mont.telefone} texto={"Olá, " + mont.nome.split(" ")[0] + "! Aqui é da Aliança Móveis, sobre o retorno na obra de " + c.cliente + (c.pedido ? " (venda " + c.pedido + ")" : "") + "."} /> : null}</span></RowSb>
      <RowSb k="Atendente da montagem">{r.atendenteId ? <b>{R.nomeUser(r.atendenteId)}</b> : <span style={{ color: "var(--danger)" }}>não definida</span>}{r.atendenteId === R.currentUserId ? <span className="badge b-urgente" style={{ marginLeft: 8 }}>com você</span> : null}</RowSb>
      {podeMudar && <div className="grid" style={{ marginTop: 8 }}>
        <div className="field"><label>Montador</label><select value={m} onChange={e => setM(e.target.value)}><option value="">Selecione…</option>{(st.montadores || []).filter((x: any) => x.ativo || x.id === m).map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}<option value="saiu">🚪 Montador saiu (não está mais na loja)</option></select>
          {m === "saiu" && <input style={{ marginTop: 6 }} value={nomeSaiu} onChange={e => setNomeSaiu(e.target.value)} placeholder="Nome do montador que saiu (se souber)" />}</div>
        <div className="field"><label>Atendente da montagem</label><select value={at} onChange={e => setAt(e.target.value)}><option value="">Selecione…</option>{atendentes.map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></div>
      </div>}
      {podeMudar && (m !== mAtual || at !== (r.atendenteId || "") || (m === "saiu" && nomeSaiu !== (r.montadorNome || ""))) && <div style={{ marginTop: 10 }}><button className="btn primary sm" onClick={() => ex(() => A.retornoMontadorDefinir(c.id, m === "saiu" ? { montadorSaiu: true, montadorNome: nomeSaiu.trim(), atendenteId: at } : { montadorId: m, atendenteId: at }), "Retorno atualizado")}>Salvar</button></div>}
    </div>
  );
}

// Pós-venda Projetados: Relato (fato, como foi contado) · Análise (tipo + responsabilidade) · Custo e solução · Encaminhar
function TratPosvenda({ c }: any) {
  const { R, st, executar: ex, toast, recarregar, abrirDetalhe } = useApp() as any;
  const p = c.posvenda || {};
  const venda = c.vinculadoA ? st.chamados.find((x: any) => x.id === c.vinculadoA) : null;
  const ini = () => ({
    categoria: p.categoria || "", responsabilidade: p.responsabilidade || "analise", montadorId: p.montadorId || "", medidorResp: p.medidorResp || "",
    checklistResp: p.checklistResp || "", projetistaChecklist: p.projetistaChecklist || "", situacao: p.situacao || "", ocorrido: p.ocorrido || "", solucao: p.solucao || "",
    custo: p.custo ? String(p.custo).replace(".", ",") : "", custoDesc: p.custoDesc || "", descontoMontador: p.descontoMontador ? String(p.descontoMontador).replace(".", ",") : "",
    prazo: p.prazo ? paraLocal(p.prazo) : "", desfecho: p.desfecho || "", paradoObra: !!p.paradoObra, descontoStatus: p.descontoStatus || "",
    reembolsoStatus: p.reembolsoStatus || "", reembolsoValor: p.reembolsoValor ? String(p.reembolsoValor).replace(".", ",") : "", reembolsoPagoEm: p.reembolsoPagoEm || "",
  });
  const [v, setV] = useState<any>(ini);
  useEffect(() => { setV(ini()); }, [c.id, JSON.stringify(p)]);
  const [encTipo, setEncTipo] = useState("vistoria");
  const [encTxt, setEncTxt] = useState("");
  const s = (k: string) => (e: any) => setV((x: any) => ({ ...x, [k]: e.target.value }));
  const montadores = (st.montadores || []).filter((m: any) => m.ativo || m.id === v.montadorId);
  const projs: string[] = cfgAgenda(st).projetistas || [];
  if (!R.podeVerPosvenda()) return <div className="resp-box"><h4>Pós-venda Projetados</h4><div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>A análise deste atendimento (responsabilidade, montador e custos) é vista só pelo Pós-venda e pela Gestão.</div></div>;
  const r = v.responsabilidade;
  const salvar = () => {
    if (r === "montador" && !v.montadorId) { toast("Informe o montador responsável"); return; }
    if (r === "medida" && !v.medidorResp) { toast("Informe quem fez a medição"); return; }
    if (r === "checklist" && !v.checklistResp) { toast("Informe quem fez o checklist"); return; }
    const desc = r === "montador" ? parseMoeda(v.descontoMontador) : 0;
    const rs = v.categoria === "dano_obra" ? v.reembolsoStatus : "";
    if (rs === "procedente" && !parseMoeda(v.reembolsoValor)) { toast("Informe o valor do reembolso ao cliente"); return; }
    if (v.desfecho === "reembolso_cliente" && rs !== "procedente") { toast("Para o desfecho “reembolso ao cliente”, marque o reembolso como procedente"); return; }
    ex(() => A.salvarPosvenda(c.id, { ...v, custo: parseMoeda(v.custo), descontoMontador: desc, descontoStatus: desc ? v.descontoStatus : "",
      prazo: v.prazo ? new Date(v.prazo).toISOString() : "", reembolsoStatus: rs,
      reembolsoValor: rs === "procedente" ? parseMoeda(v.reembolsoValor) : 0, reembolsoPagoEm: rs === "procedente" ? v.reembolsoPagoEm : "" }), "Análise salva");
  };
  const encaminhar = async () => {
    if (!encTxt.trim()) { toast("Descreva o que precisa ser feito"); return; }
    try { const novo = await A.posvendaEncaminhar(c.id, encTipo, encTxt.trim()); setEncTxt(""); await recarregar(); toast("Atendimento " + novo + " aberto"); }
    catch (e: any) { toast(e.message); }
  };
  const Sel = ({ k, label, req, children }: any) => <div className="field"><label>{label}{req && <span className="req-star"> *</span>}</label><select value={v[k]} onChange={s(k)}>{children}</select></div>;
  return (
    <>
      <div className="resp-box"><h4>1 · Relato do problema</h4>
        <RowSb k="Solicitação"><b>{p.origem === "montador" ? "🔧 " : "👤 "}{PV_ORIGEM[p.origem || "cliente"]}</b>{p.paradoObra && c.status !== "concluida" ? <span className="badge b-urgente" style={{ marginLeft: 8 }}>🚨 parado na obra</span> : null}</RowSb>
        {p.origem === "montador" && p.montadorId && (() => { const m = (st.montadores || []).find((x: any) => x.id === p.montadorId); return <RowSb k="Montador"><span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><b>{R.nomeMontador(p.montadorId)}</b>{m && m.regiao ? <span className="hint">· {m.regiao}</span> : null}{m && m.telefone ? <BotaoWhats tel={m.telefone} texto={"Olá, " + m.nome.split(" ")[0] + "! Aqui é do Pós-venda da Aliança Móveis, sobre a obra de " + c.cliente + (c.pedido ? " (venda " + c.pedido + ")" : "") + "."} /> : <span className="hint">sem telefone no cadastro</span>}</span></RowSb>; })()}
        {p.origem === "montador" && p.situacao && <RowSb k="Situação">{PV_SITUACAO[p.situacao] || p.situacao}</RowSb>}
        {p.projetistaChecklist && <RowSb k="Projetista do checklist">{p.projetistaChecklist}</RowSb>}
        {venda && <RowSb k="Venda ligada"><a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(venda.id); }}>{venda.cliente}</a>{venda.pedido ? " · nº " + venda.pedido : ""}{[venda.atendenteId && "vendedor " + R.nomeUser(venda.atendenteId), venda.consultorId && "consultor " + R.nomeUser(venda.consultorId), venda.medidorId && "medidor " + R.nomeUser(venda.medidorId)].filter(Boolean).map((x: any) => " · " + x).join("")}</RowSb>}
        {p.pecaAfetada && <RowSb k="Ambiente / peça">{p.pecaAfetada}</RowSb>}
        <RowSb k={p.origem === "montador" ? "O que o montador descreveu" : "Relato"}>{c.motivo}</RowSb>
        <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 6 }}>O relato fica como foi registrado na abertura. Fotos e vídeos do cliente: bloco “Comprovações / anexos”, abaixo.</div>
      </div>
      <div className="resp-box"><h4>2 · Análise {r !== "analise" ? <span className="badge b-concluida" style={{ marginLeft: 8 }}>{PV_RESP[r]}</span> : <span className="badge b-tratativa" style={{ marginLeft: 8 }}>em análise</span>}</h4>
        <div className="grid">
          <Sel k="categoria" label="Tipo de problema"><option value="">Selecione…</option>{Object.entries(PV_TIPOS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>
          <Sel k="responsabilidade" label="De quem é a responsabilidade">{Object.entries(PV_RESP).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>
          <Sel k="montadorId" label={r === "montador" ? "Montador responsável" : "Montador que montou"} req={r === "montador"}><option value="">Não informado</option>{montadores.map((m: any) => <option key={m.id} value={m.id}>{m.nome}{m.ativo ? "" : " (inativo)"}</option>)}</Sel>
          {(r === "medida" || v.medidorResp) && <Sel k="medidorResp" label="Quem fez a medição" req={r === "medida"}><option value="">Não informado</option>{R.medidores().map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</Sel>}
          <div className="field"><label>Projetista que fez o checklist</label><select value={projs.includes(v.projetistaChecklist) || !v.projetistaChecklist ? v.projetistaChecklist : "__x"} onChange={e => { const x = e.target.value; if (x === "__outro") { const n = prompt("Nome do projetista"); if (n && n.trim()) setV((y: any) => ({ ...y, projetistaChecklist: n.trim() })); return; } if (x !== "__x") setV((y: any) => ({ ...y, projetistaChecklist: x })); }}>
            <option value="">Não informado</option>{projs.map((n: string) => <option key={n} value={n}>{n}</option>)}{v.projetistaChecklist && !projs.includes(v.projetistaChecklist) && <option value="__x">{v.projetistaChecklist}</option>}<option value="__outro">＋ Outro (digitar)</option></select></div>
          {p.origem === "montador" && <Sel k="situacao" label="Situação do montador"><option value="">Não informada</option>{Object.entries(PV_SITUACAO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>}
          <Sel k="checklistResp" label="Quem fez o checklist (usuário do 360)" req={r === "checklist"}><option value="">Não informado</option>{R.responsaveisChecklist().map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</Sel>
          <div className="field"><label>Resolver até <span className="hint">(prazo que você define)</span></label><input type="datetime-local" value={v.prazo} onChange={s("prazo")} />{pvPrazo(c) === "vencido" && <span className="hint" style={{ color: "var(--danger)" }}>Prazo vencido — cobre ou redefina.</span>}</div>
          {(p.origem === "montador" || v.paradoObra) && <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer" }}><input type="checkbox" style={{ width: "auto" }} checked={!!v.paradoObra} onChange={e => setV((x: any) => ({ ...x, paradoObra: e.target.checked }))} /><span>🚨 Montador parado na obra</span></label>}
          <div className="field full"><label>O que foi constatado</label><textarea value={v.ocorrido} onChange={s("ocorrido")} placeholder="Depois de falar com o cliente/montador ou da vistoria: o que de fato aconteceu e por quê"></textarea></div>
        </div>
        {!montadores.length && <div className="hint" style={{ marginTop: 6 }}>Peça à Gestão para cadastrar os montadores (Cadastros → Montadores).</div>}
      </div>
      {(v.categoria === "dano_obra" || p.reembolsoStatus) && <div className="resp-box"><h4>Pedido de reembolso do cliente {v.reembolsoStatus && <span className={"badge " + (v.reembolsoStatus === "procedente" ? "b-concluida" : v.reembolsoStatus === "improcedente" ? "b-aberta" : "b-tratativa")} style={{ marginLeft: 8 }}>{PV_REEMB[v.reembolsoStatus]}</span>}</h4>
        <p style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "0 0 10px" }}>Dano no imóvel que o cliente atribui à montagem (ex.: cano furado). Confirme se é real (fotos, vistoria, conversa com o montador) antes de decidir. Se for culpa do montador, marque a responsabilidade “Montador” acima e lance o desconto abaixo.</p>
        <div className="grid">
          <Sel k="reembolsoStatus" label="Avaliação do pedido"><option value="">Cliente não pediu reembolso</option>{Object.entries(PV_REEMB).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>
          {v.reembolsoStatus === "procedente" && <div className="field"><label>Valor reembolsado ao cliente (R$) <span className="req-star">*</span></label><input inputMode="decimal" value={v.reembolsoValor} onChange={s("reembolsoValor")} placeholder="0,00" /></div>}
          {v.reembolsoStatus === "procedente" && <div className="field"><label>Pago ao cliente em</label><input type="date" value={v.reembolsoPagoEm} max={new Date().toISOString().slice(0, 10)} onChange={s("reembolsoPagoEm")} /><span className="hint">Deixe vazio enquanto não pagar — o atendimento só conclui depois do pagamento.</span></div>}
        </div>
      </div>}
      <div className="resp-box"><h4>3 · Custo e solução</h4>
        <div className="grid">
          <div className="field full"><label>Solução / o que será feito</label><textarea value={v.solucao} onChange={s("solucao")} placeholder="Ex.: troca da porta, retorno do montador, peça pedida à fábrica"></textarea></div>
          <div className="field"><label>Custo para a loja (R$)</label><input inputMode="decimal" value={v.custo} onChange={s("custo")} placeholder="0,00" /></div>
          <div className="field"><label>Do que é o custo</label><input value={v.custoDesc} onChange={s("custoDesc")} placeholder="Ex.: peça, frete, retorno do montador" /></div>
          {r === "montador" && <div className="field"><label>Desconto do montador (R$)</label><input inputMode="decimal" value={v.descontoMontador} onChange={s("descontoMontador")} placeholder="0,00" /><span className="hint">Vai para desconto do montador.</span></div>}
          {r === "montador" && parseMoeda(v.descontoMontador) > 0 && <Sel k="descontoStatus" label="Desconto do montador"><option value="a_descontar">A descontar</option><option value="descontado">Já descontado</option></Sel>}
          <Sel k="desfecho" label="Desfecho (obrigatório para concluir)"><option value="">Ainda em andamento</option>{Object.entries(PV_DESFECHO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>
        </div>
        <div style={{ marginTop: 12, display: "flex", gap: 9, flexWrap: "wrap", alignItems: "center" }}>
          <button className="btn primary sm" onClick={salvar}>Salvar análise</button>
          {p.atualizadoPor && <span style={{ fontSize: 12, color: "var(--ink-faint)" }}>Salvo em {fmtDateTime(p.atualizadoEm)}{p.custo ? " · custo " + fmtMoeda(p.custo) : ""}{p.descontoMontador ? " · desconto " + fmtMoeda(p.descontoMontador) : ""}</span>}
        </div>
      </div>
      <div className="resp-box"><h4>Encaminhar para outro setor</h4>
        <p style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "0 0 10px" }}>Abre um novo atendimento com os dados deste cliente, ligado a este. Você acompanha o andamento aqui na ficha, em “Atendimentos ligados a este”.</p>
        <div className="grid">
          <div className="field"><label>O que pedir</label><select value={encTipo} onChange={e => setEncTipo(e.target.value)}>{Object.entries(PV_ENCAMINHAR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="field full"><label>O que precisa ser feito</label><textarea value={encTxt} onChange={e => setEncTxt(e.target.value)} placeholder="Ex.: vistoria da porta do armário riscada; fotos anexadas no pós-venda"></textarea></div>
        </div>
        <div style={{ marginTop: 12 }}><button className="btn sm" onClick={encaminhar}>Abrir {R.tipoNome(encTipo).toLowerCase()}</button></div>
      </div>
    </>
  );
}

// ---------- ficha do cliente porta (entrou direto na loja): simples — quem é, quando chegou, vendedor, fotos e anotações ----------
function FichaPorta({ c }: { c: any }) {
  const { R, fecharDetalhe, executar: ex, toast } = useApp() as any;
  const [novo, setNovo] = useState(""); const [nota, setNota] = useState("");
  const trocar = R.podeEditarAgenda() && !c.venda;
  return (
    <div className="overlay on" id="overlay" onMouseDown={e => { if (e.target === e.currentTarget) fecharDetalhe(); }}>
      <div className="modal" id="modal">
        <div className="mh"><div><span className="tid">{c.id}</span> <span className="origem porta" style={{ marginLeft: 8 }}>🚪 Cliente porta</span>
          <div className="tsub" style={{ marginTop: 4 }}>{c.cliente}</div></div>
          <button className="x" id="fechar" onClick={fecharDetalhe}><span className="x-txt">Fechar </span>&times;</button></div>
        <div className="mb">
          <div className="ro-note" style={{ marginBottom: 12 }}>Entrou direto na loja — não é do marketing nem de consultor externo. Aparece na agenda da loja, para o vendedor que atendeu e para a Gestão.</div>
          <Row k="Cliente">{c.cliente}</Row>
          <Row k="Telefone">{c.telefone ? <span style={{ display: "flex", flexDirection: "column", gap: 6 }}>{(separarTelefones(c.telefone).length ? separarTelefones(c.telefone) : [c.telefone]).map(t => <span key={t} style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{t} <BotaoWhats tel={t} /></span>)}</span> : "—"}</Row>
          <Row k="Chegou na loja">{fmtDateTime(c.dataLoja)}</Row>
          <Row k="Vendedor que atendeu"><b>{c.atendenteId ? R.nomeUser(c.atendenteId) : "—"}</b></Row>
          {c.produto && <Row k="Ambientes">{c.produto}</Row>}
          <Row k="Atendimento">{R.atendendoAgora(c) ? "🟢 Em atendimento desde " + fmtDateTime(c.tratativa.emAtendimento) : R.podeIniciarAtend(c) ? <button className="btn sm" onClick={() => ex(() => A.iniciarAtendimento(c.id), "Atendimento iniciado")}>▶️ Iniciar atendimento</button> : "—"}</Row>
          {c.motivo && <Row k="Observação">{c.motivo}</Row>}
          <Row k="Registrado por">{c.solicitante} · {fmtDateTime(c.criadoEm)}</Row>
          {c.venda && <Row k="Venda">{c.venda.numero} <SeloVenda c={c} /></Row>}
          {trocar && <div className="resp-box"><h4>Trocar o vendedor</h4><div className="inline-2">
            <div className="field"><SelVendedor value={novo} onChange={setNovo} quando={c.dataLoja} c={c} placeholder="Novo vendedor…" /></div>
            <button className="btn sm" onClick={async () => { if (!novo) { toast("Selecione o vendedor"); return; } if (novo === c.atendenteId) { toast("Esse já é o vendedor"); return; }
              if (!confirm("Trocar o vendedor para " + R.nomeUser(novo) + "?")) return; if (await ex(() => A.trocarVendedor(c.id, novo), "Vendedor alterado")) setNovo(""); }}>Trocar</button></div></div>}
          <Anexos c={c} editavel={R.podeAnexar(c)} />
          {/* quem acabou de anexar as fotos da medição finaliza aqui mesmo, sem ter que subir a tela de novo */}
          {c.tipo === "medidas" && R.etapaMedida(c) === "agendada" && (R.ehSupMedidas() || (!!c.medidorId && c.medidorId === R.currentUserId)) &&
            <div className="resp-box" style={{ borderColor: "var(--st-concluida)" }}><h4>Terminou a medição?</h4>
              <FinalizarMedida c={c} med="" obs="" /></div>}
          {R.podeTratar(c) && <div className="resp-box"><h4>Anotação</h4><div className="inline-2">
            <div className="field"><input value={nota} onChange={e => setNota(e.target.value)} placeholder="Ex.: cliente volta sábado com a planta" /></div>
            <button className="btn sm" onClick={async () => { if (!nota.trim()) { toast("Escreva a anotação"); return; } if (await ex(() => A.adicionarNota(c.id, nota.trim()), "Anotação registrada")) setNota(""); }}>Salvar</button></div></div>}
          <div className="hist"><h4>Histórico</h4>{c.historico.slice().reverse().map((x: any, i: number) => <div className="h" key={i}><b>{fmtDateTime(x.quando)}</b> · {x.quem} — {x.texto}</div>)}</div>
        </div>
      </div>
    </div>
  );
}

// Solicitação Fábrica: cobrança separada em dois quadros — REPRESENTANTE da fábrica (cobrar prazo) × CLIENTE (dar retorno)
function CobrancaFabrica({ c }: any) {
  const { R, executar: ex } = useApp();
  const rep = R.getRep(c), fab = R.getFab(c), link = R.waLink(c);
  const pode = R.podeTratar(c) || R.podeAcompanhar(c);
  const eu = R.nomeUser(R.currentUserId);
  const tels = separarTelefones(c.telefone);
  const cobrados = (c.historico || []).filter((h: any) => /^📣 Cobrou o representante/.test(h.texto || ""));
  const ult = cobrados.length ? cobrados[cobrados.length - 1] : null;
  const registrar = () => { if (pode) ex(() => A.adicionarNota(c.id, "📣 Cobrou o representante" + (rep ? " " + rep.nome : "") + (fab ? " (" + fab.nome + ")" : "") + " pelo WhatsApp"), "Cobrança registrada no histórico"); };
  const caixa = (cor: string): any => ({ flex: "1 1 260px", border: "2px solid " + cor, borderRadius: 12, padding: "10px 12px", background: "var(--surface)" });
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "12px 0" }}>
      <div style={caixa("#b8802a")}>
        <div style={{ fontWeight: 800, color: "#b8802a", marginBottom: 4 }}>🏭 REPRESENTANTE DA FÁBRICA — cobrar o prazo</div>
        <div style={{ fontSize: 13.5 }}><b>{rep ? rep.nome : "Sem representante cadastrado"}</b>{fab ? " · " + fab.nome : ""}</div>
        <div style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 8 }}>{rep && rep.whats ? "WhatsApp " + rep.whats : rep ? "Representante sem WhatsApp cadastrado" : "Defina a fábrica / cadastre o representante em Fábricas"}</div>
        {link ? <a className="btn" href={link} target="_blank" rel="noopener" onClick={registrar}
            style={{ background: "#b8802a", borderColor: "#b8802a", color: "#fff", fontWeight: 700, textDecoration: "none" }}>📣 Cobrar representante no WhatsApp</a>
          : <span className="hint">Sem WhatsApp do representante para cobrar.</span>}
        {ult && <div className="hint" style={{ marginTop: 6 }}>Última cobrança: {fmtDateTime(ult.quando)} · {ult.quem} ({cobrados.length}x)</div>}
      </div>
      <div style={caixa("#25a244")}>
        <div style={{ fontWeight: 800, color: "#1b7f35", marginBottom: 4 }}>👤 CLIENTE — dar retorno ao cliente</div>
        <div style={{ fontSize: 13.5, marginBottom: 8 }}><b>{c.cliente}</b></div>
        {tels.length ? <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{tels.map((t: string) => <span key={t} style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><b>{t}</b><BotaoWhats tel={t} texto={msgWhatsCliente(c, eu ? eu.split(" ")[0] : "")} rotulo="WhatsApp do cliente" /></span>)}</div>
          : <span className="hint">Cliente sem telefone cadastrado.</span>}
      </div>
    </div>
  );
}

const FALTANDO_PADRAO = ["Fotos de todas as paredes do ambiente", "Medidas de largura das paredes", "Medida do pé-direito", "Vãos de portas e janelas",
  "Pontos de água e esgoto (posição e altura)", "Tomadas e interruptores (posição e altura)", "Ponto de gás", "Vigas, colunas, rodapés e sancas",
  "Esquadro / prumo das paredes", "Croqui / planta da medição", "Confirmação dos ambientes com o cliente"];
/** a supervisora devolve a medida marcando o que está faltando — quem mede recebe como "Confirmação de medida" com essa lista */
function DevolverMedida({ c }: { c: any }) {
  const { executar: ex, toast } = useApp() as any;
  const [sel, setSel] = useState<string[]>([]); const [outro, setOutro] = useState(""); const [mot, setMot] = useState("");
  const itens = [...sel, ...(outro.trim() ? [outro.trim()] : [])];
  return <div className="resp-box" style={{ marginTop: 12, borderColor: "#2F86CC" }}><h4>↩️ Devolver — o que está faltando nas medidas</h4>
    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 8 }}>Volta para quem mediu como <b>🔵 Confirmação de medida</b>, com esta lista para ele completar.</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: "2px 12px" }}>
      {FALTANDO_PADRAO.map(t => <label key={t} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={sel.includes(t)} onChange={e => setSel(x => e.target.checked ? [...x, t] : x.filter(y => y !== t))} /> {t}</label>)}</div>
    <div className="inline-2" style={{ marginTop: 8 }}><div className="field"><input value={outro} onChange={e => setOutro(e.target.value)} placeholder="Outro item que está faltando (opcional)" /></div>
      <div className="field"><input value={mot} onChange={e => setMot(e.target.value)} placeholder="Observação para quem vai medir (opcional)" /></div></div>
    <button className="btn sm" style={{ marginTop: 6, background: "#2F86CC", color: "#fff", borderColor: "#2F86CC" }} onClick={() => {
      if (!itens.length && mot.trim().length < 3) { toast("Marque o que está faltando ou escreva a observação"); return; }
      ex(() => A.medidaDevolver(c.id, itens, mot.trim()), "Medida devolvida com a lista do que falta"); }}>↩️ Devolver ({itens.length} item{itens.length === 1 ? "" : "s"})</button>
  </div>;
}

/** situação da montagem na ficha da solicitação; quem agenda montagem abre a ficha da O.S. dali mesmo para agendar */
function SituacaoMontagemComFicha({ c }: { c: any }) {
  const { R } = useApp() as any;
  const [os, setOs] = useState<number | null>(null);
  const [v, setV] = useState(0);
  const pode = R.temAcesso?.("montagem_360") || R.temAcesso?.("montagem_equipe") || R.mySetores?.().includes("montagem");
  return <>
    {pode && c.tipo === "vistoria" && <AvulsoDoChamado c={c} />}
    <SituacaoMontagem key={v} pedido={c.pedido} telefone={c.telefone} chamadoId={c.id} tipo={c.tipo} chamado={c} abrirOS={pode ? setOs : undefined} />
    {os !== null && <FichaOS os={os} fechar={() => { setOs(null); setV(x => x + 1); }} mudou={() => setV(x => x + 1)} />}
  </>;
}

// 30/12/2026: cancelar o ticket da medida (cliente desistiu / venda cancelada) — sai das filas e da agenda do medidor
function CancelarMedida({ id }: { id: string }) {
  const { executar: ex } = useApp() as any;
  const [abre, setAbre] = useState(false); const [mot, setMot] = useState("");
  if (!abre) return <div style={{ marginTop: 12 }}><button className="btn sm ghost" style={{ color: "var(--danger)" }} onClick={() => setAbre(true)}>🚫 Cancelar ticket da medida</button></div>;
  return <div className="resp-box" style={{ marginTop: 12 }}><h4>🚫 Cancelar ticket da medida</h4>
    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 8 }}>Use quando o cliente desistiu ou a venda foi cancelada. A medida sai das filas e da agenda do medidor; o histórico fica guardado.</div>
    <div className="inline-2"><div className="field"><input value={mot} onChange={e => setMot(e.target.value)} placeholder="Motivo (ex.: cliente cancelou a compra)" /></div>
      <button className="btn sm danger" disabled={mot.trim().length < 4} onClick={() => { if (confirm("Cancelar esta medida?")) ex(() => sb.rpc("medida_cancelar", { p_id: id, p_motivo: mot.trim() }).then(({ error }) => { if (error) throw error; }), "Medida cancelada"); }}>Cancelar ticket</button>
      <button className="btn sm ghost" onClick={() => setAbre(false)}>Voltar</button></div></div>;
}
