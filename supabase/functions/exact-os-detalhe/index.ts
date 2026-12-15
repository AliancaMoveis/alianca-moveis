// Exact · detalhe completo de O.S. (só leitura): pedido de peça com o motivo e a peça, as fotos do
// problema, os anexos, os comentários e o histórico. Serve para descobrir por que a assistência
// nasceu — erro de projeto, erro de montagem ou falta de fábrica.
// Também copia as fotos para o bucket privado montagem-analise e devolve links assinados.
// Cabeçalho x-exact-segredo. Grava em public.mt_consulta (chave + venda = id da O.S.).
import { createClient } from "npm:@supabase/supabase-js@2";
const API = "https://alianca-api.ddnsking.com/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const limpa = (o: any): any => Array.isArray(o) ? o.map(limpa) : o && typeof o === "object"
  ? Object.fromEntries(Object.entries(o).filter(([k]) => !/pass|hash|token|secret/i.test(k)).map(([k, v]) => [k, limpa(v)])) : o;

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const b: any = await req.json().catch(() => ({}));
  const chave = String(b.chave || "osdet");
  const ids: number[] = (b.ids || []).map(Number).filter(Boolean);
  const tok = Deno.env.get("EXACT_TOKEN")!;
  const auth = { Authorization: "Bearer " + tok };
  const get = async (rota: string) => {
    for (let t = 0; t < 2; t++) {
      try { const r = await fetch(API + rota, { headers: auth }); if (r.ok) return limpa(await r.json()); if (r.status < 500) return null; }
      catch { /* tenta de novo */ }
      await new Promise((r) => setTimeout(r, 400));
    }
    return null;
  };
  // baixa um anexo do Exact e guarda no bucket; devolve o link assinado
  const guardaFoto = async (os: number, id: any, nome: string): Promise<any> => {
    try {
      const r = await fetch(`${API}/attachment/download/${id}`, { headers: auth, redirect: "follow" });
      if (!r.ok) return { id, erro: "HTTP " + r.status };
      let bytes: Uint8Array, mime = r.headers.get("content-type") || "image/jpeg";
      if (mime.includes("json")) {
        const j: any = await r.json();
        const d = j?.data;
        if (d?.type === "Buffer" && Array.isArray(d.data)) { bytes = Uint8Array.from(d.data); mime = "image/jpeg"; }
        else {
          const link = j?.url || d?.url || (typeof d === "string" ? d : null);
          if (typeof link !== "string" || !link.startsWith("http")) return { id, erro: "sem arquivo" };
          const r2 = await fetch(link, { redirect: "follow" });
          if (!r2.ok) return { id, erro: "HTTP " + r2.status };
          bytes = new Uint8Array(await r2.arrayBuffer()); mime = r2.headers.get("content-type") || "image/jpeg";
        }
      } else bytes = new Uint8Array(await r.arrayBuffer());
      const ext = mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg";
      const path = `${chave}/${os}/${String(nome || id).replace(/[^\w.\-]+/g, "_").slice(0, 40)}_${id}${ext}`;
      const up = await sb.storage.from("montagem-analise").upload(path, bytes, { contentType: mime, upsert: true });
      if (up.error) return { id, erro: up.error.message };
      const s = await sb.storage.from("montagem-analise").createSignedUrl(path, 60 * 60 * 24 * 60);
      return { id, path, bytes: bytes.length, link: s.data?.signedUrl };
    } catch (e: any) { return { id, erro: String(e?.message || e) }; }
  };

  const fila = [...ids]; const feitos: any[] = [];
  const trab = async () => {
    for (;;) {
      const os = fila.shift(); if (!os) return;
      const d = await get(`/ticket/assemble/${os}`);
      const t = d?.data ?? d;
      if (!t) { feitos.push({ os, erro: "não li a O.S." }); continue; }
      const assist = t.idAssistTec ? await get(`/tickets/assist-products?idAssistTec=${t.idAssistTec}`) : null;
      // fotos: anexos da O.S. + as imagens do problema dentro do pedido de peça
      const alvos: any[] = [];
      for (const a of (t.attachments || [])) alvos.push({ id: a.id, nome: a.originalFileName || ("anexo" + a.id), de: "anexo" });
      for (const pr of (t.PartsRequest || []))
        for (const p of (pr.PartsRequestProduct || []))
          for (const im of (p.issueImages || [])) alvos.push({ id: im.id ?? im, nome: "problema", de: "peca" });
      for (const im of (t.cancellationImages || [])) alvos.push({ id: im.id ?? im, nome: "cancelamento", de: "cancel" });
      const fotos: any[] = [];
      for (const al of alvos.slice(0, 24)) fotos.push({ ...al, ...(await guardaFoto(os, al.id, al.nome)) });
      const dados = {
        os, status: t.status, titulo: t.title, venda: t.saleId, cliente: t.client?.name, notas: t.notes,
        criado: t.createdAt, finalizado: t.finishedAt, montador: t.owner?.fullName, agendadoPor: t.scheduledBy,
        pai: t.parentFieldReportId, idAssistTec: t.idAssistTec, motivoAssist: t.reasonAssistTec,
        motivoCancel: t.cancellationReason, motivoNovaMedicao: t.newMeasuringReason,
        produtos: (t.products || []).map((p: any) => ({ desc: p.description, horas: p.assemblyTime, valor: p.value, qtd: p.quantity })),
        pecas: (t.PartsRequest || []).map((pr: any) => ({
          nome: pr.name, status: pr.status, aprovado: pr.approved, criado: pr.createdAt, email: pr.emailSentAt,
          itens: (pr.PartsRequestProduct || []).map((p: any) => ({
            motivo: p.reason, peca: p.partNumber, obs: p.observation ?? p.note ?? null,
            produto: p.product?.description, fotos: (p.issueImages || []).length })),
        })),
        assistProdutos: assist?.data ?? assist,
        comentarios: (t.Comment || []).map((c: any) => ({ quem: c.user?.fullName, em: c.createdAt, texto: c.content })),
        historico: (t.history || []).map((h: any) => ({ quem: h.user?.fullName, em: h.createdAt, acao: h.action, desc: h.actionDescription })),
        fotos,
      };
      await sb.from("mt_consulta").upsert({ chave, venda: String(os), dados });
      feitos.push({ os, pecas: dados.pecas.length, fotos: fotos.filter((f) => f.link).length, erroFotos: fotos.filter((f) => f.erro).length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(Number(b.par) || 2, ids.length) }, trab));  // 2 por vez: foto grande estoura a memória da função
  return json({ ok: true, chave, feitos });
});
