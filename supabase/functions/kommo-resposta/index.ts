// Recebe da Kommo cada mensagem que chega no WhatsApp do checklist e,
// quando é resposta do cliente a um horário oferecido pelo 360, resolve sozinho:
// agenda, devolve a confirmação para o cliente, move o card e deixa o resto para uma pessoa.
//
// A Kommo chama esta URL no evento "add_message" (Integrações → webhooks).
// Ela não manda cabeçalho de autenticação e recusa URL com ?query,
// então o segredo vai no fim do caminho: /kommo-resposta/<segredo>.
// POR ISSO esta função TEM que ser publicada com verify_jwt = FALSE. Com o portão de JWT
// ligado, a Kommo leva 401 antes de o código rodar e NENHUMA resposta de cliente chega —
// sem erro em lugar nenhum, só silêncio. Foi o que aconteceu entre 25/11 11h e 26/11 11h.
//
// 03/12/2026 — MONTAGEM: resposta numa conversa do funil MONTAGEM (número 3316-9063) não é
// do checklist: vai inteira para a função kommo-montagem e sai daqui.
// 09/12/2026 — CONVERSA 360: resposta no lead "Conversa 360 · …" (número da montagem) só abre a janela.
// 11/12/2026 — anexo do cliente (foto, vídeo, áudio, arquivo) é copiado para o 360 e aparece na conversa.
//
// Regra: só mexe em cliente que ESTE sistema colocou em "aguardando resposta".
// Mensagem de qualquer outra conversa da equipe é ignorada sem ruído.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
};
const ok = (b: unknown) =>
  new Response(JSON.stringify(b), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });

const SB = () => Deno.env.get("SUPABASE_URL")!;
const SR = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cab = () => ({ apikey: SR(), Authorization: `Bearer ${SR()}`, "Content-Type": "application/json" });

const CF_DATA = 2070600; // "360 data oferecida" — é o campo que a mensagem de confirmação imprime

// o card da Kommo acompanha o 360: cada resposta do cliente leva o lead para a coluna certa
const FUNIL_CK = 13550523;
const FUNIL_MT = 14858467; // MONTAGEM
const ETAPA: Record<string, number> = {
  agendado: 106848191,   // Agendamento confirmado
  outra_data: 114261099, // Cliente solicitou nova data
  em_obras: 106848195,   // Em obras
};

async function segredo(chave: string): Promise<string> {
  const r = await fetch(`${SB()}/rest/v1/segredos?chave=eq.${chave}&select=valor`, { headers: cab() });
  const d = await r.json();
  if (!Array.isArray(d) || !d.length) throw new Error(`segredo ${chave} não encontrado`);
  return d[0].valor as string;
}

async function kommo(caminho: string, init: RequestInit = {}) {
  const base = await segredo("kommo_base"), tok = await segredo("kommo_token");
  const r = await fetch(base + caminho, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
  });
  const t = await r.text();
  let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { st: r.status, d };
}

const soDig = (s: string) => String(s || "").replace(/\D/g, "");

/** Tira acento, pontuação e caixa — "Confirmo o horário!" e "confirmo o horario" viram a mesma coisa. */
const limpo = (s: string) =>
  String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/**
 * O que o cliente quis dizer.
 * Os três primeiros são os botões do modelo aprovado — texto exato, sem margem a dúvida.
 * Qualquer outra coisa fica para uma pessoa ler: automatizar palpite aqui é pior que não automatizar.
 */
function decidir(texto: string): "confirmou" | "outra_data" | "obra" | "outro" {
  const t = limpo(texto);
  if (!t) return "outro";
  if (t === "confirmo o horario" || t === "confirmo horario" || t === "confirmo") return "confirmou";
  if (t === "outra data") return "outra_data";
  if (t === "ainda em obra" || t === "em obra") return "obra";
  return "outro";
}

/** A Kommo manda formulário (message[add][0][campo]=valor); alguns ambientes mandam JSON. */
async function corpo(req: Request): Promise<Record<string, string>> {
  const bruto = await req.text();
  const m: Record<string, string> = {};
  const tipo = req.headers.get("content-type") || "";
  if (tipo.includes("json")) {
    const achatar = (o: any, pre = "") => {
      for (const [k, v] of Object.entries(o || {})) {
        const ch = pre ? `${pre}[${k}]` : k;
        if (v && typeof v === "object") achatar(v, ch); else m[ch] = String(v ?? "");
      }
    };
    try { achatar(JSON.parse(bruto)); } catch { /* cai no formulário */ }
    if (Object.keys(m).length) return m;
  }
  for (const [k, v] of new URLSearchParams(bruto)) m[k] = v;
  return m;
}

/** Pega message[add][N][campo] sem depender do índice, e sem confundir [id] com [author][id]. */
const campo = (m: Record<string, string>, nome: string): string => {
  const chaves = Object.keys(m).filter((x) => x.startsWith("message[add]") && x.endsWith(`[${nome}]`));
  const direto = chaves.find((x) => /^message\[add\]\[\d+\]\[[^\]]+\]$/.test(x));
  return direto ? m[direto] : chaves.length ? m[chaves[0]] : "";
};

/** Telefones do contato na Kommo — última cartada para casar a resposta com o cliente do 360. */
async function fonesDoContato(contato_id: number): Promise<string[]> {
  try {
    const { st, d } = await kommo(`/api/v4/contacts/${contato_id}`);
    if (st !== 200) return [];
    return (d?.custom_fields_values || []).filter((f: any) => f.field_code === "PHONE")
      .flatMap((f: any) => (f.values || []).map((v: any) => soDig(v.value))).filter(Boolean);
  } catch { return []; }
}

async function rpc(nome: string, corpo: unknown = {}): Promise<string | null> {
  const r = await fetch(`${SB()}/rest/v1/rpc/${nome}`, { method: "POST", headers: cab(), body: JSON.stringify(corpo) });
  if (r.status !== 200) return null;
  const t = (await r.text()).replace(/"/g, "").trim();
  return t && t !== "null" ? t : null;
}

/** chamada de função do banco que devolve JSON (objeto), e não texto */
async function rpcJson(nome: string, corpo: unknown = {}): Promise<any> {
  try {
    const r = await fetch(`${SB()}/rest/v1/rpc/${nome}`, { method: "POST", headers: cab(), body: JSON.stringify(corpo) });
    if (r.status !== 200) return null;
    return await r.json();
  } catch { return null; }
}

/** link temporário de um arquivo do balde do checklist (30 dias, igual ao resto dos documentos do cliente) */
async function linkDoc(path: string): Promise<string> {
  const r = await fetch(`${SB()}/storage/v1/object/sign/checklist/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST", headers: { ...cab(), "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 30 * 24 * 3600 }),
  });
  if (r.status !== 200) return "";
  const d = await r.json().catch(() => ({}));
  const u = String(d?.signedURL || d?.signedUrl || "");
  return u ? `${SB()}/storage/v1${u.startsWith("/") ? "" : "/"}${u}` : "";
}

const ROTULO: Record<string, string> = { contrato: "📄 Contrato assinado", imagens: "🖼 Detalhamento das imagens" };

/**
 * Manda os documentos que o cliente acabou de liberar.
 * Usa EXATAMENTE os caminhos gravados no pedido de liberação — nunca procura "o mais
 * recente" — e ainda confere que cada caminho é da pasta deste chamado. É o que garante
 * que nunca sai o contrato de outro cliente.
 */
async function mandarDocumentos(chamado: string, lib: any, lead_id: number | null): Promise<string> {
  try {
    if (!lead_id) return "sem lead na Kommo";
    const docs: any[] = (lib.docs || []).filter((d: any) => String(d?.path || "").startsWith(chamado + "/"));
    if (!docs.length) return "nenhum documento confere com este cliente — não enviei";

    const linhas: string[] = [];
    for (const d of docs) {
      const u = await linkDoc(String(d.path));
      if (u) linhas.push(`${ROTULO[String(d.tipo)] || "📎 Documento"}:\n${u}`);
    }
    if (!linhas.length) return "não consegui gerar os links — não enviei";

    const nome = String(lib.cliente || "").trim().split(/\s+/)[0] || "";
    const texto = `Perfeito${nome ? ", " + nome : ""}! Aqui estão os documentos do seu projeto da Aliança Móveis`
      + (lib.pedido ? ` — venda ${lib.pedido}` : "") + `.\n\n${linhas.join("\n\n")}\n\n`
      + `📥 Abra cada link e toque no botão de baixar para guardar o arquivo no seu celular — `
      + `assim ele fica com você para sempre. Os links em si saem do ar depois de 30 dias.`;

    const cf = Number(await segredo("kommo_cf_mensagem")), bot = Number(await segredo("kommo_bot_mensagem"));
    if (!cf || !bot) return "envio de mensagem livre não configurado";
    const up = await kommo(`/api/v4/leads/${lead_id}`, {
      method: "PATCH", body: JSON.stringify({ custom_fields_values: [{ field_id: cf, values: [{ value: texto }] }] }),
    });
    if (up.st !== 200) return `não gravei a mensagem no lead (${up.st})`;
    const run = await kommo(`/api/v4/bots/${bot}/run`, { method: "POST", body: JSON.stringify({ entity_id: lead_id, entity_type: "leads" }) });
    if (!(run.st >= 200 && run.st < 300)) return `a Kommo recusou o disparo (${run.st})`;

    await fetch(`${SB()}/rest/v1/rpc/ck_doc_liberacao_enviado`, {
      method: "POST", headers: cab(),
      body: JSON.stringify({ p_chamado: chamado, p: { para: String(lib.telefone || "") } }),
    });
    return `${docs.length} documento(s) enviado(s)`;
  } catch (e) { return "falhou: " + String((e as Error).message || e).slice(0, 120); }
}

/**
 * Manda a confirmação de volta para o cliente.
 * Vai como texto livre, e não como modelo, porque o cliente acabou de escrever:
 * dentro das 24h a Meta entrega texto livre, sem custo de template.
 * Antes de disparar, garante que a data impressa na mensagem é a que foi confirmada.
 */
async function confirmarParaCliente(chamado: string, lead_id: number | null): Promise<string> {
  try {
    const r = await fetch(`${SB()}/rest/v1/kommo_vinculo?chamado_id=eq.${encodeURIComponent(chamado)}&select=lead_id,envio_data_oferecida`, { headers: cab() });
    const v = (await r.json())?.[0];
    const alvo = lead_id || v?.lead_id;
    if (!alvo) return "sem lead para confirmar";
    if (v?.envio_data_oferecida) {
      await kommo(`/api/v4/leads/${alvo}`, {
        method: "PATCH",
        body: JSON.stringify({ custom_fields_values: [{ field_id: CF_DATA, values: [{ value: String(v.envio_data_oferecida) }] }] }),
      });
    }
    const bot = Number(await segredo("kommo_bot_confirmacao"));
    const run = await kommo(`/api/v4/bots/${bot}/run`, {
      method: "POST", body: JSON.stringify({ entity_id: alvo, entity_type: "leads" }),
    });
    const okEnvio = run.st >= 200 && run.st < 300;
    // Registra o envio em kommo_eventos. É daqui que o painel de conversa do 360 monta a lista
    // de mensagens enviadas ("📨 Confirmação de presença"). Sem esta linha a confirmação saía
    // de verdade mas NÃO aparecia no painel, e a equipe achava que não tinha sido enviada —
    // aconteceu três vezes em 26/11/2026. Quem envia pelo app já registrava; o webhook não.
    try {
      await fetch(`${SB()}/rest/v1/kommo_eventos`, {
        method: "POST", headers: cab(),
        body: JSON.stringify([{
          chamado_id: chamado, tipo: okEnvio ? "enviado" : "falhou", modelo: "confirmacao", canal: "kommo",
          por: "Confirmação automática", data_oferecida: v?.envio_data_oferecida || null,
          erro: okEnvio ? null : `a Kommo recusou o disparo (${run.st})`,
        }]),
      });
    } catch { /* o registro é para a tela; não pode derrubar o envio */ }
    return okEnvio ? "confirmacao enviada" : `confirmacao recusada (${run.st})`;
  } catch (e) {
    return `confirmacao falhou (${String((e as Error).message || e)})`;
  }
}

/**
 * Avisa o cliente na hora que vamos levantar uma nova data.
 * Texto livre: ele acabou de escrever, então está dentro das 24h da Meta.
 * Não oferece data nenhuma — quem escolhe a data é uma pessoa, depois, no 360.
 */
async function avisarNovaData(lead_id: number): Promise<string> {
  try {
    const bot = Number(await segredo("kommo_bot_aviso_novadata"));
    if (!bot) return "sem bot de aviso";
    const run = await kommo(`/api/v4/bots/${bot}/run`, {
      method: "POST", body: JSON.stringify({ entity_id: lead_id, entity_type: "leads" }),
    });
    return run.st >= 200 && run.st < 300 ? "aviso enviado" : `aviso recusado (${run.st})`;
  } catch (e) {
    return `aviso falhou (${String((e as Error).message || e)})`;
  }
}


/**
 * Conversa 360: o cliente mandou foto/vídeo/áudio/arquivo. A Kommo manda só o link (amojo), que expira;
 * copiamos o arquivo para o balde "anexos", na pasta do chamado (quem vê o chamado vê o arquivo).
 * Foto, vídeo e PDF entram também nos Anexos da ficha.
 */
async function guardarAnexo(chamado: string, msg_id: string, m: Record<string, string>): Promise<any | null> {
  const link = campo(m, "link");
  if (!link) return null;
  const tipoMsg = campo(m, "message_type") || campo(m, "type") || "file";
  const nomeOrig = campo(m, "file_name") || "arquivo";
  try {
    const r = await fetch(link);
    if (!r.ok) return { erro: `a Kommo não entregou o arquivo (${r.status})`, link, tipo: tipoMsg, nome: nomeOrig };
    const mime = (r.headers.get("content-type") || "application/octet-stream").split(";")[0];
    const bytes = new Uint8Array(await r.arrayBuffer());
    const limpoNome = nomeOrig.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80);
    const path = `${chamado}/whatsapp-${String(msg_id).replace(/[^\w\-]/g, "").slice(0, 36)}-${limpoNome}`;
    const up = await fetch(`${SB()}/storage/v1/object/anexos/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST", headers: { apikey: SR(), Authorization: `Bearer ${SR()}`, "Content-Type": mime, "x-upsert": "true" }, body: bytes,
    });
    if (!up.ok) return { erro: `não consegui guardar o arquivo (${up.status})`, link, tipo: tipoMsg, nome: nomeOrig };
    const tipoFicha = tipoMsg === "picture" || mime.startsWith("image/") ? "img" : tipoMsg === "video" || mime.startsWith("video/") ? "video" : mime === "application/pdf" ? "pdf" : null;
    if (tipoFicha) {
      await fetch(`${SB()}/rest/v1/anexos`, { method: "POST", headers: cab(),
        body: JSON.stringify([{ chamado_id: chamado, tipo: tipoFicha, nome: "WhatsApp do cliente · " + nomeOrig, storage_path: path }]) }).catch(() => null);
    }
    return { path, nome: nomeOrig, tipo: tipoMsg, mime, tamanho: bytes.length };
  } catch (e) { return { erro: String((e as Error).message || e).slice(0, 160), link, tipo: tipoMsg, nome: nomeOrig }; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = new URL(req.url);
    const doCaminho = url.pathname.split("/").filter(Boolean).pop() || "";
    const esperado = await segredo("kommo_webhook_segredo");
    if (doCaminho !== esperado && url.searchParams.get("s") !== esperado) {
      return new Response("não autorizado", { status: 401, headers: cors });
    }
    const m = await corpo(req);

    // só mensagem de entrada; o que a própria loja envia não interessa
    const direcao = campo(m, "type");
    if (direcao && direcao !== "incoming") return ok({ ignorado: "mensagem de saída" });

    const msg_id = campo(m, "id");
    const texto = campo(m, "text");
    const lead_id = Number(campo(m, "entity_id") || campo(m, "element_id") || 0) || null;
    const contato_id = Number(campo(m, "contact_id") || 0) || null;
    if (!msg_id) return ok({ ignorado: "sem id de mensagem", chaves: Object.keys(m).slice(0, 40) });

    // a Kommo reenvia o webhook quando não recebe 200: a mesma mensagem não pode agendar duas vezes
    const ja = await fetch(`${SB()}/rest/v1/kommo_resposta?mensagem_id=eq.${encodeURIComponent(msg_id)}&select=mensagem_id`, { headers: cab() });
    if (((await ja.json()) || []).length) return ok({ ignorado: "mensagem já processada" });

    // --- CONVERSA 360 (09/12/2026): call center / checklist falando pelo número da MONTAGEM ---
    // Lead próprio "Conversa 360 · …" no funil MONTAGEM. A resposta só abre a janela de 24h
    // (e, se havia contrato pedido, manda os documentos). NUNCA conta como resposta de agendamento.
    {
      let cc = lead_id ? await rpc("_conversa_mt_por_lead", { p_lead: lead_id, p_contato: null }) : null;
      // A Kommo entrega a resposta no chat que o contato já tinha (muitas vezes o lead de uma O.S. de montagem),
      // e não no lead "Conversa 360". Por isso vale o contato: Conversa 360 aberta depois da última oferta de data.
      if (!cc && contato_id && lead_id) {
        const cand = await rpc("_conversa_mt_por_lead", { p_lead: null, p_contato: contato_id });
        if (cand) {
          const { st, d } = await kommo(`/api/v4/leads/${lead_id}`);
          if (st === 200 && Number(d?.pipeline_id) === FUNIL_MT) cc = cand;
        }
      }
      if (cc) {
        let decisaoCc = "conversa 360 (montagem)";
        const r = await rpcJson("_conversa_mt_resposta", { p_chamado: cc });
        if (r?.docs) {
          try {
            const seg = (await (await fetch(`${SB()}/rest/v1/exact_config?id=eq.1&select=segredo`, { headers: cab() })).json())?.[0]?.segredo;
            const x = await fetch(`${SB()}/functions/v1/kommo-montagem`, {
              method: "POST", headers: { "Content-Type": "application/json", "x-exact-segredo": String(seg || "") },
              body: JSON.stringify({ acao: "cc_docs", chamado: cc, por: "automático · resposta do cliente" }),
            });
            decisaoCc += " · documentos: " + (await x.text()).slice(0, 200);
          } catch (e) { decisaoCc += " · documentos falharam: " + String((e as Error).message || e).slice(0, 120); }
        }
        const anexo = await guardarAnexo(cc, msg_id, m);
        if (anexo) decisaoCc += anexo.erro ? " · anexo: " + anexo.erro : " · anexo guardado";
        await fetch(`${SB()}/rest/v1/kommo_resposta`, {
          method: "POST", headers: { ...cab(), Prefer: "resolution=ignore-duplicates" },
          body: JSON.stringify([{ mensagem_id: msg_id, lead_id, contato_id, chamado_id: cc, texto, decisao: decisaoCc, erro: null, bruto: m, anexo }]),
        }).catch(() => null);
        return ok({ ok: true, conversa360: cc, decisao: decisaoCc });
      }
    }

    // --- MONTAGEM (número 3316-9063, funil MONTAGEM) ---
    // 1) o lead é um que a montagem usou para uma O.S. → é da montagem, sem consultar a Kommo;
    // 2) o contato tem uma montagem aguardando resposta → confere na Kommo se a conversa é do funil
    //    MONTAGEM (o mesmo cliente pode estar no checklist ao mesmo tempo, por outro número).
    {
      let osMt = lead_id ? await rpc("_mt_os_por_lead", { p_lead: lead_id, p_contato: null }) : null;
      if (!osMt && contato_id) {
        const cand = await rpc("_mt_os_por_lead", { p_lead: null, p_contato: contato_id });
        if (cand && lead_id) {
          const { st, d } = await kommo(`/api/v4/leads/${lead_id}`);
          if (st === 200 && Number(d?.pipeline_id) === FUNIL_MT) osMt = cand;
        }
      }
      if (osMt) {
        let decisaoMt = "montagem O.S. " + osMt;
        try {
          const seg = (await (await fetch(`${SB()}/rest/v1/exact_config?id=eq.1&select=segredo`, { headers: cab() })).json())?.[0]?.segredo;
          const r = await fetch(`${SB()}/functions/v1/kommo-montagem`, {
            method: "POST", headers: { "Content-Type": "application/json", "x-exact-segredo": String(seg || "") },
            body: JSON.stringify({ acao: "resposta", os: Number(osMt), texto, lead: lead_id, contato: contato_id }),
          });
          decisaoMt += " · " + (await r.text()).slice(0, 300);
        } catch (e) { decisaoMt += " · falhou: " + String((e as Error).message || e).slice(0, 120); }
        await fetch(`${SB()}/rest/v1/kommo_resposta`, {
          method: "POST", headers: { ...cab(), Prefer: "resolution=ignore-duplicates" },
          body: JSON.stringify([{ mensagem_id: msg_id, lead_id, contato_id, chamado_id: null, texto, decisao: decisaoMt, erro: null, bruto: m }]),
        }).catch(() => null);
        return ok({ ok: true, montagem: osMt, decisao: decisaoMt });
      }
    }

    // --- de quem é essa conversa, no 360 ---
    // 1) pelo lead ou por QUALQUER um dos cadastros duplicados que o cliente tinha no envio;
    // 2) pelo telefone, se o cliente responder por um cadastro criado depois.
    let chamado: string | null = null, como = "cadastro", erro: string | null = null, decisao = "ignorado";
    chamado = await rpc("kommo_chamado_por_contato", { p_lead: lead_id, p_contato: contato_id });
    if (!chamado && contato_id) {
      for (const f of await fonesDoContato(contato_id)) {
        // Primeiro a autorização de documento pendente. As duas buscas acima partem de
        // kommo_vinculo, que só a ação de agendamento grava — então o cliente que só
        // recebeu o pedido de liberação NUNCA era encontrado, e o documento ficava parado
        // na ficha com ele achando que ia receber. Esta busca não depende de vínculo nem
        // da etapa de agendamento: se há autorização aberta para este telefone, é dele.
        chamado = await rpc("kommo_chamado_por_liberacao", { p_fone: f });
        if (chamado) { como = "liberacao"; break; }
        chamado = await rpc("kommo_chamado_por_telefone", { p_fone: f });
        if (chamado) { como = "telefone"; break; }
      }
      // passa a conversa para o cadastro por onde o cliente de fato responde,
      // assim a próxima mensagem dele casa direto
      if (chamado) {
        await fetch(`${SB()}/rest/v1/kommo_vinculo?chamado_id=eq.${encodeURIComponent(chamado)}`, {
          method: "PATCH", headers: cab(),
          body: JSON.stringify({ lead_id, contato_id, atualizado_em: new Date().toISOString() }),
        });
      }
    }

    // --- o cliente autorizou o envio dos documentos? ---
    // Se existe pedido de liberação aberto, QUALQUER resposta dele vale como "pode mandar":
    // é a resposta que abre a janela de 24h da Meta. Mandamos e saímos — essa mensagem não
    // é resposta de agendamento e não pode ser interpretada como tal.
    if (chamado) {
      const lib = await rpcJson("ck_doc_liberacao_pendente", { p_chamado: chamado });
      if (lib && Array.isArray(lib.docs) && lib.docs.length) {
        decisao = "liberou os documentos · " + await mandarDocumentos(chamado, lib, lead_id);
        await fetch(`${SB()}/rest/v1/kommo_resposta`, {
          method: "POST", headers: { ...cab(), Prefer: "resolution=ignore-duplicates" },
          body: JSON.stringify([{ mensagem_id: msg_id, lead_id, contato_id, chamado_id: chamado, texto, decisao, erro, bruto: m }]),
        });
        return ok({ ok: true, chamado, decisao });
      }
    }

    if (chamado) {
      const tipo = decidir(texto);
      const r = await fetch(`${SB()}/rest/v1/rpc/checklist_resposta_kommo`, {
        method: "POST", headers: cab(),
        body: JSON.stringify({ p_chamado: chamado, p_tipo: tipo, p_texto: texto }),
      });
      const saida = (await r.text()).replace(/"/g, "");
      if (r.status !== 200) { erro = `${r.status} ${saida}`; decisao = "falhou"; }
      else {
        decisao = `${tipo} → ${saida} (por ${como})`;
        if (ETAPA[saida] && lead_id) {
          await kommo(`/api/v4/leads/${lead_id}`, { method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL_CK, status_id: ETAPA[saida] }) });
        }
        // agendou de verdade → o cliente recebe a confirmação com data, endereço e orientações
        if (saida === "agendado") decisao += " · " + await confirmarParaCliente(chamado, lead_id);
        // pediu outra data → responde na hora que vamos levantar uma data nova,
        // para ele não ficar no vácuo até alguém do checklist olhar a fila
        if (saida === "outra_data" && lead_id) decisao += " · " + await avisarNovaData(lead_id);
      }
    }

    await fetch(`${SB()}/rest/v1/kommo_resposta`, {
      method: "POST", headers: { ...cab(), Prefer: "resolution=ignore-duplicates" },
      body: JSON.stringify([{ mensagem_id: msg_id, lead_id, contato_id, chamado_id: chamado, texto, decisao, erro, bruto: m }]),
    });

    return ok({ ok: true, chamado, decisao });
  } catch (e) {
    // a Kommo reenvia em caso de erro; devolvemos 200 com o motivo para não entrar em laço
    return ok({ ok: false, erro: String((e as Error).message || e) });
  }
});
