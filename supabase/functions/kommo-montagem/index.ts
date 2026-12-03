// Kommo · WhatsApp da MONTAGEM (número 3316-9063, fonte 23072764, funil MONTAGEM 14858467).
// Separada da função `kommo` (checklist) de propósito: um erro aqui não pode atrapalhar o checklist, e os
// números não se misturam — todo envio daqui sai só pela fonte da montagem.
//
// Chamada pelo banco (net.http_post) com o cabeçalho x-exact-segredo, e pelo webhook kommo-resposta.
//   modelos   — cria no Kommo os modelos UTILITY da montagem e manda para a Meta (uma vez)
//   revisar   — situação da aprovação dos modelos
//   enviar    — { os, modelo: "oferta" | "sem_resposta", por } → acha/cria o lead no funil MONTAGEM,
//               grava os campos e dispara o robô do modelo
//   resposta  — { os, texto, lead, contato } → o que o cliente respondeu: agenda, libera ou finaliza
//               (no banco) e manda a mensagem de volta (texto livre, dentro das 24h)
//   mensagem  — { os, texto } → texto livre pelo número da montagem
import { createClient } from "npm:@supabase/supabase-js@2";

const FUNIL = 14858467, FONTE = 23072764;
const WABA = "2385289598958478";   // conta WhatsApp "Aliança Móveis - Kommo" (número 3316-9063) — os modelos são aprovados NELA
const CF = { data: 2071580, periodo: 2071582, hora: 2071584, endereco: 2071586, os: 2071588, mensagem: 2071590 };
const ETAPA: Record<string, number> = {
  a_agendar: 114797947, aguardando: 114797951, agendado: 114797955, outra_data: 114935107,
  manual: 114935115, sem_resposta: 114935123, ligar: 114935131, nao_precisa: 114935139,
};

const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const sb = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const so = (s: any) => String(s ?? "").replace(/\D/g, "");

let _tok: { base: string; tok: string } | null = null;
async function cred() {
  if (_tok) return _tok;
  const { data } = await sb().from("segredos").select("chave, valor").in("chave", ["kommo_base", "kommo_token"]);
  const m = Object.fromEntries((data || []).map((x: any) => [x.chave, x.valor]));
  _tok = { base: m.kommo_base, tok: m.kommo_token };
  return _tok;
}
async function kommo(caminho: string, init: RequestInit = {}): Promise<{ st: number; d: any }> {
  const c = await cred();
  const r = await fetch(c.base + caminho, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${c.tok}`, "Content-Type": "application/json" } });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { st: r.status, d };
}
async function cfg(chave: string): Promise<any> {
  const { data } = await sb().from("montagem_cfg").select("valor").eq("chave", chave).maybeSingle();
  return data?.valor ?? null;
}

// ------------------------------------------------------------------ modelos (UTILITY — nunca marketing)
const MODELOS = [
  {
    chave: "oferta", name: "Montagem 1 - Oferta de data", type: "waba", waba_category: "UTILITY", waba_language: "pt_BR", waba_footer: "Aliança Móveis · Montagem",
    content: "Olá, {{contact.first_name}}! Aqui é da Aliança Móveis.\n\nVamos definir o dia da montagem dos seus móveis. Temos disponibilidade em {{lead.cf.2071580}}, no período da {{lead.cf.2071582}}, com chegada aproximada às {{lead.cf.2071584}}.\n\nEndereço: {{lead.cf.2071586}}\n\nVocê precisa da montagem?",
    buttons: [{ type: "inline", text: "Sim, confirmo a data" }, { type: "inline", text: "Quero outra data" }, { type: "inline", text: "Não preciso" }],   // botão: até 20 caracteres
    waba_examples: { "{{contact.first_name}}": "Matheus", "{{lead.cf.2071580}}": "05/12 (sábado)", "{{lead.cf.2071582}}": "manhã", "{{lead.cf.2071584}}": "09h00", "{{lead.cf.2071586}}": "Rua Galileu Galilei, 30 - casa · Lindóia, Curitiba-PR" },
  },
  {
    chave: "sem_resposta", name: "Montagem 2 - Sem resposta data liberada", type: "waba", waba_category: "UTILITY", waba_language: "pt_BR", waba_footer: "Aliança Móveis · Montagem",
    content: "Olá, {{contact.first_name}}! Como não tivemos retorno sobre a data da montagem dos seus móveis ({{lead.cf.2071580}}), liberamos esse horário.\n\nEm breve enviaremos uma nova data por aqui. Se preferir, responda esta mensagem com o melhor dia para você.",
    buttons: [{ type: "inline", text: "Ok, aguardo" }, { type: "inline", text: "Quero falar com alguém" }],
    waba_examples: { "{{contact.first_name}}": "Matheus", "{{lead.cf.2071580}}": "05/12 (sábado)" },
  },
];

// ------------------------------------------------------------------ textos livres (resposta do cliente abre a janela de 24h)
function textoVolta(tipo: string, d: any): string {
  const nome = d?.nome || "";
  if (tipo === "confirmado") return `Perfeito${nome ? ", " + nome : ""}! ✅ Sua montagem está agendada para ${d.data}, no período da ${d.periodo}, com chegada aproximada às ${d.hora}.\n\n`
    + `Endereço: ${d.endereco}\n\nPara o dia da montagem, precisamos que:\n• o ambiente esteja livre;\n• um maior de idade acompanhe a montagem;\n• se necessário, tenha em mãos a planta hidráulica e elétrica.\n\nQualquer dúvida, é só chamar por aqui.`;
  if (tipo === "outra_data") return `Certo${nome ? ", " + nome : ""}! Vamos verificar uma nova data para a montagem e retornamos por aqui em breve.`;
  if (tipo === "nao_precisa") return `Tudo bem${nome ? ", " + nome : ""}! Obrigado pelo retorno. Se precisar de algo, é só chamar por aqui.`;
  return "";
}

const limpo = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
/** só os botões do modelo decidem sozinhos; o resto vai para uma pessoa ("Respondeu — atender") */
function decidir(texto: string): "confirmou" | "outra_data" | "nao_precisa" | "ciente" | "outro" {
  const t = limpo(texto);
  if (["ok aguardo", "aguardo"].includes(t)) return "ciente";
  if (["sim confirmo a data", "sim confirmo essa data", "sim confirmo", "confirmo a data", "confirmo essa data", "confirmo"].includes(t)) return "confirmou";
  if (["quero outra data", "outra data"].includes(t)) return "outra_data";
  if (["nao preciso de montagem", "nao preciso da montagem", "nao preciso"].includes(t)) return "nao_precisa";
  return "outro";
}

// ------------------------------------------------------------------ lead no funil MONTAGEM
async function acharContato(fone: string): Promise<number | null> {
  const f8 = fone.slice(-8);
  if (f8.length < 8) return null;
  const { st, d } = await kommo(`/api/v4/contacts?query=${f8}&limit=50`);
  if (st !== 200) return null;
  const l: any[] = d?._embedded?.contacts || [];
  const fonesDe = (c: any) => (c.custom_fields_values || []).filter((f: any) => f.field_code === "PHONE").flatMap((f: any) => (f.values || []).map((v: any) => so(v.value)));
  const ok = l.filter(c => fonesDe(c).some((p: string) => p.slice(-8) === f8));
  // o mais recente tende a ser o que tem a conversa ativa
  ok.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
  return ok[0]?.id || null;
}
async function garantirLead(d: any): Promise<{ lead: number; contato: number | null } | { erro: string }> {
  const nomeLead = `Montagem O.S. ${d.externo || d.os} — ${d.cliente}`;
  const fone = so(d.telefone);
  if (fone.length < 10) return { erro: "telefone do cliente inválido" };
  // 1) o lead que já usamos para esta O.S.
  if (d.lead) {
    const { st, d: l } = await kommo(`/api/v4/leads/${d.lead}`);
    if (st === 200 && l?.pipeline_id === FUNIL && ![142, 143].includes(l?.status_id)) return { lead: Number(d.lead), contato: d.contato || null };
  }
  // 2) um lead aberto do funil MONTAGEM no contato do cliente
  const contato = await acharContato(fone);
  if (contato) {
    const { st, d: c } = await kommo(`/api/v4/contacts/${contato}?with=leads`);
    const ids = st === 200 ? (c?._embedded?.leads || []).map((x: any) => x.id) : [];
    if (ids.length) {
      const q = ids.slice(0, 40).map((i: number) => `filter[id][]=${i}`).join("&");
      const { d: ls } = await kommo(`/api/v4/leads?${q}&limit=50`);
      const aberto = (ls?._embedded?.leads || []).find((l: any) => l.pipeline_id === FUNIL && ![142, 143].includes(l.status_id));
      if (aberto) return { lead: aberto.id, contato };
    }
    const r = await kommo(`/api/v4/leads`, { method: "POST", body: JSON.stringify([{ name: nomeLead, pipeline_id: FUNIL, status_id: ETAPA.a_agendar, _embedded: { contacts: [{ id: contato }] } }]) });
    const id = r.d?._embedded?.leads?.[0]?.id;
    return id ? { lead: id, contato } : { erro: `não consegui criar o lead na Kommo (${r.st})` };
  }
  // 3) cliente novo na Kommo: lead + contato juntos
  const r = await kommo(`/api/v4/leads/complex`, { method: "POST", body: JSON.stringify([{
    name: nomeLead, pipeline_id: FUNIL, status_id: ETAPA.a_agendar,
    _embedded: { contacts: [{ name: d.cliente, custom_fields_values: [{ field_code: "PHONE", values: [{ enum_code: "MOB", value: "+55" + fone.replace(/^55(?=\d{10,11}$)/, "") }] }] }] },
  }]) });
  const x = Array.isArray(r.d) ? r.d[0] : null;
  return x?.id ? { lead: x.id, contato: x.contact_id || null } : { erro: `não consegui criar o cliente na Kommo (${r.st})` };
}
async function campos(lead: number, d: any, extra: Record<number, string> = {}) {
  const v = (id: number, s: any) => ({ field_id: id, values: [{ value: String(s ?? "") }] });
  return kommo(`/api/v4/leads/${lead}`, { method: "PATCH", body: JSON.stringify({ custom_fields_values: [
    v(CF.data, d.data || ""), v(CF.periodo, d.periodo || ""), v(CF.hora, d.hora || ""), v(CF.endereco, d.endereco || ""), v(CF.os, String(d.externo || d.os)),
    ...Object.entries(extra).map(([k, s]) => v(Number(k), s)),
  ] }) });
}
const mover = (lead: number, etapa: string) => ETAPA[etapa] ? kommo(`/api/v4/leads/${lead}`, { method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL, status_id: ETAPA[etapa] }) }) : null;
const rodar = (bot: number, lead: number) => kommo(`/api/v4/bots/${bot}/run`, { method: "POST", body: JSON.stringify({ entity_id: lead, entity_type: "leads" }) });

async function textoLivre(lead: number, d: any, texto: string): Promise<string | null> {
  const bots = (await cfg("mt_kommo_bots")) || {};
  if (!Number(bots.mensagem)) return "o robô de texto livre da montagem não está configurado";
  const up = await campos(lead, d, { [CF.mensagem]: texto });
  if (up.st !== 200) return `não gravei a mensagem no lead (${up.st})`;
  const run = await rodar(Number(bots.mensagem), lead);
  return run.st >= 200 && run.st < 300 ? null : `a Kommo recusou o disparo (${run.st})`;
}

Deno.serve(async (req) => {
  const db = sb();
  const { data: ec } = await db.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!ec?.segredo || req.headers.get("x-exact-segredo") !== ec.segredo) return json({ erro: "não autorizado" }, 401);
  const b: any = await req.json().catch(() => ({}));
  try {
    if (b.acao === "modelos") {
      let ja = (await cfg("mt_kommo_modelos")) || {};
      // recriar: apaga os rascunhos anteriores (ex.: os que nasceram sem a conta WABA da montagem)
      if (b.recriar) { for (const id of Object.values(ja)) await kommo(`/api/v4/chats/templates/${id}`, { method: "DELETE" }); ja = {}; }
      const out: any = {};
      for (const m of MODELOS) {
        if (ja[m.chave]) { out[m.chave] = { id: ja[m.chave], ja: true }; continue; }
        const { chave, ...corpo } = m;
        const r = await kommo(`/api/v4/chats/templates`, { method: "POST", body: JSON.stringify([{ ...corpo, waba_selected_waba_ids: [WABA] }]) });
        const id = r.d?._embedded?.chat_templates?.[0]?.id;
        out[chave] = id ? { id } : { erro: r.st, d: JSON.stringify(r.d).slice(0, 500) };
        if (id) ja[chave] = id;
      }
      await db.from("montagem_cfg").upsert({ chave: "mt_kommo_modelos", valor: ja });
      return json({ ok: true, modelos: out });
    }
    // modelos da montagem que existem no Kommo (os aprovados são criados pela tela, na conta WABA da montagem)
    if (b.acao === "listar") {
      const out: any[] = [];
      for (let p = 1; p <= 6; p++) {
        const r = await kommo(`/api/v4/chats/templates?limit=50&page=${p}`);
        const l = r.d?._embedded?.chat_templates || [];
        l.filter((t: any) => /montagem/i.test(t.name)).forEach((t: any) => out.push({ id: t.id, nome: t.name, waba: t.waba_selected_waba_ids || null }));
        if (l.length < 50) break;
      }
      return json({ ok: true, modelos: out, cfg: await cfg("mt_kommo_modelos") });
    }
    if (b.acao === "apagar_modelo") {
      const r = await kommo(`/api/v4/chats/templates/${Number(b.id)}`, { method: "DELETE" });
      return json({ ok: r.st < 300, st: r.st });
    }
    if (b.acao === "revisar") {
      const ja = (await cfg("mt_kommo_modelos")) || {};
      const out: any = {};
      for (const [k, id] of Object.entries(ja)) {
        if (b.enviar) {
          const r = await kommo(`/api/v4/chats/templates/${id}/review`, { method: "POST", body: JSON.stringify({}) });
          out[k] = { enviado: r.st, d: JSON.stringify(r.d).slice(0, 800) };
        } else {
          const r = await kommo(`/api/v4/chats/templates/${id}/review`);
          out[k] = { st: r.st, d: JSON.stringify(r.d).slice(0, 800) };
        }
      }
      return json({ ok: true, modelos: out });
    }

    if (b.acao === "enviar") {
      const os = Number(b.os); const modelo = String(b.modelo || "oferta");
      const fim = async (p: any) => { await db.rpc("_mt_kommo_ok", { p_os: os, p: { modelo, por: b.por || "", ...p } }); return json({ ok: !p.erro, ...p }); };
      const { data: d } = await db.rpc("_mt_whats_dados", { p_os: os });
      if (!d) return fim({ erro: "O.S. não encontrada" });
      const bots = (await cfg("mt_kommo_bots")) || {};
      const bot = Number(bots[modelo]);
      if (!bot) return fim({ erro: `o robô do modelo "${modelo}" da montagem ainda não está configurado na Kommo` });
      const g: any = await garantirLead(d);
      if (g.erro) return fim({ erro: g.erro });
      const up = await campos(g.lead, d);
      if (up.st !== 200) return fim({ erro: `não consegui gravar os dados no lead (${up.st})`, lead: g.lead, contato: g.contato });
      const run = await rodar(bot, g.lead);
      if (!(run.st >= 200 && run.st < 300)) return fim({ erro: `a Kommo recusou o disparo (${run.st})`, lead: g.lead, contato: g.contato });
      await mover(g.lead, modelo === "sem_resposta" ? (Number(d.tentativas) >= 2 ? "ligar" : "sem_resposta") : "aguardando");
      return fim({ lead: g.lead, contato: g.contato });
    }

    if (b.acao === "resposta") {
      const os = Number(b.os); const texto = String(b.texto || "");
      const tipo = decidir(texto);
      // "Ok, aguardo" (botão do aviso de data liberada): só registra, não move nada
      if (tipo === "ciente") { await db.from("mt_kommo_evento").insert({ os_id: os, tipo: "respondeu", modelo: "ciente", canal: "whatsapp", erro: texto.slice(0, 300) }); return json({ ok: true, tipo }); }
      const { data: r } = await db.rpc("_mt_kommo_resposta", { p_os: os, p_tipo: tipo, p_texto: texto });
      const { data: d } = await db.rpc("_mt_whats_dados", { p_os: os });
      const lead = Number(b.lead) || Number(d?.lead) || 0;
      let envio: string | null = null;
      if (lead) {
        if (r?.msg) envio = await textoLivre(lead, d, textoVolta(r.msg, d));
        if (!r?.motivo) await mover(lead, r?.msg === "confirmado" ? "agendado" : r?.msg === "outra_data" ? "outra_data" : r?.msg === "nao_precisa" ? "nao_precisa" : "manual");
      }
      return json({ ok: true, tipo, msg: r?.msg || null, envio_erro: envio });
    }

    if (b.acao === "mensagem") {
      const os = Number(b.os);
      const { data: d } = await db.rpc("_mt_whats_dados", { p_os: os });
      if (!d?.lead) return json({ ok: false, erro: "esta O.S. ainda não tem conversa na Kommo" });
      const e = await textoLivre(Number(d.lead), d, String(b.texto || ""));
      await db.from("mt_kommo_evento").insert({ os_id: os, tipo: e ? "falhou" : "enviado", modelo: "texto", canal: "whatsapp", por: b.por || "", erro: e || String(b.texto || "").slice(0, 300) });
      return json({ ok: !e, erro: e });
    }
    return json({ ok: false, erro: "ação desconhecida" }, 400);
  } catch (e: any) {
    return json({ ok: false, erro: String(e?.message || e).slice(0, 800) }, 200);
  }
});
