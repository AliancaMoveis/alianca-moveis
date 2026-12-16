// Montagem · calendário do Exact → 360 (SÓ LEITURA).
//
// A agenda da montagem no Exact é GET /events/assemble: um evento por montador por dia, e cada evento
// carrega a O.S. inteira (produtos, histórico) e até o usuário do montador — com o HASH DA SENHA dele.
// A rota devolve todos os eventos desde 2025 (~72 MB, ~26 mil) e ignora filtro de data; só
// ?assemblerId=N filtra. Por isso a leitura é em FLUXO: cada evento é fechado por contagem de chaves,
// vira um objeto pequeno e o resto é descartado. O usuário do evento é lido só para pegar o nome e
// NUNCA é guardado nem devolvido.
//
// Corpo: { acao:"calendario", dias_atras?:45 }  → lê, grava a janela [hoje-dias_atras, ∞) e remove o que sumiu do Exact
//        { acao:"amostra", n?:2 }               → lê e devolve poucos eventos já enxutos (sem usuário), sem gravar
//        { acao:"sonda", rota }                 → diagnóstico de rota de agenda (corta em 3 MB)
// Cabeçalho: x-exact-segredo (exact_config.segredo). A chave do Exact fica no segredo EXACT_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://alianca-api.ddnsking.com/api";
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
const PERMITIDA = /^\/(events|event|agenda|agendas|calendar|calendars|assemblers|assembler|tickets\/assemble)([\/?][A-Za-z0-9\/_\-?=&.:%,+]*)?$/;

/** o evento do Exact → o que o 360 guarda. Sem nada do usuário além do nome. */
function enxuto(e: any) {
  const fr = e?.fieldReport || {};
  const usuario = Object.values(e || {}).find((v: any) => v && typeof v === "object" && !Array.isArray(v) && "fullName" in (v as any)) as any;
  const prods: any[] = Array.isArray(fr.products) ? fr.products : [];
  const nProj = prods.filter((x) => x?.product?.type === "COMPOSED_PRODUCT").length;
  const nPron = prods.filter((x) => x?.product?.type && x.product.type !== "COMPOSED_PRODUCT").length;
  const titulo = String(fr.title || e.description || "");
  const tipo = /^S\.A\.A\./i.test(titulo) ? "avulsa" : /^S\.A\./i.test(titulo) || /Assist\.? ?T[ée]c/i.test(titulo) ? "assistencia" : "normal";
  const desc = String(e.description || "");
  const partes = desc.split("|").map((x) => x.trim());
  return {
    id: e.id, assembler_id: e.assemblerId, montador: usuario?.fullName ?? null, manutencao: !!usuario?.isMaintenance,
    os_id: e.fieldReportId ?? null, externo: fr.externalId ?? null, venda: fr.saleId != null ? String(fr.saleId) : null,
    cliente: partes.length > 1 ? partes[1] : null, descricao: desc.slice(0, 300), notas: e.notes ? String(e.notes).slice(0, 500) : null,
    status: fr.status ?? null, tipo, classe: nProj && nPron ? "misto" : nProj ? "projetado" : nPron ? "pronta" : null,
    inicio: e.start, fim: e.end,
  };
}

/** lê o array "data" evento por evento, sem JSON.parse do corpo inteiro */
async function lerEventos(token: string, rota: string, aoEvento: (e: any) => Promise<void> | void) {
  const r = await fetch(API + rota, { headers: { Authorization: "Bearer " + token } });
  if (!r.ok || !r.body) throw new Error(`GET ${rota} → ${r.status}`);
  const rd = r.body.getReader(); const dec = new TextDecoder();
  let achouLista = false, prefixo = "", prof = 0, emStr = false, esc = false, buf = "", total = 0;
  while (true) {
    const { done, value } = await rd.read();
    if (done) break;
    const s = dec.decode(value, { stream: true });
    let ini = 0; // começo do trecho do evento corrente dentro de s
    for (let i = 0; i < s.length; i++) {
      if (!achouLista) {
        prefixo += s[i]; if (prefixo.length > 40) prefixo = prefixo.slice(-40);
        if (s[i] === "[" && /"data"\s*:\s*\[$/.test(prefixo)) { achouLista = true; prof = 0; ini = i + 1; }
        continue;
      }
      const c = s[i];
      if (emStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') emStr = false; continue; }
      if (c === '"') { emStr = true; continue; }
      if (c === "{") { if (prof === 0) { buf = ""; ini = i; } prof++; }
      else if (c === "}") {
        prof--;
        if (prof === 0) { buf += s.slice(ini, i + 1); ini = i + 1; total++; let ev: any = null; try { ev = JSON.parse(buf); } catch { /* evento ilegível: pula */ } buf = ""; if (ev) await aoEvento(ev); }
      }
    }
    if (achouLista && prof > 0) { buf += s.slice(ini); }
  }
  return total;
}

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cfg } = await sb.from("exact_config").select("segredo, ler_ativo").eq("id", 1).single();
  if (!cfg || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  if (!cfg.ler_ativo) return json({ ok: false, erro: "leitura do Exact desligada" });
  const b = await req.json().catch(() => ({} as any));
  try {
    if (b.acao === "calendario" || b.acao === "amostra") {
      const t0 = Date.now(); const desde = new Date().toISOString();
      const janela = new Date(Date.now() - (Math.min(Math.max(Number(b.dias_atras) || 45, 1), 400)) * 864e5).toISOString();
      const rota = b.acao === "calendario" && Number(b.montador) > 0 ? `/events/assemble?assemblerId=${Number(b.montador)}` : "/events/assemble";
      let lote: any[] = [], lidos = 0, naJanela = 0, gravados = 0; const amostra: any[] = []; const nomes = new Set<string>();
      const gravar = async () => {
        if (!lote.length) return;
        const { data, error } = await sb.rpc("_mt_evento_aplicar", { p: lote });
        if (error) throw new Error(error.message);
        gravados += Number(data?.gravados) || 0; lote = [];
      };
      lidos = await lerEventos(token, rota, async (e) => {
        if (!e?.end || e.end < janela) return;
        naJanela++;
        const x = enxuto(e);
        if (x.montador) nomes.add(x.montador);
        if (b.acao === "amostra") { if (amostra.length < (Number(b.n) || 2)) amostra.push(x); return; }
        lote.push(x);
        if (lote.length >= 300) await gravar();
      });
      if (b.acao === "amostra") return json({ ok: true, lidos, naJanela, montadores: nomes.size, amostra });
      await gravar();
      // só fecha a janela quando leu o Exact inteiro: se a conexão caísse no meio, apagaria evento bom
      let saiu = 0;
      if (lidos > 0 && !(Number(b.montador) > 0)) {
        const { data, error } = await sb.rpc("_mt_evento_fechar", { p_desde: desde, p_janela: janela });
        if (error) throw new Error(error.message);
        saiu = Number(data) || 0;
      }
      const res = { ok: true, lidos, naJanela, gravados, saiu, montadores: nomes.size, segundos: Math.round((Date.now() - t0) / 1000) };
      await sb.from("exact_log").insert({ tipo: "assemble-cal", ok: true, detalhe: JSON.stringify(res) });
      return json(res);
    }

    // as agendas do checklist no Exact (uma por projetista) com a cor que o time já conhece
    if (b.acao === "agendas") {
      const r = await fetch(API + "/agenda", { headers: { Authorization: "Bearer " + token } });
      let d: any = await r.json(); if (d && !Array.isArray(d) && "data" in d) d = d.data;
      return json({ ok: r.ok, agendas: (Array.isArray(d) ? d : []).map((x: any) => ({ id: x.id, title: x.title, color: x.color })) });
    }

    // Montador novo no 360 que ainda não tem nada no calendário do Exact: liga pelo cadastro de usuários do Exact
    // (login igual ao do 360, ou nome igual). Só id, nome, login e ativo saem daqui — nada de senha.
    if (b.acao === "amarrar_usuarios") {
      const r = await fetch(API + "/users", { headers: { Authorization: "Bearer " + token } });
      let d: any = await r.json(); if (d && !Array.isArray(d) && "data" in d) d = d.data;
      const lista = (Array.isArray(d) ? d : []).map((u: any) => ({ id: u.id, nome: u.fullName ?? null, login: u.email ?? null, ativo: u.active !== false }));
      const { data, error } = await sb.rpc("mt_amarrar_por_usuarios", { p_usuarios: lista });
      if (error) return json({ ok: false, erro: error.message });
      return json({ ok: true, lidos: lista.length, resultado: data });
    }

    if (b.acao === "sonda") {
      const rota = String(b.rota || "");
      if (!PERMITIDA.test(rota)) return json({ erro: "rota não permitida" }, 400);
      const r = await fetch(API + rota, { headers: { Authorization: "Bearer " + token } });
      const rd = r.body!.getReader(); const dec = new TextDecoder();
      let txt = "", lidos = 0, cortou = false;
      while (true) {
        const { done, value } = await rd.read();
        if (done || !value) break;
        lidos += value.length; txt += dec.decode(value, { stream: true });
        if (lidos > 3_000_000) { cortou = true; await rd.cancel(); break; }
      }
      // sem trechos crus: o corpo pode trazer dados de usuário. Só a forma.
      let forma: any = null;
      if (!cortou) { try { let d: any = JSON.parse(txt); if (d && !Array.isArray(d) && "data" in d) d = d.data; forma = { ehArray: Array.isArray(d), qtd: Array.isArray(d) ? d.length : null, chaves: d && typeof d === "object" ? Object.keys(Array.isArray(d) ? (d[0] || {}) : d).slice(0, 40) : null }; } catch { /* não é json */ } }
      return json({ ok: r.ok, status: r.status, rota, bytes: lidos, cortou, forma });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e: any) {
    const erro = String(e?.message || e).slice(0, 1000);
    await sb.from("exact_log").insert({ tipo: "assemble-cal", ok: false, detalhe: erro });
    return json({ ok: false, erro });
  }
});
