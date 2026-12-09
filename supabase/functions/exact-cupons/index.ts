// Checklist · relatório "Exportar Cupons" do Exact (aba Checklist › Tickets).
//
// Rota descoberta em 09/12/2026 ouvindo o próprio botão do Exact (o front chama
// api-alianca.codr.software; a mesma rota responde no host que o 360 já usa, com o mesmo token):
//   GET /tickets/checklist-coupon-sales-report?start=AAAA-MM-DD&end=AAAA-MM-DD
//   → { data: "<CSV>" }  com colunas DtaHrInc, ID, RazSocCli, CPFCNPJCli, PossuiMedicao,
//     PossuiAnexo, ValorCupons, SitTatico, …
//
// O relatório lista as vendas que subiram no Tático com produto do tipo CUPOM. Em geral viram
// checklist, mas parte delas NÃO virou ticket — falta anexo, venda duplicada, etc. Por isso o
// cruzamento com o 360 não é pelo número da venda (quando duplica, uma das duas não subiu e o
// número não serve de chave): é por CPF/CNPJ e, na falta dele, pelo nome do cliente.
//
// O relatório é pesado: 9 dias deram 504 no gateway do Exact e 2 dias responderam na hora. Por
// isso o período é FATIADO em janelas curtas e juntado aqui.
//
// Ações:
//   {acao:"cabecalho", de, ate}   → só a primeira linha do CSV. Nenhum dado de cliente.
//   {acao:"baixar", de, ate}      → baixa o período inteiro (fatiado) e grava via _ck_cupons_aplicar.
// Cabeçalho: x-exact-segredo.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const ROTA = "/tickets/checklist-coupon-sales-report";
const DIAS_POR_FATIA = 2;          // medido: 2 dias responde, 9 dias dá 504
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const dia = (d: Date) => d.toISOString().slice(0, 10);

/** o relatório vem como { data: "<CSV>" }; devolve o CSV cru */
async function baixarCsv(token: string, de: string, ate: string): Promise<string> {
  const r = await fetch(`${API}${ROTA}?start=${de}&end=${ate}`, { headers: { Authorization: "Bearer " + token } });
  const txt = await r.text();
  if (!r.ok) throw new Error(`GET ${ROTA} ${de}..${ate} → ${r.status} ${txt.slice(0, 160)}`);
  try { const j = JSON.parse(txt); return typeof j?.data === "string" ? j.data : typeof j === "string" ? j : txt; }
  catch { return txt; }
}

/** CSV com aspas e separador , ou ; — devolve as linhas já em campos */
function lerCsv(csv: string): string[][] {
  const texto = String(csv || "").replace(/^﻿/, "");
  const cab = (texto.split(/\r?\n/)[0] || "");
  const sep = (cab.match(/;/g) || []).length > (cab.match(/,/g) || []).length ? ";" : ",";
  const linhas: string[][] = []; let campo = ""; let linha: string[] = []; let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n") { linha.push(campo); campo = ""; if (linha.some(x => x.trim())) linhas.push(linha); linha = []; }
    else if (c !== "\r") campo += c;
  }
  linha.push(campo);
  if (linha.some(x => x.trim())) linhas.push(linha);
  return linhas;
}

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);

  const b: any = await req.json().catch(() => ({}));
  const de = String(b.de || "").slice(0, 10), ate = String(b.ate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate)) return json({ erro: "período inválido" }, 400);

  /* ── só o cabeçalho, para mapear as colunas sem ver cliente ── */
  if (b.acao === "cabecalho") {
    const csv = await baixarCsv(token, de, ate);
    const l = lerCsv(csv);
    return json({ ok: true, colunas: l[0] || [], linhas: Math.max(0, l.length - 1) });
  }

  /* ── baixar o período inteiro, fatiado ── */
  if (b.acao === "baixar") {
    const ini = new Date(de + "T12:00:00Z"), fim = new Date(ate + "T12:00:00Z");
    if (fim < ini) return json({ erro: "período invertido" }, 400);
    const passo = Math.max(1, Math.min(31, Number(b.dias) || DIAS_POR_FATIA));
    const fatias: [string, string][] = [];
    for (let d = new Date(ini); d <= fim; d.setUTCDate(d.getUTCDate() + passo)) {
      const f = new Date(d); f.setUTCDate(f.getUTCDate() + passo - 1);
      fatias.push([dia(d), dia(f > fim ? fim : f)]);
    }
    if (fatias.length > 40) return json({ erro: `período grande demais (${fatias.length} fatias). Peça por mês.` }, 400);

    let colunas: string[] = []; const linhas: string[][] = []; const falhas: any[] = [];
    for (const [d1, d2] of fatias) {
      try {
        const l = lerCsv(await baixarCsv(token, d1, d2));
        if (!l.length) continue;
        if (!colunas.length) colunas = l[0];
        for (let i = 1; i < l.length; i++) linhas.push(l[i]);
      } catch (x: any) { falhas.push({ de: d1, ate: d2, erro: String(x.message || x).slice(0, 200) }); }
    }
    if (!colunas.length && falhas.length) return json({ erro: "não consegui baixar o relatório", falhas }, 502);

    const regs = linhas.map(l => Object.fromEntries(colunas.map((c, i) => [String(c).trim(), (l[i] ?? "").trim()])));
    const { data, error } = await sb.rpc("_ck_cupons_aplicar", { p_regs: regs, p_de: de, p_ate: ate });
    if (error) return json({ erro: error.message }, 500);
    await sb.from("exact_log").insert({ tipo: "ck-cupons", ok: !falhas.length, detalhe: JSON.stringify({ de, ate, fatias: fatias.length, lidas: regs.length, falhas, r: data }).slice(0, 2000) });
    return json({ ok: true, lidas: regs.length, fatias: fatias.length, falhas, ...(data || {}) });
  }

  return json({ erro: "ação desconhecida" }, 400);
});
