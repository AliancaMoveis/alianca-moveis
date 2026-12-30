// Vendas · puxa o relatório de vendas do Exact (o mesmo botão "Relatório de Vendas" do Checklist) e guarda no 360.
// Rota do Exact: GET /tickets/sales-report?start=AAAA-MM-DD&end=AAAA-MM-DD (CSV, com a coluna "Incluído por").
// Chamada pelo banco (pg_cron / pg_net) com o cabeçalho x-exact-segredo: {acao:"vendas", de, ate, quem}
// 10/12/2026 — {acao:"itens", de, ate}: relatório "Venda" (Relatórios → Venda), uma linha por ITEM com código e foto.
//   Rota: POST /tickets/reports {type:"sale", startDate, endDate} — no máximo 15 dias por consulta; aqui vai em blocos.
// {acao:"foto", item}: a foto do item vendido (GET /tickets/reports/sales/items/{id}/photo), guardada no balde exact-fotos.
//   Esta aceita também o login do usuário do 360 (é chamada pela tela do pós-venda rápido e pela consulta de produto),
//   por isso responde ao navegador com CORS (10/12/2026: sem isso a tela mostrava "foto indisponível").
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://api-alianca.codr.software/api";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json", ...CORS } });

/** CSV do Exact ("a","b",…) → linhas */
function lerCsv(txt: string): string[][] {
  const out: string[][] = []; let lin: string[] = []; let cel = ""; let q = false;
  const t = txt.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += ch; continue; }
    if (ch === '"') q = true; else if (ch === ",") { lin.push(cel); cel = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; lin.push(cel); cel = ""; if (lin.some(x => x !== "")) out.push(lin); lin = []; }
    else cel += ch;
  }
  if (cel !== "" || lin.length) { lin.push(cel); if (lin.some(x => x !== "")) out.push(lin); }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("*").eq("id", 1).maybeSingle();
  const b = await req.json().catch(() => ({}));
  const porSegredo = !!cfg?.segredo && req.headers.get("x-exact-segredo") === cfg.segredo;
  let porUsuario = false;
  if (!porSegredo && b.acao === "foto") {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = jwt ? await sb.auth.getUser(jwt) : { data: null } as any;
    if (u?.user?.id) { const { data: us } = await sb.from("usuarios").select("ativo").eq("id", u.user.id).maybeSingle(); porUsuario = !!us?.ativo; }
  }
  if (!porSegredo && !porUsuario) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  if (b.acao === "foto") {
    try {
      const item = Number(b.item);
      const { data: it } = await sb.from("exact_venda_item").select("item_id, venda, tem_foto, foto_path").eq("item_id", item).maybeSingle();
      if (!it) return json({ erro: "item não encontrado" }, 404);
      let path = it.foto_path as string | null;
      if (!path) {
        const r = await fetch(`${API}/tickets/reports/sales/items/${item}/photo`, { headers: { Authorization: "Bearer " + token } });
        if (!r.ok) return json({ erro: r.status === 404 ? "este item não tem foto no Exact" : `o Exact não entregou a foto (${r.status})` }, 200);
        const ct = r.headers.get("content-type") || "image/jpeg";
        const ext = ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : "jpg";
        path = `${it.venda}/${item}.${ext}`;
        const up = await sb.storage.from("exact-fotos").upload(path, new Uint8Array(await r.arrayBuffer()), { contentType: ct, upsert: true });
        if (up.error) throw new Error(up.error.message);
        await sb.from("exact_venda_item").update({ foto_path: path }).eq("item_id", item);
      }
      const { data: s } = await sb.storage.from("exact-fotos").createSignedUrl(path, 3600);
      return json({ ok: true, url: s?.signedUrl });
    } catch (e: any) { return json({ erro: String(e?.message || e) }, 200); }
  }
  if (b.acao === "itens") {
    try {
      const de = String(b.de || "").slice(0, 10), ate = String(b.ate || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < de) return json({ erro: "período inválido" }, 400);
      const dia = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
      let ini = de, linhas = 0, vendas = 0, blocos = 0;
      while (ini <= ate && blocos < 30) {
        const fim = dia(ini, 14) < ate ? dia(ini, 14) : ate;
        const r = await fetch(`${API}/tickets/reports`, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ type: "sale", startDate: ini, endDate: fim }) });
        const t = await r.text();
        if (!r.ok) throw new Error(`relatório de venda ${ini}..${fim} → ${r.status} ${t.slice(0, 200)}`);
        const l: any[] = JSON.parse(t)?.data || [];
        for (let i = 0; i < l.length; i += 500) {
          const { data, error } = await sb.rpc("_exact_venda_itens_aplicar", { p: l.slice(i, i + 500) });
          if (error) throw new Error(error.message);
          vendas += Number(data?.vendas_preenchidas || 0);
        }
        linhas += l.length; blocos++; ini = dia(fim, 1);
      }
      const res = { ok: true, de, ate, linhas, blocos, vendas_preenchidas: vendas };
      await sb.from("exact_log").insert({ tipo: "vendas_itens", ok: true, detalhe: JSON.stringify({ ...res, quem: b.quem || "" }) });
      return json(res);
    } catch (e: any) {
      await sb.from("exact_log").insert({ tipo: "vendas_itens", ok: false, detalhe: String(e?.message || e).slice(0, 2000) });
      return json({ erro: String(e?.message || e) }, 500);
    }
  }
  try {
    const de = String(b.de || "").slice(0, 10), ate = String(b.ate || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < de) return json({ erro: "período inválido" }, 400);
    const r = await fetch(`${API}/tickets/sales-report?start=${de}&end=${ate}`, { headers: { Authorization: "Bearer " + token } });
    const txt = await r.text();
    if (!r.ok) throw new Error(`sales-report → ${r.status} ${txt.slice(0, 200)}`);
    let csv = txt; try { const d = JSON.parse(txt); csv = typeof d === "string" ? d : typeof d?.data === "string" ? d.data : txt; } catch { /* já é CSV */ }
    const ls = lerCsv(csv); if (!ls.length) throw new Error("relatório vazio");
    const cab = ls[0].map(x => x.trim());
    if (!cab.includes("ID") || !cab.includes("SituaçãoVenda")) throw new Error("Relatório do Exact mudou de formato: " + cab.join(", "));
    const linhas = ls.slice(1).map(l => Object.fromEntries(cab.map((c, i) => [c, (l[i] ?? "").trim()])));
    let novos = 0, atualizados = 0;
    for (let i = 0; i < linhas.length; i += 400) {
      const { data, error } = await sb.rpc("_exact_vendas_rel_aplicar", { p: linhas.slice(i, i + 400) });
      if (error) throw new Error(error.message);
      novos += data.novos; atualizados += data.atualizados;
    }
    const res = { ok: true, de, ate, linhas: linhas.length, novos, atualizados };
    await sb.from("exact_log").insert({ tipo: "vendas", ok: true, detalhe: JSON.stringify({ ...res, quem: b.quem || "" }) });
    return json(res);
  } catch (e: any) {
    await sb.from("exact_log").insert({ tipo: "vendas", ok: false, detalhe: String(e?.message || e).slice(0, 2000) });
    return json({ erro: String(e?.message || e) }, 500);
  }
});
