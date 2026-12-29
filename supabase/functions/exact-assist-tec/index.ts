// exact-assist-tec — o número da Assistência Técnica do Tático na assistência do Exact, pelo 360.
// Faz o mesmo que as telas do próprio Exact:
//   consultar: GET /tickets/assist-products?idAssistTec=N (peças do pedido no Tático; vazio = número não existe)
//   vincular:  PUT /ticket/assemble/{os} { status: ASSEMBLE_WAITING_PARTS, idAssistTec, products.create } + POST /comments
//              (botão "Enviar para Aguardando Peças" do ticket em Assistência técnica)
//   extras:    um número a mais por fábrica → POST /ticket/assemble/single-assist-tec (o "abrir outro" da assistência:
//              mesmo cliente e venda, com o próprio número e as peças). Valor 0: a mão de obra fica na O.S. principal.
//   detalhe:   o que foi solicitado (pedido de peça do montador, histórico, montador, notas) da O.S. e da origem
// Só vincula O.S. em ASSEMBLE_TECHNICAL_ASSISTANCE e sem número. Todos os números são conferidos antes de gravar.
// Cabeçalho: x-exact-segredo (exact_config.segredo). Chave do Exact: segredo EXACT_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://api-alianca.codr.software/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const lista = (d: any): any[] => Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
const so = (v: any) => Number(String(v ?? "").replace(/\D+/g, ""));

async function exact(token: string, metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(API + rota, { method: metodo, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error((d && (d.message || d.error)) || `Exact respondeu ${r.status}`);
  return d;
}
// o comentário do Exact pede o usuário (userId): é o mesmo da chave de integração (lido do próprio token)
function userIdDoToken(token: string): number | undefined {
  try { const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); const v = Number(p.id ?? p.userId ?? p.sub); return Number.isFinite(v) && v > 0 ? v : undefined; } catch { return undefined; }
}
const ticket = async (token: string, os: number) => { const t = await exact(token, "GET", `/ticket/assemble/${os}`); return t?.data?.fieldReport ?? t?.data ?? t?.fieldReport ?? t; };
// A S.A.A. nasce no Exact em "Pendente agendamento" (é assim que a Mônica usa: a peça já chegou). Aberta pelo 360 a peça
// ainda vai ser pedida, então ela segue para "Aguardando peças", como a O.S. principal. Se o Exact não devolver o id,
// procura a recém-criada pelo nº da assistência técnica na coluna Pendente agendamento.
// Último recurso: a O.S. recém-criada tem id logo acima da maior O.S. já espelhada; confere uma a uma pelo nº da assistência.
async function acharPorNumero(token: string, num: number) {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data } = await sb.from("mt_os").select("id").order("id", { ascending: false }).limit(1);
  const base = Number(data?.[0]?.id) || 0; if (!base) return null; let vazios = 0;
  for (let i = base + 1; i <= base + 40 && vazios < 12; i++) {
    try { const fr = await ticket(token, i); if (!fr?.id) { vazios++; continue; } vazios = 0; if (Number(fr.idAssistTec) === num) return i; }
    catch { vazios++; }
  }
  return null;
}
async function paraAguardandoPeca(token: string, id: number | null, num: number) {
  let alvo = id;
  if (!alvo) {
    for (const pg of [1, 2, 3]) {
      const l = await exact(token, "GET", `/tickets/assemble?status=ASSEMBLE_PENDING_SCHEDULE&pageSize=100&page=${pg}`).catch(() => null);
      const arr = lista(l?.tickets ?? l?.data?.tickets ?? l);
      const t = arr.find((x: any) => Number(x?.idAssistTec) === num);
      if (t?.id) { alvo = Number(t.id); break; }
      if (arr.length < 100) break;
    }
  }
  if (!alvo) alvo = await acharPorNumero(token, num);
  if (!alvo) return { id: null, aguardando: false };
  try { await exact(token, "PUT", `/ticket/assemble/${alvo}`, { status: "ASSEMBLE_WAITING_PARTS" }); return { id: alvo, aguardando: true }; }
  catch { return { id: alvo, aguardando: false }; }
}
// Traz para o espelho do 360 (mt_os) a coluna Aguardando peça na hora, para a S.A.A. nova aparecer sem esperar a sincronização de 2 em 2 horas
function sincronizarAguardando(segredo: string) {
  const p = fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/exact-assemble", { method: "POST",
    headers: { "Content-Type": "application/json", "x-exact-segredo": segredo }, body: JSON.stringify({ acao: "sincronizar", status: "ASSEMBLE_WAITING_PARTS", quem: "assistência (360)" }) }).catch(() => null);
  try { (globalThis as any).EdgeRuntime?.waitUntil?.(p); } catch { /* segue */ }
}
const resumoTicket = (fr: any) => fr && ({
  os: fr.id, titulo: fr.title, montador: fr.owner?.fullName ?? null, notas: fr.notes ?? null, criado: fr.createdAt, idAssistTec: fr.idAssistTec ?? null,
  motivo: fr.reasonAssistTec ?? null,
  pedidos: lista(fr.PartsRequest).map((pr: any) => ({ em: pr.createdAt, status: pr.status, nome: pr.name ?? null, itens: lista(pr.PartsRequestProduct).map((p: any) => ({
    peca: p.partNumber ?? null, motivo: p.reason ?? null, obs: p.observation ?? p.note ?? null, produto: p.product?.description ?? p.name ?? null, fotos: lista(p.issueImages).length })) })),
  produtos: lista(fr.products).map((p: any) => p.product?.description ?? p.description ?? null).filter(Boolean),
  historico: lista(fr.history).slice(-25).map((h: any) => ({ em: h.createdAt, quem: h.user?.fullName ?? null, acao: h.actionDescription ?? h.description ?? h.action ?? h.status ?? null })),
});

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN"); if (!token) return json({ erro: "EXACT_TOKEN ausente" });
  const b: any = await req.json().catch(() => ({}));
  // GARANTIA / peça sem O.S.: venda que não tem O.S. no Exact (garantia, venda antiga, pedido feito só no Tático).
  // Abre a assistência avulsa (S.A.A.) como a Mônica faz: Nova O.S. › Assistência › ID Assistência Técnica + Venda de origem.
  if (b.acao === "garantia" || b.acao === "garantia_consultar") {
    const venda = so(b.venda); const nums = [...new Set((Array.isArray(b.numeros) ? b.numeros : []).map(so).filter(Boolean))];
    if (!venda) return json({ erro: "Informe a venda de origem" });
    if (!nums.length) return json({ erro: "Informe o número da assistência técnica" });
    try {
      const grupos: { num: number; pecas: any[] }[] = [];
      for (const n of nums) {
        const pecas: any[] = lista(await exact(token, "GET", `/tickets/assist-products?idAssistTec=${n}`));
        if (!pecas.length) return json({ erro: `Nenhuma informação encontrada no Tático para a Assistência Técnica ${n}.`, numero: n });
        grupos.push({ num: n, pecas });
      }
      const resumo = { venda, numeros: grupos.map(g => ({ numero: g.num, cliente: g.pecas[0]?.client?.name ?? null, descricao: g.pecas[0]?.Descri ?? null, pecas: g.pecas.map(p => ({ nome: p.Nome, ref: p.Ref })) })) };
      if (b.acao === "garantia_consultar") return json({ ok: true, consulta: true, ...resumo });
      const motivo = String(b.motivo || "").trim(), rotulo = String(b.rotulo || "Garantia").trim(), assina = b.por ? " (pelo 360 · " + b.por + ")" : " (pelo 360)";
      const abertas: any[] = [];
      for (const [k, g] of grupos.entries()) {
        try {
          const r = await exact(token, "POST", "/ticket/assemble/single-assist-tec", {
            fieldReport: { clientId: g.pecas[0]?.client?.id, value: String(k === 0 ? Number(b.valor ?? 49) : 0), notes: `[${rotulo.toUpperCase()}]${motivo ? " " + motivo : ""}${k ? " · peça a mais (outra fábrica) da mesma garantia" : ""}${assina}`,
              saleId: venda, idAssistTec: g.num, priority: 2, priorityReason: "" },
            products: g.pecas.map(p => ({ name: p.Nome, reason: motivo || rotulo, partNumber: String(p.Ref ?? ""), issueImages: [] })),
          });
          const w = await paraAguardandoPeca(token, Number(r?.data?.id ?? r?.id ?? r?.fieldReport?.id ?? r?.data?.fieldReport?.id) || null, g.num);
          abertas.push({ numero: g.num, ok: true, os: w.id, aguardandoPeca: w.aguardando });
        } catch (e) { const w = await paraAguardandoPeca(token, null, g.num).catch(() => ({ id: null, aguardando: false }));
          abertas.push(w.id ? { numero: g.num, ok: true, os: w.id, aguardandoPeca: w.aguardando, aviso: String((e as Error).message || e) } : { numero: g.num, ok: false, erro: String((e as Error).message || e) }); }
      }
      if (abertas.some(a => a.ok)) sincronizarAguardando(cfg.segredo);
      return json({ ok: abertas.some(a => a.ok), abertas, ...resumo });
    } catch (e) { return json({ erro: String((e as Error).message || e) }); }
  }
  // LOTE: lê o pedido de peça (o que o montador escreveu) de várias O.S., uma de cada vez (o banco do Exact aceita poucas conexões),
  // e guarda em mt_assist_motivo (texto + categoria sugerida; não mexe no motivo escolhido pela assistência).
  if (b.acao === "lote") {
    const ids: number[] = (Array.isArray(b.oss) ? b.oss : []).map(Number).filter(Boolean).slice(0, 60);
    let ok = 0, falhou = 0; const ini = Date.now();
    for (const id of ids) {
      if (Date.now() - ini > 120000) break;
      try {
        const fr = await ticket(token, id);
        const pai = fr?.parentFieldReportId ? await ticket(token, Number(fr.parentFieldReportId)).catch(() => null) : null;
        const itens = [fr, pai].filter(Boolean).flatMap((t: any) => lista(t.PartsRequest).flatMap((pr: any) => lista(pr.PartsRequestProduct).map((p: any) =>
          [p.partNumber, p.reason, p.product?.description ? "(" + String(p.product.description).replace(/^Item Assist[êe]ncia\s*-\s*/i, "") + ")" : null].filter(Boolean).join(" — "))));
        const texto = [...new Set(itens.filter(Boolean))].join(" | ") || String(fr?.notes || "").slice(0, 400);
        const { data: cat } = await sb.rpc("_mt_motivo_cat", { p: texto });
        const { data: ex } = await sb.from("mt_assist_motivo").select("manual").eq("os", id).maybeSingle();
        if (ex?.manual) await sb.from("mt_assist_motivo").update({ texto: texto.slice(0, 2000) }).eq("os", id);
        else await sb.from("mt_assist_motivo").upsert({ os: id, texto: texto.slice(0, 2000), categoria: cat || "Sem pedido no Exact", em: new Date().toISOString() });
        ok++;
      } catch { falhou++; }
    }
    return json({ ok: true, lidas: ok, falhou, pedidas: ids.length });
  }
  if (b.acao === "aguardando_peca") {
    const w = await paraAguardandoPeca(token, Number(b.os) || null, so(b.numero)).catch((e) => ({ id: null, aguardando: false, erro: String(e?.message || e) }));
    return json({ ok: !!w.aguardando, ...w });
  }
  // REVERTER (teste): tira o nº da assistência técnica da O.S. e, se pedido, volta o status. Não apaga nada.
  if (b.acao === "reverter") {
    const alvo = Number(b.os); if (!alvo) return json({ erro: "Informe a O.S." });
    try {
      const corpo: any = { idAssistTec: null }; if (b.status) corpo.status = String(b.status);
      await exact(token, "PUT", `/ticket/assemble/${alvo}`, corpo);
      const fr = await ticket(token, alvo);
      await sb.from("mt_os").update({ status: typeof fr?.status === "string" ? fr.status : (b.status ?? undefined), assist_tec: fr?.idAssistTec ?? null }).eq("id", alvo);
      return json({ ok: true, os: alvo, status: fr?.status ?? null, idAssistTec: fr?.idAssistTec ?? null });
    } catch (e) { return json({ erro: String((e as Error).message || e) }); }
  }
  const os = Number(b.os); if (!os) return json({ erro: "Informe a O.S." });
  // REJEITAR: a solicitação de assistência não foi aprovada. Faz o mesmo que o "Cancelar" do Exact (status ASSEMBLE_CANCELLED)
  // e deixa o motivo nos comentários da O.S.
  if (b.acao === "rejeitar") {
    const motivo = String(b.motivo || "").trim(); if (motivo.length < 5) return json({ erro: "Descreva o motivo da rejeição" });
    try {
      await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_CANCELLED" });
      await sb.from("mt_os").update({ status: "ASSEMBLE_CANCELLED" }).eq("id", os);
      let comentario = true;
      try { await exact(token, "POST", "/comments", { content: `Solicitação de assistência rejeitada: ${motivo}${b.por ? " (pelo 360 · " + b.por + ")" : " (pelo 360)"}`, fieldReportId: os, userId: userIdDoToken(token) }); } catch { comentario = false; }
      return json({ ok: true, rejeitada: true, os, comentario });
    } catch (e) { return json({ erro: String((e as Error).message || e) }); }
  }
  if (b.acao === "extras") {
    try {
      const fr = await ticket(token, os); const motivo = String(b.motivo || "").trim(), assina = b.por ? " (pelo 360 · " + b.por + ")" : " (pelo 360)";
      const nums = [...new Set((Array.isArray(b.extras) ? b.extras : []).map(so).filter(Boolean))]; const outros: any[] = [];
      for (const n of nums) {
        try {
          const pecas: any[] = lista(await exact(token, "GET", `/tickets/assist-products?idAssistTec=${n}`));
          if (!pecas.length) { outros.push({ numero: n, ok: false, erro: "número não encontrado no Tático" }); continue; }
          const r = await exact(token, "POST", "/ticket/assemble/single-assist-tec", {
            fieldReport: { clientId: fr?.clientId ?? pecas[0]?.client?.id, value: "0", notes: `Assistência a mais da O.S. ${os} (outra fábrica).${motivo ? " " + motivo : ""}${assina}`,
              saleId: Number(fr?.saleId) || undefined, idAssistTec: n, priority: fr?.priority ?? 2, priorityReason: fr?.priorityReason ?? "" },
            products: pecas.map(p => ({ name: p.Nome, reason: motivo || "Assistência", partNumber: String(p.Ref ?? ""), issueImages: [] })),
          });
          const w = await paraAguardandoPeca(token, Number(r?.data?.id ?? r?.id ?? r?.fieldReport?.id ?? r?.data?.fieldReport?.id) || null, n);
          outros.push({ numero: n, ok: true, os: w.id, aguardandoPeca: w.aguardando });
        } catch (e) { const w = await paraAguardandoPeca(token, null, n).catch(() => ({ id: null, aguardando: false }));
          outros.push(w.id ? { numero: n, ok: true, os: w.id, aguardandoPeca: w.aguardando, aviso: String((e as Error).message || e) } : { numero: n, ok: false, erro: String((e as Error).message || e) }); }
      }
      if (outros.some(o => o.ok)) sincronizarAguardando(cfg.segredo);
      return json({ ok: outros.some(o => o.ok), outros });
    } catch (e) { return json({ erro: String((e as Error).message || e) }); }
  }
  try {
    const fr = await ticket(token, os);
    if (b.acao === "detalhe") {
      const pai = fr?.parentFieldReportId ? await ticket(token, Number(fr.parentFieldReportId)).catch(() => null) : null;
      return json({ ok: true, os: resumoTicket(fr), origem: resumoTicket(pai) });
    }
    // números: o primeiro vai nesta O.S.; cada um a mais abre uma assistência (fábricas diferentes)
    const nums = [...new Set([so(b.idAssistTec), ...(Array.isArray(b.extras) ? b.extras : []).map(so)].filter(Boolean))];
    if (!nums.length) return json({ erro: "Informe o número da assistência técnica" });
    let st = typeof fr?.status === "string" ? fr.status : null;
    if (!st) st = (await sb.from("mt_os").select("status").eq("id", os).maybeSingle()).data?.status ?? null;
    if (st !== "ASSEMBLE_TECHNICAL_ASSISTANCE") return json({ erro: `A O.S. ${os} não está em Assistência técnica no Exact (está em ${st || "?"}).`, status: st });
    if (fr?.idAssistTec) return json({ erro: `A O.S. ${os} já tem o número ${fr.idAssistTec} no Exact.`, idAssistTec: fr.idAssistTec });
    const grupos: { num: number; pecas: any[]; cliente: string | null; descricao: string | null }[] = [];
    for (const n of nums) {
      const pecas: any[] = lista(await exact(token, "GET", `/tickets/assist-products?idAssistTec=${n}`));
      if (!pecas.length) return json({ erro: `Nenhuma informação encontrada no Tático para a Assistência Técnica ${n}.`, numero: n });
      grupos.push({ num: n, pecas, cliente: pecas[0]?.client?.name ?? null, descricao: pecas[0]?.Descri ?? null });
    }
    const resumo = { clienteOS: fr?.client?.name ?? null, numeros: grupos.map(g => ({ numero: g.num, cliente: g.cliente, descricao: g.descricao, pecas: g.pecas.map(p => ({ nome: p.Nome, ref: p.Ref })) })) };
    if (b.acao !== "vincular") return json({ ok: true, consulta: true, ...resumo });

    const [g0, ...resto] = grupos, motivo = String(b.motivo || "").trim(), assina = b.por ? " (pelo 360 · " + b.por + ")" : " (pelo 360)";
    await exact(token, "PUT", `/ticket/assemble/${os}`, {
      status: "ASSEMBLE_WAITING_PARTS", idAssistTec: g0.num,
      products: { create: g0.pecas.map(p => ({ product: { create: { description: `Item Assistência - ${p.Nome}`, seniority: { connect: { id: 3 } }, assemblyTime: 2, type: "FINAL_PRODUCT" } }, value: 0, quantity: 1 })) },
    });
    await sb.from("mt_os").update({ status: "ASSEMBLE_WAITING_PARTS", assist_tec: g0.num }).eq("id", os);
    const outros: any[] = [];
    for (const g of resto) {
      try {
        const r = await exact(token, "POST", "/ticket/assemble/single-assist-tec", {
          fieldReport: { clientId: fr?.clientId ?? g.pecas[0]?.client?.id, value: "0", notes: `Assistência a mais da O.S. ${os} (outra fábrica).${motivo ? " " + motivo : ""}${assina}`,
            saleId: Number(fr?.saleId) || undefined, idAssistTec: g.num, priority: fr?.priority ?? 2, priorityReason: fr?.priorityReason ?? "" },
          products: g.pecas.map(p => ({ name: p.Nome, reason: motivo || "Assistência", partNumber: String(p.Ref ?? ""), issueImages: [] })),
        });
        const w = await paraAguardandoPeca(token, Number(r?.data?.id ?? r?.id ?? r?.fieldReport?.id ?? r?.data?.fieldReport?.id) || null, g.num);
        outros.push({ numero: g.num, ok: true, os: w.id, aguardandoPeca: w.aguardando });
      } catch (e) { const w = await paraAguardandoPeca(token, null, g.num).catch(() => ({ id: null, aguardando: false }));
        outros.push(w.id ? { numero: g.num, ok: true, os: w.id, aguardandoPeca: w.aguardando, aviso: String((e as Error).message || e) } : { numero: g.num, ok: false, erro: String((e as Error).message || e) }); }
    }
    let comentario = true;
    const extrasTxt = outros.length ? ` · também aberto(s): ${outros.map(o => "nº " + o.numero + (o.ok ? (o.os ? " → O.S. " + o.os : "") : " (falhou)")).join(", ")}` : "";
    try { await exact(token, "POST", "/comments", { content: `Motivo do reagendamento: ${motivo}${assina} · nº ${g0.num}${extrasTxt}`, fieldReportId: os, userId: userIdDoToken(token) }); } catch { comentario = false; }
    if (outros.some(o => o.ok)) sincronizarAguardando(cfg.segredo);
    return json({ ok: true, vinculado: true, comentario, numero: g0.num, outros, ...resumo });
  } catch (e) { return json({ erro: String((e as Error).message || e) }); }
});
