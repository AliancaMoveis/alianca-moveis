// CHAT DOS LEADS — envio de resposta pela atendente (texto, foto, áudio, arquivo).
// Texto sai pelo robô "360 mensagem livre" da Kommo (só dentro das 24 h depois da última mensagem do cliente).
// Foto, vídeo, áudio e arquivo saem NATIVOS (Drive da Kommo + talks/{id}/send_message); se a Kommo recusar, cai no link seguro de 30 dias.
// Quem pode responder é decidido no banco (lc_pode_enviar) — aqui só se repassa.

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const resp = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { ...cors, "Content-Type": "application/json" } });
const SB = () => Deno.env.get("SUPABASE_URL")!;
const SR = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cab = () => ({ apikey: SR(), Authorization: `Bearer ${SR()}`, "Content-Type": "application/json" });

async function segredo(chave: string): Promise<string> {
  const r = await fetch(`${SB()}/rest/v1/segredos?chave=eq.${chave}&select=valor`, { headers: cab() });
  const d = await r.json();
  if (!Array.isArray(d) || !d.length) throw new Error(`segredo ${chave} não encontrado`);
  return d[0].valor as string;
}
async function kommo(caminho: string, init: RequestInit = {}) {
  const base = await segredo("kommo_base"), tok = await segredo("kommo_token");
  const r = await fetch(base + caminho, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${tok}`, "Content-Type": "application/json" } });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { st: r.status, d };
}
async function rpc(nome: string, corpo: unknown) {
  const r = await fetch(`${SB()}/rest/v1/rpc/${nome}`, { method: "POST", headers: cab(), body: JSON.stringify(corpo) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { st: r.status, d };
}
async function linkArquivo(path: string): Promise<string> {
  const r = await fetch(`${SB()}/storage/v1/object/sign/lead-chat/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST", headers: cab(), body: JSON.stringify({ expiresIn: 30 * 24 * 3600 }),
  });
  if (r.status !== 200) return "";
  const d = await r.json().catch(() => ({}));
  const u = String(d?.signedURL || d?.signedUrl || "");
  return u ? `${SB()}/storage/v1${u.startsWith("/") ? "" : "/"}${u}` : "";
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
// manda o arquivo ao Drive da Kommo e devolve os dois ids que a mensagem nativa pede
async function subirDrive(path: string, nome: string, mime: string): Promise<{ uuid: string; versao: string } | { erro: string }> {
  const tok = await segredo("kommo_token");
  const f = await fetch(`${SB()}/storage/v1/object/lead-chat/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: cab() });
  if (f.status !== 200) return { erro: "arquivo não encontrado no armazenamento" };
  const bytes = new Uint8Array(await f.arrayBuffer());
  const h = { Authorization: `Bearer ${tok}` };
  const s = await fetch("https://drive-c.kommo.com/v1.0/sessions", { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ file_name: nome, file_size: bytes.length, content_type: mime || "application/octet-stream" }) });
  const sj: any = await s.json().catch(() => ({}));
  if (s.status !== 200 || !sj.upload_url) return { erro: "drive recusou a sessão (" + s.status + ")" };
  const parte = Number(sj.max_part_size || 524288);
  let url: string = sj.upload_url, fim: any = null;
  for (let i = 0; i < bytes.length || i === 0; i += parte) {
    const u = await fetch(url, { method: "POST", headers: { ...h, "Content-Type": "application/octet-stream" }, body: bytes.subarray(i, i + parte) });
    const uj: any = await u.json().catch(() => ({}));
    if (u.status !== 200) return { erro: "drive recusou o envio (" + u.status + ")" };
    if (i + parte >= bytes.length) { fim = uj; break; }
    url = uj.next_url || uj.upload_url || url;
  }
  const txt = JSON.stringify(fim || {});
  const uuid = String(fim?.uuid || fim?._links?.self?.href?.match(UUID)?.[0] || "");
  const versao = String(fim?.version_uuid || fim?.current_version?.uuid || fim?.version?.uuid || fim?._links?.download_version?.href?.split("/").filter((x: string) => UUID.test(x))[1] || "");
  if (!uuid || !versao) return { erro: "drive não devolveu os identificadores: " + txt.slice(0, 200) };
  return { uuid, versao };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const u = await fetch(`${SB()}/auth/v1/user`, { headers: { apikey: SR(), Authorization: `Bearer ${tok}` } });
    const uid = u.status === 200 ? (await u.json())?.id : null;
    if (!uid) return resp({ erro: "Sessão expirada — entre de novo" }, 401);

    const b = await req.json();
    const conversa = String(b.conversa_id || "");
    const tipo = ["text", "picture", "voice", "audio", "video", "file"].includes(b.tipo) ? b.tipo : "text";
    const texto = String(b.texto || "").trim();
    const path = b.path ? String(b.path) : "";
    if (!conversa) return resp({ erro: "Conversa não informada" }, 400);
    if (tipo === "text" && !texto) return resp({ erro: "Escreva a mensagem" }, 400);
    if (tipo !== "text" && !path.startsWith(conversa + "/")) return resp({ erro: "Arquivo inválido para esta conversa" }, 400);

    const pe = await rpc("lc_pode_enviar", { p_id: conversa, p_uid: uid });
    if (pe.st !== 200 || pe.d?.erro) return resp({ erro: pe.d?.erro || "Não foi possível verificar a conversa" }, 403);
    if (!pe.d.janela_ok) return resp({ erro: "A janela de 24 h fechou: o cliente não escreve há mais de um dia. Só é possível mandar um modelo aprovado (pela Kommo).", janela: false }, 409);
    if (pe.d.canal && pe.d.canal !== "waba") return resp({ erro: "Este canal (" + pe.d.canal + ") ainda não responde pelo 360 — responda pela Kommo." }, 409);
    const lead = Number(pe.d.lead_id || 0);
    if (!lead) return resp({ erro: "Esta conversa não tem lead na Kommo" }, 409);

    const rec = await (await fetch(`${SB()}/rest/v1/lc_mensagem?conversa_id=eq.${conversa}&dir=eq.out&status=eq.enviando&criada_em=gte.${encodeURIComponent(new Date(Date.now() - 8000).toISOString())}&select=id&limit=1`, { headers: cab() })).json();
    if (Array.isArray(rec) && rec.length) return resp({ erro: "Aguarde o envio anterior terminar (poucos segundos)" }, 429);

    const anexo = tipo === "text" ? null : { path, nome: String(b.nome || "arquivo"), mime: String(b.mime || ""), tamanho: Number(b.tamanho || 0) };
    const mid = (await rpc("lc_saida", { p_id: conversa, p_uid: uid, p_tipo: tipo, p_texto: texto, p_anexo: anexo, p_status: "enviando", p_erro: null })).d;

    let erro = "", via = "bot";
    // 1) mídia nativa (aparece no WhatsApp do cliente como foto/áudio/arquivo de verdade)
    let feito = false;
    if (tipo !== "text" && pe.d.talk_id) {
      try {
        const nome = String(b.nome || "arquivo").replace(/[^\w.\-]+/g, "_");
        const dr = await subirDrive(path, nome, String(b.mime || ""));
        if ("uuid" in dr) {
          const tp = tipo === "picture" ? "picture" : tipo === "video" ? "video" : "file";
          const env: any = { attachment: { type: tp, drive_uuid: dr.uuid, drive_version_uuid: dr.versao } };
          if (texto) env.text = texto;
          const sm = await kommo(`/api/v4/talks/${pe.d.talk_id}/send_message`, { method: "POST", body: JSON.stringify(env) });
          if (sm.st >= 200 && sm.st < 300) { feito = true; via = "nativo"; }
          else erro = `nativo recusado (${sm.st}: ${JSON.stringify(sm.d).slice(0, 160)})`;
        } else erro = "nativo: " + dr.erro;
      } catch (e) { erro = "nativo: " + String((e as Error).message || e); }
    }
    // 2) texto (ou mídia que a Kommo não aceitou): robô "360 mensagem livre"; mídia vai como link
    if (!feito) {
      let enviar = texto;
      if (tipo !== "text") {
        const l = await linkArquivo(path);
        if (!l) erro = "Não consegui gerar o link do arquivo";
        const rot = tipo === "picture" ? "🖼 Foto" : tipo === "voice" || tipo === "audio" ? "🎤 Áudio" : tipo === "video" ? "🎥 Vídeo" : "📎 Arquivo";
        enviar = (texto ? texto + "\n\n" : "") + rot + ": " + l;
      }
      const prevNativo = erro; erro = "";
      const cf = Number(await segredo("kommo_cf_mensagem")), bot = Number(await segredo("kommo_bot_mensagem"));
      if (!cf || !bot) erro = "Envio de mensagem livre não está configurado na Kommo";
      else {
        const corpo: any = { custom_fields_values: [{ field_id: cf, values: [{ value: enviar }] }] };
        if (pe.d.kommo_user_id) corpo.responsible_user_id = Number(pe.d.kommo_user_id);
        const up = await kommo(`/api/v4/leads/${lead}`, { method: "PATCH", body: JSON.stringify(corpo) });
        if (up.st !== 200) erro = `não gravei a mensagem no lead (${up.st})`;
        else {
          const run = await kommo(`/api/v4/bots/${bot}/run`, { method: "POST", body: JSON.stringify({ entity_id: lead, entity_type: "leads" }) });
          if (!(run.st >= 200 && run.st < 300)) erro = `a Kommo recusou o envio (${run.st})`;
        }
      }
      if (!erro && prevNativo) via = "link (" + prevNativo.slice(0, 120) + ")";
    }
    await fetch(`${SB()}/rest/v1/lc_mensagem?id=eq.${mid}`, {
      method: "PATCH", headers: cab(), body: JSON.stringify(erro ? { status: "falhou", erro } : { status: "ok", erro: via === "nativo" || via === "bot" ? null : via }),
    });
    if (!erro) {
      await fetch(`${SB()}/rest/v1/lc_conversa?id=eq.${conversa}`, { method: "PATCH", headers: cab(),
        body: JSON.stringify({ ultima_em: new Date().toISOString(), ultima_dir: "out", nao_lidas: 0, ultima_texto: (texto || (tipo === "picture" ? "📷 Foto" : tipo === "video" ? "🎥 Vídeo" : tipo === "text" ? "" : tipo === "voice" || tipo === "audio" ? "🎤 Áudio" : "📎 Arquivo")).slice(0, 140) }) });
    }
    return erro ? resp({ erro, id: mid }, 502) : resp({ ok: true, id: mid, via });
  } catch (e) {
    return resp({ erro: String((e as Error).message || e) }, 500);
  }
});
