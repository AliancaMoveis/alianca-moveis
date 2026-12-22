// promob-ler · abre os arquivos .promob da venda e devolve a cena 3D para o visualizador do 360
//   { acao: "lista", id | os }        → todos os .promob da venda e das vendas que o checklist lançou para o mesmo cliente,
//                                        com o FINAL marcado (o mais recente das vendas do checklist; senão o mais recente da venda)
//   { acao: "abrir", id | os, ref }   → cena 3D de um deles (ref vem da lista: "legacy:<id>" ou "ck:<caminho no bucket>")
//   id = chamado do checklist (área do projetista)   os = O.S. de montagem (app do montador / setor de montagem)
//   chamado = qualquer atendimento com número de venda (pós-venda, gerência, call center) — quem vê o atendimento vê o projeto
//   Interno/testes: cabeçalho x-exact-segredo + { pedido } ou { anexo }.
// A cena fica guardada em checklist/_promob/<ref>-v<versão>.json — a segunda abertura não vai ao Exact.
import { createClient } from "npm:@supabase/supabase-js@2";
import { lerPromob, unzip, lerListagem, aplicarListagens } from "./cena.ts";
import jpeg from "npm:jpeg-js@0.4.4";

const API = "https://alianca-api.ddnsking.com/api";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-exact-segredo", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: any, s = 200) => { if (s >= 400) console.log("promob-ler", s, d?.erro || ""); return new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } }); };
const VERSAO = 5; // 4: peças com NORMAL (plano da parede); 5: acabamento/descrição pela listagem .xml
declare const EdgeRuntime: any;
const depois = (p: Promise<unknown>) => { try { EdgeRuntime.waitUntil(p.catch(() => {})); } catch { p.catch(() => {}); } };

/** nome legível do ambiente pelos módulos que ele tem: "Cozinha + Dormitório", "Home Theater"… */
const NAO_MOVEL = /^(default|geometria|prateleiras|acess[oó]rios|decore|pontos|portas de passagem|rodap|ilumina|luz|catalog|teto|piso|parede|janela|porta)/i;
export function tituloAmbiente(a: any): string {
  const n = new Map<string, number>();
  for (const p of a?.pecas || []) {
    if (p.nivel !== 0 || p.oculta) continue;
    let c = String(p.camada || "").replace(/\s*-\s*(frentes|simbologia|portas.*|vista.*)$/i, "").trim();
    if (!c || NAO_MOVEL.test(c)) continue;
    if (!/\s/.test(c)) c = c.replace(/s$/i, "");
    n.set(c, (n.get(c) || 0) + 1);
  }
  return [...n].sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]).join(" + ");
}
const tituloCena = (c: any) => [...new Set((c?.ambientes || []).map(tituloAmbiente).filter(Boolean))].join(" · ");
const chave = (ref: string) => `_promob/${ref.replace(/[^\w\-]+/g, "_")}-v${VERSAO}`;
async function guardarTitulo(adm: any, ref: string, cena: any) {
  const t = JSON.stringify({ titulo: tituloCena(cena), vazio: !!cena?.vazio });
  await adm.storage.from("checklist").upload(chave(ref) + ".t2.json", new Blob([t], { type: "application/json" }), { upsert: true, contentType: "application/json" });
}
/** lê o .promob (Exact ou bucket), guarda a cena e o título, devolve o texto da cena */
/** listagens .xml do projeto: anexos .xml da mesma venda no Exact, ou .xml subidos no 360 na pasta do chamado */
async function listagens(adm: any, token: string, ref: string, venda?: string) {
  const textos: string[] = [];
  try {
    if (ref.startsWith("legacy:") && venda) {
      const r = await fetch(API + `/attachments-legacy/${venda}`, { headers: { Authorization: "Bearer " + token } });
      const xs = lista(await r.json().catch(() => [])).filter((a: any) => /\.xml$/i.test(String(a.originalFileName || a.fileName || a.name || ""))).slice(0, 12);
      for (const a of xs) { try { textos.push(new TextDecoder("utf-8").decode(await baixar(token, String(a.id)))); } catch { /* segue */ } }
    } else if (ref.startsWith("ck:")) {
      const pasta = ref.slice(3).split("/")[0];
      const { data: ls } = await adm.storage.from("checklist").list(pasta, { limit: 200 });
      for (const o of (ls || []).filter((o: any) => /\.xml$/i.test(o.name || "")).slice(0, 12)) {
        const { data: f } = await adm.storage.from("checklist").download(pasta + "/" + o.name); if (f) textos.push(await f.text());
      }
    }
  } catch { /* sem listagem: fica sem cor */ }
  return textos.map(lerListagem).filter(m => m.size);
}
async function lerEGuardar(adm: any, token: string, ref: string, venda?: string): Promise<{ txt: string; cena: any }> {
  let bin: Uint8Array;
  if (ref.startsWith("legacy:")) bin = await baixar(token, ref.slice(7));
  else {
    const { data: f, error } = await adm.storage.from("checklist").download(ref.slice(3));
    if (error || !f) throw new Error("Arquivo do checklist não encontrado no 360");
    bin = new Uint8Array(await f.arrayBuffer());
  }
  const lido = await lerPromob(bin);
  aplicarListagens(lido, await listagens(adm, token, ref, venda));
  const cena = { ref, ...lido, miniaturaPequena: reduzir(lido.miniatura), lidoEm: new Date().toISOString() };
  const txt = JSON.stringify(cena);
  await adm.storage.from("checklist").upload(chave(ref) + ".json", new Blob([txt], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  await guardarTitulo(adm, ref, cena).catch(() => {});
  return { txt, cena };
}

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

type Arq = { ref: string; nome: string; em: string; venda: string; origem: "checklist" | "venda" | "360" | "3d"; quem: string; final?: boolean; titulo?: string; vazio?: boolean; promob?: string; pecas?: number; chamado?: string };

async function listar(adm: any, token: string, pedido: string, comTitulos = false): Promise<{ vendas: any[]; arquivos: Arq[] }> {
  const { data: vendas } = await adm.rpc("promob_vendas", { p_pedido: pedido });
  const vs: any[] = Array.isArray(vendas) && vendas.length ? vendas : [{ numero: pedido, checklist: false, quem: "" }];
  let arquivos: Arq[] = [];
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
  // projeto 3D (DXF do Promob convertido) anexado no checklist ou na tela "Adicionar projeto 3D"
  const ids = (chs || []).map((c: any) => String(c.id));
  const nums = vs.map((v: any) => String(v.numero));
  const { data: d3 } = await adm.from("promob_3d").select("id,chamado_id,venda,promob_ref,promob_nome,nome,em,por_nome,pecas,titulo")
    .is("apagado_em", null).or(`chamado_id.in.(${(ids.length ? ids : ["-"]).map(x => '"' + x + '"').join(",")}),venda.in.(${(nums.length ? nums : ["-"]).map(x => '"' + x + '"').join(",")})`);
  for (const x of d3 || []) arquivos.push({ ref: "d3:" + x.id, nome: x.nome, em: x.em, venda: x.venda || "", origem: "3d", quem: x.por_nome || "",
    titulo: x.titulo || (x.promob_nome ? String(x.promob_nome).replace(/\.promob$/i, "") : ""), promob: x.promob_ref || "", pecas: x.pecas || 0, chamado: x.chamado_id });
  arquivos.sort((a, b) => (a.origem === "3d" ? 0 : 1) - (b.origem === "3d" ? 0 : 1) || String(b.em).localeCompare(String(a.em)));
  const fin = arquivos.filter(a => a.origem !== "venda" && a.origem !== "3d");
  // o final é o último que o checklist subiu; vários ambientes subidos juntos (até 30 min) contam todos como finais
  const ultimo = fin[0]?.em ? new Date(fin[0].em).getTime() : 0;
  for (const a of fin) if (ultimo && ultimo - new Date(a.em).getTime() <= 30 * 60e3) a.final = true;
  for (const a of arquivos) if (a.origem === "3d") a.final = true; // o 3D anexado é sempre projeto final
  // com projeto final do checklist, o do vendedor não aparece (nem na lista, nem para abrir)
  if (arquivos.some(a => a.final && a.origem !== "3d")) arquivos = arquivos.filter(a => a.origem !== "venda");
  if (comTitulos) { // o que tem em cada arquivo (quando já foi lido uma vez); os ainda não lidos são preparados por trás
    const faltam: string[] = [];
    await Promise.all(arquivos.filter(a => a.origem !== "3d").map(async a => {
      const { data: t } = await adm.storage.from("checklist").download(chave(a.ref) + ".t2.json");
      if (t) { try { const j = JSON.parse(await t.text()); a.titulo = j.titulo || ""; a.vazio = !!j.vazio; } catch { /* */ } }
      else faltam.push(a.ref);
    }));
    if (faltam.length) depois((async () => {
      for (const r of faltam.slice(0, 6)) {
        try {
          const { data: g } = await adm.storage.from("checklist").download(chave(r) + ".json");
          if (g) await guardarTitulo(adm, r, JSON.parse(await g.text())); else await lerEGuardar(adm, token, r, arquivos.find(a => a.ref === r)?.venda);
        } catch { /* segue */ }
      }
    })());
  }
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
    let pedido = ""; let interno = false; let quem = ""; let ck3d = ""; let uid = "";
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
      } else if (b.ck3d) { // tela "Adicionar projeto 3D" (estagiários, checklist, Gestão)
        const { data: ctx, error } = await usu.rpc("ck3d_contexto", { p_id: String(b.ck3d) });
        if (error) return json({ erro: error.message }, 403);
        pedido = String(ctx?.pedido || ""); quem = String(ctx?.nome || ""); ck3d = String(ctx?.id || ""); uid = String(ctx?.usuario || "");
      } else {
        const { data: ctx, error } = await usu.rpc("ck_projetista_contexto", { p_id: String(b.id || "") });
        if (error) return json({ erro: error.message }, 403);
        pedido = String(ctx?.pedido || ""); quem = String(ctx?.nome || ""); ck3d = String(ctx?.id || ""); uid = String(ctx?.usuario || "");
      }
      if (!pedido) return json({ erro: "Venda não encontrada" }, 404);
    }

    // ---------- revisão automática (interno): para cada checklist pendente, conta os .promob finais e quantos abrem em 3D ----------
    // Um por vez (o Exact aguenta poucas conexões); roda por trás e devolve na hora.
    if (interno && b.acao === "revisar") {
      const { data: pend } = await adm.rpc("ck3d_revisar_pendentes", { p_limite: Number(b.limite) || 25 });
      const lst: any[] = Array.isArray(pend) ? pend : [];
      depois((async () => {
        for (const k of lst) {
          try {
            const { arquivos } = await listar(adm, token, String(k.pedido), false);
            const doCk = arquivos.filter(a => a.origem !== "3d" && a.origem !== "venda");
            const fins = doCk.some(a => a.final) ? doCk.filter(a => a.final) : doCk;
            let leg = 0, vaz = 0; const nomes: any[] = [];
            for (const a of fins) {
              let vazio: boolean | null = null, titulo = "";
              const { data: t } = await adm.storage.from("checklist").download(chave(a.ref) + ".t2.json");
              if (t) { try { const j = JSON.parse(await t.text()); vazio = !!j.vazio; titulo = j.titulo || ""; } catch { /* */ } }
              if (vazio === null) { try { const { cena } = await lerEGuardar(adm, token, a.ref, a.venda); vazio = !!cena?.vazio; titulo = tituloCena(cena); } catch { /* não abriu */ } }
              if (vazio === false) leg++; else if (vazio === true) vaz++;
              nomes.push({ nome: a.nome, titulo, abre: vazio === false });
            }
            await adm.from("ck3d_leitura").upsert({ chamado_id: k.id, promobs: fins.length, legiveis: leg, vazios: vaz, nomes, erro: null, revisado_em: new Date().toISOString() });
          } catch (e) {
            await adm.from("ck3d_leitura").upsert({ chamado_id: k.id, erro: String((e as Error).message || e).slice(0, 300), revisado_em: new Date().toISOString() });
          }
        }
        // ainda tem fila: chama a próxima rodada (uma de cada vez, até 40 rodadas)
        const lim = Number(b.limite) || 25, rod = Number(b.rodada) || 0;
        if (lst.length >= lim && rod < 40) await fetch(URL_ + "/functions/v1/promob-ler", { method: "POST",
          headers: { "Content-Type": "application/json", "x-exact-segredo": String(seg) }, body: JSON.stringify({ acao: "revisar", limite: lim, rodada: rod + 1 }) }).catch(() => {});
      })());
      return json({ ok: true, fila: lst.length });
    }
    if (b.acao === "3d-falha") { // o navegador recusou o DXF: fica no log para a gente ver o motivo
      console.log("promob-ler 3d-falha", JSON.stringify({ quem, ck3d, pedido, nome: String(b.nome || "").slice(0, 200), bytes: b.bytes, erro: String(b.erro || "").slice(0, 500), info: b.info }));
      return json({ ok: true });
    }
    if (b.acao === "lista") {
      if (!pedido) return json({ erro: "Informe a venda" }, 400);
      return json({ pedido, ...(await listar(adm, token, pedido, true)) });
    }

    // ---------- projeto 3D: guardar a cena convertida no navegador (área do projetista ou tela "Adicionar projeto 3D") ----------
    if (b.acao === "3d-salvar" || b.acao === "3d-apagar") {
      if (!ck3d) return json({ erro: "Abra pelo checklist" }, 400);
      if (b.acao === "3d-apagar") {
        const { error } = await adm.from("promob_3d").update({ apagado_em: new Date().toISOString(), apagado_por: uid || null })
          .eq("id", String(b.d3 || "")).eq("chamado_id", ck3d);
        if (error) return json({ erro: error.message }, 500);
        return json({ ok: true });
      }
      const cena = b.cena;
      if (!cena || cena.origem !== "dxf" || !Array.isArray(cena.ambientes) || !cena.ambientes.length) return json({ erro: "Arquivo 3D inválido" }, 400);
      const txt = JSON.stringify(cena);
      if (txt.length > 8e6) return json({ erro: "Projeto 3D grande demais" }, 400);
      const id = crypto.randomUUID(); const path = `${ck3d}/3d/${id}.json`;
      const { error: eu } = await adm.storage.from("checklist").upload(path, new Blob([txt], { type: "application/json" }), { contentType: "application/json" });
      if (eu) return json({ erro: "Não foi possível guardar o 3D (" + eu.message + ")" }, 500);
      const pecas = cena.ambientes.reduce((s: number, a: any) => s + (a.pecas || []).filter((p: any) => !p.oculta).length, 0);
      const linha = { id, chamado_id: ck3d, venda: pedido, promob_ref: b.promobRef ? String(b.promobRef) : null, promob_nome: b.promobNome ? String(b.promobNome) : null,
        nome: String(b.nome || "projeto.dxf").slice(0, 200), path, pecas, faces: Number(cena.info?.faces) || null, bytes_dxf: Number(b.bytes) || null,
        titulo: b.titulo ? String(b.titulo).slice(0, 200) : null, por: uid || null, por_nome: quem || null };
      const { error } = await adm.from("promob_3d").insert(linha);
      if (error) { await adm.storage.from("checklist").remove([path]); return json({ erro: error.message }, 500); }
      return json({ ok: true, id, ref: "d3:" + id, pecas });
    }

    // ---------- estudo (só interno): estrutura bruta do arquivo, para achar cores/materiais ----------
    if (interno && b.acao === "estudo") {
      if (b.venda) { // anexos da venda (nome, id, tamanho) e, com "texto", o começo/trechos de um anexo qualquer
        const r = await fetch(API + `/attachments-legacy/${b.venda}`, { headers: { Authorization: "Bearer " + token } });
        return json(lista(await r.json().catch(() => [])).map((a: any) => b.bruto ? a : ({ id: a.id, nome: a.originalFileName || a.fileName || a.name, em: a.createdAt, tam: a.size || a.fileSize })));
      }
      if (b.texto) {
        const t = new TextDecoder("utf-8").decode(await baixar(token, String(b.texto)));
        const ex: Record<string, string> = {};
        for (const k of (b.busca || [])) { const i = t.search(new RegExp(k, "i")); if (i >= 0) ex[k] = t.slice(Math.max(0, i - (b.antes || 300)), i + (b.depois || 900)); }
        return json({ tamanho: t.length, inicio: t.slice(0, b.inicio || 3000), ex });
      }
      const fs = await unzip(await baixar(token, String(b.anexo)));
      const tx = (u: Uint8Array) => new TextDecoder("utf-8").decode(u);
      const out: any = { arquivos: fs.map(f => [f.nome, f.dados.length]) };
      for (const f of fs) {
        if (!/\.(info|ambient3d|material|container)$/i.test(f.nome)) continue;
        const t = tx(f.dados); const tags: Record<string, number> = {};
        for (const m of t.matchAll(/<([A-Za-z_][\w.]*)/g)) tags[m[1]] = (tags[m[1]] || 0) + 1;
        const ex: Record<string, string> = {};
        for (const k of (b.busca || [])) { const i = t.search(new RegExp(k, "i")); if (i >= 0) ex[k] = t.slice(Math.max(0, i - (b.antes || 300)), i + (b.depois || 900)); }
        out[f.nome] = { tags, ex, inicio: t.slice(0, b.inicio || 0) };
      }
      return json(out);
    }
    // ---------- abrir ----------
    const ref = String(b.ref || (b.anexo ? "legacy:" + String(b.anexo).replace(/\D/g, "") : ""));
    if (!/^(legacy:\d+|ck:[^\\]+|d3:[0-9a-f-]{36})$/.test(ref) || ref.includes("..")) return json({ erro: "Arquivo inválido" }, 400);
    let venda: string | undefined;
    if (!interno || pedido) { // o arquivo tem que ser desta venda (ou das vendas do checklist do mesmo cliente)
      const { arquivos } = await listar(adm, token, pedido);
      const a = arquivos.find(a => a.ref === ref);
      if (!a) return json({ erro: "Arquivo não é desta venda" }, 403);
      venda = a.venda;
    } else if (b.venda) venda = String(b.venda);
    if (b.acao === "baixar") { // o .promob original, para abrir no programa Promob (tela Adicionar projeto 3D)
      if (ref.startsWith("d3:")) return json({ erro: "Arquivo inválido" }, 400);
      let bin: Uint8Array;
      if (ref.startsWith("legacy:")) bin = await baixar(token, ref.slice(7));
      else { const { data: f } = await adm.storage.from("checklist").download(ref.slice(3)); if (!f) return json({ erro: "Arquivo não encontrado no 360" }, 404); bin = new Uint8Array(await f.arrayBuffer()); }
      return new Response(bin, { headers: { ...CORS, "Content-Type": "application/octet-stream" } });
    }
    if (ref.startsWith("d3:")) { // projeto 3D: a cena já foi convertida no navegador
      const { data: x } = await adm.from("promob_3d").select("path").eq("id", ref.slice(3)).is("apagado_em", null).maybeSingle();
      if (!x) return json({ erro: "Projeto 3D não encontrado" }, 404);
      const { data: g } = await adm.storage.from("checklist").download(x.path);
      if (!g) return json({ erro: "Projeto 3D não encontrado no 360" }, 404);
      return new Response(await g.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
    }
    if (!b.refazer && !b.resumo) {
      const { data: g } = await adm.storage.from("checklist").download(chave(ref) + ".json");
      if (g) return new Response(await g.text(), { headers: { ...CORS, "Content-Type": "application/json", "x-promob-cache": "1" } });
    }
    const { txt, cena } = await lerEGuardar(adm, token, ref, venda);
    if (b.resumo) {
      return json({ ...cena, titulo: tituloCena(cena), miniatura: cena.miniatura ? cena.miniatura.length + " chars" : null, miniaturaPequena: (cena.miniaturaPequena || "").length,
        ambientes: cena.ambientes.map((a: any) => ({ ...a, titulo: tituloAmbiente(a), faces: a.faces.length, pecas: a.pecas.length })) });
    }
    return new Response(txt, { headers: { ...CORS, "Content-Type": "application/json" } });
  } catch (e: any) {
    return json({ erro: String(e?.message || e) }, 500);
  }
});
