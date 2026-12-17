// Montagem · "Imprimir Agenda" do Exact (o PDF da agenda da O.S.: cliente, endereço, itens com o valor do montador,
// total e as imagens do projeto) — o mesmo arquivo do botão "Imprimir Agenda" do Exact:
//   GET /schedule/sale/{os}  → o PDF em base64
// Chamada pelo navegador / app, com o login da pessoa. Só baixa quem pode ver a O.S.:
//   o montador dela (mt_minha_os responde sem erro) ou quem agenda montagem (pode_mt_agendar).
// + as imagens e PDFs extras que o suporte subiu no 360 (mt_arquivo origem 360, não tiradas) entram no fim do PDF.
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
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
    const { data: suporte } = agenda ? { data: true } : await doUsuario.rpc("pode_imagens_montagem");
    if (!agenda && !suporte) {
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
    try { b64 = await comExtras(b64, os); } catch (e) { console.error("extras no PDF:", e); /* segue o PDF do Exact */ }
    return json({ ok: true, nome: `agenda-OS-${os}.pdf`, pdf: b64 });
  } catch (e: any) {
    return json({ erro: String(e?.message || e).slice(0, 300) }, 200);
  }
});

// junta no fim do PDF do Exact uma página por imagem extra (A4, imagem centralizada, título no topo)
async function comExtras(b64: string, os: number): Promise<string> {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: ex } = await sb.from("mt_arquivo").select("nome, mime, bucket, path").eq("os_id", os).eq("origem", "360").eq("oculto", false).order("em");
  if (!ex?.length) return b64;
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const pdf = await PDFDocument.load(bin, { ignoreEncryption: true });
  const fonte = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H, M] = [595.28, 841.89, 36];
  let n = 0;
  for (const a of ex) {
    const { data: blob } = await sb.storage.from(a.bucket || "montagem").download(a.path);
    if (!blob) continue;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // PDF extra: as páginas dele entram inteiras
    if (/pdf/i.test(a.mime || "")) {
      try { const outro = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pags = await pdf.copyPages(outro, outro.getPageIndices()); pags.forEach((p) => pdf.addPage(p)); n++; } catch { /* PDF ilegível: pula */ }
      continue;
    }
    let img;
    try { img = /png/i.test(a.mime || "") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes); } catch { continue; }
    n++;
    const pg = pdf.addPage([W, H]);
    const tit = `Imagem extra — O.S. ${os}` + (a.nome ? ` — ${String(a.nome).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").slice(0, 60)}` : "");
    pg.drawText(tit, { x: M, y: H - M, size: 11, font: fonte, color: rgb(0.02, 0.25, 0.16) });
    const maxW = W - 2 * M, maxH = H - 2 * M - 24;
    const r = Math.min(maxW / img.width, maxH / img.height, 1.5);
    const w = img.width * r, h = img.height * r;
    pg.drawImage(img, { x: (W - w) / 2, y: M + (maxH - h) / 2, width: w, height: h });
  }
  if (!n) return b64;
  const out = await pdf.save();
  let s = ""; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return btoa(s);
}
