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
//   CONVERSA 360 (09/12/2026) — clientes do call center e do checklist falam pelo número da montagem, num lead
//   PRÓPRIO no funil MONTAGEM ("Conversa 360 · …"), separado do agendamento (a resposta não vira resposta de data):
//   cc_modelo — cria o modelo UTILITY "Conversa 360 - Iniciar conversa" na conta da montagem e manda para a Meta
//   cc_abrir  — { chamado, por } → lead da conversa + robô do modelo aprovado (abre a janela quando o cliente responde)
//   cc_texto  — { chamado, texto, por } → texto livre (dentro das 24h)
//   cc_docs   — { chamado, por } → contrato/imagens do checklist em link, dentro das 24h
//   wa_abrir  — { conversa, msg, lead } → modelo aprovado "Iniciar conversa" (janela fechada) no lead da conversa
//   wa_texto  — { conversa, msg, lead, texto, por } → resposta da caixa "💬 WhatsApp da montagem" (texto livre, dentro das 24h)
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

/** O texto do modelo aprovado "Montagem 1 - Oferta de data", como o cliente recebe. Guardado junto
 *  com o evento só para a equipe ver no 360 o que foi mandado — quem envia de fato é o robô da Kommo. */
function textoOferta(d: any): string {
  const nome = d?.nome || "";
  return `Olá${nome ? ", " + nome : ""}! Aqui é da Aliança Móveis.\n\n`
    + `Vamos definir o dia da montagem dos seus móveis. Temos disponibilidade em ${d?.data}, no período da ${d?.periodo}, com chegada aproximada às ${d?.hora}.\n\n`
    + `Endereço: ${d?.endereco}\n\nVocê precisa da montagem?`;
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


// ───────── Conversa 360 (call center e checklist) pelo número da montagem ─────────
const CC_MODELO = {
  name: "Conversa 360 - Iniciar conversa", type: "waba", waba_category: "UTILITY", waba_language: "pt_BR", waba_footer: "Aliança Móveis",
  content: "Olá, {{contact.first_name}}! Aqui é da Aliança Móveis.\n\nPodemos dar continuidade na conversa?",
  buttons: [{ type: "inline", text: "Sim, podemos" }],
  waba_examples: { "{{contact.first_name}}": "Matheus" },
};
const CC_TEXTO_ABRIR = "Olá! Aqui é da Aliança Móveis. Podemos dar continuidade na conversa?";
async function ccLog(chamado: string, tipo: string, modelo: string, texto: string, por: string, erro: string | null = null) {
  await sb().from("kommo_eventos").insert({ chamado_id: chamado, tipo, modelo, canal: "montagem", texto: texto.slice(0, 4000), por, erro });
}
async function ccChamado(chamado: string) {
  const { data } = await sb().from("chamados").select("id, cliente, telefone, pedido, tratativa").eq("id", chamado).maybeSingle();
  return data;
}
/** lead PRÓPRIO da Conversa 360 no funil MONTAGEM (etapa "tratar na mão"), nunca o lead de uma O.S. */
async function ccLead(c: any): Promise<{ lead: number; contato: number | null } | { erro: string }> {
  // "*" de propósito: funciona antes e depois da migração 0401, que cria telefone_envio
  const { data: v } = await sb().from("conversa_mt").select("*").eq("chamado_id", c.id).maybeSingle();
  if (v?.lead_id) {
    const { st, d: l } = await kommo(`/api/v4/leads/${v.lead_id}`);
    if (st === 200 && l?.pipeline_id === FUNIL && ![142, 143].includes(l?.status_id)) return { lead: Number(v.lead_id), contato: v.contato_id || null };
  }
  const fone = so(v?.telefone_envio || c.telefone);   // número escolhido em "Enviar ao cliente", senão o da ficha
  if (fone.length < 10) return { erro: "telefone do cliente inválido" };
  const nome = String(c.cliente || "Cliente").trim();
  const nomeLead = `Conversa 360 · ${nome} · ${c.id}`;
  const contato = await acharContato(fone);
  if (contato) {
    const r = await kommo(`/api/v4/leads`, { method: "POST", body: JSON.stringify([{ name: nomeLead, pipeline_id: FUNIL, status_id: ETAPA.manual, _embedded: { contacts: [{ id: contato }] } }]) });
    const id = r.d?._embedded?.leads?.[0]?.id;
    return id ? { lead: id, contato } : { erro: `não consegui criar a conversa na Kommo (${r.st})` };
  }
  const r = await kommo(`/api/v4/leads/complex`, { method: "POST", body: JSON.stringify([{
    name: nomeLead, pipeline_id: FUNIL, status_id: ETAPA.manual,
    _embedded: { contacts: [{ name: nome, custom_fields_values: [{ field_code: "PHONE", values: [{ enum_code: "MOB", value: "+55" + fone.replace(/^55(?=\d{10,11}$)/, "") }] }] }] },
  }]) });
  const x = Array.isArray(r.d) ? r.d[0] : null;
  return x?.id ? { lead: x.id, contato: x.contact_id || null } : { erro: `não consegui criar o cliente na Kommo (${r.st})` };
}
async function ccTextoDocs(c: any): Promise<string | null> {
  const docs: any[] = ((c.tratativa?.checklist?.termo?.docsCliente) || []).filter((d: any) => String(d?.path || "").startsWith(c.id + "/"));
  if (!docs.length) return null;
  const ROT: Record<string, string> = { contrato: "📄 Contrato assinado", imagens: "🖼 Detalhamento das imagens" };
  const linhas: string[] = [];
  for (const d of docs) {
    const { data } = await sb().storage.from("checklist").createSignedUrl(String(d.path), 30 * 24 * 3600);
    if (data?.signedUrl) linhas.push(`${ROT[String(d.tipo)] || "📎 Documento"}:\n${data.signedUrl}`);
  }
  if (!linhas.length) return null;
  const nome = String(c.cliente || "").trim().split(/\s+/)[0] || "";
  const cap = nome ? nome.charAt(0).toUpperCase() + nome.slice(1).toLowerCase() : "";
  return `Olá${cap ? ", " + cap : ""}! Aqui estão os documentos do seu projeto da Aliança Móveis` + (c.pedido ? ` — venda ${c.pedido}` : "") + `.\n\n${linhas.join("\n\n")}\n\n`
    + `📥 Abra cada link e toque no botão de baixar para guardar o arquivo no seu celular. Os links saem do ar depois de 30 dias.`;
}

Deno.serve(async (req) => {
  const db = sb();
  const { data: ec } = await db.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!ec?.segredo || req.headers.get("x-exact-segredo") !== ec.segredo) return json({ erro: "não autorizado" }, 401);
  const b: any = await req.json().catch(() => ({}));
  try {
    if (b.acao === "cc_modelo") {
      const ja = (await cfg("mt_kommo_modelos")) || {};
      let id = ja.cc;
      if (!id) {
        const r = await kommo(`/api/v4/chats/templates`, { method: "POST", body: JSON.stringify([{ ...CC_MODELO, waba_selected_waba_ids: [WABA] }]) });
        id = r.d?._embedded?.chat_templates?.[0]?.id;
        if (!id) return json({ ok: false, erro: `a Kommo não criou o modelo (${r.st})`, d: JSON.stringify(r.d).slice(0, 600) });
        ja.cc = id;
        await db.from("montagem_cfg").upsert({ chave: "mt_kommo_modelos", valor: ja });
      }
      const rv = await kommo(`/api/v4/chats/templates/${id}/review`, { method: "POST", body: JSON.stringify({}) });
      return json({ ok: true, id, revisao: rv.st, d: JSON.stringify(rv.d).slice(0, 600) });
    }
    // 💬 WhatsApp da montagem (caixa de conversas do 360): texto livre no lead da conversa, pelo robô DA MONTAGEM
    if (b.acao === "wa_texto") {
      const lead = Number(b.lead || 0), msg = String(b.msg || ""), texto = String(b.texto || "");
      let e: string | null = !lead ? "conversa sem lead na Kommo" : !texto.trim() ? "mensagem vazia" : null;
      if (!e) e = await textoLivre(lead, { os: "" }, texto);
      if (msg) await db.from("lc_mensagem").update(e ? { status: "falhou", erro: e } : { status: "ok", erro: null }).eq("id", msg);
      if (!e && b.conversa) await db.from("lc_conversa").update({ ultima_em: new Date().toISOString(), ultima_dir: "out", nao_lidas: 0, ultima_texto: texto.slice(0, 140) }).eq("id", String(b.conversa));
      return json({ ok: !e, erro: e });
    }
    // janela fechada: modelo aprovado "Conversa 360 - Iniciar conversa" no lead da conversa (robô "abrir" da montagem)
    if (b.acao === "wa_abrir") {
      const lead = Number(b.lead || 0), msg = String(b.msg || "");
      const bots = (await cfg("mt_kommo_bots")) || {};
      let e: string | null = !lead ? "conversa sem lead na Kommo" : !Number(bots.abrir) ? "o robô \"Iniciar conversa\" da montagem não está ligado" : null;
      if (!e) { const run = await rodar(Number(bots.abrir), lead); if (!(run.st >= 200 && run.st < 300)) e = `a Kommo recusou o disparo (${run.st})`; }
      if (msg) await db.from("lc_mensagem").update(e ? { status: "falhou", erro: e } : { status: "ok", erro: null }).eq("id", msg);
      if (!e && b.conversa) await db.from("lc_conversa").update({ ultima_em: new Date().toISOString(), ultima_dir: "out", ultima_texto: CC_TEXTO_ABRIR.slice(0, 140) }).eq("id", String(b.conversa));
      return json({ ok: !e, erro: e });
    }
    if (b.acao === "cc_abrir" || b.acao === "cc_texto" || b.acao === "cc_docs") {
      const chamado = String(b.chamado || ""); const por = String(b.por || "");
      const c = await ccChamado(chamado);
      if (!c) return json({ ok: false, erro: "cliente não encontrado no 360" });
      const g: any = await ccLead(c);
      if (g.erro) { await ccLog(chamado, "falhou", b.acao === "cc_abrir" ? "abrir" : "texto", "", por, g.erro); return json({ ok: false, erro: g.erro }); }
      await db.rpc("_conversa_mt_ok", { p_chamado: chamado, p: { lead: g.lead, contato: g.contato } });
      const bots = (await cfg("mt_kommo_bots")) || {};
      if (b.acao === "cc_abrir") {
        const bot = Number(bots.abrir);
        if (!bot) { const e = "o robô \"Iniciar conversa\" ainda não está ligado na Kommo (modelo aguardando aprovação da Meta)"; await ccLog(chamado, "falhou", "abrir", CC_TEXTO_ABRIR, por, e); return json({ ok: false, erro: e }); }
        const run = await rodar(bot, g.lead);
        const ok = run.st >= 200 && run.st < 300;
        await ccLog(chamado, ok ? "enviado" : "falhou", "abrir", CC_TEXTO_ABRIR, por, ok ? null : `a Kommo recusou o disparo (${run.st})`);
        if (ok) await db.rpc("_conversa_mt_ok", { p_chamado: chamado, p: { abriu: true, por } });
        return json({ ok, lead: g.lead });
      }
      let texto = String(b.texto || "");
      if (b.acao === "cc_docs") {
        const t = await ccTextoDocs(c);
        if (!t) { await ccLog(chamado, "falhou", "documentos", "", por, "nenhum documento gerado na ficha"); return json({ ok: false, erro: "nenhum documento gerado na ficha" }); }
        texto = t;
      }
      if (!texto.trim()) return json({ ok: false, erro: "mensagem vazia" });
      const e = await textoLivre(g.lead, { os: "" }, texto);
      await ccLog(chamado, e ? "falhou" : "enviado", b.acao === "cc_docs" ? "documentos" : "texto", texto, por, e);
      if (!e && b.acao === "cc_docs") await db.rpc("_conversa_mt_ok", { p_chamado: chamado, p: { docs_enviados: true, por: por || "automático · resposta do cliente" } });
      return json({ ok: !e, erro: e });
    }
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
      // texto: o que a equipe vai ver no painel do 360 como "foi isto que o cliente recebeu"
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
      return fim({ lead: g.lead, contato: g.contato, texto: modelo === "oferta" ? textoOferta(d) : "" });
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
        if (r?.msg) {
          // 29/12/2026: este é o caminho automático (o cliente apertou o botão) e era o ÚNICO que
          // mandava a mensagem sem registrar nada. No painel do 360 a conversa parava na resposta
          // do cliente e a equipe não tinha como saber se a confirmação tinha saído — ficava
          // ligando ou reenviando por garantia. Agora grava sempre, com o texto que o cliente
          // recebeu, e marca "falhou" quando a Kommo recusa.
          const txt = textoVolta(r.msg, d);
          envio = await textoLivre(lead, d, txt);
          await db.from("mt_kommo_evento").insert({
            os_id: os, tipo: envio ? "falhou" : "enviado", modelo: r.msg,
            canal: "whatsapp", por: "", erro: envio, texto: envio ? null : txt,
          });
        }
        if (!r?.motivo) await mover(lead, r?.msg === "confirmado" ? "agendado" : r?.msg === "outra_data" ? "outra_data" : r?.msg === "nao_precisa" ? "nao_precisa" : "manual");
      }
      return json({ ok: true, tipo, msg: r?.msg || null, envio_erro: envio });
    }

    // a agendadora confirmou à mão (o cliente aceitou escrevendo, sem apertar o botão): manda a mesma confirmação do botão
    if (b.acao === "confirmar_manual") {
      const os = Number(b.os);
      const { data: d } = await db.rpc("_mt_whats_dados", { p_os: os });
      const lead = Number(d?.lead) || 0;
      if (!lead) return json({ ok: false, erro: "esta O.S. não tem conversa na Kommo" });
      const txt = textoVolta("confirmado", d);
      const e = await textoLivre(lead, d, txt);
      await db.from("mt_kommo_evento").insert({ os_id: os, tipo: e ? "falhou" : "enviado", modelo: "confirmado", canal: "whatsapp", por: b.por || "", erro: e, texto: e ? null : txt });
      await mover(lead, "agendado");
      return json({ ok: !e, erro: e });
    }

    if (b.acao === "mensagem") {
      const os = Number(b.os);
      const { data: d } = await db.rpc("_mt_whats_dados", { p_os: os });
      if (!d?.lead) return json({ ok: false, erro: "esta O.S. ainda não tem conversa na Kommo" });
      const txtLivre = String(b.texto || "");
      const e = await textoLivre(Number(d.lead), d, txtLivre);
      await db.from("mt_kommo_evento").insert({ os_id: os, tipo: e ? "falhou" : "enviado", modelo: "texto", canal: "whatsapp", por: b.por || "", erro: e, texto: e ? null : txtLivre });
      return json({ ok: !e, erro: e });
    }
    return json({ ok: false, erro: "ação desconhecida" }, 400);
  } catch (e: any) {
    return json({ ok: false, erro: String(e?.message || e).slice(0, 800) }, 200);
  }
});
