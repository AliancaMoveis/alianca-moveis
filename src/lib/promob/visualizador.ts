// @ts-nocheck — núcleo em JS puro (o mesmo da página de demonstração)
// Visualizador 3D do Promob · ALIANÇA 360
// Núcleo sem tela própria: recebe um <div>, a cena lida do .promob (função promob-ler) e o THREE.
// Usado igual no componente React (import * as THREE from "three") e na página de demonstração (THREE global).
// Unidades em milímetros, Z para cima — exatamente como no Promob, sem conversão.
//
//   const v = criarVisualizador(div, ambiente, { THREE, OrbitControls, aoSelecionar, aoMedir })
//   v.vista("3d" | "frente" | "planta" | "promob")   v.mostrar("frentes", false)   v.medir(true)
//   v.selecionar(i)   v.subir()   v.limparMedidas()   v.destruir()

export const GRUPOS = {
  caixa:     { nome: "Caixa e prateleiras", cor: 0xefe9df },
  frente:    { nome: "Portas e frentes",    cor: 0xb98a5e },
  ferragem:  { nome: "Ferragens e puxadores", cor: 0x8c9196 },
  abertura:  { nome: "Portas e janelas da casa", cor: 0xc9d6df },
  eletrica:  { nome: "Pontos elétricos e hidráulicos", cor: 0xffb400 },
  teto:      { nome: "Teto e forro", cor: 0xdedbd5 },
};

// Eixos locais da peça. O Promob insere cada peça num plano: a NORMAL é o eixo Z local (chão = +Z; frente de
// porta basculante = -Z; tamponamento, painel ripado e frentes presas à parede = normal horizontal) e a ROTATION
// gira o eixo X local em torno dessa normal. Referência do X antes de girar: +X (normal +Z), -X (normal -Z) e -Z
// (normal horizontal) — conferido nos arquivos reais: as peças ficam dentro do módulo a que pertencem.
const girar = (v, n, t) => { const c = Math.cos(t), s = Math.sin(t), d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  const x = [n[1] * v[2] - n[2] * v[1], n[2] * v[0] - n[0] * v[2], n[0] * v[1] - n[1] * v[0]];
  return [0, 1, 2].map(k => v[k] * c + x[k] * s + n[k] * d * (1 - c)); };
export function eixosPeca(p) {
  let n = p.n || [0, 0, 1]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
  const t = ((p.rot || 0) * Math.PI) / 180;
  const ex = n[2] > 0.9 ? [Math.cos(t), Math.sin(t), 0] : girar(n[2] < -0.9 ? [-1, 0, 0] : [0, 0, -1], n, t);
  const ey = [n[1] * ex[2] - n[2] * ex[1], n[2] * ex[0] - n[0] * ex[2], n[0] * ex[1] - n[1] * ex[0]];
  return [ex, ey, n];
}
const noMundo = (p, x, y, z) => { const [a, b, c] = p.eixos || (p.eixos = eixosPeca(p));
  return [0, 1, 2].map(k => p.pos[k] + a[k] * x + b[k] * y + c[k] * z); };
const caixaMundo = (p) => {
  // 8 cantos da caixa local levados ao mundo (eixos da peça + ponto base)
  const pts = [];
  for (const x of [p.min[0], p.max[0]]) for (const y of [p.min[1], p.max[1]]) for (const z of [p.min[2], p.max[2]])
    pts.push(noMundo(p, x, y, z));
  const mn = [0, 1, 2].map(k => Math.min(...pts.map(q => q[k]))), mx = [0, 1, 2].map(k => Math.max(...pts.map(q => q[k])));
  return { pts, mn, mx };
};
const tam = (p) => [p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2]];
const vol = (p) => tam(p).reduce((a, b) => a * Math.max(b, 1), 1);
// Cores dos acabamentos (medidas nas imagens que o próprio Promob gera). Vidro fica translúcido.
const ACABAMENTOS = [
  [/reflecta|bronze|fum[eê]/i, { cor: 0x8e8576, vidro: 0.5 }],
  [/espelho/i, { cor: 0xc6ced2, vidro: 0.65 }],
  [/incolor|vidro|cristal/i, { cor: 0xcfe3e8, vidro: 0.3 }],
  [/gengibre/i, { cor: 0xbca68e }], [/tear/i, { cor: 0xd5cec4 }], [/palha/i, { cor: 0xbbb39c }],
  [/champagne|anodizad/i, { cor: 0xcbb894 }], [/branco|white|neve|gelo/i, { cor: 0xf1efe9 }],
  [/preto|black|ebano/i, { cor: 0x2f2f2f }], [/grafite|chumbo/i, { cor: 0x4b4b4d }], [/cinza|gris|concreto/i, { cor: 0x9a9a9a }],
  [/carvalho|nogueira|freij|amendo|louro|cedro|castanho|tabaco/i, { cor: 0xa07a52 }], [/off.?white|areia|bege|linho|cru/i, { cor: 0xe3dccd }],
];
export function corAcabamento(nome) {
  for (const [re, c] of ACABAMENTOS) if (re.test(nome)) return c;
  let h = 0; for (const ch of nome) h = (h * 31 + ch.charCodeAt(0)) >>> 0; // acabamento sem cor cadastrada: tom estável pelo nome
  const hue = h % 360, s = 0.28, l = 0.68, k = (n) => { const a = s * Math.min(l, 1 - l), x = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(x - 3, 9 - x, 1)); };
  return { cor: (Math.round(k(0) * 255) << 16) | (Math.round(k(8) * 255) << 8) | Math.round(k(4) * 255), semCadastro: true };
}
export const mm = (v) => Math.round(v).toLocaleString("pt-BR") + " mm";

// leitura aproximada dos códigos do catálogo (ex.: dor_e15_alt_2416_pro_494_des_apo_bol_con_2pt)
const PALAVRAS = { dor: "Dormitório", coz: "Cozinha", ban: "Banheiro", lav: "Lavanderia", hom: "Home", esc: "Escritório", sal: "Sala" };
function descrever(cod) {
  const c = String(cod || "").toLowerCase(); if (!/_/.test(c)) return "";
  const amb = PALAVRAS[c.split("_")[0]]; if (!amb) return "";
  const partes = [amb];
  const alt = c.match(/alt_(\d{3,4})/), pro = c.match(/pro_(\d{3,4})/), pt = c.match(/_(\d)pt\b/), gv = c.match(/_(\d)gv?\b/);
  if (pt) partes.push(pt[1] + (/des|cor|bol/.test(c) ? " portas de correr" : " portas"));
  if (gv) partes.push(gv[1] + " gavetas");
  if (alt) partes.push("altura " + alt[1]);
  if (pro) partes.push("prof. " + pro[1]);
  return partes.join(" · ");
}

/** decide o que desenhar: o Promob guarda a mesma peça em vários níveis (módulo → agregado → componente) */
export function prepararPecas(amb) {
  const P = amb.pecas.map(p => ({ ...p, caixa: caixaMundo(p), filhos: [] }));
  const porI = new Map(P.map(p => [p.i, p]));
  for (const p of P) if (p.pai != null && porI.has(p.pai)) porI.get(p.pai).filhos.push(p);
  const raizDe = (p) => { let q = p; while (q.pai != null && porI.has(q.pai)) q = porI.get(q.pai); return q; };
  const L = amb.limites;
  const dentro = (b) => {
    const c = [0, 1, 2].map(k => (b.mn[k] + b.mx[k]) / 2);
    return c[0] >= L.min[0] - 50 && c[0] <= L.max[0] + 50 && c[1] >= L.min[1] - 50 && c[1] <= L.max[1] + 50 && c[2] <= L.max[2] + 300;
  };
  const igual = (a, b) => [0, 1, 2].every(k => Math.abs(a.mn[k] - b.mn[k]) <= 2 && Math.abs(a.mx[k] - b.mx[k]) <= 2);
  for (const p of P) {
    const vis = p.filhos.filter(f => !f.oculta);
    const t = tam(p);
    const raiz = raizDe(p);
    p.raiz = raiz.i;
    p.fora = !dentro(raiz.caixa) || !dentro(p.caixa); // peça largada fora do quarto (acontece no Promob)
    if (p.oculta || t.filter(v => v <= 2).length >= 2 || t.every(v => Math.abs(v - 100) < 0.01) /* sem medida: o Promob grava 100×100×100 */ || /vista (superior|frontal)|simbologia/i.test(p.camada)) { p.desenhar = false; continue; }
    if (/^groupentity$/i.test(p.nome) && vis.length) { p.desenhar = false; continue; }     // grupo feito no Promob: só junta peças (virava uma chapa branca na frente)
    if (vis.some(f => igual(f.caixa, p.caixa))) { p.desenhar = false; continue; }          // repetida no filho
    if (vis.reduce((s, f) => s + vol(f), 0) >= 0.5 * vol(p)) { p.desenhar = false; continue; } // só agrupa peças
    p.desenhar = true;
    const lay = (p.camada || "") + " " + (raiz.camada || "");
    p.grupo = /el[eé]tric|hidr/i.test(p.camada + " " + (raiz.camada || "")) ? "eletrica"
      : /^teto|forro|gesso/i.test(p.camada) || /^teto|forro|gesso/i.test(raiz.camada || "") ? "teto"
      : /abertura/i.test(raiz.camada || "") ? "abertura"
      : /acess/i.test(p.camada) || /^ace_/i.test(p.codigo) ? "ferragem"
      : /portas|frentes/i.test(lay) || p.abre || /_por_|_fre_|frente|folha/i.test(p.codigo + " " + p.nome) ? "frente"
      : "caixa";
    p.chapa = Math.min(...t) <= 60; // chapa (sólida) × volume (transparente: caixas, gavetas, batentes)
    // kits de ferragem grandes (trilhos, sistema de correr) vêm como a caixa do conjunto todo: só o contorno
    const [a1, a2] = [...t].sort((x, y) => y - x);
    p.contorno = p.grupo === "ferragem" && a1 * a2 > 200000;
    // folha de porta embrulhada em "ferragem" (fechadura, dobradiças) com a mesma caixa da porta: é a própria porta, não um kit
    if (p.contorno) for (let q = p.pai != null ? porI.get(p.pai) : null; q && igual(q.caixa, p.caixa); q = q.pai != null ? porI.get(q.pai) : null) {
      if (!q.oculta && /portas|frentes/i.test(q.camada)) { p.grupo = "frente"; p.contorno = false; }
      if (q.acab) p.acab = p.acab || q.acab;
    }
    // obra desenhada à mão no Promob (degrau, piso, parede extra): sólida como as paredes, não como caixa transparente
    if (!p.contorno && !p.acab && p.grupo === "caixa" && /^geometria$/i.test(p.camada) && /^geometria$/i.test(raiz.camada || "")) {
      const d = [0, 1, 2].map(k => p.caixa.mx[k] - p.caixa.mn[k]);
      p.obra = d[2] <= 160 && d[0] * d[1] > 300000 ? "piso" : d[2] > 1500 ? "parede" : null;
      if (p.obra === "parede") p.eixoFino = d[0] < d[1] ? 0 : 1;
    }
  }
  marcarPortasDxf(P, porI, L);
  // nome para gente: o Promob guarda o código do catálogo ou um identificador interno
  for (const p of P) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(p.nome);
    const ab = /abertura/i.test(porI.get(p.raiz)?.camada || "");
    p.rotulo = uuid ? (ab ? (p.caixa.mn[2] > 300 ? "Janela" : "Porta") : "Módulo") : p.nome;
    if (p.pai == null && !uuid && !ab) p.rotulo = descrever(p.nome) || p.nome;
    if (p.desc) p.rotulo = p.desc.replace(/\s*\(D\.R\.[^)]*\)/i, "");
  }
  return { P, porI };
}

/** DXF do Promob: as peças não dizem o que são. Porta/frente = chapa em pé na face aberta do módulo (a do lado
 *  contrário à parede), cobrindo boa parte dela. Assim "Portas e frentes" e o "Tirar" funcionam como no .promob. */
function marcarPortasDxf(P, porI, L) {
  const dxf = P.some(p => /^Item \d+$/.test(p.camada || "")) && !P.some(p => p.codigo);
  if (!dxf) return;
  const itens = new Map();
  for (const p of P) if (p.desenhar && p.grupo === "caixa" && p.pai != null) { const l = itens.get(p.pai) || []; l.push(p); itens.set(p.pai, l); }
  for (const [pai, filhos] of itens) {
    const it = porI.get(pai); if (!it || filhos.length < 3) continue;
    const mn = [0, 1, 2].map(k => Math.min(...filhos.map(f => f.caixa.mn[k]))), mx = [0, 1, 2].map(k => Math.max(...filhos.map(f => f.caixa.mx[k])));
    const ext = [mx[0] - mn[0], mx[1] - mn[1]];
    // eixo da profundidade: o horizontal em que o módulo encosta numa parede (o mais raso, se encosta nos dois)
    const enc = [0, 1].map(k => Math.min(mn[k] - L.min[k], L.max[k] - mx[k]));
    let eixos = [0, 1].filter(k => enc[k] <= 150);
    if (!eixos.length) eixos = [0, 1];
    const k = eixos.length === 1 ? eixos[0] : (ext[0] <= ext[1] ? 0 : 1);
    // lado aberto: longe da parede (ou virado para o meio do ambiente)
    const frenteMax = (mn[k] - L.min[k]) < (L.max[k] - mx[k]) ? true : (mn[k] - L.min[k]) > (L.max[k] - mx[k]) ? false : (mn[k] + mx[k]) / 2 < (L.min[k] + L.max[k]) / 2;
    const o = 1 - k; const areaFace = Math.max(ext[o], 1) * Math.max(mx[2] - mn[2], 1);
    for (const f of filhos) {
      const d = [0, 1, 2].map(j => f.caixa.mx[j] - f.caixa.mn[j]);
      if (d[k] > 60 || d[k] > Math.min(d[o], d[2])) continue;           // não é chapa virada para a frente
      const naFrente = frenteMax ? mx[k] - f.caixa.mx[k] <= 45 : f.caixa.mn[k] - mn[k] <= 45;
      if (!naFrente || (mx[k] - mn[k]) < 150) continue;                   // módulo sem profundidade: é painel
      if (d[o] * d[2] < 0.04 * areaFace || d[o] < 150 || d[2] < 100) continue; // tira travessa, testeira fina
      f.grupo = "frente";
    }
  }
}

export function criarVisualizador(el, amb, op) {
  const { THREE, OrbitControls } = op;
  const { P, porI } = prepararPecas(amb);
  const larg = () => el.clientWidth || 600, alt = () => el.clientHeight || 400;

  const ren = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: !!op.capturar });
  ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  ren.setSize(larg(), alt());
  ren.localClippingEnabled = true;
  if (THREE.sRGBEncoding) ren.outputEncoding = THREE.sRGBEncoding;
  el.style.position = el.style.position || "relative";
  el.appendChild(ren.domElement);
  ren.domElement.style.display = "block"; ren.domElement.style.touchAction = "none";
  const camadaRotulos = document.createElement("div");
  camadaRotulos.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;font:600 12px/1.2 system-ui,sans-serif";
  el.appendChild(camadaRotulos);

  const cena = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(45, larg() / alt(), 20, 60000);
  cam.up.set(0, 0, 1);
  const ctl = new OrbitControls(cam, ren.domElement);
  ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.screenSpacePanning = true;
  ctl.maxPolarAngle = Math.PI * 0.98;

  const kLuz = Number(THREE.REVISION) >= 155 ? Math.PI : 1; // three novo usa unidades físicas de luz
  cena.add(new THREE.HemisphereLight(0xffffff, 0xa89f92, 0.75 * kLuz));
  const sol = new THREE.DirectionalLight(0xffffff, 0.5 * kLuz); cena.add(sol);
  const sol2 = new THREE.DirectionalLight(0xffffff, 0.25 * kLuz); cena.add(sol2);

  // ---------- paredes e piso ----------
  const L = amb.limites;
  const centro = new THREE.Vector3((L.min[0] + L.max[0]) / 2, (L.min[1] + L.max[1]) / 2, 0);
  const grupoParede = new THREE.Group(); cena.add(grupoParede);
  const matParede = new THREE.MeshLambertMaterial({ color: 0xe4e1db, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 12 } /* atrás do que está encostado nela (porta de correr fica a 3 mm) */);
  const matPiso = new THREE.MeshLambertMaterial({ color: 0xd8d3cb, side: THREE.DoubleSide });
  const linhaParede = new THREE.LineBasicMaterial({ color: 0x9a948b });
  const bordas = []; // contorno da parede some junto com ela quando a câmera está do lado de fora
  const doPiso = (pts) => {
    // piso gravado deslocado: tem o tamanho exato do ambiente mas outro ponto base → volta para baixo do ambiente
    const mn = [0, 1].map(k => Math.min(...pts.map(q => q[k]))), mx = [0, 1].map(k => Math.max(...pts.map(q => q[k])));
    const mesmo = [0, 1].every(k => Math.abs((mx[k] - mn[k]) - (L.max[k] - L.min[k])) < 20);
    return mesmo ? pts.map(q => [q[0] + L.min[0] - mn[0], q[1] + L.min[1] - mn[1], q[2]]) : pts;
  };
  for (const f0 of amb.faces) {
    if (f0.tipo === "teto") continue;
    const f = f0.tipo === "piso" ? { ...f0, pts: doPiso(f0.pts) } : f0;
    const n = new THREE.Vector3(...f.n);
    if (f.tipo === "parede") {
      // só a face que olha para dentro do ambiente: vista de fora ela some sozinha (corte automático, como no Promob)
      const p0 = new THREE.Vector3(...f.pts[0]);
      if (n.dot(centro.clone().setZ(p0.z).sub(p0)) <= 0) continue;
    }
    const pos = [];
    for (let k = 1; k + 1 < f.pts.length; k++) pos.push(...f.pts[0], ...f.pts[k], ...f.pts[k + 1]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    // garante a frente para o lado da normal
    g.computeVertexNormals();
    const nn = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0);
    if (nn.dot(n) < 0) { const a = g.attributes.position.array; for (let k = 0; k < a.length; k += 9) for (let j = 0; j < 3; j++) { const t = a[k + 3 + j]; a[k + 3 + j] = a[k + 6 + j]; a[k + 6 + j] = t; } g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, f.tipo === "piso" ? matPiso : matParede);
    m.userData.superficie = f.tipo;
    grupoParede.add(m);
    const borda = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(f.pts.map(q => new THREE.Vector3(...q))), linhaParede);
    grupoParede.add(borda);
    if (f.tipo === "parede") bordas.push({ borda, n, p: new THREE.Vector3(...f.pts[0]) });
  }

  // ---------- peças ----------
  const malhas = [];
  const orientar = (o, p) => { const [a, b, c] = p.eixos || (p.eixos = eixosPeca(p));
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...a), new THREE.Vector3(...b), new THREE.Vector3(...c))); };
  const grupos = {}; for (const k of Object.keys(GRUPOS)) { grupos[k] = new THREE.Group(); cena.add(grupos[k]); }
  const geoBox = new THREE.BoxGeometry(1, 1, 1);
  const geoArestas = new THREE.EdgesGeometry(geoBox);
  const matContorno = new THREE.LineBasicMaterial({ color: 0x6b7178, transparent: true, opacity: 0.35 });
  const mats = {};
  const material = (grupo, chapa) => {
    const k = grupo + (chapa ? "c" : "v");
    if (!mats[k]) {
      const cor = GRUPOS[grupo].cor;
      mats[k] = grupo === "eletrica" ? new THREE.MeshLambertMaterial({ color: cor, emissive: 0x553300 })
        : grupo === "ferragem" || !chapa || grupo === "abertura" || grupo === "teto"
        ? new THREE.MeshLambertMaterial({ color: cor, transparent: true, opacity: grupo === "abertura" || grupo === "teto" ? 0.3 : chapa ? 0.55 : 0.07, depthWrite: false })
        : new THREE.MeshLambertMaterial({ color: cor, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      mats[k + "a"] = new THREE.LineBasicMaterial({ color: grupo === "frente" ? 0x5b3f26 : grupo === "ferragem" ? 0x4a4f55 : 0x6f675c, transparent: !chapa, opacity: chapa ? 1 : 0.55 });
    }
    return [mats[k], mats[k + "a"]];
  };
  const matsAcab = {};
  const materialAcab = (nome, chapa) => {
    const k = nome + (chapa ? "|c" : "|v");
    if (!matsAcab[k]) {
      const c = corAcabamento(nome);
      matsAcab[k] = c.vidro ? new THREE.MeshPhongMaterial({ color: c.cor, transparent: true, opacity: c.vidro, depthWrite: false, shininess: 90, specular: 0x666666 })
        : chapa ? new THREE.MeshLambertMaterial({ color: c.cor, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        : new THREE.MeshLambertMaterial({ color: c.cor, transparent: true, opacity: 0.12, depthWrite: false });
      const esc = new THREE.Color(c.cor).multiplyScalar(0.55);
      matsAcab[k + "a"] = new THREE.LineBasicMaterial({ color: esc, transparent: !chapa, opacity: chapa ? 1 : 0.55 });
    }
    return [matsAcab[k], matsAcab[k + "a"]];
  };
  const porAcab = new Map();
  for (const p of P) {
    if (!p.desenhar) continue;
    const t = tam(p);
    const usaAcab = p.acab && !["eletrica", "abertura", "teto", "ferragem"].includes(p.grupo);
    if (usaAcab) porAcab.set(p.acab, (porAcab.get(p.acab) || 0) + 1);
    const [mat, matA] = p.obra ? [p.obra === "piso" ? matPiso : matParede, linhaParede] : usaAcab ? materialAcab(p.acab, p.chapa || (p.grupo === "frente" && Math.min(...t) <= 200) || /vidro|espelho|reflecta/i.test(p.acab)) : material(p.grupo, p.chapa);
    const obj = new THREE.Group();
    const m = new THREE.Mesh(geoBox, mat);
    const a = new THREE.LineSegments(geoArestas, p.contorno ? matContorno : matA);
    if (p.contorno) m.visible = false;
    for (const o of [m, a]) {
      o.scale.set(Math.max(t[0], 0.5), Math.max(t[1], 0.5), Math.max(t[2], 0.5));
      o.position.set((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2);
      obj.add(o);
    }
    obj.position.set(...p.pos); orientar(obj, p);
    m.userData.peca = p.i; m.userData.mat = mat; a.userData.mat = p.contorno ? matContorno : matA; p.obj = obj; p.malha = m; p.arestas = a;
    grupos[p.grupo].add(obj); malhas.push(m);
    obj.visible = !p.fora;
  }

  // ---------- destaque, cotas e trena ----------
  const destaque = new THREE.Group(); cena.add(destaque);
  const matDest = new THREE.LineBasicMaterial({ color: 0xff3b1f, depthTest: false });
  const matCota = new THREE.LineBasicMaterial({ color: 0x0b5cff, depthTest: false });
  const matTrena = new THREE.LineBasicMaterial({ color: 0xff3b1f, depthTest: false });
  const rotulos = []; // {pos:Vector3, el}
  const rotulo = (txt, pos, cor) => {
    const d = document.createElement("div");
    d.textContent = txt;
    d.style.cssText = `position:absolute;transform:translate(-50%,-50%);padding:3px 7px;border-radius:6px;white-space:nowrap;background:${cor};color:#fff;box-shadow:0 1px 3px #0004`;
    camadaRotulos.appendChild(d); const r = { pos: pos.clone(), el: d }; rotulos.push(r); return r;
  };
  const linha = (a, b, mat, grupo) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat); l.renderOrder = 10; grupo.add(l); return l; };
  const limparGrupo = (g, tipo) => {
    for (const o of [...g.children]) { g.remove(o); o.geometry?.dispose(); }
    for (let k = rotulos.length - 1; k >= 0; k--) if (rotulos[k].tipo === tipo) { rotulos[k].el.remove(); rotulos.splice(k, 1); }
  };

  let sel = null;
  const ehDescendente = (i, j) => { let q = porI.get(i); while (q && q.pai != null) { if (q.pai === j) return true; q = porI.get(q.pai); } return false; };
  const pecaInfo = (p) => {
    const b = p.caixa, t = tam(p);
    const raiz = porI.get(p.raiz);
    const caminho = []; let q = p; while (q) { caminho.unshift(q); q = q.pai != null ? porI.get(q.pai) : null; }
    return {
      i: p.i, nome: p.rotulo, original: p.nome, codigo: p.codigo, grupo: p.grupo ? GRUPOS[p.grupo].nome : "Conjunto", camada: p.camada,
      largura: t[0], altura: t[2], profundidade: t[1],
      doChao: b.mn[2], topo: b.mx[2], abre: p.abre || "",
      modulo: raiz ? { i: raiz.i, nome: raiz.rotulo, codigo: raiz.codigo || raiz.nome } : null,
      caminho: caminho.map(c => ({ i: c.i, nome: c.rotulo })), temPai: p.pai != null, atributos: p.attrs || {},
      acabamento: p.acab || "", descricao: p.desc || "",
    };
  };
  let mostrandoFora = false;
  const fantasma = new THREE.MeshLambertMaterial({ color: 0xbdb8b0, transparent: true, opacity: 0.1, depthWrite: false });
  const fantasmaA = new THREE.LineBasicMaterial({ color: 0x9a948b, transparent: true, opacity: 0.25 });
  let acabDestaque = "";
  function isolar() {
    // com uma peça escolhida (ou um acabamento da legenda), o resto fica transparente para ela aparecer mesmo atrás das portas
    for (const p of P) if (p.malha) {
      const dela = (!sel || p.i === sel.i || ehDescendente(p.i, sel.i)) && (!acabDestaque || p.acab === acabDestaque);
      p.malha.material = dela ? p.malha.userData.mat : fantasma;
      p.arestas.material = dela ? p.arestas.userData.mat : fantasmaA;
    }
  }
  function selecionar(i, focar) {
    limparGrupo(destaque, "cota");
    sel = i == null ? null : porI.get(i);
    isolar();
    if (!sel) { op.aoSelecionar?.(null); return; }
    const b = sel.caixa;
    // contorno da caixa (de todo o conjunto quando é um módulo)
    const ob = new THREE.Group();
    const e = new THREE.LineSegments(geoArestas, matDest); const t = tam(sel);
    e.scale.set(Math.max(t[0], 1), Math.max(t[1], 1), Math.max(t[2], 1));
    e.position.set((sel.min[0] + sel.max[0]) / 2, (sel.min[1] + sel.max[1]) / 2, (sel.min[2] + sel.max[2]) / 2);
    e.renderOrder = 11; ob.add(e); ob.position.set(...sel.pos); orientar(ob, sel);
    destaque.add(ob);
    // cotas: largura e profundidade no pé da peça, altura na lateral
    const W = (x, y, z) => new THREE.Vector3(...noMundo(sel, x, y, z));
    const [x0, y0, z0] = sel.min, [x1, y1, z1] = sel.max, off = 60;
    const cotas = [
      [W(x0, y0 - off, z0), W(x1, y0 - off, z0), "L " + mm(x1 - x0)],
      [W(x1 + off, y0, z0), W(x1 + off, y0, z1), "A " + mm(z1 - z0)],
      [W(x1 + off, y0, z0), W(x1 + off, y1, z0), "P " + mm(y1 - y0)],
    ];
    for (const [a, bb, txt] of cotas) {
      if (a.distanceTo(bb) < 3) continue;
      linha(a, bb, matCota, destaque);
      const rr = rotulo(txt, a.clone().add(bb).multiplyScalar(0.5), "#0b5cff"); rr.tipo = "cota";
    }
    op.aoSelecionar?.(pecaInfo(sel));
    if (focar) enquadrar(b.mn, b.mx, 1.25);
  }

  // trena: dois cliques → distância; encaixa nos cantos das peças
  let medindo = false, ponto1 = null; const trena = new THREE.Group(); cena.add(trena);
  const marcaGeo = new THREE.SphereGeometry(9, 12, 8), marcaMat = new THREE.MeshBasicMaterial({ color: 0xff3b1f, depthTest: false });
  const medidas = [];
  function pontoNaTela(ev) {
    const rc = ren.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(v, cam);
    const alvos = malhas.filter(m => m.visible && m.parent.visible && m.parent.parent.visible).concat(grupoParede.visible ? grupoParede.children.filter(o => o.isMesh) : []);
    const hits = ray.intersectObjects(alvos, false);
    const hit = hits.find(h => h.object.material !== fantasma) || hits[0];
    if (!hit) return null;
    let ponto = hit.point.clone(), canto = false;
    const i = hit.object.userData.peca;
    if (i != null) {
      // canto mais próximo na tela (até 16 px) vira o ponto — medida exata de borda a borda
      const px = (q) => { const w = q.clone().project(cam); return [(w.x + 1) / 2 * rc.width, (1 - w.y) / 2 * rc.height]; };
      const [hx, hy] = [ev.clientX - rc.left, ev.clientY - rc.top];
      let melhor = 16;
      for (const q of porI.get(i).caixa.pts) { const v3 = new THREE.Vector3(...q); const [sx, sy] = px(v3); const d = Math.hypot(sx - hx, sy - hy); if (d < melhor) { melhor = d; ponto = v3; canto = true; } }
    }
    return { ponto, peca: i, canto };
  }
  let tirando = false; // modo "Tirar peças": cada toque tira da vista a peça tocada (porta, granito, prateleira…)
  function tirarPeca(alvo) {
    for (const p of P) if (p.obj && (p.i === alvo || ehDescendente(p.i, alvo))) { p.obj.visible = false; p.tirada = true; }
    if (sel) selecionar(null); desenhar(); const n = P.filter(p => p.tirada).length; op.aoTirar?.(n); return n;
  }
  function clicar(ev) {
    const h = pontoNaTela(ev);
    if (tirando && !medindo) { if (h && h.peca != null) tirarPeca(h.peca); return; }
    if (!medindo) {
      // 1º toque: a peça; tocar de novo na mesma peça sobe para o conjunto (componente → agregado → módulo)
      if (!h || h.peca == null) return selecionar(null);
      if (sel && (sel.i === h.peca || ehDescendente(h.peca, sel.i))) return sel.pai != null ? selecionar(sel.pai) : selecionar(null);
      return selecionar(h.peca);
    }
    if (!h) return;
    const mk = new THREE.Mesh(marcaGeo, marcaMat); mk.position.copy(h.ponto); mk.renderOrder = 12; trena.add(mk);
    if (!ponto1) { ponto1 = h.ponto; op.aoMedir?.({ etapa: 1, canto: h.canto }); return; }
    const a = ponto1, b = h.ponto; ponto1 = null;
    linha(a, b, matTrena, trena);
    const d = a.distanceTo(b), dz = Math.abs(b.z - a.z), dh = Math.hypot(b.x - a.x, b.y - a.y);
    const rr = rotulo(mm(d), a.clone().add(b).multiplyScalar(0.5), "#ff3b1f"); rr.tipo = "trena";
    const m = { total: Math.round(d), vertical: Math.round(dz), horizontal: Math.round(dh) };
    medidas.push(m); op.aoMedir?.({ etapa: 2, ...m, lista: medidas.slice() });
  }
  // clique sem arrastar (no celular, arrastar gira a câmera)
  let ini = null;
  ren.domElement.addEventListener("pointerdown", e => { ini = [e.clientX, e.clientY, Date.now()]; });
  ren.domElement.addEventListener("pointerup", e => { if (ini && Math.hypot(e.clientX - ini[0], e.clientY - ini[1]) < 6 && Date.now() - ini[2] < 600) clicar(e); ini = null; });

  // ---------- câmera ----------
  function enquadrar(mn, mx, folga = 1.1, dir) {
    const c = new THREE.Vector3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
    const raio = Math.max(200, new THREE.Vector3(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]).length() / 2);
    const d = (raio * folga) / Math.sin((cam.fov * Math.PI) / 360);
    const v = (dir || cam.position.clone().sub(ctl.target)).clone().normalize();
    ctl.target.copy(c); cam.position.copy(c.clone().add(v.multiplyScalar(d)));
    cam.near = Math.max(5, d / 200); cam.far = d * 20; cam.updateProjectionMatrix(); ctl.update();
  }
  const visiveis = () => P.filter(p => p.desenhar && !p.fora);
  const caixaTudo = () => {
    const ps = visiveis(); if (!ps.length) return [L.min, L.max];
    const mn = [0, 1, 2].map(k => Math.min(...ps.map(p => p.caixa.mn[k]), L.min[k]));
    const mx = [0, 1, 2].map(k => Math.max(...ps.map(p => p.caixa.mx[k]), L.max[k]));
    return [mn, mx];
  };
  function vista(nome) {
    const [mn, mx] = sel ? [sel.caixa.mn, sel.caixa.mx] : caixaTudo();
    if (nome === "planta") return enquadrar(mn, mx, 1.0, new THREE.Vector3(0, -0.001, 1));
    if (nome === "frente") {
      // de frente para o módulo selecionado (ou para o maior móvel do ambiente)
      const alvo = sel ? porI.get(sel.raiz) : visiveis().filter(p => p.grupo !== "abertura").map(p => porI.get(p.raiz)).sort((a, b) => vol(b) - vol(a))[0];
      // olha para a frente do módulo: -Y local (no plano do chão)
      const ey = alvo ? eixosPeca(alvo)[1] : [0, 1, 0]; const h = Math.hypot(ey[0], ey[1]) || 1;
      return enquadrar(mn, mx, 1.05, new THREE.Vector3(-ey[0] / h, -ey[1] / h, 0.08));
    }
    if (nome === "promob" && amb.camera) {
      ctl.target.set(...amb.camera.alvo); cam.position.set(...amb.camera.olho); cam.updateProjectionMatrix(); ctl.update(); return;
    }
    return enquadrar(mn, mx, 1.0, new THREE.Vector3(0.55, -1, 0.75));
  }

  // ---------- desenho ----------
  let vivo = true, pedido = 0;
  const v3 = new THREE.Vector3();
  function desenhar() {
    sol.position.copy(cam.position).add(new THREE.Vector3(800, -400, 1500));
    sol2.position.set(centro.x - 3000, centro.y + 3000, 2000);
    for (const b of bordas) b.borda.visible = b.n.dot(v3.copy(cam.position).sub(b.p)) > 0;
    for (const p of P) if (p.malha && p.obra === "parede") {
      const k = p.eixoFino, m = (p.caixa.mn[k] + p.caixa.mx[k]) / 2, eixo = k ? "y" : "x";
      p.malha.visible = p.arestas.visible = (cam.position[eixo] - m) * (centro[eixo] - m) >= 0;
    }
    ren.render(cena, cam);
    const w = larg(), h = alt();
    for (const r of rotulos) {
      v3.copy(r.pos).project(cam);
      const fora = v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05;
      r.el.style.display = fora ? "none" : "block";
      r.el.style.left = ((v3.x + 1) / 2) * w + "px"; r.el.style.top = ((1 - v3.y) / 2) * h + "px";
    }
  }
  function laco() { if (!vivo) return; pedido = requestAnimationFrame(laco); ctl.update(); desenhar(); }
  const ro = new ResizeObserver(() => { ren.setSize(larg(), alt()); cam.aspect = larg() / alt(); cam.updateProjectionMatrix(); desenhar(); });
  ro.observe(el);

  grupos.teto.visible = false;
  vista(op.vistaInicial || "3d");
  if (!op.parado) laco(); else desenhar();

  return {
    pecas: P, info: (i) => pecaInfo(porI.get(i)),
    acabamentos: () => [...porAcab].sort((a, b) => b[1] - a[1]).map(([nome, n]) => { const c = corAcabamento(nome); return { nome, n, cor: "#" + c.cor.toString(16).padStart(6, "0"), vidro: !!c.vidro, semCadastro: !!c.semCadastro }; }),
    destacarAcabamento(nome) { acabDestaque = nome || ""; isolar(); desenhar(); },
    modulos: () => {
      const vistos = new Map();
      for (const p of P) if (p.desenhar) { const r = porI.get(p.raiz); if (!vistos.has(r.i)) vistos.set(r.i, r); }
      return [...vistos.values()].map(r => ({ i: r.i, nome: r.rotulo, codigo: r.codigo || r.nome, fora: r.fora, abertura: /abertura/i.test(r.camada || ""),
        largura: tam(r)[0], altura: tam(r)[2], profundidade: tam(r)[1], pecas: P.filter(p => p.raiz === r.i && p.desenhar).length }));
    },
    vista, selecionar: (i) => selecionar(i, true),
    // tirar a peça escolhida (porta, frente, gaveta) para ver dentro — e recolocar todas
    tirar(i) { const alvo = i ?? sel?.i; if (alvo == null) return 0; return tirarPeca(alvo); },
    tirarModo(sim) { tirando = sim; if (sim) { medindo = false; ponto1 = null; } ren.domElement.style.cursor = sim ? "pointer" : ""; },
    recolocar() { for (const p of P) if (p.tirada) { p.tirada = false; if (p.obj) p.obj.visible = !p.fora || mostrandoFora; } desenhar(); op.aoTirar?.(0); },
    subir: () => { if (sel && sel.pai != null) selecionar(sel.pai, false); },
    mostrar(grupo, sim) { if (grupo === "paredes") grupoParede.visible = sim; else if (grupo === "fora") { mostrandoFora = sim; for (const p of P) if (p.obj && p.fora && !p.tirada) p.obj.visible = sim; } else if (grupos[grupo]) grupos[grupo].visible = sim; desenhar(); },
    medir(sim) { medindo = sim; ponto1 = null; if (sim) tirando = false; ren.domElement.style.cursor = sim ? "crosshair" : ""; },
    limparMedidas() { limparGrupo(trena, "trena"); medidas.length = 0; ponto1 = null; op.aoMedir?.({ etapa: 0, lista: [] }); },
    desenhar, camera: cam, controles: ctl, renderer: ren,
    destruir() { vivo = false; cancelAnimationFrame(pedido); ro.disconnect(); ctl.dispose(); ren.dispose(); ren.domElement.remove(); camadaRotulos.remove(); },
  };
}
