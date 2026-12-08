// ALIANÇA 360 — Ficha técnica do produto pela IA (pós-venda rápido).
// A IA pesquisa na internet (ferramenta de busca do Claude) as medidas, a cor, a descrição e a foto do produto
// pelo nome do cadastro (ex.: "ROUPEIRO 04 PTS ALBATROZ MOVEIS VIVACCE"). O resultado volta como SUGESTÃO:
// uma pessoa do setor confere e valida — só a ficha validada vale "para sempre" (tabela produto_ficha).
// A chave fica só no Vercel (ANTHROPIC_API_KEY). Quem pode usar é decidido pelo banco (pode_pvr), com o login da pessoa.

export const config = { maxDuration: 120 };

const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://byunwadtkvgwqnlxhpcn.supabase.co";
const SUPA_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_ONP-uDLUTJruInBWEfaabA_2kn_OQrc";
// o mais barato que faz busca na internet; troque pela variável FICHA_MODELO no Vercel se precisar
const MODELO = process.env.FICHA_MODELO || "claude-haiku-5-5";

async function rpc(token: string, fn: string, args: any) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SUPA_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error((d && d.message) || "erro no banco");
  return d;
}

const SISTEMA = `Você pesquisa fichas técnicas de móveis vendidos por uma loja no Brasil (Aliança Móveis, Curitiba).
Recebe o nome do produto como está no cadastro da loja (abreviado, em caixa alta: "ROUPEIRO" = guarda-roupa, "PTS" = portas, "GAV" = gavetas, "C/" = com, "S/" = sem).
Use a busca na internet para achar o produto exato no site do fabricante ou de lojas (Mobly, Madeira Madeira, Casas Bahia, Magazine Luiza etc.).
Responda SOMENTE com um JSON, sem texto antes ou depois, neste formato:
{"encontrado": true|false, "nome_comercial": "", "descricao": "até 300 caracteres: tipo do móvel, portas, gavetas, espelho, material", "altura": número em cm ou null, "largura": número em cm ou null, "profundidade": número em cm ou null, "peso": número em kg ou null, "cor": "cor/acabamento que bate com o cadastro", "foto_url": "link DIRETO de imagem (.jpg/.png/.webp) do produto, ou vazio", "fonte_url": "página onde achou as medidas", "fontes": ["outras páginas"], "confianca": "alta|media|baixa", "observacao": "diferenças entre fontes ou dúvidas"}
Regras: nunca invente medida — se não achar, use null. Medidas sempre em centímetros.
Quando as fontes divergirem, use o valor em que a MAIORIA das fontes concorda (o site do fabricante às vezes traz medida de embalagem ou erro de digitação), marque "confianca":"baixa" e explique a divergência em "observacao" começando com "DIVERGÊNCIA:" (ex.: "DIVERGÊNCIA: profundidade 47 cm em 7 lojas, 70 cm no fabricante").
"fonte_url" deve ser uma página do MESMO modelo e cor (não de outro modelo parecido).`;

async function fotoDasPaginas(urls: string[]): Promise<string> {
  const lista = [...new Set(urls.filter(u => /^https?:\/\//.test(u)))]
    // loja/fabricante com página do produto primeiro; listas e categorias por último
    .sort((a, b) => Number(/\/(produtos|c|categoria)\/?$/.test(a)) - Number(/\/(produtos|c|categoria)\/?$/.test(b))).slice(0, 4);
  for (const u of lista) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(u, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; Alianca360/1.0)", Accept: "text/html" } });
      clearTimeout(t);
      if (!r.ok) continue;
      const html = (await r.text()).slice(0, 400000);
      const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
      if (m && m[1]) { const img = new URL(m[1].replace(/&amp;/g, "&"), u).toString(); if (/^https:\/\//.test(img)) return img; }
    } catch { /* página não abriu: tenta a próxima */ }
  }
  return "";
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido" });
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ erro: "Entre no sistema." });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ erro: "A chave da API do Claude não está configurada no Vercel (ANTHROPIC_API_KEY)." });
  let b: any = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  const codigo = String((b && b.codigo) || "").trim();
  if (!codigo) return res.status(400).json({ erro: "Informe o código do produto." });

  try {
    const p = await rpc(token, "produto_para_ia", { p_codigo: codigo });
    if (!p) return res.status(403).json({ erro: "Sem acesso, ou produto não encontrado no cadastro." });
    const pergunta = `Produto do cadastro:\n- Nome: ${p.nome}\n- Fabricante: ${p.fabricante || "não informado"}\n- Cor no cadastro: ${p.cor || "não informada"}\n- Código interno: ${p.codigo}`
      + (p.tamanho ? `\n- Tamanho no cadastro: ${p.tamanho}` : "") + (p.altura ? `\n- Medidas no cadastro (A×L×P): ${p.altura}×${p.largura}×${p.profundidade} cm` : "");
    // a busca roda no servidor da Anthropic; se a resposta vier pausada (pause_turn), continua de onde parou
    const msgs: any[] = [{ role: "user", content: pergunta }];
    let j: any = {}; const uso: any[] = [];
    for (let volta = 0; volta < 4; volta++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": String(process.env.ANTHROPIC_API_KEY), "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: MODELO, max_tokens: 3000, system: SISTEMA,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5, user_location: { type: "approximate", country: "BR" } }],
          messages: msgs }),
      });
      j = await r.json().catch(() => ({}));
      if (!r.ok) return res.status(502).json({ erro: (j && j.error && j.error.message) || "Erro ao falar com o Claude" });
      uso.push(j.usage);
      if (j.stop_reason !== "pause_turn") break;
      msgs.push({ role: "assistant", content: j.content });
    }
    j.usage = uso;
    const texto = (j.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
    const m = texto.match(/\{[\s\S]*\}/);
    let ficha: any = null; try { ficha = m ? JSON.parse(m[0]) : null; } catch { ficha = null; }
    if (!ficha) return res.status(200).json({ ok: false, erro: "A IA não devolveu uma ficha legível. Tente de novo.", texto: texto.slice(0, 800),
      parada: j.stop_reason, blocos: (j.content || []).map((c: any) => c.type + (c.type === "web_search_tool_result" && c.content && c.content.error_code ? ":" + c.content.error_code : "")), modelo: MODELO });
    const num = (v: any) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
    const sug = { nome: p.nome, descricao: String(ficha.descricao || ficha.nome_comercial || "").slice(0, 500), altura: num(ficha.altura), largura: num(ficha.largura),
      profundidade: num(ficha.profundidade), peso: num(ficha.peso), cor: String(ficha.cor || p.cor || ""), foto_url: /^https?:\/\//.test(String(ficha.foto_url || "")) ? ficha.foto_url : "",
      fonte_url: /^https?:\/\//.test(String(ficha.fonte_url || "")) ? ficha.fonte_url : "", fontes: Array.isArray(ficha.fontes) ? ficha.fontes.slice(0, 6) : [],
      confianca: ficha.confianca || "", observacao: String(ficha.observacao || "").slice(0, 500), encontrado: !!ficha.encontrado };
    // sem link direto da foto: pega a imagem principal (og:image) das páginas de onde a IA tirou as medidas
    if (sug.encontrado && !sug.foto_url) sug.foto_url = await fotoDasPaginas([sug.fonte_url, ...sug.fontes]);
    if (sug.encontrado) await rpc(token, "produto_ficha_salvar", { p_codigo: codigo, p: { ...sug, modelo: MODELO, bruto: { ...ficha, uso: j.usage } }, p_validar: false });
    return res.status(200).json({ ok: true, sugestao: sug });
  } catch (e: any) {
    return res.status(502).json({ erro: String(e && e.message || e).slice(0, 300) });
  }
}
