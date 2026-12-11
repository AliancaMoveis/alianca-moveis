// "Conectar Google" — gera o token de atualização certo para o Google Ads (com o GOOGLE_CLIENT_ID/SECRET do Vercel)
// e guarda no banco (segredos.google_refresh_token), sem ninguém precisar copiar token.
// 1) o app faz POST com o login do 360              → confere acesso e devolve o link do Google
// 2) o Google volta com ?code&state                  → troca pelo token e grava
const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://byunwadtkvgwqnlxhpcn.supabase.co";
const SUPA_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_ONP-uDLUTJruInBWEfaabA_2kn_OQrc";
const RETORNO = "https://alianca360.vercel.app/api/google-oauth";
const env = (k: string) => String(process.env[k] || "").trim();

async function rpc(fn: string, args: any, token?: string) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SUPA_KEY, Authorization: "Bearer " + (token || SUPA_KEY), "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const j: any = await r.json().catch(() => null); if (!r.ok) throw new Error((j && j.message) || "erro"); return j;
}
const pagina = (res: any, ok: boolean, msg: string) => { res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(ok ? 200 : 400).send(`<!doctype html><meta charset="utf-8"><title>Google Ads</title><body style="font-family:system-ui;padding:40px;text-align:center"><h2>${ok ? "✔ Google Ads conectado" : "⚠ Não conectou"}</h2><p>${msg}</p><p><a href="/">Voltar ao ALIANÇA 360</a></p></body>`); };

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  const q = req.query || {};
  const seg = env("ORQ_SEGREDO");
  if (!env("GOOGLE_CLIENT_ID") || !env("GOOGLE_CLIENT_SECRET")) return pagina(res, false, "GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET precisam estar no Vercel.");
  try {
    if (req.method === "POST") {
      const tok = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      await rpc("orq_estado", { p_seg: null }, tok); // só quem vê anúncios
      const state = Array.from(crypto.getRandomValues(new Uint8Array(18))).map(b => b.toString(16).padStart(2, "0")).join("");
      await rpc("orq_segredo_gravar", { p_seg: seg, p_chave: "google_oauth_state", p_valor: state + "|" + (Date.now() + 10 * 60_000) });
      const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      u.search = new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), redirect_uri: RETORNO, response_type: "code", scope: "https://www.googleapis.com/auth/adwords", access_type: "offline", prompt: "consent", state }).toString();
      return res.status(200).json({ url: u.toString() });
    }
    if (q.error) return pagina(res, false, "O Google recusou: " + String(q.error));
    if (q.code && q.state) {
      const salvo = String(await rpc("orq_segredo_ler", { p_seg: seg, p_chave: "google_oauth_state" }) || "");
      const [st, exp] = salvo.split("|");
      if (!st || st !== String(q.state) || Date.now() > Number(exp)) return pagina(res, false, "Link expirado. Clique em Conectar Google de novo.");
      const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: String(q.code), client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: RETORNO, grant_type: "authorization_code" }) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok || !j.refresh_token) return pagina(res, false, "O Google não devolveu o token (" + (j.error_description || j.error || r.status) + ").");
      await rpc("orq_segredo_gravar", { p_seg: seg, p_chave: "google_refresh_token", p_valor: j.refresh_token });
      await rpc("orq_segredo_gravar", { p_seg: seg, p_chave: "google_oauth_state", p_valor: "" });
      return pagina(res, true, "Pode fechar esta aba. O Orquestrador já usa a conta do Google Ads.");
    }
    return pagina(res, false, "Abra pelo botão Conectar Google no Orquestrador.");
  } catch (e: any) { return pagina(res, false, e.message || "Erro"); }
}
