// Call center × montagem: pelo pedido (ou telefone), a O.S. de montagem e onde ela está — em destaque para a operadora.
// Sem O.S.: o pedido ainda não consta como entregue (a montagem só é agendada depois da entrega).
import { useEffect, useState } from "react";
import { A } from "../lib/acoes";
import { FotoViewer } from "./Fotos";
import { useApp } from "../estado";

/** pede ao Exact (pelo 360) e espera a resposta — laudo, fotos da análise ou arquivos da venda */
async function buscar(os: number, tipo: "laudo" | "fotos" | "arquivos", voltas = 1): Promise<any> {
  let ultimo: any = null;
  for (let v = 0; v < voltas; v++) {
    const req = await A.mtCcPedir(os, tipo);
    let r: any = null;
    for (let i = 0; i < 70 && !r; i++) { await new Promise(s => setTimeout(s, 1500)); r = await A.mtCcResultado(req); }
    if (!r) return ultimo || { erro: "O Exact demorou demais. Tente de novo." };
    if (r.erro) return ultimo || r;
    ultimo = r;
    if (!Number(r.faltam)) break;
  }
  return ultimo;
}
const MOTIVO: Record<string, string> = { TRANSPORT: "Avaria no transporte", MANUFACTURING: "Defeito de fábrica", FACTORY: "Defeito de fábrica", ASSEMBLY: "Problema na montagem", CLIENT: "Pedido do cliente", OTHER: "Outro" };
const PEDIDO: Record<string, string> = { APPROVED: "aprovado", PENDING: "aguardando aprovação", REJECTED: "recusado", FINISHED: "concluído" };
const ehPdf = (x: any) => /pdf/i.test(x?.mime || "") || /\.pdf($|\?)/i.test(x?.url || x?.nome || "");

function Galeria({ itens }: { itens: { url: string; nome?: string; mime?: string }[] }) {
  const [ver, setVer] = useState<number | null>(null);
  const imgs = itens.filter(x => !ehPdf(x) && !/video/.test(x.mime || "")), pdfs = itens.filter(ehPdf), vids = itens.filter(x => /video/.test(x.mime || ""));
  if (!itens.length) return <div style={{ color: "#6b7280", fontSize: 13 }}>Nada aqui.</div>;
  return <div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {imgs.map((x, i) => <button key={i} type="button" onClick={() => setVer(i)} title={x.nome} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in", textAlign: "left" }}>
        <img src={x.url} alt="" loading="lazy" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 8, border: "1px solid #ddd", display: "block" }} />
        {x.nome && <div style={{ fontSize: 10.5, width: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#6b7280" }}>{x.nome}</div>}</button>)}
      {vids.map((x, i) => <video key={"v" + i} src={x.url} controls preload="none" style={{ width: 200, height: 110, borderRadius: 8, background: "#000" }} />)}
    </div>
    {pdfs.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
      {pdfs.map((x, i) => <a key={i} href={x.url} target="_blank" rel="noreferrer" style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid #006A3E", color: "#006A3E", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>📄 {x.nome || "PDF"}</a>)}
    </div>}
    {ver !== null && <FotoViewer fotos={imgs.map(x => ({ url: x.url, nome: x.nome }))} inicio={ver} onFechar={() => setVer(null)} />}
  </div>;
}

/** os três botões dentro da O.S.: laudo, fotos da montagem, fotos da venda — cada um carrega só quando abre */
function MaisDaOS({ o }: { o: any }) {
  const [aba, setAba] = useState<"" | "laudo" | "montagem" | "venda">("");
  const [laudo, setLaudo] = useState<any>(null);
  const [fm, setFm] = useState<any>(null);
  const [fv, setFv] = useState<any>(null);
  const abrir = async (a: "laudo" | "montagem" | "venda") => {
    setAba(x => x === a ? "" : a);
    if (a === "laudo" && !laudo) { setLaudo({ carregando: true }); setLaudo(await buscar(o.os, "laudo").catch((e: any) => ({ erro: e.message }))); }
    if (a === "montagem" && !fm) { setFm({ carregando: true });
      const [anexos, an] = await Promise.all([A.mtCcAnexos(o.os).catch(() => []), buscar(o.os, "fotos").catch(() => ({ fotos: [] }))]);
      setFm({ itens: [...(an?.fotos || []).map((x: any) => ({ url: x.url, mime: x.mime, nome: (x.cat || "") + (x.produto ? " · " + x.produto : "") })),
        ...(anexos || []).map((x: any) => ({ url: x.url, mime: x.mime, nome: "Anexo · " + (x.nome || "") }))], erro: an?.erro }); }
    if (a === "venda" && !fv) { setFv({ carregando: true }); const r = await buscar(o.os, "arquivos", 4).catch((e: any) => ({ erro: e.message }));
      setFv({ erro: r?.erro, itens: [...(r?.imagens || []).map((x: any) => ({ url: x.url, nome: x.nome, mime: x.mime })), ...(r?.outros || []).filter((x: any) => x.mime === "application/pdf").map((x: any) => ({ url: x.url, nome: x.nome, mime: x.mime }))] }); }
  };
  const bt = (k: "laudo" | "montagem" | "venda", t: string) => <button type="button" onClick={() => abrir(k)} style={{ padding: "6px 12px", borderRadius: 999, fontWeight: 800, fontSize: 13, cursor: "pointer",
    border: "1.5px solid #006A3E", background: aba === k ? "#006A3E" : "#fff", color: aba === k ? "#fff" : "#006A3E" }}>{t}</button>;
  const carregando = <div style={{ color: "#6b7280", fontSize: 13 }}>Buscando no Exact…</div>;
  return <div style={{ marginTop: 10 }}>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {o.temLaudo && bt("laudo", "📋 Laudo / assistência")}
      {bt("montagem", "📷 Fotos da montagem" + (o.anexos ? " (" + o.anexos + "+)" : ""))}
      {o.temVenda && bt("venda", "🖼 Fotos da venda / projeto")}
    </div>
    {aba && <div style={{ marginTop: 8, padding: "8px 10px", border: "1px solid #e5e7eb", borderRadius: 10, background: "#F1F8F4" }}>
      {aba === "laudo" && (!laudo || laudo.carregando ? carregando : laudo.erro ? <div style={{ color: "#9b1c1c" }}>{laudo.erro}</div> : <div style={{ fontSize: 13.5 }}>
        {laudo.idAssistTec && <div><b>Assistência técnica nº {laudo.idAssistTec}</b>{laudo.motivo ? " · " + (MOTIVO[laudo.motivo] || laudo.motivo) : ""}</div>}
        {laudo.cancelamento && <div style={{ marginTop: 4 }}>📝 <b>Montador relatou:</b> {laudo.cancelamento}</div>}
        {laudo.prioridade && <div style={{ marginTop: 4 }}>🔺 <b>Prioridade:</b> {laudo.prioridade}</div>}
        {(laudo.pecas || []).length > 0 && <div style={{ marginTop: 6 }}><b>Peças do laudo</b>
          {(laudo.pecas || []).map((p: any, i: number) => <div key={i} style={{ borderTop: "1px solid #eee", padding: "4px 0" }}>• <b>{p.nome}</b>{p.ref ? <span style={{ color: "#6b7280" }}> · ref. {p.ref}</span> : null}
            {(p.descricao || p.defeito) && <div style={{ whiteSpace: "pre-wrap", color: "#374151", marginLeft: 10 }}>{p.defeito || p.descricao}</div>}</div>)}</div>}
        {(laudo.pedidos || []).length > 0 && <div style={{ marginTop: 6 }}><b>Pedidos de peça / vistoria</b>
          {(laudo.pedidos || []).map((p: any, i: number) => <div key={i} style={{ borderTop: "1px solid #eee", padding: "4px 0" }}>
            {p.criado ? new Date(p.criado).toLocaleDateString("pt-BR") : ""} · <b>{PEDIDO[p.status] || p.status}</b>
            {(p.itens || []).map((x: any, j: number) => <div key={j} style={{ marginLeft: 10 }}>– {x.produto}{x.qtd ? " (" + x.qtd + ")" : ""}{x.obs ? ": " + x.obs : ""}</div>)}</div>)}</div>}
        {(laudo.comentarios || []).length > 0 && <div style={{ marginTop: 6 }}><b>Comentários</b>
          {(laudo.comentarios || []).map((c: any, i: number) => <div key={i} style={{ borderTop: "1px solid #eee", padding: "4px 0" }}>{c.em ? new Date(c.em).toLocaleDateString("pt-BR") + " · " : ""}{c.texto}</div>)}</div>}
        {!laudo.idAssistTec && !laudo.cancelamento && !(laudo.pecas || []).length && !(laudo.pedidos || []).length && !(laudo.comentarios || []).length && <div style={{ color: "#6b7280" }}>Sem laudo registrado nesta O.S.</div>}
      </div>)}
      {aba === "montagem" && (!fm || fm.carregando ? carregando : <><Galeria itens={fm.itens || []} />{fm.erro && !(fm.itens || []).length ? <div style={{ color: "#9b1c1c", fontSize: 12 }}>{fm.erro}</div> : null}</>)}
      {aba === "venda" && (!fv || fv.carregando ? <div style={{ color: "#6b7280", fontSize: 13 }}>Buscando as fotos e o desenho da venda… na primeira vez demora um pouco.</div>
        : fv.erro && !(fv.itens || []).length ? <div style={{ color: "#9b1c1c" }}>{fv.erro}</div> : <Galeria itens={fv.itens || []} />)}
    </div>}
  </div>;
}

/** motivos da solicitação em que a operadora vê a situação da montagem do pedido */
export const TIPOS_COM_MONTAGEM = ["montagem", "retorno_montador", "horario_montagem", "assistencia", "previsao_assistencia"];
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const quando = (iso: string) => { const d = new Date(iso); return `${DIA[d.getDay()]} ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`; };
/** rótulo curto do tipo de ticket, para a caixa "já tem ticket aberto" */
const ROTULO: Record<string, string> = {
  montagem: "Montagem", retorno_montador: "Retorno do montador", assistencia: "Assistência", vistoria: "Vistoria",
  checklist: "Checklist", medidas: "Medidas", posvenda: "Pós-venda", prazo_fabrica: "Prazo da fábrica",
  entrega: "Entrega", agendamento_entrega: "Agendamento de entrega", horario_montagem: "Horário da montagem",
  porta: "Porta", atualizacao_endereco: "Atualização de endereço", previsao_assistencia: "Previsão da assistência",
  visita_consultor: "Visita do consultor", agendamento_loja: "Agendamento na loja", outros: "Outros",
};

const SIT: Record<string, { ic: string; cor: string; bg: string; t: string }> = {
  agendada: { ic: "📅", cor: "#14632f", bg: "#e3f5e9", t: "Montagem AGENDADA" },
  pendente: { ic: "⏳", cor: "#9a5b00", bg: "#fff3dc", t: "PENDENTE DE AGENDAMENTO" },
  indisponivel: { ic: "🚫", cor: "#9a5b00", bg: "#fff3dc", t: "Pendente — cliente marcado como INDISPONÍVEL" },
  montada: { ic: "✅", cor: "#14632f", bg: "#e3f5e9", t: "Montagem JÁ REALIZADA (em análise / pagamento)" },
  finalizada: { ic: "✅", cor: "#14632f", bg: "#e3f5e9", t: "Montagem FINALIZADA" },
  encerrada: { ic: "✅", cor: "#486356", bg: "#F1F8F4", t: "O.S. encerrada no quadro da montagem" },
  peca: { ic: "🛠", cor: "#7a3e00", bg: "#ffe9d6", t: "AGUARDANDO PEÇA / ASSISTÊNCIA TÉCNICA" },
  rejeitada: { ic: "↩️", cor: "#9b1c1c", bg: "#fde8e8", t: "Montagem REJEITADA na análise — volta para agendar" },
};

const dataBR = (d: string) => d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : "";
const hojeISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

/** 📦 Montagem pedida antes de o produto chegar: em vez de "pendente/atrasado", fica AGUARDANDO ENTREGA até a data.
 *  Quando a O.S. entra na montagem (depois da entrega), este bloco some e aparece a O.S. para agendar. */
export function EntregaPendente({ c, compacto }: { c: any; compacto?: boolean }) {
  const ag = c?.tratativa?.aguardaEntrega;
  const [ed, setEd] = useState(!ag);
  const [dt, setDt] = useState<string>(ag?.previsao || "");
  const [obs, setObs] = useState<string>(ag?.obs || "");
  const [indo, setIndo] = useState(false);
  const [msg, setMsg] = useState("");
  const { recarregar, toast } = (useApp() as any) || {};
  const salvar = async (limpar = false) => {
    if (!limpar && !dt) { setMsg("Informe a data prevista da entrega"); return; }
    setIndo(true); setMsg("");
    try { await A.ccAguardaEntrega(c.id, limpar ? null : dt, obs); toast?.(limpar ? "Voltou para a fila normal" : "📦 Aguardando entrega em " + dataBR(dt)); setEd(false); await recarregar?.(); }
    catch (e: any) { setMsg(e.message || "Não consegui salvar"); }
    finally { setIndo(false); }
  };
  const passou = ag?.previsao && ag.previsao < hojeISO();
  const cor = ag && !passou ? "#155C9C" : "#9a5b00", bg = ag && !passou ? "#E4F1FD" : "#fff3dc";
  return <div style={{ border: "2px solid " + cor, background: bg, color: cor, borderRadius: 12, padding: compacto ? "8px 10px" : "10px 14px", marginBottom: 8 }}>
    {ag && !ed ? <>
      <div style={{ fontSize: 17, fontWeight: 900 }}>📦 {passou ? "ENTREGA ERA PARA " + dataBR(ag.previsao) + " — AINDA SEM O.S." : "AGUARDANDO ENTREGA · prevista " + dataBR(ag.previsao)}</div>
      <div style={{ fontSize: 13.5, marginTop: 4, color: "#1f2937" }}>
        {passou ? "A data passou e a O.S. ainda não entrou na montagem. Confirme com a expedição/cliente se a entrega foi feita e atualize a data."
          : "A montagem só é agendada depois da entrega. Até lá este chamado não conta como atrasado; quando a O.S. entrar na montagem, ela aparece aqui para agendar."}
        {ag.obs ? <div style={{ marginTop: 3 }}>📝 {ag.obs}</div> : null}
        <div style={{ fontSize: 12, opacity: .75, marginTop: 3 }}>Registrado por {ag.por || "—"}</div>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn sm" onClick={() => setEd(true)}>✏️ Mudar a data</button>
        <button type="button" className="btn ghost sm" disabled={indo} onClick={() => salvar(true)}>Já foi entregue / retirar</button>
      </div>
    </> : <>
      <div style={{ fontSize: 15.5, fontWeight: 900 }}>📦 O produto ainda não foi entregue?</div>
      <div style={{ fontSize: 13, marginTop: 3, color: "#1f2937" }}>Informe a data prevista da entrega. O chamado sai de atrasado/urgente e fica <b>aguardando entrega</b> — a montagem é agendada quando a O.S. entrar, depois da entrega.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input type="date" value={dt} min={hojeISO()} onChange={e => setDt(e.target.value)} style={{ maxWidth: 170 }} />
        <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Obs. (ex.: cliente quer montar 15 ou 16/12)" style={{ flex: "1 1 220px" }} />
        <button type="button" className="btn primary sm" disabled={indo} onClick={() => salvar()}>{indo ? "Salvando…" : "📦 Aguardar entrega"}</button>
        {ag && <button type="button" className="btn ghost sm" onClick={() => setEd(false)}>cancelar</button>}
      </div>
      {msg && <div style={{ color: "#9b1c1c", fontSize: 12.5, marginTop: 5 }}>{msg}</div>}
    </>}
  </div>;
}

// o que o 360 já fez com o cliente (WhatsApp da montagem) — vale mais que o "pendente" do Exact
const CONTATO: Record<string, { ic: string; t: string; cor: string; bg: string }> = {
  aguardando: { ic: "📨", t: "DATA ENVIADA AO CLIENTE — AGUARDANDO RESPOSTA", cor: "#1d4ed8", bg: "#eff6ff" },
  manual: { ic: "💬", t: "CLIENTE RESPONDEU — SETOR VAI CONFIRMAR", cor: "#b91c1c", bg: "#fef2f2" },
  outra_data: { ic: "🔁", t: "CLIENTE PEDIU OUTRA DATA — SETOR VAI REMARCAR", cor: "#b45309", bg: "#fffbeb" },
  sem_resposta: { ic: "📵", t: "DATA ENVIADA, CLIENTE NÃO RESPONDEU — VOLTOU PARA AGENDAR", cor: "#6b7280", bg: "#f3f4f6" },
  ligar: { ic: "📞", t: "CLIENTE NÃO RESPONDE — SETOR VAI LIGAR", cor: "#7c3aed", bg: "#f5f3ff" },
  em_obra: { ic: "🏗", t: "EM OBRA / AGUARDANDO O CLIENTE LIBERAR", cor: "#92400e", bg: "#fffbeb" },
  cancelado: { ic: "🚫", t: "CLIENTE DISSE QUE NÃO PRECISA DE MONTAGEM", cor: "#486356", bg: "#F1F8F4" } };
const dh = (s?: string) => s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const dd = (s?: string) => s ? String(s).slice(8, 10) + "/" + String(s).slice(5, 7) : "";
function ContatoTexto({ ct }: { ct: any }) {
  const data = ct.dias?.[0] ? dd(ct.dias[0]) + (ct.dias.length > 1 ? " a " + dd(ct.dias[ct.dias.length - 1]) : "") + (ct.hora ? " às " + ct.hora : "") + (ct.montador ? " com " + ct.montador : "") : "";
  return <div style={{ fontSize: 14, marginTop: 4, padding: "6px 8px", background: "#fff", borderRadius: 8, color: "#1f2937" }}>
    {ct.enviadoEm && <div>📲 Mensagem de data enviada pelo WhatsApp em <b>{dh(ct.enviadoEm)}</b>{ct.por ? " por " + ct.por : ""}{ct.tentativas > 1 ? " · " + ct.tentativas + "ª tentativa" : ""}{ct.kommo === "falhou" ? " — ❌ não saiu" : ""}</div>}
    {data && <div>📅 Data {ct.etapa === "agendado" ? "confirmada" : "oferecida"}: <b>{data}</b></div>}
    {ct.etapa === "aguardando" && ct.prazo && <div>⏳ Se não responder até {dh(ct.prazo)}, a data é liberada e volta para agendar.</div>}
    {ct.resposta && <div>💬 Cliente respondeu{ct.respostaEm ? " em " + dh(ct.respostaEm) : ""}: “{ct.resposta}”</div>}
    {ct.etapa === "em_obra" && <div>🏗 {ct.obraMotivo || "em obra"}{ct.obraAte ? " · retomar em " + dd(ct.obraAte) : ""}</div>}
  </div>;
}

export default function SituacaoMontagem({ pedido, telefone, compacto, abrirOS, chamadoId, tipo, chamado }: { pedido?: string; telefone?: string; compacto?: boolean; abrirOS?: (os: number) => void; chamadoId?: string;
  /** motivo do chamado: retorno do montador / assistência sem O.S. é montagem ANTIGA, não "pedido não entregue" */
  tipo?: string; chamado?: any }) {
  const [s, setS] = useState<any>(undefined);
  const [aberta, setAberta] = useState<Record<number, boolean>>({});
  // Quando a busca principal não acha O.S., ainda pode haver montagem JÁ FEITA: o espelho de
  // O.S. não guarda as finalizadas, e a tela dizia "não consta como entregue" para pedido com
  // móvel montado. Medido em 07/12: 12 dos 70 chamados nessa situação já estavam montados.
  const [feita, setFeita] = useState<any>(null);
  useEffect(() => {
    const p = String(pedido || "").replace(/\D/g, ""), t = String(telefone || "").replace(/\D/g, "");
    if (p.length < 5 && t.length < 8) { setS(undefined); return; }
    setS(null); setFeita(null);
    const h = setTimeout(() => A.mtSituacaoPedido(pedido || "", telefone || "").then(r => setS(r || undefined)).catch(() => setS(undefined)), 400);
    return () => clearTimeout(h);
  }, [pedido, telefone]);
  useEffect(() => {
    if (!s || (s.os || []).length) return;
    let vivo = true;
    A.mtOQueTem(pedido || "", telefone || "", chamadoId)
      .then((r: any) => { if (vivo) setFeita(r && r.achou ? r : null); }).catch(() => { /* sem fallback, segue o aviso padrão */ });
    return () => { vivo = false; };
  }, [s, pedido, telefone]);
  if (s === undefined) return null;
  const box = (cor: string, bg: string, filhos: any, k?: any, onClick?: () => void) => <div key={k} onClick={onClick} title={onClick ? "Clique para ver os produtos" : undefined} style={{ cursor: onClick ? "pointer" : undefined, border: "2px solid " + cor, background: bg, color: cor, borderRadius: 12, padding: compacto ? "8px 10px" : "10px 14px", marginBottom: 8 }}>{filhos}</div>;
  if (s === null) return <div className="hint" style={{ margin: "6px 0" }}>Consultando a montagem deste pedido…</div>;
  const l: any[] = s.os || [];
  return <div style={{ margin: "8px 0 12px" }}>
    <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 4 }}>🔧 Situação na montagem {s.porTelefone ? "· achada pelo telefone (confira o cliente)" : ""}</div>
    {!l.length && feita && (feita.montagensFeitas || []).length ? box("#14532d", "#dcfce7", <>
      <div style={{ fontSize: 17, fontWeight: 900 }}>✅ MONTAGEM JÁ REALIZADA</div>
      {(feita.montagensFeitas || []).map((m: any) => <div key={m.os} style={{ fontSize: 14.5, marginTop: 4 }}>
        {m.quando}{m.montador ? " · montador " + m.montador : ""} · O.S. {m.os}{m.tipo && m.tipo !== "normal" ? " · " + m.tipo : ""}{m.porTelefone ? " · achada pelo telefone (confira o cliente)" : ""}
      </div>)}
      <div style={{ fontSize: 13, marginTop: 5, color: "#14532d" }}>
        A O.S. não aparece mais na fila da montagem porque já foi finalizada. Se o cliente está reclamando de algo, o caminho é abrir uma assistência.
      </div>
    </>) : !l.length && tipo && tipo !== "montagem" ? box("#486356", "#F1F8F4", <>
      <div style={{ fontSize: 16, fontWeight: 900 }}>🔧 Montagem antiga — não está no espelho do Exact no 360</div>
      <div style={{ fontSize: 13.5, marginTop: 4 }}>O 360 só enxerga as O.S. do Exact importadas a partir de out/2026{s.pedido ? " e o pedido " + s.pedido + " não tem O.S. nesse período" : ""}. Para {tipo === "retorno_montador" ? "o retorno do montador" : "este atendimento"} o pedido já foi entregue e montado — a montagem abre a O.S. de vistoria/assistência no Exact. Para ver o histórico completo, busque o cliente pelo CPF no Exact.</div>
    </>) : !l.length && chamado ? <EntregaPendente c={chamado} compacto={compacto} />
    : !l.length ? box("#9b1c1c", "#fde8e8", <>
      <div style={{ fontSize: 17, fontWeight: 900 }}>⚠️ Entrega ainda NÃO CONFIRMADA — sem O.S. de montagem</div>
      <div style={{ fontSize: 13.5, marginTop: 4, color: "#5b1212" }}>Não existe O.S. de montagem para {s.pedido ? "o pedido " + s.pedido : "este cliente"}. A montagem só é agendada depois que a entrega é feita e a O.S. entra na montagem. Se o produto ainda não foi entregue, informe a <b>data prevista da entrega</b>.</div>
    </>) : null}
    {!l.length && feita && (feita.ticketsAbertos || []).length ? box("#486356", "#F1F8F4", <>
      <div style={{ fontSize: 15, fontWeight: 900 }}>🎫 Este cliente já tem ticket aberto</div>
      {(feita.ticketsAbertos || []).map((t: any) => <div key={t.id} style={{ fontSize: 14, marginTop: 4 }}>
        <b>{ROTULO[t.tipo] || t.tipo}</b> · {t.id} · aberto em {t.abertoEm} ({t.dias} dia{t.dias === 1 ? "" : "s"})
        {t.porTelefone ? <> · <b>em outra venda</b>{t.pedido ? " (pedido " + t.pedido + ")" : ""}</> : null}
      </div>)}
      <div style={{ fontSize: 12.5, marginTop: 5 }}>Antes de abrir outro, veja se é para vincular neste.</div>
    </>) : null}
    {!l.length ? null : l.map((o: any) => { const ct = o.contato360; const xs = SIT[o.situacao] || SIT.pendente;
      // no Exact continua "pendente de agendamento", mas o 360 já falou com o cliente: mostra o pé em que está
      const x = o.situacao === "pendente" && ct && CONTATO[ct.etapa] ? { ...xs, ...CONTATO[ct.etapa] } : xs;
      const ag = o.agendamento; const passou = ag && new Date(ag.inicio).getTime() < Date.now() - 12 * 3600e3;
      return box(x.cor, x.bg, <>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
          <span style={{ fontSize: 17, fontWeight: 900 }}>{x.ic} {x.t}</span>
          <span style={{ fontSize: 12.5, opacity: .85 }}>O.S. {o.numero}{o.tipo !== "normal" ? " · " + (o.tipo === "assistencia" ? "assistência" : "avulsa") : ""} · entrou na montagem em {new Date(o.entrada + "T12:00").toLocaleDateString("pt-BR")}</span>
        </div>
        {ag && <div style={{ fontSize: 16, fontWeight: 800, marginTop: 4 }}>{passou ? "Estava marcada para " : "📅 "}{quando(ag.inicio)}{ag.montador ? " · montador " + ag.montador : ""}{passou && o.situacao === "agendada" ? " — data já passou, confirme com o setor de montagem" : ""}</div>}
        {ct && <ContatoTexto ct={ct} />}
        {o.situacao === "pendente" && !(ct && CONTATO[ct.etapa]) && <div style={{ fontSize: 13.5, marginTop: 4 }}>Aguardando o setor de montagem agendar · {o.diasParado} dia(s) na fila.</div>}
        {o.situacao === "indisponivel" && o.motivoIndisp && <div style={{ fontSize: 13.5, marginTop: 4 }}>Motivo: {o.motivoIndisp}</div>}
        {abrirOS && <button type="button" onClick={e => { e.stopPropagation(); abrirOS(o.os); }} style={{ marginTop: 8, marginRight: 10, padding: "7px 14px", borderRadius: 10, border: 0, cursor: "pointer",
          background: "#006A3E", color: "#fff", fontWeight: 800, fontSize: 14 }}>{o.situacao === "pendente" || o.situacao === "indisponivel" || o.situacao === "rejeitada" ? "📅 Agendar esta O.S." : "📋 Abrir a ficha da O.S."}</button>}
        <div style={{ fontSize: 12.5, fontWeight: 800, marginTop: 6, textDecoration: "underline", display: "inline-block" }}>{aberta[o.os] ? "▲ fechar" : "▼ ver produtos, laudo e fotos (" + (o.produtos || []).length + " produto" + ((o.produtos || []).length === 1 ? "" : "s") + ")"}</div>
        {aberta[o.os] && <div onClick={e => e.stopPropagation()} style={{ marginTop: 8, background: "#fff", color: "#1f2937", borderRadius: 10, padding: "8px 10px", cursor: "default" }}>
          <div style={{ fontWeight: 900, marginBottom: 4 }}>🧱 Produtos da O.S. {o.horas ? <span style={{ fontWeight: 400, color: "#6b7280" }}>· ⏱ {o.horas} h de montagem</span> : null}</div>
          {(o.produtos || []).length ? (o.produtos || []).map((p: any, i: number) => <div key={i} style={{ display: "flex", gap: 8, padding: "5px 0", borderTop: i ? "1px solid #eee" : undefined, fontSize: 14 }}>
            <span style={{ flex: 1 }}>{p.qtd > 1 ? <b>{p.qtd}× </b> : null}{p.nome || "—"}</span>
            <span style={{ fontSize: 12, color: "#6b7280", whiteSpace: "nowrap" }}>{p.classe === "projetado" ? "🪵 projetado" : "📦 linha pronta"}{p.codigo ? " · cód. " + p.codigo : ""}</span>
          </div>) : <div style={{ color: "#6b7280" }}>O Exact não trouxe a lista de produtos desta O.S.</div>}
          {o.endereco && <div style={{ marginTop: 6, fontSize: 13 }}>📍 Entrega: {o.endereco}</div>}
          {o.obs && <div style={{ marginTop: 4, fontSize: 13, whiteSpace: "pre-wrap" }}>📝 {o.obs}</div>}
          <MaisDaOS o={o} />
        </div>}
      </>, o.os, () => setAberta(a => ({ ...a, [o.os]: !a[o.os] }))); })}
  </div>;
}
