// Exact · situação de MONTAGEM de uma lista de vendas (só leitura). Para cada nº de venda procura os
// tickets no Exact e, nos de montagem, lê o detalhe para pegar os eventos agendados e o montador.
// Existe porque o espelho local (mt_os) não recarrega as colunas FINALIZED/SAIU: quem já montou
// some de lá, e responder por ele diria "não montou" para quem montou.
// Cabeçalho x-exact-segredo. Grava o resultado em public.mt_consulta (chave + venda).
import { createClient } from "npm:@supabase/supabase-js@2";
const API = "https://alianca-api.ddnsking.com/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const b: any = await req.json().catch(() => ({}));
  const chave = String(b.chave || "consulta");
  const vendas: string[] = (b.vendas || []).map(String);
  const auth = { Authorization: "Bearer " + Deno.env.get("EXACT_TOKEN")! };
  const get = async (rota: string) => {
    for (let t = 0; t < 2; t++) {
      try { const r = await fetch(API + rota, { headers: auth }); if (r.ok) return await r.json(); if (r.status < 500) return null; }
      catch { /* tenta de novo */ }
      await new Promise((r) => setTimeout(r, 400));
    }
    return null;
  };

  const saida: any[] = [];
  const fila = [...vendas];
  const trab = async () => {
    for (;;) {
      const v = fila.shift(); if (!v) return;
      const s = await get(`/tickets/search/${encodeURIComponent(v)}`);
      const achados = (s?.data || []).filter((t: any) => String(t.saleId) === v);
      if (!achados.length) { saida.push({ venda: v, tickets: [] }); continue; }
      const tks: any[] = [];
      for (const t of achados) {
        const tipo = String(t.type || "").toUpperCase();
        const base: any = { id: t.id, tipo, status: t.status, titulo: t.title, criado: t.createdAt,
          finalizado: t.finishedAt, enviadoApp: t.sentToApp, osExterna: t.externalId, assist: t.idAssistTec,
          cancelMotivo: t.cancellationReason, indisponivel: t.assembleUnavailableStatus };
        if (tipo === "ASSEMBLE") {
          const d = await get(`/ticket/assemble/${t.id}`);
          const dd = d?.data;
          base.montador = dd?.owner?.fullName || null;
          base.agendadoPor = dd?.scheduledBy || null;
          base.eventos = (dd?.EventsAssemble || []).map((e: any) => ({ ini: e.start, fim: e.end, montador: e.assemblerId }));
          base.pecas = (dd?.PartsRequest || []).map((p: any) => ({ nome: p.name, status: p.status }));
          base.produtos = (dd?.products || []).map((p: any) => ({ d: p.description, h: p.assemblyTime }));
        }
        tks.push(base);
      }
      saida.push({ venda: v, tickets: tks });
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, vendas.length) }, trab));

  await sb.from("mt_consulta").delete().eq("chave", chave);
  for (let i = 0; i < saida.length; i += 50)
    await sb.from("mt_consulta").insert(saida.slice(i, i + 50).map((x) => ({ chave, venda: x.venda, dados: x })));
  return json({ ok: true, chave, vendas: saida.length, com_ticket: saida.filter((x) => x.tickets.length).length });
});
