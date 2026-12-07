// Montagem · cancelar O.S. no Exact (PUT /ticket/assemble/{os} { status: ASSEMBLE_CANCELLED, cancellationReason }).
//
// Criada em 07/12 para as O.S. paradas em "aguardando peça" há mais de 4 meses, que a gestão decidiu
// cancelar. O código da montagem não tinha caminho para cancelar o TICKET — só o evento do montador.
//
// Cancelar não tem volta, então:
//   · só cancela O.S. que esteja HOJE, no Exact, na situação informada em `de` (padrão: aguardando peça);
//   · lê antes, escreve, lê depois e confirma — se o Exact não mudou, devolve erro em vez de dizer que foi;
//   · `teste: true` só lê e informa o que faria;
//   · trabalha em lote pequeno (`oss`), uma por vez, e para no primeiro erro inesperado.
// Quem autoriza é o x-exact-segredo mais o _mt_exact_liberado de cada O.S.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

// a O.S. sozinha devolve o status como número — a mesma régua da tela do Exact
const ETAPA: Record<number, string> = {
  1: "ASSEMBLE_PENDING_SCHEDULE", 2: "ASSEMBLE_PENDING", 3: "ASSEMBLE_WAITING_ANALYSIS", 4: "ASSEMBLE_REJECTED",
  5: "ASSEMBLE_TECHNICAL_ASSISTANCE", 6: "ASSEMBLE_WAITING_PARTS", 7: "ASSEMBLE_APPROVED",
  8: "ASSEMBLE_PAYMENT_APPROVED", 9: "ASSEMBLE_FINALIZED", 10: "ASSEMBLE_CANCELLED",
};
const nome = (s: any): string =>
  s === null || s === undefined || s === "" ? "" : /^\d+$/.test(String(s)) ? (ETAPA[Number(s)] || "etapa " + s) : String(s);

async function exact(token: string, metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(API + rota, {
    method: metodo,
    headers: { Authorization: "Bearer " + token, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let d: any = null; try { d = JSON.parse(txt); } catch { d = txt; }
  if (!r.ok) throw new Error(`${metodo} ${rota} → ${r.status} ${typeof d === "string" ? d.slice(0, 200) : JSON.stringify(d).slice(0, 200)}`);
  return d && typeof d === "object" && !Array.isArray(d) && "data" in d ? d.data : d;
}

async function ler(token: string, os: number) {
  const t = await exact(token, "GET", `/ticket/assemble/${os}`);
  return { status: nome(t?.status), venda: t?.saleId ?? null, pecas: Array.isArray(t?.PartsRequest) ? t.PartsRequest.length : 0 };
}

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);

  const b: any = await req.json().catch(() => ({}));
  const lista: number[] = (Array.isArray(b.oss) ? b.oss : [b.os]).map(Number).filter((n: number) => n > 0).slice(0, 25);
  const motivo = String(b.motivo || "").trim();
  const de = String(b.de || "ASSEMBLE_WAITING_PARTS");
  const teste = b.teste === true;
  if (!lista.length) return json({ erro: "informe a O.S." }, 400);
  if (!teste && motivo.length < 10) return json({ erro: "informe o motivo do cancelamento (vai para a ficha do cliente)" }, 400);

  const feitos: any[] = []; const erros: any[] = [];
  for (const os of lista) {
    try {
      const { data: lib } = await sb.rpc("_mt_exact_liberado", { p_os: os });
      if (!lib) throw new Error("envio ao Exact desligado para esta O.S.");
      const antes = await ler(token, os);
      if (antes.status === "ASSEMBLE_CANCELLED") { feitos.push({ os, ja: true, status: antes.status }); continue; }
      if (antes.status !== de) throw new Error(`no Exact está em ${antes.status}, não em ${de} — não cancelei`);
      if (teste) { feitos.push({ os, cancelaria: true, status: antes.status, pecasPedidas: antes.pecas, venda: antes.venda }); continue; }

      await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_CANCELLED", cancellationReason: motivo });
      const depois = await ler(token, os);
      if (depois.status !== "ASSEMBLE_CANCELLED") throw new Error(`o Exact respondeu, mas a O.S. ficou em ${depois.status}`);

      await sb.from("mt_os").update({ status: "ASSEMBLE_CANCELLED", saiu_em: new Date().toISOString() }).eq("id", os);
      feitos.push({ os, status: depois.status, de: antes.status, pecasPedidas: antes.pecas, venda: antes.venda });
    } catch (x: any) { erros.push({ os, erro: String(x.message || x).slice(0, 400) }); }
  }
  await sb.from("exact_log").insert({ tipo: "mt-cancelar", ok: !erros.length, detalhe: JSON.stringify({ teste, de, motivo, feitos, erros }).slice(0, 2000) });
  return json({ ok: !erros.length, teste, feitos, erros });
});
