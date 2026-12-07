// Montagem · "Imprimir Agenda" do Exact (o PDF da agenda da O.S.: cliente, endereço, itens com o valor do montador,
// total e as imagens do projeto) — o mesmo arquivo do botão "Imprimir Agenda" do Exact:
//   GET /schedule/sale/{os}  → o PDF em base64
// Chamada pelo navegador / app, com o login da pessoa. Só baixa quem pode ver a O.S.:
//   o montador dela (mt_minha_os responde sem erro) ou quem agenda montagem (pode_mt_agendar).
import { createClient } from "npm:@supabase/supabase-js@2";
const API = "https://alianca-api.ddnsking.com/api";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") || "";
    const doUsuario = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u } = await doUsuario.auth.getUser();
    if (!u?.user) return json({ erro: "Entre no 360 de novo" }, 401);
    const b: any = await req.json().catch(() => ({}));
    const os = Number(b.os);
    if (!(os > 0)) return json({ erro: "informe a O.S." }, 400);
    // permissão: montador da O.S. ou quem agenda
    const { data: agenda } = await doUsuario.rpc("pode_mt_agendar");
    if (!agenda) {
      const { error } = await doUsuario.rpc("mt_minha_os", { p_os: os });
      if (error) return json({ erro: "Esta O.S. não é sua" }, 403);
    }
    const r = await fetch(API + `/schedule/sale/${os}`, { headers: { Authorization: "Bearer " + Deno.env.get("EXACT_TOKEN") } });
    const txt = await r.text();
    if (!r.ok) return json({ erro: `O Exact não gerou o PDF (${r.status})` }, 200);
    let b64: any = txt; try { b64 = JSON.parse(txt); } catch { /* veio texto puro */ }
    if (b64 && typeof b64 === "object") b64 = b64.data ?? b64.pdf ?? b64.file ?? "";
    b64 = String(b64 || "").replace(/^data:application\/pdf;base64,/, "").trim();
    if (b64.length < 100) return json({ erro: "O Exact devolveu o PDF vazio" }, 200);
    return json({ ok: true, nome: `agenda-OS-${os}.pdf`, pdf: b64 });
  } catch (e: any) {
    return json({ erro: String(e?.message || e).slice(0, 300) }, 200);
  }
});
