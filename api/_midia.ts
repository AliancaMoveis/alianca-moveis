// Biblioteca da mídia do Orquestrador (não é rota: arquivos com "_" na pasta api não viram endpoint no Vercel).
// Runway (imagem, vídeo, voz) + galeria (bucket privado "anuncios", via função orq-midia do Supabase com o segredo da rotina).
// A chave do Runway (RUNWAYML_API_SECRET) fica só no servidor. Cada geração gasta créditos do Runway.

const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://byunwadtkvgwqnlxhpcn.supabase.co";
const SUPA_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_ONP-uDLUTJruInBWEfaabA_2kn_OQrc";
const RW = "https://api.dev.runwayml.com/v1";

export type CtxM = { token: string; seg: string | null };

export async function rpcM(c: CtxM, fn: string, args: Record<string, any>, comSeg = true) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPA_KEY, Authorization: "Bearer " + (c.token || SUPA_KEY), "Content-Type": "application/json" },
    body: JSON.stringify(comSeg ? { p_seg: c.seg, ...args } : args),
  });
  const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Error((j && j.message) || "Erro no banco (" + fn + ")");
  return j;
}

// a função orq-midia só aceita o segredo da rotina; o Vercel tem esse segredo (ORQ_SEGREDO)
async function edge(body: any) {
  const r = await fetch(`${SUPA_URL}/functions/v1/orq-midia`, { method: "POST", headers: { "Content-Type": "application/json", "x-orq-segredo": String(process.env.ORQ_SEGREDO || "") }, body: JSON.stringify(body) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || "Falha na galeria");
  return j;
}
export async function assinar(paths: string[]): Promise<string[]> { if (!paths.length) return []; return (await edge({ acao: "assinar", paths })).urls || []; }
export async function baixarBase64(path: string): Promise<{ base64: string; mime: string }> { return edge({ acao: "baixar_base64", path }); }

export const runwayOk = () => !!process.env.RUNWAYML_API_SECRET;
async function rw(path: string, body?: any) {
  const r = await fetch(RW + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + process.env.RUNWAYML_API_SECRET, "X-Runway-Version": "2024-11-06", ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error || j?.message || (Array.isArray(j?.issues) ? j.issues.map((i: any) => i.message).join("; ") : "") || "HTTP " + r.status;
    throw new Error("Runway: " + msg);
  }
  return j;
}

const RATIO_IMG: Record<string, string> = { quadrado: "1080:1080", feed: "1080:1440", stories: "1080:1920", paisagem: "1920:1080" };
const RATIO_VID: Record<string, string> = { stories: "720:1280", quadrado: "960:960", paisagem: "1280:720", feed: "832:1104" };
const pasta = () => new Date().toISOString().slice(0, 7);
const nomeArq = (s: string) => String(s || "peca").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase() || "peca";

// ---------- criar (fica "gerando" até o Runway terminar) ----------
export async function gerarImagem(c: CtxM, a: { prompt: string; formato?: string; referencias?: number[]; usar_logo?: boolean; tarefa_id?: number | null; agente?: string; nome?: string }) {
  if (!runwayOk()) throw new Error("A chave do Runway (RUNWAYML_API_SECRET) não está no Vercel.");
  const prompt = String(a.prompt || "").trim().slice(0, 1000); if (!prompt) throw new Error("Descreva a imagem.");
  // referências: arquivos escolhidos + logo mais recente (se pedido) — no máximo 3
  let ids = (a.referencias || []).map(Number).filter(Boolean);
  const lista = async (p: any) => (await rpcM(c, "orq_arquivos_lista", p)) as any[];
  const refs: { path: string; tag: string }[] = [];
  if (ids.length) { const todos = [...await lista({ p_pasta: "arquivos", p_n: 100 }), ...await lista({ p_pasta: "logos", p_n: 50 }), ...await lista({ p_pasta: "gerados", p_n: 100 })];
    ids.forEach((id, i) => { const f = todos.find((x: any) => x.id === id && x.tipo === "imagem" && x.path); if (f) refs.push({ path: f.path, tag: f.pasta === "logos" ? "logo" : "ref" + (i + 1) }); }); }
  if (a.usar_logo && !refs.some(r => r.tag === "logo")) { const lg = (await lista({ p_pasta: "logos", p_n: 5 })).find((x: any) => x.tipo === "imagem" && x.path && x.status !== "reprovado"); if (lg) refs.unshift({ path: lg.path, tag: "logo" }); }
  const urls = await assinar(refs.slice(0, 3).map(r => r.path));
  const body: any = { model: "gen4_image", promptText: prompt, ratio: RATIO_IMG[a.formato || "feed"] || "1080:1440" };
  if (urls.length) body.referenceImages = urls.map((u, i) => ({ uri: u, tag: refs[i].tag }));
  const t = await rw("/text_to_image", body);
  const id = await rpcM(c, "orq_arquivo_salvar", { p: { pasta: "gerados", nome: (a.nome || nomeArq(prompt)) + ".png", tipo: "imagem", origem: "ia", status: "gerando", prompt, modelo: "gen4_image", runway_task: t.id, tarefa_id: a.tarefa_id || null, agente_id: a.agente || null } });
  return { arquivo_id: id, runway_task: t.id, creditos: t.estimatedCost?.credits ?? null, referencias: refs.map(r => r.tag) };
}

export async function gerarVideo(c: CtxM, a: { imagem_id: number; prompt?: string; formato?: string; duracao?: number; tarefa_id?: number | null; agente?: string }) {
  if (!runwayOk()) throw new Error("A chave do Runway (RUNWAYML_API_SECRET) não está no Vercel.");
  const todos = [...await rpcM(c, "orq_arquivos_lista", { p_pasta: "gerados", p_n: 100 }), ...await rpcM(c, "orq_arquivos_lista", { p_pasta: "arquivos", p_n: 100 })];
  const img = todos.find((x: any) => x.id === Number(a.imagem_id) && x.tipo === "imagem" && x.path);
  if (!img) throw new Error("Escolha uma imagem pronta da galeria para virar vídeo.");
  const [url] = await assinar([img.path]);
  const dur = Math.min(10, Math.max(2, Math.round(Number(a.duracao) || 5)));
  const prompt = String(a.prompt || "").trim().slice(0, 1000);
  const t = await rw("/image_to_video", { model: "gen4_turbo", promptImage: url, ...(prompt ? { promptText: prompt } : {}), ratio: RATIO_VID[a.formato || "stories"] || "720:1280", duration: dur });
  const id = await rpcM(c, "orq_arquivo_salvar", { p: { pasta: "gerados", nome: nomeArq(img.nome) + "-video.mp4", tipo: "video", origem: "ia", status: "gerando", prompt: prompt || "(movimento a partir da imagem #" + img.id + ")", modelo: "gen4_turbo", runway_task: t.id, tarefa_id: a.tarefa_id || img.tarefa_id || null, agente_id: a.agente || null } });
  return { arquivo_id: id, runway_task: t.id, creditos: t.estimatedCost?.credits ?? null };
}

export async function gerarNarracao(c: CtxM, a: { texto: string; pessoa_id?: number | null; tarefa_id?: number | null; agente?: string }) {
  if (!runwayOk()) throw new Error("A chave do Runway (RUNWAYML_API_SECRET) não está no Vercel.");
  const texto = String(a.texto || "").trim().slice(0, 2000); if (!texto) throw new Error("Escreva o texto da narração.");
  let voz: any = undefined, quem = "voz padrão";
  if (a.pessoa_id) {
    const ps: any[] = await rpcM(c, "orq_pessoas_lista", {});
    const p = ps.find(x => x.id === Number(a.pessoa_id));
    if (!p) throw new Error("Pessoa não encontrada.");
    if (!p.voz_pronta || !p.voz_path) throw new Error(`${p.nome} não tem voz autorizada e gravada.`);
    const [u] = await assinar([p.voz_path]); voz = { type: "reference-audio", audioUri: u }; quem = p.nome;
  }
  const t = await rw("/text_to_speech", { model: "seed_audio", promptText: texto, ...(voz ? { voice: voz } : {}), outputFormat: "mp3" });
  const id = await rpcM(c, "orq_arquivo_salvar", { p: { pasta: "gerados", nome: "narracao-" + nomeArq(quem) + ".mp3", tipo: "audio", origem: "ia", status: "gerando", prompt: texto, modelo: "seed_audio", runway_task: t.id, tarefa_id: a.tarefa_id || null, pessoa_id: a.pessoa_id || null, agente_id: a.agente || null } });
  return { arquivo_id: id, runway_task: t.id, voz: quem, creditos: t.estimatedCost?.credits ?? null };
}

// ---------- conferir as gerações em andamento e guardar o resultado na galeria ----------
export async function verificar(c: CtxM) {
  const pend: any[] = await rpcM(c, "orq_gerando", {});
  const out: any[] = [];
  for (const f of pend.slice(0, 12)) {
    try {
      const t = await rw("/tasks/" + encodeURIComponent(f.runway_task));
      if (t.status === "SUCCEEDED" && Array.isArray(t.output) && t.output[0]) {
        const ext = f.tipo === "video" ? "mp4" : f.tipo === "audio" ? "mp3" : "png";
        const path = `gerados/${pasta()}/${f.id}.${ext}`;
        await edge({ acao: "salvar", arquivo_id: f.id, url: t.output[0], path });
        out.push({ id: f.id, status: "pronto" });
      } else if (t.status === "FAILED" || t.status === "CANCELLED") {
        await rpcM(c, "orq_arquivo_salvar", { p: { id: f.id, status: "erro", erro: String(t.failure || t.failureCode || t.status).slice(0, 500) } });
        out.push({ id: f.id, status: "erro", erro: t.failure || t.failureCode });
      } else if (Date.now() - +new Date(f.criado_em) > 40 * 60_000) {
        await rpcM(c, "orq_arquivo_salvar", { p: { id: f.id, status: "erro", erro: "Demorou demais no Runway (" + t.status + ")." } });
      }
    } catch (e: any) { out.push({ id: f.id, erro: e.message }); }
  }
  return out;
}
