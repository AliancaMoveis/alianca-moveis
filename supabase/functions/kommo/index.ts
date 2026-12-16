// Ponte entre o 360 e a Kommo (CRM de WhatsApp da loja).
//
// Autenticação, dois caminhos:
//   x-360-segredo         — chamadas internas (banco, cron), conferido contra segredos.kommo_segredo
//   Authorization: Bearer — JWT do usuário do 360; só passa quem tem pode_ck_falar()
// O token da Kommo vem do banco (segredos.kommo_token), nunca do código.
//
// Ações:
//   conta        — teste de conexão
//   localizar    — onde o cliente está na Kommo, pelo telefone
//   sincronizar  — garante lead no funil do checklist (aplicar:false = simulação)
//   enviar       — grava os campos no lead e dispara o bot que manda a mensagem
//   mensagem     — manda um texto livre (só vale dentro das 24h da Meta)
//   liberacao    — pergunta por modelo aprovado se pode mandar os documentos (vale fora das 24h)
//   agenda_liberada — avisa que a data reservada foi liberada por falta de retorno (modelo aprovado, fora das 24h)

const FUNIL_PRE = 13398119;         // VENDAS E AGENDAMENTO
const FUNIL_CK = 13550523;          // Pós Venda Proj. / Checklist
const ETAPA_CK_FILA = 104552799;      // CHECKLIST — cliente entrou na fila, ainda a agendar
const ETAPA_CK_AGUARDANDO = 114261095; // Aguardando confirmação — mensagem enviada
const ETAPA_CK_ENTRADA = ETAPA_CK_FILA;
/** etapa do checklist no 360 → etapa do funil na Kommo. Os ids são os mesmos que o webhook
 *  das respostas (kommo-resposta) já usa; etapa sem equivalente fica de fora de propósito. */
const ETAPA_POR_NOME: Record<string, number> = {
  a_contatar: ETAPA_CK_FILA,
  aguardando: ETAPA_CK_AGUARDANDO,
  sem_retorno: ETAPA_CK_AGUARDANDO,
  outra_data: 114261099,   // Cliente solicitou nova data
  agendado: 106848191,     // Agendamento confirmado
  em_obras: 106848195,     // Em obras
  realizado: 106848223,    // Finalizado
};
const ETAPA_PRE_COMPROU = 105287587;

// campos do lead que alimentam as variáveis do modelo aprovado
const CF_ATENDENTE = 2070596, CF_PEDIDO = 2070598, CF_DATA = 2070600, CF_CHECKLIST = 2070602;

const ETAPAS: Record<number, string> = {
  105287011: "entrada", 103392019: "em tratativa", 107365047: "engatilhados",
  105291631: "linha pronta", 103392023: "agendado", 103392027: "tent 1",
  103392031: "tent 2", 103392035: "tent 3", 103392039: "cliente não responde",
  105287015: "pedido cancelado", 105287019: "NÃO QUALIFICADO", 107365051: "disparos para hoje",
  105287587: "comprou", 109435419: "confirmação", 110061091: "Haisla", 110061787: "Confirmou",
  109434803: "campanha chaleira",
  106849795: "primeiro contato", 104552791: "Contato inicial", 104552795: "confirma agendamento",
  106848187: "PÓS VENDA", 104552799: "CHECKLIST", 106848191: "AGENDADO",
  106848195: "OBRAS", 106848223: "FINALIZADO",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-360-segredo",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const SB = () => Deno.env.get("SUPABASE_URL")!;
const SR = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5dW53YWR0a3Znd3FubHhocGNuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxMjk2OTQsImV4cCI6MjEwNTcwNTY5NH0.vx8dUNTBtrVUI_UoQawllEnfjCQxAnoLO4plt1ghSFc";

async function segredo(chave: string): Promise<string> {
  const r = await fetch(`${SB()}/rest/v1/segredos?chave=eq.${chave}&select=valor`, {
    headers: { apikey: SR(), Authorization: `Bearer ${SR()}` },
  });
  const d = await r.json();
  if (!Array.isArray(d) || !d.length) throw new Error(`segredo ${chave} não encontrado`);
  return d[0].valor as string;
}

/**
 * Deixa passar chamada interna (segredo) ou usuário do 360 que pode falar com o cliente
 * do checklist. O gate é pode_ck_falar(), não pode_checklist(): o setor do projetista é
 * 'projetista_checklist', que não é 'checklist', e era isso que barrava os projetistas de
 * mandar o contrato e de responder pela conversa dentro do 360.
 */
async function autorizado(req: Request): Promise<boolean> {
  try {
    if (req.headers.get("x-360-segredo") === await segredo("kommo_segredo")) return true;
  } catch { /* segue para o JWT */ }
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const r = await fetch(`${SB()}/rest/v1/rpc/pode_ck_falar`, {
    method: "POST", headers: { apikey: ANON, Authorization: auth, "Content-Type": "application/json" }, body: "{}",
  });
  if (r.status !== 200) return false;
  return (await r.json()) === true;
}

/**
 * TRAVA DO TICKET DUPLICADO.
 *
 * O vendedor às vezes abre duas vendas para o mesmo cliente e o Exact gera dois checklists.
 * Os dois ficam disponíveis para agendar, duas pessoas agendam datas diferentes, e o cliente
 * recebe duas propostas pelo mesmo WhatsApp. Aconteceu em 26/11 com a Isabella Feronato:
 * três datas, três atendentes, dois tickets.
 *
 * A pergunta é feita ao banco (ck_pode_enviar), que elege um principal entre os irmãos
 * abertos do mesmo cliente. Fica aqui, e não só na tela, porque daqui saem TODOS os envios —
 * inclusive os automáticos do cron. Falha de rede não bloqueia: se a consulta não responde,
 * o envio segue, porque travar por indisponibilidade seria pior que o problema.
 */
async function podeEnviarChecklist(chamado: string): Promise<{ pode: boolean; motivo?: string; principal?: string }> {
  try {
    const r = await fetch(`${SB()}/rest/v1/rpc/ck_pode_enviar`, {
      method: "POST",
      headers: { apikey: SR(), Authorization: `Bearer ${SR()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_chamado: chamado }),
    });
    if (r.status !== 200) return { pode: true };
    const d = await r.json();
    return d && typeof d === "object" ? d : { pode: true };
  } catch { return { pode: true }; }
}

let _tok = "", _base = "";
async function kommo(caminho: string, init: RequestInit = {}): Promise<{ st: number; d: any }> {
  if (!_tok) { _tok = await segredo("kommo_token"); _base = await segredo("kommo_base"); }
  const r = await fetch(_base + caminho, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${_tok}`, "Content-Type": "application/json" },
  });
  const t = await r.text();
  let d: any = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { st: r.status, d };
}

const soDig = (s: string) => String(s || "").replace(/\D/g, "");

/**
 * Acha o contato do cliente na Kommo.
 * A Kommo guarda muitos telefones SEM o nono dígito (4195362803 em vez de 41995362803),
 * então a busca é pelos 8 últimos dígitos — a única chave que casa nos dois formatos.
 */
async function acharContato(telefone: string) {
  const n = soDig(telefone);
  if (n.length < 10) return { erro: "telefone inválido" as const };
  const ult8 = n.slice(-8), ddd = n.slice(0, 2);
  const { st, d } = await kommo(`/api/v4/contacts?query=${ult8}&with=leads&limit=10`);
  if (st === 204) return { contatos: [] as any[] };
  if (st !== 200) return { erro: `busca falhou (${st})` as const };
  const todos = d?._embedded?.contacts || [];
  const fonesDe = (c: any) => (c.custom_fields_values || []).filter((f: any) => f.field_code === "PHONE")
    .flatMap((f: any) => (f.values || []).map((v: any) => soDig(v.value)));
  // Cliente duplicado na Kommo é comum, e as cópias costumam ter o telefone quebrado
  // (sem o nono dígito). Fica na frente quem bate EXATAMENTE com o número do 360 —
  // é esse que tem a conversa de WhatsApp viva. O resto entra só como reserva.
  const exato = todos.filter((c: any) => fonesDe(c).some((f: string) => f === n || f === "55" + n || f.slice(-11) === n));
  const porDDD = todos.filter((c: any) => {
    const fones = fonesDe(c);
    if (!fones.length) return false;
    return fones.some((f: string) => f.slice(-8) === ult8 && (f.length < 10 || f.slice(-11, -9) === ddd || f.slice(-10, -8) === ddd));
  });
  const ordem = [...exato, ...porDDD.filter((c: any) => !exato.includes(c)), ...todos.filter((c: any) => !exato.includes(c) && !porDDD.includes(c))];
  return { contatos: ordem };
}

async function situacao(telefone: string) {
  const r = await acharContato(telefone);
  if ("erro" in r) return { ok: false, motivo: r.erro };
  const contatos = r.contatos;
  if (!contatos.length) return { ok: true, achou: false, leads: [] as any[] };
  const ids = [...new Set(contatos.flatMap((c: any) => (c._embedded?.leads || []).map((l: any) => l.id)))];
  const leads: any[] = [];
  for (const id of ids.slice(0, 10)) {
    const { st, d } = await kommo(`/api/v4/leads/${id}`);
    if (st === 200 && d) leads.push({ id: d.id, funil: d.pipeline_id, etapa: d.status_id, nome_etapa: ETAPAS[d.status_id] || String(d.status_id) });
  }
  return { ok: true, achou: true, contato_id: contatos[0].id, contatos: contatos.map((c: any) => c.id), leads };
}

/** Cria contato + lead no funil do checklist. Reaproveita o contato quando ele já existe. */
async function criarCliente(it: any, contatoExistente?: number | null) {
  const fone = soDig(String(it.telefone || ""));
  const nome = String(it.cliente || "").trim() || "Cliente";
  const nomeLead = it.pedido ? `${nome} — venda ${it.pedido}` : nome;
  let contato_id: number | null = contatoExistente ?? null;
  let lead_id: number | null = null;

  if (contato_id) {
    const { st, d } = await kommo("/api/v4/leads", {
      method: "POST",
      body: JSON.stringify([{ name: nomeLead, pipeline_id: FUNIL_CK, status_id: ETAPA_CK_ENTRADA, _embedded: { contacts: [{ id: contato_id }] } }]),
    });
    if (st !== 200 && st !== 201) return { ok: false, st, d };
    lead_id = d?._embedded?.leads?.[0]?.id ?? null;
  } else {
    const { st, d } = await kommo("/api/v4/leads/complex", {
      method: "POST",
      body: JSON.stringify([{
        name: nomeLead, pipeline_id: FUNIL_CK, status_id: ETAPA_CK_ENTRADA,
        _embedded: { contacts: [{ name: nome, custom_fields_values: [{ field_code: "PHONE", values: [{ enum_code: "WORK", value: fone }] }] }] },
      }]),
    });
    if (st !== 200 && st !== 201) return { ok: false, st, d };
    const r0 = Array.isArray(d) ? d[0] : null;
    lead_id = r0?.id ?? null;
    contato_id = r0?.contact_id ?? null;
  }
  if (lead_id) {
    await kommo(`/api/v4/leads/${lead_id}/notes`, {
      method: "POST",
      body: JSON.stringify([{ note_type: "common", params: { text: `Criado pelo ALIANÇA 360 · checklist ${it.id}${it.pedido ? ` · venda ${it.pedido}` : ""}` } }]),
    });
  }
  return { ok: true, contato_id, lead_id };
}

/** Registro de cada mensagem que sai: é daqui que saem os números do checklist (quantas foram, de quem, e o que voltou).
 *  O vínculo guarda só o último envio; aqui fica a linha do tempo inteira, uma linha por mensagem. */
async function registrarEvento(e: Record<string, unknown>) {
  try {
    await fetch(`${SB()}/rest/v1/kommo_eventos`, {
      method: "POST",
      headers: { apikey: SR(), Authorization: `Bearer ${SR()}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify([{ canal: "kommo", em: new Date().toISOString(), ...e }]),
    });
  } catch { /* medir não pode derrubar o envio */ }
}

async function salvarVinculo(chamado_id: string, v: Record<string, unknown>) {
  await fetch(`${SB()}/rest/v1/kommo_vinculo?on_conflict=chamado_id`, {
    method: "POST",
    headers: { apikey: SR(), Authorization: `Bearer ${SR()}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ chamado_id, ...v, atualizado_em: new Date().toISOString() }]),
  });
}

/**
 * Os modelos aprovados começam com "Olá, {{contact.first_name}}!". Quando o contato da Kommo está
 * SEM nome (comum em quem chegou pelo WhatsApp e nunca foi cadastrado), a Kommo põe no lugar o
 * nome de EXEMPLO do modelo — "Bruno" — e o cliente recebe "Olá, Bruno!" (16/12: Josias, venda 1330716).
 * Antes de disparar, o contato sem nome (ou com nome que é só telefone / "Lead #…") recebe o nome
 * do cliente do 360 no PRIMEIRO NOME (que é o que o modelo usa); o nome completo do contato só é trocado se estiver vazio.
 */
const tituloNome = (s: string) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
async function nomeNoContato(contato_id: number | null | undefined, cliente: string) {
  try {
    if (!contato_id || !String(cliente || "").trim()) return;
    const { st, d } = await kommo(`/api/v4/contacts/${contato_id}`);
    if (st !== 200 || !d) return;
    const atual = String(d.name || "").trim(), primeiro = String(d.first_name || "").trim();
    const vazio = (x: string) => !x || /^[\d\s()+\-.]+$/.test(x) || /^(lead|contato|cliente)\s*#?\s*\d*$/i.test(x);
    if (!vazio(primeiro)) return;
    // o modelo usa o PRIMEIRO NOME do contato; vazio, a Kommo põe o exemplo ("Bruno"). Preenche com o
    // cliente do 360. O nome completo do contato só é trocado quando também está vazio.
    const nome = tituloNome(cliente), p = nome.split(" ");
    const corpo: Record<string, string> = { first_name: p[0], last_name: p.slice(1).join(" ") };
    if (vazio(atual)) corpo.name = nome;
    await kommo(`/api/v4/contacts/${contato_id}`, { method: "PATCH", body: JSON.stringify(corpo) });
  } catch { /* nome é melhoria: não derruba o envio */ }
}

/** Garante que o cliente tem lead no funil do checklist e devolve os ids. */
async function garantirLead(it: any) {
  const s = await situacao(String(it.telefone || ""));
  if (!s.ok) return { ok: false, motivo: (s as any).motivo };
  // todos os cadastros duplicados do cliente: a resposta dele pode voltar por qualquer um
  const contatos: number[] = (s as any).contatos || [];
  const jaCk = s.achou ? s.leads.find((l: any) => l.funil === FUNIL_CK) : null;
  if (jaCk) return { ok: true, lead_id: jaCk.id, contato_id: s.contato_id, origem: "encontrado", contatos };
  const noPre = s.achou ? s.leads.find((l: any) => l.funil === FUNIL_PRE) : null;
  if (noPre && noPre.etapa !== ETAPA_PRE_COMPROU) {
    const { st } = await kommo(`/api/v4/leads/${noPre.id}`, {
      method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL_CK, status_id: ETAPA_CK_ENTRADA }),
    });
    if (st === 200) return { ok: true, lead_id: noPre.id, contato_id: s.contato_id, origem: "movido", etapa_anterior: noPre.nome_etapa, contatos };
  }
  const c = await criarCliente(it, s.achou ? s.contato_id : null);
  if (!c.ok) return { ok: false, motivo: `não consegui criar o cliente na Kommo (${(c as any).st})` };
  return { ok: true, lead_id: c.lead_id, contato_id: c.contato_id, origem: "criado", contatos: [...contatos, c.contato_id].filter(Boolean) as number[] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (!await autorizado(req)) return json({ erro: "não autorizado" }, 401);
    const b = await req.json().catch(() => ({}));
    const acao = String(b.acao || "");

    if (acao === "conta") {
      const { st, d } = await kommo("/api/v4/account");
      return json({ st, conta: d?.name, subdominio: d?.subdomain });
    }

    if (acao === "localizar") return json(await situacao(String(b.telefone || "")));

    // nomes: preenche o primeiro nome dos contatos que estão sem (lista {contato_id, cliente}) — correção em lote
    if (acao === "nomes") {
      const l: any[] = Array.isArray(b.itens) ? b.itens.slice(0, 300) : [];
      let n = 0;
      for (const x of l) { await nomeNoContato(Number(x.contato_id), String(x.cliente || "")); n++; }
      return json({ ok: true, vistos: n });
    }

    // mover a etapa do lead na Kommo junto com a etapa do 360. Até aqui só o webhook das
    // respostas movia o funil; quando a atendente mudava a etapa na mão, a Kommo ficava para
    // trás e o cliente aparecia num lugar no 360 e noutro na Kommo.
    if (acao === "etapa") {
      const chamado = String(b.chamado || ""), etapa = String(b.etapa || "");
      if (!chamado || !etapa) return json({ erro: "faltou chamado ou etapa" }, 400);
      const alvo = ETAPA_POR_NOME[etapa];
      if (!alvo) return json({ ok: true, movido: false, motivo: "esta etapa do 360 não tem etapa equivalente na Kommo" });
      const q = await fetch(`${SB()}/rest/v1/kommo_vinculo?chamado_id=eq.${encodeURIComponent(chamado)}&select=lead_id`, { headers: { apikey: SR(), Authorization: `Bearer ${SR()}` } });
      const v = await q.json().catch(() => []);
      const lead_id = Array.isArray(v) && v.length ? v[0].lead_id : null;
      if (!lead_id) return json({ ok: true, movido: false, motivo: "este cliente ainda não tem conversa vinculada na Kommo" });
      const { st } = await kommo(`/api/v4/leads/${lead_id}`, {
        method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL_CK, status_id: alvo }),
      });
      if (st < 200 || st >= 300) return json({ erro: `a Kommo recusou mover o lead (${st})` }, 502);
      return json({ ok: true, movido: true, lead_id, etapa: ETAPAS[alvo] || String(alvo) });
    }

    // enviar: grava os campos no lead e dispara o bot que manda a mensagem aprovada.
    // Só devolve ok quando a Kommo aceitou o disparo — é isso que autoriza o 360
    // a reservar o horário e mover o cliente para "aguardando".
    if (acao === "enviar") {
      const it = { id: b.chamado, cliente: b.cliente, telefone: b.telefone, pedido: b.pedido };
      if (!it.id || !b.data) return json({ erro: "faltou chamado ou data" }, 400);

      // nada sai antes disto: dois tickets do mesmo cliente não falam com ele ao mesmo tempo
      const trava = await podeEnviarChecklist(String(it.id));
      if (!trava.pode) {
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: b.modelo === "nova_data" ? "retorno" : "primeiro", por: String(b.atendente || ""), erro: "ticket duplicado: " + (trava.motivo || "") });
        return json({ ok: false, duplicado: true, principal: trava.principal || null, erro: trava.motivo || "Este cliente já é tratado em outro ticket de checklist." }, 200);
      }

      const g = await garantirLead(it);
      if (!g.ok) {
        await salvarVinculo(String(it.id), { envio_status: "falhou", envio_em: new Date().toISOString(), envio_erro: g.motivo });
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: b.modelo === "nova_data" ? "retorno" : "primeiro", por: String(b.atendente || ""), erro: g.motivo });
        return json({ ok: false, erro: g.motivo }, 200);
      }
      await nomeNoContato(g.contato_id, String(it.cliente || ""));

      const campos = [
        { field_id: CF_ATENDENTE, values: [{ value: String(b.atendente || "") }] },
        { field_id: CF_PEDIDO, values: [{ value: String(b.pedido || "") }] },
        { field_id: CF_DATA, values: [{ value: String(b.data || "") }] },
        { field_id: CF_CHECKLIST, values: [{ value: String(it.id) }] },
      ];
      const up = await kommo(`/api/v4/leads/${g.lead_id}`, { method: "PATCH", body: JSON.stringify({ custom_fields_values: campos }) });
      if (up.st !== 200) {
        await salvarVinculo(String(it.id), { contato_id: g.contato_id, lead_id: g.lead_id, origem: g.origem, envio_status: "falhou", envio_em: new Date().toISOString(), envio_erro: `não consegui gravar os dados no lead (${up.st})` });
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: b.modelo === "nova_data" ? "retorno" : "primeiro", por: String(b.atendente || ""), erro: `não consegui gravar os dados no lead (${up.st})` });
        return json({ ok: false, erro: `não consegui gravar os dados no lead (${up.st})` }, 200);
      }

      // Três modelos aprovados, um bot cada na Kommo; o 360 diz qual usar.
      // Os cinco modelos do checklist estão APROVADOS pela Meta (conferido em 24/11/2026):
      // quando falta bot aqui é configuração nossa, não análise da Meta. A mensagem antiga
      // culpava a Meta e por isso o problema ficou meses escondido.
      const qual = b.modelo === "nova_data" ? "retorno" : b.modelo === "confirmacao" ? "confirmacao" : "primeiro";
      const CHAVE: Record<string, string> = {
        retorno: "kommo_bot_novadata", confirmacao: "kommo_bot_confirmacao", primeiro: "kommo_bot_primeiro",
      };
      let bot = 0;
      try { bot = Number(await segredo(CHAVE[qual])); } catch { /* ainda não configurado */ }
      if (!bot) {
        const motivo = `o bot do modelo "${qual}" não está configurado na Kommo (falta a chave ${CHAVE[qual]})`;
        await salvarVinculo(String(it.id), { contato_id: g.contato_id, lead_id: g.lead_id, origem: g.origem, contatos: (g as any).contatos || null, envio_status: "falhou", envio_em: new Date().toISOString(), envio_erro: motivo });
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: qual, por: String(b.atendente || ""), erro: motivo });
        return json({ ok: false, erro: motivo }, 200);
      }
      // ATENÇÃO: o 200 daqui é a Kommo ACEITAR o disparo, não o cliente ter recebido.
      // O salesbot só escreve em conversa que já existe; para contato novo ele roda, devolve 200
      // e não entrega nada — conferido em 24/11/2026: 100 clientes nessa situação, 5% de resposta
      // contra 70% de quem já tinha conversa. A correção é o bot ter create_chat_if_not_exists
      // na Kommo (é o que os bots de Transmissão têm e os nossos não tinham).
      // Por isso o status gravado aqui significa DISPARADO, e a tela fala assim.
      const run = await kommo(`/api/v4/bots/${bot}/run`, {
        method: "POST", body: JSON.stringify({ entity_id: g.lead_id, entity_type: "leads" }),
      });
      const ok = run.st >= 200 && run.st < 300;
      // o card da Kommo acompanha o 360: mensagem disparada = aguardando confirmação
      if (ok) await kommo(`/api/v4/leads/${g.lead_id}`, { method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL_CK, status_id: ETAPA_CK_AGUARDANDO }) });
      await salvarVinculo(String(it.id), {
        contato_id: g.contato_id, lead_id: g.lead_id, origem: g.origem, contatos: (g as any).contatos || null,
        envio_status: ok ? "enviado" : "falhou", envio_em: new Date().toISOString(),
        envio_erro: ok ? null : `a Kommo recusou o disparo (${run.st})`,
        envio_data_oferecida: String(b.data || ""),
      });
      await registrarEvento({ chamado_id: it.id, tipo: ok ? "enviado" : "falhou", modelo: qual,
        por: String(b.atendente || ""), data_oferecida: String(b.data || ""), erro: ok ? null : `a Kommo recusou o disparo (${run.st})` });
      return json(ok
        ? { ok: true, lead_id: g.lead_id, contato_id: g.contato_id, origem: g.origem }
        : { ok: false, erro: `a Kommo recusou o disparo (${run.st})` });
    }

    // mensagem: manda um texto livre pelo número do checklist.
    // Não usa modelo da Meta: o 360 grava o texto no campo do lead e dispara um bot de
    // um passo só, que entrega esse campo. A Meta só deixa passar texto livre se o
    // cliente escreveu nas últimas 24h — fora disso a mensagem não chega, e quem envia
    // precisa saber disso (o 360 avisa na tela).
    if (acao === "mensagem") {
      const texto = String(b.texto || "").trim();
      if (!b.chamado || !texto) return json({ erro: "faltou chamado ou texto" }, 400);
      const it = { id: b.chamado, cliente: b.cliente, telefone: b.telefone, pedido: b.pedido };

      let cf = 0, bot = 0;
      try { cf = Number(await segredo("kommo_cf_mensagem")); bot = Number(await segredo("kommo_bot_mensagem")); } catch { /* ainda não configurado */ }
      if (!cf || !bot) return json({ ok: false, erro: "o envio de mensagem pelo número do checklist ainda não está configurado na Kommo" }, 200);

      const g = await garantirLead(it);
      if (!g.ok) {
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: String(b.assunto || "documento"), por: String(b.por || ""), erro: g.motivo });
        return json({ ok: false, erro: g.motivo }, 200);
      }
      await nomeNoContato(g.contato_id, String(it.cliente || ""));

      const up = await kommo(`/api/v4/leads/${g.lead_id}`, {
        method: "PATCH",
        body: JSON.stringify({ custom_fields_values: [{ field_id: cf, values: [{ value: texto }] }] }),
      });
      if (up.st !== 200) {
        const erro = `não consegui gravar a mensagem no lead (${up.st})`;
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: String(b.assunto || "documento"), por: String(b.por || ""), erro });
        return json({ ok: false, erro }, 200);
      }

      const run = await kommo(`/api/v4/bots/${bot}/run`, {
        method: "POST", body: JSON.stringify({ entity_id: g.lead_id, entity_type: "leads" }),
      });
      const ok = run.st >= 200 && run.st < 300;
      // guarda o TEXTO que saiu: é o que a conversa dentro do 360 mostra. Sem isso a pessoa
      // via só "Mensagem enviada" e precisava abrir a Kommo para lembrar o que escreveu.
      await registrarEvento({ chamado_id: it.id, tipo: ok ? "enviado" : "falhou", modelo: String(b.assunto || "documento"),
        texto, por: String(b.por || ""), erro: ok ? null : `a Kommo recusou o disparo (${run.st})` });
      return json(ok
        ? { ok: true, lead_id: g.lead_id, contato_id: g.contato_id, origem: g.origem }
        : { ok: false, erro: `a Kommo recusou o disparo (${run.st})` });
    }

    // liberacao: pergunta ao cliente, por modelo aprovado, se pode mandar os documentos.
    // Funciona FORA da janela de 24h — é essa pergunta que abre a janela. Quando o cliente
    // responder qualquer coisa, o webhook (kommo-resposta) manda contrato e imagens sozinho.
    if (acao === "liberacao") {
      const it = { id: b.chamado, cliente: b.cliente, telefone: b.telefone, pedido: b.pedido };
      if (!it.id) return json({ erro: "faltou o chamado" }, 400);

      let bot = 0;
      try { bot = Number(await segredo("kommo_bot_liberacao")); } catch { /* ainda não configurado */ }
      // o modelo está aprovado pela Meta (24/11/2026). Se cai aqui, falta ligar o bot no nosso
      // lado — a mensagem antiga culpava a Meta e escondeu o problema de verdade por semanas.
      if (!bot) return json({ ok: false, erro: "o envio dos documentos ainda não está ligado na Kommo (falta a chave kommo_bot_liberacao) — avise a gestão" }, 200);

      const g = await garantirLead(it);
      if (!g.ok) {
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: "liberacao", por: String(b.por || ""), erro: g.motivo });
        return json({ ok: false, erro: g.motivo }, 200);
      }
      await nomeNoContato(g.contato_id, String(it.cliente || ""));
      // o modelo usa o nº do pedido; o atendente entra para a conversa ficar com cara de gente
      const up = await kommo(`/api/v4/leads/${g.lead_id}`, {
        method: "PATCH",
        body: JSON.stringify({ custom_fields_values: [
          { field_id: CF_PEDIDO, values: [{ value: String(b.pedido || "") }] },
          { field_id: CF_ATENDENTE, values: [{ value: String(b.por || "") }] },
          { field_id: CF_CHECKLIST, values: [{ value: String(it.id) }] },
        ] }),
      });
      if (up.st !== 200) {
        const erro = `não consegui gravar os dados no lead (${up.st})`;
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: "liberacao", por: String(b.por || ""), erro });
        return json({ ok: false, erro }, 200);
      }
      const run = await kommo(`/api/v4/bots/${bot}/run`, {
        method: "POST", body: JSON.stringify({ entity_id: g.lead_id, entity_type: "leads" }),
      });
      const ok = run.st >= 200 && run.st < 300;
      await registrarEvento({ chamado_id: it.id, tipo: ok ? "enviado" : "falhou", modelo: "liberacao",
        por: String(b.por || ""), erro: ok ? null : `a Kommo recusou o disparo (${run.st})` });
      return json(ok ? { ok: true, lead_id: g.lead_id } : { ok: false, erro: `a Kommo recusou o disparo (${run.st})` });
    }

    // agenda_liberada: o cliente não respondeu a mensagem do agendamento. Avisa que a data
    // reservada está sendo liberada e que vamos sugerir outra. Sai FORA das 24h, então precisa
    // de modelo aprovado pela Meta — o mesmo caminho da liberação de documentos.
    if (acao === "agenda_liberada") {
      const it = { id: b.chamado, cliente: b.cliente, telefone: b.telefone, pedido: b.pedido };
      if (!it.id) return json({ erro: "faltou o chamado" }, 400);

      let bot = 0;
      try { bot = Number(await segredo("kommo_bot_agenda_liberada")); } catch { /* ainda não configurado */ }
      if (!bot) return json({ ok: false, erro: "o aviso de agenda liberada ainda não está ligado na Kommo (falta a chave kommo_bot_agenda_liberada) — avise a gestão" }, 200);

      const g = await garantirLead(it);
      if (!g.ok) {
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: "agenda_liberada", por: String(b.por || ""), erro: g.motivo });
        return json({ ok: false, erro: g.motivo }, 200);
      }
      await nomeNoContato(g.contato_id, String(it.cliente || ""));
      const up = await kommo(`/api/v4/leads/${g.lead_id}`, {
        method: "PATCH",
        body: JSON.stringify({ custom_fields_values: [
          { field_id: CF_PEDIDO, values: [{ value: String(b.pedido || "") }] },
          { field_id: CF_ATENDENTE, values: [{ value: String(b.por || "") }] },
          { field_id: CF_CHECKLIST, values: [{ value: String(it.id) }] },
        ] }),
      });
      if (up.st !== 200) {
        const erro = `não consegui gravar os dados no lead (${up.st})`;
        await registrarEvento({ chamado_id: it.id, tipo: "falhou", modelo: "agenda_liberada", por: String(b.por || ""), erro });
        return json({ ok: false, erro }, 200);
      }
      const run = await kommo(`/api/v4/bots/${bot}/run`, {
        method: "POST", body: JSON.stringify({ entity_id: g.lead_id, entity_type: "leads" }),
      });
      const ok = run.st >= 200 && run.st < 300;
      await registrarEvento({ chamado_id: it.id, tipo: ok ? "enviado" : "falhou", modelo: "agenda_liberada",
        por: String(b.por || ""), erro: ok ? null : `a Kommo recusou o disparo (${run.st})` });
      return json(ok ? { ok: true, lead_id: g.lead_id } : { ok: false, erro: `a Kommo recusou o disparo (${run.st})` });
    }

    if (acao === "organizar" || acao === "sincronizar") {
      const aplicar = b.aplicar === true;
      const moverComprou = b.moverComprou === true;
      const itens: any[] = Array.isArray(b.clientes) ? b.clientes : [];
      const saida: any[] = [];
      for (const it of itens) {
        const s = await situacao(String(it.telefone || ""));
        if (!s.ok) { saida.push({ ...it, decisao: "erro", motivo: (s as any).motivo }); continue; }
        const jaCk = s.achou ? s.leads.find((l: any) => l.funil === FUNIL_CK) : null;
        if (jaCk) {
          if (aplicar) await salvarVinculo(it.id, { contato_id: s.contato_id, lead_id: jaCk.id, origem: "encontrado" });
          saida.push({ ...it, decisao: "nada", motivo: "já está no funil do checklist", lead: jaCk.id, etapa: jaCk.nome_etapa });
          continue;
        }
        const noPre = s.achou ? s.leads.find((l: any) => l.funil === FUNIL_PRE) : null;
        if (!noPre) {
          if (!aplicar) { saida.push({ ...it, decisao: "criar", motivo: s.achou ? "contato existe, sem lead" : "sem contato na Kommo" }); continue; }
          const c = await criarCliente(it, s.achou ? s.contato_id : null);
          if (!c.ok) { saida.push({ ...it, decisao: "falhou", motivo: `criação falhou (${c.st})` }); continue; }
          await salvarVinculo(it.id, { contato_id: c.contato_id, lead_id: c.lead_id, origem: "criado" });
          saida.push({ ...it, decisao: "criado", contato: c.contato_id, lead: c.lead_id });
          continue;
        }
        if (noPre.etapa === ETAPA_PRE_COMPROU && !moverComprou) {
          saida.push({ ...it, decisao: "deixar", motivo: 'está em "comprou" — preservado para a contagem do marketing', lead: noPre.id });
          continue;
        }
        if (!aplicar) { saida.push({ ...it, decisao: "mover", de: noPre.nome_etapa, lead: noPre.id }); continue; }
        const { st } = await kommo(`/api/v4/leads/${noPre.id}`, {
          method: "PATCH", body: JSON.stringify({ pipeline_id: FUNIL_CK, status_id: ETAPA_CK_ENTRADA }),
        });
        if (st === 200) await salvarVinculo(it.id, { contato_id: s.contato_id, lead_id: noPre.id, origem: "movido", etapa_anterior: noPre.nome_etapa });
        saida.push({ ...it, decisao: st === 200 ? "movido" : "falhou", de: noPre.nome_etapa, lead: noPre.id, st });
      }
      const resumo: Record<string, number> = {};
      for (const s of saida) resumo[s.decisao] = (resumo[s.decisao] || 0) + 1;
      return json({ aplicar, resumo, itens: saida });
    }

    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ erro: String((e as Error).message || e) }, 500);
  }
});
