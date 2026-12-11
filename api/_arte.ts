// Arte de anúncio montada pelo CLAUDE (sem gerador de imagem): o Claude vê as fotos reais e o logo da galeria e devolve
// o layout da peça em SVG, usando as fotos por referência (href="ref:ID"). O SVG fica salvo na galeria com status "gerando";
// o navegador de quem estiver com o 360 aberto transforma em PNG (Renderizador) e a peça fica "pronta".
import { assinar, rpcM, type CtxM } from "./_midia.js";

const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://byunwadtkvgwqnlxhpcn.supabase.co";
const MODELO = process.env.ORQ_ARTE_MODELO || process.env.ORQ_MODELO || "claude-sonnet-5-5";
const TAM: Record<string, [number, number]> = { feed: [1080, 1350], stories: [1080, 1920], quadrado: [1080, 1080], paisagem: [1920, 1080] };

async function salvarTexto(path: string, conteudo: string) {
  const r = await fetch(`${SUPA_URL}/functions/v1/orq-midia`, { method: "POST", headers: { "Content-Type": "application/json", "x-orq-segredo": String(process.env.ORQ_SEGREDO || "") }, body: JSON.stringify({ acao: "salvar_texto", path, conteudo, mime: "image/svg+xml" }) });
  const j: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || "Falha ao salvar a arte");
}

// limpa o SVG: nada de script, eventos, foreignObject ou link externo — só as referências ref:ID da galeria
export function limparSvg(s: string, idsOk: number[]) {
  const m = s.match(/<svg[\s\S]*<\/svg>/i); if (!m) throw new Error("O Claude não devolveu uma arte válida.");
  let svg = m[0]
    .replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/(xlink:)?href\s*=\s*("|')(?!ref:\d+\2|#)[^"']*\2/gi, "")
    .replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, "none");
  svg = svg.replace(/href\s*=\s*("|')ref:(\d+)\1/gi, (x, q, id) => (idsOk.includes(Number(id)) ? `href=${q}ref:${id}${q}` : ""));
  if (!/xmlns=/.test(svg)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return svg;
}

export async function comporArte(c: CtxM, a: { pedido: string; formato?: string; usar_logo?: boolean; referencias?: number[]; tarefa_id?: number | null; agente?: string; nome?: string }) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Chave do Claude não configurada.");
  const pedido = String(a.pedido || "").trim().slice(0, 3000); if (!pedido) throw new Error("Descreva a peça.");
  const fmt = TAM[a.formato || "feed"] ? (a.formato || "feed") : "feed"; const [W, H] = TAM[fmt];
  // referências: escolhidas + logo mais recente
  const lista = async (p: string) => (await rpcM(c, "orq_arquivos_lista", { p_pasta: p, p_n: 100 })) as any[];
  const todos = [...await lista("arquivos"), ...await lista("gerados"), ...await lista("logos")];
  const refs: any[] = [];
  (a.referencias || []).map(Number).forEach(id => { const f = todos.find(x => x.id === id && x.tipo === "imagem" && x.path && !String(x.mime || "").includes("svg")); if (f && !refs.includes(f)) refs.push(f); });
  if (a.usar_logo !== false) { const lg = todos.find(x => x.pasta === "logos" && x.tipo === "imagem" && x.path && x.status !== "reprovado"); if (lg && !refs.includes(lg)) refs.push(lg); }
  const usar = refs.slice(0, 5);
  const urls = await assinar(usar.map(f => f.path));
  const visao = usar.map((f, i) => [{ type: "text", text: `Imagem ref:${f.id} — ${f.pasta === "logos" ? "LOGO da Aliança" : "foto real (" + f.nome + ")"}` }, { type: "image", source: { type: "url", url: urls[i] } }]).flat();

  const sistema = `Você é o Designer da Aliança Móveis (loja de móveis em Curitiba, forte em planejados). Você cria a ARTE de um anúncio para Instagram/Facebook escrevendo um SVG.
Regras do SVG:
- Responda SOMENTE com o SVG, nada antes ou depois. <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">.
- Use as imagens fornecidas com <image href="ref:ID" x y width height preserveAspectRatio="xMidYMid slice"/> (ID exatamente como informado). Não use nenhuma outra imagem nem link externo. Pode usar clipPath, gradientes, retângulos, sombras simples (filter feDropShadow) e textos.
- Fonte: font-family="Inter, Arial, Helvetica, sans-serif". Texto em português do Brasil, curto e grande (título 70–110 px, apoio 36–48 px), legível no celular. Margem de segurança de 60 px; em stories deixe livres os 250 px de cima e de baixo.
- Composição de anúncio de loja: a foto real do produto em destaque (nunca distorça nem desenhe um móvel), título forte, 1 linha de apoio, selo/condição se o pedido trouxer, botão de chamada (ex.: "Chame no WhatsApp") e o logo pequeno num canto.
- Cores: puxe do logo quando houver; contraste alto (texto sobre faixa ou degradê escuro na foto).
- Nunca invente preço, prazo, desconto ou condição que não esteja no pedido. Sem emoji.`;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(110_000),
    headers: { "content-type": "application/json", "x-api-key": String(process.env.ANTHROPIC_API_KEY), "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODELO, max_tokens: 8000, system: sistema, messages: [{ role: "user", content: [...visao, { type: "text", text: `Formato: ${fmt} (${W}x${H}).\nPedido da peça:\n${pedido}` }] }] }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "Erro ao falar com o Claude");
  const texto = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
  const svg = limparSvg(texto, usar.map(f => f.id));

  const nome = (a.nome || pedido.split("\n")[0]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase() || "arte";
  const id = await rpcM(c, "orq_arquivo_salvar", { p: { pasta: "gerados", nome: `${nome}-${fmt}.png`, tipo: "imagem", origem: "ia", status: "gerando", prompt: pedido, modelo: "claude-arte", tarefa_id: a.tarefa_id || null, agente_id: a.agente || null } });
  const path = `gerados/${new Date().toISOString().slice(0, 7)}/${id}.svg`;
  await salvarTexto(path, svg);
  await rpcM(c, "orq_arquivo_salvar", { p: { id, fonte_path: path } });
  return { arquivo_id: id, formato: fmt, referencias: usar.map(f => "ref:" + f.id), obs: "Arte montada. Ela vira imagem (PNG) em instantes, quando o 360 estiver aberto." };
}
