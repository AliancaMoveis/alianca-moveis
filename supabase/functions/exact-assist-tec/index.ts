// exact-assist-tec — vincula o número da Assistência Técnica do Tático na O.S. de assistência do Exact,
// exatamente como o botão do próprio Exact faz (tela do ticket em "Assistência técnica", passo 5):
//   1) GET /tickets/assist-products?idAssistTec=N   → peças do pedido no Tático (vazio = número não existe)
//   2) PUT /ticket/assemble/{os} { status: ASSEMBLE_WAITING_PARTS, idAssistTec: N, products.create: [Item Assistência - <peça>] }
//   3) POST /comments "Motivo do reagendamento: …"
// Ações: "consultar" (só o passo 1, para conferir as peças antes) e "vincular" (1 + 2 + 3).
// Só age em O.S. que está em ASSEMBLE_TECHNICAL_ASSISTANCE e ainda sem número.
// Cabeçalho: x-exact-segredo (exact_config.segredo). Chave do Exact: segredo EXACT_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://api-alianca.codr.software/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

async function exact(token: string, metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(API + rota, { method: metodo, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error((d && (d.message || d.error)) || `Exact respondeu ${r.status}`);
  return d;
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN"); if (!token) return json({ erro: "EXACT_TOKEN ausente" });
  const b: any = await req.json().catch(() => ({}));
  const os = Number(b.os), num = Number(String(b.idAssistTec ?? "").replace(/\D+/g, ""));
  if (!os || !num) return json({ erro: "Informe a O.S. e o número da assistência técnica" });
  try {
    const t = await exact(token, "GET", `/ticket/assemble/${os}`);
    const fr = t?.data?.fieldReport ?? t?.data ?? t?.fieldReport ?? t;
    // o detalhe do ticket nem sempre traz a coluna como texto: na falta, vale o espelho do 360 (quadro lido a cada 30 min)
    let st = typeof fr?.status === "string" ? fr.status : null;
    if (!st) st = (await sb.from("mt_os").select("status").eq("id", os).maybeSingle()).data?.status ?? null;
    if (st !== "ASSEMBLE_TECHNICAL_ASSISTANCE") return json({ erro: `A O.S. ${os} não está em Assistência técnica no Exact (está em ${st || "?"}).`, status: st, chaves: Object.keys(t || {}).slice(0, 15), chavesFr: Object.keys(fr || {}).slice(0, 40) });
    if (fr?.idAssistTec) return json({ erro: `A O.S. ${os} já tem o número ${fr.idAssistTec} no Exact.`, idAssistTec: fr.idAssistTec });
    const pecas: any[] = await exact(token, "GET", `/tickets/assist-products?idAssistTec=${num}`);
    if (!Array.isArray(pecas) || !pecas.length) return json({ erro: "Nenhuma informação encontrada no Tático para a Assistência Técnica " + num + "." });
    const resumo = { cliente: pecas[0]?.client?.name ?? null, clienteId: pecas[0]?.client?.id ?? null, descricao: pecas[0]?.Descri ?? null,
      pecas: pecas.map(p => ({ nome: p.Nome, ref: p.Ref })), clienteOS: fr?.client?.name ?? null, statusExact: fr?.status ?? null };
    if (b.acao !== "vincular") return json({ ok: true, consulta: true, ...resumo });
    await exact(token, "PUT", `/ticket/assemble/${os}`, {
      status: "ASSEMBLE_WAITING_PARTS", idAssistTec: num,
      products: { create: pecas.map(p => ({ product: { create: { description: `Item Assistência - ${p.Nome}`, seniority: { connect: { id: 3 } }, assemblyTime: 2, type: "FINAL_PRODUCT" } }, value: 0, quantity: 1 })) },
    });
    let comentario = true;
    try { await exact(token, "POST", "/comments", { content: `Motivo do reagendamento: ${String(b.motivo || "").trim()}${b.por ? " (pelo 360 · " + b.por + ")" : " (pelo 360)"}`, fieldReportId: os }); } catch { comentario = false; }
    // espelho do 360 já muda na hora (o quadro confirma na próxima leitura)
    await sb.from("mt_os").update({ status: "ASSEMBLE_WAITING_PARTS", assist_tec: num }).eq("id", os);
    return json({ ok: true, vinculado: true, comentario, ...resumo });
  } catch (e) { return json({ erro: String((e as Error).message || e) }); }
});
