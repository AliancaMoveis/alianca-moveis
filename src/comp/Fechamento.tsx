// Fechamento do ciclo (29 a 28) de consultores externos e medidores.
// A Gestão gera o fechamento do ciclo → fica gravado (foto do momento) → cada um vê o seu relatório
// (clientes, valores, visitas, comissão…) e a Gestão baixa um Excel único, um consultor embaixo do outro, para o Financeiro.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { MOCK } from "../lib/chat";
import { fmtDate, fmtMoeda, hojeISO } from "../lib/regras";
import { cicloDe, cicloDoMes } from "../lib/ciclo";
import { baixarXlsxGrade, type CelGrade } from "../lib/planilha";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const mesPt = (iso: string) => { const [y, m] = String(iso).split("-").map(Number); return MESES[(m || 1) - 1] + "/" + y; };
const nomeCicloGrande = (ym: string) => (MESES[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4)).toUpperCase();

export type Linha = { cliente: string; valor: number; data: string; venda: string };
export type Fech = {
  uid: string; nome: string; ciclo: string; de: string; ate: string; linhas: Linha[];
  qtdVisitas: number; valorVisita: number; totalVisitas: number; qtdMedidas: number; totalMedidas: number;
  totalVendas: number; comissaoPct: number; comissao: number; auxilio: number; reembolso: number; total: number; oficial: boolean;
  /** visitas/medidas do ciclo anterior pagas neste (só quantidade e valor) */
  complemento?: number; complVisitas?: number; complMedidas?: number; complOrigem?: string; complRascunho?: boolean;
  /** ciclo ainda aberto: é previsão, não o que foi pago */
  previsto?: boolean;
};

/** o período é exatamente um ciclo (29 → 28)? devolve o aaaa-mm */
export function cicloExato(de: string, ate: string): string | null {
  if (!de || !ate) return null; const ym = cicloDe(ate); const [a, b] = cicloDoMes(ym);
  return a === de && b === ate ? ym : null;
}

/** foto do fechamento de uma pessoa no ciclo (mesma conta do Financeiro) */
export function montarFech(R: any, uid: string, ym: string): Fech {
  const [de, ate] = cicloDoMes(ym);
  const e = R.extratoConsultor(uid, de, ate); const cfg = R.cfg();
  const linhas: Linha[] = e.pagamentos.map((p: any) => ({ cliente: String(p.c?.cliente || "").trim(), valor: Number(p.valor) || 0, data: String(p.data || "").slice(0, 10), venda: String(p.numero || "") }))
    .sort((a: Linha, b: Linha) => a.data.localeCompare(b.data) || a.venda.localeCompare(b.venda));
  return {
    uid, nome: R.nomeUser(uid), ciclo: ym, de, ate, linhas,
    qtdVisitas: e.qtdVisitas, valorVisita: Number(cfg.pagamentoVisita) || 0, totalVisitas: e.pagamentoVisitas, qtdMedidas: e.qtdMedidas, totalMedidas: e.pagamentoMedidas,
    totalVendas: e.totalVendido, comissaoPct: Number(cfg.comissaoPct) || 0, comissao: e.comissao, auxilio: e.auxilio, reembolso: e.totalReembolsos, total: e.total, oficial: !!e.oficial,
    ...(e.complemento ? { complemento: e.complemento, complVisitas: e.complVisitas, complMedidas: e.complMedidas, complOrigem: e.complOrigem, complRascunho: !!e.complRascunho } : {}),
  };
}

/** linhas do quadro de resumo (lado direito do relatório) */
function resumo(f: Fech): [string, number, "num" | "moeda", boolean?][] {
  const l: [string, number, "num" | "moeda", boolean?][] = [];
  if (f.qtdVisitas || !f.qtdMedidas) l.push(["TOTAL VISITAS", f.qtdVisitas, "num"], ["TOTAL EM VISITAS", f.totalVisitas, "moeda"]);
  if (f.qtdMedidas) l.push(["TOTAL MEDIDAS", f.qtdMedidas, "num"], ["TOTAL EM MEDIDAS", f.totalMedidas, "moeda"]);
  if (f.complemento) l.push([`COMPLEMENTO DE VISITAS DE ${String(f.complOrigem ? MESES[Number(f.complOrigem.slice(5, 7)) - 1] : "").toUpperCase()} (${(f.complVisitas || 0) + (f.complMedidas || 0)} visitas/medidas)${f.complRascunho ? " · RASCUNHO, ainda não publicado" : ""}`, f.complemento, "moeda"]);
  l.push(["TOTAL VENDAS", f.totalVendas, "moeda"], ["AJUDA DE CUSTO FIXA", f.auxilio, "moeda"], ["COMISSÃO VENDAS", f.comissao, "moeda"], ["REEMBOLSO", f.reembolso, "moeda"], [f.previsto ? "TOTAL PREVISTO (a confirmar)" : "TOTAL A SER PAGO NO MÊS", f.total, "moeda", true]);
  return l;
}

/** Excel: um bloco por pessoa, um embaixo do outro (layout do relatório do Financeiro) */
// comprador = true (Excel do Financeiro): o nome do cliente é o do COMPRADOR no Exact (tela 162), pelo nº da venda.
// O consultor continua vendo o nome do cliente que ele visitou (o do 360).
export async function excelFechamento(lista: Fech[], nomeArq: string, comprador = false) {
  const cels: CelGrade[] = []; const mesclas: string[] = []; let r = 1;
  let nomes: Record<string, string> = {};
  if (comprador && !MOCK) {
    const ns = [...new Set(lista.flatMap(f => f.linhas.map(l => String(l.venda || "")).filter(Boolean)))];
    const { data } = await sb.rpc("venda_nomes_exact", { p_numeros: ns });
    nomes = (data as any) || {};
  }
  const nomeDe = (l: any) => { const n = nomes[String(l.venda || "")]; return n ? n.toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase()) : l.cliente; };
  const B = true;
  lista.forEach(f => {
    cels.push({ r, c: 0, v: f.nome.toUpperCase(), grande: true, alinhar: "center" }); mesclas.push(`A${r}:G${r}`); r++;
    cels.push({ r, c: 0, v: nomeCicloGrande(f.ciclo) + "  ·  ciclo " + fmtDate(f.de) + " a " + fmtDate(f.ate), negrito: true, alinhar: "center" }); mesclas.push(`A${r}:G${r}`); r++;
    const r0 = r;
    ["CLIENTE", "VALOR", "DATA", "VENDA"].forEach((t, c) => cels.push({ r, c, v: t, negrito: true, borda: B, alinhar: c ? "center" : "left" }));
    f.linhas.forEach((l, i) => {
      const rr = r0 + 1 + i;
      cels.push({ r: rr, c: 0, v: nomeDe(l), borda: B }, { r: rr, c: 1, v: l.valor, tipo: "moeda", borda: B }, { r: rr, c: 2, v: l.data, tipo: "data", borda: B, alinhar: "center" }, { r: rr, c: 3, v: l.venda, borda: B, alinhar: "center" });
    });
    if (!f.linhas.length) cels.push({ r: r0 + 1, c: 0, v: "Sem vendas no ciclo", borda: B });
    resumo(f).forEach(([t, v, tipo, neg], i) => cels.push({ r: r0 + i, c: 5, v: t, negrito: true, borda: B }, { r: r0 + i, c: 6, v, tipo, negrito: !!neg, borda: B, alinhar: "right" }));
    r = r0 + Math.max(f.linhas.length + 1, resumo(f).length, 2) + 2;
  });
  if (lista.length > 1) {
    cels.push({ r, c: 0, v: "RESUMO DO FECHAMENTO", grande: true }); r++;
    ["NOME", "VISITAS/MEDIDAS", "COMISSÃO", "AJUDA DE CUSTO", "REEMBOLSO", "", "TOTAL A PAGAR"].forEach((t, c) => t && cels.push({ r, c, v: t, negrito: true, borda: B }));
    r++;
    lista.forEach(f => { cels.push({ r, c: 0, v: f.nome, borda: B }, { r, c: 1, v: f.totalVisitas + f.totalMedidas, tipo: "moeda", borda: B }, { r, c: 2, v: f.comissao, tipo: "moeda", borda: B },
      { r, c: 3, v: f.auxilio, tipo: "moeda", borda: B }, { r, c: 4, v: f.reembolso, tipo: "moeda", borda: B }, { r, c: 6, v: f.total, tipo: "moeda", borda: B, negrito: true }); r++; });
    const s = (k: keyof Fech) => lista.reduce((x, f) => x + (Number(f[k]) || 0), 0);
    cels.push({ r, c: 0, v: "TOTAL GERAL", negrito: true, borda: B }, { r, c: 1, v: s("totalVisitas") + s("totalMedidas"), tipo: "moeda", negrito: true, borda: B }, { r, c: 2, v: s("comissao"), tipo: "moeda", negrito: true, borda: B },
      { r, c: 3, v: s("auxilio"), tipo: "moeda", negrito: true, borda: B }, { r, c: 4, v: s("reembolso"), tipo: "moeda", negrito: true, borda: B }, { r, c: 6, v: s("total"), tipo: "moeda", negrito: true, borda: B });
  }
  await baixarXlsxGrade(nomeArq, "Fechamento", [42, 16, 13, 12, 3, 28, 18], cels, mesclas);
}

/** PDF do relatório de uma pessoa (vendas + resumo), igual ao da tela */
export async function pdfFech(f: Fech, ver = false) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(f.nome.toUpperCase(), 14, 15);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.text(nomeCicloGrande(f.ciclo) + " · ciclo " + fmtDate(f.de) + " a " + fmtDate(f.ate) + (f.previsto ? "  ·  PREVISÃO (ciclo aberto, a confirmar)" : ""), 14, 21);
  autoTable(doc, { startY: 26, head: [["Cliente", "Valor", "Data", "Venda"]],
    body: f.linhas.length ? f.linhas.map(l => [l.cliente, fmtMoeda(l.valor), fmtDate(l.data), l.venda]) : [["Sem vendas no ciclo", "", "", ""]],
    styles: { fontSize: 8, cellPadding: 1.6 }, headStyles: { fillColor: [31, 56, 100], textColor: 255 }, columnStyles: { 1: { halign: "right" } } });
  const y = ((doc as any).lastAutoTable?.finalY || 26) + 8;
  autoTable(doc, { startY: y, body: resumo(f).map(([t, v, tipo, neg]) => [t, tipo === "num" ? String(v) : fmtMoeda(v)]),
    styles: { fontSize: 9, cellPadding: 1.8 }, columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" } },
    didParseCell: (d: any) => { const t = resumo(f)[d.row.index]; if (t && t[3]) { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [230, 236, 245]; } } });
  const h = doc.internal.pageSize.getHeight(), n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text("Aliança Móveis · ALIANÇA 360 · página " + i + " de " + n, 14, h - 6); }
  const nome = `${f.previsto ? "Previsao" : "Fechamento"} ${f.nome} ${f.ciclo}.pdf`;
  if (ver) { const u = doc.output("bloburl"); window.open(String(u), "_blank"); } else doc.save(nome);
}

/** o fechamento salvo (foto do que foi pago) de um ciclo da própria pessoa; null = ainda não fechado ou carregando */
export function useFechSalvo(uid: string, ym: string, ativo = true): Fech | null {
  const [f, setF] = useState<Fech | null>(null);
  useEffect(() => { let vivo = true; setF(null); if (!ativo || !uid || !ym) return; lerFech(ym, uid).then(l => vivo && setF(l[0]?.dados || null)).catch(() => {}); return () => { vivo = false; }; }, [uid, ym, ativo]);
  return f;
}

/** o relatório na tela (igual ao do Financeiro) */
export function RelFech({ f }: { f: Fech }) {
  return (
    <div className="rf">
      <div className="rf-cab"><b>{f.nome}</b><span>{nomeCicloGrande(f.ciclo)} · ciclo {fmtDate(f.de)} a {fmtDate(f.ate)}</span></div>
      <div className="rf-corpo">
        <div className="rf-tab"><table className="dl-tab"><thead><tr><th>Cliente</th><th style={{ textAlign: "right" }}>Valor</th><th>Data</th><th>Venda</th></tr></thead>
          <tbody>{f.linhas.length ? f.linhas.map((l, i) => <tr key={i}><td>{l.cliente}</td><td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoeda(l.valor)}</td><td>{fmtDate(l.data)}</td><td>{l.venda}</td></tr>)
            : <tr><td colSpan={4} className="hint">Sem vendas no ciclo.</td></tr>}</tbody></table></div>
        <div className="rf-res">{resumo(f).map(([t, v, tipo, neg]) => <div key={t} className={neg ? "tot" : ""}><span>{t}</span><b>{tipo === "num" ? v : fmtMoeda(v)}</b></div>)}
          {f.oficial && <small className="hint">Visitas: nº oficial do ciclo · {fmtMoeda(f.valorVisita)} cada · comissão {String(f.comissaoPct).replace(".", ",")}%</small>}</div>
      </div>
    </div>
  );
}

async function lerFech(ciclo?: string, uid?: string) {
  if (MOCK) return [] as any[];
  let q = sb.from("fechamento_campo").select("ciclo,usuario_id,dados,gerado_em,gerado_por").order("ciclo", { ascending: false });
  if (ciclo) q = q.eq("ciclo", ciclo); if (uid) q = q.eq("usuario_id", uid);
  const { data, error } = await q.limit(400); if (error) throw error;
  return (data || []) as { ciclo: string; usuario_id: string; dados: Fech; gerado_em: string; gerado_por: string }[];
}

/** O ciclo do período já foi fechado pela Gestão (foto gravada que vai para o Financeiro)?
 *  Serve para nunca chamar de "a receber" um valor que ainda pode mudar: enquanto o ciclo está
 *  aberto o número é PREVISÃO — venda pode ser cancelada, corrigida ou entrar depois.
 *  fechado: null = carregando · false = aberto (ou o período nem é um ciclo) · true = fechado. */
export function useCicloFechado(de: string, ate: string) {
  const ym = cicloExato(de, ate);
  const [f, setF] = useState<any[] | null>(null);
  useEffect(() => { let vivo = true; setF(null); if (!ym) return; lerFech(ym).then(l => vivo && setF(l)).catch(() => vivo && setF([])); return () => { vivo = false; }; }, [ym]);
  const fechado = !ym ? false : f === null ? null : f.length > 0;
  return { ym, fechado, em: f && f[0] ? f[0].gerado_em : "" };
}

/** rótulo honesto para o total de pagamento, conforme o ciclo esteja aberto ou fechado */
export function rotuloPagamento(fechado: boolean | null) {
  return fechado === true
    ? { l: "Total a receber (ciclo fechado)", cor: "var(--st-concluida)" }
    : { l: "Previsto — ainda não fechado", cor: "var(--warn)" };
}

// ---------- Gestão (no Financeiro, com o período = um ciclo) ----------
export function FechamentoGestao({ de, ate, pessoas }: { de: string; ate: string; pessoas: any[] }) {
  const { R, executar: ex } = useApp() as any;
  const ym = cicloExato(de, ate);
  const [salvos, setSalvos] = useState<any[] | null>(null); const [tick, setTick] = useState(0); const [ver, setVer] = useState("");
  useEffect(() => { let vivo = true; setSalvos(null); if (!ym) return; lerFech(ym).then(l => vivo && setSalvos(l)).catch(() => vivo && setSalvos([])); return () => { vivo = false; }; }, [ym, tick]);
  if (!ym) return <div className="panel" style={{ marginBottom: 16 }}><h3>🔒 Fechamento do ciclo</h3><div className="hint">Escolha um ciclo completo (dia 29 ao dia 28) no período acima para gerar o fechamento e o Excel do Financeiro.</div></div>;
  const previa = pessoas.map(u => montarFech(R, u.id, ym)).filter(f => f.total > 0 || f.linhas.length).sort((a, b) => a.nome.localeCompare(b.nome));
  const feitos = (salvos || []).map(s => s.dados).sort((a, b) => a.nome.localeCompare(b.nome));
  const lista = feitos.length ? feitos : previa;
  const total = lista.reduce((s, f) => s + f.total, 0);
  const gerar = () => {
    if (!previa.length) return;
    if (!confirm(`${feitos.length ? "REFAZER" : "Gerar"} o fechamento de ${nomeCicloGrande(ym)} (ciclo ${fmtDate(de)} a ${fmtDate(ate)})?\n\n${previa.map(f => "• " + f.nome + ": " + fmtMoeda(f.total)).join("\n")}\n\nTotal ${fmtMoeda(previa.reduce((s, f) => s + f.total, 0))}.\nDepois de gerado, cada um vê o seu relatório no Financeiro.`)) return;
    ex(async () => {
      const eu = R.currentUserId;
      if (feitos.length) { const { error } = await sb.from("fechamento_campo").delete().eq("ciclo", ym); if (error) throw error; }
      const { error } = await sb.from("fechamento_campo").insert(previa.map(f => ({ ciclo: ym, usuario_id: f.uid, dados: f, gerado_por: eu })));
      if (error) throw error;
    }, "Fechamento gerado — cada um já vê o seu relatório").then(() => setTick(t => t + 1));
  };
  const desfazer = () => { if (!confirm("Desfazer o fechamento deste ciclo? Os relatórios somem para os consultores.")) return;
    ex(async () => { const { error } = await sb.from("fechamento_campo").delete().eq("ciclo", ym); if (error) throw error; }, "Fechamento desfeito").then(() => setTick(t => t + 1)); };
  const s0 = salvos && salvos[0];
  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <h3>🔒 Fechamento de {nomeCicloGrande(ym)} <span className="hint" style={{ fontWeight: 400 }}>ciclo {fmtDate(de)} a {fmtDate(ate)}</span></h3>
      {salvos === null ? <div className="empty">Carregando…</div> : <>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "6px 0 12px" }}>
          {feitos.length ? <span className="pill" style={{ background: "var(--tn-green)", color: "var(--tn-green-i)", fontWeight: 800 }}>✅ Fechado em {new Date(s0.gerado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{s0.gerado_por ? " por " + R.nomeUser(s0.gerado_por) : ""}</span>
            : <span className="pill" style={{ background: "var(--tn-amber)", color: "var(--tn-amber-i)", fontWeight: 800 }}>Prévia — ainda não fechado</span>}
          <b>{lista.length} pessoa(s) · {fmtMoeda(total)}</b>
          <button className="btn primary" onClick={gerar} disabled={!previa.length}>{feitos.length ? "↻ Refazer fechamento" : "🔒 Gerar fechamento"}</button>
          <button className="btn" onClick={() => excelFechamento(lista, `Fechamento consultores ${ym}${feitos.length ? "" : " (PRÉVIA)"}.xlsx`, true)} disabled={!lista.length}>📥 Excel para o Financeiro{feitos.length ? "" : " (prévia)"}</button>
          {feitos.length > 0 && <button className="btn ghost sm" onClick={desfazer}>Desfazer</button>}
        </div>
        <table className="dl-tab"><thead><tr><th>Nome</th><th>Visitas/medidas</th><th>Vendas</th><th>Comissão</th><th>Ajuda de custo</th><th>Reembolso</th><th>Total a pagar</th></tr></thead>
          <tbody>{lista.map(f => [<tr key={f.nome} onClick={() => setVer(ver === f.nome ? "" : f.nome)} style={{ cursor: "pointer" }}>
            <td><b>{f.nome}</b> <span className="hint">{ver === f.nome ? "▾" : "▸"}</span></td><td>{fmtMoeda(f.totalVisitas + f.totalMedidas)} <small className="hint">({f.qtdVisitas + f.qtdMedidas})</small></td><td>{fmtMoeda(f.totalVendas)}</td>
            <td>{fmtMoeda(f.comissao)}</td><td>{fmtMoeda(f.auxilio)}</td><td>{fmtMoeda(f.reembolso)}</td><td style={{ fontWeight: 800 }}>{fmtMoeda(f.total)}</td></tr>,
            ver === f.nome && <tr key={f.nome + "d"}><td colSpan={7}><RelFech f={f} /></td></tr>])}</tbody></table>
      </>}
    </div>
  );
}

// ---------- Financeiro: o fechamento como está, só para ver e baixar o Excel (sem gerar, refazer ou desfazer) ----------
export function FechamentoLeitura() {
  const { R } = useApp() as any;
  // 30/12/2026: o Financeiro (Salete, Patrícia) vê só o RESUMO — nome, total a pagar e conta; a Gestão vê o detalhe
  // Patrícia (controle) vê o relatório inteiro e devolve correções; a Salete só paga: vê o resumo
  const soResumo = !R.ehGestao() && !R.temAcesso("fechamento_detalhe") && !R.mySetores().includes("controle");
  const [l, setL] = useState<any[] | null>(null); const [erro, setErro] = useState(""); const [ym, setYm] = useState(""); const [ver, setVer] = useState("");
  useEffect(() => { lerFech().then(r => { setL(r); setYm(r[0]?.ciclo || ""); }).catch(e => { setErro(e.message || "Sem acesso"); setL([]); }); }, []);
  if (l === null) return <div className="empty">Carregando…</div>;
  if (erro) return <div className="empty">{erro}</div>;
  if (!l.length) return <div className="panel"><div className="hint">Nenhum fechamento de consultores e medidores enviado ainda.</div></div>;
  const ciclos = Array.from(new Set(l.map(x => x.ciclo as string)));
  const sel = l.filter(x => x.ciclo === ym); const lista = sel.map(x => x.dados as Fech).sort((a, b) => a.nome.localeCompare(b.nome));
  const total = lista.reduce((t, f) => t + f.total, 0); const s0 = sel[0];
  return (
    <div className="panel">
      <div className="subnav" style={{ margin: "0 0 12px" }}>{ciclos.map(c => <button key={c} className={ym === c ? "on" : ""} onClick={() => { setYm(c); setVer(""); }}>{nomeCicloGrande(c)}</button>)}</div>
      <h3>🔒 Fechamento de {nomeCicloGrande(ym)} <span className="hint" style={{ fontWeight: 400 }}>ciclo {fmtDate(lista[0]?.de)} a {fmtDate(lista[0]?.ate)}</span></h3>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "6px 0 12px" }}>
        <span className="pill" style={{ background: "var(--tn-green)", color: "var(--tn-green-i)", fontWeight: 800 }}>✅ Fechado em {new Date(s0.gerado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
        <b>{lista.length} pessoa(s) · {fmtMoeda(total)}</b>
        <button className="btn" onClick={() => excelFechamento(lista, `Fechamento consultores ${ym}.xlsx`, true)}>📥 Excel para o Financeiro</button>
      </div>
      {soResumo ? <table className="dl-tab" style={{ maxWidth: 720 }}><thead><tr><th>Nome</th><th style={{ textAlign: "right" }}>Total a pagar</th><th>Conta para pagamento</th></tr></thead>
        <tbody>{lista.map(f => <tr key={f.nome}><td>{f.nome}</td><td style={{ textAlign: "right" }}>{fmtMoeda(f.total)}</td><td className="hint">a cadastrar</td></tr>)}</tbody>
        <tfoot><tr><td><b>TOTAL GERAL</b></td><td style={{ textAlign: "right" }}><b>{fmtMoeda(total)}</b></td><td></td></tr></tfoot></table> :
      <table className="dl-tab"><thead><tr><th>Nome</th><th>Visitas/medidas</th><th>Vendas</th><th>Comissão</th><th>Ajuda de custo</th><th>Reembolso</th><th>Total a pagar</th></tr></thead>
        <tbody>{lista.map(f => [<tr key={f.nome} onClick={() => setVer(ver === f.nome ? "" : f.nome)} style={{ cursor: "pointer" }}>
          <td><b>{f.nome}</b> <span className="hint">{ver === f.nome ? "▾" : "▸"}</span></td><td>{fmtMoeda(f.totalVisitas + f.totalMedidas)} <small className="hint">({f.qtdVisitas + f.qtdMedidas})</small></td><td>{fmtMoeda(f.totalVendas)}</td>
          <td>{fmtMoeda(f.comissao)}</td><td>{fmtMoeda(f.auxilio)}</td><td>{fmtMoeda(f.reembolso)}</td><td style={{ fontWeight: 800 }}>{fmtMoeda(f.total)}</td></tr>,
          ver === f.nome && <tr key={f.nome + "d"}><td colSpan={7}><RelFech f={f} /></td></tr>])}</tbody></table>}
    </div>
  );
}

// ---------- a própria pessoa (ou a Gestão olhando o extrato de alguém): relatórios dos ciclos fechados ----------
export function FechamentoMeu({ uid, movel }: { uid: string; movel?: boolean }) {
  const { R } = useApp() as any;
  const [lista, setLista] = useState<any[] | null>(null); const [ab, setAb] = useState("");
  useEffect(() => { let vivo = true; lerFech(undefined, uid).then(l => { if (vivo) { setLista(l); setAb(""); } }).catch(() => vivo && setLista([])); return () => { vivo = false; }; }, [uid]);
  if (!lista) return null;
  // ciclo em aberto aparece junto, marcado como previsão (a confirmar)
  const ymAberto = cicloDe(hojeISO());
  // 30/12/2026: o ciclo que acabou de terminar, enquanto a Gestão ainda não gerou o fechamento, aparece como previsão (igual ao que a Gestão vê)
  const ymAnt = (() => { const [y, m] = ymAberto.split("-").map(Number); const d = new Date(Date.UTC(y, m - 2, 15)); return d.toISOString().slice(0, 7); })();
  const prev = [ymAberto, ymAnt].filter(ym => !lista.some(x => x.ciclo === ym)).map(ym => ({ ciclo: ym, previsto: true, dados: { ...montarFech(R, uid, ym), previsto: true } }));
  const todos = [...prev, ...lista];
  // abre no último ciclo encerrado (o que está sendo pago agora), igual à tela da Gestão
  const sel = ab || todos.find(x => x.ciclo !== ymAberto)?.ciclo || todos[0]?.ciclo;
  const f = todos.find(x => x.ciclo === sel)?.dados as Fech | undefined;
  return (
    <div className={movel ? "mv-bloco" : "panel"} style={movel ? undefined : { marginBottom: 16 }}>
      {movel ? <div className="mv-bloco-t">Fechamento</div> : <h3>🔒 Fechamento do ciclo</h3>}
      <div className="fc-hist" style={{ marginBottom: 8 }}>{todos.map(x => <button key={x.ciclo} className={"fc-h" + (sel === x.ciclo ? " on" : "")} onClick={() => setAb(sel === x.ciclo ? "-" : x.ciclo)}>{x.previsto ? "⏳ " : ""}{mesPt(x.ciclo + "-01")}{x.previsto ? " (previsto)" : ""}: <b>{fmtMoeda(x.dados.total)}</b></button>)}</div>
      {f && f.previsto && <div className="hint" style={{ marginBottom: 6 }}>{sel === ymAberto ? "⏳ Ciclo ainda aberto: são os clientes e valores previstos até hoje. Só vira pagamento depois que a Gestão confirmar e fechar (dia 28)." : "⏳ Ciclo encerrado, em conferência pela Gestão: pode mudar até o fechamento ser gerado."}</div>}
      {f && <><RelFech f={f} /><div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn sm" onClick={() => pdfFech(f, true).catch(e => alert("Não foi possível abrir o PDF: " + e.message))}>👁 Ver PDF</button>
        <button className="btn sm primary" onClick={() => pdfFech(f).catch(e => alert("Não foi possível gerar o PDF: " + e.message))}>⬇ Baixar PDF</button>
        <button className="btn sm" onClick={() => excelFechamento([f], `${f.previsto ? "Previsao" : "Fechamento"} ${f.nome} ${f.ciclo}.xlsx`)}>📥 Excel</button></div></>}
    </div>
  );
}
