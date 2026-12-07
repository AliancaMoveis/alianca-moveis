// Montagem · 360 → Exact. Pelas mesmas rotas que a tela do Exact usa (lidas no front dele em 01/12/2026):
//   agendar    POST   /events/assemble        { description, start, end, assemblerId, fieldReportId, notes }
//   remarcar   PUT    /events/assemble/{id}   { start, end, assemblerId }
//   cancelar   DELETE /events/assemble/{id}   (+ PUT /ticket/assemble/{os} { status: ASSEMBLE_PENDING_SCHEDULE })
//   finalizar  PUT    /ticket/assemble/{os}   { status: ASSEMBLE_FINALIZED }   ← "montagem realizada pelo cliente"
//   concluir   POST   /attachments (fotos, fieldReportId) + PUT /ticket/assemble/{os} { status: ASSEMBLE_WAITING_ANALYSIS }
//              ← montador finalizou no app 360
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

  /* ───────── montagem finalizada pelo montador no app 360: fotos como anexo da O.S. e "Aguardando análise" ─────────
     Anexo: o mesmo POST /attachments (multipart) que a tela do Exact usa — file, referenceType, referenceId, fieldReportId.
     Status: só muda se TODAS as fotos subiram (O.S. sem foto é rejeitada na análise). */
  if (b.acao === "concluir") {
    const exec = Number(b.execucao);
    const feitos: any[] = [];
    try {
      const { data: lib } = await sb.rpc("_mt_exact_liberado", { p_os: os });
      if (!lib) throw new Error("envio ao Exact desligado para esta O.S.");
      const { data: fotos, error: ef } = await sb.rpc("_mt_exec_fotos", { p_exec: exec });
      if (ef) throw new Error(ef.message);
      const erros: string[] = [];
      for (const f of (fotos || []) as any[]) {
        if (f.exact) continue;                         // já subiu numa tentativa anterior
        try {
          const { data: blob, error: ed } = await sb.storage.from("montagem").download(f.path);
          if (ed || !blob) throw new Error("não achei a foto no 360: " + (ed?.message || f.path));
          const nome = (f.nome && /\.\w{2,4}$/.test(f.nome) ? f.nome : String(f.path).split("/").pop()) || "foto.jpg";
          const fd = new FormData();
          fd.append("file", new Blob([await blob.arrayBuffer()], { type: blob.type || "image/jpeg" }), nome);
          fd.append("referenceType", "ASSEMBLE");
          fd.append("referenceId", "0");
          fd.append("fieldReportId", String(os));
          const r = await fetch(API + "/attachments", { method: "POST", headers: { Authorization: "Bearer " + token }, body: fd });
          const txt = await r.text();
          if (!r.ok) throw new Error(`POST /attachments → ${r.status} ${txt.slice(0, 200)}`);
          let d: any = null; try { d = JSON.parse(txt); } catch { /* sem corpo */ }
          const idEx = Number((d && typeof d === "object" && "data" in d ? d.data : d)?.id) || 0;
          await sb.rpc("_mt_exec_foto_ok", { p_foto: f.id, p_exact: idEx || -1 });
          feitos.push({ op: "foto", id: idEx || null });
        } catch (x: any) { erros.push(String(x.message || x)); }
      }
      if (erros.length) throw new Error("fotos que não subiram: " + erros.join(" | ").slice(0, 600));
      const antes = await lerTicket(token, os);
      if (antes.status !== "ASSEMBLE_WAITING_ANALYSIS") {
        if (!["ASSEMBLE_PENDING", "ASSEMBLE_PENDING_SCHEDULE", "ASSEMBLE_REJECTED"].includes(String(antes.status)))
          throw new Error(`fotos enviadas; no Exact a O.S. está em ${antes.status}, então o status não foi mexido`);
        await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_WAITING_ANALYSIS" });
        feitos.push({ op: "status", de: antes.status, para: "ASSEMBLE_WAITING_ANALYSIS" });
      }
      // montou antes do dia marcado: o evento vem para o dia/hora em que ele realmente montou (libera a agenda dele)
      try {
        const { data: ex } = await sb.from("mt_execucao").select("dia, iniciado_em, finalizado_em").eq("id", exec).maybeSingle();
        if (ex?.dia && ex.iniciado_em) {
          const atual = await lerTicket(token, os);
          const noDia = atual.eventos.find((e) => e.dia === ex.dia);
          const fora = atual.eventos.filter((e) => e.dia !== ex.dia && e.dia > ex.dia);
          const ini = new Date(ex.iniciado_em);
          let fim = new Date(ex.finalizado_em || Date.now());
          if (fim.getTime() - ini.getTime() < 60 * 60e3) fim = new Date(ini.getTime() + 60 * 60e3);   // o Exact pede 1 h no mínimo
          for (const [i, e] of fora.entries()) {
            if (i === 0 && !noDia) {
              await exact(token, "PUT", `/events/assemble/${e.id}`, { start: ini.toISOString(), end: fim.toISOString(), assemblerId: e.assemblerId });
              feitos.push({ op: "antecipar", id: e.id, de: e.dia, para: ex.dia });
            } else {
              try { await exact(token, "DELETE", `/events/assemble/${e.id}`); feitos.push({ op: "excluir", id: e.id, dia: e.dia }); }
              catch (x: any) { if (!sumiu(String(x.message || x))) throw x; }
            }
          }
        }
      } catch (x: any) { feitos.push({ op: "antecipar", erro: String(x.message || x).slice(0, 300) }); }
      const depois = await lerTicket(token, os);
      const erro = depois.status === "ASSEMBLE_WAITING_ANALYSIS" ? "" : `o Exact respondeu, mas a O.S. ficou em ${depois.status}`;
      await sb.rpc("_mt_exec_ok", { p_exec: exec, p: { status: depois.status, erro } });
      await sb.from("exact_log").insert({ tipo: "mt-concluir", ok: !erro, detalhe: JSON.stringify({ os, feitos, status: depois.status, erro }).slice(0, 2000) });
      return json({ ok: !erro, status: depois.status, feitos });
    } catch (e: any) {
      const m = String(e?.message || e).slice(0, 1000);
      await sb.rpc("_mt_exec_ok", { p_exec: exec, p: { erro: m } });
      await sb.from("exact_log").insert({ tipo: "mt-concluir", ok: false, detalhe: JSON.stringify({ os, feitos, erro: m }).slice(0, 2000) });
      return json({ ok: false, erro: m }, 500);
    }
  }

  /* ───────── análise feita no 360: aprovar (→ ASSEMBLE_APPROVED) ou devolver ao montador (→ ASSEMBLE_REJECTED + comentário) ───────── */
  if (b.acao === "aprovar" || b.acao === "devolver") {
    const exec = Number(b.execucao);
    const alvo = b.acao === "aprovar" ? "ASSEMBLE_APPROVED" : "ASSEMBLE_REJECTED";
    const feitos: any[] = [];
    try {
      const { data: lib } = await sb.rpc("_mt_exact_liberado", { p_os: os });
      if (!lib) throw new Error("envio ao Exact desligado para esta O.S.");
      const antes = await lerTicket(token, os);
      if (antes.status !== alvo) {
        if (antes.status !== "ASSEMBLE_WAITING_ANALYSIS")
          throw new Error(`no Exact a O.S. está em ${antes.status}, não em Aguardando análise; o status não foi mexido`);
        await exact(token, "PUT", `/ticket/assemble/${os}`, { status: alvo });
        feitos.push({ op: "status", de: antes.status, para: alvo });
      }
      if (b.acao === "devolver" && b.motivo) {
        try { await exact(token, "POST", "/comments", { content: `Devolvido pelo 360${b.por ? " (" + b.por + ")" : ""}: ${b.motivo}`, fieldReportId: os }); feitos.push({ op: "comentario" }); }
        catch (x: any) { feitos.push({ op: "comentario", erro: String(x.message || x).slice(0, 200) }); }
      }
      const depois = await lerTicket(token, os);
      const erro = depois.status === alvo ? "" : `o Exact respondeu, mas a O.S. ficou em ${depois.status}`;
      await sb.rpc("_mt_exec_ok", { p_exec: exec, p: { status: depois.status, erro } });
      await sb.from("exact_log").insert({ tipo: "mt-" + b.acao, ok: !erro, detalhe: JSON.stringify({ os, feitos, status: depois.status, erro }).slice(0, 2000) });
      return json({ ok: !erro, status: depois.status, feitos });
    } catch (e: any) {
      const m = String(e?.message || e).slice(0, 1000);
      await sb.rpc("_mt_exec_ok", { p_exec: exec, p: { erro: m } });
      await sb.from("exact_log").insert({ tipo: "mt-" + b.acao, ok: false, detalhe: JSON.stringify({ os, feitos, erro: m }).slice(0, 2000) });
      return json({ ok: false, erro: m }, 500);
    }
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
    // remarcação: o Exact NÃO deixa criar evento numa O.S. que já está "A montar" ("Este ticket não está mais
    // pendente de agendamento"). Então o evento que sobra de outro dia é MOVIDO (PUT) para o dia novo, em vez de
    // criar um novo e apagar o velho — foi assim que, em 03/12, a remarcação apagou o evento e não criou o outro.
    const sobra = () => ex.find((x) => !usados.has(x.id) && !des.some((d) => d.dia === x.dia));
    for (const d of des) {
      const e = ex.find((x) => x.dia === d.dia && !usados.has(x.id));
      try {
        if (!e) {
          const velho = sobra();
          if (velho) {
            usados.add(velho.id);
            await exact(token, "PUT", `/events/assemble/${velho.id}`, { start: d.start, end: d.end, assemblerId: pl.assemblerId });
            feitos.push({ op: "mover", id: velho.id, de: velho.dia, para: d.dia });
            continue;
          }
          const corpo = { description: pl.description, start: d.start, end: d.end, assemblerId: pl.assemblerId, fieldReportId: os, notes: pl.notes || "" };
          let r: any;
          try { r = await exact(token, "POST", "/events/assemble", corpo); }
          catch (x: any) {
            const m = String(x.message || x);
            // O.S. "A montar" sem evento (o evento sumiu): volta para pendente de agendamento e cria de novo
            if (/não está mais pendente/i.test(m)) {
              await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_PENDING_SCHEDULE" });
              feitos.push({ op: "status", para: "ASSEMBLE_PENDING_SCHEDULE", motivo: "recriar evento" });
              r = await exact(token, "POST", "/events/assemble", corpo);
            } else if (/conflita com outro evento/i.test(m)) {
              // Dois envios da mesma O.S. quase juntos: os dois leem "sem evento", os dois criam, e o
              // segundo recebe "o horário conflita com outro evento do montador" — conflitando com o
              // evento que o primeiro acabou de criar. Ficava marcado como erro no 360 com a montagem
              // agendada corretamente no Exact (medido em 07/12: 1 dos 3 erros era este caso).
              // Então relê antes de dar erro: se o evento deste dia e deste montador já está lá, está feito.
              const dep = await lerTicket(token, os);
              const meu = dep.eventos.find((y) => y.dia === d.dia && Number(y.assemblerId) === Number(pl.assemblerId));
              if (!meu) throw x; // conflito de verdade: o montador já tem outro serviço nesse horário
              usados.add(meu.id);
              feitos.push({ op: "criar", id: meu.id, dia: d.dia, nota: "já estava criado" });
              continue;
            } else throw x;
          }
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
    // se algum dia novo não foi gravado, NÃO apaga o evento antigo (melhor ficar no dia velho do que sumir da agenda)
    if (!erros.length) for (const e of ex) if (!usados.has(e.id) && !des.some((d) => d.dia === e.dia)) {
      try { await exact(token, "DELETE", `/events/assemble/${e.id}`); feitos.push({ op: "excluir", id: e.id, dia: e.dia }); }
      catch (x: any) { const m = String(x.message || x); if (sumiu(m)) feitos.push({ op: "excluir", id: e.id, dia: e.dia }); else erros.push(m); }
    }
    // desagendado no 360: devolve a O.S. para "pendente de agendamento", como o Cancelar Agendamento de lá
    if (!des.length && feitos.some((f) => f.op === "excluir") && statusOS === "ASSEMBLE_PENDING") {
      try { await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_PENDING_SCHEDULE" }); feitos.push({ op: "status", para: "ASSEMBLE_PENDING_SCHEDULE" }); }
      catch (x: any) { erros.push(String(x.message || x)); }
    }
    let eventos: any[] | null = null;
    try {
      const dep = await lerTicket(token, os); eventos = dep.eventos;
      // o Exact muda a O.S. para "A montar" (ASSEMBLE_PENDING) sozinho quando ganha evento, e volta para
      // pendente de agendamento quando perde: espelha já, sem esperar a sincronização de 30 em 30 min
      // (a busca de cliente mostrava "Exact: pendente de agendamento" numa O.S. já agendada lá)
      if (dep.status) await sb.from("mt_os").update({ status: dep.status }).eq("id", os).neq("status", dep.status);
    } catch { /* fica a cópia anterior */ }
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
