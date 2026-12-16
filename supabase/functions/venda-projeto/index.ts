// venda-projeto · imagens e PDFs do projeto anexados à venda no Exact, para a Jornada do cliente
// { vendas: ["1323764", …], pular?: [ids] } → { imagens, pdfs, faltam } com link assinado de 6 h. Baixa até 6 por chamada; a tela chama de novo enquanto faltar.
// Quem pode: jornada_vendas_ok (mesma permissão da Jornada). Guardado em checklist/_venda/<venda>/<id>-<nome>; o que a montagem já baixou é reaproveitado.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const TETO = 20 * 1024 * 1024;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const lista = (d: any): any[] => Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
const limpo = (n: string) => String(n || "arquivo").split(/[\\/]/).pop()!.normalize("NFD").replace(/[^\w.\- ]+/g, "").slice(-90);
const MIMES: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const mimeDe = (nome: string) => MIMES[(nome.toLowerCase().match(/\.([a-z0-9]{2,5})$/) || [])[1] || ""] || "";

async function baixarLegado(token: string, id: number): Promise<Uint8Array | null> {
  const r = await fetch(`${API}/attachment/download-legacy/${id}`, { headers: { Authorization: "Bearer " + token } });
  if (!r.ok || !r.body) return null;
  let out = new Uint8Array(1 << 20), n = 0, num = -1, fase = 0; // 0=antes do "[", 1=lendo, 2=fim
  const rd = r.body.getReader();
  try {
    while (true) {
      const { done, value } = await rd.read();
      if (done || !value) break;
      for (let i = 0; i < value.length; i++) {
        const c = value[i];
        if (fase === 0) { if (c === 0x5b) fase = 1; continue; }        // '['
        if (c >= 0x30 && c <= 0x39) { num = (num < 0 ? 0 : num) * 10 + (c - 0x30); continue; }
        if (num >= 0) {
          if (n === out.length) { const o = new Uint8Array(out.length * 2); o.set(out); out = o; }
          out[n++] = num & 0xff; num = -1;
        }
        if (c === 0x5d) { fase = 2; break; }                            // ']'
      }
      if (fase === 2) break;
      if (n > TETO) { await rd.cancel(); return null; }                 // grande demais: fica no Exact
    }
  } catch { return null; }
  if (num >= 0) {
    if (n === out.length) { const o = new Uint8Array(out.length + 1); o.set(out); out = o; }
    out[n++] = num & 0xff;
  }
  return n ? out.subarray(0, n) : null;
}


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return json({ erro: "Entre no 360 de novo" }, 401);
  const URL_ = Deno.env.get("SUPABASE_URL")!, token = Deno.env.get("EXACT_TOKEN") || "";
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  const b: any = await req.json().catch(() => ({}));
  const usu = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const adm = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const { data: ok, error } = await usu.rpc("jornada_vendas_ok", { p_vendas: (Array.isArray(b.vendas) ? b.vendas : []).map(String) });
    if (error) return json({ erro: error.message }, 403);
    const vendas: string[] = ok || [];
    if (!vendas.length) return json({ erro: "Venda não encontrada" }, 404);

    let semResposta = 0;
    const arqs = (await Promise.all(vendas.map(async (venda) => {
      try {
        const r = await fetch(API + `/attachments-legacy/${venda}`, { headers: { Authorization: "Bearer " + token } });
        if (!r.ok) throw new Error(String(r.status));
        return lista(await r.json()).map((a: any) => { const nome = limpo(a.originalFileName || a.fileName || a.name); return { id: Number(a.id) || 0, nome, em: a.createdAt || "", venda, mime: mimeDe(nome), bucket: "", path: "" }; });
      } catch { semResposta++; return []; }
    }))).flat().filter((a) => a.id && a.mime);
    if (semResposta === vendas.length) return json({ erro: "O Exact não respondeu agora. Tente de novo em instantes." }, 502);

    // já guardados: pela montagem (mt_arquivo) ou por esta função
    const ids = arqs.map((a) => a.id);
    const { data: mt } = ids.length ? await adm.from("mt_arquivo").select("legacy_id, bucket, path").in("legacy_id", ids) : { data: [] };
    const daMt = new Map((mt || []).map((x: any) => [Number(x.legacy_id), x]));
    const guardados = new Set<string>();
    await Promise.all(vendas.map(async (v) => { const { data } = await adm.storage.from("checklist").list("_venda/" + v, { limit: 300 }); (data || []).forEach((o: any) => guardados.add("_venda/" + v + "/" + o.name)); }));
    for (const a of arqs) {
      const m: any = daMt.get(a.id), p = `_venda/${a.venda}/${a.id}-${a.nome}`;
      if (m?.path) { a.bucket = m.bucket || "montagem"; a.path = m.path; } else if (guardados.has(p)) { a.bucket = "checklist"; a.path = p; }
    }
    const pular = new Set((Array.isArray(b.pular) ? b.pular : []).map(Number)); // os que já falharam nesta abertura
    const faltando = arqs.filter((a) => !a.path && !pular.has(a.id)); const falhou: number[] = [];
    for (let i = 0; i < Math.min(6, faltando.length); i += 2) await Promise.all(faltando.slice(i, Math.min(i + 2, 6)).map(async (a) => {
      const bytes = await baixarLegado(token, a.id);
      if (!bytes) { falhou.push(a.id); return; }
      const p = `_venda/${a.venda}/${a.id}-${a.nome}`;
      const up = await adm.storage.from("checklist").upload(p, bytes, { contentType: a.mime, upsert: true });
      if (up.error) { falhou.push(a.id); return; }
      a.bucket = "checklist"; a.path = p;
    }));
    const prontos = arqs.filter((a) => a.path);
    for (const bk of [...new Set(prontos.map((a) => a.bucket))]) {
      const l: any[] = prontos.filter((a) => a.bucket === bk);
      const { data: s } = await adm.storage.from(bk).createSignedUrls(l.map((a) => a.path), 6 * 3600);
      (s || []).forEach((x: any, i: number) => { l[i].url = x?.signedUrl || ""; });
    }
    const sai = prontos.filter((a: any) => a.url).map((a: any) => ({ id: a.id, nome: a.nome, venda: a.venda, em: a.em, url: a.url, img: a.mime.startsWith("image/") }));
    return json({ imagens: sai.filter((x) => x.img), pdfs: sai.filter((x) => !x.img), faltam: Math.max(0, faltando.length - 6), falhou, total: arqs.length });
  } catch (e: any) { return json({ erro: String(e?.message || e) }, 500); }
});
