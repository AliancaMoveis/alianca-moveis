// Verba de teste (Meta): o Lucas libera uma verba para uma campanha já criada e aprovada; o sistema liga, acompanha e para.
// Regras do piloto automático (a cada passo da rotina):
//  - gasto da campanha chegou na verba → pausa a campanha e encerra o teste (além do limite de gasto gravado na própria campanha);
//  - anúncio que já gastou o mínimo e está com custo por conversa acima do teto (ou sem nenhuma conversa) → pausa o anúncio;
//  - sempre deixa pelo menos um anúncio rodando enquanto houver verba.
import { rpcM, type CtxM } from "./_midia.js";

const META = "https://graph.facebook.com/v21.0";
const CONV = ["onsite_conversion.messaging_conversation_started_7d", "messaging_conversation_started_7d"];

export async function meta(path: string, params: Record<string, string> = {}, escrever = false) {
  const r = await fetch(`${META}/${path}${escrever ? "" : "?" + new URLSearchParams(params)}`, {
    method: escrever ? "POST" : "GET",
    headers: { Authorization: "Bearer " + String(process.env.META_ACCESS_TOKEN || ""), ...(escrever ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(escrever ? { body: new URLSearchParams(params) } : {}), signal: AbortSignal.timeout(30000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error((j.error && (j.error.error_user_msg || j.error.message)) || "O Meta recusou o pedido.");
  return j;
}
const conversas = (acts: any[]) => (acts || []).filter(a => CONV.includes(a.action_type)).reduce((s, a) => s + Number(a.value || 0), 0);

export async function iniciarTeste(c: CtxM, a: { campanha_id: string; verba: number; teto?: number; nome?: string; tarefa_id?: number; gasto_min?: number }) {
  const camp = String(a.campanha_id || ""); if (!/^\d+$/.test(camp)) throw new Error("Campanha inválida.");
  const verba = Number(a.verba); if (!(verba >= 20 && verba <= 50000)) throw new Error("Verba de teste entre R$ 20 e R$ 50.000.");
  const info = await meta(camp, { fields: "id,name,status,account_id" });
  const conta = String(process.env.META_AD_ACCOUNT_ID || "").replace(/^act_/, "");
  if (String(info.account_id) !== conta) throw new Error("Essa campanha não é da conta de anúncios da Aliança.");
  // trava de segurança dentro do próprio Meta: limite de gasto da campanha = verba do teste
  let trava = "limite de gasto gravado na campanha";
  try { await meta(camp, { spend_cap: String(Math.round(verba * 100)) }, true); } catch (e: any) { trava = "sem limite no Meta (" + e.message + ") — o 360 controla pelo gasto"; }
  const [conjs, ads] = await Promise.all([meta(`${camp}/adsets`, { fields: "id,status", limit: "50" }), meta(`${camp}/ads`, { fields: "id,name,status", limit: "100" })]);
  for (const s of conjs.data || []) await meta(s.id, { status: "ACTIVE" }, true);
  for (const ad of ads.data || []) await meta(ad.id, { status: "ACTIVE" }, true);
  await meta(camp, { status: "ACTIVE" }, true);
  const id = await rpcM(c, "orq_teste_salvar", { p: { nome: a.nome || info.name, tarefa_id: a.tarefa_id || null, campanha_id: camp, verba_total: verba, teto_custo_conversa: a.teto || null, gasto_min_pausar: a.gasto_min || 30 } });
  await rpcM(c, "orq_teste_salvar", { p: { id, status: "rodando", anuncios: (ads.data || []).map((x: any) => ({ id: x.id, nome: x.name, status: "ACTIVE", gasto: 0, conversas: 0 })), evento: `Teste iniciado com R$ ${verba.toFixed(2)} (${(ads.data || []).length} anúncio(s)); ${trava}.` } });
  return { ok: true, teste_id: id, anuncios: (ads.data || []).length, trava };
}

export async function pararTeste(c: CtxM, a: { id: number; campanha_id: string; motivo?: string }) {
  await meta(String(a.campanha_id), { status: "PAUSED" }, true);
  await rpcM(c, "orq_teste_salvar", { p: { id: a.id, status: "pausado", evento: "Teste pausado: " + (a.motivo || "pelo Lucas") } });
  return { ok: true };
}

export async function pilotoTestes(c: CtxM) {
  const ativos: any[] = await rpcM(c, "orq_testes_ativos", {});
  const log: string[] = [];
  for (const t of ativos) {
    try {
      const ins = await meta(`${t.campanha_id}/insights`, { level: "ad", fields: "ad_id,ad_name,spend,actions", date_preset: "maximum", limit: "100" });
      const st = await meta(`${t.campanha_id}/ads`, { fields: "id,name,effective_status", limit: "100" });
      const linhas = (st.data || []).map((ad: any) => { const i = (ins.data || []).find((x: any) => x.ad_id === ad.id) || {}; const g = Number(i.spend || 0), cv = conversas(i.actions);
        return { id: ad.id, nome: ad.name, status: ad.effective_status, gasto: g, conversas: cv, custo: cv ? g / cv : null }; });
      const gasto = linhas.reduce((s: number, x: any) => s + x.gasto, 0), conv = linhas.reduce((s: number, x: any) => s + x.conversas, 0);
      const eventos: string[] = [];
      if (gasto >= Number(t.verba_total)) {
        await meta(String(t.campanha_id), { status: "PAUSED" }, true);
        eventos.push(`Verba atingida (R$ ${gasto.toFixed(2)} de R$ ${Number(t.verba_total).toFixed(2)}): campanha pausada.`);
        await rpcM(c, "orq_teste_salvar", { p: { id: t.id, status: "encerrado", gasto, conversas: conv, anuncios: linhas, evento: eventos.join(" ") } });
        log.push(`Teste #${t.id}: encerrado pela verba.`); continue;
      }
      const teto = Number(t.teto_custo_conversa) || 0, min = Number(t.gasto_min_pausar) || 30;
      if (teto > 0) {
        const ativosAd = linhas.filter((x: any) => x.status === "ACTIVE");
        const ruins = ativosAd.filter((x: any) => x.gasto >= min && (x.conversas ? x.custo! > teto : x.gasto >= teto * 1.5)).sort((p: any, q: any) => (q.custo ?? 1e9) - (p.custo ?? 1e9));
        for (const r of ruins) {
          if (linhas.filter((x: any) => x.status === "ACTIVE").length <= 1) break; // sempre um rodando
          await meta(r.id, { status: "PAUSED" }, true); r.status = "PAUSED";
          eventos.push(`Pausei "${r.nome}": R$ ${r.gasto.toFixed(2)} gastos, ${r.conversas} conversa(s)${r.custo ? `, R$ ${r.custo.toFixed(2)} por conversa` : ""} (teto R$ ${teto.toFixed(2)}).`);
        }
      }
      await rpcM(c, "orq_teste_salvar", { p: { id: t.id, gasto, conversas: conv, anuncios: linhas, ...(eventos.length ? { evento: eventos.join(" ") } : {}) } });
      if (eventos.length) log.push(`Teste #${t.id}: ${eventos.join(" ")}`);
    } catch (e: any) {
      await rpcM(c, "orq_teste_salvar", { p: { id: t.id, evento: "Falha ao conferir: " + e.message } }).catch(() => {});
      log.push(`Teste #${t.id}: falha ${e.message}`);
    }
  }
  return log;
}

// ---------- campanhas (para os agentes recomendarem e para os botões de pausar/ligar) ----------
export async function campanhasMeta() {
  const act = String(process.env.META_AD_ACCOUNT_ID || "").replace(/^act_/, "");
  const [cs, s7] = await Promise.all([
    meta(`act_${act}/campaigns`, { fields: "id,name,effective_status,daily_budget", limit: "100", filtering: JSON.stringify([{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED"] }]) }),
    meta(`act_${act}/insights`, { level: "campaign", fields: "campaign_id,spend,actions,ctr", date_preset: "last_7d", limit: "200" }),
  ]);
  const ix: Record<string, any> = {}; (s7.data || []).forEach((x: any) => { ix[x.campaign_id] = x; });
  return (cs.data || []).map((c: any) => { const i = ix[c.id] || {}; const g = Number(i.spend || 0), cv = conversas(i.actions);
    return { id: c.id, nome: c.name, status: c.effective_status, orcamento_dia: c.daily_budget ? Number(c.daily_budget) / 100 : null, gasto_7d: g, conversas_7d: cv, custo_conversa_7d: cv ? Math.round((g / cv) * 100) / 100 : null, ctr_7d: i.ctr ? Number(i.ctr) : null }; });
}
async function daConta(id: string) {
  const info = await meta(id, { fields: "id,name,account_id,effective_status,daily_budget" });
  if (String(info.account_id) !== String(process.env.META_AD_ACCOUNT_ID || "").replace(/^act_/, "")) throw new Error("Essa campanha não é da conta da Aliança.");
  return info;
}
export async function campanhaStatus(id: string, status: "ACTIVE" | "PAUSED") {
  const info = await daConta(id);
  await meta(id, { status }, true);
  return { ok: true, nome: info.name, status };
}
export async function campanhaOrcamento(id: string, valor: number) {
  const info = await daConta(id);
  if (!info.daily_budget) throw new Error("Essa campanha não tem orçamento na campanha (o orçamento está nos conjuntos). Ajuste no Gerenciador.");
  if (!(valor >= 6 && valor <= 20000)) throw new Error("Orçamento diário entre R$ 6 e R$ 20.000.");
  await meta(id, { daily_budget: String(Math.round(valor * 100)) }, true);
  return { ok: true, nome: info.name, de: Number(info.daily_budget) / 100, para: valor };
}
