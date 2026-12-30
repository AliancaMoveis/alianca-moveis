// "Aprovar" no celular: tudo o que espera decisão em uma lista só, com filtro por tipo.
// Quem vê cada tipo é a função: vendas, transferências e reembolsos = Gestão · montagens = equipe da montagem ·
// adicionais = quem altera o valor da O.S. · fretes = controle e Gestão. O banco confere de novo em cada ação.
import { lazy, Suspense, useEffect, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { sb } from "../lib/supabase";
import { listarLanc, mudarLanc, podeAprovarFrete } from "../lib/fretes";
import { agrupar, type Grupo } from "../telas/FretesLancamento";
import { VerAnexos } from "../comp/Comprovantes";
import { ValidarVenda, decidirPendentesLote } from "../comp/VendaValidar";
import { TIPO_REEMBOLSO, fmtDate, fmtMoeda, itensPendentes, parseMoeda } from "../lib/regras";

const Fotos = lazy(() => import("../telas/MontagemAgendar").then(m => ({ default: m.FotosAnaliseOS })));
const primeiro = (n: string) => (n || "").replace(/^(Consultora?|Vendedora?|Suporte)\s+—\s+/, "").split(" ")[0];
type Fora = { mont: any[]; adic: any[]; frete: Grupo[]; erro: string };
let guardado: Fora = { mont: [], adic: [], frete: [], erro: "" };

/** filas que não ficam no estado do 360 (montagens, adicionais e fretes) */
export function useFilasFora() {
  const { R } = useApp() as any;
  const [f, setF] = useState<Fora>(guardado);
  const temMont = !R.ehProprietario() && (R.ehGestao() || R.temAcesso("montagem_360") || R.temAcesso("montagem")), temFrete = podeAprovarFrete(R);
  const carregar = async () => {
    const n: Fora = { mont: [], adic: [], frete: [], erro: "" };
    const falhou: string[] = [];
    // cada fila aparece assim que chega; uma lenta não segura as outras
    const mostrar = () => { n.erro = falhou.length ? "Não consegui carregar " + falhou.join(" e ") + " agora." : ""; guardado = { ...n }; setF(guardado); window.dispatchEvent(new CustomEvent("filas-fora", { detail: n.mont.length + n.adic.length + n.frete.length })); };
    await Promise.all([
      temMont ? Promise.all([sb.rpc("pode_mt_agendar"), sb.rpc("_mt_pode_valor")]).then(async ([a, v]: any) => {
        if (a?.data) n.mont = (await A.mtAnaliseFila("", "", 3000)) || [];
        if (v?.data) n.adic = (await A.mtAdicionaisPendentes()) || [];
      }).catch(() => { falhou.push("montagens"); }).then(mostrar) : null,
      temFrete ? listarLanc().then(l => { n.frete = agrupar(l.filter(x => x.status === "enviado")); }).catch(() => { falhou.push("fretes"); }).then(mostrar) : null,
    ]);
  };
  useEffect(() => { carregar(); }, []);
  return { ...f, carregar, n: f.mont.length + f.adic.length + f.frete.length };
}
/** quantas decisões da Gestão estão no estado (vendas, transferências, reembolsos) */
export const pendGestao = (R: any, st: any) => { if (!R.ehGestao() || R.ehProprietario()) return { vendas: 0, transf: 0, reemb: 0, total: 0 };
  const p = R.pendenciasGestao(), reemb = (st.reembolsos || []).filter((r: any) => r.status === "pendente").length;
  return { vendas: p.vendasConfirmar.length, transf: p.transferencias.length, reemb, total: p.vendasConfirmar.length + p.transferencias.length + reemb }; };

const TOM: Record<string, string> = { Venda: "verde", Transferência: "azul", Reembolso: "azul", Adicional: "ouro", Montagem: "roxo", Frete: "verde" };
function Cartao({ tipo, v, t, l, on, bts, children }: { tipo: string; v?: string; t: string; l: any[]; on?: () => void; bts: any; children?: any }) {
  return <div className="pc-ap">
    <div className="pc-ap-h"><em className={"t-" + TOM[tipo]}>{tipo}</em>{v && <b>{v}</b>}</div>
    <div className="pc-ap-c" onClick={on} role={on ? "button" : undefined}><b>{t}</b>{l.filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}</div>
    <div className="pc-ap-b">{bts}</div>{children}
  </div>;
}

export function Aprovar() {
  const { R, st, abrirDetalhe, executar: ex, toast } = useApp() as any;
  const F = useFilasFora();
  const [abre, setAbre] = useState("");
  const [f, setF] = useState("tudo");
  const [lim, setLim] = useState(12);
  const [indo, setIndo] = useState("");
  const gest = R.ehGestao() && !R.ehProprietario();
  const p = gest ? R.pendenciasGestao() : { vendasConfirmar: [], transferencias: [] };
  const reemb = gest ? (st.reembolsos || []).filter((r: any) => r.status === "pendente").sort((a: any, b: any) => String(a.criadoEm).localeCompare(String(b.criadoEm))) : [];
  const pend = (c: any) => Array.isArray(c.venda.itens) ? itensPendentes(c.venda) : [];
  const val = (c: any) => Array.isArray(c.venda.itens) ? pend(c).reduce((x: number, i: any) => x + i.valor, 0) : parseMoeda(c.venda.valor);
  const nums = (c: any) => (Array.isArray(c.venda.itens) ? pend(c).map((i: any) => i.numero).join(", ") : "") || c.venda.numero || "—";
  const vendedor = (c: any) => c.atendenteId ? R.nomeUser(c.atendenteId) : (c.venda.vendedor || "—");
  const efetivar = (c: any) => { if (!confirm(`EFETIVAR a venda ${nums(c)} · ${c.cliente} · ${fmtMoeda(val(c))}?`)) return; ex(() => decidirPendentesLote([c], "efetivada"), "Venda efetivada"); };
  const verComp = async (r: any) => { const u = await A.urlComprovante(r.path); if (!u) { toast("Não foi possível abrir o comprovante"); return; } window.open(u, "_blank", "noopener"); };
  const recusar = (r: any) => { const m = (prompt("Motivo da recusa do reembolso:") || "").trim(); if (m.length < 3) { if (m) toast("Escreva o motivo da recusa"); return; } ex(() => A.decidirReembolso(r.id, false, m), "Reembolso recusado"); };
  const fora = async (k: string, fn: () => Promise<any>, ok: string) => { setIndo(k); try { await fn(); toast(ok); await F.carregar(); } catch (e: any) { toast(e.message || "Não foi possível salvar"); } finally { setIndo(""); } };
  const montar = (x: any, sim: boolean) => {
    if (sim) { if (!confirm(`Aprovar a montagem de ${x.cliente} (O.S. ${x.numero}${x.valor ? " · " + fmtMoeda(Number(x.valor)) : ""})?\nNo Exact ela vai para "Aguardando aprovação de pagamento".`)) return; fora("m" + x.os, () => A.mtAnaliseDecidir([x.os], "aprovar"), "Montagem aprovada"); return; }
    const m = (prompt("O que falta nesta montagem? (vai para o comentário da O.S. no Exact)") || "").trim(); if (!m) return;
    fora("m" + x.os, () => A.mtAnaliseDecidir([x.os], "devolver", m), "Montagem devolvida");
  };
  const frete = (g: Grupo, sim: boolean) => {
    const ids = g.linhas.map(l => l.id);
    if (sim) { if (g.dif != null && Math.abs(g.dif) > 0.5 && !confirm("A soma dos romaneios (" + fmtMoeda(g.somaRom) + ") é DIFERENTE do total conferido (" + fmtMoeda(g.somaTot) + ").\n\nAprovar mesmo assim?")) return;
      if (!confirm("Aprovar " + g.freteiro + ": " + fmtMoeda(g.pagar) + "?")) return;
      fora("f" + g.freteiro, () => mudarLanc(ids, { status: "aprovado", aprovado_em: new Date().toISOString(), aprovado_por: R.me()?.nome || "" } as any), "Frete aprovado"); return; }
    const m = (prompt("Motivo da devolução (volta para a digitação):") || "").trim(); if (!m) return;
    fora("f" + g.freteiro, () => mudarLanc(ids, { status: "lancado", devolvido_motivo: m } as any), "Frete devolvido para a digitação");
  };
  const bt = (sim: () => void, nao: () => void, k = "", lSim = "Aprovar", lNao = "Recusar") => <><button type="button" className="nao" disabled={!!indo} onClick={nao}>{lNao}</button><button type="button" className="sim" disabled={!!indo} onClick={sim}>{indo && indo === k ? "Salvando…" : lSim}</button></>;
  const l: Record<string, any[]> = {
    vendas: p.vendasConfirmar.map((c: any) => <Cartao key={"v" + c.id} tipo="Venda" v={fmtMoeda(val(c))} t={c.cliente} on={() => abrirDetalhe(c.id)}
      l={["Venda " + nums(c) + " · " + vendedor(c) + " · " + fmtDate(c.venda.dataVendaReal || c.venda.dataVenda || c.venda.quando), pend(c).map((i: any) => (i.tipo === "promissoria" ? "promissória " : "paga ") + fmtMoeda(i.valor)).join(" + "), c.consultorId ? "Visita de " + primeiro(R.nomeUser(c.consultorId)) + ": gera comissão" : ""]}
      bts={<><button type="button" className="neutro" onClick={() => setAbre(abre === c.id ? "" : c.id)}>{abre === c.id ? "Fechar" : "Validar nº a nº"}</button><button type="button" className="sim" onClick={() => efetivar(c)}>Efetivar</button></>}>
      {abre === c.id && <div className="mv-ap-x"><ValidarVenda c={c} onFeito={() => setAbre("")} /></div>}</Cartao>),
    transf: p.transferencias.map((c: any) => { const tr = c.transferencia; return <Cartao key={"t" + c.id} tipo="Transferência" t={c.cliente} on={() => abrirDetalhe(c.id)}
      l={[R.nomeUser(tr.de) + " → " + R.nomeUser(tr.para), "Pedido por " + primeiro(R.nomeUser(tr.solicitadoPor)) + " em " + fmtDate(tr.quando)]}
      bts={bt(() => ex(() => A.responderTransferencia(c.id, true, "aprovacoes"), "Transferência aprovada"), () => ex(() => A.responderTransferencia(c.id, false, "aprovacoes"), "Transferência recusada"))} />; }),
    reemb: reemb.map((r: any) => <Cartao key={"r" + r.id} tipo="Reembolso" v={fmtMoeda(r.valor)} t={TIPO_REEMBOLSO[r.tipo] || r.tipo}
      l={[R.nomeUser(r.usuarioId) + " · " + fmtDate(r.data) + (r.chamadoId ? " · cliente " + r.chamadoId : ""), r.descricao, r.path ? <button type="button" className="pc-link" onClick={() => verComp(r)}>Ver o comprovante</button> : "Sem comprovante"]}
      bts={bt(() => ex(() => A.decidirReembolso(r.id, true), "Reembolso aprovado"), () => recusar(r))} />),
    mont: F.mont.map((x: any) => <Cartao key={"m" + x.os} tipo="Montagem" v={x.valor ? fmtMoeda(Number(x.valor)) : ""} t={"Montagem de " + (x.cliente || "—")}
      l={["O.S. " + x.numero + " · " + (x.montador || "—") + (x.finalizada ? " · " + fmtDate(x.finalizada) : ""), x.app ? x.app.fotos + " foto(s) no app" + (x.app.checklist ? " e conferência assinada" : "") : "", <button key="f" type="button" className="pc-link" onClick={() => setAbre(abre === "m" + x.os ? "" : "m" + x.os)}>{abre === "m" + x.os ? "Fechar as fotos" : "Ver as fotos"}</button>]}
      bts={bt(() => montar(x, true), () => montar(x, false), "m" + x.os)}>{abre === "m" + x.os && <Suspense fallback={<div className="pc-nada">Abrindo as fotos…</div>}><Fotos os={x.os} exec={x.app?.exec} /></Suspense>}</Cartao>),
    adic: F.adic.map((x: any) => <Cartao key={"a" + x.id} tipo="Adicional" v={fmtMoeda(Number(x.valor))} t={x.descricao || "Adicional"} l={[(x.cliente || "—") + " · O.S. " + x.numero, x.por ? "Lançado por " + x.por : ""]}
      bts={bt(() => { if (confirm("Aprovar o adicional de " + fmtMoeda(Number(x.valor)) + "?")) fora("a" + x.id, () => A.mtAdicionalAprovar([x.id]), "Adicional aprovado"); }, () => { if (confirm("Recusar e tirar este adicional da O.S.?")) fora("a" + x.id, () => A.mtAdicionalExcluir(x.id), "Adicional recusado"); }, "a" + x.id)}><VerAnexos paths={x.anexos} /></Cartao>),
    frete: F.frete.map(g => <Cartao key={"f" + g.freteiro} tipo="Frete" v={fmtMoeda(g.pagar)} t={"Fretes de " + g.freteiro} l={[g.roms.length ? g.roms.length + " romaneio(s)" : "Total lançado", "Lançado por " + [...new Set(g.linhas.map(x => x.lancado_por).filter(Boolean))].join(", "), g.dif != null && Math.abs(g.dif) > 0.5 ? "⚠️ diferença de " + fmtMoeda(g.dif) + " entre romaneios e total" : ""]}
      bts={bt(() => frete(g, true), () => frete(g, false), "f" + g.freteiro, "Aprovar", "Devolver")} />),
  };
  const ROT: [string, string][] = [["vendas", "Vendas"], ["transf", "Transferências"], ["reemb", "Reembolsos"], ["frete", "Fretes"], ["adic", "Adicionais"], ["mont", "Montagens"]];
  const total = ROT.reduce((s, [k]) => s + l[k].length, 0);
  if (!total && !F.erro) return null;
  const sel = f !== "tudo" && !l[f].length ? "tudo" : f;
  const lista = sel === "tudo" ? ROT.flatMap(([k]) => l[k]) : l[sel];
  return <div className="pc-aprov">
    <div className="mv-sec pc-sec"><span>Para aprovar</span><i>{total}</i></div>
    <div className="pc-chips"><button type="button" className={sel === "tudo" ? "on" : ""} onClick={() => { setF("tudo"); setLim(12); }}>Todos {total}</button>
      {ROT.filter(([k]) => l[k].length).map(([k, t]) => <button type="button" key={k} className={sel === k ? "on" : ""} onClick={() => { setF(k); setLim(12); }}>{t} {l[k].length}</button>)}</div>
    {F.erro && <div className="mv-dica">{F.erro} <button type="button" className="pc-link" onClick={() => F.carregar()}>Tentar de novo</button></div>}
    {lista.slice(0, lim)}
    {lista.length > lim && <button type="button" className="pc-mais" onClick={() => setLim(lim + 20)}>Mostrar mais ({lista.length - lim})</button>}
  </div>;
}
