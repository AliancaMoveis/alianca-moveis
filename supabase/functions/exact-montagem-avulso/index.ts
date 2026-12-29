// Montagem · ticket AVULSO (vistoria, assistência, regulagem…) criado pelo 360 no Exact — as rotas da janela
// "Criar Ticket de Montagem Avulso" do Exact (Tickets › ⋮ › Adicionar Ticket Avulso), lidas em 03/12/2026:
//   clientes  GET  clients/search/?searchString=   (CPF, nome ou telefone; mínimo 4 caracteres)
//             → o mesmo CPF costuma ter VÁRIOS cadastros, cada um com um endereço de entrega
//   importar  POST /clients/import { document }    (traz o cliente do Tático para o Exact — cria mais um cadastro)
//   criar     POST /ticket/assemble/single { clientId, type, value, notes, priority, priorityReason }
//   depois    GET  /ticket/assemble/{id} → _mt_os_aplicar: o ticket já aparece na fila do 360
// (cópia do que está publicado no Supabase, versão 13 — gerar_assist com o tipo certo do Exact; antes versão 12 — + "gerar_assist" (assistência pedida no app do 360); + "reabrir_lote"; + "zonas", "senioridade", "analise" e "pagamento" (listas de aprovação do Exact))
import { createClient } from "npm:@supabase/supabase-js@2";
const API = "https://api-alianca.codr.software/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const ETAPA: Record<number, string> = { 1: "ASSEMBLE_PENDING_SCHEDULE", 2: "ASSEMBLE_PENDING", 3: "ASSEMBLE_WAITING_ANALYSIS", 4: "ASSEMBLE_REJECTED", 5: "ASSEMBLE_TECHNICAL_ASSISTANCE", 6: "ASSEMBLE_WAITING_PARTS", 7: "ASSEMBLE_APPROVED", 8: "ASSEMBLE_PAYMENT_APPROVED", 9: "ASSEMBLE_FINALIZED" };
async function exact(token: string, metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(API + rota, { method: metodo, headers: { Authorization: "Bearer " + token, ...(corpo ? { "Content-Type": "application/json" } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  const txt = await r.text(); let d: any = null; try { d = JSON.parse(txt); } catch { d = txt; }
  if (!r.ok) throw new Error(`${metodo} ${rota} → ${r.status} ${typeof d === "string" ? d.slice(0, 200) : JSON.stringify(d).slice(0, 300)}`);
  return d && typeof d === "object" && !Array.isArray(d) && "data" in d ? d.data : d;
}
const so = (s: any) => String(s ?? "").replace(/\D/g, "");
const lista = (d: any): any[] => Array.isArray(d) ? d : Array.isArray(d?.clients) ? d.clients : Array.isArray(d?.items) ? d.items : Array.isArray(d?.rows) ? d.rows : [];
const t = (s: any) => String(s ?? "").trim();
function cliente(c: any) {
  const e = c?.deliveryAddress || {};
  const rua = t(e.street);
  return { id: Number(c?.id), nome: t(c?.name), doc: so(c?.taxId), tel1: so(c?.phoneNumber), tel2: so(c?.alternativePhoneNumber),
    endereco: [rua + (e.addressNumber && !rua.includes(t(e.addressNumber)) ? ", " + t(e.addressNumber) : ""), t(e.add)].filter(Boolean).join(" · "),
    bairro: t(e.neighbor), cidade: t(e.city), uf: t(e.state), cep: so(e.zipCode) };
}
async function buscar(token: string, q: string) {
  return lista(await exact(token, "GET", `/clients/search/?searchString=${encodeURIComponent(q)}`)).map(cliente).filter(c => c.id);
}
Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle();
  if (!cfg?.segredo || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN")!;
  const b: any = await req.json().catch(() => ({}));
  try {
    if (b.acao === "clientes") {
      const q = t(b.q);
      if (q.length < 4) return json({ ok: true, clientes: [] });
      return json({ ok: true, clientes: (await buscar(token, q)).sort((x, y) => y.id - x.id).slice(0, 25) });
    }
    if (b.acao === "criar") {
      const { data: p } = await sb.from("mt_avulso").select("*").eq("id", Number(b.pedido)).maybeSingle();
      if (!p) throw new Error("pedido de avulso não achado no 360");
      if (p.exact_os) return json({ ok: true, os: p.exact_os, jaExistia: true });
      let clientId = p.importar ? 0 : (Number(p.exact_cliente) || 0);
      const doc = so(p.cliente_doc);
      if (!clientId) {
        if (doc.length < 11) throw new Error("CPF/CNPJ do cliente é obrigatório para importar do Tático");
        const antes = new Set((await buscar(token, doc)).filter(c => c.doc === doc).map(c => c.id));
        if (p.importar || !antes.size) await exact(token, "POST", "/clients/import", { document: doc });
        const depois = (await buscar(token, doc)).filter(c => c.doc === doc).sort((x, y) => y.id - x.id);
        // importou: usa o cadastro novo (o que acabou de chegar do Tático); senão, o mais recente
        const novo = depois.find(c => !antes.has(c.id)) || depois[0];
        if (!novo) throw new Error("cliente não encontrado no Exact nem no Tático com esse CPF/CNPJ");
        clientId = novo.id;
      }
      const r: any = await exact(token, "POST", "/ticket/assemble/single", {
        clientId, type: p.tipo_exact, value: Number(p.valor) || 0, notes: p.notas || "", priority: Number(p.prioridade) || 2, priorityReason: p.motivo_prioridade || "" });
      const os = Number(r?.id ?? r?.fieldReport?.id ?? r?.ticket?.id) || null;
      await sb.rpc("_mt_avulso_ok", { p_id: p.id, p: { os, cliente: clientId, resposta: JSON.stringify(r ?? null).slice(0, 1500) } });
      // traz para a fila do 360 na hora (sem esperar a próxima leitura do quadro)
      let naFila = false;
      if (os) {
        try {
          const d: any = await exact(token, "GET", `/ticket/assemble/${os}`);
          if (d && /^\d+$/.test(String(d.status))) d.status = ETAPA[Number(d.status)] || String(d.status);
          const { error } = await sb.rpc("_mt_os_aplicar", { p: [d] });
          naFila = !error;
        } catch { /* a leitura do quadro (a cada 30 min) traz depois */ }
      }
      await sb.from("exact_log").insert({ tipo: "mt-avulso", ok: !!os, detalhe: JSON.stringify({ pedido: p.id, os, clientId, naFila }).slice(0, 2000) });
      return json({ ok: !!os, os, clientId, naFila, ...(os ? {} : { erro: "o Exact respondeu sem o número do ticket" }) });
    }
    // desfazer uma finalização feita por engano: volta a O.S. para Pendente de agendamento no Exact
    if (b.acao === "reabrir") {
      const os = Number(b.os);
      const antes: any = await exact(token, "GET", `/ticket/assemble/${os}`);
      await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_PENDING_SCHEDULE" });
      const depois: any = await exact(token, "GET", `/ticket/assemble/${os}`);
      const st = /^\d+$/.test(String(depois?.status)) ? (ETAPA[Number(depois.status)] || String(depois.status)) : String(depois?.status);
      await sb.from("exact_log").insert({ tipo: "mt-reabrir", ok: st === "ASSEMBLE_PENDING_SCHEDULE", detalhe: JSON.stringify({ os, antes: antes?.status, depois: depois?.status, por: b.por || "" }) });
      return json({ ok: st === "ASSEMBLE_PENDING_SCHEDULE", antes: antes?.status, depois: st });
    }
    // reabrir em lote (reverter uma limpeza): uma O.S. por vez — PUT Pendente de agendamento, confere com GET e,
    // dando certo, desfaz a finalização no 360 (mt_os volta ao status anterior e sai de mt_finalizacao)
    if (b.acao === "reabrir_lote") {
      const oss: number[] = (Array.isArray(b.oss) ? b.oss : []).map(Number).filter(Boolean).slice(0, 60);
      const res: any[] = [];
      for (const os of oss) {
        try {
          await exact(token, "PUT", `/ticket/assemble/${os}`, { status: "ASSEMBLE_PENDING_SCHEDULE" });
          const depois: any = await exact(token, "GET", `/ticket/assemble/${os}`);
          const st = /^\d+$/.test(String(depois?.status)) ? (ETAPA[Number(depois.status)] || String(depois.status)) : String(depois?.status);
          const ok = st === "ASSEMBLE_PENDING_SCHEDULE";
          if (ok) {
            const { data: o } = await sb.from("mt_os").select("bruto").eq("id", os).maybeSingle();
            await sb.from("mt_os").update({ status: st, saiu_em: null, bruto: { ...(o?.bruto || {}), status: st } }).eq("id", os);
            await sb.from("mt_finalizacao").delete().eq("os_id", os);
          }
          res.push({ os, ok, st });
        } catch (e) { res.push({ os, ok: false, erro: String((e as Error)?.message || e).slice(0, 200) }); }
      }
      await sb.from("exact_log").insert({ tipo: "mt-reabrir-lote", ok: res.every(r => r.ok), detalhe: JSON.stringify({ por: b.por || "", res }).slice(0, 8000) });
      return json({ ok: true, res });
    }
    // Montador pediu assistência no app do 360 → o mesmo que o botão do app do Exact faz (lido em 09/12/2026 nos
    // pedidos do Acir e do Rafael Lucas):
    //   1) fotos/vídeos sobem como anexo do ticket ORIGINAL           POST /attachments (multipart)
    //   2) uma solicitação de peça no ticket original                  POST /parts-request
    //      { name, fieldReport:{connect:{id}}, PartsRequestProduct:{create:[{ partNumber, reason, product:{connect:{id}}, issueImages:{connect:[{id}]} }]} }
    //   3) "Enviar solicitações": o Exact abre o ticket de assistência POST /parts-request/approve
    //      (filho do original, coluna Assistência Técnica), move a solicitação para ele e avisa a assistência por e-mail.
    //   Depois a assistência informa o código da Assist. Téc. no Exact e o ticket vai para Aguardando Peça (como sempre).
    if (b.acao === "gerar_assist") {
      const idp = Number(b.pedido);
      const { data: p } = await sb.from("mt_assist_pedido").select("*").eq("id", idp).maybeSingle();
      if (!p) throw new Error("pedido de assistência não achado no 360");
      if (p.exact_assist_os) return json({ ok: true, assist: p.exact_assist_os, jaExistia: true });
      const os = Number(p.os_id);
      try {
        const tk: any = await exact(token, "GET", `/ticket/assemble/${os}`);
        const filhosAntes = new Set((tk?.childFieldReports || []).map((c: any) => Number(c?.id)));
        let prs: number[] = (p.exact_pr || []).map(Number).filter(Boolean);
        if (!prs.length) {
          // produto: o que o montador escolheu (pelo nome); senão o primeiro da O.S.
          const itens: any[] = (tk?.products || tk?.FieldReportProduct || []).map((x: any) => ({ id: Number(x?.product?.id ?? x?.productId), nome: String(x?.product?.description ?? x?.description ?? "") })).filter((x: any) => x.id);
          if (!itens.length) throw new Error("a O.S. não tem produto no Exact para ligar a solicitação");
          const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
          const esc = p.produto ? itens.find((x: any) => norm(x.nome) === norm(p.produto)) || itens.find((x: any) => norm(x.nome).includes(norm(p.produto)) || norm(p.produto).includes(norm(x.nome))) : null;
          const prod = esc || itens[0];
          // 1) anexos (fotos e vídeos) no ticket original
          const anexos: number[] = [];
          for (const path of (p.fotos || []) as string[]) {
            const { data: blob, error: ed } = await sb.storage.from("montagem").download(path);
            if (ed || !blob) throw new Error("não achei o arquivo no 360: " + (ed?.message || path));
            const nome = String(path).split("/").pop() || "arquivo";
            const fd = new FormData();
            fd.append("file", new Blob([await blob.arrayBuffer()], { type: blob.type || "application/octet-stream" }), nome);
            fd.append("referenceType", "ASSEMBLE"); fd.append("referenceId", "0"); fd.append("fieldReportId", String(os));
            const r = await fetch(API + "/attachments", { method: "POST", headers: { Authorization: "Bearer " + token }, body: fd });
            const txt = await r.text();
            if (!r.ok) throw new Error(`anexo ${nome} → ${r.status} ${txt.slice(0, 200)}`);
            let d: any = null; try { d = JSON.parse(txt); } catch { /* */ }
            const idA = Number((d && typeof d === "object" && "data" in d ? d.data : d)?.id) || 0;
            if (idA) anexos.push(idA);
          }
          // 2) solicitação de peça no ticket original
          const tipo = p.tipo === "peca" ? "Peça faltando" : p.tipo === "avaria" ? "Avaria / defeito" : "Assistência";
          // 29/12/2026: a peça escolhida pelo montador (no projeto 3D ou na lista de itens da venda) vai como nome e número da peça
          const pc: any = p.peca || {};
          const nomePeca = [pc.ambiente, pc.modulo, pc.nome].filter(Boolean).join(" › ");
          const pr: any = await exact(token, "POST", "/parts-request", {
            name: (nomePeca || p.produto || tipo).slice(0, 120),
            fieldReport: { connect: { id: os } },
            PartsRequestProduct: { create: [{ partNumber: String(pc.codigo || "").slice(0, 80), reason: `${tipo}: ${p.descricao}`.slice(0, 1000), product: { connect: { id: prod.id } },
              ...(anexos.length ? { issueImages: { connect: anexos.map(id => ({ id })) } } : {}) }] } });
          const prId = Number(pr?.id);
          if (!prId) throw new Error("o Exact não devolveu o número da solicitação de peça");
          prs = [prId];
          await sb.from("mt_assist_pedido").update({ exact_pr: prs }).eq("id", idp);
        }
        // 3) enviar as solicitações — igual à janela "Tipo de Solicitação" do Exact (lida no front em 16/12/2026):
        //    AUTOMATIC_REQUEST  = tira a peça deste ticket e abre um ticket NOVO em "Aguardando Peça"; o original segue
        //                         com o valor aprovado para pagamento (newTicketValue) e a assistência nasce com newPartsValue.
        //    INTEGRAL_SUPPORT   = move o ticket INTEIRO para a assistência (pagamento só depois). O próprio Exact usa este
        //                         quando o valor do ticket é zero. reason: TRANSPORT · MISSING · ASSEMBLER_ERROR · SELLER_ERROR ·
        //                         MEASURING_ERROR · FACTORY_ERROR.
        const valorTicket = (tk?.products || []).reduce((s: number, x: any) => s + (Number(x?.value) || 0), 0);
        const integral = !(valorTicket > 0);
        const motivo = p.tipo === "avaria" ? "TRANSPORT" : p.tipo === "peca" ? "MISSING" : "ASSEMBLER_ERROR";
        await exact(token, "POST", "/parts-request/approve", { partsRequestIds: prs, fieldReportId: os,
          type: integral ? "INTEGRAL_SUPPORT" : "AUTOMATIC_REQUEST", newTicketValue: integral ? 0 : Math.round(valorTicket * 100) / 100, newPartsValue: 0, reason: motivo });
        const dep: any = await exact(token, "GET", `/ticket/assemble/${os}`);
        // integral: a assistência é o próprio ticket (vai para a coluna de assistência); automática: o filho novo
        const novo = integral ? os : ((dep?.childFieldReports || []).map((c: any) => Number(c?.id)).filter((id: number) => id && !filhosAntes.has(id)).sort((a: number, b2: number) => b2 - a)[0] || null);
        let dono = "";
        if (novo && novo !== os) {
          try {
            // o ticket novo fica com o montador que pediu (igual ao app do Exact)
            const ch: any = await exact(token, "GET", `/ticket/assemble/${novo}`);
            if (tk?.ownerId && Number(ch?.ownerId) !== Number(tk.ownerId)) { await exact(token, "PUT", `/ticket/assemble/${novo}`, { ownerId: Number(tk.ownerId) }); dono = "ajustado"; }
            const ch2: any = await exact(token, "GET", `/ticket/assemble/${novo}`);
            if (ch2 && /^\d+$/.test(String(ch2.status))) ch2.status = ETAPA[Number(ch2.status)] || String(ch2.status);
            await sb.rpc("_mt_os_aplicar", { p: [ch2] });
          } catch { /* a leitura do quadro traz depois */ }
        }
        await sb.rpc("_mt_assist_exact_ok", { p_id: idp, p: { prs, assist: novo, erro: novo ? "" : "o Exact aceitou, mas não achei o ticket novo de assistência" } });
        await sb.from("exact_log").insert({ tipo: "mt-gerar-assist", ok: !!novo, detalhe: JSON.stringify({ pedido: idp, os, prs, assist: novo, dono }) });
        return json({ ok: !!novo, prs, assist: novo });
      } catch (e: any) {
        const m = String(e?.message || e).slice(0, 800);
        await sb.rpc("_mt_assist_exact_ok", { p_id: idp, p: { erro: m } });
        await sb.from("exact_log").insert({ tipo: "mt-gerar-assist", ok: false, detalhe: JSON.stringify({ pedido: idp, os, erro: m }) });
        return json({ ok: false, erro: m });
      }
    }
    // leitura: regiões (zonas) do Exact com os usuários (montadores), municípios e bairros de cada uma
    // (Regiões › Zonas do Exact). Grava no 360 (mt_exact_zona) só id, nome, municípios, bairros e id+nome dos
    // usuários — o Exact devolve o cadastro inteiro de cada usuário (inclusive dados de acesso): nada disso sai daqui.
    if (b.acao === "zonas") {
      const bruto: any[] = lista(await exact(token, "GET", "/routing-zones?includeInactive=true"));
      const zonas = bruto.map((z: any) => ({ id: z?.id, name: z?.name, type: z?.type, active: z?.active,
        users: (z?.users || []).map((u: any) => ({ id: u?.id, fullName: u?.fullName })),
        municipalities: (z?.municipalities || []).map((m: any) => ({ name: m?.name ?? m?.municipality?.name })),
        neighborhoods: (z?.neighborhoods || []).map((n: any) => ({ name: n?.name ?? n?.neighborhood?.name })) }))
        .filter((z: any) => z.id && z.type === "ASSEMBLE");
      if (!zonas.length) throw new Error("o Exact não devolveu nenhuma zona de montagem");
      const { data: n, error } = await sb.rpc("_mt_zonas_aplicar", { p: zonas });
      if (error) throw new Error(error.message);
      await sb.from("exact_log").insert({ tipo: "mt-zonas", ok: true, detalhe: JSON.stringify({ zonas: zonas.length, por: b.por || "" }) });
      return json({ ok: true, zonas: n });
    }
    // senioridade dos montadores (Exact › Montadores): 1 Sênior, 2 Pleno, 3 Júnior. O Exact não deixa agendar
    // montador de senioridade MENOR que a do ticket (seniorityId do montador > seniorityId do ticket).
    // Só id, nome, ativo e senioridade saem daqui (a API devolve o cadastro inteiro, com dados de acesso).
    if (b.acao === "senioridade") {
      const [us, niveis] = await Promise.all([
        exact(token, "GET", "/users?moduleName=ASSEMBLE_APP&permission=USER"),
        exact(token, "GET", "/seniority").catch(() => [])]);
      const montadores = lista(us).map((u: any) => ({ id: Number(u?.id), nome: t(u?.fullName), ativo: u?.active !== false,
        senioridade: u?.seniorityId ?? u?.seniority?.id ?? null })).filter((u: any) => u.id);
      const { data: n, error } = await sb.rpc("_mt_senioridade_aplicar", { p: montadores });
      if (error) throw new Error(error.message);
      return json({ ok: true, montadores: montadores.length, gravados: n,
        niveis: lista(niveis).map((x: any) => ({ id: x?.id, nome: x?.name })) });
    }
    // aprovações: a MESMA lista da janela "Aprovar análises" do Exact (Conclusão inicial/final = startDate/endDate).
    // Só leitura. Campos simples de cada ticket (sem objetos aninhados).
    if (b.acao === "analise") {
      const q = new URLSearchParams();
      if (b.de && b.ate) { q.set("startDate", String(b.de)); q.set("endDate", String(b.ate)); }
      if (b.dono) q.set("ownerId", String(b.dono));
      const r: any = await exact(token, "GET", `tickets/assemble/analysis-approval?${q}`.replace(/^/, "/"));
      const lst: any[] = Array.isArray(r?.tickets) ? r.tickets : lista(r);
      const simples = (o: any) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v === null || typeof v !== "object"));
      return json({ ok: true, n: lst.length, tickets: lst.map(simples) });
    }
    // pagamento: a MESMA lista da janela "Aprovação de pagamento por montador" do Exact (só leitura)
    if (b.acao === "pagamento") {
      const q = new URLSearchParams({ status: "ASSEMBLE_APPROVED", forPayment: "1", pageSize: "10000" });
      if (b.de && b.ate) { q.set("startDate", String(b.de)); q.set("endDate", String(b.ate)); }
      const r: any = await exact(token, "GET", `/tickets/assemble/?${q}`);
      const lst: any[] = Array.isArray(r?.tickets) ? r.tickets : lista(r);
      const tickets = lst.map((x: any) => ({ id: x.id, titulo: x.title, externo: x.externalId, dono: x.owner?.fullName || x.ownerName || null, ownerId: x.ownerId,
        produtos: (x.products || []).reduce((s: number, p: any) => s + Number(p?.value || 0), 0),
        adicionais: (x.PaymentAdditions || []).filter((a: any) => String(a?.status) === "APPROVED").reduce((s: number, a: any) => s + Number(a?.value || 0), 0),
        pendentes: (x.PaymentAdditions || []).filter((a: any) => String(a?.status) !== "APPROVED").length,
        montagem: x.EventsAssemble?.[0]?.start || null, finalizado: x.finishedAt || null, status: x.status }));
      await sb.from("exact_log").insert({ tipo: "mt-pagamento-lista", ok: true, detalhe: JSON.stringify({ de: b.de, ate: b.ate, n: tickets.length }) });
      return json({ ok: true, n: tickets.length, tickets });
    }
    // assistência com peça: só LEITURA — situação do pedido de peça, dono (montador) e a O.S. de origem.
    // Sem dados pessoais do cliente: devolve chaves, status, datas, nomes de produto e de montador.
    if (b.acao === "assist") {
      const ids: number[] = (b.oss || []).map(Number).filter((x: number) => x > 0).slice(0, 40);
      const simples = (o: any) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v === null || typeof v !== "object"));
      const out: any[] = [];
      for (const id of ids) {
        try {
          const d: any = await exact(token, "GET", `/ticket/assemble/${id}`);
          const pr = Array.isArray(d?.PartsRequest) ? d.PartsRequest : d?.PartsRequest ? [d.PartsRequest] : [];
          out.push({ id, status: ETAPA[Number(d?.status)] || d?.status, ownerId: d?.ownerId, dono: d?.owner?.fullName || null, original: d?.originalRequesterId,
            pai: d?.parentFieldReportId, paiDono: d?.parentFieldReport?.owner?.fullName || d?.parentFieldReport?.ownerId || null, paiStatus: d?.parentFieldReport?.status ?? null,
            idAssistTec: d?.idAssistTec, motivo: d?.reasonAssistTec, updatedAt: d?.updatedAt,
            pecas: pr.map((x: any) => ({ ...simples(x), itens: Array.isArray(x?.products || x?.PartsRequestProducts) ? (x.products || x.PartsRequestProducts).map((y: any) => ({ ...simples(y), produto: y?.product?.description || y?.description || null })) : undefined })),
            hist: (d?.history || []).map((h: any) => ({ a: h?.action, d: h?.actionDescription, em: h?.createdAt, por: h?.user?.fullName })).slice(-15),
            filhos: (d?.childFieldReports || []).map((c: any) => ({ id: c?.id, status: c?.status, ownerId: c?.ownerId })) });
        } catch (x: any) { out.push({ id, erro: String(x.message || x).slice(0, 200) }); }
      }
      return json({ ok: true, oss: out });
    }
    return json({ ok: false, erro: "ação desconhecida" }, 400);
  } catch (e: any) {
    const m = String(e?.message || e).slice(0, 800);
    if (b.acao === "criar" && b.pedido) { try { await sb.rpc("_mt_avulso_ok", { p_id: Number(b.pedido), p: { erro: m } }); } catch { /* */ } }
    await sb.from("exact_log").insert({ tipo: "mt-avulso-" + (b.acao || "?"), ok: false, detalhe: m.slice(0, 2000) });
    return json({ ok: false, erro: m }, 200);
  }
});

