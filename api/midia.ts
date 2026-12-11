// ALIANÇA 360 — mídia do Orquestrador: gerar imagem, vídeo e narração (Runway) e conferir o que está gerando.
// Quem chama: o app com o login (Lucas, Gestão, proprietário — conferido no banco) ou a rotina (x-orq-segredo).
import { gerarNarracao, gerarVideo, runwayOk, verificar, type CtxM } from "./_midia.js";
import { comporArte } from "./_arte.js";

// Runway (vídeo/voz gerados por IA) só se for ligado de propósito: ORQ_RUNWAY=1 no Vercel (gasta créditos do Runway)
const comRunway = () => runwayOk() && process.env.ORQ_RUNWAY === "1";

export const config = { maxDuration: 120 };

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  const seg = String(req.headers["x-orq-segredo"] || "");
  const rotina = !!seg && !!process.env.ORQ_SEGREDO && seg === process.env.ORQ_SEGREDO;
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (req.method === "GET" && String(req.query?.acao || "status") === "status") return res.status(200).json({ runway: comRunway(), arte: true });
  if (!rotina && !token) return res.status(401).json({ erro: "Entre no sistema." });
  const c: CtxM = { token: rotina ? "" : token, seg: rotina ? seg : null };
  let b: any = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};
  const acao = String((req.query && req.query.acao) || b.acao || "status");
  try {
    if (acao === "status") return res.status(200).json({ runway: comRunway(), arte: true });
    if (acao === "verificar") return res.status(200).json({ itens: comRunway() ? await verificar(c) : [] });
    if (acao === "gerar_imagem") return res.status(200).json(await comporArte(c, { pedido: b.prompt || b.pedido, formato: b.formato, usar_logo: b.usar_logo, referencias: b.referencias, tarefa_id: b.tarefa_id || null }));
    if (acao === "gerar_video" && !comRunway()) return res.status(400).json({ erro: "Vídeo gerado por IA está desligado (sem Runway)." });
    if (acao === "gerar_narracao" && !comRunway()) return res.status(400).json({ erro: "Narração por IA está desligada (sem Runway)." });
    if (acao === "gerar_video") return res.status(200).json(await gerarVideo(c, b));
    if (acao === "gerar_narracao") return res.status(200).json(await gerarNarracao(c, b));
    return res.status(400).json({ erro: "Ação inválida" });
  } catch (e: any) {
    const m = String(e.message || "Falha");
    return res.status(/acesso/i.test(m) ? 403 : 400).json({ erro: m });
  }
}
