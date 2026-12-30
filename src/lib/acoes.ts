// Todas as gravações passam por funções do banco, que conferem a permissão e registram o histórico.
import { sb } from "./supabase";

import type { ValorExact } from "./situacaoExact";

/** chama uma função do Supabase com o login da pessoa (para respostas em arquivo e envio multipart) */
async function chamarFuncao(nome: string, corpo: BodyInit, ct?: string): Promise<Response> {
  const tok = (await sb.auth.getSession()).data.session?.access_token || "";
  const base = (sb as any).supabaseUrl || (sb as any).rest?.url?.replace(/\/rest\/v1\/?$/, "") || "";
  return fetch(base + "/functions/v1/" + nome, { method: "POST", body: corpo, headers: { Authorization: "Bearer " + tok, apikey: (sb as any).supabaseKey || "", ...(ct ? { "Content-Type": ct } : {}) } });
}
// Leituras (não mudam nada no banco): se o banco engasgar — rede caiu, tempo esgotado, 502/503/522 —
// tenta de novo sozinha com espera crescente, em vez de a tela mostrar "Failed to fetch" e uma lista vazia.
// Ações que gravam NÃO repetem: um "Failed to fetch" pode ter chegado ao banco e gravado.
const SO_LEITURA = /^(ck_agenda_saidas|produto_foto_tatico|pvr_(lista|ficha|ficha_produtos|numeros|resumo|produto_buscar)|mt_conversa|mt_quadro_livre|mt_fabricas|mt_calendario|mt_fila|mt_ficha|mt_agenda|mt_montadores|mt_disponiveis|mt_sugerir|mt_whats_(resumo|situacao)|mt_os_irmas|mt_finalizados|mt_finalizacao|mt_pode_whats|mt_meus_enviados|mt_analise|mt_suporte_(lista|contagem|meus|da_os|ver)|mt_avulso_lista|mt_exact_resultado|mt_distribuir|ck_cupons_lista)/;
const FALHA_PASSAGEIRA = /failed to fetch|fetch failed|network|timeout|statement timeout|57014|ocupado|connection|502|503|504|520|522|load failed/i;
async function rpc<T = any>(fn: string, args: Record<string, any> = {}): Promise<T> {
  const tentativas = SO_LEITURA.test(fn) ? 4 : 1;
  for (let i = 0; ; i++) {
    const { data, error } = await sb.rpc(fn, args);
    if (!error) return data as T;
    const msg = String(error.message || "") + " " + String((error as any).code || "") + " " + String((error as any).details || "");
    if (i + 1 >= tentativas || !FALHA_PASSAGEIRA.test(msg)) {
      throw new Error(FALHA_PASSAGEIRA.test(msg) ? "O banco está lento agora — tente de novo em instantes" : (error.message || "Não foi possível concluir a ação"));
    }
    await new Promise(r => setTimeout(r, 2000 * (i + 1) + Math.random() * 2000));
  }
}
const nz = (v: any) => (v === "" || v === undefined ? null : v);

/** imagem ou PDF extra da montagem: a imagem é reduzida, o PDF vai como está */
async function prepararExtra(file: File): Promise<{ b: Blob; mime: string; ex: string; nome: string }> {
  const ehPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (ehPdf && file.size > 20 * 1024 * 1024) throw new Error("PDF acima de 20 MB");
  const b: Blob = ehPdf ? file : ((await comprimir(file)) || file);
  const mime = ehPdf ? "application/pdf" : b.type && /^image\/(jpeg|png|webp)$/i.test(b.type) ? b.type : "image/jpeg";
  const ex = ehPdf ? "pdf" : mime === "image/png" ? "png" : "jpg";
  return { b, mime, ex, nome: (file.name || (ehPdf ? "arquivo" : "imagem")).replace(/\.[^.]+$/, "") + "." + ex };
}

/** nota fiscal: PDF e XML vão como estão; foto é reduzida */
async function prepararNota(file: File): Promise<{ b: Blob; mime: string; ex: string }> {
  if (file.size > 20 * 1024 * 1024) throw new Error("Arquivo acima de 20 MB");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return { b: file, mime: "application/pdf", ex: "pdf" };
  if (/xml$/i.test(file.type) || /\.xml$/i.test(file.name)) return { b: file, mime: "application/xml", ex: "xml" };
  if (!/^image\//i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error("Envie a nota em PDF, XML ou foto");
  const b: Blob = (await comprimir(file)) || file; const mime = b.type || "image/jpeg";
  return { b, mime, ex: mime === "image/png" ? "png" : "jpg" };
}

export const A = {
  criarChamado: (p: any) => rpc<string>("criar_chamado", { p }),
  trocarConsultor: (id: string, consultor: string, motivo: string) => rpc("trocar_consultor", { p_id: id, p_consultor: consultor, p_motivo: motivo }),
  marcarLitoral: (id: string, sim: boolean) => rpc("marcar_litoral", { p_id: id, p_sim: sim }),
  litoralDecidir: (id: string, aprovar: boolean, obs = "") => rpc("litoral_decidir", { p_id: id, p_aprovar: aprovar, p_obs: obs }),
  pedirVendedorLoja: (id: string, sim: boolean) => rpc("pedir_vendedor_loja", { p_id: id, p_sim: sim }),
  alternarUrgente: (id: string) => rpc("alternar_urgente", { p_id: id }),
  mudarStatus: (id: string, s: string) => rpc("mudar_status", { p_id: id, p_status: s }),
  registrarRetorno: (id: string, previsao: string, quem: string, texto: string) => rpc("registrar_retorno", { p_id: id, p_previsao: nz(previsao), p_quem: quem, p_texto: texto }),
  definirFabrica: (id: string, fab: string) => rpc("definir_fabrica", { p_id: id, p_fab: fab }),
  alterarPrazo: (id: string, data: string) => rpc("alterar_prazo", { p_id: id, p_data: nz(data) }),
  adicionarNota: (id: string, texto: string) => rpc("adicionar_nota", { p_id: id, p_texto: texto }),
  // complemento de quem ABRIU a solicitação: a anotação interna exige tratar o chamado, e quem pediu
  // (gerente, loja, call center de outro setor) não trata — ficava sem como acrescentar informação
  chamadoComplementar: (id: string, texto: string) => rpc("chamado_complementar", { p_id: id, p_texto: texto }),
  // quem montou e quem agendou: histórico de montagem do cliente (Exact) e o vínculo na solicitação
  montagemDoCliente: (cliente: string, limite = 6) => rpc<any[]>("montagem_do_cliente", { p_cliente: cliente, p_limite: limite }),
  montagemVincular: (id: string, os = "") => rpc<any>("chamado_montagem_vincular", { p_id: id, p_os: os }),
  // o nome que veio do Exact pode não ser mais quem cuida disso: troca à mão, ou joga para o setor
  montagemPessoa: (id: string, quem: "montador" | "operadora", valor = "") => rpc<any>("chamado_montagem_pessoa", { p_id: id, p_quem: quem, p_valor: valor }),
  // só ACRESCENTA telefone na ficha do cliente: nunca apaga nem troca o que já estava
  telefoneIncluir: (id: string, telefone: string) => rpc<any>("chamado_telefone_incluir", { p_id: id, p_telefone: telefone }),
  // pelo CPF: nome, as vendas do cliente (da mais nova para a mais velha) e a última montagem feita,
  // para a tela de nova solicitação oferecer a venda em vez de pedir para digitar
  clienteParaSolicitacao: (doc: string, nome = "") => rpc<any>("cliente_para_solicitacao", { p_doc: doc, p_nome: nome }),
  definirCanalAnuncio: (id: string, canal: string) => rpc("definir_canal_anuncio", { p_id: id, p_canal: canal }),
  salvarTratativa: (id: string, campos: any) => rpc("salvar_tratativa", { p_id: id, p_campos: campos }),
  alternarMarcacao: (id: string, campo: string) => rpc("alternar_marcacao", { p_id: id, p_campo: campo }),
  entregaParaFabrica: (id: string) => rpc("entrega_para_fabrica", { p_id: id }),
  encaminharSetor: (id: string, setor: string) => rpc("encaminhar_setor", { p_id: id, p_setor: setor }),
  alterarStatusCliente: (id: string, novo: string, dataLoja?: string) => rpc("alterar_status_cliente", { p_id: id, p_novo: novo, ...(dataLoja ? { p_data_loja: dataLoja } : {}) }),
  direcionarConsultor: (id: string, consultor: string, dataVisita: string, endereco: string) =>
    rpc("direcionar_consultor", { p_id: id, p_consultor: consultor, p_data_visita: nz(dataVisita), p_endereco: endereco || "" }),
  agendarLoja: (id: string, dataLoja: string, medidas: string, obs: string, querProjeto?: string) =>
    rpc("agendar_loja", { p_id: id, p_data_loja: nz(dataLoja && dataLoja.length === 10 ? dataLoja + "T09:00" : dataLoja), p_medidas: medidas, p_obs: obs, p_quer_projeto: querProjeto || null }),
  vendedorStatus: (id: string, status: string, data: string, parecer: string) => rpc("vendedor_status", { p_id: id, p_status: status, p_data: nz(data), p_parecer: parecer || "" }),
  pedirAcompanhamento: (id: string, motivo: string) => rpc("pedir_acompanhamento", { p_id: id, p_motivo: motivo }),
  assumirAcompanhamento: (id: string) => rpc("assumir_acompanhamento", { p_id: id }),
  encerrarAcompanhamento: (id: string, obs: string) => rpc("encerrar_acompanhamento", { p_id: id, p_obs: obs || "" }),
  iniciarAtendimento: (id: string) => rpc("iniciar_atendimento", { p_id: id }),
  medidaDirecionar: (id: string, medidor: string, data: string, endereco: string) => rpc("medida_direcionar", { p_id: id, p_medidor: medidor, p_data: nz(data), p_endereco: endereco || "" }),
  medidaRealizada: (id: string, medidas: string, obs: string) => rpc("medida_realizada", { p_id: id, p_medidas: medidas || "", p_obs: obs || "" }),
  medidaContato: (id: string, data: string | null, obs = "") => rpc("medida_contato", { p_id: id, p_data: data ? (data.length === 10 ? data + "T09:00" : data) : null, p_obs: obs }),
  medidaRefazer: (id: string, motivo: string) => rpc("medida_refazer", { p_id: id, p_motivo: motivo }),
  /**
   * Reabre uma medida JÁ APROVADA (só Supervisão de Medidas / Gestão).
   * Volta para aguardando medição, marcada urgente, e o checklist perde o "medida aprovada".
   */
  medidaReativar: (id: string) => rpc<string>("medida_reativar", { p_id: id }),
  medidaReabrir: (id: string, motivo: string, medidor?: string | null, data?: string | null) =>
    rpc<any>("medida_reabrir", { p_id: id, p_motivo: motivo, p_medidor: medidor || null, p_data: data || null }),
  /** devolve a medida com a lista do que está faltando (vira "Confirmação de medida" para quem mede) */
  medidaDevolver: (id: string, itens: string[], motivo: string) => rpc("medida_devolver", { p_id: id, p_itens: itens, p_motivo: motivo }),
  medidaFaltandoMarcar: (id: string, idx: number, ok: boolean) => rpc("medida_faltando_marcar", { p_id: id, p_idx: idx, p_ok: ok }),
  medidaDataLimite: (id: string, data: string | null) => rpc("medida_data_limite", { p_id: id, p_data: data }),
  /** unidades do mesmo cliente numa medida só (prédio com vários apartamentos) */
  medidaUnidadeAdd: (id: string, nome: string, obs = "") => rpc<any>("medida_unidade_add", { p_id: id, p_nome: nome, p_obs: obs }),
  medidaUnidadeEditar: (id: string, idx: number, nome: string, obs = "") => rpc<any>("medida_unidade_editar", { p_id: id, p_idx: idx, p_nome: nome, p_obs: obs }),
  medidaUnidadeRemover: (id: string, idx: number) => rpc<any>("medida_unidade_remover", { p_id: id, p_idx: idx }),
  /** observação que quem vai medir precisa ler (vem da venda no Exact ou escrita aqui).
   *  Supervisão de Medidas / Gestão escrevem já liberada; os outros entram pendentes de liberação. */
  // ───────────── montagem no 360 (fase de teste, só quem tem o acesso "montagem_360")
  // Nada aqui escreve no Exact nem dispara Kommo: grava só nas tabelas mt_* do 360.
  mtFila: (tipo = "", classe = "", q = "", limite = 200, ordem = "antigas", de: string | null = null, ate: string | null = null, cidade = "", bairro = "") =>
    rpc<any[]>("mt_fila", { p_tipo: tipo, p_classe: classe, p_q: q, p_limite: limite, p_ordem: ordem, p_de: de, p_ate: ate, p_cidade: cidade, p_bairro: bairro }),
  mtFilaRegioes: (tipo = "", classe = "") => rpc<any[]>("mt_fila_regioes", { p_tipo: tipo, p_classe: classe }),
  mtFilaResumo: () => rpc<any>("mt_fila_resumo"),
  mtConversa: (os: number) => rpc<any>("mt_conversa", { p_os: os }),
  mtWhatsTexto: (os: number, texto: string) => rpc<number>("mt_whats_texto", { p_os: os, p_texto: texto }),
  mtOsHoras: (os: number, horas: number | null) => rpc<any>("mt_os_horas", { p_os: os, p_horas: horas }),
  mtQuadroLivre: (de: string, ate: string) => rpc<any[]>("mt_quadro_livre", { p_de: de, p_ate: ate }),
  mtCalendario: (de: string, ate: string, montador: number | null = null) => rpc<any[]>("mt_calendario", { p_de: de, p_ate: ate, p_montador: montador }),
  /** fábrica do projetado de cada O.S.: { "<os>": ["Luciane"] } */
  mtFabricas: (oss: number[]) => rpc<Record<string, string[]>>("mt_fabricas", { p_oss: oss }),
  mtCalendarioResumo: () => rpc<any>("mt_calendario_resumo"),
  mtCalendarioSincronizar: () => rpc<number>("mt_exact_calendario"),
  mtMontadores: (de?: string, ate?: string, classe = "") => rpc<any[]>("mt_montadores", { p_de: nz(de), p_ate: nz(ate), p_classe: classe }),
  /** a ficha do cliente: endereço de entrega, valor ao montador, produtos, imagens e as outras montagens dele */
  mtFicha: (os: number) => rpc<any>("mt_ficha", { p_os: os }),
  mtMontadorMonta: (montador: string, monta: "projetado" | "pronta" | "ambos") => rpc("mt_montador_monta", { p_montador: montador, p_monta: monta }),
  // regiões que o montador atende: "CURITIBA" (cidade inteira) ou "CURITIBA / BOQUEIRÃO" (só o bairro). Vazio = qualquer lugar.
  ckWhatsControle: (de?: string, ate?: string) => rpc<any>("ck_whats_controle", { p_de: nz(de), p_ate: nz(ate) }),
  mtWhatsControle: (de?: string, ate?: string) => rpc<any>("mt_whats_controle", { p_de: nz(de), p_ate: nz(ate) }),
  mtRespostasWhats: (de?: string, ate?: string) => rpc<any[]>("mt_respostas_whats", { p_de: nz(de), p_ate: nz(ate) }),
  mtSemMontagem: (de?: string, ate?: string) => rpc<any[]>("mt_sem_montagem", { p_de: nz(de), p_ate: nz(ate) }),
  mtZonas: () => rpc<any[]>("mt_zonas", {}),
  mtZonasAtualizar: () => rpc("mt_zonas_atualizar", {}),
  mtRegioesSalvar: (montador: string, regioes: string[]) => rpc("mt_montador_regioes_salvar", { p_montador: montador, p_regioes: regioes }),
  /** texto do WhatsApp já preenchido — só para ver; nada é enviado enquanto a Kommo não for ligada */
  mtModelo: (os: number, qual = "agendamento") => rpc<string>("mt_modelo", { p_os: os, p_qual: qual }),
  // leitura do Exact: dispara e lê o resultado depois (mesmo desenho das outras telas de montagem)
  mtSincronizar: () => rpc<number>("mt_exact_sincronizar"),
  /** arquivos do projeto: lista no Exact, baixa o que falta e devolve link assinado de cada um */
  mtArquivos: (os: number) => rpc<number>("mt_exact_arquivos", { p_os: os }),
  mtExactResultado: (req: number) => rpc<any>("mt_exact_resultado", { p_req: req }),
  mtConferenciaExact: () => rpc<any>("mt_conferencia_exact", {}),
  mtAgenda: (de: string, ate: string, montador?: string | null) => rpc<any[]>("mt_agenda", { p_de: de, p_ate: ate, p_montador: montador || null }),
  /** datas possíveis para a O.S. com aquele montador — já em dias seguidos quando não cabe num dia */
  mtSugerir: (os: number, montador: string, de?: string | null, quantos = 8, horas?: number | null, n?: number | null) => rpc<any[]>("mt_sugerir", { p_os: os, p_montador: montador, p_de: nz(de), p_quantos: quantos, p_horas: horas ?? null, p_n: n ?? null }),
  mtOsIrmas: (os: number) => rpc<any[]>("mt_os_irmas", { p_os: os }),
  // WhatsApp da montagem (por enquanto só a gestão): reservar + mensagem, situação, respostas, distribuição em massa
  mtPodeWhats: () => rpc<boolean>("mt_pode_whats"),
  mtAgendarWhats: (os: number, montador: string, dias: string[], hora = "08:00", obs = "") =>
    rpc<any>("mt_agendar_whats", { p_os: os, p_montador: montador, p_dias: dias, p_hora: hora, p_obs: obs }),
  /** O.S. juntas do mesmo cliente: a mensagem sai só da principal (1º dia); as outras confirmam junto quando ela confirmar */
  mtAgendarWhatsVarias: (os: number, extras: number[], montador: string, dias: string[], hora = "08:00", obs = "") =>
    rpc<any>("mt_agendar_whats_varias", { p_os: os, p_extras: extras, p_montador: montador, p_dias: dias, p_hora: hora, p_obs: obs }),
  mtWhatsSituacao: (os: number) => rpc<any>("mt_whats_situacao", { p_os: os }),
  mtWhatsResumo: () => rpc<any>("mt_whats_resumo"),
  mtWhatsAtendido: (os: number, acao: "confirmar" | "fila") => rpc<void>("mt_whats_atendido", { p_os: os, p_acao: acao }),
  mtDistribuir: (oss: number[], montadores: string[], de: string, ate: string, hora = "08:00") =>
    rpc<any[]>("mt_distribuir", { p_oss: oss, p_montadores: montadores, p_de: de, p_ate: ate, p_hora_ini: hora }),
  mtMeusEnviados: () => rpc<any[]>("mt_meus_enviados"),
  mtCiente: (os: number) => rpc<void>("mt_ciente", { p_os: os }),
  mtAgendarVarias: (os: number, extras: number[], montador: string, dias: string[], hora = "08:00", aguardando = false, canal = "telefone", obs = "") =>
    rpc<any>("mt_agendar_varias", { p_os: os, p_extras: extras, p_montador: montador, p_dias: dias, p_hora: hora, p_aguardando: aguardando, p_canal: canal, p_obs: obs }),
  mtAgendar: (os: number, montador: string, dias: string[], hora = "08:00", aguardando = false, canal = "telefone", obs = "") =>
    rpc<any>("mt_agendar", { p_os: os, p_montador: montador, p_dias: dias, p_hora: hora, p_aguardando: aguardando, p_canal: canal, p_obs: obs }),
  mtResposta: (os: number, tipo: "confirmou" | "outra_data" | "em_obra" | "outro", texto = "") => rpc("mt_resposta", { p_os: os, p_tipo: tipo, p_texto: texto }),
  mtDesagendar: (os: number, motivo = "") => rpc("mt_desagendar", { p_os: os, p_motivo: motivo }),
  mtCapacidade: (montador: string, horas: number, dias: number[]) => rpc("mt_capacidade_set", { p_montador: montador, p_horas: horas, p_dias: dias }),
  mtBloqueioAdd: (montador: string | null, de: string, ate: string, motivo: string, obs = "") => rpc<number>("mt_bloqueio_add", { p_montador: montador, p_de: de, p_ate: ate, p_motivo: motivo, p_obs: obs }),
  mtBloqueioRemover: (id: number) => rpc("mt_bloqueio_remover", { p_id: id }),
  /** "dias disponíveis" como no checklist: os próximos dias e, em cada um, quem pode ir (360 + Exact já descontados) */
  mtDisponiveis: (os: number, de?: string | null, dias = 21, horas?: number | null) => rpc<any>("mt_disponiveis", { p_os: os, p_de: nz(de), p_dias: dias, p_horas: horas ?? null }),
  /** montagem realizada pelo cliente: finaliza no 360 e — se a O.S. estiver liberada — no Exact (status FINALIZADO) */
  mtFinalizarCliente: (os: number, obs = "") => rpc<any>("mt_finalizar_cliente", { p_os: os, p_obs: obs }),
  mtFinalizarReenviar: (os: number) => rpc<any>("mt_finalizar_reenviar", { p_os: os }),
  mtFinalizacao: (os: number) => rpc<any>("mt_finalizacao_get", { p_os: os }),
  /** desfaz a finalização no 360 — só enquanto o Exact não finalizou (para testar de novo) */
  mtFinalizacaoDesfazer: (os: number) => rpc<any>("mt_finalizacao_desfazer", { p_os: os }),
  mtFinalizados: (q = "", limite = 300) => rpc<any[]>("mt_finalizados", { p_q: q, p_limite: limite }),
  // app do montador: só o que é dele (calendário do Exact no nome dele + o que o 360 agendou para ele)
  mtMinhasMontagens: (de: string, ate: string | null = null, dias = 7) => {
    const fim = ate || (() => { const x = new Date(de + "T12:00"); x.setDate(x.getDate() + Math.max(1, dias) - 1); return x.toISOString().slice(0, 10); })();
    return rpc<any>("mt_minhas_montagens", { p_de: de, p_ate: fim });
  },
  /** PDF "Imprimir Agenda" do Exact (itens com o valor do montador + imagens do projeto): baixa no aparelho */
  mtFichaPdf: async (os: number) => {
    const { data, error } = await sb.functions.invoke("montagem-ficha-pdf", { body: { os } });
    if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* */ } throw new Error(m || "Não foi possível gerar o PDF"); }
    if (data?.erro) throw new Error(data.erro);
    const bin = atob(String(data.pdf)); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const blob = new Blob([u8], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = data.nome || `agenda-OS-${os}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  },
  mtMinhaOs: (os: number) => rpc<any>("mt_minha_os", { p_os: os }),
  // Imagens da montagem (Suporte Checklist / Vânia / Gestão): imagens extras na O.S. e tirar imagem errada
  mtImgBuscar: (q: string) => rpc<any[]>("mt_img_buscar", { p_q: q }),
  mtImgCarregar: (os: number) => rpc<number>("mt_img_carregar", { p_os: os }),
  mtImgLista: (os: number) => rpc<any>("mt_img_lista", { p_os: os }),
  mtImgDoCliente: (os: number) => rpc<any[]>("mt_img_do_cliente", { p_os: os }),
  /** montador: os extras da O.S. dele, com link (para a O.S. sem venda, que não passa pela busca do Exact) */
  mtMinhasExtras: async (os: number) => {
    const l = (await rpc<any[]>("mt_minhas_extras", { p_os: os })) || []; if (!l.length) return [];
    const links = await A.mtImgLinks(l.map(x => x.path));
    return l.map(x => ({ nome: x.nome, mime: x.mime, url: links[x.path] || "", extra: true })).filter(x => x.url);
  },
  mtImgOcultar: (os: number, id: number, ocultar: boolean) => rpc<string>("mt_img_ocultar", { p_os: os, p_id: id, p_ocultar: ocultar }),
  mtAnexoOcultar: (os: number, chave: string, nome: string, ocultar: boolean) => rpc<string>("mt_anexo_ocultar", { p_os: os, p_chave: chave, p_nome: nome, p_ocultar: ocultar }),
  /** sobe uma imagem extra para a O.S. (reduzida, JPEG) e registra — aparece para o montador e no PDF da ficha */
  mtImgSubir: async (os: number, file: File) => {
    const { b, mime, ex, nome } = await prepararExtra(file);
    const path = `extra/${os}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ex}`;
    const up = await sb.storage.from("montagem").upload(path, b, { contentType: mime, upsert: false });
    if (up.error) throw new Error("Não subiu a imagem: " + up.error.message);
    try { return await rpc<number>("mt_img_add", { p_os: os, p_path: path, p_nome: nome, p_mime: mime, p_bytes: b.size }); }
    catch (e) { await sb.storage.from("montagem").remove([path]); throw e; }
  },
  /** só apaga o arquivo guardado se nenhuma outra O.S. ainda usa (o mesmo arquivo pode ter vindo da venda) */
  mtImgApagarArquivo: async (path: string) => { if (await rpc<boolean>("mt_vimg_soltar", { p_path: path })) await sb.storage.from("montagem").remove([path]); },
  // venda que ainda não tem O.S. de montagem (checklist, medida, fábrica): o arquivo fica na venda e entra sozinho na O.S. quando ela nascer
  mtVimgBuscar: (q: string) => rpc<any[]>("mt_vimg_buscar", { p_q: q }),
  mtVimgLista: (venda: string) => rpc<any>("mt_vimg_lista", { p_venda: venda }),
  mtVimgSubir: async (venda: string, file: File) => {
    const { b, mime, ex, nome } = await prepararExtra(file);
    const path = `extra/venda/${venda}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ex}`;
    const up = await sb.storage.from("montagem").upload(path, b, { contentType: mime, upsert: false });
    if (up.error) throw new Error("Não subiu o arquivo: " + up.error.message);
    try { return await rpc<number>("mt_vimg_add", { p_venda: venda, p_path: path, p_nome: nome, p_mime: mime, p_bytes: b.size }); }
    catch (e) { await sb.storage.from("montagem").remove([path]); throw e; }
  },
  mtImgLinks: async (paths: string[]) => {
    if (!paths.length) return {} as Record<string, string>;
    const { data } = await sb.storage.from("montagem").createSignedUrls(paths, 60 * 60);
    const m: Record<string, string> = {}; (data || []).forEach((x: any, i: number) => { if (x?.signedUrl) m[paths[i]] = x.signedUrl; }); return m;
  },
  // nota fiscal do montador: ele envia pelo aplicativo (Financeiro); a loja confere em Montagens efetivadas e pagamento
  mtMinhasNfs: () => rpc<any[]>("mt_minhas_nfs"),
  mtMinhaNfEnviar: async (de: string, ate: string, file: File) => {
    const uid = (await sb.auth.getUser()).data.user?.id || ""; const p = await prepararNota(file);
    const path = `campo/${uid}/nota/${de}_${ate}/${Date.now()}.${p.ex}`;
    const up = await sb.storage.from("montagem").upload(path, p.b, { contentType: p.mime, upsert: false }); if (up.error) throw new Error("Não subiu a nota: " + up.error.message);
    return rpc<void>("mt_minha_nf_enviar", { p_de: de, p_ate: ate, p_path: path, p_nome: file.name || "nota." + p.ex });
  },
  nfAnexar: async (x: { chave: string; id: string | null; nome: string; de: string; ate: string; valor: number }, file: File) => {
    const p = await prepararNota(file); const path = `nota/${x.de}_${x.ate}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${p.ex}`;
    const up = await sb.storage.from("montagem").upload(path, p.b, { contentType: p.mime, upsert: false }); if (up.error) throw new Error("Não subiu a nota: " + up.error.message);
    return rpc<void>("montagem_nf_anexar", { p_chave: x.chave, p_montador_id: x.id, p_montador: x.nome, p_de: x.de, p_ate: x.ate, p_valor: x.valor, p_path: path, p_nome: file.name || "nota." + p.ex });
  },
  nfDevolver: (chave: string, de: string, ate: string, motivo: string) => rpc<void>("montagem_nf_devolver", { p_chave: chave, p_de: de, p_ate: ate, p_motivo: motivo }),
  /** abre um arquivo do balde da montagem em outra aba (a aba nasce no toque, senão o celular bloqueia) */
  abrirArquivoMontagem: async (path: string) => {
    const w = window.open("", "_blank");
    const { data, error } = await sb.storage.from("montagem").createSignedUrl(path, 60 * 30);
    if (error || !data?.signedUrl) { w?.close(); throw new Error("Não foi possível abrir o arquivo"); }
    if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl;
  },
  baixarArquivoMontagem: async (path: string): Promise<Blob> => { const { data, error } = await sb.storage.from("montagem").download(path); if (error || !data) throw new Error(error?.message || "arquivo não encontrado"); return data; },
  mtMeuFinanceiro: (quinzenas = 8) => rpc<any>("mt_meu_financeiro", { p_quinzenas: quinzenas }),
  mtMeuHistorico: (dias = 90) => rpc<any[]>("mt_meu_historico", { p_dias: dias }),
  mtMinhasAssistencias: () => rpc<any>("mt_minhas_assistencias"),
  /** o montador marca no app que começou / terminou a montagem (hora + localização, se o celular deixar) */
  mtIniciarMontagem: (os: number, g: { lat: number; lng: number; prec: number } | null) =>
    rpc<any>("mt_iniciar_montagem", { p_os: os, p_lat: g?.lat ?? null, p_lng: g?.lng ?? null, p_prec: g?.prec ?? null }),
  mtFinalizarMontagem: (os: number, g: { lat: number; lng: number; prec: number } | null, obs = "") =>
    rpc<any>("mt_finalizar_montagem", { p_os: os, p_lat: g?.lat ?? null, p_lng: g?.lng ?? null, p_prec: g?.prec ?? null, p_obs: obs }),
  mtMinhaExecucao: (os: number) => rpc<any>("mt_minha_execucao", { p_os: os }),
  mtFotoAdd: (os: number, path: string, nome = "") => rpc<any>("mt_foto_add", { p_os: os, p_path: path, p_nome: nome }),
  mtFotoRemover: (path: string) => rpc("mt_foto_remover", { p_path: path }),
  mtMinhasFotos: (os: number) => rpc<any[]>("mt_minhas_fotos", { p_os: os }),
  mtAssistAbrir: (os: number, tipo: "assistencia" | "peca" | "avaria", produto: string, descricao: string, fotos: string[], peca?: any) =>
    rpc<any>("mt_assist_abrir", { p_os: os, p_tipo: tipo, p_produto: produto, p_descricao: descricao, p_fotos: fotos, p_peca: peca || null }),
  mtItensDaOs: (os: number) => rpc<any[]>("mt_itens_da_os", { p_os: os }),
  mtMeuPainel: () => rpc<any>("mt_meu_painel"),
  mtConclusaoSalvar: (os: number, p: any) => rpc<any>("mt_conclusao_salvar", { p_os: os, p }),
  mtMinhaConclusao: (os: number) => rpc<any>("mt_minha_conclusao", { p_os: os }),
  mtAnaliseConclusao: (exec: number) => rpc<any>("mt_analise_conclusao", { p_exec: exec }),
  mtValores: (os: number) => rpc<any>("mt_valores", { p_os: os }),
  mtValorAlterar: (os: number, frp: number, valor: number, motivo: string) => rpc<any>("mt_valor_alterar", { p_os: os, p_frp: frp, p_valor: valor, p_motivo: motivo }),
  mtMassaVerificar: (oss: number[]) => rpc<any>("mt_massa_verificar", { p_oss: oss }),
  mtExactEnviar: (os: number) => rpc<any>("mt_exact_enviar", { p_os: os }),
  mtDiaMontador: (montador: string, dia: string, os: number) => rpc<any>("mt_dia_montador", { p_montador: montador, p_dia: dia, p_os: os }),
  mtEmObra: (os: number, motivo: string, retomar: string | null) => rpc<void>("mt_em_obra", { p_os: os, p_motivo: motivo, p_retomar: retomar || null }),
  mtEmObraVoltar: (os: number) => rpc<void>("mt_em_obra_voltar", { p_os: os }),
  mtEmObraVer: (os: number) => rpc<any>("mt_em_obra_ver", { p_os: os }),
  mtWhatsResolvido: (os: number) => rpc<void>("mt_whats_resolvido", { p_os: os }),
  mtAgendarForcar: (os: number, montador: string, dias: string[], hora: string, aguardando: boolean, canal: string, obs: string) => rpc<any>("mt_agendar_forcar", { p_os: os, p_montador: montador, p_dias: dias, p_hora: hora, p_aguardando: aguardando, p_canal: canal, p_obs: obs }),
  mtAgendarWhatsForcar: (os: number, montador: string, dias: string[], hora: string, obs: string) => rpc<any>("mt_agendar_whats_forcar", { p_os: os, p_montador: montador, p_dias: dias, p_hora: hora, p_obs: obs }),
  mtAgendarVariasForcar: (os: number, extras: number[], montador: string, dias: string[], hora: string, aguardando: boolean, canal: string, obs: string) => rpc<any>("mt_agendar_varias_forcar", { p_os: os, p_extras: extras, p_montador: montador, p_dias: dias, p_hora: hora, p_aguardando: aguardando, p_canal: canal, p_obs: obs }),
  mtAgendarWhatsVariasForcar: (os: number, extras: number[], montador: string, dias: string[], hora: string, obs: string) => rpc<any>("mt_agendar_whats_varias_forcar", { p_os: os, p_extras: extras, p_montador: montador, p_dias: dias, p_hora: hora, p_obs: obs }),
  mtMassaInfo: (oss: number[]) => rpc<Record<string, any>>("mt_massa_info", { p_oss: oss }),
  mtValorRecalcular: (os: number, itens: { frp: number; valor: number; conta?: string }[], motivo: string) => rpc<any>("mt_valor_recalcular", { p_os: os, p_itens: itens, p_motivo: motivo }),
  mtAdicionalLancar: (os: number, desc: string, valor: number) => rpc<any>("mt_adicional_lancar", { p_os: os, p_desc: desc, p_valor: valor }),
  mtAdicionalExcluir: (id: number) => rpc("mt_adicional_excluir", { p_id: id }),
  mtComprovantesOs: (os: number) => rpc<any[]>("mt_comprovantes_os", { p_os: os }),
  mtComprovanteLiberar: (os: number, motivo: string, teto: number | null) => rpc<void>("mt_comprovante_liberar", { p_os: os, p_motivo: motivo, p_teto: teto }),
  mtComprovanteCancelar: (id: number) => rpc<void>("mt_comprovante_cancelar", { p_id: id }),
  mtComprovanteEnviar: (id: number, valor: number, desc: string, paths: string[]) => rpc<void>("mt_comprovante_enviar", { p_id: id, p_valor: valor, p_desc: desc, p_paths: paths }),
  mtComprovantesPagamento: (os: string[]) => rpc<Record<string, any[]>>("mt_comprovantes_pagamento", { p_os: os }),
  mtMeusExtras: (os: number) => rpc<any>("mt_meus_extras", { p_os: os }),
  mtAdicionaisPendentes: () => rpc<any[]>("mt_adicionais_pendentes"),
  mtAdicionalAprovar: (ids: number[]) => rpc<any>("mt_adicional_aprovar", { p_ids: ids }),
  mtAnaliseMontadores: () => rpc<any[]>("mt_analise_montadores"),
  mtAnaliseFila: (montador = "", q = "", lim = 300) => rpc<any[]>("mt_analise_fila", { p_montador: montador, p_q: q, p_lim: lim }),
  mtAnaliseFotos: (os: number) => rpc<number>("mt_analise_fotos", { p_os: os }),
  mtAnaliseDecidir: (oss: number[], acao: "aprovar" | "devolver", motivo = "") => rpc<any>("mt_analise_decidir", { p_oss: oss, p_acao: acao, p_motivo: motivo }),
  mtAnaliseDecisoes: (lim = 100) => rpc<any[]>("mt_analise_decisoes", { p_lim: lim }),
  // ───────────── ⚡ pós-venda rápido (checklist linha pronta)
  pvrSincronizar: () => rpc<any>("pvr_sincronizar"),
  pvrLista: (de: string, ate: string, etapas: string[] | null) => rpc<any[]>("pvr_lista", { p_de: de, p_ate: ate, p_etapas: etapas }),
  pvrFicha: (numero: string) => rpc<any>("pvr_ficha", { p_numero: numero }),
  pvrSalvar: (numero: string, respostas: any, prazo: string, obs: string, concluir: boolean) => rpc<any>("pvr_salvar", { p_numero: numero, p_respostas: respostas, p_prazo: prazo, p_obs: obs, p_concluir: concluir }),
  pvrTentativa: (numero: string, tipo: "sem_resposta" | "whats_manual" | "fora" | "reabrir", obs = "") => rpc<any>("pvr_tentativa", { p_numero: numero, p_tipo: tipo, p_obs: obs }),
  pvrNumeros: (de: string, ate: string) => rpc<any>("pvr_numeros", { p_de: de, p_ate: ate }),
  pvrCfgSalvar: (chave: string, valor: any) => rpc<void>("pvr_cfg_salvar", { p_chave: chave, p_valor: valor }),
  pvrWhatsEnviar: (numero: string) => rpc<any>("pvr_whats_enviar", { p_numero: numero }),
  pvrProdutoBuscar: (q: string) => rpc<any[]>("pvr_produto_buscar", { p_q: q }),
  pvrProdutosSalvar: (numero: string, produtos: any[]) => rpc<void>("pvr_produtos_salvar", { p_numero: numero, p_produtos: produtos }),
  produtoFichas: (codigos: string[]) => rpc<Record<string, any>>("produto_fichas", { p_codigos: codigos }),
  pvrFichaProdutos: (numero: string) => rpc<Record<string, any>>("pvr_ficha_produtos", { p_numero: numero }),
  produtoFichaSalvar: (codigo: string, ficha: any, validar: boolean) => rpc<any>("produto_ficha_salvar", { p_codigo: codigo, p: ficha, p_validar: validar }),
  /** a IA pesquisa a ficha técnica do produto na internet (servidor do Vercel guarda a chave) */
  produtoFichaIA: async (codigo: string) => {
    const tok = (await sb.auth.getSession()).data.session?.access_token || "";
    const r = await fetch("/api/produto-ficha", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ codigo }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erro) throw new Error(j.erro || "Não consegui pesquisar agora");
    return j.sugestao;
  },
  /** foto do item vendido (cadastro do Tático, via relatório de vendas do Exact) — o 360 guarda e devolve um link de 1 h */
  exactFotoItem: async (item: number) => {
    const { data, error } = await sb.functions.invoke("exact-vendas", { body: { acao: "foto", item } });
    if (error) throw new Error(error.message);
    if (!data?.url) throw new Error(data?.erro || "Foto indisponível");
    return String(data.url);
  },
  /** 📷 fotos da venda (relatório Venda do Exact) de cada produto da O.S. de montagem: frp → { codigo, fotos: item_ids } */
  mtOsFotosVenda: (os: number) => rpc<Record<string, { codigo: string | null; fotos: number[] }>>("mt_os_fotos_venda", { p_os: os }),
  /** código de produto → item vendido com foto do Tático (para a foto sair pela função exact-vendas) */
  produtoFotoTatico: (codigos: string[]) => rpc<Record<string, number>>("produto_foto_tatico", { p_codigos: codigos }),
  pvrResumo: (pedido: string, doc: string) => rpc<any[]>("pvr_resumo", { p_pedido: pedido || "", p_doc: doc || "" }),
  mtCcPedir: (os: number, tipo: "laudo" | "fotos" | "arquivos") => rpc<number>("mt_cc_pedir", { p_os: os, p_tipo: tipo }),
  mtCcResultado: (req: number) => rpc<any>("mt_cc_resultado", { p_req: req }),
  mtCcAnexos: (os: number) => rpc<any[]>("mt_cc_anexos", { p_os: os }),
  // ticket avulso no Exact (vistoria, assistência…): busca os cadastros do cliente, cria e lista
  mtAvulsoClientes: (q: string) => rpc<number>("mt_avulso_clientes", { p_q: q }),
  mtAvulsoCriar: (p: any) => rpc<{ id: number; req: number }>("mt_avulso_criar", { p }),
  mtAvulsoLista: (chamado: string | null) => rpc<any[]>("mt_avulso_lista", { p_chamado: chamado }),
  /* Cupons do Exact a conferir: o relatório de vendas de cupom cruzado com o que subiu para o checklist */
  /** linha pronta x planejado — corrige a marcação feita no cadastro (vai para o histórico) */
  mktLinhaPronta: (id: string, valor: string) => rpc<any>("mkt_linha_pronta", { p_id: id, p_valor: valor }),
  ckCuponsLista: (de: string, ate: string, mostrar = "faltando") => rpc<any[]>("ck_cupons_lista", { p_de: de, p_ate: ate, p_mostrar: mostrar }),
  ckCuponsAtualizar: (de: string, ate: string) => rpc<any>("ck_cupons_atualizar", { p_de: de, p_ate: ate }),
  ckCuponsResultado: (req: number) => rpc<any>("ck_cupons_resultado", { p_req: req }),
  ckCupomImportar: (venda: string) => rpc<any>("ck_cupom_importar", { p_venda: venda }),
  ckCupomDispensar: (venda: string, motivo = "") => rpc<any>("ck_cupom_dispensar", { p_venda: venda, p_motivo: motivo }),
  ckCupomRestaurar: (venda: string) => rpc<any>("ck_cupom_restaurar", { p_venda: venda }),

  /** o que o cliente já tem: montagem finalizada (que o espelho de O.S. não guarda) e tickets abertos em qualquer setor */
  mtOQueTem: (pedido: string, tel = "", exceto?: string) => rpc<any>("mt_o_que_tem", { p_pedido: pedido, p_tel: tel, p_exceto: exceto || null }),
  mtSituacaoPedido: (pedido: string, tel = "") => rpc<any>("mt_situacao_pedido", { p_pedido: pedido, p_tel: tel }),
  // 🛟 suporte à montagem (ajuda imediata na obra): separado da assistência
  mtSuporteAbrir: (os: number, texto: string, arquivos: string[]) => rpc<number>("mt_suporte_abrir", { p_os: os, p_texto: texto, p_arquivos: arquivos }),
  mtSuporteResponder: (id: number, texto: string, arquivos: string[]) => rpc("mt_suporte_responder", { p_id: id, p_texto: texto, p_arquivos: arquivos }),
  mtSuporteEstado: (id: number, estado: "atendendo" | "resolvido", solucao = "") => rpc("mt_suporte_estado", { p_id: id, p_estado: estado, p_solucao: solucao }),
  mtSuporteVer: (id: number) => rpc<any>("mt_suporte_ver", { p_id: id }),
  mtSuporteLista: (estado: "abertos" | "resolvidos", q = "") => rpc<any[]>("mt_suporte_lista", { p_estado: estado, p_q: q }),
  mtSuporteContagem: () => rpc<any>("mt_suporte_contagem"),
  mtSuporteMeus: () => rpc<any[]>("mt_suporte_meus"),
  mtSuporteDaOs: (os: number) => rpc<any[]>("mt_suporte_da_os", { p_os: os }),
  mtSuporteContato: (id: number | null = null) => rpc<any>("mt_suporte_contato", { p_id: id }),
  mtSuporteCfgSalvar: (telefone: string, nome: string, avisar: string[]) => rpc("mt_suporte_cfg_salvar", { p_telefone: telefone, p_nome: nome, p_avisar: avisar }),
  mtMinhasDevolvidas: () => rpc<any[]>("mt_minhas_devolvidas"),
  mtReenviarAnalise: (os: number, obs = "") => rpc<any>("mt_reenviar_analise", { p_os: os, p_obs: obs }),
  mtAnaliseLista: (estado = "pendente", lim = 100) => rpc<any[]>("mt_analise_lista", { p_estado: estado, p_lim: lim }),
  mtAnaliseContagem: () => rpc<Record<string, number>>("mt_analise_contagem"),
  mtAnaliseAprovar: (exec: number, obs = "") => rpc<any>("mt_analise_aprovar", { p_exec: exec, p_obs: obs }),
  mtAnaliseDevolver: (exec: number, motivo: string) => rpc<any>("mt_analise_devolver", { p_exec: exec, p_motivo: motivo }),
  mtMeusArquivos: (os: number) => rpc<number>("mt_meus_arquivos", { p_os: os }),
  mtMeusArquivosResultado: (req: number) => rpc<any>("mt_meus_arquivos_resultado", { p_req: req }),
  mtBuscar: (q: string, filtro = "todos", lim = 80) => rpc<any[]>("mt_buscar", { p_q: q, p_filtro: filtro, p_lim: lim }),
  mtBuscarContagem: () => rpc<Record<string, number>>("mt_buscar_contagem"),
  /** escritório: o que o montador fez no campo nesta O.S. (início/fim, GPS, fotos, pedidos de assistência) */
  mtCampoOs: (os: number) => rpc<any>("mt_campo_os", { p_os: os }),
  mtAssistMarcar: (id: number, estado: "aberto" | "no_exact" | "resolvido" | "cancelado", obs = "") => rpc("mt_assist_marcar", { p_id: id, p_estado: estado, p_obs: obs }),
  /** escritório: o que foi iniciado/finalizado pelos montadores no período */
  mtExecucoes: (de: string, ate: string) => rpc<any[]>("mt_execucoes", { p_de: de, p_ate: ate }),

  medidaObsAdd: (id: string, texto: string) => rpc<{ ok: boolean; idx?: number; status?: string; repetida?: boolean }>("medida_obs_add", { p_id: id, p_texto: texto }),
  /** só a Supervisão de Medidas / Gestão: libera (ou recusa) a observação para quem vai medir */
  medidaObsDecidir: (id: string, idx: number, ok: boolean, motivo = "") => rpc<{ ok: boolean; status: string }>("medida_obs_decidir", { p_id: id, p_idx: idx, p_ok: ok, p_motivo: motivo }),
  /** quem está medindo confirma que leu a observação */
  medidaObsLida: (id: string, idx: number) => rpc("medida_obs_lida", { p_id: id, p_idx: idx }),
  /** imagens do projeto da venda para quem vai medir (só imagens) — função medida-arquivos */
  medidaImagens: async (id: string) => {
    const r = await chamarFuncao("medida-arquivos", JSON.stringify({ acao: "imagens", id }), "application/json");
    const j = await r.json().catch(() => ({})); if (!r.ok || j.erro) throw new Error(j.erro || "Não foi possível buscar as imagens da venda");
    return j as { imagens: { fonte: string; id: string; nome: string; url: string; em?: string }[]; avisos?: string[]; aviso?: string };
  },
  medidaBaixar: async (id: string, anexo: string) => {
    const r = await chamarFuncao("medida-arquivos", JSON.stringify({ acao: "baixar", id, anexo }), "application/json");
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || "Não foi possível abrir a imagem"); }
    return await r.blob();
  },
  /** fotos da medição no Exact e da visita do consultor (antes da venda) */
  medidaAnteriores: async (id: string) => {
    const r = await chamarFuncao("medida-arquivos", JSON.stringify({ acao: "anteriores", id }), "application/json");
    const j = await r.json().catch(() => ({})); if (!r.ok || j.erro) throw new Error(j.erro || "Não foi possível buscar as fotos anteriores");
    return j as { exact: { fotos: any[]; notas: string }; visita: any[]; avisos: string[] };
  },
  /** tipo da medida para o consultor: "pos" (só medir, sem comissão), "confirmacao" (cliente que ele visitou antes da venda) ou "" (automático) */
  medidaTipoVisita: (id: string, tipo: "" | "pos" | "confirmacao") => rpc("medida_tipo_visita", { p_id: id, p_tipo: tipo }),
  medidaEmObra: (id: string, previsao: string, obs: string) => rpc("medida_em_obra", { p_id: id, p_previsao: previsao || null, p_obs: obs || "" }),
  medidaPendente: (id: string, obs: string) => rpc("medida_pendente", { p_id: id, p_obs: obs || "" }),
  medidasImportar: (linhas: any[], aplicar: boolean) => rpc<any>("medidas_importar", { p: linhas, p_aplicar: aplicar }),
  medidaLiberar: (id: string, obs: string) => rpc<string>("medida_liberar", { p_id: id, p_obs: obs || "" }),
  /** cobra a medida: apita no celular de quem vai medir (Supervisão de Medidas / Gestão) */
  medidaCobrar: (id: string, obs: string) => rpc<{ quem: string; vezes: number }>("medida_cobrar", { p_id: id, p_obs: obs || "" }),
  medidaAprovarVisita360: (id: string, visita: string, obs = "") => rpc<string>("medida_aprovar_visita360", { p_id: id, p_visita: visita, p_obs: obs }),
  solicitarReembolso: async (uid: string, tipo: string, valor: number, data: string, descricao: string, foto: Blob, chamado?: string) => {
    const pdf = foto.type === "application/pdf";
    const path = `${uid}/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
    const { error } = await sb.storage.from("reembolsos").upload(path, foto, { contentType: pdf ? "application/pdf" : "image/jpeg" });
    if (error) throw new Error("Não foi possível enviar a foto do comprovante");
    return rpc<string>("solicitar_reembolso", { p_tipo: tipo, p_valor: valor, p_data: data, p_descricao: descricao || "", p_comprovante: path, p_chamado: nz(chamado) });
  },
  validarVendasLote: (ids: string[], status: "efetivada" | "cancelada") => rpc<number>("validar_vendas_lote", { p_ids: ids, p_status: status }),
  aprovarReembolsosLote: (ids: string[]) => rpc<number>("aprovar_reembolsos_lote", { p_ids: ids }),
  decidirReembolso: (id: string, aprovar: boolean, motivo = "") => rpc("decidir_reembolso", { p_id: id, p_aprovar: aprovar, p_motivo: motivo }),
  urlComprovante: async (path: string) => { const { data } = await sb.storage.from("reembolsos").createSignedUrl(path, 600); return data?.signedUrl || ""; },
  finalizarAtendimento: (id: string, texto: string) => rpc("finalizar_atendimento", { p_id: id, p_texto: texto || "" }),
  cobrarParecer: (id: string) => rpc("cobrar_parecer", { p_id: id }),
  cobrarParecerLote: (ids: string[]) => rpc("cobrar_parecer_lote", { p_ids: ids }),
  mtMinhaEntrega: (os: number) => rpc("mt_minha_entrega", { p_os: os }),
  mtEntregaRegistrar: (os: number, montou: boolean, obs = "") => rpc("mt_entrega_registrar", { p_os: os, p_montou: montou, p_obs: obs }),
  solicitarAtendimento: (id: string) => rpc("solicitar_atendimento", { p_id: id }),
  cancelarPedidoAtendimento: (id: string) => rpc("cancelar_pedido_atendimento", { p_id: id }),
  responderPedidoAtendimento: (id: string, aprovar: boolean) => rpc("responder_pedido_atendimento", { p_id: id, p_aprovar: aprovar }),
  designarProjetista: (id: string, atendente: string) => rpc("designar_projetista", { p_id: id, p_atendente: atendente }),
  marcarComparecimento: (id: string, acao: "chegou" | "nao_compareceu" | "voltou") => rpc("marcar_comparecimento", { p_id: id, p_acao: acao }),
  reagendarLoja: (id: string, nova: string, motivo = "") => rpc("reagendar_loja", { p_id: id, p_nova: nz(nova), p_motivo: motivo }),
  reagendarVisita: (id: string, nova: string, motivo = "") => rpc("reagendar_visita", { p_id: id, p_nova: nz(nova), p_motivo: motivo }),
  editarCliente: (id: string, p: any) => rpc("editar_cliente", { p_id: id, p }),
  trocarVendedor: (id: string, novo: string) => rpc("trocar_vendedor", { p_id: id, p_novo: novo }),
  solicitarTransferencia: (id: string, para: string) => rpc<string>("solicitar_transferencia", { p_id: id, p_para: para }),
  responderTransferencia: (id: string, aceitar: boolean, origem: "detalhe" | "aprovacoes" = "detalhe") =>
    rpc("responder_transferencia", { p_id: id, p_aceitar: aceitar, p_origem: origem }),
  cancelarTransferencia: (id: string) => rpc("cancelar_transferencia", { p_id: id }),
  registrarVenda: (id: string, numero: string, valor: number, data: string, vendedor: string, gerente: string, tipo = "", entrada: number | null = null) =>
    rpc("registrar_venda", { p_id: id, p_numero: numero, p_valor: valor, p_data: nz(data), p_vendedor: vendedor, p_gerente: nz(gerente), p_tipo: tipo, p_entrada: entrada }),
  confirmarVinda: (id: string, obs: string, desfazer = false) => rpc("confirmar_vinda_loja", { p_id: id, p_obs: obs || "", p_desfazer: desfazer }),
  consBloqueioSalvar: (p: any) => rpc<number>("consultor_bloqueio_salvar", { p }),
  consBloqueioRemover: (id: number) => rpc("consultor_bloqueio_remover", { p_id: id }),
  visitaRealizada: (id: string, obs = "") => rpc("visita_realizada", { p_id: id, p_obs: obs }),
  visitaRealizadaDesfazer: (id: string, motivo: string) => rpc("visita_realizada_desfazer", { p_id: id, p_motivo: motivo }),
  cancelouLoja: (id: string, obs: string, desfazer = false) => rpc("cancelou_loja", { p_id: id, p_obs: obs || "", p_desfazer: desfazer }),
  consultorSituacao: (id: string, status: string, obs: string) => rpc("consultor_situacao", { p_id: id, p_status: status, p_obs: obs || "" }),
  validarVenda: (id: string, status: string, entrada: number, promissorias: any[]) => rpc("validar_venda", { p_id: id, p_status: status, p_entrada: entrada || 0, p_promissorias: promissorias }),
  quitarPromissoria: (id: string, valor: number, numero: string, data: string) => rpc("quitar_promissoria", { p_id: id, p_valor: valor, p_numero: numero, p_data: nz(data) }),
  // vários nºs de venda no mesmo cliente: [{tipo: "pago"|"promissoria", numero, valor, vencimento?}]
  registrarVendaItens: (id: string, itens: any[], data: string, vendedor: string, gerente: string, substituir = false) =>
    rpc("registrar_venda_itens", { p_id: id, p_itens: itens, p_data: nz(data), p_vendedor: vendedor, p_gerente: nz(gerente), p_substituir: substituir }),
  decidirItensVenda: (id: string, itens: { id: string; status: string }[]) => rpc("decidir_itens_venda", { p_id: id, p_itens: itens }),
  /** lançamento a confirmar vira entrada efetivada + promissória, ou 100% promissória (entrada 0) */
  itemPromissoria: (item: string, total: number, entrada: number) => rpc<string>("venda_item_promissoria", { p_item: item, p_total: total, p_entrada: entrada }),
  corrigirItemVenda: (item: string, numero: string, valor: number, data: string, vencimento: string) =>
    rpc("corrigir_item_venda", { p_item: item, p_numero: numero, p_valor: valor, p_data: nz(data), p_vencimento: nz(vencimento) }),
  decidirVenda: (id: string, novo: string, origem: "detalhe" | "aprovacoes" = "detalhe") => rpc("decidir_venda", { p_id: id, p_novo: novo, p_origem: origem }),
  corrigirVenda: (id: string, numero: string, valor: number, data: string, vendedor: string) =>
    rpc("corrigir_venda", { p_id: id, p_numero: numero, p_valor: valor, p_data: nz(data), p_vendedor: vendedor }),
  adicionarAnexos: (id: string, itens: any[], registrar = true) => rpc("adicionar_anexos", { p_id: id, p_itens: itens, p_registrar: registrar }),
  removerAnexo: async (anexoId: string) => {
    const path = await rpc<string | null>("remover_anexo", { p_anexo: anexoId });
    if (path) await sb.storage.from("anexos").remove([path]);
  },
  salvarFabrica: (id: string | null, nome: string, emails: string, rep: string, ipi?: number | null, frete?: number | null, apelidos?: string) => rpc("salvar_fabrica", { p_id: id, p_nome: nome, p_emails: emails, p_rep: nz(rep), p_ipi: ipi ?? null, p_frete: frete ?? null, p_apelidos: apelidos ?? null }),
  removerFabrica: (id: string) => rpc("remover_fabrica", { p_id: id }),
  salvarRepresentante: (id: string | null, nome: string, whats: string, email: string) => rpc("salvar_representante", { p_id: id, p_nome: nome, p_whats: whats, p_email: email }),
  removerRepresentante: (id: string) => rpc("remover_representante", { p_id: id }),
  salvarSetor: (id: string | null, nome: string, libs: any) => rpc("salvar_setor", { p_id: id, p_nome: nome, p_libs: libs }),
  removerSetor: (id: string) => rpc("remover_setor", { p_id: id }),
  salvarRoteamento: (tipo: string, setor: string) => rpc("salvar_roteamento", { p_tipo: tipo, p_setor: setor }),
  salvarConfig: (pct: number, pag: number, valorMkt?: number) => rpc("salvar_config", { p_pct: pct, p_pagamento: pag, p_valor_mkt: valorMkt ?? null }),
  vendedorEscala: (id: string, fazProjeto: boolean, folga: number | null, turno: string) => rpc("vendedor_escala", { p_id: id, p_faz_projeto: fazProjeto, p_folga: folga, p_turno: turno }),
  vendedorIndisponivelCiente: (id: string, vend: string, motivo: string) => rpc("vendedor_indisponivel_ciente", { p_id: id, p_vend: vend, p_motivo: motivo }),
  erroVendaDefinir: (id: string, p: any) => rpc("erro_venda_definir", { p_id: id, p }),
  erroVendaResponder: (id: string, texto: string) => rpc("erro_venda_responder", { p_id: id, p_texto: texto }),
  medidaSolicitacaoEncaminhar: (id: string, obs: string) => rpc<string>("medida_solicitacao_encaminhar", { p_id: id, p_obs: obs }),
  /** abre uma ordem de medida na mão (cliente que apareceu na loja, sem venda ainda) */
  medidaCriar: (p: { cliente: string; telefone?: string; endereco?: string; doc?: string; pedido?: string; motivo?: string; quemPediu?: string; urgente?: boolean; medidor?: string | null; data?: string | null }) =>
    rpc<string>("medida_criar", {
      p_cliente: p.cliente, p_telefone: p.telefone || "", p_endereco: p.endereco || "", p_doc: p.doc || "",
      p_pedido: p.pedido || "", p_motivo: p.motivo || "", p_quem_pediu: p.quemPediu || "", p_urgente: !!p.urgente,
      p_medidor: p.medidor || null, p_data: p.data ? (p.data.length === 10 ? p.data + "T09:00" : p.data) : null,
    }),
  juridicoCriar: (p: any) => rpc<string>("juridico_criar", { p }),
  juridicoSalvar: (id: string, p: any) => rpc("juridico_salvar", { p_id: id, p }),
  minhasMedidasChecklist: () => rpc<Record<string, string>>("minhas_medidas_checklist"),
  // acessos extras da pessoa (fretes, montagem…) — tabela usuario_acessos, só a Gestão grava (RLS)
  salvarAcessos: async (id: string, acessos: string[]) => {
    // só as exceções da pessoa; o que vem da função (setor) o banco mantém sozinho
    const d = await sb.from("usuario_acessos").delete().eq("usuario_id", id).eq("origem", "pessoa"); if (d.error) throw new Error(d.error.message);
    if (acessos.length) { const r = await sb.from("usuario_acessos").upsert(acessos.map(acesso => ({ usuario_id: id, acesso })), { onConflict: "usuario_id,acesso", ignoreDuplicates: true }); if (r.error) throw new Error(r.error.message); }
  },
  acessosDoSetor: async (setor: string): Promise<string[]> => { const r = await sb.from("setor_acessos").select("acesso").eq("setor_id", setor); if (r.error) throw new Error(r.error.message); return (r.data || []).map((x: any) => x.acesso); },
  // o que a função abre (setor_acessos): vale para todos do setor, na hora — só a Gestão grava (RLS)
  salvarAcessosSetor: async (setor: string, antes: string[], depois: string[]) => {
    const novos = depois.filter(x => !antes.includes(x)), fora = antes.filter(x => !depois.includes(x));
    if (novos.length) { const r = await sb.from("setor_acessos").upsert(novos.map(acesso => ({ setor_id: setor, acesso })), { onConflict: "setor_id,acesso", ignoreDuplicates: true }); if (r.error) throw new Error(r.error.message); }
    if (fora.length) { const r = await sb.from("setor_acessos").delete().eq("setor_id", setor).in("acesso", fora); if (r.error) throw new Error(r.error.message); }
  },
  salvarUsuario: (id: string, nome: string, setores: string[], somente: boolean) => rpc("salvar_usuario", { p_id: id, p_nome: nome, p_setores: setores, p_somente: somente }),
  desativarUsuario: (id: string) => rpc("desativar_usuario", { p_id: id }),
  reativarUsuario: (id: string) => rpc("reativar_usuario", { p_id: id }),
  linkAgendaPublica: () => rpc<any>("link_agenda_publica"),
  gerarLinkAgendaPublica: (ativar: boolean) => rpc<string>("gerar_link_agenda_publica", { p_ativar: ativar }),
  agendaPublicaDia: async (token: string, dia: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return ((window as any).__agendaPublicaMock || []) as any[];
    const [l, ex] = await Promise.all([
      rpc<any[]>("agenda_publica_dia", { p_token: token, p_dia: dia }),
      rpc<any[]>("agenda_publica_extra", { p_token: token, p_dia: dia }).catch(() => [] as any[]),
    ]);
    const m: Record<string, any> = {}; (ex || []).forEach((e: any) => (m[e.id] = e));
    return (l || []).map((x: any) => ({ ...x, telefone: m[x.id]?.telefone || "", obs: m[x.id]?.obs || "" }));
  },
  agendaPublicaReag: async (token: string, dia: string): Promise<any[]> => {
    if ((import.meta as any).env?.VITE_MOCK) return [];
    const r: any = await rpc<any[]>("agenda_publica_reag", { p_token: token, p_dia: dia }).catch(() => []);
    return Array.isArray(r) ? r : [];
  },
  agendaLojaReag: async (dia: string): Promise<any[]> => {
    if ((import.meta as any).env?.VITE_MOCK) return [];
    const r: any = await rpc<any[]>("agenda_loja_reag", { p_dia: dia }).catch(() => []);
    return Array.isArray(r) ? r : [];
  },
  agendaPublicaVendedores: async (token: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return [{ id: "v1", nome: "Giovanna" }, { id: "v2", nome: "Lucas" }, { id: "v3", nome: "Roy" }];
    return (await rpc<any[]>("agenda_publica_vendedores", { p_token: token })) || [];
  },
  agendaPublicaAssumir: async (token: string, id: string, vendedor: string | null, nomeOutro: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return { nome: nomeOutro || "Lucas", externo: !vendedor };
    return rpc<any>("agenda_publica_assumir", { p_token: token, p_id: id, p_vendedor: vendedor, p_nome_outro: nomeOutro });
  },
  // vendedor cadastrado confirma com a senha; cliente com vendedor só depois de chamar 2x e ele não aparecer
  agendaPublicaAssumir2: async (token: string, id: string, vendedor: string | null, senha: string, nomeOutro: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return senha === "errada" ? Promise.reject(new Error("Senha incorreta")) : { nome: nomeOutro || "Lucas", externo: !vendedor };
    const r = await rpc<any>("agenda_publica_assumir_v2", { p_token: token, p_id: id, p_vendedor: vendedor, p_senha: senha, p_nome_outro: nomeOutro });
    if (r && r.erro) throw new Error(r.erro);
    return r;
  },
  // aba "Visitas realizadas": só por pesquisa (3 letras ou 4 números do telefone)
  agendaPublicaVisitados: async (token: string, q: string): Promise<any[]> => {
    if ((import.meta as any).env?.VITE_MOCK) return [{ id: "V1", cliente: "Renata Exemplo", telefone: "41900000001", consultor: "Consultor — Anderson", visita: new Date().toISOString().slice(0, 10), produto: "Cozinha planejada" }, { id: "V2", cliente: "Rogério Exemplo", telefone: "41900000002", consultor: "Consultor — Priscila", visita: "2026-12-10", produto: "Dormitório" }].filter(x => (x.cliente + x.telefone).toLowerCase().includes(q.toLowerCase()));
    return (await rpc<any[]>("agenda_publica_visitados", { p_token: token, p_q: q })) || [];
  },
  agendaPublicaAssumirVisitado: async (token: string, id: string, vendedor: string, senha: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return senha === "errada" ? Promise.reject(new Error("Senha incorreta")) : { nome: "Lucas" };
    const r = await rpc<any>("agenda_publica_assumir_visitado", { p_token: token, p_id: id, p_vendedor: vendedor, p_senha: senha });
    if (r && r.erro) throw new Error(r.erro);
    return r;
  },
  agendaPublicaVeioHoje: (token: string, id: string) => rpc("agenda_publica_veio_hoje", { p_token: token, p_id: id }),
  avaliacaoCriar2: (p: any) => rpc<{ id: string; token: string; reaproveitada: boolean }>("avaliacao_criar2", { p }),
  avaliacaoResponder3: (token: string, nps: number, estrelas: (number | null)[], comentario: string, podeLigar: boolean) =>
    (import.meta as any).env?.VITE_MOCK ? Promise.resolve({ ok: true, google: nps >= 9 ? "https://g.page/r/exemplo/review" : null }) : rpc<{ ok: boolean; google: string | null }>("avaliacao_responder3", { p_token: token, p_nps: nps, p_estrelas: estrelas, p_comentario: comentario, p_pode_ligar: podeLigar }),
  questionario: async () => { if ((import.meta as any).env?.VITE_MOCK) return null; const { data, error } = await sb.from("avaliacao_questionario").select("*").eq("id", 1).maybeSingle(); if (error) throw new Error(error.message); return data; },
  questionarioSalvar: (titulo: string, secoes: any[]) => rpc("avaliacao_questionario_salvar", { p_titulo: titulo, p_secoes: secoes }),
  avaliacaoCriar: (p: any) => rpc<{ id: string; token: string; reaproveitada: boolean }>("avaliacao_criar", { p }),
  avaliacaoEnviada: (id: string) => rpc("avaliacao_enviada", { p_id: id }),
  avaliacaoTratar: (id: string, obs: string) => rpc("avaliacao_tratar", { p_id: id, p_obs: obs }),
  avaliacaoGoogle: (url: string) => rpc("avaliacao_google_salvar", { p_url: url }),
  avaliacaoPublica: (token: string) => (import.meta as any).env?.VITE_MOCK ? import("./qualidade").then(q => ({ cliente: "Mariana", etapa: "montagem", responsavel: "João", servicoEm: "2026-10-18", respondida: false, titulo: q.QUESTIONARIO_PADRAO.titulo, secoes: q.QUESTIONARIO_PADRAO.secoes, pessoas: { Montador: "João", Vendedor: "Roy" } })) : rpc<any>("avaliacao_publica", { p_token: token }),
  avaliacaoResponder: (token: string, nps: number, estrelas: number[], comentario: string, podeLigar: boolean) =>
    (import.meta as any).env?.VITE_MOCK ? Promise.resolve({ ok: true, google: nps >= 9 ? "https://g.page/r/exemplo/review" : null }) : rpc<{ ok: boolean; google: string | null }>("avaliacao_responder2", { p_token: token, p_nps: nps, p_estrelas: estrelas, p_comentario: comentario, p_pode_ligar: podeLigar }),
  avaliacaoModelos: async () => { if ((import.meta as any).env?.VITE_MOCK) return null; const { data, error } = await sb.from("avaliacao_modelos").select("*").order("ordem"); if (error) throw new Error(error.message); return data || []; },
  avaliacaoModeloSalvar: (m: any) => rpc("avaliacao_modelo_salvar", { p_etapa: m.etapa, p_nome: m.nome, p_titulo: m.titulo, p_resp: m.resp, p_perguntas: m.perguntas, p_ativa: m.ativa }),
  avaliacoesListar: async (desde: string) => { const { data, error } = await sb.from("avaliacoes").select("*").gte("criado_em", desde).order("criado_em", { ascending: false }).limit(2000); if (error) throw new Error(error.message); return data || []; },
  agendaPublicaBuscar: async (token: string, q: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return (((window as any).__agendaPublicaMock || []) as any[]).filter((x: any) => (x.cliente || "").toLowerCase().includes(q.toLowerCase())).map((x: any) => ({ ...x, dia: new Date().toISOString().slice(0, 10) }));
    return (await rpc<any[]>("agenda_publica_buscar", { p_token: token, p_q: q })) || [];
  },
  agendaLojaBuscar: (q: string) => rpc<any[]>("agenda_loja_buscar", { p_q: q }),
  chamarVendedor: (id: string, obs: string) => rpc<any>("chamar_vendedor", { p_vendedor: id, p_obs: obs }),
  chamarVendedoresFila: (obs: string) => rpc<any>("chamar_vendedores_fila", { p_obs: obs }),
  baseClientesConsulta: (q: string) => rpc<any[]>("base_clientes_consulta", { p_q: q }),
  agendaPublicaAvisar: async (token: string, id: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return { avisados: 1, vendedor: true };
    return rpc<any>("agenda_publica_avisar", { p_token: token, p_id: id });
  },
  agendaPublicaAnexosQtd: async (token: string, dia: string): Promise<Record<string, number>> => {
    if ((import.meta as any).env?.VITE_MOCK) return Object.fromEntries((((window as any).__agendaPublicaMock || []) as any[]).map((x: any) => [x.id, 3]));
    return (await rpc<any>("agenda_publica_anexos_qtd", { p_token: token, p_dia: dia })) || {};
  },
  // "Ver imagens" na tela da loja: confirma quem é; se não for o projetista programado, só abre com assumir = true
  agendaPublicaImagens: async (token: string, id: string, vendedor: string, assumir: boolean, senha = ""): Promise<any> => {
    if ((import.meta as any).env?.VITE_MOCK) return assumir || vendedor === "v1" ? { ok: true, nome: "Giovanna", trocou: assumir, arquivos: [{ tipo: "img", nome: "planta.jpg", url: "/logo.png" }, { tipo: "img", nome: "parede.jpg", url: "/icon-512.png" }] } : { confirmar: true, programado: "Giovanna" };
    const { data, error } = await sb.functions.invoke("agenda-imagens", { body: { token, id, vendedor, assumir, senha } });
    if (error) { let m = error.message; try { const j = await (error as any).context.json(); if (j && j.erro) m = j.erro; } catch { /* */ } throw new Error(m); }
    if (data && data.erro) throw new Error(data.erro);
    return data;
  },
  salvarModoTeste: (ligado: boolean) => rpc("salvar_modo_teste", { p_ligado: ligado }),
  retornoMontadorDefinir: (id: string, p: any) => rpc("retorno_montador_definir", { p_id: id, p }),
  montadorSalvar: (p: any) => rpc<string>("montador_salvar", { p }),
  salvarMontador: (id: string | null, nome: string, telefone: string) => rpc("salvar_montador", { p_id: id, p_nome: nome, p_telefone: telefone }),
  ativarMontador: (id: string, ativo: boolean) => rpc("ativar_montador", { p_id: id, p_ativo: ativo }),
  posvendaRelato: (id: string, origem: string, peca: string) => rpc("posvenda_relato", { p_id: id, p_origem: origem, p_peca: peca }),
  posvendaAbertura: (id: string, p: any) => rpc("posvenda_abertura", { p_id: id, p }),
  ckBloqueioSalvar: (p: any) => rpc<number>("checklist_bloqueio_salvar", { p }),
  ckBloqueioReabrir: (id: number) => rpc("checklist_bloqueio_reabrir", { p_id: id }),
  medidasCruzSalvar: (linhas: any[]) => rpc<{ novos: number; atualizados: number }>("medidas_cruzamento_salvar", { p: linhas }),
  medidasCruzTratar: (venda: string, tratativa: string, obs: string, resultado?: string) => rpc("medidas_cruzamento_tratar", { p_venda: venda, p_tratativa: tratativa, p_obs: obs, p_resultado: resultado || null }),
  checklistSincronizar: (linhas: any[], aplicar: boolean, forcar = false) => rpc<any>("checklist_sincronizar", { p: linhas, p_aplicar: aplicar, p_forcar: forcar }),
  checklistAgendadosPlanilha: (linhas: any[], aplicar: boolean, trocarProj: boolean, corrigir: boolean, liberar = false) => rpc<any>("checklist_agendados_planilha", { p: linhas, p_aplicar: aplicar, p_trocar_proj: trocarProj, p_corrigir: corrigir, p_liberar: liberar }),
  checklistDiasPlanilha: (linhas: any[], aplicar: boolean) => rpc<any>("checklist_dias_planilha", { p: linhas, p_aplicar: aplicar }),
  checklistRegistrarPlanilha: (tipo: "agendados" | "agendar", linhas: any[]) => rpc<any>("checklist_registrar_planilha", { p_tipo: tipo, p: linhas }),
  checklistImportar: (linhas: any[]) => rpc<{ novos: number; ignorados: number; agendados?: number; duplicados?: number; listaDuplicados?: string[] }>("checklist_importar", { p: linhas }),
  vendedorCadastrar: (nome: string, email: string, senha: string, freelancer: boolean, fazProjeto: boolean) => rpc<string>("vendedor_cadastrar", { p_nome: nome, p_email: email, p_senha: senha, p_freelancer: freelancer, p_faz_projeto: fazProjeto }),
  vendedorDescadastrar: (id: string) => rpc<number>("vendedor_descadastrar", { p_id: id }),
  vendedorNovaSenha: (id: string, senha: string) => rpc("vendedor_nova_senha", { p_id: id, p_senha: senha }),
  vendedorReativar: (id: string) => rpc("vendedor_reativar", { p_id: id }),
  escalaDomingosSalvar: (p: any) => rpc("escala_domingos_salvar", { p }),
  vendedorFolga2: (id: string, folga2: number | null) => rpc("vendedor_folga2", { p_id: id, p_folga2: folga2 }),
  vendedorEscalaAbc: (id: string, letra: string) => rpc("vendedor_escala_abc", { p_id: id, p_letra: letra }),
  vendedorFreelancer: (id: string, sim: boolean) => rpc("vendedor_freelancer", { p_id: id, p_sim: sim }),
  vendedorEscalaV2: (id: string, fazProjeto: boolean, folga: number | null, turno: string, domingo: string | null, naAgenda: boolean) => rpc("vendedor_escala_v2", { p_id: id, p_faz_projeto: fazProjeto, p_folga: folga, p_turno: turno, p_domingo: domingo, p_na_agenda: naAgenda }),
  vendedorDia: (id: string, dia: string, tipo: string, obs = "") => rpc("vendedor_dia", { p_id: id, p_dia: dia, p_tipo: tipo, p_obs: obs }),
  mktDefinirResponsavel: (id: string, uid: string) => rpc("mkt_definir_responsavel", { p_id: id, p_uid: uid }),
  exactConfirmarVenda: (id: string, numero: string, valor: number, data: string | null, vendedor: string, situacao: string, vendedorId: string | null) =>
    rpc<string>("exact_confirmar_venda", { p_id: id, p_numero: numero, p_valor: valor, p_data: data, p_vendedor: vendedor, p_situacao: situacao, p_vendedor_id: vendedorId }),
  clientePagadorSalvar: (id: string, venda: string, p: { nome: string; telefone1?: string; telefone2?: string; endereco?: string; idTatico?: string }) => rpc("cliente_pagador_salvar", { p_id: id, p_venda: venda, p }),
  exactChecklistMarcar: (numero: string, chamado: string | null, p: Record<string, any>, desfazer = false) => rpc("exact_checklist_marcar", { p_numero: numero, p_chamado: chamado, p, p_desfazer: desfazer }),
  vendaConfEnviar: (linhas: any[]) => rpc<number>("venda_conf_enviar", { p: linhas }),
  vendaConfExcluir: (numeros: string[]) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(numeros.length) : rpc<number>("venda_conf_excluir", { p_numeros: numeros }),
  vendaConfPromissoria: (numero: string, total: number, entrada: number) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve("ok") : rpc<string>("venda_conf_promissoria", { p_numero: numero, p_total: total, p_entrada: entrada }),
  // 🏷 Consulta de produto (etiqueta do Tático)
  produtoBuscar: (codigo: string) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(((window as any).__prodMock || []).find((x: any) => x.codigo === codigo) ? { ...((window as any).__prodMock || []).find((x: any) => x.codigo === codigo), variacoes: [] } : null) : rpc<any>("produto_buscar", { p_codigo: codigo }),
  produtoLista: (q = "") => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((window as any).__prodMock || []) : rpc<any[]>("produto_lista", { p_q: q }),
  produtoImportar: (linhas: any[]) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve({ novos: linhas.length, atualizados: 0, erros: [] }) : rpc<any>("produto_importar", { p: linhas }),
  produtoImportarFim: (locais: string[], codigos: string[]) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve({ zerados: 0 }) : rpc<any>("produto_importar_fim", { p_locais: locais, p_codigos: codigos }),
  // pré-pedido do vendedor (só consulta; não é venda)
  prePedidoLista: () => (import.meta as any).env?.VITE_MOCK ? Promise.resolve([...((window as any).__ppMock ||= [])].map((x: any) => ({ ...x }))) : rpc<any[]>("pre_pedido_lista", {}),
  prePedidoSalvar: (p: any) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { const l = ((window as any).__ppMock ||= []); const r = { ...p, id: p.id || "pp" + Date.now(), numero: p.numero || l.length + 1, status: p.status || "aberto", atualizado_em: new Date().toISOString() }; const i = l.findIndex((x: any) => x.id === r.id); if (i >= 0) l[i] = r; else l.unshift(r); return r; })()) : rpc<any>("pre_pedido_salvar", { p }),
  prePedidoStatus: (id: string, status: string, venda = "") => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { const x = ((window as any).__ppMock || []).find((y: any) => y.id === id); if (x) { x.status = status; x.numero_venda = venda; } })()) : rpc("pre_pedido_status", { p_id: id, p_status: status, p_venda: venda }),
  prePedidoNegociar: (id: string, enviar: boolean) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { const x = ((window as any).__ppMock || []).find((y: any) => y.id === id); if (x) { x.neg_status = enviar ? "enviado" : ""; x.neg_enviado_em = new Date().toISOString(); } })()) : rpc("pre_pedido_negociar", { p_id: id, p_enviar: enviar }),
  negociacaoLista: () => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(((window as any).__ppMock || []).filter((x: any) => x.neg_status).map((x: any) => ({ ...x, vendedor: "Vendedor" }))) : rpc<any[]>("negociacao_lista", {}),
  // o gerente tira da negociação o que não serve (duplicado, teste, cliente que desistiu): sai do quadro dele e limpa a proposta;
  // o pré-pedido continua com o vendedor, que pode enviar de novo
  negociacaoExcluir: (id: string) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { const x = ((window as any).__ppMock || []).find((y: any) => y.id === id); if (x) { x.neg_status = ""; x.neg_valor = null; x.neg_desconto = null; x.neg_pagamento = ""; x.neg_obs = ""; } })()) : rpc("negociacao_excluir", { p_id: id }),
  // o gerente tira e inclui produtos durante a negociação (o cliente pede para mudar na hora)
  negociacaoItens: (id: string, itens: any[]) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { const x = ((window as any).__ppMock || []).find((y: any) => y.id === id); if (x) x.itens = itens; })()) : rpc("negociacao_itens", { p_id: id, p_itens: itens }),
  negociacaoSalvar: (id: string, p: any) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { const x = ((window as any).__ppMock || []).find((y: any) => y.id === id); if (x) Object.assign(x, { neg_status: p.status, neg_valor: p.valor, neg_desconto: p.desconto, neg_frete: p.frete, neg_pagamento: p.pagamento, neg_obs: p.obs }); })()) : rpc("negociacao_salvar", { p_id: id, p }),
  prePedidoExcluir: (id: string) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve((() => { (window as any).__ppMock = ((window as any).__ppMock || []).filter((y: any) => y.id !== id); })()) : rpc("pre_pedido_excluir", { p_id: id }),
  /** consulta em páginas: com saldo para venda primeiro, depois o resto até o fim */
  produtoPagina: (q = "", filtro: "todos" | "saldo" | "sem" | "mostruario" = "todos", pagina = 1, tam = 60) => rpc<any>("produto_pagina", { p_q: q, p_filtro: filtro, p_pagina: pagina, p_tam: tam }),
  produtoTotal: () => (import.meta as any).env?.VITE_MOCK ? Promise.resolve({ total: ((window as any).__prodMock || []).length, congelados: 0 }) : rpc<any>("produto_total", {}),
  produtoExcluir: (codigo: string) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(null) : rpc("produto_excluir", { p_codigo: codigo }),
  produtoVenda: (codigo: string, liberar: boolean, motivo = "") => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(null) : rpc("produto_venda", { p_codigo: codigo, p_liberar: liberar, p_motivo: motivo }),
  produtoMostruario: (codigo: string, liberar: boolean) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(null) : rpc("produto_mostruario", { p_codigo: codigo, p_liberar: liberar }),
  produtoSalvar: (p: Record<string, any>) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(p.codigo) : rpc<string>("produto_salvar", { p }),
  vendaConfLista: () => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(((window as any).__confMock || []) as any[]) : rpc<any[]>("venda_conf_lista", {}),
  /** valores atuais do Exact das vendas pendentes: { nº: { rec: recebido, rev: Total Revertido da tela 162, com frete, sit: situação, vista: veio na última leitura, irmas: outras vendas do mesmo CPF/CNPJ } } */
  vendaConfValores: (numeros?: string[]) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(((window as any).__confValMock || {}) as Record<string, ValorExact>) : rpc<Record<string, ValorExact>>("venda_conf_valores", numeros?.length ? { p_numeros: numeros } : {}),
  vendaConfEditar: (numero: string, p: Record<string, any>) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(null) : rpc("venda_conf_editar", { p_numero: numero, p }),
  vendaConfDecidir: async (numero: string, acao: string, forcar = false) => {
    if ((import.meta as any).env?.VITE_MOCK) return acao;
    if (!forcar) return rpc<string>("venda_conf_decidir", { p_numero: numero, p_acao: acao });
    // banco ainda sem a versão com travas: a confirmação já foi feita na tela, segue pela versão antiga
    try { return await rpc<string>("venda_conf_decidir", { p_numero: numero, p_acao: acao, p_forcar: true }); }
    catch (e: any) { if (/p_forcar|function|schema cache/i.test(String(e?.message || ""))) return rpc<string>("venda_conf_decidir", { p_numero: numero, p_acao: acao }); throw e; }
  },
  // vendas achadas pelas medidas (cliente visitado pelo consultor antes da venda) entram sozinhas na confirmação
  vendaConfDasMedidas: () => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(0) : rpc<number>("venda_conf_das_medidas", {}),
  exactChecklistLista: () => rpc<any[]>("exact_checklist_lista", {}),
  // relatório de vendas do Exact puxado sozinho (rota tickets/sales-report): lê o que já foi puxado / pede a atualização agora e espera
  exactVendasLista: (de: string, ate: string) => (import.meta as any).env?.VITE_MOCK ? Promise.resolve([] as any[]) : rpc<any[]>("exact_vendas_rel_lista", { p_de: de, p_ate: ate }),
  exactVendasUltima: () => (import.meta as any).env?.VITE_MOCK ? Promise.resolve(null as string | null) : rpc<string | null>("exact_vendas_ultima", {}),
  exactVendasAtualizar: async (de: string, ate: string): Promise<any> => {
    if ((import.meta as any).env?.VITE_MOCK) return { linhas: 0, novos: 0, atualizados: 0 };
    const id = await rpc<number>("exact_vendas_atualizar", { p_de: de, p_ate: ate });
    for (let i = 0; i < 75; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const d: any = await rpc<any>("exact_vendas_resultado", { p_req: id });
      if (d) { if (d.erro) throw new Error(d.erro); return d; }
    }
    throw new Error("O Exact está demorando. A atualização segue sozinha; tente de novo em alguns minutos.");
  },
  cienteCancelamento: (id: string) => rpc("ciente_cancelamento", { p_id: id }),
  excluirClienteMkt: async (id: string, motivo: string) => {
    const paths = await rpc<string[]>("mkt_excluir_cliente", { p_id: id, p_motivo: motivo });
    if (paths && paths.length) await sb.storage.from("anexos").remove(paths).catch(() => null);
    return paths;
  },
  vendedorFerias: (id: string, de: string | null, ate: string | null) => rpc("vendedor_ferias", { p_id: id, p_de: de, p_ate: ate }),
  vendedorBuscar: (q: string) => rpc<any[]>("vendedor_buscar_clientes", { p_q: q }),
  vendedorAssumir: (id: string) => rpc("vendedor_assumir", { p_id: id }),
  salvarMeusDados: (nomeCompleto: string, telefone: string) => rpc("salvar_meus_dados", { p_nome_completo: nomeCompleto, p_telefone: telefone }),
  checklistRegistrar: (id: string, p: any) => rpc("checklist_registrar", { p_id: id, p }),
  /** Dados da venda no Tático para a tela de agendar em massa: data, situação (Efetivada /
   *  Reserva com Promissória) e valor. O checklist não guarda nada disso — vem da base de vendas. */
  ckVendasBase: async (numeros: string[]) => {
    const out: Record<string, { data: string | null; situacao: string | null; endereco: string | null; valor: number | null; desconto: number | null }> = {};
    const nums = Array.from(new Set(numeros.filter(Boolean)));
    for (let k = 0; k < nums.length; k += 300) {
      const q = await sb.from("base_clientes_vendas")
        .select("num_venda,data_venda,situacao,valor_total,desconto,endereco_venda")
        .in("num_venda", nums.slice(k, k + 300));
      (q.data || []).forEach((x: any) => {
        // mesma venda pode repetir na base; fica a com data mais recente
        const ja = out[x.num_venda];
        if (ja && ja.data && x.data_venda && ja.data >= x.data_venda) return;
        out[x.num_venda] = { data: x.data_venda || null, situacao: x.situacao || null, endereco: x.endereco_venda || null,
          valor: x.valor_total == null ? null : Number(x.valor_total), desconto: x.desconto == null ? null : Number(x.desconto) };
      });
    }
    return out;
  },
  // valores da venda para a folha do financeiro (total, recebido, desconto quando existe)
  checklistFinanceiro: (id: string) => rpc<any>("checklist_financeiro", { p_chamado: id }),
  checklistFinanceiroSalvar: (id: string, p: any) => rpc("checklist_financeiro_salvar", { p_chamado: id, p }),
  // comissão do projetista sobre a recuperação (quanto o projeto final ficou abaixo do cupom)
  ckRecupSalvar: (id: string, p: any) => rpc<any>("ck_recuperacao_salvar", { p_chamado: id, p }),
  ckRecupDecidir: (id: string, status: string, p: any = {}) => rpc<any>("ck_recuperacao_decidir", { p_chamado: id, p_status: status, p }),
  /** o financeiro aprova (ou paga/recusa) várias comissões de uma vez; pula as que não estão no estado certo */
  ckRecupDecidirLote: (ids: string[], status: string) =>
    rpc<{ ok: number; pulou: number }>("ck_recuperacao_decidir_lote", { p_chamados: ids, p_status: status }),
  ckRecupLista: (de?: string, ate?: string, projetista?: string) => rpc<any>("ck_recuperacao_lista", { p_de: de || null, p_ate: ate || null, p_projetista: projetista || null }),
  /** Mesmo cliente (CNPJ/CPF), mesma projetista, dentro do ciclo: a faixa sai da SOMA, não de
   *  cada venda isolada. Quatro apartamentos de R$ 1.600 ficam em 2% separados e em 5% juntos. */
  ckRecupGrupos: (de?: string, ate?: string) => rpc<any[]>("ck_recup_grupos", { p_de: de || null, p_ate: ate || null }),
  ckRecupGrupoAplicar: (chamados: string[], obs?: string) => rpc<any>("ck_recup_grupo_aplicar", { p_chamados: chamados, p_obs: obs || null }),
  ckRecupGrupoDesfazer: (id: number) => rpc<any>("ck_recup_grupo_desfazer", { p_id: id }),
  // vendedores do Exact: o vínculo nome-do-Exact → usuário do 360, e a fila de quem ainda não tem ninguém por trás
  vendedorExactMapa: async () => {
    const { data, error } = await sb.from("vendedor_exact").select("nome,usuario_id");
    if (error) throw new Error(error.message);
    return Object.fromEntries(((data || []) as any[]).map(x => [x.nome, x.usuario_id])) as Record<string, string>;
  },
  vendedoresExactPendentes: () => rpc<any[]>("vendedores_exact_pendentes", {}),
  vendedorExactVincular: (nome: string, usuario: string | null) => rpc("vendedor_exact_vincular", { p_nome: nome, p_usuario: usuario }),
  // números das mensagens do checklist: quantas saíram, quantos responderam, o que responderam
  kommoFunil: (de?: string, ate?: string) => rpc<any>("kommo_funil", { p_de: de || null, p_ate: ate || null }),
  /**
   * Manda a mensagem de agendamento pelo número do checklist, via Kommo.
   * Acha ou cria o cliente lá, grava os dados do atendimento no lead e dispara o
   * modelo aprovado. Só devolve ok quando a Kommo aceitou — é isso que autoriza
   * o 360 a reservar o horário.
   */
  /** O supabase-js devolve "Edge Function returned a non-2xx status code" e engole o motivo que
   *  a função escreveu no corpo. Quem lê a tela precisa do motivo, não do código. */
  _motivoFn: async (error: any, padrao: string) => {
    try {
      const r = (error as any)?.context;
      if (r && typeof r.json === "function") {
        const d = await r.clone().json();
        if (d?.erro) return String(d.erro);
      }
      if (r && typeof r.text === "function") {
        const x = (await r.clone().text()).slice(0, 300);
        if (x) return x;
      }
    } catch { /* sem corpo legível: fica o texto padrão */ }
    return error?.message || padrao;
  },
  kommoEnviar: async (p: { chamado: string; cliente: string; telefone: string; pedido?: string | null; atendente: string; data: string; modelo?: "primeiro" | "nova_data" | "confirmacao" }) => {
    const { data, error } = await sb.functions.invoke("kommo", { body: { acao: "enviar", ...p } });
    if (error) throw new Error(await A._motivoFn(error, "Não consegui falar com a Kommo"));
    if (!data?.ok) throw new Error(data?.erro || "A Kommo não confirmou o envio");
    return data as { ok: true; lead_id: number; contato_id: number; origem: string };
  },
  /**
   * Manda um texto livre pelo número do checklist (Kommo), sem modelo da Meta.
   * Só chega se o cliente escreveu nas últimas 24h — fora da janela a Meta barra.
   */
  kommoMensagem: async (p: { chamado: string; cliente: string; telefone: string; pedido?: string | null; texto: string; por?: string; assunto?: string }) => {
    const { data, error } = await sb.functions.invoke("kommo", { body: { acao: "mensagem", ...p } });
    if (error) throw new Error(await A._motivoFn(error, "Não consegui falar com a Kommo"));
    if (!data?.ok) throw new Error(data?.erro || "A Kommo não confirmou o envio");
    return data as { ok: true; lead_id: number };
  },
  /** Move a etapa do lead na Kommo junto com a do 360. Sem conversa vinculada, ou etapa sem
   *  equivalente lá, devolve movido:false com o motivo — não é erro, é informação para a tela. */
  kommoEtapa: async (p: { chamado: string; etapa: string }) => {
    const { data, error } = await sb.functions.invoke("kommo", { body: { acao: "etapa", ...p } });
    if (error) throw new Error(await A._motivoFn(error, "Não consegui falar com a Kommo"));
    if (!data?.ok) throw new Error(data?.erro || "A Kommo não confirmou a mudança de etapa");
    return data as { ok: true; movido: boolean; motivo?: string; etapa?: string };
  },
  // área do projetista do checklist (agenda dele + termo de ciência a partir da listagem do Promob — sem valores)
  ckProjetistaEu: () => rpc<{ projetista: string | null; podeTodos: boolean; projetistas: string[] }>("ck_projetista_eu"),
  /** encurta (ou estica) na agenda um checklist já finalizado — só o tempo; dia e projetista não mudam */
  ckFinalizadoTempo: (id: string, dur: number) => rpc("ck_finalizado_tempo", { p_id: id, p_dur: dur }),
  ckAgendaSaidas: (de: string, ate: string) => rpc<any[]>("ck_agenda_saidas", { p_de: de, p_ate: ate }),
  ckAgendaValores: (ids: string[]) => rpc<Record<string, { cupom: number | null; revertido: number | null; sugerido: number | null }>>("ck_agenda_valores", { p_ids: ids }),
  ckProjetistaAgenda: (proj: string | null, de: string, ate: string) => rpc<any[]>("ck_projetista_agenda", { p_proj: proj, p_de: de, p_ate: ate }),
  /** termo completo + histórico de UM checklist: a lista vem leve (sem eles) e isto completa
   *  a ficha quando o projetista abre o cliente. Sem isso a resposta da lista passava de 4 MB
   *  e o gateway cortava o JSON no meio, derrubando a tela inteira. */
  ckProjetistaFicha: (chamado: string) => rpc<any>("ck_projetista_ficha", { p_chamado: chamado }),
  /** acao: salvar · iniciar · impressao · assinado · realizado (realizado só com impressão + digitalizado assinado) */
  ckProjetistaSalvar: (id: string, p: any, acao: "salvar" | "iniciar" | "impressao" | "assinado" | "realizado" | "reabrir" = "salvar") => rpc("ck_projetista_salvar", { p_id: id, p, p_acao: acao }),
  /** arquivos da venda (Exact), fotos da medição (Exact + medidas do 360) e o que o checklist subiu — função checklist-arquivos */
  // irmas: busca também a medição das outras vendas do mesmo cliente (sozinho já faz isso
  // quando esta venda está sem medição; aqui é o "conferir" pedido na tela)
  ckArquivos: async (id: string, irmas = false) => {
    const { data, error } = await sb.functions.invoke("checklist-arquivos", { body: { acao: "arquivos", id, irmas } });
    if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* */ } throw new Error(m || "Não foi possível buscar os arquivos"); }
    if (data?.erro) throw new Error(data.erro);
    // espelhoEm: o Exact não respondeu e a resposta veio da cópia guardada no 360 (data da cópia)
    return data as { venda: any[]; medicao: any[]; m360: any[]; ck: any[]; outrosTicket: any[]; avisos: string[]; ticketId: number | null; dados?: any; espelhoEm?: string | null; irmas?: any[] };
  },
  /** conteúdo de um arquivo da venda (Exact) — volta como Blob para miniatura / visualização / download */
  ckBaixar: async (id: string, anexo: string) => {
    const r = await chamarFuncao("checklist-arquivos", JSON.stringify({ acao: "baixar", id, anexo }), "application/json");
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || "Não foi possível abrir o arquivo"); }
    return await r.blob();
  },
  /** quantos projetos 3D (DXF do Promob) o checklist tem — trava "Finalizar atendimento" a partir de PROJETO3D_DESDE */
  promob3dContar: async (id: string) => { const { data, error } = await sb.rpc("ck3d_contar", { p_id: id }); if (error) throw error; return Number(data) || 0; },
  /** sobe um arquivo do checklist (assinado, imagem, listagem, .promob): guarda no 360 e manda para o ticket do Exact quando cabe */
  ckSubir: async (id: string, finalidade: "assinado" | "imagem" | "arquivo" | "listagem" | "promob", file: File) => {
    const fd = new FormData(); fd.append("id", id); fd.append("finalidade", finalidade); fd.append("file", file, file.name);
    const r = await chamarFuncao("checklist-arquivos", fd);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erro) throw new Error(j.erro || "Não foi possível enviar " + file.name);
    return j as { path: string; nome: string; tipo: string; url: string; exact: boolean; exactErro: string };
  },
  /** abre um contrato assinado guardado na ficha (inclusive os de rodadas anteriores) */
  ckContratoAbrir: async (id: string, path: string) => {
    const r = await chamarFuncao("ck-contrato-copia", JSON.stringify({ id, path }), "application/json");
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erro) throw new Error(j.erro || "Não foi possível abrir o contrato assinado");
    return j as { url: string; urlBaixar?: string };
  },
  /** guarda um PDF que vai para o cliente (contrato ou detalhamento das imagens) e registra na ficha */
  ckDocCliente: async (id: string, tipo: "contrato" | "imagens", nome: string, arquivo: Blob) => {
    const f = new File([arquivo], nome, { type: "application/pdf" });
    const r = await A.ckSubir(id, "cliente" as any, f);
    const d = await rpc<any>("ck_doc_cliente_salvar", { p_chamado: id, p: { tipo, nome, path: r.path } });
    return { ...d, path: r.path, nome };
  },
  /**
   * Pede ao cliente, por modelo aprovado da Meta, liberação para mandar os documentos.
   * Grava no banco os caminhos EXATOS do que será enviado (nunca "o mais recente") e
   * dispara o modelo. A resposta do cliente — qualquer uma — abre a janela de 24h, e o
   * webhook manda contrato e imagens sozinho.
   */
  /** telefone novo descoberto no atendimento: fica salvo no cliente e passa a aparecer na lista */
  ckTelefoneIncluir: (id: string, telefone: string, por = "") =>
    rpc<{ ok: true; ja: boolean; telefone: string }>("ck_telefone_incluir", { p_chamado: id, p_telefone: telefone, p_por: por }),
  /** marca que alguém leu (e vai responder) a mensagem que o cliente mandou */
  ckRespostaLida: (id: string, por = "") => rpc("ck_resposta_lida", { p_chamado: id, p_por: por }),
  // Dois tickets do mesmo cliente. O vendedor abre duas vendas, o Exact gera dois checklists,
  // e os dois ficam agendáveis — foi assim que a Isabella Feronato recebeu três datas de três
  // atendentes em 26/11. Marcar vincula os dois e cala o secundário; a trava de verdade está
  // no servidor (ck_pode_enviar, dentro da função kommo), não só aqui na tela.
  ckIrmaos: (id: string) => rpc<any[]>("ck_irmaos", { p_id: id }),
  /** cliente não apareceu no dia: volta para a fila de agendar, com a data perdida registrada */
  ckNaoCompareceu: (id: string, obs = "") =>
    rpc<{ ok: true; data_perdida: string; projetista: string | null; vezes: number }>("ck_nao_compareceu", { p_chamado: id, p_obs: obs }),
  /** mesma visita: um ticket carrega as outras vendas, o tempo soma e todos ficam agendados juntos */
  ckUnificar: (principal: string, ids: string[], obs = "") =>
    rpc<{ ok: true; principal: string; unificados: number; minutos: number }>("ck_unificar", { p_principal: principal, p_ids: ids, p_obs: obs }),
  ckDesunificar: (id: string) => rpc("ck_desunificar", { p_id: id }),
  /** vendas diferentes do mesmo cliente: cada ticket é agendado por si */
  ckSeparados: (ids: string[], obs = "") => rpc<number>("ck_separados", { p_ids: ids, p_obs: obs }),
  ckDuplicados: () => rpc<any[]>("ck_duplicados"),
  ckDuplicadoMarcar: (id: string, principal: string, obs = "") =>
    rpc("ck_duplicado_marcar", { p_id: id, p_principal: principal, p_obs: obs }),
  /** desfaz a marcação; liberar=true deixa este ticket falar com o cliente mesmo tendo irmão */
  ckDuplicadoDesmarcar: (id: string, liberar = false, obs = "") =>
    rpc("ck_duplicado_desmarcar", { p_id: id, p_liberar: liberar, p_obs: obs }),
  /** abre a conversa do cliente na Kommo, para responder na mão */
  ckKommoConversa: (id: string) => rpc<{ leadId: number | null; contatoId: number | null; url: string | null } | null>("ck_kommo_conversa", { p_chamado: id }),
  /**
   * A conversa do cliente para mostrar dentro do 360: o que ele escreveu, o que o sistema
   * enviou, e se a janela de 24h da Meta está aberta (que é o que decide se dá para escrever
   * texto livre ou se só sai modelo aprovado).
   * Traz só o que passou pelo 360 — o que alguém digitou na mão dentro da Kommo não aparece.
   */
  ckConversa: (id: string) => rpc<{
    cliente: string; telefone: string; pedido: string | null; parcial: boolean; outrosPedidos: number;
    mensagens: { de: "cliente" | "loja"; texto: string; em: string; por?: string }[];
    janela: { aberta: boolean; ultimaDoCliente: string | null; fechaEm: string | null };
  }>("ck_conversa", { p_chamado: id }),
  /** 📦 montagem pedida antes da entrega: fica "aguardando entrega" até a data (sem atraso/urgência). null retira. */
  ccAguardaEntrega: (id: string, previsao: string | null, obs = "") => rpc<any>("cc_aguarda_entrega", { p_chamado: id, p_previsao: previsao || null, p_obs: obs }),
  /** CONVERSA 360 pelo número da MONTAGEM (3316-9063) — call center e checklist. Lead próprio na Kommo,
   *  separado do agendamento: a resposta do cliente só abre a janela, nunca vira resposta de data. */
  conversaMtLer: (id: string) => rpc<any>("conversa_mt_ler", { p_chamado: id }),
  /** manda o modelo aprovado "Podemos dar continuidade na conversa?" — a janela abre quando o cliente responder */
  conversaMtAbrir: (id: string) => rpc<number>("conversa_mt_abrir", { p_chamado: id }),
  conversaMtTexto: (id: string, texto: string) => rpc<number>("conversa_mt_texto", { p_chamado: id, p_texto: texto }),
  /** contrato + imagens do checklist: janela aberta → sai agora; fechada → inicia a conversa e sai quando ele responder.
   *  O número escolhido passa a ser o da conversa deste cliente (migração 0401). */
  conversaMtContrato: (id: string, telefone: string) => rpc<{ ok: boolean; agora: boolean; docs: number }>("conversa_mt_contrato", { p_chamado: id, p_telefone: telefone }),
  /** quem recebeu a mensagem do agendamento e não respondeu há mais de N dias */
  ckSemRetornoPendentes: (dias = 3) => rpc<any[]>("ck_sem_retorno_pendentes", { p_dias: dias }),
  /** avisa o cliente que a data reservada foi liberada e que vamos sugerir outra.
   *  Só registra no 360 se a Kommo confirmar o envio: senão o cliente sumiria da lista sem ter sido avisado. */
  ckSemRetornoAvisar: async (c: { id: string; cliente: string; telefone: string; pedido?: string | null }, por = "") => {
    const { data, error } = await sb.functions.invoke("kommo", { body: { acao: "agenda_liberada", chamado: c.id, cliente: c.cliente, telefone: c.telefone, pedido: c.pedido || null, por } });
    if (error) throw new Error(error.message || "Não consegui falar com a Kommo");
    if (!data?.ok) throw new Error(data?.erro || "A Kommo não confirmou o envio");
    await rpc("ck_sem_retorno_avisado", { p_chamado: c.id, p_por: por });
    return data as { ok: true; lead_id: number };
  },
  ckLiberacaoPedir: async (c: { id: string; cliente: string; telefone: string; pedido?: string | null }) => {
    const docs = await rpc<any[]>("ck_doc_liberacao_pedir", { p_chamado: c.id });
    try {
      const { data, error } = await sb.functions.invoke("kommo", { body: { acao: "liberacao", chamado: c.id, cliente: c.cliente, telefone: c.telefone, pedido: c.pedido || null } });
      if (error) throw new Error(error.message || "Não consegui falar com a Kommo");
      if (!data?.ok) throw new Error(data?.erro || "A Kommo não confirmou o envio");
    } catch (e) {
      // a pergunta não saiu: desfaz o "aguardando", senão a próxima resposta do cliente
      // sobre qualquer assunto dispararia o envio dos documentos
      await rpc("ck_doc_liberacao_cancelar", { p_chamado: c.id }).catch(() => null);
      throw e;
    }
    return { docs: docs || [] };
  },
  /**
   * Dossiê do cliente para o Jurídico: tudo que aconteceu com ele, numa busca só.
   * Aceita CPF/CNPJ, telefone, nome ou nº da venda — a identidade é resolvida em três
   * eixos porque o CPF sozinho não acha o que nasce dentro do 360 (checklist, medidas).
   * Toda abertura fica registrada: é dado sensível junto num lugar só.
   */
  juridicoDossie: (busca: string) => rpc<any>("juridico_dossie", { p_busca: busca }),
  /** todos os contratos do checklist com a prova da assinatura (hash, IP, data) */
  juridicoContratos: (busca = "", de: string | null = null, ate: string | null = null) =>
    rpc<any[]>("juridico_contratos", { p_busca: busca, p_de: de, p_ate: ate }),
  /** registra que o documento foi enviado ao cliente: quem, quando e por onde */
  ckDocEnviado: (id: string, path: string, p: { via?: string; para?: string; janela?: string }) =>
    rpc("ck_doc_cliente_enviado", { p_chamado: id, p_path: path, p }),
  /** contrato do checklist com assinatura online (função "contrato"): criar · status · cancelar */
  ckContrato: async (acao: "criar" | "status" | "cancelar", id: string, extra: any = {}) => {
    const r = await chamarFuncao("contrato", JSON.stringify({ acao, id, ...extra }), "application/json");
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erro) throw new Error(j.erro || "Não foi possível falar com o servidor do contrato");
    return j;
  },
  salvarChecklistAgenda: (p: any) => rpc("salvar_checklist_agenda", { p }),
  checklistExcluir: (ids: string[]) => rpc<number>("checklist_excluir", { p_ids: ids }),
  checklistPedirMedida: (id: string, obs: string) => rpc<string>("checklist_pedir_medida", { p_id: id, p_obs: obs }),
  salvarPosvenda: (id: string, p: any) => rpc("salvar_posvenda", { p_id: id, p }),
  posvendaEncaminhar: (id: string, tipo: string, motivo: string) => rpc<string>("posvenda_encaminhar", { p_id: id, p_tipo: tipo, p_motivo: motivo }),
  listarMetasMkt: async (de: string, ate: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return ((window as any).__metasMock || []) as any[];
    const { data, error } = await sb.from("mkt_metas").select("*").gte("dia", de).lte("dia", ate).order("dia");
    if (error) throw new Error(error.message);
    return (data || []) as any[];
  },
  listarPagamentosMkt: async (de: string, ate: string) => {
    if ((import.meta as any).env?.VITE_MOCK) return [] as any[];
    const { data, error } = await sb.from("mkt_pagamentos").select("*").eq("de", de).eq("ate", ate);
    if (error) throw new Error(error.message);
    return (data || []) as any[];
  },
  salvarMetaMkt: (dia: string, meta: number, valor: number, obs: string) => rpc("salvar_meta_mkt", { p_dia: dia, p_meta: meta, p_valor: valor, p_obs: obs || "" }),
  removerMetaMkt: (dia: string) => rpc("remover_meta_mkt", { p_dia: dia }),
  aprovarPagamentoMkt: (op: string, de: string, ate: string) => rpc("aprovar_pagamento_mkt", { p_op: op, p_de: de, p_ate: ate }),
  cancelarAprovacaoMkt: (id: string) => rpc("cancelar_aprovacao_mkt", { p_id: id }),
  listarRoteiros: async () => {
    if ((import.meta as any).env?.VITE_MOCK) return ((window as any).__roteirosMock || []) as any[];
    const { data, error } = await sb.from("roteiros").select("*").order("categoria").order("situacao");
    if (error) throw new Error(error.message);
    return (data || []) as any[];
  },
  salvarRoteiro: (id: string | null, p: any) => rpc<string>("salvar_roteiro", { p_id: id, p }),
  aprovarRoteiro: (id: string) => rpc("aprovar_roteiro", { p_id: id }),
  removerRoteiro: (id: string) => rpc("remover_roteiro", { p_id: id }),
  agendaLoja: (dia: string) => rpc<any[]>("agenda_loja_v3", { p_dia: dia }),
  registrarPorta: (p: any) => rpc<string>("registrar_cliente_porta", { p }),
  adminUsuarios: async (corpo: any) => {
    // falhas passageiras do servidor de funções (502/503, queda de rede) são tentadas de novo — só no modo de teste, que não grava nada
    let data: any, error: any;
    const tentativas = ["entrar_como", "voltar"].includes(corpo?.acao) ? 4 : 1;
    for (let t = 0; t < tentativas; t++) {
      ({ data, error } = await sb.functions.invoke("admin-usuarios", { body: corpo }));
      const st = error?.context?.status;
      const passageiro = error && (error.name === "FunctionsFetchError" || error.name === "FunctionsRelayError" || st === 502 || st === 503 || st === 504);
      if (!passageiro) break;
      await new Promise(r => setTimeout(r, 800 * (t + 1)));
    }
    if (error) {
      let msg = error.message;
      try { const j = await (error as any).context?.json?.(); if (j?.erro) msg = j.erro; } catch { /* */ }
      throw new Error(msg);
    }
    if (data?.erro) throw new Error(data.erro);
    return data;
  },
};

// envio de fotos: comprime como o protótipo (máx. 1000px, JPEG 0,55) e guarda no Storage
/** HEIC/HEIF pelo CONTEÚDO do arquivo, nunca pelo nome: a câmera Samsung em "Alta eficiência"
 *  grava HEIC e o app nomeia ".jpg" com tipo "image/jpeg". O nome mente, os bytes não.
 *  Formato ISO-BMFF: bytes 4..7 = "ftyp", 8..11 = a marca. */
export async function ehHeic(b: Blob): Promise<boolean> {
  try {
    const c = new Uint8Array(await b.slice(0, 12).arrayBuffer());
    if (c.length < 12) return false;
    const txt = (i: number, n: number) => String.fromCharCode(...c.slice(i, i + n));
    if (txt(4, 4) !== "ftyp") return false;
    return ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"].includes(txt(8, 4).toLowerCase());
  } catch { return false; }
}
/** HEIC → JPEG. A biblioteca só é baixada quando aparece um HEIC de verdade (import dinâmico),
 *  então quem manda JPEG normal não paga nada por isso. */
export async function heicParaJpeg(b: Blob, qualidade = 0.9): Promise<Blob | null> {
  try {
    const { heicTo } = await import("heic-to");
    return await heicTo({ blob: b as any, type: "image/jpeg", quality: qualidade }) as Blob;
  } catch { return null; }
}

// Tamanho e qualidade: o limite antigo (1000 px / 0,55) servia para foto de ambiente, mas
// apagava número pequeno escrito à mão nas plantas e rascunhos de medida. Em 1400 px / 0,70 o
// arquivo médio vai de ~110 KB para ~220 KB — dobra, não quadruplica, para não pesar no 4G de
// quem está na casa do cliente nem no armazenamento.
const FOTO_MAX = 1400, FOTO_Q = 0.70;

export async function comprimir(file: File): Promise<Blob | null> {
  if (!(file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name))) return null;
  // HEIC vira JPEG ANTES de qualquer coisa: o navegador do Android e o Edge não abrem HEIC,
  // e sem isto o arquivo subia cru e a miniatura ficava quebrada para todo mundo.
  let origem: Blob = file;
  if (await ehHeic(file)) {
    const j = await heicParaJpeg(file);
    if (!j) return null;   // não deu: segue o caminho antigo (sobe o original)
    origem = j;
  }
  // foto grande (câmera de 50 MP = 8000 px): abrir inteira no navegador gasta centenas de MB e, em celular com pouca
  // memória, derruba a página. Pede ao navegador para já decodificar reduzida, sem passar pelo tamanho cheio.
  if (origem.size > 1.5 * 1024 * 1024 && typeof createImageBitmap === "function") {
    try {
      const bm = await createImageBitmap(origem, { resizeWidth: FOTO_MAX, resizeQuality: "high", imageOrientation: "from-image" } as any);
      let w = bm.width, h = bm.height;
      if (h > FOTO_MAX * 1.4) { const r = (FOTO_MAX * 1.4) / h; w = Math.round(w * r); h = Math.round(h * r); }
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d")!.drawImage(bm, 0, 0, w, h); bm.close();
      const b = await new Promise<Blob | null>(res => cv.toBlob(x => res(x), "image/jpeg", FOTO_Q));
      cv.width = cv.height = 0;
      if (b) return b;
    } catch { /* navegador sem esse recurso: segue o caminho de sempre */ }
  }
  const url = URL.createObjectURL(origem);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let w = img.width, h = img.height;
    if (w > FOTO_MAX || h > FOTO_MAX) { const r = Math.min(FOTO_MAX / w, FOTO_MAX / h); w = Math.round(w * r); h = Math.round(h * r); }
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob | null>(res => cv.toBlob(b => res(b), "image/jpeg", FOTO_Q));
  } catch { return null; } // formato que o navegador não abre: vai o arquivo original
  finally { URL.revokeObjectURL(url); }
}
// ---------- vídeos e PDFs ----------
export const LIMITE_ARQUIVO = 30 * 1024 * 1024; // igual ao limite do armazenamento
// pelo tipo do arquivo e, quando o celular não informa o tipo, pela extensão do nome
const tipoArquivo = (f: File) => (f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name)) ? "img"
  : (f.type.startsWith("video/") || /\.(mp4|mov|m4v|3gp|3gpp|webm|mkv|avi|mpe?g)$/i.test(f.name)) ? "video"
  : (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) ? "pdf" : null;
const mimeImg = (f: File) => f.type || (/\.png$/i.test(f.name) ? "image/png" : /\.hei[cf]$/i.test(f.name) ? "image/heic" : "image/jpeg");
export { tipoArquivo };
// vídeo: reduz para ~640px e ~0,8 Mbps (gravando o vídeo num canvas). Leva o tempo do vídeo. Se o navegador não suportar, envia o original (até 30 MB).
export async function comprimirVideo(file: File, progresso?: (pct: number) => void): Promise<Blob> {
  const leve = file.size <= 6 * 1024 * 1024;
  const MR: any = (window as any).MediaRecorder;
  if (leve || !MR) { if (file.size > LIMITE_ARQUIVO) throw new Error("Vídeo muito grande (máx. 30 MB). Grave um vídeo mais curto."); return file; }
  const url = URL.createObjectURL(file);
  let ac: any = null;
  try {
    const v = document.createElement("video");
    v.src = url; v.muted = true; v.playsInline = true; (v as any).preload = "auto";
    await new Promise<void>((res, rej) => { v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error("Não consegui ler este vídeo")); });
    const max = 640; let w = v.videoWidth || 640, h = v.videoHeight || 360;
    if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r / 2) * 2; h = Math.round(h * r / 2) * 2; }
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const ctx = cv.getContext("2d")!;
    const stream: MediaStream = (cv as any).captureStream(24);
    // O áudio não vem do canvas (canvas só tem imagem): tem de ser puxado do próprio vídeo.
    // Antes isto era feito com v.captureStream() depois de o vídeo já estar com muted = true, e
    // ainda com volume = 0 em seguida — ou seja, não havia faixa de áudio para gravar, ou ela vinha
    // em silêncio, e todo vídeo acima de 6 MB subia mudo.
    // Agora o som sai do vídeo por um grafo do WebAudio: a fonte é ligada só num destino de
    // MediaStream, e NÃO na saída do aparelho — então grava com áudio sem tocar alto para quem envia.
    v.muted = false;
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (AC) {
        ac = new AC();
        if (ac.state === "suspended") { try { await ac.resume(); } catch { /* segue */ } }
        const destino = ac.createMediaStreamDestination();
        ac.createMediaElementSource(v).connect(destino);   // sem connect(ac.destination): não sai no alto-falante
        destino.stream.getAudioTracks().forEach((t: MediaStreamTrack) => stream.addTrack(t));
      }
    } catch { /* sem áudio: tratado abaixo */ }
    if (!stream.getAudioTracks().length) {
      // Som é mais importante que tamanho: em vez de entregar um vídeo mudo, sobe o original.
      // Só reduz sem áudio quando o original não caberia de jeito nenhum.
      try { ac && ac.close(); } catch { /* nada */ }
      if (file.size <= LIMITE_ARQUIVO) return file;
    }
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find(t => MR.isTypeSupported && MR.isTypeSupported(t)) || "";
    const rec = new MR(stream, { mimeType: mime || undefined, videoBitsPerSecond: 800_000, audioBitsPerSecond: 64_000 });
    const partes: Blob[] = [];
    rec.ondataavailable = (e: any) => { if (e.data && e.data.size) partes.push(e.data); };
    const fim = new Promise<void>(res => { rec.onstop = () => res(); });
    let ativo = true;
    const desenhar = () => { if (!ativo) return; ctx.drawImage(v, 0, 0, w, h); if (progresso && v.duration) progresso(Math.min(99, Math.round(v.currentTime / v.duration * 100))); requestAnimationFrame(desenhar); };
    rec.start(1000);
    // tocar com som pode ser barrado pelo navegador quando a ação não veio de um toque recente;
    // nesse caso não vale gravar (sairia mudo): sobe o original, que tem o áudio.
    try { await v.play(); }
    catch (x) { try { rec.stop(); } catch { /* nada */ } if (file.size <= LIMITE_ARQUIVO) return file; throw x; }
    desenhar();
    await new Promise<void>(res => { v.onended = () => res(); });
    ativo = false; rec.stop(); await fim;
    const out = new Blob(partes, { type: (mime || "video/webm").split(";")[0] });
    if (!out.size || out.size >= file.size) { if (file.size > LIMITE_ARQUIVO) throw new Error("Vídeo muito grande (máx. 30 MB)."); return file; }
    if (out.size > LIMITE_ARQUIVO) throw new Error("Mesmo reduzido, o vídeo passou de 30 MB. Grave um vídeo mais curto.");
    progresso && progresso(100);
    return out;
  } finally { URL.revokeObjectURL(url); try { ac && ac.close(); } catch { /* nada */ } }
}
// envia vídeos/PDFs já preparados para o armazenamento
export async function enviarArquivos(chamadoId: string, arquivos: { nome: string; blob: Blob; tipo: "video" | "pdf" }[]) {
  const itens: any[] = [];
  for (const a of arquivos) {
    if (a.blob.size > LIMITE_ARQUIVO) throw new Error(a.nome + ": arquivo maior que 30 MB");
    const ext = a.tipo === "pdf" ? ".pdf" : (a.blob.type.includes("mp4") ? ".mp4" : a.blob.type.includes("quicktime") ? ".mov" : ".webm");
    const base = (a.nome || a.tipo).replace(/[^\w.\-]+/g, "_").replace(/\.[^.]+$/, "");
    const path = `${chamadoId}/${crypto.randomUUID()}-${base}${ext}`;
    const tipo = a.tipo === "pdf" ? "application/pdf" : (a.blob.type || "video/webm");
    const { error } = await sb.storage.from("anexos").upload(path, a.blob, { contentType: tipo });
    if (error) throw new Error("Não foi possível enviar " + a.nome + (error.message ? " (" + error.message + ")" : ""));
    itens.push({ tipo: a.tipo, nome: a.nome || base + ext, storage_path: path });
  }
  return itens;
}

// separa e prepara o que o usuário escolheu: fotos comprimidas, vídeos reduzidos, PDFs como estão
export async function prepararArquivos(files: File[], status?: (txt: string) => void) {
  const fotos: { nome: string; blob: Blob }[] = [], outros: { nome: string; blob: Blob; tipo: "video" | "pdf" }[] = [], recusados: string[] = [];
  for (const f of files) {
    const tp = tipoArquivo(f);
    if (tp === "img") {
      const b = await comprimir(f);
      if (b) fotos.push({ nome: f.name, blob: b });
      else if (f.size > LIMITE_ARQUIVO) recusados.push(f.name + " (maior que 30 MB)");
      else fotos.push({ nome: f.name, blob: f.slice(0, f.size, mimeImg(f)), original: true } as any);
    }
    else if (tp === "pdf") { if (f.size > LIMITE_ARQUIVO) recusados.push(f.name + " (maior que 30 MB)"); else outros.push({ nome: f.name, blob: f, tipo: "pdf" }); }
    else if (tp === "video") {
      try { status && status("Reduzindo o vídeo " + f.name + "…"); const b = await comprimirVideo(f, p => status && status("Reduzindo o vídeo " + f.name + "… " + p + "%")); outros.push({ nome: f.name, blob: b, tipo: "video" }); }
      catch (e: any) { recusados.push(f.name + " (" + (e.message || "erro no vídeo") + ")"); }
    } else recusados.push(f.name + " (tipo não aceito)");
  }
  status && status("");
  return { fotos, outros, recusados };
}
export const ACEITA_ANEXO = "image/*,video/*,application/pdf,.pdf,.heic,.heif,.jpg,.jpeg,.png,.mp4,.mov,.3gp";
/** Só imagem e vídeo, sem extensões soltas: é o que faz o Android abrir a GALERIA.
 *  Com PDF ou extensões na lista (o ACEITA_ANEXO acima), o celular cai no gerenciador de
 *  arquivos e o medidor tem que caçar a foto pelas pastas — reclamação de campo em 03/12. */
export const ACEITA_GALERIA = "image/*,video/*";

export async function enviarFotos(chamadoId: string, arquivos: { nome: string; blob: Blob }[]) {
  const itens: any[] = [];
  for (const a of arquivos) {
    // foto comprimida = JPEG; original (formato que o navegador não abre, ex.: HEIC) vai como está
    const orig = (a as any).original, tipo = orig ? (a.blob.type || "image/jpeg") : "image/jpeg";
    const ext = orig ? (tipo.includes("png") ? ".png" : tipo.includes("hei") ? ".heic" : ".jpg") : ".jpg";
    const nomeLimpo = (a.nome || "foto").replace(/[^\w.\-]+/g, "_").replace(/\.[^.]+$/, "") + ext;
    const path = `${chamadoId}/${crypto.randomUUID()}-${nomeLimpo}`;
    const { error } = await sb.storage.from("anexos").upload(path, a.blob, { contentType: tipo });
    if (error) throw new Error("Não foi possível enviar a foto " + a.nome + (error.message ? " (" + error.message + ")" : ""));
    itens.push({ tipo: "img", nome: a.nome || nomeLimpo, storage_path: path });
  }
  return itens;
}

/** Agendamento da montagem nunca bloqueia por regra (classe do montador, agenda cheia, dia não útil, bloqueio, dias seguidos):
 *  mostra o motivo e pergunta "você confirma?"; confirmando, agenda mesmo assim. Erro de verdade (sem acesso, sem telefone…) continua erro. */
const REGRA_AGENDA = /monta só|monta projetado|e esta O\.S\. é|h livres|não é dia de trabalho|está bloqueado|precisam ser seguidos|precisa de .* dia|não cabem|escolha .* dia\(s\)/i;
export async function agendarComConfirma<T>(normal: () => Promise<T>, forcado: () => Promise<T>): Promise<T | null> {
  try { return await normal(); }
  catch (e: any) {
    const msg = String(e?.message || e);
    if (!REGRA_AGENDA.test(msg)) throw e;
    if (!confirm("⚠️ " + msg + ".\n\nVocê confirma agendar mesmo assim?")) return null;
    return await forcado();
  }
}
