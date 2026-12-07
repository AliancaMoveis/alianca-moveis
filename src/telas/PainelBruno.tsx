// Dashboard da GESTÃO (operação): faixa "Precisa de você agora" + abas Call center / Agendamentos / Consultores / Vendas.
// Cada número importante vem com a comparação ao período anterior de mesmo tamanho.
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { MOCK } from "../lib/chat";
import { useApp } from "../estado";
import { fmtDate, fmtMoeda, isoLocal, parseData, vendaContaVolume } from "../lib/regras";
import { BarRow, Kpi } from "./Dashboard";
import PainelGestao from "./PainelGestao";
import { fmtTempo, mediaHoras } from "../lib/atendimento";
import { ck, etapaCk, grupoCk, reservaVencida, querEnc, aConfirmar, cfgAgenda } from "./Checklist";
import { FunilKommoPeriodo } from "../comp/FunilKommo";
import { pagamentosVenda, parseMoeda } from "../lib/regras";
import { calcGeral } from "../lib/geral";

const FIM_TXT = (t: string) => t.startsWith("Status → Concluída") || t.startsWith("✓ Atendimento finalizado");
const concluidoEm = (c: any) => { const h = (c.historico || []).filter((x: any) => FIM_TXT(String(x.texto))); return h.length ? h[h.length - 1].quando : null; };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

export function Comp({ a, b, inverso, suf = "" }: { a: number | null; b: number | null; inverso?: boolean; suf?: string }) {
  if (a == null || b == null || !b) return <span className="pb-comp neutro">sem base anterior</span>;
  const d = Math.round(((a - b) / b) * 100);
  const bom = inverso ? d <= 0 : d >= 0;
  return <span className={"pb-comp " + (d === 0 ? "neutro" : bom ? "bom" : "ruim")}>{d > 0 ? "▲" : d < 0 ? "▼" : "="} {Math.abs(d)}% <small>(antes {b}{suf})</small></span>;
}
export const Big = ({ n, l, a, b, inverso, suf, cor }: any) => <div className="pb-big"><b style={cor ? { color: cor } : undefined}>{n}</b><span>{l}</span>{a !== undefined && <Comp a={a} b={b} inverso={inverso} suf={suf} />}</div>;

export default function PainelBruno({ de, ate }: { de: string; ate: string }) {
  const { R, st, irPara, abrirDetalhe } = useApp() as any;
  const [aba, setAba] = useState<"cc" | "ag" | "cons" | "ck" | "vendas" | "mont">("cc");
  const veMont = R.mySetores().includes("gestao");
  // período anterior com o mesmo número de dias
  const d0 = new Date(de + "T00:00:00"), d1 = new Date(ate + "T23:59:59");
  const dias = Math.max(1, Math.round((+d1 - +d0) / 86400000));
  const pa = new Date(+d0 - dias * 86400000), pb = new Date(+d0 - 1000);
  const dePrev = isoLocal(pa), atePrev = isoLocal(pb);
  const dentro = (v: any, a: string, b: string) => { if (!v) return false; const d = parseData(v); return d >= new Date(a + "T00:00:00") && d <= new Date(b + "T23:59:59"); };
  const agora = new Date();
  const todos = st.chamados;

  // ---------- faixa "precisa de você agora" + 5 cartões: mesma conta do celular ----------
  const G = calcGeral(R, st, de, ate);
  const acomp = todos.filter((c: any) => R.acompAtivo(c));
  const criticos = todos.filter((c: any) => R.doCC(c) && R.prioridade(c) === "critico");
  // ---------- call center ----------
  const cc = todos.filter((c: any) => R.doCC(c));
  const regs = (a: string, b: string) => cc.filter((c: any) => dentro(c.criadoEm, a, b));
  const fins = (a: string, b: string) => cc.filter((c: any) => c.status === "concluida" && dentro(concluidoEm(c), a, b));
  const naLigacao = (l: any[]) => l.filter((c: any) => { const f = concluidoEm(c); return f && (+new Date(f) - +new Date(c.criadoEm)) < 15 * 60000; });
  const noPrazo = (l: any[]) => l.filter((c: any) => { const f = concluidoEm(c); return f && c.slaResposta && new Date(f) <= new Date(c.slaResposta); });
  const tMedio = (l: any[]) => { const hs = l.map((c: any) => { const f = concluidoEm(c); return f ? (+new Date(f) - +new Date(c.criadoEm)) / 3600000 : null; }).filter((x: any) => x != null) as number[]; return hs.length ? Math.round(hs.reduce((s, x) => s + x, 0) / hs.length) : null; };
  const R1 = regs(de, ate), R0 = regs(dePrev, atePrev), F1 = fins(de, ate), F0 = fins(dePrev, atePrev);
  const abertos = cc.filter((c: any) => c.status !== "concluida");
  const atrasados = cc.filter((c: any) => ["atrasado", "critico"].includes(R.prioridade(c)));
  const prazo1 = pct(noPrazo(F1).length, F1.length), prazo0 = pct(noPrazo(F0).length, F0.length);
  const tm1 = tMedio(F1), tm0 = tMedio(F0);
  const atendentes = R.state.usuarios.filter((u: any) => u.ativo && (u.setores || []).includes("callcenter"));
  const porAt = atendentes.map((u: any) => {
    const reg = R1.filter((c: any) => c.solicitanteId === u.id);
    const fin = F1.filter((c: any) => (c.historico || []).some((h: any) => FIM_TXT(String(h.texto)) && h.quem === u.nome));
    return { nome: u.nome, reg: reg.length, fin: fin.length, lig: naLigacao(reg.filter((c: any) => c.status === "concluida")).length,
      aberto: abertos.filter((c: any) => c.solicitanteId === u.id).length, sup: reg.filter((c: any) => c.tratativa && c.tratativa.acomp).length,
      tm: mediaHoras(F1.filter((c: any) => c.solicitanteId === u.id)) };
  }).sort((a: any, b: any) => b.reg - a.reg);
  const motivos: Record<string, number> = {}; R1.forEach((c: any) => { motivos[c.tipo] = (motivos[c.tipo] || 0) + 1; });
  const motL = Object.entries(motivos).sort((a, b) => b[1] - a[1]); const mxMot = Math.max(1, ...motL.map(x => x[1]));
  const setAb: Record<string, number> = {}; abertos.forEach((c: any) => { setAb[c.setorDestino] = (setAb[c.setorDestino] || 0) + 1; });
  const setL = Object.entries(setAb).sort((a, b) => b[1] - a[1]); const mxSet = Math.max(1, ...setL.map(x => x[1]));

  // ---------- agendamentos ----------
  const mk = todos.filter((c: any) => R.domMarketing(c));
  const agd = (a: string, b: string) => mk.filter((c: any) => dentro(c.criadoEm, a, b));
  const loja = (a: string, b: string) => mk.filter((c: any) => c.dataLoja && dentro(c.dataLoja, a, b));
  const A1 = agd(de, ate), A0 = agd(dePrev, atePrev), L1 = loja(de, ate), L0 = loja(dePrev, atePrev);
  const vieram = (l: any[]) => l.filter(R.compareceu), naoVeio = (l: any[]) => l.filter((c: any) => R.statusClienteDe(c) === "nao_compareceu");
  const vend = (l: any[]) => l.filter((c: any) => vendaContaVolume(c.venda));
  const V1 = vieram(L1), V0 = vieram(L0), C1 = vend(L1), C0 = vend(L0);
  const ops = R.state.usuarios.filter((u: any) => u.ativo && (u.setores || []).some((x: string) => ["marketing_operadora", "marketing_supervisao"].includes(x))).map((u: any) => {
    const a = A1.filter((c: any) => c.solicitanteId === u.id), l = L1.filter((c: any) => c.solicitanteId === u.id);
    return { nome: u.nome, ag: a.length, hoje: mk.filter((c: any) => c.solicitanteId === u.id && String(c.criadoEm).slice(0, 10) === isoLocal(agora)).length,
      vieram: vieram(l).length, nao: naoVeio(l).length, vendas: vend(l).length };
  }).sort((a: any, b: any) => b.ag - a.ag);
  const porDia: Record<string, number> = {}; A1.forEach((c: any) => { const d = String(c.criadoEm).slice(0, 10); porDia[d] = (porDia[d] || 0) + 1; });
  const diasL = Object.entries(porDia).sort((a, b) => a[0].localeCompare(b[0])); const mxDia = Math.max(1, ...diasL.map(x => x[1]));
  const oM = A1.filter((c: any) => R.ehDireto(c)).length, oE = A1.length - oM;

  // ---------- consultores ----------
  const cons = R.consultores().map((u: any) => {
    const meus = mk.filter((c: any) => c.consultorId === u.id);
    const F = R.funilConsultor(u.id, de, ate);
    const ex = R.extratoConsultor(u.id, de, ate);
    const semAnexo = meus.filter((c: any) => R.semAnexo(c)).length;
    const parados = meus.filter((c: any) => R.clienteCriticoInatividade(c)).length;
    const pend = meus.filter((c: any) => c.setorDestino === "consultor_externo" && !(c.tratativa && c.tratativa.realizada)).length;
    const atras = meus.filter((c: any) => c.setorDestino === "consultor_externo" && !(c.tratativa && c.tratativa.realizada) && c.dataVisita && parseData(c.dataVisita) < agora).length;
    return { u, F, ex, semAnexo, parados, pend, atras, alerta: semAnexo + parados + atras };
  }).sort((a: any, b: any) => b.alerta - a.alerta || b.ex.total - a.ex.total);

  // ---------- checklist ----------
  const cfgCk = cfgAgenda(st), hojeS = isoLocal(agora);
  const cl = todos.filter((c: any) => c.tipo === "checklist");
  const clAb = cl.filter((c: any) => c.status !== "concluida");
  const ckAg = cl.filter((c: any) => ["agendado", "realizado"].includes(etapaCk(c)) && dentro(ck(c).agendadoPara, de, ate));
  const ckReal = cl.filter((c: any) => etapaCk(c) === "realizado" && dentro(ck(c).realizadoEm || ck(c).agendadoPara, de, ate));
  const ckCont = cl.filter((c: any) => dentro(ck(c).ultimoContato, de, ate));
  const ckNovos = cl.filter((c: any) => dentro(c.criadoEm, de, ate));
  const ckAgendar = clAb.filter((c: any) => grupoCk(c) === "agendar"), ckSemCont = ckAgendar.filter((c: any) => !(ck(c).contatos > 0));
  const ckResp = clAb.filter((c: any) => etapaCk(c) === "aguardando" && ck(c).proposta), ckVenc = clAb.filter((c: any) => reservaVencida(c, cfgCk));
  const ckEspera = clAb.filter((c: any) => grupoCk(c) === "aguardando"), ckConf = clAb.filter((c: any) => aConfirmar(c, cfgCk.confirmarDias ?? 2));
  const ckEnc = clAb.filter((c: any) => querEnc(c)), ckPassou = clAb.filter((c: any) => grupoCk(c) === "agendado" && String(ck(c).agendadoPara || "").slice(0, 10) < hojeS && !!ck(c).agendadoPara);
  // ---------- externos (consultores) ----------
  const ext = mk.filter((c: any) => !R.ehDireto(c));
  const feita = (c: any) => !!(c.tratativa && c.tratativa.realizada);
  const visPer = ext.filter((c: any) => c.consultorId && dentro(c.dataVisita, de, ate)), visFeitas = visPer.filter(feita);
  const semConsT = R.pendentesDirecionamento(), visAFazer = ext.filter((c: any) => c.setorDestino === "consultor_externo" && !feita(c));
  const visAtras = visAFazer.filter((c: any) => c.dataVisita && String(c.dataVisita).slice(0, 10) < hojeS);
  const cancelT = ext.filter((c: any) => R.cancelouSemCiente(c)); // depois do "Estou ciente" sai do alerta
  // ---------- vendas ----------
  const vendasPer = mk.filter((c: any) => vendaContaVolume(c.venda) && pagamentosVenda(c.venda).some((p: any) => dentro(p.data + "T12:00", de, ate)));
  const valorPer = vendasPer.reduce((s: number, c: any) => s + parseMoeda(c.venda.valor), 0);
  const vendasAConf = mk.filter((c: any) => c.venda && c.venda.status === "registrada");
  const agHojeLoja = mk.filter((c: any) => String(c.dataLoja || "").slice(0, 10) === hojeS);
  const semVendT = mk.filter((c: any) => c.dataLoja && String(c.dataLoja).slice(0, 10) >= hojeS && !c.atendenteId && !c.venda);
  // ---------- visão geral: um cartão por área (período × pendente total) ----------
  const Geral = ({ k, ic, t, n, l, linhas, pend, alerta }: any) => <button className={"pg-card" + (aba === k ? " on" : "") + (alerta ? " alerta" : "")} onClick={() => setAba(k)}>
    <div className="pg-t">{ic} {t}</div><div className="pg-n"><b>{n}</b><span>{l}</span></div>
    <div className="pg-l">{linhas.map(([a, b]: any) => <span key={a}>{a} <b>{b}</b></span>)}</div>
    <div className="pg-p">⏳ {pend}</div></button>;
  const Tab = ({ k, l, n }: any) => <button className={aba === k ? "on" : ""} onClick={() => setAba(k)}>{l}{n ? <i>{n}</i> : null}</button>;
  return (
    <div className="pb">
      <div className={"pb-faixa" + (G.alertas.length ? "" : " ok")}>
        <b>{G.alertas.length ? "Precisa de você agora" : "✓ Nada urgente agora"}</b>
        <div className="pb-alertas">{G.alertas.map(x => <button key={x.l} className={"pb-al " + x.cls} onClick={() => irPara(x.ir)}><span>{x.ic}</span><b>{x.n}</b>{x.l}</button>)}</div>
      </div>
      <div className="pg-grid">
        {G.cartoes.filter(x => !(x.k === "cons" && R.oculto("consultores"))).map(x => <Geral key={x.k} {...x} />)}
      </div>
      <div className="subnav pb-abas"><Tab k="cc" l="☎ Call center" n={atrasados.length} /><Tab k="ag" l="◎ Agendamentos" />{!R.oculto("consultores") && <Tab k="cons" l="🧭 Externos" n={cons.filter((x: any) => x.alerta).length} />}<Tab k="ck" l="✓ Checklist" n={ckVenc.length + ckEnc.length} /><Tab k="vendas" l="💰 Vendas" n={vendasAConf.length} />{veMont && <Tab k="mont" l="🔧 Montagem" />}</div>
      <div className="pb-per">Comparando {fmtDate(de)}–{fmtDate(ate)} com {fmtDate(dePrev)}–{fmtDate(atePrev)}</div>

      {aba === "cc" && <>
        <div className="pb-bigs">
          <Big n={R1.length} l="Atendimentos registrados" a={R1.length} b={R0.length} />
          <Big n={F1.length} l="Finalizados" a={F1.length} b={F0.length} />
          <Big n={prazo1 == null ? "—" : prazo1 + "%"} l="Finalizados no prazo" a={prazo1} b={prazo0} suf="%" cor="var(--st-concluida)" />
          <Big n={tm1 == null ? "—" : tm1 + "h"} l="Tempo médio até finalizar" a={tm1} b={tm0} inverso suf="h" />
        </div>
        <div className="kpis">
          <Kpi n={naLigacao(F1).length} l="Resolvidos na ligação" cor="var(--st-concluida)" />
          <Kpi n={abertos.length} l="Em aberto agora" />
          <Kpi n={atrasados.length} l="Atrasados / críticos" cls={atrasados.length ? "alert" : ""} cor={atrasados.length ? "var(--danger)" : undefined} />
          <Kpi n={acomp.length} l="Com a supervisão" cor={acomp.length ? "var(--critico)" : undefined} />
        </div>
        <div className="panel" style={{ marginBottom: 16 }}><h3>Por atendente</h3>
          {porAt.length ? <div style={{ overflowX: "auto" }}><table className="dl-tab"><thead><tr><th>Atendente</th><th>Registrados</th><th>Finalizados</th><th>Na ligação</th><th>Em aberto (dela)</th><th>Acionou supervisão</th><th title="Média entre abrir e finalizar, dos atendimentos dela finalizados no período">Tempo médio de atendimento</th></tr></thead><tbody>
            {porAt.map((x: any) => <tr key={x.nome}><td><b>{x.nome}</b></td><td>{x.reg}</td><td>{x.fin}</td><td>{x.lig}</td><td>{x.aberto}</td><td style={x.sup ? { color: "var(--critico)", fontWeight: 700 } : undefined}>{x.sup}</td><td><b>{fmtTempo(x.tm)}</b></td></tr>)}
          </tbody></table></div> : <div className="dn-vazio">Nenhuma atendente cadastrada.</div>}</div>
        <div className="panel-grid">
          <div className="panel"><h3>Motivos mais frequentes</h3>{motL.length ? motL.map(([k, n]) => <BarRow key={k} nm={R.tipoNome(k)} pct={n / mxMot * 100} v={n} />) : <div className="dn-vazio">Sem registros no período.</div>}</div>
          <div className="panel"><h3>Onde está parado (em aberto por setor)</h3>{setL.length ? setL.map(([k, n]) => <BarRow key={k} nm={R.setorNome(k)} pct={n / mxSet * 100} v={n} cor="var(--warn)" />) : <div className="dn-vazio">Nada em aberto.</div>}</div>
        </div>
        {criticos.length > 0 && <div className="panel" style={{ marginBottom: 16 }}><h3>Críticos agora</h3>{criticos.slice(0, 12).map((c: any) => <div className="acao" key={c.id} style={{ borderLeftColor: "var(--critico)" }} onClick={() => abrirDetalhe(c.id)}><span>{c.id} · {c.cliente} · <b>{R.setorNome(c.setorDestino)}</b></span><span className="g" style={{ color: "var(--critico)" }}>{R.tipoNome(c.tipo)}</span></div>)}</div>}
      </>}

      {aba === "ag" && <>
        <div className="pb-bigs">
          <Big n={A1.length} l="Agendamentos feitos" a={A1.length} b={A0.length} />
          <Big n={V1.length} l={`Vieram à loja (${pct(V1.length, L1.length) ?? "—"}%)`} a={V1.length} b={V0.length} />
          <Big n={C1.length} l="Compraram" a={C1.length} b={C0.length} cor="var(--st-concluida)" />
          <Big n={(pct(naoVeio(L1).length, L1.length) ?? "—") + "%"} l="Não vieram" a={pct(naoVeio(L1).length, L1.length)} b={pct(naoVeio(L0).length, L0.length)} inverso suf="%" />
        </div>
        <div className="panel" style={{ marginBottom: 16 }}><h3>Funil: agendou → veio → comprou</h3>
          <div className="pb-funil">{[["Agendados na loja", L1.length, "var(--primary)"], ["Vieram", V1.length, "var(--warn)"], ["Compraram", C1.length, "var(--st-concluida)"]].map(([l, n, cor]: any) =>
            <div key={l}><span>{l}</span><i><em style={{ width: (L1.length ? n / L1.length * 100 : 0) + "%", background: cor }}></em></i><b>{n}</b></div>)}
            <small>Veio→comprou: <b>{pct(C1.length, V1.length) ?? "—"}%</b> (antes {pct(C0.length, V0.length) ?? "—"}%) · Marketing {oM} × consultor externo {oE} agendamentos</small></div></div>
        <div className="panel" style={{ marginBottom: 16 }}><h3>Operadoras</h3>
          {ops.length ? <div style={{ overflowX: "auto" }}><table className="dl-tab"><thead><tr><th>Operadora</th><th>Agendamentos</th><th>Hoje</th><th>Vieram</th><th>Não vieram</th><th>Vendas</th></tr></thead><tbody>
            {ops.map((x: any) => <tr key={x.nome}><td><b>{x.nome}</b></td><td>{x.ag}</td><td>{x.hoje}</td><td>{x.vieram}</td><td style={x.nao ? { color: "var(--danger)" } : undefined}>{x.nao}</td><td style={{ fontWeight: 700, color: "var(--st-concluida)" }}>{x.vendas}</td></tr>)}
          </tbody></table></div> : <div className="dn-vazio">Sem operadoras.</div>}</div>
        <div className="panel" style={{ marginBottom: 16 }}><h3>Agendamentos por dia</h3>{diasL.length ? diasL.map(([d, n]) => <BarRow key={d} nm={fmtDate(d)} pct={n / mxDia * 100} v={n} cor="#c0428a" />) : <div className="dn-vazio">Sem agendamentos no período.</div>}</div>
      </>}

      {aba === "cons" && <div className="pb-cons">
        {cons.map(({ u, F, ex, semAnexo, parados, pend, atras, alerta }: any) => (
          <div key={u.id} className={"pb-card" + (alerta ? " pb-alerta" : "")}>
            <div className="pb-card-h"><b>{u.nome}</b><span>{fmtMoeda(ex.total)} a receber</span></div>
            <div className="pb-card-n">
              <div><b>{ex.qtdVisitas}{ex.oficial && ex.oficial.papel !== "medidor" ? " ✓" : ""}</b><span>visitas pagas{ex.oficial && ex.oficial.papel !== "medidor" ? " (oficial)" : ""}</span></div><div><b>{ex.qtdMedidas}</b><span>medidas</span></div>
              <div><b>{ex.vendas.length}</b><span>vendas efetivadas</span></div><div><b>{F.pVisitaVenda ?? "—"}{F.pVisitaVenda != null ? "%" : ""}</b><span>visita→venda</span></div>
            </div>
            <div className="pb-card-f">{[["Clientes", F.total], ["Visitados", F.realizadas], ["Agend. loja", F.agendadas], ["Vieram", F.vieram], ["Vendas", F.vendas]].map(([l, n]: any) => <span key={l}>{l} <b>{n}</b></span>)}</div>
            <div className="pb-card-a">
              {pend ? <span>{pend} visita(s) a fazer</span> : null}
              {atras ? <span className="r">{atras} visita(s) atrasada(s)</span> : null}
              {semAnexo ? <span className="r">{semAnexo} sem anexo</span> : null}
              {parados ? <span className="r">{parados} sem atualização +24h</span> : null}
              {!alerta && !pend ? <span className="ok">✓ em dia</span> : null}
            </div>
          </div>))}
        {!cons.length && <div className="dn-vazio">Nenhum consultor cadastrado.</div>}
      </div>}

      {aba === "cons" && <div className="kpis" style={{ marginTop: 14 }}>
        <Kpi n={semConsT.length} l="Sem consultor (direcionar)" cls={semConsT.length ? "alert" : ""} />
        <Kpi n={visAFazer.length} l="Visitas a fazer" />
        <Kpi n={visAtras.length} l="Visitas atrasadas" cls={visAtras.length ? "alert" : ""} />
        <Kpi n={cancelT.length} l="Cancelaram a visita" cls={cancelT.length ? "alert" : ""} />
      </div>}
      {aba === "cons" && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "4px 0 16px" }}><button className="btn sm primary" onClick={() => irPara("direcionamento")}>Direcionar consultor</button><button className="btn sm" onClick={() => irPara("ce_visitas")}>Visitas</button><button className="btn sm" onClick={() => irPara("ce_painel")}>Painel dos consultores</button></div>}

      {aba === "ck" && <>
        <div className="pb-bigs">
          <Big n={ckAg.length} l="Checklists no período" />
          <Big n={ckReal.length} l="Realizados" cor="var(--st-concluida)" />
          <Big n={ckCont.length} l="Clientes contatados" />
          <Big n={ckNovos.length} l="Vendas que entraram" />
        </div>
        <div className="sec-label" style={{ margin: "0 0 8px" }}>⏳ Pendente total — todas as datas</div>
        <div className="kpis">
          <Kpi n={ckAgendar.length} l="A agendar" />
          <Kpi n={ckSemCont.length} l="Sem nenhum contato" cls={ckSemCont.length ? "alert" : ""} />
          <Kpi n={ckResp.length} l="Aguardando resposta" />
          <Kpi n={ckVenc.length} l="⚠️ Prazo vencido" cls={ckVenc.length ? "alert" : ""} />
          <Kpi n={ckEspera.length} l="Aguardando (obra etc.)" />
          <Kpi n={ckConf.length} l="Confirmar presença" cls={ckConf.length ? "urg" : ""} />
          <Kpi n={ckEnc.length} l="❗ Pedem encaixe" cls={ckEnc.length ? "alert" : ""} />
          <Kpi n={ckPassou.length} l="Passou sem baixa" cls={ckPassou.length ? "alert" : ""} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "4px 0 16px" }}>
          <button className="btn sm primary" onClick={() => irPara("ck_agendar")}>A agendar</button><button className="btn sm" onClick={() => irPara("ck_agenda")}>Agenda</button>
          <button className="btn sm" onClick={() => irPara("ck_confirmar")}>Confirmação de presença</button><button className="btn sm" onClick={() => irPara("ck_produtividade")}>📈 Produtividade</button>
          <button className="btn sm" onClick={() => irPara("ck_mensagens")}>📨 Mensagens e respostas</button></div>
        {/* a mensagem saiu, e aí? sem isso o WhatsApp do checklist era um buraco: dava para ver o envio, não o resultado */}
        <div className="sec-label" style={{ margin: "0 0 8px" }}>📨 Mensagens do WhatsApp do checklist · {de.slice(0, 10) === ate.slice(0, 10) ? "no dia" : "no período"}</div>
        <FunilKommoPeriodo de={de.slice(0, 10)} ate={ate.slice(0, 10)} />
      </>}

      {aba === "vendas" && <PainelGestao de={de} ate={ate} />}
      {aba === "mont" && veMont && <PainelMontagem de={de.slice(0, 10)} ate={ate.slice(0, 10)} dePrev={String(dePrev).slice(0, 10)} atePrev={String(atePrev).slice(0, 10)} />}
    </div>
  );
}

// ---------- Montagem (Exact): agendamentos, montagens efetivadas e pagamentos no período — só a Gestão ----------
async function resumoMont(de: string, ate: string): Promise<any> {
  if (MOCK) return null;
  const { data, error } = await sb.rpc("montagem_resumo", { p_de: de, p_ate: ate }); if (error) throw new Error(error.message); return data;
}
/** O que a montagem tem HOJE — sempre o dia de hoje, independente do período escolhido. */
function MontagemHoje() {
  const [h, setH] = useState<any>(undefined);
  useEffect(() => { if (MOCK) { setH(null); return; }
    let vivo = true;
    (async () => { try { const { data, error } = await sb.rpc("montagem_hoje", {}); if (vivo) setH(error ? null : data); }
                   catch { if (vivo) setH(null); } })();
    return () => { vivo = false; }; }, []);
  if (!h) return null;
  const n = (x: any) => Number(x) || 0;
  const feitas = n(h.feitas), total = n(h.total), pc = total ? Math.round(feitas / total * 100) : 0;
  return <>
    <div className="pb-sub" style={{ margin: "2px 0 6px", fontWeight: 800 }}>
      Hoje · {fmtDate(h.dia)}
      <span style={{ fontWeight: 400, color: "var(--ink-faint)", fontSize: 12, marginLeft: 8 }}>
        agenda do Exact{h.atualizado ? ", lida às " + new Date(h.atualizado).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}
      </span>
    </div>
    <div className="kpis">
      <Kpi n={n(h.montagem)} l="Montagens para hoje" />
      <Kpi n={feitas} l={`Já feitas hoje (${pc}% do dia)`} cls={feitas ? "" : "alert"} />
      <Kpi n={n(h.a_fazer)} l="Ainda por fazer hoje" cls={n(h.a_fazer) ? "alert" : ""} />
      <Kpi n={n(h.assistencia)} l="Assistências para hoje" />
      <Kpi n={n(h.agendados_hoje)} l="Agendamentos de montagem gerados hoje" />
      <Kpi n={n(h.montadores)} l="Montadores com serviço hoje" />
    </div>
  </>;
}

function PainelMontagem({ de, ate, dePrev, atePrev }: { de: string; ate: string; dePrev: string; atePrev: string }) {
  const { irPara } = useApp() as any;
  const [m, setM] = useState<any>(undefined); const [m0, setM0] = useState<any>(null); const [erro, setErro] = useState("");
  useEffect(() => { setM(undefined); resumoMont(de, ate).then(setM).catch(e => { setErro(e.message); setM(null); }); resumoMont(dePrev, atePrev).then(setM0).catch(() => setM0(null)); }, [de, ate, dePrev, atePrev]);
  if (m === undefined) return <><MontagemHoje /><div className="dn-vazio">Carregando a montagem…</div></>;
  if (!m) return <><MontagemHoje /><div className="dn-vazio">{erro || "Os números da montagem aparecem aqui depois que os relatórios do Exact forem enviados (Montagem → Agendamentos e Montagens efetivadas)."}</div></>;
  const n = (x: any) => Number(x) || 0; const p0 = m0 || {};
  const pc = (a: number, b: number) => (b ? Math.round(a / b * 100) : 0);
  const mxT = Math.max(1, ...(m.top_montadores || []).map((x: any) => n(x.total))); const mxA = Math.max(1, ...(m.agendadoras || []).map((x: any) => n(x.n)));
  return <>
    <MontagemHoje />
    <div className="pb-sub" style={{ margin: "10px 0 6px", fontWeight: 800 }}>No período escolhido</div>
    <div className="pb-bigs">
      <Big n={n(m.ag_total)} l={`Agendamentos feitos · ${n(m.ag_montagem)} montagens · ${n(m.ag_assist)} assistências`} a={n(m.ag_total)} b={m0 ? n(p0.ag_total) : null} />
      <Big n={n(m.ef_qtd)} l={`Montagens efetivadas (finalizadas) · ${n(m.ef_assist)} assistências`} a={n(m.ef_qtd)} b={m0 ? n(p0.ef_qtd) : null} cor="var(--st-concluida)" />
      <Big n={fmtMoeda(n(m.ef_total))} l={`A pagar aos montadores (${n(m.ef_montadores)} montadores)`} a={Math.round(n(m.ef_total))} b={m0 ? Math.round(n(p0.ef_total)) : null} />
      <Big n={fmtMoeda(n(m.ag_pagas) * n(m.valor_agend))} l={`Agendadoras · ${n(m.ag_pagas)} agendamentos × ${fmtMoeda(n(m.valor_agend))}`} />
    </div>
    <div className="kpis">
      <Kpi n={fmtMoeda(n(m.ef_produtos))} l="Total das O.S. (produtos)" fs={20} />
      <Kpi n={fmtMoeda(n(m.ef_adicionais))} l="Adicionais pagos" fs={20} />
      <Kpi n={fmtMoeda(n(m.ef_aprovado))} l="✅ Aprovado p/ pagamento" fs={20} />
      <Kpi n={fmtMoeda(n(m.ef_aguardando))} l="⏳ Aguardando aprovação" fs={20} cls={n(m.ef_aguardando) ? "alert" : ""} />
      <Kpi n={pc(n(m.ag_assist), n(m.ag_total)) + "%"} l="Dos agendamentos são assistência" cls={pc(n(m.ag_assist), n(m.ag_total)) >= 40 ? "alert" : ""} />
      <Kpi n={m.prazo_medio == null ? "—" : String(m.prazo_medio).replace(".", ",") + " dias"} l="Prazo médio: agendou → data da montagem" fs={20} />
      <Kpi n={n(m.mont_marcadas)} l={`Montagens marcadas no período (${n(m.mont_marcadas_assist)} assist.)`} />
      <Kpi n={n(m.aguardando_montagem_atras)} l={`“Aguardando montagem” com data já passada (de ${n(m.aguardando_montagem)} aguardando)`} cls={n(m.aguardando_montagem_atras) ? "alert" : ""} />
      <Kpi n={n(m.ag_indisp)} l="Clientes indisponíveis para montagem" />
      <Kpi n={n(m.ag_cancel)} l="Cancelados / rejeitados" />
      {n(m.ef_avulsas) > 0 && <Kpi n={n(m.ef_avulsas)} l="Ordens avulsas (serviço na loja)" />}
    </div>
    <div className="panel-grid">
      <div className="panel"><h3>Montadores que mais receberam</h3>{(m.top_montadores || []).length ? m.top_montadores.map((x: any) => <BarRow key={x.nome} nm={x.nome + " (" + x.n + ")"} pct={n(x.total) / mxT * 100} v={fmtMoeda(n(x.total))} />) : <div className="dn-vazio">Sem montagens efetivadas no período.</div>}</div>
      <div className="panel"><h3>Agendamentos por agendadora</h3>{(m.agendadoras || []).length ? m.agendadoras.map((x: any) => <BarRow key={x.nome} nm={x.nome} pct={n(x.n) / mxA * 100} v={x.n + " · " + fmtMoeda(n(x.n) * n(m.valor_agend))} cor="#c0428a" />) : <div className="dn-vazio">Sem agendamentos no período.</div>}</div>
    </div>
    <div className="pb-per" style={{ marginTop: 6 }}>Dados do Exact: agendamentos até {m.ultimo_agend ? fmtDate(m.ultimo_agend) : "—"} · montagens efetivadas até {m.ultimo_efet ? fmtDate(m.ultimo_efet) : "—"}. Envie os relatórios novos para atualizar.</div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0 16px" }}><button className="btn sm primary" onClick={() => irPara("montagem_agend")}>Agendamentos</button><button className="btn sm" onClick={() => irPara("montagem_pag")}>Montagens efetivadas e pagamento</button></div>
  </>;
}
