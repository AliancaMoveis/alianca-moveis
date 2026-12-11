// ALIANÇA 360 — conexão direta com o Meta Ads e o Google Ads (credenciais do app aprovado do Elyon, guardadas só no Vercel).
// - status: confere se as chaves funcionam (conta, páginas com WhatsApp, validade do token) — sem nunca devolver chave.
// - cidades: busca de cidade para segmentação do Meta.
// - meta_publicar: cria campanha de clique para WhatsApp TODA PAUSADA (imagem → campanha → conjunto → criativos → anúncios),
//   no mesmo padrão do Elyon. O Lucas confere no Gerenciador e liga. Nada é ativado aqui.
// Só quem vê anúncios (Lucas, Gestão, proprietário) — conferido no banco (orq_estado / _ve_anuncios).

import { baixarBase64 } from "./_midia.js";
import { iniciarTeste, pararTeste, campanhaStatus, campanhaOrcamento } from "./_testes.js";

export const config = { maxDuration: 120 };

const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://byunwadtkvgwqnlxhpcn.supabase.co";
const SUPA_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_ONP-uDLUTJruInBWEfaabA_2kn_OQrc";
const META = "https://graph.facebook.com/v21.0";
const env = (k: string) => String(process.env[k] || "").trim();
const conta = () => env("META_AD_ACCOUNT_ID").replace(/^act_/, "");

async function rpcUser(token: string, fn: string, args: any) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SUPA_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const j: any = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && j.message) || "Erro no banco");
  return j;
}

class ErroMeta extends Error { constructor(m: string, public detalhe?: any) { super(m); } }
async function meta(path: string, params: Record<string, string> = {}, escrever = false) {
  const token = env("META_ACCESS_TOKEN");
  const url = `${META}/${path}${escrever ? "" : "?" + new URLSearchParams(params)}`;
  const r = await fetch(url, {
    method: escrever ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, ...(escrever ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(escrever ? { body: new URLSearchParams(params) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    throw new ErroMeta(e.error_user_msg || e.message || "O Meta recusou o pedido.", { code: e.code, subcode: e.error_subcode, tipo: e.type });
  }
  return j;
}

async function refreshGoogle() {
  // o botão "Conectar Google" grava o token certo no banco; senão usa o do Vercel
  try {
    const r = await fetch(`${SUPA_URL}/rest/v1/rpc/orq_segredo_ler`, { method: "POST", headers: { apikey: SUPA_KEY, Authorization: "Bearer " + SUPA_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_seg: env("ORQ_SEGREDO"), p_chave: "google_refresh_token" }) });
    const v = await r.json().catch(() => null); if (r.ok && typeof v === "string" && v) return v;
  } catch { /* */ }
  return env("GOOGLE_REFRESH_TOKEN");
}
async function googleToken() {
  const rt = await refreshGoogle();
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: rt, grant_type: "refresh_token" }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("Google recusou o login: " + (j.error_description || j.error || r.status));
  return j.access_token as string;
}
async function googleBusca(gaql: string) {
  const cid = env("GOOGLE_ADS_CUSTOMER_ID").replace(/\D/g, "");
  const tok = await googleToken();
  const h: Record<string, string> = { Authorization: "Bearer " + tok, "developer-token": env("GOOGLE_ADS_DEVELOPER_TOKEN"), "Content-Type": "application/json" };
  if (env("GOOGLE_ADS_LOGIN_CUSTOMER_ID")) h["login-customer-id"] = env("GOOGLE_ADS_LOGIN_CUSTOMER_ID").replace(/\D/g, "");
  const r = await fetch(`https://googleads.googleapis.com/v21/customers/${cid}/googleAds:search`, { method: "POST", headers: h, body: JSON.stringify({ query: gaql }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const det = j?.error?.details?.[0]?.errors?.[0];
    throw new Error("Google Ads: " + (det?.message || j?.error?.message || r.status));
  }
  return j.results || [];
}

async function status() {
  const out: any = { meta: { configurado: !!(env("META_ACCESS_TOKEN") && conta()) }, google: { configurado: !!(env("GOOGLE_ADS_DEVELOPER_TOKEN") && env("GOOGLE_CLIENT_ID") && env("GOOGLE_ADS_CUSTOMER_ID")) } };
  if (out.meta.configurado) {
    try {
      const [eu, ct, pg] = await Promise.all([
        meta("me", { fields: "id,name" }),
        meta(`act_${conta()}`, { fields: "id,name,account_status,currency,disable_reason,amount_spent,spend_cap" }),
        meta(`act_${conta()}/promote_pages`, { fields: "id,name,whatsapp_number", limit: "50" }).catch(() => ({ data: [] })),
      ]);
      out.meta = { ...out.meta, ok: true, usuario: eu.name, conta: { id: ct.id, nome: ct.name, ativa: Number(ct.account_status) === 1, moeda: ct.currency },
        paginas: (pg.data || []).map((p: any) => ({ id: p.id, nome: p.name, whatsapp: p.whatsapp_number || null })) };
      if (env("META_APP_ID") && env("META_APP_SECRET")) {
        const dbg = await fetch(`${META}/debug_token?input_token=${encodeURIComponent(env("META_ACCESS_TOKEN"))}&access_token=${encodeURIComponent(env("META_APP_ID") + "|" + env("META_APP_SECRET"))}`).then(r => r.json()).catch(() => null);
        const d = dbg && dbg.data;
        if (d) out.meta.token = { valido: !!d.is_valid, tipo: d.type, expira: d.expires_at ? new Date(d.expires_at * 1000).toISOString() : null, permissoes: d.scopes || [], app_confere: String(d.app_id) === env("META_APP_ID") };
      }
    } catch (e: any) { out.meta = { ...out.meta, ok: false, erro: e.message, detalhe: e.detalhe }; }
  }
  if (out.google.configurado) {
    try {
      const rs = await googleBusca("SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager, customer.status FROM customer LIMIT 1");
      const c = rs[0]?.customer || {};
      out.google = { ...out.google, ok: true, conta: { id: c.id, nome: c.descriptiveName, moeda: c.currencyCode, gerente: !!c.manager, status: c.status } };
    } catch (e: any) { out.google = { ...out.google, ok: false, erro: e.message }; }
  }
  return out;
}

// campanhas do Meta com orçamento e resultado (7 dias e mês) — para o painel de verbas
const CONV = ["onsite_conversion.messaging_conversation_started_7d", "messaging_conversation_started_7d"];
async function campanhas() {
  const act = conta(); if (!/^\d+$/.test(act)) throw new Error("META_AD_ACCOUNT_ID não configurado.");
  const [cs, s7, sm] = await Promise.all([
    meta(`act_${act}/campaigns`, { fields: "id,name,status,effective_status,objective,daily_budget,lifetime_budget,spend_cap,created_time,adsets.limit(50){daily_budget,lifetime_budget,effective_status}", limit: "100", filtering: JSON.stringify([{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "IN_PROCESS", "WITH_ISSUES"] }]) }),
    meta(`act_${act}/insights`, { level: "campaign", fields: "campaign_id,spend,actions,clicks,impressions", date_preset: "last_7d", limit: "200" }),
    meta(`act_${act}/insights`, { level: "campaign", fields: "campaign_id,spend,actions", date_preset: "this_month", limit: "200" }),
  ]);
  const conv = (a: any[]) => (a || []).filter((x: any) => CONV.includes(x.action_type)).reduce((t: number, x: any) => t + Number(x.value || 0), 0);
  const ix = (arr: any[]) => { const m: Record<string, any> = {}; (arr || []).forEach((x: any) => { m[x.campaign_id] = x; }); return m; };
  const i7 = ix(s7.data), im = ix(sm.data);
  return (cs.data || []).map((c: any) => {
    const ads = c.adsets?.data || [];
    const orcDia = c.daily_budget ? Number(c.daily_budget) / 100 : ads.filter((a: any) => a.effective_status === "ACTIVE").reduce((t: number, a: any) => t + (Number(a.daily_budget) || 0) / 100, 0);
    const g7 = Number(i7[c.id]?.spend || 0), c7 = conv(i7[c.id]?.actions), gm = Number(im[c.id]?.spend || 0), cm = conv(im[c.id]?.actions);
    return { id: c.id, nome: c.name, status: c.effective_status, objetivo: c.objective, orcamento_dia: Math.round(orcDia * 100) / 100, cbo: !!c.daily_budget,
      limite_gasto: c.spend_cap ? Number(c.spend_cap) / 100 : null, gasto_7d: g7, conversas_7d: c7, custo_conversa_7d: c7 ? Math.round((g7 / c7) * 100) / 100 : null,
      gasto_mes: gm, conversas_mes: cm, cliques_7d: Number(i7[c.id]?.clicks || 0), impressoes_7d: Number(i7[c.id]?.impressions || 0), criada: c.created_time };
  }).sort((a: any, b: any) => (b.status === "ACTIVE" ? 1 : 0) - (a.status === "ACTIVE" ? 1 : 0) || b.gasto_7d - a.gasto_7d);
}

async function cidades(q: string) {
  const j = await meta("search", { type: "adgeolocation", location_types: '["city"]', q, limit: "15", locale: "pt_BR" });
  return (j.data || []).filter((c: any) => c.country_code === "BR").map((c: any) => ({ key: String(c.key), nome: `${c.name} - ${c.region}` }));
}

async function publicarMeta(b: any) {
  const act = conta(); if (!/^\d+$/.test(act)) throw new Error("META_AD_ACCOUNT_ID não configurado.");
  const nome = String(b.nome || "").trim().slice(0, 120); if (!nome) throw new Error("Dê um nome à campanha.");
  const orc = Number(b.orcamento_dia); if (!(orc >= 6 && orc <= 2000)) throw new Error("Orçamento diário entre R$ 6 e R$ 2.000.");
  const pageId = String(b.page_id || ""); if (!/^\d+$/.test(pageId)) throw new Error("Escolha a página.");
  const cids: any[] = Array.isArray(b.cidades) ? b.cidades.filter((c: any) => /^\d+$/.test(String(c.key))).slice(0, 10) : [];
  if (!cids.length) throw new Error("Escolha ao menos uma cidade.");
  const raio = Math.min(80, Math.max(10, Number(b.raio_km) || 17));
  const idMin = Math.min(65, Math.max(18, Number(b.idade_min) || 22)), idMax = Math.min(65, Math.max(idMin, Number(b.idade_max) || 60));
  const anuncios: any[] = (Array.isArray(b.anuncios) ? b.anuncios : []).filter((a: any) => String(a.texto || "").trim()).slice(0, 5);
  if (!anuncios.length) throw new Error("Coloque ao menos um texto de anúncio.");
  let img = String(b.imagem_base64 || "").replace(/^data:image\/\w+;base64,/, "");
  if (!img && b.imagem_path) img = (await baixarBase64(String(b.imagem_path))).base64; // peça da galeria
  if (img.length < 1000) throw new Error("Envie a imagem do anúncio.");
  if (img.length > 6_000_000) throw new Error("Imagem grande demais (máx. ~4 MB).");

  const page = await meta(pageId, { fields: "id,name,whatsapp_number" });
  // o número pode não vir pela página (WhatsApp ligado pela conta do WhatsApp Business): aceita o número informado na tela
  const zap = String(page.whatsapp_number || b.whatsapp || "").replace(/\D/g, "");
  if (zap.length < 12) throw new Error(`Informe o número do WhatsApp dos anúncios (com 55 e DDD) — a página ${page.name} não devolveu o número.`);

  const recibos: any[] = [];
  try {
    const up = await meta(`act_${act}/adimages`, { bytes: img }, true);
    const hash = (Object.values(up.images || {})[0] as any)?.hash; if (!hash) throw new Error("O Meta não confirmou a imagem.");
    recibos.push({ tipo: "imagem", id: hash });
    const camp = await meta(`act_${act}/campaigns`, { name: `${nome} · 360`, objective: "OUTCOME_ENGAGEMENT", status: "PAUSED", special_ad_categories: "[]" }, true);
    recibos.push({ tipo: "campanha", id: camp.id });
    const targeting = { age_min: idMin, age_max: idMax, geo_locations: { cities: cids.map((c: any) => ({ key: String(c.key), radius: raio, distance_unit: "kilometer" })) }, publisher_platforms: ["facebook", "instagram"], facebook_positions: ["feed", "story"], instagram_positions: ["stream", "story", "reels"] };
    const conj = await meta(`act_${act}/adsets`, {
      name: `${nome} · ${cids.map((c: any) => String(c.nome || "").split(" - ")[0]).join(", ").slice(0, 60)}`,
      campaign_id: camp.id, daily_budget: String(Math.round(orc * 100)), billing_event: "IMPRESSIONS", optimization_goal: "CONVERSATIONS",
      destination_type: "WHATSAPP", promoted_object: JSON.stringify({ page_id: pageId }), bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      targeting: JSON.stringify(targeting), status: "PAUSED",
    }, true);
    recibos.push({ tipo: "conjunto", id: conj.id });
    const link = `https://wa.me/${zap}`;
    for (const [i, a] of anuncios.entries()) {
      const cr = await meta(`act_${act}/adcreatives`, {
        name: `${nome} · variação ${i + 1}`,
        object_story_spec: JSON.stringify({ page_id: pageId, link_data: { message: String(a.texto).slice(0, 2000), link, name: String(a.titulo || "").slice(0, 80), description: String(a.descricao || "").slice(0, 120), image_hash: hash,
          call_to_action: { type: "WHATSAPP_MESSAGE", value: { link, app_destination: "WHATSAPP" } } } }),
      }, true);
      recibos.push({ tipo: "criativo", id: cr.id });
      const ad = await meta(`act_${act}/ads`, { name: `${nome} · ${i + 1}`, adset_id: conj.id, creative: JSON.stringify({ creative_id: cr.id }), status: "PAUSED" }, true);
      recibos.push({ tipo: "anuncio", id: ad.id });
    }
    return { ok: true, status: "pausada", campanha_id: camp.id, recibos, gerenciador: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}&selected_campaign_ids=${camp.id}` };
  } catch (e: any) {
    // parcial: o que já foi criado fica pausado e listado, para conferir no gerenciador antes de repetir
    return { ok: false, status: recibos.length ? "parcial" : "falhou", erro: e.message, detalhe: e.detalhe, recibos, gerenciador: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}` };
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  const seg = String(req.headers["x-orq-segredo"] || "");
  const rotina = !!seg && !!process.env.ORQ_SEGREDO && seg === process.env.ORQ_SEGREDO;
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!rotina) {
    if (!token) return res.status(401).json({ erro: "Entre no sistema." });
    try { await rpcUser(token, "orq_estado", { p_seg: null }); } catch { return res.status(403).json({ erro: "Seu acesso não inclui anúncios." }); }
  }
  let b: any = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};
  const acao = String((req.query && req.query.acao) || b.acao || "status");
  try {
    if (acao === "status") return res.status(200).json(await status());
    if (acao === "campanhas") return res.status(200).json(await campanhas());
    if (acao === "cidades") return res.status(200).json(await cidades(String((req.query && req.query.q) || b.q || "").slice(0, 60)));
    if (acao === "meta_publicar") {
      if (rotina) return res.status(403).json({ erro: "Publicar só com o login do Lucas." });
      const r = await publicarMeta(b);
      if (b.tarefa_id) await rpcUser(token, "orq_tarefa_publicacao", { p_id: Number(b.tarefa_id), p_pub: { plataforma: "meta", ...r } }).catch(() => {});
      return res.status(r.ok ? 200 : 502).json(r);
    }
    if (acao === "campanha_status" || acao === "campanha_orcamento") {
      if (rotina) return res.status(403).json({ erro: "Só com o login do Lucas." });
      const id = String(b.campanha_id || ""); if (!/^\d+$/.test(id)) return res.status(400).json({ erro: "Campanha inválida." });
      const r = acao === "campanha_status" ? await campanhaStatus(id, b.status === "ACTIVE" ? "ACTIVE" : "PAUSED") : await campanhaOrcamento(id, Number(b.valor));
      if (b.recomendacao_id) await rpcUser(token, "orq_recomendacao_decidir", { p_id: Number(b.recomendacao_id), p_status: "feita", p_resposta: acao === "campanha_status" ? `Campanha ${r.status === "ACTIVE" ? "ligada" : "pausada"}` : `Orçamento ${(r as any).de} → ${(r as any).para}` }).catch(() => {});
      return res.status(200).json(r);
    }
    if (acao === "teste_iniciar" || acao === "teste_pausar") {
      if (rotina) return res.status(403).json({ erro: "Só com o login do Lucas." });
      const c = { token, seg: null };
      if (acao === "teste_iniciar") return res.status(200).json(await iniciarTeste(c, { campanha_id: String(b.campanha_id), verba: Number(b.verba), teto: b.teto ? Number(b.teto) : undefined, nome: b.nome, tarefa_id: b.tarefa_id ? Number(b.tarefa_id) : undefined, gasto_min: b.gasto_min ? Number(b.gasto_min) : undefined }));
      return res.status(200).json(await pararTeste(c, { id: Number(b.id), campanha_id: String(b.campanha_id), motivo: b.motivo }));
    }
    return res.status(400).json({ erro: "Ação inválida" });
  } catch (e: any) {
    return res.status(502).json({ erro: e.message || "Falha ao falar com a plataforma", detalhe: e.detalhe });
  }
}
