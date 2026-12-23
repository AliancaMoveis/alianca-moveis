// Montagem · espelho do quadro operacional do Exact → mt_os  +  arquivos do projeto
//
// A listagem paginada /tickets/assemble?status=…&pageSize=100&page=N já traz cliente, dois telefones,
// endereço de entrega com CEP, produtos com assemblyTime, owner e eventos — ~3,9 KB por O.S.
//
// Vive separada da função `exact` de propósito: aquela é infraestrutura do checklist, em produção,
// e um erro aqui não pode derrubar o agendamento de ninguém.
//
// 01/12/2026 — ARQUIVOS DO PROJETO. O 360 dizia "imagem não localizada" porque procurava uma URL
// que não existe nessa rota. O caminho certo, lido no próprio front do Exact, são DUAS chamadas:
//   1) GET /attachments-legacy/{venda}       → [{id, originalFileName, createdAt, pdfOrientation}]  SEM url
//   2) GET /attachment/download-legacy/{id}  → {type:"Buffer",data:[bytes]}  ← o arquivo em si
// O Exact não devolve link: devolve o conteúdo, e em JSON — um PDF de 370 KB chega como 1,3 MB de
// números. Ler isso com JSON.parse estourava a memória nos arquivos grandes (era a causa das falhas),
// então aqui os bytes são lidos em fluxo, dígito por dígito, direto para um Uint8Array.
// Depois de baixado uma vez o arquivo fica no bucket "montagem" e é servido por URL assinada — abre
// mesmo se o Exact estiver fora do ar. Não vai para o "anexos": lá só entram imagem, vídeo e PDF.
//
// ⚠ TRAVA DO ORÇAMENTO (01/12/2026) — a mesma regra já validada na função medida-arquivos:
// o Exact marca o desenho do ambiente como pdfOrientation "landscape" e o ORÇAMENTO como
// "portrait". Só sai daqui imagem ou PDF em paisagem. PDF em retrato NUNCA — é o orçamento, com os
// valores que o cliente pagou, e montador não pode ver isso. A trava vale na listagem E no link:
// se algo entrou antes da regra existir, é apagado do bucket na primeira passagem.
// A relação de peças que o montador PRECISA sai de outro caminho: o leitor de listagem do Promob
// (src/lib/listagemPromob.ts), que lê o mesmo documento e descarta preço, desconto e total.
//
// 17/12/2026 — IMAGENS EXTRAS: o suporte sobe imagens no 360 (mt_arquivo origem "360", legacy_id negativo).
// Elas não existem no Exact e nunca são apagadas pela limpeza; imagem tirada da montagem (oculto) não sai daqui.
//
// O que também NÃO é baixado: .promob, .skp, .dwg, .xml e afins — arquivo-fonte do projetista.
// São ~6,8 MB cada, o navegador não abre, e o XML do Promob carrega valores. Ficam listados em
// "fonte" para ninguém achar que o 360 esconde algo; quem precisa deles abre no Exact.
//
// Corpo: { acao:"sincronizar", status? } → varre a coluna INTEIRA e marca o que saiu dela
//        { acao:"varrer", status, page?, paginas?, pageSize? } → varre por partes
//        { acao:"colunas" }  → só lê o quadro e devolve o tamanho de cada coluna
//        { acao:"arquivos", os:118244, lote?, listar? } → arquivos do projeto daquela O.S.
// Cabeçalho: x-exact-segredo (exact_config.segredo). A chave do Exact fica no segredo EXACT_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://api-alianca.codr.software/api";
const BUCKET = "montagem";
const TETO = 20 * 1024 * 1024; // por arquivo; acima disso fica só no Exact
const FONTE = /\.(promob|skp|dwg|dxf|3ds|max|zip|rar|7z|exe|xml)$/i;
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

const COLUNAS = [
  "ASSEMBLE_PENDING_SCHEDULE", "ASSEMBLE_PENDING", "ASSEMBLE_WAITING_PARTS",
  "ASSEMBLE_WAITING_ANALYSIS", "ASSEMBLE_PENDING_ADDITION_APPROVEMENT", "ASSEMBLE_TECHNICAL_ASSISTANCE",
  "ASSEMBLE_APPROVED", "ASSEMBLE_PAYMENT_APPROVED", "ASSEMBLE_REJECTED",
];

async function exact(token: string, rota: string) {
  const r = await fetch(API + rota, { headers: { Authorization: "Bearer " + token } });
  const txt = await r.text();
  let d: any = null; try { d = JSON.parse(txt); } catch { d = txt; }
  if (!r.ok) throw new Error(`GET ${rota} → ${r.status} ${String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 200)}`);
  return d && typeof d === "object" && "data" in d ? d.data : d;
}

/**
 * Baixa UM anexo legado. O Exact devolve {type:"Buffer",data:[123,45,…]} , não um link.
 * Lê em fluxo: cada número do JSON vira um byte na hora, sem montar array de números em memória.
 */
async function baixarLegado(token: string, id: number): Promise<Uint8Array | null> {
  const r = await fetch(`${API}/attachment/download-legacy/${id}`, { headers: { Authorization: "Bearer " + token } });
  if (!r.ok || !r.body) return null;
  let out = new Uint8Array(1 << 20), n = 0, num = -1, fase = 0; // 0=antes do "[", 1=lendo, 2=fim
  const rd = r.body.getReader();
  try {
    while (true) {
      const { done, value } = await rd.read();
      if (done || !value) break;
      for (let i = 0; i < value.length; i++) {
        const c = value[i];
        if (fase === 0) { if (c === 0x5b) fase = 1; continue; }        // '['
        if (c >= 0x30 && c <= 0x39) { num = (num < 0 ? 0 : num) * 10 + (c - 0x30); continue; }
        if (num >= 0) {
          if (n === out.length) { const o = new Uint8Array(out.length * 2); o.set(out); out = o; }
          out[n++] = num & 0xff; num = -1;
        }
        if (c === 0x5d) { fase = 2; break; }                            // ']'
      }
      if (fase === 2) break;
      if (n > TETO) { await rd.cancel(); return null; }                 // grande demais: fica no Exact
    }
  } catch { return null; }
  if (num >= 0) {
    if (n === out.length) { const o = new Uint8Array(out.length + 1); o.set(out); out = o; }
    out[n++] = num & 0xff;
  }
  return n ? out.subarray(0, n) : null;
}

const lista = (d: any): any[] => Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : Array.isArray(d?.items) ? d.items : Array.isArray(d?.attachments) ? d.attachments : [];
const ext = (n: string) => (String(n || "").toLowerCase().match(/\.([a-z0-9]{2,6})(?:\?|$)/) || [])[1] || "";
const MIMES: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", bmp: "image/bmp", xml: "application/xml", txt: "text/plain",
};
const EXT_IMG = ["jpg", "jpeg", "png", "webp", "gif", "bmp"];
const ehImgNome = (n: string) => EXT_IMG.includes(ext(n));
const ehPdfNome = (n: string) => ext(n) === "pdf";
/** o que pode sair daqui: imagem, ou PDF em PAISAGEM (o desenho). Retrato é orçamento. */
const liberado = (x: any) => ehImgNome(x.nome) || (ehPdfNome(x.nome) && x.orient === "landscape");

/** o nome do Exact nem sempre tem extensão confiável — confere pelos primeiros bytes também */
function mimeDe(nome: string, b?: Uint8Array | null): string {
  if (b && b.length > 4) {
    if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
    if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  }
  return MIMES[ext(nome)] || "application/octet-stream";
}
const ehImagem = (mime: string) => /^image\//.test(String(mime || ""));
const limpo = (n: string) => String(n || "arquivo").split(/[\\/]/).pop()!.replace(/[^\w.\- ]+/g, "_").slice(0, 120);

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cfg } = await sb.from("exact_config").select("segredo, ler_ativo").eq("id", 1).single();
  if (!cfg || req.headers.get("x-exact-segredo") !== cfg.segredo) return json({ erro: "não autorizado" }, 401);
  const token = Deno.env.get("EXACT_TOKEN");
  if (!token) return json({ erro: "EXACT_TOKEN não configurado" }, 500);
  const b = await req.json().catch(() => ({} as any));

  try {
    if (!cfg.ler_ativo) return json({ ok: false, erro: "leitura do Exact desligada" });

    // quanto tem em cada coluna, sem gravar nada — serve para planejar a varredura
    if (b.acao === "colunas") {
      const out: Record<string, number> = {};
      for (const c of COLUNAS) {
        const d: any = await exact(token, `/tickets/assemble?status=${c}&pageSize=1&page=1`);
        out[c] = Number(d?.total) || 0;
      }
      return json({ ok: true, colunas: out, soma: Object.values(out).reduce((s, n) => s + n, 0) });
    }

    // ARQUIVOS DO PROJETO — os desenhos que a operadora precisa ver antes de mandar o montador.
    // Ficam anexados à VENDA no Exact (não à O.S.), e só vêm em bytes: baixa, guarda, assina.
    if (b.acao === "arquivos") {
      const os = Number(b.os) || 0;
      if (!os) return json({ erro: "informe a O.S." }, 400);
      const { data: o } = await sb.from("mt_os").select("venda, classe").eq("id", os).maybeSingle();
      if (!o) return json({ erro: "O.S. não encontrada" }, 404);
      const venda = String(o.venda || "").trim();
      if (!venda) return json({ ok: true, os, venda: "", total: 0, imagens: [], outros: [], fonte: [], orcamento: [], faltam: 0, aviso: "O.S. sem número de venda no Exact" });

      const doExact = lista(await exact(token, `/attachments-legacy/${venda}`))
        .map((x: any) => ({
          id: Number(x?.id) || 0,
          nome: limpo(x?.originalFileName || x?.originalName || x?.fileName || x?.name || "arquivo"),
          orient: String(x?.pdfOrientation || "").toLowerCase(),
          em: x?.createdAt || null,
        }))
        .filter((x: any) => x.id > 0);

      // só olhar o que o Exact tem, sem baixar nada — serve para conferir a regra
      if (b.listar) return json({ ok: true, os, venda, arquivos: doExact });

      const fonte = doExact.filter((x) => FONTE.test(x.nome)).map((x) => ({ id: x.id, nome: x.nome }));
      // TRAVA: PDF em retrato é orçamento. Só o nome aparece; nunca o arquivo.
      const orcamento = doExact.filter((x) => !FONTE.test(x.nome) && ehPdfNome(x.nome) && x.orient !== "landscape")
        .map((x) => ({ id: x.id, nome: x.nome }));
      // 23/12/2026 — O.S. só de LINHA PRONTA: os arquivos da venda no Exact são do projeto (a parte projetada da
      // mesma venda, que é outra O.S.). Não entram aqui; o montador da linha pronta vê só as imagens do produto
      // que o 360 tem (área de produtos da venda, origem "360").
      const soPronta = String(o.classe || "") === "pronta";
      const uteis = soPronta ? [] : doExact.filter((x) => !FONTE.test(x.nome) && liberado(x));

      // se algo entrou no bucket antes da trava existir, sai agora
      const permitido = new Set(uteis.map((x) => x.id));
      const { data: guardados0 } = await sb.from("mt_arquivo").select("legacy_id, bucket, path, origem, mime, orient").eq("os_id", os);
      // PDF guardado sem a orientação (versão antiga) não serve: sai e, se for desenho, é baixado de novo já marcado
      const semOrient = (r: any) => r.origem !== "360" && r.mime === "application/pdf" && r.orient !== "landscape";
      // as imagens extras que o suporte subiu no 360 (origem 360) não estão no Exact — nunca saem daqui
      const sobrando = (guardados0 || []).filter((r: any) => r.origem !== "360" && (!permitido.has(Number(r.legacy_id)) || semOrient(r)));
      const guardados = (guardados0 || []).filter((r: any) => !sobrando.includes(r));
      for (const r of sobrando) {
        await sb.storage.from(r.bucket || BUCKET).remove([r.path]);
        await sb.from("mt_arquivo").delete().eq("os_id", os).eq("legacy_id", r.legacy_id);
      }

      const tem = new Set((guardados || []).map((r: any) => Number(r.legacy_id)).filter((id: number) => permitido.has(id)));
      const faltando = uteis.filter((x) => !tem.has(x.id));
      const lote = Math.max(1, Math.min(Number(b.lote) || 6, 12));
      const falhou: number[] = [];
      let baixados = 0;

      for (const f of faltando.slice(0, lote)) {
        const bytes = await baixarLegado(token, f.id);
        if (!bytes) { falhou.push(f.id); continue; }
        const mime = mimeDe(f.nome, bytes);
        // última conferência: se os bytes dizem PDF e a orientação não é paisagem, não guarda
        if (mime === "application/pdf" && f.orient !== "landscape") { falhou.push(f.id); continue; }
        const path = `${os}/${f.id}-${f.nome}`;
        const up = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
        if (up.error) { falhou.push(f.id); continue; }
        await sb.from("mt_arquivo").upsert({
          os_id: os, legacy_id: f.id, venda, nome: f.nome, mime, bucket: BUCKET, path,
          orient: f.orient || null, bytes: bytes.byteLength, criado_exact: f.em,
        }, { onConflict: "os_id,legacy_id" });
        baixados++;
      }

      // devolve os arquivos liberados da O.S. com link assinado (7 dias)
      // sem as imagens que o suporte tirou da montagem; as extras do 360 (origem "360") vêm primeiro
      const { data: todos } = await sb.from("mt_arquivo").select("legacy_id, nome, mime, bucket, path, bytes, orient, origem").eq("os_id", os).eq("oculto", false)
        .order("origem", { ascending: true }).order("nome");
      const saida: any[] = [];
      for (const r of todos || []) {
        if (r.mime === "application/pdf" && r.orient !== "landscape") continue; // cinto e suspensório
        const { data: s } = await sb.storage.from(r.bucket || BUCKET).createSignedUrl(r.path, 60 * 60 * 24 * 7);
        saida.push({ id: r.legacy_id, nome: r.nome, mime: r.mime, bytes: r.bytes, url: s?.signedUrl || "", extra: r.origem === "360" });
      }
      return json({
        ok: true, os, venda, noExact: doExact.length, baixados, falhou, fonte, orcamento,
        faltam: Math.max(0, faltando.length - lote), total: saida.length,
        imagens: saida.filter((x) => ehImagem(x.mime)),
        outros: saida.filter((x) => !ehImagem(x.mime)),
      });
    }

    // diagnóstico: mostra o que a função realmente recebe do Exact, sem gravar nada
    if (b.acao === "sonda") {
      const rota = `/tickets/assemble?status=${String(b.status || "ASSEMBLE_PENDING_SCHEDULE")}&pageSize=${Number(b.pageSize) || 2}&page=1`;
      const d: any = await exact(token, rota);
      return json({
        ok: true, rota, tipo: typeof d, ehArray: Array.isArray(d),
        chaves: d && typeof d === "object" ? Object.keys(d).slice(0, 20) : null,
        temTickets: Array.isArray(d?.tickets), qtdTickets: Array.isArray(d?.tickets) ? d.tickets.length : null,
        total: d?.total ?? null, amostra: String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 400),
      });
    }

    // VARREDURA COMPLETA de uma coluna, numa chamada só, e — o que faltava — marcando
    // como SAIU o que não apareceu mais nela. Sem isso a fila do 360 só crescia.
    if (b.acao === "sincronizar") {
      const col = String(b.status || "ASSEMBLE_PENDING_SCHEDULE").trim();
      if (!/^ASSEMBLE_[A-Z_]+$/.test(col)) return json({ erro: "status inválido" }, 400);
      const desde = new Date().toISOString();
      const porPg = 100; let pg = 1, lidos = 0, totalExact = 0;
      let r: any = { novos: 0, atualizados: 0, total: 0 };
      while (pg <= 40) {
        const d: any = await exact(token, `/tickets/assemble?status=${col}&pageSize=${porPg}&page=${pg}`);
        const l = Array.isArray(d?.tickets) ? d.tickets : [];
        totalExact = Number(d?.total) || totalExact;
        if (!l.length) break;
        const { data, error } = await sb.rpc("_mt_os_aplicar", { p: l });
        if (error) throw new Error(error.message);
        r = { novos: r.novos + data.novos, atualizados: r.atualizados + data.atualizados, total: data.total };
        lidos += l.length; pg++;
        if (l.length < porPg) break;
      }
      let saiu = 0;
      // só fecha a coluna se a varredura realmente chegou ao fim: fechar no meio apagaria O.S. boas
      const completa = lidos > 0 && lidos >= totalExact;
      if (completa) {
        const { data, error } = await sb.rpc("_mt_os_fechar_coluna", { p_col: col, p_desde: desde });
        if (error) throw new Error(error.message);
        saiu = Number(data) || 0;
      }
      const res = { ok: true, status: col, lidos, totalExact, completa, saiu, ...r };
      await sb.from("exact_log").insert({ tipo: "assemble", ok: true, detalhe: JSON.stringify({ ...res, quem: b.quem || "" }) });
      return json(res);
    }

    // varre UMA coluna por chamada, para não estourar o tempo da função
    const col = String(b.status || "").trim();
    if (!/^ASSEMBLE_[A-Z_]+$/.test(col)) return json({ erro: "status inválido" }, 400);
    const porPg = Math.min(Number(b.pageSize) || 100, 100);
    const maxPg = Math.min(Number(b.paginas) || 12, 30);
    let pg = Math.max(1, Number(b.page) || 1), lidos = 0, totalExact = 0, paginas = 0;
    let r: any = { novos: 0, atualizados: 0, total: 0 };

    while (paginas < maxPg) {
      const d: any = await exact(token, `/tickets/assemble?status=${col}&pageSize=${porPg}&page=${pg}`);
      const l = Array.isArray(d?.tickets) ? d.tickets : [];
      totalExact = Number(d?.total) || totalExact;
      if (!l.length) break;
      const { data, error } = await sb.rpc("_mt_os_aplicar", { p: l });
      if (error) throw new Error(error.message);
      r = { novos: r.novos + data.novos, atualizados: r.atualizados + data.atualizados, total: data.total };
      lidos += l.length; paginas++;
      if (l.length < porPg) { pg++; break; }
      pg++;
    }
    // proxima: null quando acabou a coluna; o banco usa isso para saber se precisa chamar de novo
    const acabou = lidos === 0 || (pg - 1) * porPg >= totalExact;
    const res = { ok: true, status: col, lidos, paginas, proxima: acabou ? null : pg, totalExact, ...r };
    await sb.from("exact_log").insert({ tipo: "assemble", ok: true, detalhe: JSON.stringify({ ...res, quem: b.quem || "" }) });
    return json(res);
  } catch (e: any) {
    const erro = String(e?.message || e).slice(0, 2000);
    await sb.from("exact_log").insert({ tipo: "assemble", ok: false, detalhe: erro });
    return json({ ok: false, erro }, 200);
  }
});

