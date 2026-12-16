// ALIANÇA 360 · Assistente da montagem/frete/financeiro (só leitura) — por enquanto só para quem tem o acesso
// "assistente_montagem" (Patrícia do controle) e a Gestão. Consulta o banco do 360 e a API do Exact ao vivo.
// Chamado pelo app com o login da pessoa (JWT). Nada de senha/hash/token sai daqui.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const limpa = (o: any): any => Array.isArray(o) ? o.map(limpa) : o && typeof o === "object"
  ? Object.fromEntries(Object.entries(o).filter(([k]) => !/pass|hash|token|secret/i.test(k)).map(([k, v]) => [k, limpa(v)])) : o;
const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
// 1ª quinzena = 10 a 24 (paga dia 25) · 2ª = 25 a 09 do mês seguinte (paga dia 10) — igual à tela de Montagem
function quinzenaDe(d0: string) {
  const [y, m, d] = d0.slice(0, 10).split("-").map(Number);
  if (d >= 10 && d <= 24) return { ref: `${y}-${String(m).padStart(2, "0")}-1`, de: iso(y, m - 1, 10), ate: iso(y, m - 1, 24), paga_em: iso(y, m - 1, 25) };
  const b = d >= 25 ? new Date(Date.UTC(y, m - 1, 1)) : new Date(Date.UTC(y, m - 2, 1));
  const by = b.getUTCFullYear(), bm = b.getUTCMonth();
  return { ref: `${by}-${String(bm + 1).padStart(2, "0")}-2`, de: iso(by, bm, 25), ate: iso(by, bm + 1, 9), paga_em: iso(by, bm + 1, 10) };
}
function quinzenaRef(ref: string) { const [y, m, n] = ref.split("-").map(Number); return quinzenaDe(iso(y, m - 1, n === 1 ? 10 : 25)); }
const ondeEfet = (e: any) => e.excluido_em ? "Excluída (não aparece mais na tela)" :
  e.nao_pagar_em ? "Marcada para NÃO pagar" + (e.nao_pagar_motivo ? ` (${e.nao_pagar_motivo})` : "") :
  /pagamento efetuado/i.test(e.status) ? "Pagamento efetuado" : e.aprovado_em ? "Aprovada — entra no fechamento da quinzena" : e.status;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") || "";
  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // conferência interna (servidor): mesmo segredo das outras funções do Exact
  const seg = req.headers.get("x-exact-segredo");
  let interno = false;
  if (seg) { const { data: cfg } = await sb.from("exact_config").select("segredo").eq("id", 1).maybeSingle(); interno = !!cfg?.segredo && seg === cfg.segredo; }
  if (!interno) {
    const { data: pode, error: ep } = await user.rpc("pode_assistente_montagem");
    if (ep || !pode) return json({ erro: "Esse assistente não está liberado para o seu acesso." }, 403);
  }
  const tok = Deno.env.get("EXACT_TOKEN")!;
  const exact = async (rota: string) => { try { const r = await fetch(API + rota, { headers: { Authorization: "Bearer " + tok } }); return r.ok ? limpa(await r.json()) : null; } catch { return null; } };
  const b: any = await req.json().catch(() => ({}));
  const acao = String(b.acao || ""); const a = b.args || {};
  const nomeFret = async () => { const { data } = await sb.from("frete_freteiros").select("id,apelido,tipo,montador_nome,cod_transp,ativo"); return new Map((data || []).map((f: any) => [f.id, f])); };
  const nomeUser = async (ids: string[]) => { const l = [...new Set(ids.filter(Boolean))]; if (!l.length) return new Map(); const { data } = await sb.from("usuarios").select("id,nome").in("id", l); return new Map((data || []).map((p: any) => [p.id, p.nome])); };
  const fechDe = async (chaves: string[]) => {
    const out = new Map<string, string>(); if (!chaves.length) return out;
    const { data } = await sb.from("montagem_fech_itens").select("ordens,fechamento_id,montagem_fechamentos!inner(referencia,ativo)").eq("montagem_fechamentos.ativo", true);
    for (const it of data || []) { const t = JSON.stringify(it.ordens || ""); for (const c of chaves) if (t.includes(c)) out.set(c, (it as any).montagem_fechamentos?.referencia); }
    return out;
  };
  const efet = async (rows: any[]) => {
    const f = await fechDe(rows.map(e => e.chave));
    return rows.map(e => { const d = e.data_finalizacao || e.data_montagem; const q = d ? quinzenaDe(d) : null;
      return { tela: "Montagem › Montagens efetivadas e pagamento", chave: e.chave, os: e.os, montador: e.montador, tipo: e.tipo, origem: e.origem, descricao: e.descricao, valor: Number(e.total) || 0,
        data_conta: d, quinzena: q ? `${q.ref} (${q.de} a ${q.ate}, paga ${q.paga_em})` : null, situacao: ondeEfet(e), status_exact: e.status,
        lancado_por: e.criado_por, aprovado_por: e.aprovado_por, aprovado_em: e.aprovado_em, no_fechamento: f.get(e.chave) || null }; });
  };

  try {
    // ---------- procura qualquer número/nome: romaneio, processo, O.S., venda, cliente, montador ----------
    if (acao === "buscar") {
      const t = String(a.texto || "").replace(/[,()*%"\\]/g, " ").replace(/\s+/g, " ").trim(); if (t.length < 3) return json({ erro: "Diga um número ou nome com pelo menos 3 letras." });
      const num = t.replace(/\D/g, ""); const ehNum = num.length >= 4 && num.length >= t.replace(/\s/g, "").length - 1;
      const norm = (x: any) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const pal = norm(t).split(" ").filter(w => w.length >= 3); const temTudo = (o: any) => ehNum || pal.every(w => norm(JSON.stringify(o)).includes(w));
      const like = `%${ehNum ? t : (pal.sort((x, y) => y.length - x.length)[0] || t)}%`; const res: any = {};
      const fr = await nomeFret();
      // fretes (romaneios do Tático e manuais)
      let romList: any[] = [];
      if (ehNum) { const { data } = await sb.from("frete_tat_rom").select("id,romaneio,data,freteiro_id,transportadora,valor_entregas,km,valor_km,modo,itens,conferido,mes,envio_chave,envio_em,atualizado_por,obs")
        .or(`romaneio.eq.${num},romaneio.eq.M${num},itens.cs.[{"venda":"${num}"}]`).limit(15); romList = data || []; }
      else { const { data } = await sb.rpc("_asst_rom_por_texto", { p: like.slice(1, -1) }); romList = (data || []).filter(temTudo); }
      const us = await nomeUser(romList.map((r: any) => r.atualizado_por));
      res.fretes = romList.map((r: any) => { const f: any = fr.get(r.freteiro_id); const itens = (r.itens || []) as any[];
        const tot = r.modo === "total" ? Number(r.valor_entregas) || 0 : itens.reduce((s, i) => s + (Number(i.valor) || 0), 0) + (Number(r.km) || 0) * (Number(r.valor_km) || 0);
        return { tela: f && f.tipo !== "entrega" ? "Fretes › Lançar e fechar fretes (Tático) — no card do freteiro, mês " + (r.mes || "?") + "; enviado à quinzena aparece em Montagem › Montagens efetivadas e pagamento" : "Fretes › Lançar e fechar fretes (Tático) — mês " + (r.mes || "?"),
          romaneio: r.romaneio, data: r.data, freteiro: f?.apelido || r.transportadora, tipo_freteiro: f?.tipo, valor: r2(tot), conferido: r.conferido, mes: r.mes,
          enviado_quinzena: r.envio_chave ? { em: r.envio_em, chave: r.envio_chave } : null, lancado_por: us.get(r.atualizado_por) || null,
          clientes: itens.slice(0, 8).map(i => ({ cliente: i.cliente, venda: i.venda || null, valor: i.valor ?? null })) }; });
      // montagens / ordens avulsas na tela de pagamento
      const orEf = ehNum ? `chave.ilike.%${num}%,os.ilike.%${num}%,descricao.ilike.%${num}%` : `montador.ilike.${like},descricao.ilike.${like},os.ilike.${like}`;
      const { data: ef0 } = await sb.from("montagem_efet").select("*").or(orEf).order("data_montagem", { ascending: false }).limit(200); const ef = (ef0 || []).filter(temTudo).slice(0, 25);
      // chave AVULSA de romaneio enviado
      const chavesEnv = res.fretes.map((x: any) => x.enviado_quinzena?.chave).filter(Boolean);
      let ef2: any[] = []; if (chavesEnv.length) { const { data } = await sb.from("montagem_efet").select("*").in("chave", chavesEnv); ef2 = data || []; }
      const todosEf = [...(ef || []), ...ef2.filter(x => !(ef || []).some((y: any) => y.chave === x.chave))];
      res.pagamento_montagem = await efet(todosEf);
      // O.S. de montagem/assistência (cópia do Exact no 360)
      const orOs = ehNum ? `id.eq.${num},externo.eq.${num},venda.eq.${num},titulo.ilike.%${num}%` : `cliente.ilike.${like},owner_nome.ilike.${like},titulo.ilike.${like}`;
      const { data: os } = await sb.from("mt_os").select("id,externo,venda,titulo,status,tipo,cliente,owner_nome,valor,horas,criado_exact").or(orOs).order("criado_exact", { ascending: false }).limit(60).then((r: any) => ({ ...r, data: (r.data || []).filter(temTudo).slice(0, 12) }));
      res.os = (os || []).map((o: any) => ({ tela: "Montagem › Buscar (ficha da O.S.)", os: o.id, numero: o.externo, venda: o.venda, titulo: o.titulo, status: o.status, tipo: o.tipo, montador: o.owner_nome, valor_montador: o.valor != null ? r2(Number(o.valor)) : null, criada: o.criado_exact }));
      const { data: ag } = await sb.from("mt_agendamento").select("os_id,etapa,montador_nome,dias,exact_estado").in("os_id", (os || []).map((o: any) => o.id));
      for (const o of res.os) { const g = (ag || []).find((x: any) => x.os_id === o.os); if (g) o.agendamento_360 = { etapa: g.etapa, montador: g.montador_nome, dias: g.dias, no_exact: g.exact_estado }; }
      // avulsos e pedidos de peça
      const { data: av } = await sb.from("mt_avulso").select("id,cliente,pedido,exact_os,exact_estado,valor,criado_por,criado_em,notas").or(ehNum ? `pedido.ilike.%${num}%,exact_os.eq.${num}` : `cliente.ilike.${like}`).limit(10);
      res.avulsos = (av || []).map((x: any) => ({ tela: "Montagem › Avulsos", ...x }));
      return json(res);
    }

    // ---------- tudo de um montador / freteiro numa quinzena ----------
    if (acao === "quinzena") {
      const q = /^\d{4}-\d{2}-[12]$/.test(a.ref || "") ? quinzenaRef(a.ref) : quinzenaDe(new Date().toISOString().slice(0, 10));
      let qy = sb.from("montagem_efet").select("*").is("excluido_em", null).or(`and(data_finalizacao.gte.${q.de},data_finalizacao.lte.${q.ate}),and(data_finalizacao.is.null,data_montagem.gte.${q.de},data_montagem.lte.${q.ate})`).limit(1000);
      if (a.montador) qy = qy.ilike("montador", `%${a.montador}%`);
      const { data, error } = await qy; if (error) return json({ erro: error.message });
      const l = await efet(data || []);
      const por: Record<string, any> = {};
      for (const e of l) { const g = (por[e.montador] = por[e.montador] || { montador: e.montador, ordens: 0, total: 0, aprovado: 0, aguardando: 0, nao_pagar: 0 });
        g.ordens++; g.total = r2(g.total + e.valor); if (/não pagar/i.test(e.situacao)) g.nao_pagar = r2(g.nao_pagar + e.valor); else if (/aprovada|efetuado/i.test(e.situacao)) g.aprovado = r2(g.aprovado + e.valor); else g.aguardando = r2(g.aguardando + e.valor); }
      const { data: fe } = await sb.from("montagem_fechamentos").select("referencia,total,a_pagar,criado_em,enviado_fin_em").eq("ativo", true).eq("referencia", q.ref);
      return json({ quinzena: q, fechamento: fe?.[0] || null, por_montador: Object.values(por).sort((x: any, y: any) => y.total - x.total), ordens: a.montador ? l.slice(0, 80) : undefined,
        obs: "Para a lista de ordens, peça a quinzena com o nome do montador." });
    }

    // ---------- fretes de um freteiro no mês ----------
    if (acao === "fretes_mes") {
      const mes = /^\d{4}-\d{2}$/.test(a.mes || "") ? a.mes : new Date().toISOString().slice(0, 7);
      const fr = await nomeFret(); const alvo = String(a.freteiro || "").toLowerCase();
      const ids = [...fr.values()].filter((f: any) => !alvo || String(f.apelido).toLowerCase().includes(alvo) || String(f.montador_nome || "").toLowerCase().includes(alvo)).map((f: any) => f.id);
      const { data } = await sb.from("frete_tat_rom").select("romaneio,data,freteiro_id,valor_entregas,km,valor_km,modo,itens,conferido,mes,envio_chave").eq("mes", mes).in("freteiro_id", ids.length ? ids : [-1]).order("data");
      const por: Record<string, any> = {};
      for (const r of data || []) { const f: any = fr.get(r.freteiro_id); const itens = (r.itens || []) as any[];
        const tot = r.modo === "total" ? Number(r.valor_entregas) || 0 : itens.reduce((s, i) => s + (Number(i.valor) || 0), 0) + (Number(r.km) || 0) * (Number(r.valor_km) || 0);
        const g = (por[f?.apelido || r.freteiro_id] = por[f?.apelido || r.freteiro_id] || { freteiro: f?.apelido, tipo: f?.tipo, romaneios: 0, total: 0, conferidos: 0, sem_valor: 0, enviados_quinzena: 0, lista: [] as any[] });
        g.romaneios++; g.total = r2(g.total + tot); if (r.conferido) g.conferidos++; if (!tot) g.sem_valor++; if (r.envio_chave) g.enviados_quinzena++;
        g.lista.push({ romaneio: r.romaneio, data: r.data, valor: r2(tot), conferido: r.conferido, enviado: !!r.envio_chave }); }
      const { data: env } = await sb.from("frete_envios_fin").select("mes,data_pagamento,total,enviado_em").eq("ativo", true).eq("mes", mes + "-01");
      return json({ mes, enviado_ao_financeiro: env?.[0] || null, freteiros: Object.values(por).map((g: any) => ({ ...g, lista: alvo ? g.lista : undefined })) });
    }

    // ---------- O.S. ao vivo no Exact ----------
    if (acao === "exact_os") {
      const n = Number(String(a.os || "").replace(/\D/g, "")); if (!n) return json({ erro: "Informe o número da O.S." });
      let id = n; const { data: o } = await sb.from("mt_os").select("id").or(`id.eq.${n},externo.eq.${n}`).limit(1); if (o?.[0]) id = o[0].id;
      const t: any = await exact(`/ticket/assemble/${id}`);
      if (!t) return json({ erro: "O Exact não devolveu essa O.S. agora." });
      const fr = t.data || t;
      const hist = (fr.history || []).slice(-12).map((h: any) => ({ em: h.createdAt, quem: h.user?.fullName ?? null, o_que: h.description ?? h.action ?? h.status ?? null }));
      return json({ os: fr.id, numero: fr.externalId, titulo: fr.title, status: fr.status, venda: fr.saleId, montador: fr.owner?.fullName ?? null, criada: fr.createdAt, finalizada: fr.finishedAt,
        prioridade: fr.priority, motivo_indisponivel: fr.assembleUnavailableReason, observacoes: fr.notes,
        produtos: (fr.products || []).slice(0, 30).map((p: any) => ({ produto: p.product?.description, qtd: p.quantity, valor: p.value })),
        adicionais: (fr.PaymentAdditions || []).map((x: any) => ({ descricao: x.description, valor: x.value, status: x.status })),
        agenda: (fr.EventsAssemble || []).map((e: any) => ({ inicio: e.start, fim: e.end, montador_id: e.assemblerId })), historico: hist });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e: any) { return json({ erro: String(e?.message || e).slice(0, 500) }); }
});
