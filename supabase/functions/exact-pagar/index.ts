// 360 → Exact: aprova no Exact o pagamento das O.S. que foram aprovadas aqui.
// O Exact aprova em lote por montador: POST /tickets/assemble/bulk-approve-payments {ownerId, fieldReportIds}
// O ticket sai de ASSEMBLE_APPROVED para ASSEMBLE_FINALIZED ("Pagamento efetuado" no relatório de pagamento).
// Chamada pelo banco (rpc montagem_exact_pagar) com o cabeçalho x-exact-segredo. A chave do Exact fica no segredo EXACT_TOKEN.
// v2 (07/12/2026): antes lia as chaves com um .in() de até 300 chaves longas → a URL estourava, a leitura voltava vazia
// e respondia "0 aprovadas, 0 falhas". Agora lê em lotes de 40, sem limite total, e acha o ticket pelo espelho do 360
// (mt_os: número da O.S. → ticket e montador); só pergunta ao Exact quando o espelho não resolve.
// v4: assistência/desmontagem casa pelo código completo do filho (antes pegava a O.S. de origem, já paga, e dava "ok" falso).
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

async function exact(token: string, metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(API + rota, {
    method: metodo,
    headers: { Authorization: "Bearer " + token, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let d: any = null; try { d = JSON.parse(txt); } catch { d = txt; }
  if (!r.ok) throw new Error(`${metodo} ${rota} → ${r.status} ${typeof d === "string" ? d.slice(0, 200) : JSON.stringify(d).slice(0, 200)}`);
  return d && typeof d === "object" && "data" in d ? d.data : d;
}

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg || !cfg.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  const b = await req.json().catch(() => ({}));

  try {
    const chaves: string[] = Array.isArray(b.chaves) ? b.chaves : [];
    if (!chaves.length) return json({ erro: "nenhuma O.S. para aprovar" }, 400);

    // as linhas, em lotes pequenos (a chave é longa: "O.S. 767920¦Michel Farias¦2026-11-24")
    const linhas: any[] = [];
    for (let i = 0; i < chaves.length; i += 40) {
      const { data, error } = await sb.from("montagem_efet").select("chave,os,origem,montador")
        .in("chave", chaves.slice(i, i + 40)).is("excluido_em", null).is("nao_pagar_em", null);
      if (error) throw new Error("lendo as O.S. no 360: " + error.message);
      linhas.push(...(data || []));
    }
    const alvo = linhas.filter((l: any) => l.origem !== "avulsa");

    // espelho do 360: número → ticket (id), status e montador (ownerId)
    const nums = [...new Set(alvo.map((l: any) => String(l.os || "").match(/\d+/)?.[0] || "").filter(Boolean).map(Number))];
    const porExterno = new Map<number, any[]>(); const porId = new Map<number, any>();
    for (let i = 0; i < nums.length; i += 150) {
      const lote = nums.slice(i, i + 150);
      const [a, c] = await Promise.all([
        sb.from("mt_os").select("id,externo,status,owner:bruto->ownerId").in("externo", lote),
        sb.from("mt_os").select("id,externo,status,owner:bruto->ownerId").in("id", lote)]);
      for (const o of (a.data || []) as any[]) { const l = porExterno.get(Number(o.externo)) || []; l.push(o); porExterno.set(Number(o.externo), l); }
      for (const o of (c.data || []) as any[]) porId.set(Number(o.id), o);
    }

    const ok: string[] = [];
    const falhas: { chave: string; os: string; erro: string }[] = [];
    const porDono = new Map<number, { ids: number[]; chaves: string[]; oss: string[] }>();
    const idDe = new Map<string, number>();
    const somar = (ownerId: number, id: number, l: any) => {
      idDe.set(l.chave, id);
      const g = porDono.get(ownerId) || { ids: [], chaves: [], oss: [] };
      if (!g.ids.includes(id)) g.ids.push(id);
      g.chaves.push(l.chave); g.oss.push(l.os); porDono.set(ownerId, g);
    };

    for (const l of alvo) {
      const n = String(l.os || "").match(/\d+/)?.[0] || "";
      if (!n) { falhas.push({ chave: l.chave, os: l.os, erro: "sem número de O.S." }); continue; }
      const assist = /assist|desm\.|-\d{5,}/i.test(String(l.os));
      // "O.S. 767920" = número externo; "S.A. 117797" = o próprio ticket; assistência ("763758-480145") → pergunta ao Exact
      const cand = assist ? [] : (porExterno.get(Number(n)) || (porId.has(Number(n)) ? [porId.get(Number(n))] : []));
      const t = cand.length === 1 ? cand[0] : cand.find((x: any) => x.status === "ASSEMBLE_APPROVED");
      if (t && t.owner) {
        if (/FINALIZED/i.test(String(t.status))) { ok.push(l.chave); continue; }   // já estava paga lá
        if (t.status !== "ASSEMBLE_APPROVED") { falhas.push({ chave: l.chave, os: l.os, erro: `no Exact está em ${t.status}, não em “Aprovado” (aprove a análise primeiro)` }); continue; }
        somar(Number(t.owner), Number(t.id), l); continue;
      }
      try {
        // assistência/desmontagem: o ticket é o FILHO ("O.S. 764429-857885 (Assist. Téc.)", "O.S. 765490 .114426 (Desm.)"),
        // não a O.S. de origem 764429 (que já está paga) — casar pelo código completo / pelo número do ticket
        const os = String(l.os || "");
        const idTicket = os.match(/\.(\d{5,})\b/)?.[1] || "";
        const cod = os.match(/\d{5,}-\d{5,}/)?.[0] || "";
        const busca = cod || idTicket || n;
        const r = await exact(token, "GET", `/tickets/assemble?search=${encodeURIComponent(busca)}&pageSize=20&page=1`);
        const ts: any[] = r?.tickets || [];
        const x = idTicket ? ts.find(y => String(y.id) === idTicket)
          : cod ? ts.find(y => String(y.title || "").includes(cod))
          : (ts.find(y => String(y.externalId ?? "") === n) || ts.find(y => String(y.title || "").includes(n)));
        if (!x) { falhas.push({ chave: l.chave, os: l.os, erro: "não achei o ticket no Exact" }); continue; }
        if (/FINALIZED/i.test(String(x.status || ""))) { ok.push(l.chave); continue; }
        if (!x.ownerId) { falhas.push({ chave: l.chave, os: l.os, erro: "ticket sem montador (ownerId)" }); continue; }
        somar(Number(x.ownerId), Number(x.id), l);
      } catch (e: any) { falhas.push({ chave: l.chave, os: l.os, erro: String(e?.message || e).slice(0, 200) }); }
    }

    // um lote por montador
    for (const [ownerId, g] of porDono) {
      try {
        await exact(token, "POST", "/tickets/assemble/bulk-approve-payments", { ownerId, fieldReportIds: g.ids });
        ok.push(...g.chaves);
      } catch (x: any) {
        // o Exact recusa o lote inteiro se UM ticket tiver adicional pendente / mudou / é de outro montador:
        // tenta um a um, para só o problemático ficar de fora
        for (let i = 0; i < g.chaves.length; i++) {
          const id = idDe.get(g.chaves[i]);
          if (!id) { falhas.push({ chave: g.chaves[i], os: g.oss[i], erro: String(x?.message || x).slice(0, 200) }); continue; }
          try { await exact(token, "POST", "/tickets/assemble/bulk-approve-payments", { ownerId, fieldReportIds: [id] }); ok.push(g.chaves[i]); }
          catch (y: any) {
            const m = String(y?.message || y);
            falhas.push({ chave: g.chaves[i], os: g.oss[i], erro: /adicionais pendentes|alterados/i.test(m)
              ? "no Exact: adicional pendente de aprovação ou ticket alterado — aprove o adicional e reenvie" : m.slice(0, 200) });
          }
        }
      }
    }

    const agora = new Date().toISOString();
    for (let i = 0; i < ok.length; i += 40) await sb.from("montagem_efet").update({ exact_pag_em: agora, exact_pag_erro: null }).in("chave", ok.slice(i, i + 40));
    for (const f of falhas) await sb.from("montagem_efet").update({ exact_pag_erro: f.erro }).eq("chave", f.chave);
    const naoAchadas = chaves.length - linhas.length;

    await sb.from("exact_log").insert({ tipo: "pagar", ok: falhas.length === 0,
      detalhe: `${b.quem || "?"}: ${ok.length} aprovada(s) no Exact · ${falhas.length} falha(s) · ${porDono.size} montador(es)`
        + (naoAchadas ? ` · ${naoAchadas} chave(s) avulsas/excluídas/não pagar` : "")
        + (falhas.length ? " — " + falhas.slice(0, 6).map(f => f.os + ": " + f.erro).join(" | ") : "") });

    return json({ ok: true, aprovadas: ok.length, falhas, montadores: porDono.size });
  } catch (e: any) {
    await sb.from("exact_log").insert({ tipo: "pagar", ok: false, detalhe: String(e?.message || e).slice(0, 2000) });
    return json({ erro: String(e?.message || e) }, 500);
  }
});
