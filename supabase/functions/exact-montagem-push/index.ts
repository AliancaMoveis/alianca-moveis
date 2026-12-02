// Montagem · 360 → Exact. Pelas mesmas rotas que a tela do Exact usa (lidas no front dele em 01/12/2026):
//   agendar    POST   /events/assemble        { description, start, end, assemblerId, fieldReportId, notes }
//   remarcar   PUT    /events/assemble/{id}   { start, end, assemblerId }
//   cancelar   DELETE /events/assemble/{id}   (+ PUT /ticket/assemble/{os} { status: ASSEMBLE_PENDING_SCHEDULE })
//   finalizar  PUT    /ticket/assemble/{os}   { status: ASSEMBLE_FINALIZED }   ← "montagem realizada pelo cliente"
// A Agenda de montagem e o Calendário do Exact leem os mesmos eventos (/events/assemble): gravando aqui,
// aparece nas duas telas e na O.S.
// Quem decide se pode escrever é o banco (_mt_exact_liberado): mt_exact_escrever ou a O.S. em mt_exact_teste_os.
// Corpo: { os }  → agenda   ·   { os, acao: "finalizar" } → finaliza.   Cabeçalho: x-exact-segredo.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const sumiu = (m: string) => /→ 404/.test(m) || /does not exist/i.test(m);
const diaLocal = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const mesmo = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) < 60e3;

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

/** Na O.S. sozinha (GET /ticket/assemble/{id}) o Exact devolve o status como o NÚMERO da etapa — a mesma
 *  régua da tela dele: 1 Pendente Agendamento … 9 Finalizados. Na listagem vem o nome. Aqui vira sempre o nome. */
const ETAPA_EXACT: Record<number, string> = {
  1: "ASSEMBLE_PENDING_SCHEDULE", 2: "ASSEMBLE_PENDING", 3: "ASSEMBLE_WAITING_ANALYSIS", 4: "ASSEMBLE_REJECTED",
  5: "ASSEMBLE_TECHNICAL_ASSISTANCE", 6: "ASSEMBLE_WAITING_PARTS", 7: "ASSEMBLE_APPROVED", 8: "ASSEMBLE_PAYMENT_APPROVED", 9: "ASSEMBLE_FINALIZED",
};
const nomeStatus = (s: any): string | undefined =>
  s === null || s === undefined || s === "" ? undefined : /^\d+$/.test(String(s)) ? (ETAPA_EXACT[Number(s)] || "etapa " + s) : String(s);

/** a O.S. como está no Exact agora: status e eventos de hoje em diante */
async function lerTicket(token: string, os: number) {
  const t = await exact(token, "GET", `/ticket/assemble/${os}`);
  const hoje = diaLocal(new Date().toISOString());
  const evs: any[] = t?.EventsAssemble || t?.eventsAssemble || t?.events || [];
  return { status: nomeStatus(t?.status), statusCru: t?.status, eventos: evs.filter((e: any) => e?.start && diaLocal(e.start) >= hoje)
    .map((e: any) => ({ id: e.id, dia: diaLocal(e.start), start: e.start, end: e.end, assemblerId: e.assemblerId })) };
}

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  const b: any = await req.json().catch(() => ({}));
  const os = Number(b.os);
  if (!(os > 0)) return json({ erro: "informe a O.S." }, 400);

  /* ───────── diagnóstico: só a FORMA da resposta do ticket (chaves e campos de status), sem dados de pessoas ───────── */
  if (b.acao === "forma") {
    const r = await fetch(API + `/ticket/assemble/${os}`, { headers: { Authorization: "Bearer " + token } });
    const d: any = await r.json().catch(() => null);
    const resumo = (o: any) => o && typeof o === "object" && !Array.isArray(o)
      ? { chaves: Object.keys(o).slice(0, 60), status: Object.fromEntries(Object.entries(o).filter(([k, v]) => /status/i.test(k) && (v === null || typeof v !== "object"))) }
      : { tipo: Array.isArray(o) ? "array" : typeof o };
    const filhos: any = {};
    if (d && typeof d === "object") for (const [k, v] of Object.entries(d)) if (v && typeof v === "object" && !Array.isArray(v)) filhos[k] = resumo(v);
    return json({ http: r.status, topo: resumo(d), filhos });
  }

  /* ───────── montagem realizada pelo cliente: finaliza o ticket, sem montador e sem pagamento ───────── */
  if (b.acao === "finalizar") {
    const feitos: any[] = [];
    try {
      const { data: lib } = await sb.rpc("_mt_exact_liberado", { p_os: os });
      if (!lib) throw new Error("envio ao Exact desligado para esta O.S.");
      const antes = await lerTicket(token, os);
      if (antes.status !== "ASSEMBLE_FINALIZED") {
        if (!["ASSEMBLE_PENDING_SCHEDULE", "ASSEMBLE_PENDING"].includes(String(antes.status)))
          throw new Error(`no Exact a O.S. está em ${antes.status}; não finalizei`);
        // se houver montador marcado de hoje em diante, a agenda dele é liberada antes
        for (const e of antes.eventos) {
          try { await exact(token, "DELETE", `/events/assemble/${e.id}`); feitos.push({ op: "excluir", id: e.id, dia: e.dia }); }
          catch (x: any) { const m = String(x.message || x); if (!sumiu(m)) throw x; }
        }
        await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_FINALIZED" });
        feitos.push({ op: "status", de: antes.status, para: "ASSEMBLE_FINALIZED" });
      }
      const depois = await lerTicket(token, os);
      const erro = depois.status === "ASSEMBLE_FINALIZED" ? "" : `o Exact respondeu, mas a O.S. ficou em ${depois.status}`;
      await sb.rpc("_mt_finalizacao_ok", { p_os: os, p: { status: depois.status, erro } });
      await sb.from("exact_log").insert({ tipo: "mt-finalizar", ok: !erro, detalhe: JSON.stringify({ os, feitos, status: depois.status, erro }).slice(0, 2000) });
      return json({ ok: !erro, status: depois.status, feitos, erro: erro || undefined });
    } catch (e: any) {
      const m = String(e?.message || e).slice(0, 1000);
      await sb.rpc("_mt_finalizacao_ok", { p_os: os, p: { erro: m } });
      await sb.from("exact_log").insert({ tipo: "mt-finalizar", ok: false, detalhe: JSON.stringify({ os, feitos, erro: m }) });
      return json({ ok: false, erro: m }, 500);
    }
  }

  /* ───────── agendamento: um evento por dia, no montador escolhido ───────── */
  const feitos: any[] = []; const erros: string[] = [];
  try {
    const { data: pl, error } = await sb.rpc("_mt_exact_plano", { p_os: os });
    if (error) throw new Error(error.message);
    if (pl?.pular) {
      if (pl.erro) await sb.rpc("_mt_exact_ok", { p_os: os, p: { feitos, erros: [pl.motivo] } });
      return json({ ok: !pl.erro, pulado: pl.motivo });
    }
    // o que o Exact tem hoje para esta O.S. é a fonte da verdade
    const l = await lerTicket(token, os);
    const ex = l.eventos; const statusOS = l.status;

    const des: any[] = pl.desejados || [];
    const usados = new Set<number>();
    for (const d of des) {
      const e = ex.find((x) => x.dia === d.dia && !usados.has(x.id));
      try {
        if (!e) {
          const r = await exact(token, "POST", "/events/assemble", { description: pl.description, start: d.start, end: d.end, assemblerId: pl.assemblerId, fieldReportId: os, notes: pl.notes || "" });
          feitos.push({ op: "criar", id: r?.id ?? null, dia: d.dia });
        } else {
          usados.add(e.id);
          if (!mesmo(e.start, d.start) || !mesmo(e.end, d.end) || Number(e.assemblerId) !== Number(pl.assemblerId)) {
            await exact(token, "PUT", `/events/assemble/${e.id}`, { start: d.start, end: d.end, assemblerId: pl.assemblerId });
            feitos.push({ op: "alterar", id: e.id, dia: d.dia });
          }
        }
      } catch (x: any) { erros.push(String(x.message || x)); }
    }
    for (const e of ex) if (!usados.has(e.id) && !des.some((d) => d.dia === e.dia)) {
      try { await exact(token, "DELETE", `/events/assemble/${e.id}`); feitos.push({ op: "excluir", id: e.id, dia: e.dia }); }
      catch (x: any) { const m = String(x.message || x); if (sumiu(m)) feitos.push({ op: "excluir", id: e.id, dia: e.dia }); else erros.push(m); }
    }
    // desagendado no 360: devolve a O.S. para "pendente de agendamento", como o Cancelar Agendamento de lá
    if (!des.length && feitos.some((f) => f.op === "excluir") && statusOS === "ASSEMBLE_PENDING") {
      try { await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_PENDING_SCHEDULE" }); feitos.push({ op: "status", para: "ASSEMBLE_PENDING_SCHEDULE" }); }
      catch (x: any) { erros.push(String(x.message || x)); }
    }
    let eventos: any[] | null = null;
    try { eventos = (await lerTicket(token, os)).eventos; } catch { /* fica a cópia anterior */ }
    await sb.rpc("_mt_exact_ok", { p_os: os, p: { feitos, erros, ...(eventos ? { eventos } : {}) } });
    await sb.from("exact_log").insert({ tipo: "mt-push", ok: !erros.length, detalhe: JSON.stringify({ os, feitos, erros }).slice(0, 2000) });
    return json({ ok: !erros.length, feitos, erros });
  } catch (e: any) {
    const m = String(e?.message || e).slice(0, 1000);
    await sb.rpc("_mt_exact_ok", { p_os: os, p: { feitos, erros: [m] } });
    await sb.from("exact_log").insert({ tipo: "mt-push", ok: false, detalhe: JSON.stringify({ os, erro: m }) });
    return json({ ok: false, erro: m }, 500);
  }
});
