// @ts-nocheck — núcleo em JS puro (roda no navegador, num Worker ou no Node para testes)
// DXF do Promob ("Exportar → Arquivo 3D") → cena do visualizador 3D do 360 (mesmo formato da função promob-ler).
//
// O DXF do Promob é uma lista de 3DFACE (quadriláteros em mm, Z para cima) agrupados em LAYERn sem nome.
// Exportado com "uma camada por item" (o 3d2-1 dos testes), cada LAYER é um item do projeto (módulo, porta,
// puxador, parede…) e dentro dele as faces de cada peça vêm seguidas: uma peça termina quando a casca fecha
// (toda aresta usada duas vezes). Cada peça vira um bloco com a medida exata (caixa orientada pelas faces).
//
//   const cena = await lerDxf(arquivo /* File | Blob | string */, { aoProgresso })
//   → { versao, origem: "dxf", ambientes: [{ nome, limites, faces, pecas }], info }
//
// Ferragem com milhares de faces (puxador, dobradiça detalhados — o DXF de 169 MB) vira só a caixa dela:
// o arquivo pesado nunca precisa subir inteiro.

const tamanhoPasso = 4 << 20; // lê 4 MB por vez (arquivo de 169 MB não cabe numa string só no celular)

/** percorre os pares (código, valor) do DXF sem carregar tudo na memória */
async function* pares(fonte, aoProgresso) {
  if (typeof fonte === "string") { yield* paresTexto(fonte); return; }
  const total = fonte.size || 0; let lido = 0, resto = "";
  const dec = new TextDecoder("latin1");
  for (let i = 0; i < total; i += tamanhoPasso) {
    const pedaco = await fonte.slice(i, i + tamanhoPasso).arrayBuffer();
    lido += pedaco.byteLength; aoProgresso?.(lido / total);
    const txt = resto + dec.decode(pedaco, { stream: i + tamanhoPasso < total });
    const linhas = txt.split(/\r?\n/);
    resto = linhas.pop() || "";
    // mantém número par de linhas para não quebrar um par código/valor
    if (linhas.length % 2) resto = linhas.pop() + "\n" + resto;
    for (let k = 0; k + 1 < linhas.length; k += 2) yield [linhas[k].trim(), linhas[k + 1].trim()];
  }
  const fim = resto.split(/\r?\n/);
  for (let k = 0; k + 1 < fim.length; k += 2) yield [fim[k].trim(), fim[k + 1].trim()];
}
function* paresTexto(t) { const l = t.split(/\r?\n/); for (let k = 0; k + 1 < l.length; k += 2) yield [l[k].trim(), l[k + 1].trim()]; }

/** faces 3DFACE agrupadas por camada, na ordem do arquivo (a ordem separa as peças) */
async function lerFaces(fonte, aoProgresso) {
  const grupos = []; // [{ camada, faces: number[][] (12 números: 4 vértices) }]
  let secao = "", ultimo = "", ent = null, atual = null;
  const fechar = () => {
    if (!ent || ent.t !== "3DFACE") return;
    const f = [ent.v10 || 0, ent.v20 || 0, ent.v30 || 0, ent.v11 || 0, ent.v21 || 0, ent.v31 || 0,
      ent.v12 || 0, ent.v22 || 0, ent.v32 || 0, ent.v13 ?? ent.v12 ?? 0, ent.v23 ?? ent.v22 ?? 0, ent.v33 ?? ent.v32 ?? 0];
    const c = ent.c || "0";
    if (!atual || atual.camada !== c) { atual = { camada: c, faces: [] }; grupos.push(atual); }
    atual.faces.push(f);
  };
  for await (const [cod, val] of pares(fonte, aoProgresso)) {
    if (cod === "0") {
      if (secao === "ENTITIES") fechar();
      ent = val === "SECTION" || val === "ENDSEC" || val === "EOF" ? null : { t: val };
      if (val === "ENDSEC") secao = "";
      ultimo = val; continue;
    }
    if (cod === "2" && ultimo === "SECTION") { secao = val; ultimo = ""; continue; }
    if (secao !== "ENTITIES" || !ent) continue;
    if (cod === "8") ent.c = val;
    else if (cod.length === 2 && "123".includes(cod[0]) && "0123".includes(cod[1])) ent["v" + cod] = parseFloat(val);
  }
  if (secao === "ENTITIES") fechar();
  return grupos;
}

// ---------- geometria ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norma = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = norma(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vert = (f, i) => [f[i * 3], f[i * 3 + 1], f[i * 3 + 2]];
const chaveV = (p) => Math.round(p[0] * 10) + "," + Math.round(p[1] * 10) + "," + Math.round(p[2] * 10);

/** separa as faces seguidas de uma camada em peças: a peça fecha quando toda aresta aparece duas vezes */
function separar(faces) {
  const pecas = []; let atual = [], abertas = new Map();
  for (const f of faces) {
    let vs = [0, 1, 2, 3].map(i => vert(f, i)); const ks = vs.map(chaveV);
    if (ks[3] === ks[2]) { vs = vs.slice(0, 3); ks.length = 3; }
    atual.push(f);
    for (let i = 0; i < ks.length; i++) {
      const a = ks[i], b = ks[(i + 1) % ks.length]; if (a === b) continue;
      const e = a < b ? a + "|" + b : b + "|" + a;
      const n = (abertas.get(e) || 0) + 1;
      if (n % 2 === 0) abertas.delete(e); else abertas.set(e, n);
    }
    if (!abertas.size) { pecas.push(atual); atual = []; }
  }
  if (atual.length) pecas.push(atual);
  return pecas;
}

/** caixa orientada da peça: eixos pelas normais das faces maiores; Z local = o eixo mais vertical */
function caixa(faces) {
  const ns = [];
  for (const f of faces) {
    const a = vert(f, 0), b = vert(f, 1), c = vert(f, 2), d = vert(f, 3);
    const n = cruz(sub(c, a), sub(d, b)); const area = norma(n) / 2;
    if (area > 1e-6) ns.push([unit(n), area]);
  }
  ns.sort((x, y) => y[1] - x[1]);
  let e1 = ns[0]?.[0] || [0, 0, 1];
  let e2 = ns.find(([n]) => Math.abs(dot(n, e1)) < 0.3)?.[0];
  if (!e2) e2 = Math.abs(e1[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  e2 = unit(sub(e2, e1.map(v => v * dot(e2, e1))));
  const e3 = unit(cruz(e1, e2));
  // arredonda eixos quase alinhados ao mundo (o Promob trabalha em ângulo reto na maioria das peças)
  const limpa = (e) => e.map(v => Math.abs(v) < 1e-4 ? 0 : v);
  let eixos = [e1, e2, e3].map(limpa);
  // Z local = o mais vertical (para cima); X = o de maior extensão entre os outros dois
  eixos.sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]));
  let ez = eixos[0][2] < 0 ? eixos[0].map(v => -v) : eixos[0];
  const pts = faces.flatMap(f => [0, 1, 2, 3].map(i => vert(f, i)));
  const ext = (e) => { let mn = Infinity, mx = -Infinity; for (const p of pts) { const v = dot(p, e); if (v < mn) mn = v; if (v > mx) mx = v; } return [mn, mx]; };
  let [ea, eb] = [eixos[1], eixos[2]];
  const [a0, a1] = ext(ea), [b0, b1] = ext(eb);
  let ex = a1 - a0 >= b1 - b0 ? ea : eb;
  // X apontando para +X/+Y do mundo (cotas legíveis)
  if (ex[0] + ex[1] * 0.5 < 0) ex = ex.map(v => -v);
  const ey = cruz(ez, ex);
  const [x0, x1] = ext(ex), [y0, y1] = ext(ey), [z0, z1] = ext(ez);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
  return { eixos: [ex, ey, ez], min: [x0, y0, z0], max: [x1, y1, z1], mn, mx, faces: faces.length };
}

const r1 = (v) => Math.round(v * 10) / 10;

/** cena 3D do DXF */
export async function lerDxf(fonte, op = {}) {
  const grupos = await lerFaces(fonte, op.aoProgresso);
  const nFaces = grupos.reduce((s, g) => s + g.faces.length, 0);
  if (!nFaces) throw new Error("Este DXF não tem desenho 3D (nenhuma face). Exporte pelo Promob em Exportar → Arquivo 3D.");

  // 1) peças (e o item/camada a que pertencem)
  const itens = new Map(); // camada → { pecas: [] }
  const todas = [];
  for (const g of grupos) {
    const it = itens.get(g.camada) || { camada: g.camada, pecas: [] }; itens.set(g.camada, it);
    for (const fs of separar(g.faces)) { const c = caixa(fs); c.camada = g.camada; c.fs = fs; it.pecas.push(c); todas.push(c); }
  }

  // 2) arquitetura: piso, paredes (anel alto) e rodapé (anel baixo) — planta grande
  const planta = (c) => [c.mx[0] - c.mn[0], c.mx[1] - c.mn[1]];
  const ehArq = (c) => { const [w, d] = planta(c); return w >= 1500 && d >= 1500; };
  const arq = todas.filter(ehArq);
  const paredes = arq.filter(c => c.mx[2] - c.mn[2] >= 1800); // ambientes
  const moveis = todas.filter(c => !ehArq(c) && Math.max(...c.max.map((v, k) => v - c.min[k])) >= 3); // tira marcadores de 1 mm

  // 3) ambientes: cada anel de paredes com móveis dentro vira um ambiente
  const dentro = (c, a) => { const cx = (c.mn[0] + c.mx[0]) / 2, cy = (c.mn[1] + c.mx[1]) / 2; return cx >= a.mn[0] - 50 && cx <= a.mx[0] + 50 && cy >= a.mn[1] - 50 && cy <= a.mx[1] + 50; };
  let salas = paredes.map(p => ({ p, pecas: moveis.filter(c => dentro(c, p)) })).filter(s => s.pecas.length);
  if (!salas.length) { // sem paredes no arquivo: um ambiente só, do tamanho dos móveis
    const mn = [0, 1, 2].map(k => Math.min(...moveis.map(c => c.mn[k]))), mx = [0, 1, 2].map(k => Math.max(...moveis.map(c => c.mx[k])));
    salas = [{ p: { mn, mx, fs: [] }, pecas: moveis }];
  }
  const usados = new Set();
  const ambientes = salas.map((s, k) => {
    const pecas = s.pecas.filter(c => !usados.has(c)); pecas.forEach(c => usados.add(c));
    const L = { min: s.p.mn.map(r1), max: s.p.mx.map(r1) };
    // faces da arquitetura deste ambiente (paredes do anel e piso/rodapé que caem nele)
    const faces = [];
    const arqDaSala = arq.filter(a => dentro(a, s.p) || a === s.p);
    for (const a of arqDaSala) for (const f of a.fs) {
      const p = [0, 1, 2, 3].map(i => vert(f, i).map(r1));
      const n = unit(cruz(sub(p[2], p[0]), sub(p[3], p[1])));
      const alto = a.mx[2] - a.mn[2] >= 1800;
      if (!alto) continue; // rodapé e laje do piso: o visualizador já desenha o piso pelos limites
      if (Math.abs(n[2]) > 0.9) continue;
      // normal para dentro do ambiente
      const c = [(L.min[0] + L.max[0]) / 2, (L.min[1] + L.max[1]) / 2];
      const lado = (c[0] - p[0][0]) * n[0] + (c[1] - p[0][1]) * n[1];
      faces.push({ tipo: "parede", n: lado >= 0 ? n : n.map(v => -v), pts: p });
    }
    faces.push({ tipo: "piso", n: [0, 0, 1], pts: [[L.min[0], L.min[1], L.min[2]], [L.max[0], L.min[1], L.min[2]], [L.max[0], L.max[1], L.min[2]], [L.min[0], L.max[1], L.min[2]]] });

    // peças → formato do visualizador (bloco com eixos próprios; pos = origem do mundo)
    const out = []; let i = 0;
    const porItem = new Map();
    for (const c of pecas) { const l = porItem.get(c.camada) || []; l.push(c); porItem.set(c.camada, l); }
    let nItem = 0;
    for (const [camada, ps] of porItem) {
      nItem++;
      let pai = null;
      if (ps.length > 1) { // o item (módulo) agrupa as peças: tocar duas vezes sobe para ele
        const mn = [0, 1, 2].map(k => Math.min(...ps.map(c => c.mn[k]))), mx = [0, 1, 2].map(k => Math.max(...ps.map(c => c.mx[k])));
        pai = i++;
        out.push({ i: pai, pai: null, nivel: 0, nome: "Item " + nItem, codigo: "", camada: "Item " + nItem, oculta: true,
          pos: [0, 0, 0], eixos: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], min: mn.map(r1), max: mx.map(r1) });
      }
      for (const c of ps) {
        const t = c.max.map((v, k) => v - c.min[k]);
        const s = [...t].sort((a, b) => a - b);
        // ferragem: peça pequena e cheia de faces (puxador, dobradiça) ou fininha e curta
        const ferragem = (c.faces > 30 && s[2] <= 1200) || (s[0] >= 4 && s[1] <= 40 && s[2] <= 600);
        out.push({ i: i++, pai, nivel: pai == null ? 0 : 1, nome: ferragem ? "Ferragem" : nomePeca(t), codigo: "",
          camada: ferragem ? "Acessórios" : "Item " + nItem, pos: [0, 0, 0], eixos: c.eixos,
          min: c.min.map(r1), max: c.max.map(r1), faces: c.faces });
      }
    }
    return { nome: salas.length > 1 ? "Ambiente " + (k + 1) : "", limites: L, faces, pecas: out };
  });
  return { versao: 1, origem: "dxf", ambientes, info: { faces: nFaces, camadas: itens.size, pecas: moveis.length } };
}

/** nome simples pela forma (o nome certo — porta, lateral, acabamento — vem da listagem .xml) */
function nomePeca(t) {
  const s = [...t].sort((x, y) => x - y);
  if (s[0] > 60) return "Módulo / volume";
  return t[2] <= 60 ? "Chapa deitada (prateleira, base, tampo)" : "Chapa em pé (lateral, porta, fundo)";
}
