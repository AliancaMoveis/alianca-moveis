// assist-motivo · por que a assistência nasceu, para a Jornada do cliente (só leitura no Exact)
// { os: [116620, …] } → { os: { "116620": { pedidos, tatico, finalizada } } } · lê o pedido de peça que o montador escreveu e guarda em mt_consulta (chave "motivo")
// { fotos: 116620 }   → { fotos: [{ url, nome }] } · fotos do problema, baixadas só quando a pessoa pede
// Quem pode: jornada_os_ok (mesma permissão da Jornada).
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api", BALDE = "montagem-analise";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const lista = (d: any): any[] => Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
const VALE = 12 * 3600e3;   // assistência aberta é relida depois de 12 h; a finalizada não muda mais

const resumo = (d: any) => ({
  pedidos: lista(d?.pecas).flatMap((p: any) => lista(p.itens).map((i: any) => ({ motivo: i.motivo, peca: i.peca, fotos: i.fotos }))),
  tatico: lista(d?.assistProdutos).map((t: any) => ({ nome: t.Nome, texto: t.Descri })),
  finalizada: d?.finalizadoPeloMontador || null,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return json({ erro: "Entre no 360 de novo" }, 401);
  const URL_ = Deno.env.get("SUPABASE_URL")!, token = Deno.env.get("EXACT_TOKEN") || "";
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  const b: any = await req.json().catch(() => ({}));
  const usu = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
  const adm = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const h = { Authorization: "Bearer " + token };
  const get = async (rota: string) => {
    for (let t = 0; t < 2; t++) {
      try { const r = await fetch(API + rota, { headers: h, signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status < 500) return null; } catch { /* tenta de novo */ }
      await new Promise((r) => setTimeout(r, 400));
    }
    return null;
  };
  try {
    const pedidas = (b.fotos ? [b.fotos] : Array.isArray(b.os) ? b.os : []).map(Number).filter((x: number) => Number.isSafeInteger(x) && x > 0).slice(0, 12);
    const { data: ok, error } = await usu.rpc("jornada_os_ok", { p_os: pedidas });
    if (error) return json({ erro: error.message }, 403);
    const ids: number[] = (ok || []).map((x: any) => Number(x.os));
    if (!ids.length) return json(b.fotos ? { fotos: [] } : { os: {} });

    if (b.fotos) {
      const os = ids[0], t = ((await get(`/ticket/assemble/${os}`)) as any), d = t?.data ?? t;
      if (!d) return json({ erro: "O Exact não respondeu agora. Tente de novo em instantes." }, 502);
      const alvo = [...new Set(lista(d.PartsRequest).flatMap((p: any) => lista(p.PartsRequestProduct)).flatMap((p: any) => lista(p.issueImages)).map((i: any) => Number(i?.id ?? i)).filter(Boolean))].slice(0, 8);
      const { data: tem } = await adm.storage.from(BALDE).list(`motivo/${os}`, { limit: 50 });
      const ja = new Map((tem || []).map((f) => [f.name.split(".")[0], `motivo/${os}/${f.name}`]));
      const fotos: any[] = [];
      for (const id of alvo) {
        let path = ja.get(String(id));
        if (!path) {
          try {
            const r = await fetch(`${API}/attachment/download/${id}`, { headers: h, redirect: "follow", signal: AbortSignal.timeout(25000) });
            if (!r.ok) continue;
            let mime = r.headers.get("content-type") || "image/jpeg", bytes: Uint8Array;
            if (mime.includes("json")) {
              const j: any = await r.json(), x = j?.data;
              if (x?.type === "Buffer" && Array.isArray(x.data)) { bytes = Uint8Array.from(x.data); mime = "image/jpeg"; }
              else { const link = j?.url || x?.url || (typeof x === "string" ? x : ""); if (!/^https:\/\//.test(link)) continue; const r2 = await fetch(link); if (!r2.ok) continue; bytes = new Uint8Array(await r2.arrayBuffer()); mime = r2.headers.get("content-type") || "image/jpeg"; }
            } else bytes = new Uint8Array(await r.arrayBuffer());
            path = `motivo/${os}/${id}${mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg"}`;
            const up = await adm.storage.from(BALDE).upload(path, bytes, { contentType: mime.startsWith("image/") ? mime : "image/jpeg", upsert: true });
            if (up.error) continue;
          } catch { continue; }
        }
        const s = await adm.storage.from(BALDE).createSignedUrl(path, 6 * 3600);
        if (s.data?.signedUrl) fotos.push({ url: s.data.signedUrl, nome: "Foto do problema " + (fotos.length + 1) });
      }
      return json({ fotos });
    }

    const { data: salvos } = await adm.from("mt_consulta").select("venda, dados, criado_em").eq("chave", "motivo").in("venda", ids.map(String));
    const tem = new Map((salvos || []).map((x: any) => [String(x.venda), x])), saida: Record<string, any> = {};
    const fila = [...ids];
    await Promise.all(Array.from({ length: Math.min(3, fila.length) }, async () => {
      for (let os = fila.shift(); os; os = fila.shift()) {
        const k = String(os), s: any = tem.get(k);
        if (s && (s.dados?.finalizadoPeloMontador || Date.now() - new Date(s.criado_em).getTime() < VALE)) { saida[k] = resumo(s.dados); continue; }
        const r: any = await get(`/ticket/assemble/${os}`), t = r?.data ?? r;
        if (!t?.id) { if (s) saida[k] = resumo(s.dados); continue; }
        const a = t.idAssistTec ? await get(`/tickets/assist-products?idAssistTec=${t.idAssistTec}`) : null;
        const dados = {
          os, status: t.status, pai: t.parentFieldReportId, venda: t.saleId,
          finalizadoPeloMontador: lista(t.history).filter((x: any) => x.action === "ASSEMBLE_FINALIZED").map((x: any) => x.createdAt).sort().pop() || null,
          pecas: lista(t.PartsRequest).map((p: any) => ({ criado: p.createdAt, status: p.status, itens: lista(p.PartsRequestProduct).map((i: any) => ({ motivo: i.reason, peca: i.partNumber, fotos: lista(i.issueImages).length })) })),
          assistProdutos: lista(a).map((x: any) => ({ Ref: x.Ref, Nome: x.Nome, Descri: x.Descri })),
        };
        await adm.from("mt_consulta").upsert({ chave: "motivo", venda: k, dados, criado_em: new Date().toISOString() });
        saida[k] = resumo(dados);
      }
    }));
    return json({ os: saida });
  } catch (e: any) { return json({ erro: String(e?.message || e) }, 500); }
});
