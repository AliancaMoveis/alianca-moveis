// Leitura do .promob (ZIP com XML) → cena 3D simples para o visualizador do 360.
// Unidades: milímetros. Eixo Z para cima (igual ao Promob).
//
// O que vem no arquivo:
//   promob.info                    → biblioteca (fábrica), versão do Promob, histórico de gravações
//   sugestao.jpg                   → miniatura que o Promob gera ao salvar
//   solucao/.../documentN.ambient3d → um ambiente: paredes, piso e as peças (INFORMACOES)
// O desenho fino de cada peça fica no catálogo online da Promob (MODEL ISREMOTE="True"); o arquivo traz
// só posição, rotação, medidas e o código do item — então cada peça vira um bloco com a medida exata.

export type No = { t: string; a: Record<string, string>; f: No[]; x: string };

/** XML → árvore (sem dependências; o XML do Promob é simples: sem CDATA, sem DTD) */
export function lerXml(s: string): No {
  const raiz: No = { t: "#", a: {}, f: [], x: "" };
  const pilha: No[] = [raiz];
  const re = /<(\/?)([A-Za-z_][\w.\-:]*)((?:\s+[\w.\-:]+\s*=\s*"[^"]*")*)\s*(\/?)>|<\?[^>]*\?>|<!--[\s\S]*?-->|([^<]+)/g;
  const ra = /([\w.\-:]+)\s*=\s*"([^"]*)"/g;
  const ent = (v: string) => v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m[5] !== undefined) { const t = m[5].trim(); if (t) pilha[pilha.length - 1].x += ent(t); continue; }
    if (!m[2]) continue;
    if (m[1]) { if (pilha.length > 1) pilha.pop(); continue; }
    const a: Record<string, string> = {}; let k: RegExpExecArray | null; ra.lastIndex = 0;
    while ((k = ra.exec(m[3] || ""))) a[k[1]] = ent(k[2]);
    const no: No = { t: m[2], a, f: [], x: "" };
    pilha[pilha.length - 1].f.push(no);
    if (!m[4]) pilha.push(no);
  }
  return raiz;
}
const filho = (n: No | undefined, t: string) => n?.f.find(c => c.t === t);
const filhos = (n: No | undefined, t: string) => (n?.f || []).filter(c => c.t === t);
const num = (v: unknown, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const r1 = (v: number) => Math.round(v * 10) / 10;
const ponto = (n?: No) => [r1(num(n?.a.X)), r1(num(n?.a.Y)), r1(num(n?.a.Z))] as [number, number, number];

export type Face = { pts: [number, number, number][]; n: [number, number, number]; tipo: "parede" | "piso" | "teto" };
export type Peca = {
  i: number; pai: number | null; nivel: number;
  id: string; nome: string; codigo: string; camada: string; tipo: string;
  pos: [number, number, number]; rot: number;           // ponto base (mundo) e rotação em graus em torno de Z
  min: [number, number, number]; max: [number, number, number]; // caixa local (antes da rotação)
  dim: [number, number, number];                         // largura × altura × profundidade (INSERTDIMENSION)
  folhas: number; oculta: boolean; abre?: string;
  n?: [number, number, number];                          // NORMAL do plano de inserção (Z local); sem = chão (+Z)
  uid?: string;                                          // ASSOCIATIONREGISTRY UNIQUEID — liga a peça ao ITEM da listagem (.xml)
  desc?: string; acab?: string;                          // vindos da listagem: descrição do item e acabamento (Tear, Gengibre, Vidro Reflecta…)
  attrs?: Record<string, string>;
};
export type Ambiente = {
  nome: string; limites: { min: [number, number, number]; max: [number, number, number] };
  faces: Face[]; pecas: Peca[]; camadas: string[];
  camera?: { alvo: [number, number, number]; olho: [number, number, number]; fov: number };
};

/** face de uma REGION: pontos 2D locais → mundo */
function face(reg: No, tipo: Face["tipo"]): Face | null {
  const pos = filho(reg, "POSITION"); const base = ponto(filho(pos, "PONTOBASE"));
  const nn = filho(pos, "NORMAL");
  let n: [number, number, number] = nn ? [num(nn.a.A), num(nn.a.B), num(nn.a.C)] : [0, 0, 1];
  if (!n[0] && !n[1] && !n[2]) return null; // face degenerada (o Promob guarda algumas)
  const pts2 = filhos(filho(reg, "POINTS"), "POINT").map(p => [num(p.a.X), num(p.a.Y)]);
  if (pts2.length < 3) return null;
  let pts: [number, number, number][];
  if (Math.abs(n[2]) > 0.9) {
    // horizontal: X local = X do mundo (espelhado quando a face olha para baixo), Y local = Y
    const sx = n[2] < 0 ? -1 : 1;
    pts = pts2.map(([x, y]) => [base[0] + sx * x, base[1] + y, base[2]]);
  } else {
    // vertical: X local corre ao longo da parede (normal girada +90°), Y local é a altura
    const len = Math.hypot(n[0], n[1]); const nx = n[0] / len, ny = n[1] / len;
    const dx = -ny, dy = nx;
    pts = pts2.map(([x, y]) => [base[0] + dx * x, base[1] + dy * x, base[2] + y]);
  }
  // o Promob fecha o anel repetindo o 1º ponto e às vezes guarda dois anéis (furo); fica só o 1º anel
  const anel: [number, number, number][] = [];
  for (let k = 0; k < pts.length; k++) {
    if (k > 0 && pts[k][0] === pts[0][0] && pts[k][1] === pts[0][1] && pts[k][2] === pts[0][2]) break;
    anel.push(pts[k].map(r1) as [number, number, number]);
  }
  return anel.length >= 3 ? { pts: anel, n: n.map(v => Math.round(v * 1e4) / 1e4) as [number, number, number], tipo } : null;
}

const ATR_UTEIS = /^(MODULETYPE|FECHADURA\w*|PRIMEIRA_GAV|ESPESSURA\w*|COR\w*|MATERIAL\w*|ACABAMENTO\w*|PUXADOR\w*|LADO\w*|ABERTURA\w*)$/i;
// peças que o Promob não desenha: ocultas, tampas adesivas, gabaritos de furação, marcadores de 1 mm
const AUXILIAR = /(^|_)ocu_|_tam_ade|^ace_aux_gab|^ace_ocu/i;

export function lerAmbiente(xml: string): Ambiente {
  const raiz = lerXml(xml); const amb = raiz.f.find(n => n.t === "AMBIENT3D")!;
  if (!amb) throw new Error("ambiente sem AMBIENT3D");
  const pr = filho(amb, "AMBIENTPROPERTIES");
  const faces: Face[] = [];
  const pecas: Peca[] = [];
  const camadas = new Set<string>();

  const visitar = (n: No, pai: number | null, nivel: number) => {
    const tipoEnt = n.a.TYPE || "";
    if (tipoEnt === "WALL" || tipoEnt === "PisoTeto") {
      const ehPiso = tipoEnt === "PisoTeto";
      for (const reg of filhos(filho(n, "REGIONS"), "REGION")) {
        const id = reg.a.ID || "";
        let tipo: Face["tipo"] | null = null;
        if (ehPiso) tipo = /SUPERIOR/.test(id) ? "piso" : null;          // só a face de cima do piso
        else tipo = /PERFIL/.test(id) ? "parede" : /SUPERIOR/.test(id) ? "teto" : null; // "teto" = topo das paredes
        if (!tipo) continue;
        const f = face(reg, tipo); if (f) faces.push(f);
      }
    } else if (filho(n, "POSICAOINSERCAO") && filho(filho(n, "POSICAOINSERCAO"), "PONTOBASE")) {
      const pi = filho(n, "POSICAOINSERCAO")!;
      const lim = filho(n, "LIMITS"); const dimN = filho(n, "INSERTDIMENSION");
      const ag = filho(n, "IDENTIFICADORINFAGRITEM");
      const camada = filho(n, "LAYER")?.a.DESCRIPTION || "";
      if (camada) camadas.add(camada);
      const attrs: Record<string, string> = {};
      for (const at of filhos(filho(n, "ATTRIBUTES"), "ATTRIBUTE")) if (ATR_UTEIS.test(at.a.ID || "") && at.a.VALUE) attrs[at.a.ID] = at.a.VALUE;
      const codigo = ag?.a.IDAGREGADO || "";
      const nome = (ag?.a.ID || "").replace(/_[0-9a-f]{8}-[0-9a-f-]{27,}$/i, "") || codigo || n.a.ID || "peça";
      const mn = ponto(filho(lim, "MIN")), mx = ponto(filho(lim, "MAX"));
      const dim: [number, number, number] = [r1(num(dimN?.a.WIDTH)), r1(num(dimN?.a.HEIGHT)), r1(num(dimN?.a.DEPTH))];
      const os = filho(n, "OPENSERVICE");
      const tam = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
      const oculta = n.a.VISIBLE === "N" || AUXILIAR.test(codigo) || /simbologia/i.test(camada) || tam.filter(v => v <= 2).length >= 2;
      const i = pecas.length;
      const nn = filho(pi, "NORMAL");
      const nor: [number, number, number] | undefined = nn ? [num(nn.a.A), num(nn.a.B), num(nn.a.C)] : undefined;
      const normal = nor && (nor[0] || nor[1] || nor[2]) && !(nor[2] > 0.999) ? nor.map(v => Math.round(v * 1e4) / 1e4) as [number, number, number] : undefined;
      const uid = filho(n, "ASSOCIATIONREGISTRY")?.a.UNIQUEID || undefined;
      pecas.push({ i, pai, nivel, id: n.a.ID || "", nome, codigo, camada, tipo: tipoEnt, n: normal, uid,
        pos: ponto(filho(pi, "PONTOBASE")), rot: r1(num(filho(pi, "ROTATION")?.x)),
        min: mn, max: mx, dim, folhas: 0, oculta, abre: os?.a.TYPE || undefined, attrs: Object.keys(attrs).length ? attrs : undefined });
      for (const c of filhos(filho(n, "INFORMACOESCOLECAO"), "INFORMACOES")) visitar(c, i, nivel + 1);
      pecas[i].folhas = pecas.filter(p => p.pai === i).length;
      return;
    }
    for (const c of filhos(filho(n, "INFORMACOESCOLECAO"), "INFORMACOES")) visitar(c, pai, nivel);
  };
  for (const n of amb.f) if (n.t === "INFORMACOES") visitar(n, null, 0);

  const vp = filho(amb, "VIEWPOINT");
  return {
    nome: amb.a.NAME || "Ambiente",
    limites: { min: ponto(filho(pr, "LIMITEMINIMO")), max: ponto(filho(pr, "LIMITEMAXIMO")) },
    faces, pecas, camadas: [...camadas],
    camera: vp ? { alvo: ponto(filho(vp, "PTTARGET")), olho: ponto(filho(vp, "PTOBSERVER")), fov: num(filho(vp, "FOV")?.x, 45) } : undefined,
  };
}

/** promob.info → biblioteca/versão */
export function lerInfo(xml: string) {
  const p = lerXml(xml).f.find(n => n.t === "PROMOB");
  const h = filhos(filho(p, "PROJECTHISTORY"), "HISTORY");
  const ult = h[h.length - 1];
  return { biblioteca: p?.a.SYSTEMNAME || "", bibliotecaId: p?.a.SYSTEMID || "", distribuicao: p?.a.DISTRIBUTION || "",
    versao: ult?.a.VERSION || "", salvoEm: ult?.a.UTCDATE || "", gravacoes: h.length };
}

// ---------------- ZIP ----------------
async function inflar(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function unzip(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("O arquivo não é um .promob válido (não é ZIP)");
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const out: { nome: string; dados: Uint8Array }[] = [];
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const met = dv.getUint16(p + 10, true), comp = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const nome = new TextDecoder("latin1").decode(b.subarray(p + 46, p + 46 + nl)).replace(/\\/g, "/");
    const lnl = dv.getUint16(lo + 26, true), lel = dv.getUint16(lo + 28, true);
    const raw = b.subarray(lo + 30 + lnl + lel, lo + 30 + lnl + lel + comp);
    out.push({ nome, dados: met === 8 ? await inflar(raw) : met === 0 ? raw : new Uint8Array() });
    p += 46 + nl + el + cl;
  }
  return out;
}
const texto = (u: Uint8Array) => new TextDecoder("utf-8").decode(u).replace(/^﻿/, "");
function b64(u: Uint8Array) { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }

/** .promob (bytes) → tudo o que o visualizador precisa */
export async function lerPromob(bin: Uint8Array) {
  const fs = await unzip(bin);
  const info = fs.find(f => /(^|\/)promob\.info$/i.test(f.nome));
  const amb = fs.filter(f => /\.ambient3d$/i.test(f.nome) && f.dados.length);
  const img = fs.find(f => /sugestao\.(jpe?g|png)$/i.test(f.nome));
  const ambientes = amb.map(f => lerAmbiente(texto(f.dados)));
  return {
    versaoLeitor: 1,
    info: info ? lerInfo(texto(info.dados)) : null,
    vazio: ambientes.length === 0 || ambientes.every(a => !a.pecas.length && !a.faces.length),
    ambientes,
    miniatura: img ? `data:image/${/png$/i.test(img.nome) ? "png" : "jpeg"};base64,${b64(img.dados)}` : null,
    arquivos: fs.map(f => ({ nome: f.nome, tamanho: f.dados.length })),
  };
}

// ---------------- listagem do Promob (.xml que o projetista sobe junto) ----------------
// Cada ITEM tem UNIQUEID (e METADATA UniqueIdCollection quando o mesmo item se repete) igual ao
// ASSOCIATIONREGISTRY UNIQUEID da peça no ambient3d; DESCRIPTION termina no acabamento ("… - Tear",
// "Porta - Vale Gengibre (D.R.: …)") e REFERENCES/NOME_MODELO traz o nome do acabamento.
export type ItemLista = { d: string; m: string };
export function lerListagem(xml: string): Map<string, ItemLista> {
  const out = new Map<string, ItemLista>();
  const re = /<ITEM\s([^>]*)>/g; const ra = /([\w.\-:]+)\s*=\s*"([^"]*)"/g;
  const ent = (v: string) => v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const a: Record<string, string> = {}; let k: RegExpExecArray | null; ra.lastIndex = 0;
    while ((k = ra.exec(m[1]))) a[k[1]] = ent(k[2]);
    const fim = xml.indexOf("<ITEM ", re.lastIndex); const corpo = xml.slice(re.lastIndex, fim < 0 ? undefined : fim);
    const col = /UniqueIdCollection"\s+VALUE="([^"]*)"/.exec(corpo)?.[1] || "";
    const mod = ent(/<NOME_MODELO\s+REFERENCE="([^"]*)"/.exec(corpo)?.[1] || "");
    const it = { d: a.DESCRIPTION || "", m: mod };
    for (const u of [a.UNIQUEID, ...col.split(";")]) if (u && !out.has(u.trim())) out.set(u.trim(), it);
  }
  return out;
}
/** acabamento legível a partir do item da listagem (ferragem e acessório ficam sem: são desenhados em cinza) */
const FERRAGEM = /^(kit|ferragem|corredi|rolo|dobradi|puxador|suporte|trilho|sanefa|fechadura|tranqueta|roseta|gabarito|plaqueta|p[ée]\s|tampa|passa|canaleta|borracha|parafuso|sapata|ponteira)/i;
const NAO_ACAB = /^(metros?|alvenaria|wall|lados?|fosco|crema|un|unid\w*|\d.*)$/i;
export function acabamentoDe(it: ItemLista): string {
  const d = it.d.replace(/\(D\.R\.[^)]*\)/gi, "").trim();
  if (/reflecta/i.test(d)) return "Vidro Reflecta";
  if (/espelho/i.test(d)) return "Espelho";
  if (/vidro|cristal/i.test(d) && /incolor|temperado|cristal/i.test(d)) return "Vidro Incolor";
  if (FERRAGEM.test(d)) return "";
  if (/palha/i.test(d)) return "Palha Sintética";
  // NOME_MODELO às vezes vem como "Face Externa Melamina Gengibre/Face Interna Melamina Gengibre"
  const mod = (it.m.split("/")[0] || "").replace(/^face (externa|interna)\s+/i, "").replace(/^(mdp|mdf|melamina)\s+/i, "").trim();
  const i = d.lastIndexOf(" - ");
  const cauda = i < 0 ? "" : d.slice(i + 3).replace(/^(mdp|mdf|melamina|vale|colonial|linear|concept side)\s+/i, "").trim();
  const ultima = cauda.split(/\s+/).slice(-1)[0] || "";
  if (mod && mod.length <= 24 && (!cauda || new RegExp("\\b" + mod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(cauda) || /^[A-ZÁ-Ú]/.test(mod))) return mod.split(/\s+/).slice(-1)[0];
  return /^[A-ZÁ-Ú]/.test(ultima) && !NAO_ACAB.test(ultima) ? ultima : "";
}
/** pendura descrição e acabamento nas peças, usando a listagem que mais casa com o ambiente */
export function aplicarListagens(cena: { ambientes: Ambiente[] }, listas: Map<string, ItemLista>[]) {
  for (const amb of cena.ambientes) {
    let melhor: Map<string, ItemLista> | null = null, n = 0;
    for (const l of listas) { const c = amb.pecas.reduce((s, p) => s + (p.uid && l.has(p.uid) ? 1 : 0), 0); if (c > n) { n = c; melhor = l; } }
    if (!melhor || n < 3) continue;
    for (const p of amb.pecas) {
      const it = p.uid ? melhor.get(p.uid) : undefined;
      if (it) { p.desc = it.d; const a = acabamentoDe(it); if (a) p.acab = a; }
    }
    // peça sem item próprio herda o acabamento do conjunto (ex.: componentes internos do módulo)
    for (const p of amb.pecas) if (!p.acab && p.pai != null) { const q = amb.pecas[p.pai]; if (q?.acab && !/vidro|espelho/i.test(q.acab)) p.acab = q.acab; }
  }
}
