// Kommo · WhatsApp do PÓS-VENDA RÁPIDO (4º número — ainda não criado em 07/12/2026).
// Separada das funções do checklist (`kommo`) e da montagem (`kommo-montagem`) de propósito: os números não se
// misturam e um erro aqui não atrapalha os outros setores. Tudo o que é da Kommo (funil, fonte, etapas, robô e
// campos) vem de pvr_cfg.kommo — enquanto "ativo" for false, nada sai.
//
// Chamada pelo banco (net.http_post, _pvr_chamar_kommo) com o cabeçalho x-exact-segredo:
//   enviar — { numero, por } → acha/cria o lead no funil do pós-venda, grava os campos e dispara o robô da
//            mensagem (modelo UTILITY aprovado na conta WABA do número do pós-venda)
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const sb = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const so = (s: any) => String(s ?? "").replace(/\D/g, "");

async function cred() {
  const { data } = await sb().from("segredos").select("chave, valor").in("chave", ["kommo_base", "kommo_token"]);
  const m = Object.fromEntries((data || []).map((x: any) => [x.chave, x.valor]));
  return { base: m.kommo_base, tok: m.kommo_token };
}
async function kommo(caminho: string, init: RequestInit = {}): Promise<{ st: number; d: any }> {
  const c = await cred();
  const r = await fetch(c.base + caminho, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${c.tok}`, "Content-Type": "application/json" } });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { st: r.status, d };
}

Deno.serve(async (req) => {
  const db = sb();
  const { data: ec } = await db.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!ec?.segredo || req.headers.get("x-exact-segredo") !== ec.segredo) return json({ erro: "não autorizado" }, 401);
  const b: any = await req.json().catch(() => ({}));
  const numero = String(b.numero || "");
  const fim = async (p: any) => { await db.rpc("_pvr_kommo_ok", { p_numero: numero, p: { por: b.por || "", ...p } }); return json({ ok: !p.erro, ...p }); };
  try {
    if (b.acao !== "enviar") return json({ ok: false, erro: "ação desconhecida" }, 400);
    const { data: cfgRow } = await db.from("pvr_cfg").select("valor").eq("chave", "kommo").maybeSingle();
    const k: any = cfgRow?.valor || {};
    if (!k.ativo) return fim({ erro: "o número do pós-venda na Kommo ainda não está ligado" });
    const FUNIL = Number(k.funil), BOT = Number(k.bots?.mensagem), ETAPA = k.etapas || {}, CF = k.campos || {};
    if (!FUNIL || !BOT) return fim({ erro: "funil ou robô do pós-venda não configurado" });
    const { data: v } = await db.from("pvr_venda").select("*").eq("numero", numero).maybeSingle();
    if (!v) return fim({ erro: "venda não encontrada" });
    const fones = String(v.telefone || "").split("/").map(so).filter(f => f.length >= 10);
    const fone = fones.find(f => f.length === 11 || f.length === 13) || fones[0];
    if (!fone) return fim({ erro: "telefone do cliente inválido" });
    const nomeLead = `Pós-venda ${v.numero} — ${v.cliente}`;
    let lead = Number(v.kommo_lead) || 0, contato = Number(v.kommo_contato) || 0;
    if (!lead) {
      const r = await kommo(`/api/v4/leads/complex`, { method: "POST", body: JSON.stringify([{
        name: nomeLead, pipeline_id: FUNIL, ...(ETAPA.a_contatar ? { status_id: Number(ETAPA.a_contatar) } : {}),
        _embedded: { contacts: [{ name: v.cliente, custom_fields_values: [{ field_code: "PHONE", values: [{ enum_code: "MOB", value: "+55" + fone.replace(/^55(?=\d{10,11}$)/, "") }] }] }] },
      }]) });
      const x = Array.isArray(r.d) ? r.d[0] : null;
      if (!x?.id) return fim({ erro: `não consegui criar o lead na Kommo (${r.st})` });
      lead = x.id; contato = x.contact_id || 0;
    }
    if (CF.pedido) await kommo(`/api/v4/leads/${lead}`, { method: "PATCH", body: JSON.stringify({ custom_fields_values: [{ field_id: Number(CF.pedido), values: [{ value: String(v.numero) }] }] }) });
    const run = await kommo(`/api/v4/bots/${BOT}/run`, { method: "POST", body: JSON.stringify({ entity_id: lead, entity_type: "leads" }) });
    if (!(run.st >= 200 && run.st < 300)) return fim({ erro: `a Kommo recusou o disparo (${run.st})`, lead, contato });
    if (ETAPA.aguardando) await kommo(`/api/v4/leads/${lead}`, { method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL, status_id: Number(ETAPA.aguardando) }) });
    return fim({ lead, contato });
  } catch (e: any) {
    return fim({ erro: String(e?.message || e).slice(0, 500) });
  }
});
