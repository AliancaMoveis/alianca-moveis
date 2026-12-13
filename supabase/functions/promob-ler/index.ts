// promob-ler · abre os arquivos .promob da venda e devolve a cena 3D para o visualizador do 360
//   { acao: "lista", id | os }        → todos os .promob da venda e das vendas que o checklist lançou para o mesmo cliente,
//                                        com o FINAL marcado (o mais recente das vendas do checklist; senão o mais recente da venda)
//   { acao: "abrir", id | os, ref }   → cena 3D de um deles (ref vem da lista: "legacy:<id>" ou "ck:<caminho no bucket>")
//   id = chamado do checklist (área do projetista)   os = O.S. de montagem (app do montador / setor de montagem)
//   chamado = qualquer atendimento com número de venda (pós-venda, gerência, call center) — quem vê o atendimento vê o projeto
//   Interno/testes: cabeçalho x-exact-segredo + { pedido } ou { anexo }.
// A cena fica guardada em checklist/_promob/<ref>-v<versão>.json — a segunda abertura não vai ao Exact.
import { createClient } from "npm:@supabase/supabase-js@2";
import { lerPromob } from "./cena.ts";
import jpeg from "npm:jpeg-js@0.4.4";

const API = "https://alianca-api.ddnsking.com/api";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-exact-segredo", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const VERSAO = 3;

/** miniatura do Promob reduzida (para os cartões da tela; a grande vem em "miniatura") */
function reduzir(dataUrl: string | null, larg = 320): string | null {
  try {
    if (!dataUrl || !dataUrl.startsWith("data:image/jpeg")) return null;
    const bin = Uint8Array.from(atob(dataUrl.split(",")[1]), c => c.charCodeAt(0));
    const img = jpeg.decode(bin, { useTArray: true });
    const k = Math.max(1, img.width / larg), w = Math.round(img.width / k), h = Math.round(img.height / k);
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x * k)), sy = Math.min(img.height - 1, Math.floor(y * k));
      out.set(img.data.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4), (y * w + x) * 4);
    }
    const enc = jpeg.encode({ data: out, width: w, height: h }, 70).data;
    let s = ""; for (let i = 0; i < enc.length; i += 0x8000) s += String.fromCharCode(...enc.subarray(i, i + 0x8000));
    return "data:image/jpeg;base64," + btoa(s);
  } catch { return null; }
}
const lista = (d: any): any[] => Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];

async function baixar(token: string, id: string): Promise<Uint8Array> {
  const r = await fetch(API + `/attachment/download-legacy/${id}`, { headers: { Authorization: "Bearer " + token } });
  if (!r.ok) throw new Error("O Exact não entregou o arquivo (" + r.status + ")");
  const ct = r.headers.get("content-type") || "";
  if (ct.includes("json")) {
    const d: any = await r.json();
    const buf = d?.type === "Buffer" ? d : d?.data?.type === "Buffer" ? d.data : null;
    if (buf && Array.isArray(buf.data)) return new Uint8Array(buf.data);
    const u = d?.url || d?.data?.url;
    if (typeof u === "string" && /^https?:\/\//.test(u)) return new Uint8Array(await (await fetch(u)).arrayBuffer());
    throw new Error("O Exact não devolveu o arquivo");
  }
  return new Uint8Array(await r.arrayBuffer());
}

type Arq = { ref: string; nome: string; em: string; venda: string; origem: "checklist" | "venda" | "360"; quem: string; final?: boolean };

async function listar(adm: any, token: string, pedido: string): Promise<{ vendas: any[]; arquivos: Arq[] }> {
  const { data: vendas } = await adm.rpc("promob_vendas", { p_pedido: pedido });
  const vs: any[] = Array.isArray(vendas) && vendas.length ? vendas : [{ numero: pedido, checklist: false, quem: "" }];
  const arquivos: Arq[] = [];
  await Promise.all(vs.map(async (v: any) => {
    try {
      const r = await fetch(API + `/attachments-legacy/${v.numero}`, { headers: { Authorization: "Bearer " + token } });
      const d = lista(await r.json().catch(() => []));
      for (const a of d) {
        const nome = String(a.originalFileName || a.fileName || a.name || "");
        if (!/\.promob$/i.test(nome)) continue;
        arquivos.push({ ref: "legacy:" + a.id, nome, em: a.createdAt || "", venda: String(v.numero), origem: v.checklist ? "checklist" : "venda", quem: v.quem || "" });
      }
    } catch { /* venda sem resposta do Exact: segue com as outras */ }
  }));
  // .promob que o projetista subiu pelo 360 (bucket checklist, pasta do chamado)
  const { data: chs } = await adm.from("chamados").select("id").eq("tipo", "checklist").in("pedido", vs.map(v => String(v.numero)));
  for (const c of chs || []) {
    const { data: ls } = await adm.storage.from("checklist").list(String(c.id), { limit: 200 });
    for (const o of ls || []) if (/\.promob$/i.test(o.name || "")) {
      arquivos.push({ ref: "ck:" + c.id + "/" + o.name, nome: String(o.name).replace(/^[0-9a-f-]{36}-/, ""), em: o.created_at || "", venda: "", origem: "360", quem: "checklist (360)" });
    }
  }
  arquivos.sort((a, b) => String(b.em).localeCompare(String(a.em)));
  const fin = arquivos.filter(a => a.origem !== "venda");
  // o final é o último que o checklist subiu; vários ambientes subidos juntos (até 30 min) contam todos como finais
  const ultimo = fin[0]?.em ? new Date(fin[0].em).getTime() : 0;
  for (const a of fin) if (ultimo && ultimo - new Date(a.em).getTime() <= 30 * 60e3) a.final = true;
  return { vendas: vs, arquivos };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const URL_ = Deno.env.get("SUPABASE_URL")!;
  const adm = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = Deno.env.get("EXACT_TOKEN") || "";
  const b: any = await req.json().catch(() => ({}));
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  try {
    // ---------- quem pode e de qual venda ----------
    let pedido = ""; let interno = false;
    const seg = req.headers.get("x-exact-segredo");
    if (seg) {
      const { data: cfg } = await adm.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
      if (!cfg?.segredo || seg !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
      interno = true; pedido = String(b.pedido || "");
    } else {
      const auth = req.headers.get("Authorization") || "";
      if (!/^Bearer\s+\S+/.test(auth)) return json({ erro: "Entre no 360 de novo" }, 401);
      const usu = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
      if (b.os) {
        const { data, error } = await usu.rpc("promob_venda_da_os", { p_os: Number(b.os) });
        if (error) return json({ erro: error.message }, 403);
        pedido = String(data || "");
      } else if (b.chamado) { // qualquer atendimento com venda (pós-venda, gerência, call center…)
        const { data, error } = await usu.rpc("promob_venda_do_chamado", { p_id: String(b.chamado) });
        if (error) return json({ erro: error.message }, 403);
        pedido = String(data || "");
      } else {
        const { data: ctx, error } = await usu.rpc("ck_projetista_contexto", { p_id: String(b.id || "") });
        if (error) return json({ erro: error.message }, 403);
        pedido = String(ctx?.pedido || "");
      }
      if (!pedido) return json({ erro: "Venda não encontrada" }, 404);
    }

    if (b.acao === "lista") {
      if (!pedido) return json({ erro: "Informe a venda" }, 400);
      return json({ pedido, ...(await listar(adm, token, pedido)) });
    }

    // ---------- abrir ----------
    const ref = String(b.ref || (b.anexo ? "legacy:" + String(b.anexo).replace(/\D/g, "") : ""));
    if (!/^(legacy:\d+|ck:[\w\-.\/ ]+)$/.test(ref) || ref.includes("..")) return json({ erro: "Arquivo inválido" }, 400);
    if (!interno || pedido) { // o arquivo tem que ser desta venda (ou das vendas do checklist do mesmo cliente)
      const { arquivos } = await listar(adm, token, pedido);
      if (!arquivos.some(a => a.ref === ref)) return json({ erro: "Arquivo não é desta venda" }, 403);
    }
    const path = `_promob/${ref.replace(/[^\w\-]+/g, "_")}-v${VERSAO}.json`;
    if (!b.refazer) {
      const { data: g } = await adm.storage.from("checklist").download(path);
      if (g) return new Response(await g.text(), { headers: { ...CORS, "Content-Type": "application/json", "x-promob-cache": "1" } });
    }
    let bin: Uint8Array;
    if (ref.startsWith("legacy:")) bin = await baixar(token, ref.slice(7));
    else {
      const { data: f, error } = await adm.storage.from("checklist").download(ref.slice(3));
      if (error || !f) throw new Error("Arquivo do checklist não encontrado no 360");
      bin = new Uint8Array(await f.arrayBuffer());
    }
    const lido = await lerPromob(bin);
    const cena = { ref, ...lido, miniaturaPequena: reduzir(lido.miniatura), lidoEm: new Date().toISOString() };
    if (b.resumo) {
      return json({ ...cena, miniatura: cena.miniatura ? cena.miniatura.length + " chars" : null, miniaturaPequena: (cena.miniaturaPequena || "").length,
        ambientes: cena.ambientes.map((a: any) => ({ ...a, faces: a.faces.length, pecas: a.pecas.length })) });
    }
    const txt = JSON.stringify(cena);
    await adm.storage.from("checklist").upload(path, new Blob([txt], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    return new Response(txt, { headers: { ...CORS, "Content-Type": "application/json" } });
  } catch (e: any) {
    return json({ erro: String(e?.message || e) }, 500);
  }
});
