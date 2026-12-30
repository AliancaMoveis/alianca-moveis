// Somente para testes locais (VITE_MOCK=1): monta o estado a partir dos dados de exemplo, sem Supabase.
import seed from "../supabase/seed/chamados-seed.json";
import type { Estado } from "../src/lib/dados";
import { fmtValor } from "../src/lib/dados";

const U = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
// igual ao setor_acessos do banco
const ABRE: Record<string, string[]> = { gestao: ["montagem_360", "painel_geral", "rh", "fretes", "fretes_lancar", "encontrar_vendas", "posvenda_rapido", "consulta_produto"], proprietario: ["painel_geral", "consulta_produto"], rh: ["rh"], controle: ["montagem", "fretes", "fretes_lancar"], fretes_escritorio: ["fretes_lancar"], posvenda_rapido: ["posvenda_rapido"], projetista_checklist: ["projetista_checklist"] };
["produtos", "gerente_loja", "atendente_cliente", "callcenter", "marketing_operadora", "marketing_supervisao", "anuncios", "supervisao", "assistencia", "montagem"].forEach(x => (ABRE[x] = ["consulta_produto"]));
const acessosDe = (st: string[]) => [...new Set(st.flatMap(x => ABRE[x] || []))];
const usuarios = [
  [7, "Bruno Fiaron", ["gestao"], false], [1, "Rafaela Lima", ["callcenter"], false], [2, "Camila Rocha", ["callcenter"], false],
  [3, "Diego Alves", ["prazo_fabrica"], false], [4, "Bruno Sá", ["montagem"], false], [5, "Paula Reis", ["assistencia", "montagem"], false],
  [8, "Fernanda Melo", ["checklist"], false], [9, "Igor Tavares", ["medidas"], true], [19, "Luciene", ["medidas_supervisao", "medidas"], false], [20, "Washington", ["proprietario"], false], [10, "Ana Ribeiro", ["marketing_operadora"], false],
  [13, "Marcelo Duarte", ["marketing_supervisao", "anuncios"], false], [11, "Consultor — Anderson", ["consultor_externo"], true], [12, "Consultor — Priscila", ["consultor_externo"], true],
  [14, "Suporte — Carla", ["suporte_consultores"], false], [22, "Adriel", ["gerente_loja"], false], [23, "Camila (Presença)", ["presenca", "gerente_loja"], false], [24, "Weverton", ["proprietario", "gerente_loja"], false], [25, "Alexandre Conrado", ["produtos", "prazo_fabrica"], false], [15, "Vendedor — Roy", ["atendente_cliente"], true], [16, "Vendedora — Giovanna", ["atendente_cliente"], true], [21, "Vendedor — Marcelo", ["atendente_cliente"], true], [6, "Supervisão", ["supervisao"], false], [17, "Vânia", ["posvenda"], false], [18, "Camila (Jurídico)", ["juridico"], false],
  [26, "Patrícia (controle)", ["controle"], false], [27, "Patrícia (RH)", ["financeiro", "rh"], false], [28, "Escritório de fretes", ["fretes_escritorio"], false], [29, "Nilson (montador)", ["montador"], true], [30, "Silvane (projetista)", ["projetista_checklist"], false], [31, "Salete (financeiro)", ["financeiro"], false],
].map(([n, nome, setores, s]: any) => ({ id: U(n), nome, email: "", setores, somenteAtribuidos: s, ativo: true, fazProjeto: n !== 21, freelancer: n === 16, folga: n === 15 ? 3 : n === 16 ? 5 : n === 21 ? 2 : null, turno: n === 15 || n === 21 ? "manha" : n === 16 ? "tarde" : null, menusOcultos: n === 24 ? ["anuncios", "presenca", "consultores", "clientes"] : [], acessos: acessosDe(setores) }));
const L = (criar = false, verTudo = false, cadastros = false, admin = false, verMarketing = false) => ({ criar, verTudo, cadastros, admin, verMarketing });
const setores = [
  ["callcenter", "Call center", L(true)], ["prazo_fabrica", "Prazo de fábrica", { ...L(), viaCallcenter: true }], ["montagem", "Montagem", L()], ["assistencia", "Assistência", L()],
  ["checklist", "Checklist", L()], ["medidas", "Medidas", L()], ["medidas_supervisao", "Supervisão de Medidas", L(true)], ["marketing_operadora", "Operadora Marketing", L(true)],
  ["marketing_supervisao", "Supervisão Marketing", L(true, false, false, false, true)], ["consultor_externo", "Consultor externo", L()],
  ["suporte_consultores", "Suporte Consultores Externos", L()], ["atendente_cliente", "Vendedores (loja)", L()], ["gerente_loja", "Gerente de Loja", L(true, false, false, false, true)], ["presenca", "Confirmação de presença", L()], ["posvenda", "Pós-venda Projetados", L(true)], ["juridico", "Jurídico", L(false, true)], ["produtos", "TI e cadastro de produtos", L(false, false, true)],
  ["controle", "Controle", L()], ["rh", "RH", L()], ["financeiro", "Financeiro", L()], ["fretes_escritorio", "Escritório de fretes", L()], ["montador", "Montador", L()], ["projetista_checklist", "Projetista do checklist", L()], ["posvenda_rapido", "Pós-venda rápido", L()],
  ["supervisao", "Supervisão (Call center)", L(true, true, true)], ["gestao", "Gestão", L(true, true, true, true)], ["proprietario", "Proprietário", L(true, true, true, true, true)],
].map(([id, nome, liberacoes]: any) => ({ id, nome, liberacoes }));
const tipos: any = {
  previsao_frete: { nome: "Previsão do frete (já com o freteiro)", destino: "callcenter", rapido: true },
  entrega: { nome: "Previsão de entrega", destino: "callcenter" },
  retorno_montador: { nome: "Solicitação de retorno do montador", destino: "montagem", anexos: true }, agendamento_entrega: { nome: "Agendamento de entrega", destino: "callcenter" }, atualizacao_endereco: { nome: "Atualização de endereço", destino: "supervisao" }, previsao_assistencia: { nome: "Previsão de assistência", destino: "callcenter" }, garantia_expirada: { nome: "Garantia expirada", destino: "callcenter", anexos: true }, desmontagem_estofado: { nome: "Desmontagem de estofado", destino: "supervisao", anexos: true }, erro_venda: { nome: "Erro de venda", destino: "supervisao", anexos: true }, solicitacao_medida: { nome: "Solicitação de medidas", destino: "medidas_supervisao", anexos: true }, horario_montagem: { nome: "Montagem já agendada — horário / confirmação", destino: "callcenter", rapido: true }, prazo_fabrica: { nome: "Prazo de fábrica", destino: "prazo_fabrica" },
  montagem: { nome: "Solicitação de montagem", destino: "montagem" }, assistencia: { nome: "Solicitação de assistência", destino: "assistencia", anexos: true },
  vistoria: { nome: "Solicitação de vistoria", destino: "assistencia", anexos: true }, checklist: { nome: "Agendamento de checklist", destino: "checklist" },
  medidas: { nome: "Ordem de medida (setor de Medidas)", destino: "medidas" },
  visita_consultor: { nome: "Visita técnica — consultor externo", destino: "marketing_supervisao", anexos: true, presale: true },
  porta: { nome: "Cliente porta (entrou direto na loja)", destino: "atendente_cliente", anexos: true },
  agendamento_loja: { nome: "Agendamento direto na loja", destino: "suporte_consultores", anexos: true, presale: true, direto: true }, posvenda: { nome: "Pós-venda projetados (reclamação / ocorrência)", destino: "posvenda", anexos: true }, outros: { nome: "Outros", destino: "callcenter" },
};
const H = (h: number) => new Date(Date.now() + h * 3600000);
const local = (h: number | null) => { if (h == null) return ""; const d = H(h); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const svg = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#c9b896"/><text x="20" y="455" font-size="20">Foto</text></svg>');

const POSVENDA = [
  { id: "ALM-0090", tipo: "posvenda", sd: "posvenda", st: "tratativa", cr: -30, sla: 18, sol: U(1), soln: "Rafaela Lima", sols: "Call center", cli: "Helena Duarte", doc: "111.222.333-44", tel: "41988887777", em: "", ped: "VP-100", pf: "", pr: "Cozinha planejada", fab: "00000000-0000-4000-c000-000000000001", mo: "Porta do armário riscada na montagem", urg: false, tr: {},
    h: [[-30, "Rafaela Lima", "Solicitação aberta (Pós-venda projetados) → Pós-venda Projetados"]],
    pv: { origem: "cliente", categoria: "avaria", responsabilidade: "montador", pecaAfetada: "Cozinha — porta do aéreo", montadorId: "m1", medidorResp: "", checklistResp: U(8), ocorrido: "Montador riscou a porta", solucao: "Troca da porta", custo: 350, custoDesc: "Porta nova", descontoMontador: 150, descontoStatus: "a_descontar", atualizadoPor: U(17), atualizadoEm: new Date().toISOString() } },
  { id: "ALM-0091", tipo: "posvenda", sd: "posvenda", st: "aberta", cr: -5, sla: 40, sol: U(17), soln: "Vânia", sols: "Pós-venda Projetados", cli: "Marcos Lima", doc: "222.333.444-55", tel: "41977776666", em: "", ped: "VP-101", pf: "", pr: "Dormitório", fab: "00000000-0000-4000-c000-000000000002", mo: "Montador ligou: vão menor que o projeto", urg: false, tr: { acomp: { status: "pendente", porId: U(1), porNome: "Rafaela Lima", motivo: "Cliente muito irritado, ameaçando Procon", em: new Date().toISOString(), lembretes: 0 } },
    h: [[-5, "Vânia", "Solicitação aberta (Pós-venda projetados) → Pós-venda Projetados"]],
    pv: { origem: "montador", categoria: "", responsabilidade: "analise", pecaAfetada: "Dormitório — nicho da cama", paradoObra: true, prazo: new Date(Date.now() - 36e5).toISOString(), montadorId: "m1", medidorResp: "", checklistResp: "", ocorrido: "", solucao: "", custo: 0, custoDesc: "", descontoMontador: 0 } },
];
const PORTA = [
  { id: "ALM-0130", tipo: "porta", sd: "atendente_cliente", st: "tratativa", cr: -1, sla: 40, sol: U(23), soln: "Camila (Presença)", sols: "Confirmação de presença", cli: "Charles Pereira", doc: "", tel: "41988881234", em: "", ped: "", pf: "", pr: "Cozinha planejada", mo: "Veio pela vitrine", urg: false, ate: U(15), loja: -1, sc: "com_vendedor",
    tr: { porta: true }, h: [[-1, "Camila (Presença)", "🚪 Cliente porta: entrou direto na loja · atendido por Vendedor — Roy"]] },
];
const CHECKLIST = [
  { id: "ALM-0120", tipo: "checklist", sd: "checklist", st: "aberta", cr: -48, sla: 40, sol: U(8), soln: "Fernanda Melo", sols: "Importação checklist", cli: "Vanessa De Souza Borges", doc: "", tel: "41997563175", em: "", ped: "1101903", dv: "2026-09-12", pf: "", pr: "Projetados", mo: "Venda encaminhada para o checklist", urg: false,
    tr: { checklist: { etapa: "espera", motivoEspera: "obra", motivoTexto: "AP em reforma, cliente avisa", retornarEm: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), contatos: 1, notas: [{ em: new Date().toISOString(), por: "Fernanda", tipo: "nota", texto: "Cliente: estou terminando a reforma, me chama no fim do mês." }], telefone2: "41985115542", planilha: { vendedor: "SANDRIELY MARTINS DE MOURA", medidor: "" } } }, h: [[-48, "Fernanda Melo", "📥 Importado da planilha do checklist"]] },
  { id: "ALM-0121", tipo: "checklist", sd: "checklist", st: "tratativa", cr: -96, sla: 40, sol: U(8), soln: "Fernanda Melo", sols: "Importação checklist", cli: "Anderson Luiz Polli", doc: "", tel: "41985125542", em: "", ped: "1306605", dv: "2026-09-16", pf: "", pr: "Projetados", mo: "Venda encaminhada para o checklist", urg: false,
    tr: { checklist: { etapa: "aguardando", contatos: 1, proposta: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) + "T15:00", propostaProjetista: "Angela", ultimoContato: new Date(Date.now() - 1 * 864e5).toISOString(), planilha: { vendedor: "THALENA", medidor: "Gilberto Andrade" } } }, h: [[-96, "Fernanda Melo", "📥 Importado"]] },
  { id: "ALM-0122", tipo: "checklist", sd: "checklist", st: "tratativa", cr: -120, sla: 40, sol: U(8), soln: "Fernanda Melo", sols: "Importação checklist", cli: "Yanara Rosa Da Silva", doc: "", tel: "41999377120", em: "", ped: "1307214", dv: "2026-09-19", pf: "", pr: "Projetados", mo: "Venda encaminhada para o checklist", urg: false,
    tr: { checklist: { etapa: "agendado", contatos: 2, agendadoPara: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) + "T09:00", duracaoMin: 480, diasExtras: [{ data: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) + "T09:00", duracaoMin: 60, projetista: "Angela" }], ambiente: "pronto", projetista: "Rafael", planilha: { vendedor: "MERILYS PRUSSAK", medidor: "", minhaVisita: "Yanara Rosa", cupom: "R$ 20.775,83", valor: "R$ 4.500,00", situacao: "(SEC) AGENDAMENTO" } } }, h: [[-120, "Fernanda Melo", "📥 Importado"]] },
];
const MEDIDAS = [
  { id: "ALM-0095", tipo: "medidas", sd: "medidas", st: "aberta", cr: -3, sla: 40, sol: null, soln: "Sistema", sols: "Venda confirmada", cli: "Helena Duarte", doc: "", tel: "41988887777", em: "", ped: "48250", pf: "", pr: "Cozinha planejada", mo: "Venda nº 48250 confirmada. Validar as medidas do consultor ou direcionar a medição.", urg: false, end: "Rua XV, 100", vinc: "ALM-0023",
    tr: { medida: { etapa: "validar", consultorVisita: U(11), medidasConsultor: "Cozinha 3,80m x 2,40m" } }, h: [[-3, "Sistema", "Medida criada automaticamente pela venda 48250"]] },
  { id: "ALM-0096", tipo: "medidas", sd: "medidas", st: "tratativa", cr: -20, sla: 30, sol: null, soln: "Sistema", sols: "Venda confirmada", cli: "Marcos Lima", doc: "", tel: "41977776666", em: "", ped: "48251", pf: "", pr: "Dormitório", mo: "Venda confirmada", urg: false, end: "Av. Brasil, 55", medi: U(9), dm: 2,
    tr: { medida: { etapa: "agendada" } }, h: [[-20, "Luciene", "Medição direcionada para Igor Tavares"]] },
  { id: "ALM-0097", tipo: "medidas", sd: "medidas", st: "tratativa", cr: -30, sla: 30, sol: null, soln: "Sistema", sols: "Venda confirmada", cli: "Rita Souza", doc: "", tel: "41977775555", em: "", ped: "48252", pf: "", pr: "Banheiro", mo: "Venda confirmada", urg: false, end: "Rua Chile, 9", medi: U(11), dm: 26,
    tr: { medida: { etapa: "agendada" } }, h: [[-30, "Luciene", "Medição direcionada para Consultor — Anderson"]] },
];
export function estadoMock(): Estado {
  const est: Estado = {
    usuarios, setores, tipos,
    representantes: [{ id: "r1", nome: "Marcos Vieira", whats: "5541999990001", email: "" }, { id: "r2", nome: "Juliana Prado", whats: "5547999990002", email: "" }, { id: "r3", nome: "Carlos Nunes", whats: "5549999990003", email: "" }],
    fabricas: [1, 2, 3, 4].map(i => ({ id: `00000000-0000-4000-c000-00000000000${i}`, nome: ["Móveis Bartira", "Henn Estofados", "Madesa Indústria", "Kappesberg"][i - 1], emails: "", repId: ["r1", "r2", "r3", "r1"][i - 1] })),
    config: { comissaoPct: 1.5, pagamentoVisita: 40 },
    reembolsos: [],
    consBloqueios: [{ id: 1, tipo: "bloqueio", usuarioId: "00000000-0000-4000-a000-000000000011", de: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), ate: new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10), periodo: "dia", ini: "", fim: "", motivo: "Viagem", obs: "Joinville", criadoPor: "Anderson" }],
    ckBloqueios: [{ id: 1, projetista: "", inicio: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) + "T00:00", fim: new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10) + "T00:00", motivo: "Feriado", obs: "teste", criadoPor: "Bruno" },
      { id: 2, projetista: "Angela", inicio: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) + "T15:00", fim: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) + "T19:00", motivo: "Consulta", obs: "", criadoPor: "Bruno" }],
    montadores: [{ id: "m1", nome: "João Montador", telefone: "41999990011", regiao: "Curitiba Sul", ativo: true, conta: { titular: "João Montador", docTitular: "000.000.000-00", banco: "Banco Teste", agencia: "0001", conta: "12345-6", tipoConta: "corrente", pixTipo: "telefone", pixChave: "41999990011", obs: "" } }, { id: "m2", nome: "Carlos Montador", telefone: "", regiao: "", ativo: true, conta: null }],
    chamados: (seed as any[]).concat(POSVENDA).concat(PORTA).concat(MEDIDAS).concat(CHECKLIST).map(c => ({
      id: c.id, tipo: c.tipo, setorDestino: c.sd, status: c.st, criadoEm: H(c.cr).toISOString(), slaResposta: H(c.sla).toISOString(),
      solicitanteId: c.sol, solicitante: c.soln, setor: c.sols, cliente: c.cli, clienteDoc: c.doc, telefone: c.tel, email: c.em, pedido: c.ped,
      dataVenda: c.dv || "", pedidoFabrica: c.pf, produto: c.pr, fabrica: c.fab || "", prazoTatico: c.pt || "", motivo: c.mo, urgente: c.urg,
      escalonadoAuto: false, escaladoEm: null, consultorId: c.con || "", atendenteId: c.ate || "",
      dataVisita: local(c.vis), endereco: c.end, medidorId: c.medi || "", dataMedida: local(c.dm ?? null), vinculadoA: c.vinc || null, dataLoja: local(c.loja), statusCliente: c.sc || "", tratativa: c.tr,
      resposta: c.rw != null ? { previsao: c.rp || "", quem: c.rq, texto: c.rt, quando: H(c.rw).toISOString() } : null,
      venda: c.v ? { numero: c.v.n, valor: fmtValor(c.v.val), valorNum: c.v.val, dataVenda: c.v.d, vendedor: c.v.vd, atendenteNome: c.v.an, quando: H(c.v.q).toISOString(), status: c.v.s } : null,
      transferencia: c.t ? { de: c.t.de, para: c.t.para, solicitadoPor: c.t.por, quando: H(c.t.q).toISOString(), status: "pendente" } : null,
      anexos: ["ALM-0023", "ALM-0026", "ALM-0037"].includes(c.id) ? [{ id: "a" + c.id, tipo: "img", nome: "planta.svg", url: svg }, ...(c.id === "ALM-0023" ? [{ id: "b" + c.id, tipo: "img", nome: "foto2.svg", url: svg }] : [])] : [],
      historico: c.h.map((h: any) => ({ quando: H(h[0]).toISOString(), quem: h[1], texto: h[2] })),
      posvenda: c.pv || null,
    })).sort((a, b) => +new Date(b.criadoEm) - +new Date(a.criadoEm)),
  };
  // um cliente com vários nºs de venda + promissória parcialmente paga (para as telas novas)
  const cm: any = (est.chamados as any[]).find((c: any) => c.venda && c.venda.status === "efetivada");
  if (cm) {
    const hj = new Date().toISOString().slice(0, 10), ag = new Date().toISOString();
    cm.venda.itens = [
      { id: "i1", tipo: "pago", numero: cm.venda.numero, valor: 7200, dataVenda: hj, status: "efetivada", valorPago: 0, promissoriaId: "", registradoEm: ag, decididoEm: ag },
      { id: "i2", tipo: "pago", numero: "1308706", valor: 50000, dataVenda: hj, status: "efetivada", valorPago: 0, promissoriaId: "", registradoEm: ag, decididoEm: ag },
      { id: "i3", tipo: "promissoria", numero: "1308770", valor: 150000, dataVenda: hj, vencimento: hj, status: "efetivada", valorPago: 50000, promissoriaId: "", registradoEm: ag, decididoEm: ag },
      { id: "i4", tipo: "pagamento", numero: "1309059", valor: 50000, dataVenda: hj, status: "efetivada", valorPago: 0, promissoriaId: "i3", registradoEm: ag, decididoEm: ag },
      { id: "i5", tipo: "pago", numero: "1309999", valor: 3000, dataVenda: hj, status: "registrada", valorPago: 0, promissoriaId: "", registradoEm: ag, decididoEm: "" },
      { id: "i6", tipo: "pago", numero: "1329993", valor: 7200.01, dataVenda: hj, status: "registrada", valorPago: 0, promissoriaId: "", registradoEm: "2026-12-12T12:19:42Z", decididoEm: "" }, // repetida da i1
    ];
    cm.venda.promissorias = [{ ...cm.venda.itens[2], saldo: 100000, status: "aberta", quitadaEm: hj }];
    cm.venda.status = "entrada"; cm.venda.valorNum = 210200; cm.venda.valor = fmtValor(210200);
  }
  // cliente do marketing com venda lançada pelo vendedor, a confirmar (para juntar com a do Exact)
  const mk: any = (est.chamados as any[]).find((c: any) => c.tipo === "agendamento_loja" && c.venda && c.venda.status === "registrada");
  if (mk) mk.venda.itens = [{ id: "j1", tipo: "pago", numero: mk.venda.numero, valor: mk.venda.valorNum, dataVenda: mk.venda.dataVenda, status: "registrada", valorPago: 0, promissoriaId: "", registradoEm: mk.venda.quando, decididoEm: "" }];
  return est;
}
export const usuariosMock = usuarios;
