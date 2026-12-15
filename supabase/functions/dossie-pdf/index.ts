// Jurídico · monta o DOSSIÊ EM PDF de um cliente: capa, texto corrido (linha do tempo, tickets,
// comentários), as fotos da montagem e, no fim, os PDFs originais da venda anexados página a página.
// Roda no Supabase porque os arquivos estão no bucket privado juridico-dossie.
// Cabeçalho x-exact-segredo. Devolve um link assinado.
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
// pdf-lib escreve em WinAnsi; o que não couber lá vira um equivalente, senão a página inteira falha.
const seguro = (t: string) => String(t ?? "")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/—/g, "-").replace(/–/g, "-").replace(/…/g, "...")
  .replace(/ /g, " ")
  .replace(/[^\x00-\xFF]/g, "");

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const b: any = await req.json().catch(() => ({}));

  const doc = await PDFDocument.create();
  doc.setTitle(seguro(b.titulo || "Dossiê"));
  const F = await doc.embedFont(StandardFonts.Helvetica);
  const B = await doc.embedFont(StandardFonts.HelveticaBold);
  const A4: [number, number] = [595.28, 841.89];
  const M = 50, LARG = A4[0] - M * 2;
  let pg = doc.addPage(A4), y = A4[1] - M;
  const nova = () => { pg = doc.addPage(A4); y = A4[1] - M; };
  const espaco = (h: number) => { if (y - h < M + 24) nova(); };

  const quebra = (t: string, f: any, tam: number, larg = LARG) => {
    const linhas: string[] = [];
    for (const bruta of seguro(t).split("\n")) {
      let atual = "";
      for (const p of bruta.split(/\s+/)) {
        const tenta = atual ? atual + " " + p : p;
        if (f.widthOfTextAtSize(tenta, tam) > larg && atual) { linhas.push(atual); atual = p; } else atual = tenta;
      }
      linhas.push(atual);
    }
    return linhas;
  };
  const texto = (t: string, o: any = {}) => {
    const tam = o.tam || 10, f = o.neg ? B : F, cor = o.cor || rgb(0.1, 0.1, 0.12), ident = o.ident || 0;
    for (const l of quebra(t, f, tam, LARG - ident)) {
      espaco(tam + 4);
      pg.drawText(l, { x: M + ident, y: y - tam, size: tam, font: f, color: cor });
      y -= tam + (o.entre ?? 4);
    }
    y -= o.depois ?? 0;
  };
  const risco = (c = rgb(0.85, 0.86, 0.88)) => { espaco(10); pg.drawLine({ start: { x: M, y: y - 4 }, end: { x: M + LARG, y: y - 4 }, thickness: 0.8, color: c }); y -= 14; };
  const h1 = (t: string) => { nova(); pg.drawRectangle({ x: M, y: y - 26, width: LARG, height: 26, color: rgb(0.11, 0.17, 0.33) });
    pg.drawText(seguro(t), { x: M + 10, y: y - 19, size: 13, font: B, color: rgb(1, 1, 1) }); y -= 40; };
  const h2 = (t: string) => { espaco(26); y -= 6; texto(t, { tam: 11.5, neg: true, cor: rgb(0.11, 0.17, 0.33), depois: 3 }); risco(); };
  const kv = (k: string, v: string) => {
    const lk = 130; espaco(14);
    pg.drawText(seguro(k), { x: M, y: y - 10, size: 9.5, font: B, color: rgb(0.35, 0.37, 0.42) });
    const ls = quebra(v, F, 10, LARG - lk);
    ls.forEach((l, i) => { if (i) espaco(13); pg.drawText(l, { x: M + lk, y: y - 10, size: 10, font: F, color: rgb(0.1, 0.1, 0.12) }); if (i < ls.length - 1) y -= 13; });
    y -= 15;
  };

  // ---- capa
  pg.drawRectangle({ x: 0, y: A4[1] - 190, width: A4[0], height: 190, color: rgb(0.11, 0.17, 0.33) });
  pg.drawText(seguro(b.cabecalho || "ALIANCA MOVEIS"), { x: M, y: A4[1] - 60, size: 11, font: B, color: rgb(0.65, 0.73, 0.9) });
  quebra(b.titulo || "", B, 22).forEach((l, i) => pg.drawText(l, { x: M, y: A4[1] - 95 - i * 26, size: 22, font: B, color: rgb(1, 1, 1) }));
  pg.drawText(seguro(b.subtitulo || ""), { x: M, y: A4[1] - 165, size: 10.5, font: F, color: rgb(0.78, 0.83, 0.93) });
  y = A4[1] - 225;
  for (const [k, v] of (b.capa || [])) kv(k, v);

  // ---- blocos de texto
  for (const bl of (b.blocos || [])) {
    if (bl.t === "h1") h1(bl.v);
    else if (bl.t === "h2") h2(bl.v);
    else if (bl.t === "kv") kv(bl.k, bl.v);
    else if (bl.t === "cita") {
      espaco(30); const ls = quebra(bl.v, F, 10, LARG - 26); const alt = ls.length * 14 + 12;
      espaco(alt);
      pg.drawRectangle({ x: M, y: y - alt + 6, width: LARG, height: alt, color: rgb(0.97, 0.95, 0.90) });
      pg.drawRectangle({ x: M, y: y - alt + 6, width: 3.5, height: alt, color: rgb(0.78, 0.55, 0.12) });
      ls.forEach((l, i) => pg.drawText(l, { x: M + 14, y: y - 10 - i * 14, size: 10, font: F, color: rgb(0.25, 0.18, 0.02) }));
      y -= alt + 8;
    }
    else if (bl.t === "nota") texto(bl.v, { tam: 9, cor: rgb(0.42, 0.44, 0.48), depois: 4 });
    else texto(bl.v, { depois: bl.depois ?? 6 });
  }

  // ---- fotos
  const baixa = async (p: string) => { const r = await sb.storage.from("juridico-dossie").download(p); return r.data ? new Uint8Array(await r.data.arrayBuffer()) : null; };
  if ((b.imagens || []).length) {
    h1(b.tituloImagens || "FOTOS");
    for (const im of b.imagens) {
      const by = await baixa(im.path); if (!by) { texto("[nao foi possivel abrir " + im.path + "]", { tam: 9 }); continue; }
      let img: any = null;
      try { img = await doc.embedJpg(by); } catch { try { img = await doc.embedPng(by); } catch { /* nao e imagem */ } }
      if (!img) { texto("[arquivo nao e imagem: " + im.path + "]", { tam: 9 }); continue; }
      const esc = Math.min(LARG / img.width, 560 / img.height);
      const w = img.width * esc, h = img.height * esc;
      if (y - h - 30 < M) nova();
      pg.drawImage(img, { x: M + (LARG - w) / 2, y: y - h, width: w, height: h });
      y -= h + 6;
      texto(im.legenda || im.path, { tam: 8.5, cor: rgb(0.42, 0.44, 0.48), depois: 14 });
    }
  }

  // ---- PDFs originais, anexados inteiros
  for (const a of (b.pdfs || [])) {
    const by = await baixa(a.path);
    h1(a.titulo || a.path);
    if (!by) { texto("[nao foi possivel abrir " + a.path + "]"); continue; }
    texto(a.nota || "Documento original anexado na integra nas paginas seguintes.", { tam: 9.5, cor: rgb(0.42, 0.44, 0.48) });
    try {
      const orig = await PDFDocument.load(by, { ignoreEncryption: true });
      const pags = await doc.copyPages(orig, orig.getPageIndices());
      pags.forEach((p) => doc.addPage(p));
    } catch (e: any) { texto("[PDF ilegivel: " + String(e?.message || e) + "]", { tam: 9 }); }
  }

  // ---- rodapé com numeração
  const todas = doc.getPages();
  todas.forEach((p, i) => {
    p.drawText(seguro((b.rodape || "") + "  ·  pag. " + (i + 1) + " de " + todas.length),
      { x: M, y: 24, size: 7.5, font: F, color: rgb(0.55, 0.57, 0.62) });
  });

  const bytes = await doc.save();
  const path = `${b.chave || "dossie"}/${b.arquivo || "dossie.pdf"}`;
  const up = await sb.storage.from("juridico-dossie").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error) return json({ erro: up.error.message }, 500);
  const s = await sb.storage.from("juridico-dossie").createSignedUrl(path, 60 * 60 * 24 * 90);
  return json({ ok: true, path, paginas: todas.length, bytes: bytes.length, link: s.data?.signedUrl });
});
