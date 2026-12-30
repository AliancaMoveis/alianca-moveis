// ALIANÇA 360 no celular (app instalado pelo navegador).
// Consultor externo e vendedor: telas simples, com as ações do dia a um toque. Gestão/Supervisões: resumo visual.
// Os demais setores usam a versão completa (responsiva).
import PainelGeral from "../telas/PainelGeral";
import AgendaDono from "../telas/AgendaDono";
import AlertaMedidaCk from "../comp/AlertaMedidaCk";
import { BotaoChamado, gerenteAbreChamado } from "../comp/BotaoChamado";
import { FotoAnexo } from "../comp/FotoAnexo";
import Anuncios from "../telas/Anuncios";
import PainelOrquestrador from "../telas/PainelOrquestrador";
import OrquestradorVisual from "../telas/OrquestradorVisual";
import Galeria from "../telas/Galeria";
import TreinamentoAnuncios from "../telas/TreinamentoAnuncios";

// 📣 Anúncios no app: as mesmas telas da versão completa, escolhidas por abas no topo
const SUB_ANUN: [string, string][] = [["numeros", "Números"], ["orq", "Orquestrador"], ["sala", "Sala"], ["galeria", "Galeria"], ["treino", "Treinamento"]];
function AnunciosMovel() {
  const [sub, setSub] = useState<string>(() => { try { return localStorage.getItem("a360-mv-anun") || "numeros"; } catch { return "numeros"; } });
  const ir = (k: string) => { setSub(k); try { localStorage.setItem("a360-mv-anun", k); } catch { /* */ } window.scrollTo(0, 0); };
  return <div className="mv-anun anx">
    <div className="mv-anun-sub">{SUB_ANUN.map(([k, l]) => <button key={k} className={"chip" + (sub === k ? " on" : "")} onClick={() => ir(k)}>{l}</button>)}</div>
    {sub === "numeros" && <><div className="mv-sec">Anúncios</div><Anuncios movel /></>}
    {sub === "orq" && <PainelOrquestrador />}
    {sub === "sala" && <OrquestradorVisual />}
    {sub === "galeria" && <Galeria />}
    {sub === "treino" && <TreinamentoAnuncios />}
  </div>;
}
import SuporteMontagem, { useSuporteN } from "../comp/Suporte";
import { ConversasMontador } from "./ConversasMontador";
import Presenca from "../telas/Presenca";
import { VendUrgentes, pendUrgentes } from "./Urgentes";
import { DataCalendario } from "../comp/DataCalendario";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A, ACEITA_ANEXO, ACEITA_GALERIA, enviarArquivos, enviarFotos, prepararArquivos } from "../lib/acoes";
import { baixarTodasFotos } from "../comp/Fotos";
import { pvPrazo, numsVenda, telefonesDe, EM_ATENDIMENTO, STATUS, STATUS_CLIENTE, fmtDate, fmtDateTime, fmtMoeda, hojeISO, isoLocal, parseData, parseMoeda, vendaContaVolume, vendasDoPeriodo, temCancelamento } from "../lib/regras";
import { entrarComo, sair, simulacao, voltarGestao } from "../lib/teste";
import Detalhe from "../comp/Detalhe";
import { AlterarSenha, Configuracoes, MeusDados } from "../comp/Modal";
import { fmtTel } from "../lib/baseClientes";
import { SinoAvisos } from "../comp/Avisos";
import { ChatMovel } from "../comp/Chat";
import { BotaoAssistente } from "../comp/Assistente";
import { SeloLitoral } from "../comp/Ticket";
import { LinhasVenda, SeloVenda, conferirLinhas, linhasDoTipo, type Linha } from "../comp/VendaValidar";
import { CancelouLoja, ConfirmarVinda, ReabilitarVisita, SeloVinda, SituacaoConsultor, VisitaRealizada, vindaConfirmada } from "../comp/Situacao";
import { FechamentoMeu, useFechSalvo } from "../comp/Fechamento";
import { cicloDe, cicloDoMes, somaMes, nomeCiclo, brCurto } from "../lib/ciclo";
import Financeiro from "../telas/Financeiro";
import { RotaVisitas } from "./RotaVisitas";
import { RemarcarData } from "../comp/Remarcar";
import Agenda from "../telas/Agenda";
import PainelDono from "../telas/PainelDono";
import { GestAcao, GestEquipe, GestResumo, GestTime } from "./Gestor";
import { GerChamar, GerClientes, GerHoje } from "./Gerente";
import ClientesVisitados from "../telas/ClientesVisitados";
import { Distribuir, podeDistribuir } from "./Distribuir";
import { Juridico } from "../telas/Setores";
import ControleVendedores, { podeGerirVendedores } from "../telas/ControleVendedores";
import { BuscaAssumir } from "../comp/BuscaAssumir";
import { PreviaEnvio, juntarPendentes, separarPendentes, type Pendente } from "../comp/PreviaEnvio";
import Nova from "../telas/Nova";
import PosVenda from "../telas/PosVenda";
import AgendaConsultores from "../telas/AgendaConsultores";
import { RESGATAR, corCliente } from "../lib/corCliente";
import { FiltroData, FiltroPeriodo, noPeriodo, usePeriodo } from "./Periodo";
import { ConviteNotif, Notificacoes, PedirNotif } from "./Notif";
import { MktClientes, MktGanhos, MktHoje, MktNovo } from "./Marketing";
import { LeadChatMovel } from "../comp/LeadChat";
import ConsultaProduto from "../telas/ConsultaProduto";
import AgendaVendedores from "../telas/AgendaVendedores";
import { FichaMontador, MontAgenda, MontAssistencias, MontFinanceiro, MontHistorico, MontPainel } from "./Montador";
import { Anel, Area, Aviso, Barras, Colunas, Heroi, Numeros, Quadro, Saudacao, Sec, Taxas, plural, porDia, porSemana } from "./pecas";
import { CartaoMedida, FolhaMedida, MedHoje, MedLista, QuadroTipos, Reembolsos, medDados, porTipo, tipoMedida, SeloTipo, TIPO_CLIENTE } from "./Medidas";

export type Perfil = "montador" | "consultor" | "vendedor" | "gestor" | "gerente" | "marketing" | "medidor" | "dono" | "juridico" | "posvenda" | "produtos";
export function perfilMovel(R: any): Perfil | null {
  const s = R.mySetores();
  // montador (terceirizado): só o app dele — agenda, financeiro, histórico e assistências
  if (s.includes("montador") && !R.ehGestao()) return "montador";
  if (s.includes("proprietario")) return "dono";
  if (s.length && s.every((x: string) => x === "produtos")) return "produtos"; // só TI e produtos: no celular, a consulta de produto (com outro setor, ex.: fábrica, usa a mesma tela do computador)
  if (R.ehGerenteLoja()) return "gerente";
  if (s.includes("juridico") && !R.ehGestao()) return "juridico";
  if (s.includes("posvenda") && !R.ehGestao()) return "posvenda";
  if (R.ehGestao() || R.temMarketing() || R.verTudo() || s.includes("suporte_consultores")) return "gestor";
  if (s.includes("consultor_externo")) return "consultor";
  if (s.includes("medidas") && R.me()?.somenteAtribuidos) return "medidor";
  // só vendedor: app do vendedor; quem é de outro setor e também vende (freelance) fica com a tela completa
  if (s.includes("atendente_cliente") && s.every((x: string) => ["atendente_cliente", "presenca"].includes(x))) return "vendedor";
  if (s.includes("marketing_operadora")) return "marketing";
  return null;
}

/** Gerente no celular: a aba "Clientes" tem a busca de sempre e, ao lado, os clientes visitados.
 *  Vira uma aba só porque a barra de baixo do gerente já está cheia. */
function GerCliAbas() {
  const [a, setA] = useState<"busca" | "visitados">("busca");
  return <>
    <div className="mv-seg">{([["busca", "🔎 Buscar cliente"], ["visitados", "📍 Visitados"]] as [any, string][]).map(([k, l]) =>
      <button key={k} className={a === k ? "on" : ""} onClick={() => setA(k)}>{l}</button>)}</div>
    {a === "busca" ? <GerClientes /> : <ClientesVisitados movel />}
  </>;
}

// Jurídico no celular: casos em andamento, prazos dos próximos 15 dias e novo caso (mesmas telas do computador)
function JurMovel() {
  const [a, setA] = useState<"andamento" | "prazos" | "novo">("andamento");
  const { R, st, abrirDetalhe } = useApp() as any;
  const jd = (c: any) => (c.tratativa && c.tratativa.juridico) || {};
  const ab = st.chamados.filter((c: any) => c.tipo === "juridico" && c.status !== "concluida" && R.podeVer(c));
  const comPrazo = ab.filter((c: any) => jd(c).prazo).sort((x: any, y: any) => String(jd(x).prazo).localeCompare(String(jd(y).prazo)));
  const h = hojeISO(), l15 = new Date(); l15.setDate(l15.getDate() + 15);
  const venc = comPrazo.filter((c: any) => String(jd(c).prazo).slice(0, 10) < h).length, prox15 = comPrazo.filter((c: any) => String(jd(c).prazo).slice(0, 10) >= h && String(jd(c).prazo).slice(0, 10) <= isoLocal(l15)).length, u = comPrazo[0];
  return <div className="mv-jur">
    {a !== "novo" && <><Saudacao resumo={ab.length ? plural(ab.length, "caso em andamento", "casos em andamento") + (venc ? ", " + plural(venc, "com prazo vencido.", "com prazo vencido.") : ".") : "Nenhum caso em andamento."} />
      {u && <Heroi tom={String(jd(u).prazo).slice(0, 10) < h ? "verm" : undefined} on={() => abrirDetalhe(u.id)} rot={(String(jd(u).prazo).slice(0, 10) < h ? "Prazo vencido" : "Próximo prazo") + " · " + fmtDate(jd(u).prazo)} t={u.cliente} s={[jd(u).orgao, jd(u).protocolo || jd(u).processo].filter(Boolean).join(" · ")}><button type="button" className="pc-b" onClick={() => abrirDetalhe(u.id)}>Abrir o caso</button></Heroi>}
      <Numeros itens={[{ n: ab.length, l: "em andamento", ic: "⚖" }, { n: prox15, l: "prazos em 15 dias", ic: "📅", tom: "ouro", on: () => setA("prazos") }, { n: venc, l: "vencidos", ic: "⚠️", tom: "verm", on: () => setA("prazos") }]} /></>}
    <div className="mv-seg">{([["andamento", "Em andamento"], ["prazos", "Prazos 15 dias"], ["novo", "＋ Novo caso"]] as [any, string][]).map(([k, l]) => <button key={k} className={a === k ? "on" : ""} onClick={() => setA(k)}>{l}</button>)}</div>
    <Juridico key={a} aba={a} />
  </div>;
}

// Suporte à montagem no celular: pedidos dos montadores, resolvidos e os registrados por telefone
function SuporteAba() {
  const [a, setA] = useState<"ab" | "ok" | "tel">("ab");
  return <div className="mv-pv"><div className="mv-seg">{([["ab", "Agora"], ["ok", "Resolvidos"], ["tel", "Por telefone"]] as [any, string][]).map(([k, l]) => <button key={k} className={a === k ? "on" : ""} onClick={() => setA(k)}>{l}</button>)}</div>
    {a === "tel" ? <PosVenda aba="montadores" semNovo /> : <SuporteMontagem key={a} resolvidos={a === "ok"} />}</div>;
}

// Pós-venda no celular: solicitações de clientes e montadores, números e nova solicitação (mesmas telas do computador)
function PvMovel({ aba }: { aba: string }) {
  const [a, setA] = useState(aba === "nova" ? "cliente" : "clientes");
  const { abrirDetalhe, R, st } = useApp() as any;
  if (aba === "nova") return <div className="mv-pv">
    <div className="mv-seg">{([["cliente", "👤 Do cliente"], ["montador", "🔧 Do montador"]] as [string, string][]).map(([k, l]) => <button key={k} className={a === k ? "on" : ""} onClick={() => setA(k)}>{l}</button>)}</div>
    <Nova key={a} escopo="pv" pvFixo={a as any} pronto={(id: string) => abrirDetalhe(id)} />
  </div>;
  const pvd = (c: any) => c.posvenda || {};
  const ab = st.chamados.filter((c: any) => c.tipo === "posvenda" && R.podeVer(c) && c.status !== "concluida" && pvd(c).origem !== "montador");
  const peso = (c: any) => pvd(c).paradoObra ? 0 : pvPrazo(c) === "vencido" ? 1 : pvPrazo(c) === "hoje" ? 2 : pvd(c).prazo ? 3 : 4;
  const urg = ab.slice().sort((x: any, y: any) => peso(x) - peso(y) || +new Date(pvd(x).prazo || x.criadoEm) - +new Date(pvd(y).prazo || y.criadoEm))[0];
  const hj = ab.filter((c: any) => pvPrazo(c) === "hoje").length, venc = ab.filter((c: any) => pvPrazo(c) === "vencido").length;
  return <div className="mv-pv">
    <Saudacao resumo={hj || venc ? [hj && plural(hj, "prazo para hoje", "prazos para hoje"), venc && plural(venc, "vencido", "vencidos")].filter(Boolean).join(", ") + "." : "Nenhum prazo estourado."} />
    {urg && <Heroi des="armario" tom={peso(urg) < 2 ? "verm" : undefined} on={() => abrirDetalhe(urg.id)} rot={["Montador parado na obra", "Prazo vencido", "Vence hoje", "Próximo prazo", "Sem prazo definido"][peso(urg)]} t={urg.cliente} s={[pvd(urg).pecaAfetada || urg.produto, pvd(urg).prazo ? "até " + fmtDateTime(pvd(urg).prazo) : ""].filter(Boolean).join(" · ")}><button type="button" className="pc-b" onClick={() => abrirDetalhe(urg.id)}>🔧 Resolver agora</button></Heroi>}
    <Numeros itens={[{ n: ab.length, l: "em aberto", ic: "📋" }, { n: hj, l: "vencem hoje", ic: "🕒", tom: "ouro" }, { n: venc, l: "vencidos", ic: "⚠️", tom: "verm" }]} />
    <div className="mv-seg">{([["clientes", "Clientes"], ["encaminhadas", "Encaminhadas"], ["numeros", "Números"]] as [string, string][]).map(([k, l]) => <button key={k} className={a === k ? "on" : ""} onClick={() => setA(k)}>{l}</button>)}</div>
    <PosVenda key={a} aba={a} semNovo />
  </div>;
}

const primeiro = (n: string) => (n || "").replace(/^(Consultora?|Vendedora?)\s+—\s+/, "").split(" ")[0];
const hora = (v: any) => { const s = String(v || ""); return s.length > 10 ? s.slice(11, 16) : ""; };
const dia = (v: any) => String(v || "").slice(0, 10);
const diaCurto = (v: any) => { const d = dia(v); if (!d) return "sem data"; if (d === hojeISO()) return "hoje"; const a = new Date(); a.setDate(a.getDate() + 1); if (d === isoLocal(a)) return "amanhã"; return fmtDate(d).slice(0, 5); };

export default function AppMovel({ perfil, completa }: { perfil: Perfil; completa: () => void }) {
  const { R, detalheId, modal } = useApp() as any;
  // gerente de anúncios e distribuição (permissão "anuncios", ex.: Lucas Santana): não agenda cliente nem aprova o time
  const gerAnuncios = R.mySetores().includes("anuncios") && !R.ehGestao() && !R.ehProprietario();
  const abas: [string, string, string][] = perfil === "montador" ? [["magenda", "Agenda", "📅"], ["mpainel", "Painel", "📊"], ["mfin", "Financeiro", "💰"], ["mhist", "Histórico", "🧾"], ["massist", "Assist.", "🛠"], ["msup", "Conversas", "💬"], ["eu", "Eu", "👤"]]
    : perfil === "marketing" ? [["hoje", "Hoje", "☀"], ["chat", "Chat", "💬"], ["clientes", "Clientes", "👥"], ["novo", "Registrar", "＋"], ["ganhos", "Meu mês", "💰"], ["eu", "Eu", "👤"]]
    : perfil === "dono" ? [["resumo", "Ver tudo", "📈"], ["painel", "Resumo", "📊"], ["status", "Status", "🚦"], ...(R.veAnuncios() ? [["anuncios", "Anúncios", "📣"]] as [string, string, string][] : []), ["atend_vend", "Vendedores", "👔"], ["loja", "Agenda", "📅"], ["eu", "Conta", "🔑"]]
    : perfil === "gerente" ? [...(R.temPresenca() ? [["porta", "Novo cliente", "＋"], ["presenca", "Presença", "✅"]] as [string, string, string][] : []), ["hoje", "Hoje", "☀"], ["loja", "Agenda", "🏬"], ["chamar", "Chamar", "📣"], ["chamado", "Chamado", "＋"], ["clientes", "Clientes", "🔎"], ["eu", "Mais", "☰"]]
    : perfil === "juridico" ? [...(R.temPresenca() ? [["presenca", "Presença", "✅"], ["porta", "Novo cliente", "＋"]] as [string, string, string][] : []), ["jur", "Jurídico", "⚖"], ...((R.me() as any)?.editaAgenda ? [["loja", "Agenda", "🏬"], ["distribuir", "Vendedor", "🔀"]] as [string, string, string][] : []), ["eu", "Mais", "☰"]]
    : perfil === "posvenda" ? [...(R.temPresenca() ? [["presenca", "Presença", "✅"], ["porta", "Novo cliente", "＋"]] as [string, string, string][] : []), ["pv", "Projetados", "✚"], ["suporte", "Suporte", "🛟"], ["pvnova", "Nova", "＋"], ["eu", "Mais", "☰"]]
    : perfil === "produtos" ? [["produto", "Produto", "🏷"], ["eu", "Mais", "☰"]]
    : perfil === "medidor" ? [["hoje", "Hoje", "☀"], ["medidas", "Medidas", "📐"], ["painel", "Painel", "📊"], ["fin", "Financeiro", "💰"], ["eu", "Eu", "👤"]]
    : perfil === "consultor" ? [["hoje", "Hoje", "☀"], ["clientes", "Clientes", "👥"], ["novo", "Novo", "＋"], ["cagenda", "Agenda", "📅"], ["loja", "Loja", "🏬"], ["painel", "Painel", "📊"], ["fin", "Financeiro", "💰"], ["eu", "Eu", "👤"]]
    : perfil === "vendedor" ? [["hoje", "Hoje", "☀"], ["urgente", "Urgente", "🚨"], ["clientes", "Clientes", "👥"], ["loja", "Loja", "🏬"], ["painel", "Painel", "📊"], ["eu", "Eu", "👤"]]
    : !R.ehGestao() && R.mySetores().includes("marketing_supervisao") ? [["resumo", R.ehGestao() ? "Hoje" : "Painel", R.ehGestao() ? "☀" : "📊"], ["chat", "Chat", "💬"], ["distribuir", "Distribuir", "🔀"], ...(gerAnuncios ? [] : [["time", "Time", "🎯"]] as [string, string, string][]), ["equipe", "Equipe", "👥"], ...(R.veAnuncios() ? [["anuncios", "Anúncios", "📣"]] as [string, string, string][] : []), ["loja", "Loja", "🏬"], ["eu", "Mais", "☰"]]
    : podeDistribuir(R) ? [["resumo", R.ehGestao() ? "Hoje" : "Painel", R.ehGestao() ? "☀" : "📊"], ["distribuir", "Distribuir", "🔀"], ["equipe", "Equipe", "👥"], R.ehGestao() ? ["acao", "Aprovar", "✓"] : ["acao", "Ação", "⚑"], ...(R.veAnuncios() ? [["anuncios", "Anúncios", "📣"]] as [string, string, string][] : []), ["loja", "Loja", "🏬"], ["eu", "Mais", "☰"]]
    : [["resumo", R.ehGestao() ? "Hoje" : "Painel", R.ehGestao() ? "☀" : "📊"], ["equipe", "Equipe", "👥"], R.ehGestao() ? ["acao", "Aprovar", "✓"] : ["acao", "Ação", "⚑"], ["eu", "Mais", "☰"]];
  // 📊 Painel controle geral (Bruno, Washington): primeira aba no celular
  if (R.temAcesso("painel_geral") && !abas.some(x => x[0] === "geral")) abas.splice(perfil === "gestor" ? 1 : 0, 0, ["geral", "Geral", "📊"]);
  // dono: o Painel controle geral substitui o "Resumo" (Painel do dono), que ficava repetido
  if (perfil === "dono" && R.temAcesso("painel_geral")) { for (const k of ["painel", "resumo"]) { const i = abas.findIndex(x => x[0] === k); if (i >= 0) abas.splice(i, 1); } } // e o "Ver tudo"
  // 📍 Clientes visitados: quem acompanha pela agenda offline (donos e Gestão) acha o cliente visitado
  // pelo nome ou pelo telefone direto no celular. O gerente tem o mesmo dentro da aba "Clientes".
  if ((perfil === "dono" || perfil === "gestor") && !abas.some(x => x[0] === "visitados")) abas.splice(Math.max(0, abas.length - 1), 0, ["visitados", "Visitados", "📍"]);
  if (perfil === "gestor" && R.mySetores().includes("gestao") && !abas.some(x => x[0] === "suporte")) abas.splice(Math.max(0, abas.length - 1), 0, ["suporte", "Suporte", "🛟"]);
  // 🏷 Consulta de produto (teste, só o Bruno): aba antes da última
  if (R.podeConsultaProduto() && !abas.some(x => x[0] === "produto")) abas.splice(Math.max(0, abas.length - 1), 0, ["produto", "Produto", "🏷"]);
  // 📣 perfil "só anúncios" (ex.: Lucas Santana): só a aba dos anúncios e o "Eu"
  if (R.oculto("so_anuncios")) { abas.length = 0; abas.push(["anuncios", "Anúncios", "📣"], ["eu", "Eu", "👤"]); }
  const [aba, setAba] = useState(abas[0][0]);
  const [fCli, setFCli] = useState(""); // filtro com que a aba Clientes abre (vindo dos quadros do "Hoje")
  const [menuAb, setMenuAb] = useState(false);
  const [nPorta, setNPorta] = useState(0); // tocar de novo em "＋ Porta" reabre o formulário
  const [aberto, setAberto] = useState<string | null>(null);
  // 29/12: o Android fechou o app no meio do checklist de conclusão? volta direto para a O.S.
  const [osAberta, setOsAberta] = useState<number | null>(() => { try { const v = localStorage.getItem("a360-conc-aberto"); return v ? Number(v) : null; } catch { return null; } });
  const u = R.me();
  const gereMkt = R.ehGestao() || R.mySetores().includes("marketing_supervisao");
  const { abrirDetalhe } = useApp() as any;
  const podeRegistrar = !gerAnuncios && (perfil === "marketing" || perfil === "consultor" || (perfil === "gestor" && (R.ehGestao() || R.temMarketing())));
  const papel = perfil === "montador" ? "Montador" : perfil === "produtos" ? "TI · Produtos" : perfil === "juridico" ? "Jurídico" : perfil === "posvenda" ? "Pós-venda projetados" : perfil === "dono" ? "Proprietário" : perfil === "gerente" ? "Gerente" : perfil === "marketing" ? "Marketing" : perfil === "medidor" ? "Medidas" : perfil === "consultor" ? "Consultor" : perfil === "vendedor" ? "Vendedor" : R.ehGestao() ? "Gestão" : R.temMarketing() ? "Marketing" : R.mySetores().includes("suporte_consultores") ? "Suporte" : "Supervisão";
  // montagens, adicionais e fretes esperando: contados pela tela "Hoje"/"Aprovar"
  const [nFora, setNFora] = useState(0);
  useEffect(() => { const f = (e: any) => setNFora(Number(e.detail) || 0); window.addEventListener("filas-fora", f); return () => window.removeEventListener("filas-fora", f); }, []);
  const nSup = useSuporteN();
  const [nChat, setNChat] = useState(0);
  useEffect(() => { const f = (e: any) => setNChat(Number(e.detail) || 0); window.addEventListener("a360-chat-n", f); return () => window.removeEventListener("a360-chat-n", f); }, []);
  const urg = perfil === "vendedor" ? pendUrgentes(R) : 0;
  const apv = perfil === "gestor" && R.ehGestao() ? R.pendenciasGestao().total - R.pendenciasGestao().promissorias.length + (R.state.reembolsos || []).filter((r: any) => r.status === "pendente").length + nFora : perfil === "gestor" ? nFora : 0;
  const pend = perfil === "vendedor" ? R.state.chamados.filter((c: any) => c.atendenteId === R.currentUserId && (R.parecerCobrado(c) || R.semParecer(c))).length : 0;
  // barra de baixo: no máximo 5 posições, com a ação principal no meio; o que não couber fica no Menu
  const CENTRO: Partial<Record<Perfil, string[]>> = { consultor: ["novo"], marketing: ["novo"], vendedor: ["produto", "urgente"], gerente: ["chamar"], posvenda: ["pvnova"], gestor: ["acao", "distribuir"], montador: ["magenda"], medidor: ["medidas"], dono: ["status"], juridico: ["jur"] };
  const ORDEM: Partial<Record<Perfil, string[]>> = { consultor: ["hoje", "clientes", "cagenda", "painel"], vendedor: ["hoje", "clientes", "loja", "painel"], marketing: ["hoje", "chat", "clientes", "ganhos"], montador: ["mpainel", "msup", "mfin", "massist", "mhist"], gerente: ["hoje", "loja", "clientes"], dono: ["geral", "loja", "resumo", "atend_vend", "anuncios"], gestor: ["resumo", "geral", "equipe", "loja"], medidor: ["hoje", "painel", "fin", "eu"] };
  const centro = abas.length >= 4 ? (CENTRO[perfil] || []).find(k => abas.some(x => x[0] === k)) || "" : "";
  const lados = [...(ORDEM[perfil] || []).map(k => abas.find(x => x[0] === k)).filter(Boolean) as [string, string, string][], ...abas.filter(x => !(ORDEM[perfil] || []).includes(x[0]))].filter(x => x[0] !== centro);
  const cabem = (abas.length <= 5 ? 5 : 4) - (centro ? 1 : 0);
  const barra = lados.slice(0, cabem);
  if (centro) barra.splice(Math.min(2, barra.length), 0, abas.find(x => x[0] === centro)!);
  const resto = lados.slice(cabem);
  const avisos = (k: string) => k === "clientes" ? pend : k === "urgente" ? urg : k === "acao" ? apv : k === "suporte" ? nSup : k === "msup" ? nSup + nChat : 0;
  const botao = ([k, l, ic]: [string, string, string], meio = false) => <button key={k} className={(aba === k ? "on" : "") + (meio ? " centro" : "")} onClick={() => { setMenuAb(false); setAba(k); window.scrollTo(0, 0); if (k === "porta") setNPorta(n => n + 1); }}><span className="ic">{ic}</span>{l}{avisos(k) > 0 && <i className="mv-dot">{avisos(k)}</i>}</button>;
  return (
    <div className="mv">
      <header className="mv-top">
        <img src="/logo.png" alt="" className="mv-logo" />
        <div className="mv-tit"><b>{["hoje", "resumo", "magenda", "pv", "jur", "geral"].includes(aba) ? "Aliança Móveis" : (abas.find(x => x[0] === aba) || ["", "Aliança Móveis"])[1]}</b><span>{papel}</span></div>
        <BotaoAssistente movel />
        <ChatMovel />
        <SinoAvisos claro />
        {abas.some(x => x[0] === "eu") && <button className="mv-eu-atalho" aria-label="Minha conta"
          title="Minha conta · alterar senha" onClick={() => { setMenuAb(false); setAba("eu"); window.scrollTo(0, 0); }}>
          {(R.me()?.nome || "?").replace(/^.*—\s*/, "").slice(0, 1).toUpperCase()}</button>}
      </header>
      <Simulando />
      <div style={{ padding: "12px 16px 0", display: "flow-root" }} className="mv-alerta-ck"><AlertaMedidaCk /></div>
      <main className="mv-corpo" key={aba}>
        {perfil === "montador" ? <PedirNotif /> : aba === abas[0][0] && <ConviteNotif irEu={() => setAba("eu")} />}
        {perfil === "montador" && aba === "magenda" && <MontAgenda abrir={setOsAberta} />}
        {perfil === "montador" && aba === "mpainel" && <MontPainel ir={setAba} />}
        {perfil === "montador" && aba === "mfin" && <MontFinanceiro />}
        {perfil === "montador" && aba === "mhist" && <MontHistorico abrir={setOsAberta} />}
        {perfil === "montador" && aba === "massist" && <MontAssistencias abrir={setOsAberta} />}
        {/* a tela "Hoje" do gerente já traz o botão dentro dela; aqui vale para quando o app abre em outra (Novo cliente, Resumo) */}
        {aba === abas[0][0] && aba !== "hoje" && gerenteAbreChamado(R) && <BotaoChamado abrir={() => setAba("chamado")} />}
        {perfil === "consultor" && aba === "hoje" && <ConsHoje abrir={setAberto} ir={setAba} irFiltro={(k: string) => { setFCli(k); setAba("clientes"); }} />}
        {perfil === "consultor" && aba === "clientes" && <ConsClientes abrir={setAberto} inicio={fCli} />}
        {perfil === "dono" && aba === "painel" && <PainelDono />}
        {aba === "atend_vend" && <AgendaVendedores movel />}
        {aba === "produto" && <ConsultaProduto movel />}
        {aba === "status" && <StatusGeral abrir={setAberto} />}
        {aba === "geral" && <div className="mv-anun pg-movel"><PainelGeral movel /></div>}
        {aba === "presenca" && <div className="mv-anun"><div className="mv-sec">✅ Confirmação de presença</div><Presenca movel /></div>}
        {aba === "porta" && <div className="mv-anun"><div className="mv-sec">🚪 Novo cliente porta</div><Presenca movel novoPorta key={"porta" + nPorta} /></div>}
        {aba === "anuncios" && <AnunciosMovel />}
        {perfil === "dono" && aba === "resumo" && <GestResumo ir={k => abas.some(x => x[0] === k) && setAba(k)} />}
        {perfil === "gerente" && aba === "hoje" && <GerHoje ir={setAba} />}
        {perfil === "gerente" && aba === "chamar" && <GerChamar />}
        {perfil === "gerente" && aba === "clientes" && <GerCliAbas />}
        {aba === "visitados" && <ClientesVisitados movel />}
        {aba === "chamado" && <div className="mv-nova">{perfil !== "gerente" && <button className="mv-voltar" onClick={() => setAba(abas[0][0])}>‹ Voltar</button>}<div className="mv-sec">Abrir solicitação no call center</div><Nova escopo="cc" pronto={id => { setAba(perfil === "gerente" ? "hoje" : abas[0][0]); abrirDetalhe(id); }} /></div>}
        {perfil === "medidor" && aba === "hoje" && <MedHoje abrir={setAberto} ir={setAba} Atalhos={Atalhos} />}
        {perfil === "medidor" && aba === "medidas" && <MedLista abrir={setAberto} />}
        {perfil === "vendedor" && aba === "hoje" && <VendHoje abrir={setAberto} ir={setAba} />}
        {perfil === "vendedor" && aba === "clientes" && <VendClientes abrir={setAberto} />}
        {perfil === "vendedor" && aba === "urgente" && <VendUrgentes />}
        {aba === "chat" && <LeadChatMovel />}
        {perfil === "marketing" && aba === "hoje" && <MktHoje ir={setAba} abrir={abrirDetalhe} />}
        {perfil === "marketing" && aba === "clientes" && <MktClientes abrir={abrirDetalhe} />}
        {perfil === "marketing" && aba === "ganhos" && <MktGanhos abrir={abrirDetalhe} />}
        {podeRegistrar && aba === "novo" && <>{perfil === "gestor" && <button className="mv-voltar" onClick={() => setAba("resumo")}>‹ Voltar</button>}<MktNovo pronto={id => { if (perfil === "consultor") { setAba("clientes"); setAberto(id); return; } setAba(perfil === "marketing" ? "clientes" : "resumo"); abrirDetalhe(id); }} /></>}
        {(perfil === "consultor" || perfil === "vendedor" || perfil === "medidor") && aba === "painel" && <Painel perfil={perfil} abrir={setAberto} />}
        {(perfil === "consultor" || perfil === "medidor") && aba === "fin" && <div className="mv-fin"><Financeiro /></div>}
        {perfil === "gestor" && aba === "resumo" && <GestResumo ir={k => abas.some(x => x[0] === k) && setAba(k)} />}
        {perfil === "gestor" && aba === "equipe" && <GestEquipe irTime={gereMkt ? () => setAba("time") : undefined} irVend={podeGerirVendedores(R) ? () => setAba("vendedores") : undefined} />}
        {perfil === "gestor" && aba === "time" && <GestTime voltar={!abas.some(x => x[0] === "time") ? () => setAba("equipe") : undefined} />}
        {perfil === "gestor" && aba === "acao" && <GestAcao />}
        {perfil === "gestor" && aba === "distribuir" && <Distribuir />}
        {perfil === "gerente" && aba === "distribuir" && <><button className="mv-voltar" onClick={() => setAba("hoje")}>‹ Voltar</button><Distribuir soVend /></>}
        {perfil === "juridico" && aba === "distribuir" && <Distribuir soVend />}
        {aba === "vendedores" && <><button className="mv-voltar" onClick={() => setAba(abas[0][0])}>‹ Voltar</button><ControleVendedores movel /></>}
        {perfil === "juridico" && aba === "jur" && <JurMovel />}
        {aba === "cagenda" && <AgendaConsultores movel />}
        {perfil === "montador" && aba === "msup" && <ConversasMontador />}
        {aba === "suporte" && <SuporteAba />}
        {perfil === "posvenda" && aba === "pv" && <PvMovel aba="lista" />}
        {perfil === "posvenda" && aba === "pvnova" && <PvMovel aba="nova" />}
        {aba === "loja" && <div className="mv-agenda">{perfil === "marketing" && <button className="mv-voltar" onClick={() => setAba("hoje")}>‹ Voltar</button>}{perfil === "dono" ? <AgendaDono movel /> : <Agenda />}</div>}
        {aba === "eu" && <Eu perfil={perfil} completa={completa} irTime={gereMkt && !abas.some(x => x[0] === "time") ? () => setAba("time") : undefined} irVend={perfil === "gerente" && podeGerirVendedores(R) ? () => setAba("vendedores") : undefined} />}
        {aba === abas[0][0] && !["produtos", "vendedor", "gerente"].includes(perfil) && R.podeConsultaProduto() && <button type="button" className="mv-btn-produto" onClick={() => setAba("produto")}><span>🏷</span><b>Consultar produto</b><small>ler o código de barras da etiqueta · estoque e preço</small></button>}
      </main>
      {perfil === "gestor" && podeRegistrar && aba === "resumo" && <button className="mv-fab" onClick={() => setAba("novo")}>＋ Cliente</button>}
      <nav className="mv-tabs">
        {barra.map(x => botao(x, x[0] === centro))}
        {resto.length > 0 && <button className={menuAb || resto.some(x => x[0] === aba) ? "on" : ""} aria-expanded={menuAb} onClick={() => setMenuAb(v => !v)}><span className="ic">☰</span>Menu{resto.some(x => avisos(x[0]) > 0) && <i className="mv-dot">{resto.reduce((t, x) => t + avisos(x[0]), 0)}</i>}</button>}
      </nav>
      {menuAb && <div className="mv-menu" onClick={() => setMenuAb(false)}><div role="dialog" aria-label="Menu" onClick={e => e.stopPropagation()}><h3>Menu<button aria-label="Fechar" onClick={() => setMenuAb(false)}>✕</button></h3><div className="mv-menu-g">{[...barra, ...resto].map(x => botao(x))}</div></div></div>}
      {aberto && <Folha id={aberto} fechar={() => setAberto(null)} perfil={perfil} />}
      {osAberta !== null && <FichaMontador os={osAberta} fechar={() => setOsAberta(null)} mudou={() => window.dispatchEvent(new Event("mt-execucao"))} />}
      {detalheId && <Detalhe id={detalheId} />}
      {modal}
    </div>
  );
}

// ---------- blocos comuns ----------
function Cartao({ c, abrir, linha, destaque }: any) {
  const { R } = useApp() as any;
  const sc = R.statusClienteDe(c);
  const ctt = contatoFeito(c, R.currentUserId);
  // cor do cartão = mesma da agenda (status real do cliente)
  const cc = corCliente(R, c, R.currentUserId); const cor = cc.k === "dir" ? "" : cc.k;
  return (
    <button className={"mv-card" + (destaque ? " dest" : "") + (cor ? " cor-" + cor : "")} onClick={() => abrir(c.id)}>
      <div className="mv-card-h"><b>{linha?.hora || ""}</b><small>{linha?.dia || ""}</small></div>
      <div className="mv-card-c"><div className="nm">{c.tipo === "visita_consultor" && c.consultorId === R.currentUserId ? <><SeloTipo tipo="pre" />{" "}</> : null}{c.cliente}{R.semAnexo(c) ? " ⚠️" : ""} <SeloLitoral c={c} /></div><div className="sb">{linha?.sub || c.produto || "—"}</div>{c.venda && c.venda.numero ? <SeloVenda c={c} curto /> : null}</div>
      <div className="mv-card-d"><span className={"sc sc-" + sc}>{STATUS_CLIENTE[sc] || "—"}</span>{cor ? <span className="mv-cor" style={{ background: cc.cor, color: cor === "ctt" ? "#3a2a00" : "#fff" }}>{cc.txt}</span> : null}{cor === "loja" && <SeloVinda c={c} />}</div>
    </button>
  );
}
const Vazio = ({ t }: { t: string }) => <div className="mv-vazio">{t}</div>;
/** clientes que o consultor pode tentar resgatar (continuam na lista dele até irem para outro consultor) */

/** já falou com o cliente? consultor: "Contato realizado"; vendedor: "Já estou em contato" */
const contatoFeito = (c: any, eu: string) => { const t = c.tratativa || {}; return c.consultorId === eu ? !!t.contatoIniciado : c.atendenteId === eu ? !!t.emContato : false; };

// ---------- consultor ----------
function consDados(R: any, st: any) {
  const eu = R.currentUserId, hoje = hojeISO();
  const meus = st.chamados.filter((c: any) => R.domMarketing(c) && c.consultorId === eu);
  // Cliente parado não é visita a fazer. Quem foi posto em standby, está em obras, cancelou ou
  // disse que não vai comprar continua sendo do consultor, mas sai do fluxo do dia — senão ele
  // fica ocupando a "próxima visita" e escondendo o cliente que realmente vem agora.
  const aFazer = meus.filter((c: any) => c.setorDestino === "consultor_externo" && !(c.tratativa && c.tratativa.realizada)
    && !PARADOS.includes(R.statusClienteDe(c))).sort((a: any, b: any) => String(a.dataVisita || "9").localeCompare(String(b.dataVisita || "9")));
  // ficam aqui, a um toque, para retomar quando o cliente voltar a andar
  const emEspera = meus.filter((c: any) => c.setorDestino === "consultor_externo" && !c.venda
    && ["standby", "em_obras"].includes(R.statusClienteDe(c)))
    .sort((a: any, b: any) => String(a.dataVisita || "9").localeCompare(String(b.dataVisita || "9")));
  const faltaLoja = meus.filter((c: any) => c.setorDestino === "consultor_externo" && c.tratativa && c.tratativa.realizada && !c.dataLoja && !c.venda && !["vendido", "vendido_entrada", "vendido_promissoria", "vendido_revisao", "nao_vai_comprar", "visita_cancelada"].includes(R.statusClienteDe(c)));
  const deHoje = aFazer.filter((c: any) => dia(c.dataVisita) === hoje);
  // atrasada: a data da visita passou e não foi realizada (cliente em espera/obra ou que cancelou não conta)
  const atrasadas = aFazer.filter((c: any) => c.dataVisita && dia(c.dataVisita) < hoje);
  const semAnexo = meus.filter((c: any) => R.semAnexo(c));
  const naLoja = meus.filter((c: any) => c.dataLoja && dia(c.dataLoja) >= hoje && !c.venda).sort((a: any, b: any) => String(a.dataLoja).localeCompare(String(b.dataLoja)));
  // cancelaram a visita (últimos 60 dias): dá para reabilitar e marcar nova data
  const lim = new Date(Date.now() - 60 * 86400000).toISOString();
  const cancelados = meus.filter((c: any) => R.statusClienteDe(c) === "visita_cancelada" && String((c.tratativa || {}).cancelouEm || (c.tratativa || {}).situacaoEm || c.atualizadoEm || "") >= lim)
    .sort((a: any, b: any) => String((b.tratativa || {}).cancelouEm || "").localeCompare(String((a.tratativa || {}).cancelouEm || "")));
  return { meus, aFazer, emEspera, faltaLoja, deHoje, atrasadas, semAnexo, naLoja, cancelados };
}
function ConsHoje({ abrir, ir, irFiltro }: any) {
  const { R, st } = useApp() as any;
  const d = consDados(R, st);
  const md = medDados(R);
  const prox = d.atrasadas[0] || d.deHoje[0] || d.aFazer[0];
  // "Mais hoje": visitas e medidas do dia juntas, na ordem do relógio
  const maisHoje = [...d.deHoje.filter((c: any) => c !== prox), ...md.hoje].sort(porDataCampo);
  const naLista = new Set(maisHoje.map((c: any) => c.id));
  const atrasos = d.atrasadas.length + md.atrasadas.length;
  const nHoje = d.deHoje.length + md.hoje.length, h1 = [...d.deHoje, ...md.hoje].sort(porDataCampo)[0];
  return <>
    <Saudacao resumo={nHoje ? plural(nHoje, "visita hoje", "visitas hoje") + (hora(dataCampo(h1)) ? ". A primeira é às " + hora(dataCampo(h1)) + "." : ".") : "Nenhuma visita marcada para hoje."} />
    <Numeros itens={[{ n: nHoje, l: "visitas hoje", ic: "📍", on: () => irFiltro("rota") }, { n: d.faltaLoja.length, l: "falta agendar loja", ic: "🏬", tom: "ouro", on: () => irFiltro("loja") }, { n: d.semAnexo.length, l: "sem foto ou anexo", ic: "🖼", tom: "verm", on: () => irFiltro("anexo") }]} />
    {prox ? <Heroi des="rota" on={() => abrir(prox.id)} rot={(d.atrasadas.includes(prox) ? "Visita atrasada" : "Próxima visita") + " · " + diaCurto(prox.dataVisita) + " " + hora(prox.dataVisita)} t={prox.cliente} s={<>{prox.produto ? <>{prox.produto}<br /></> : null}{prox.endereco || "sem endereço"}</>}>
      <Atalhos c={prox} />
    </Heroi> : <Vazio t="Nenhuma visita a fazer. 👍" />}
    {atrasos > (d.atrasadas.includes(prox) ? 1 : 0) && <Aviso tom="verm" ic="⏰" t={plural(atrasos, "visita passou da data", "visitas passaram da data")} s="Marque como feita ou combine um novo dia." on={() => irFiltro("atrasados")} />}
    <QuadroTipos t={porTipo(st, d.aFazer, md.aFazer)} titulo="Visitas a fazer" verTodas={() => irFiltro("fazer")}
      on={k => irFiltro(k === "pre" ? "pre" : k === "pos" ? "pos" : "conf")} />
    {maisHoje.length > 0 && <><Sec t="Mais hoje" n={maisHoje.length} ver="Ver a rota" on={() => irFiltro("rota")} />
      {maisHoje.map((c: any) => c.tipo === "medidas" ? <CartaoMedida key={c.id} c={c} abrir={abrir} /> : <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataVisita), dia: "hoje", sub: c.endereco }} />)}</>}
    {d.faltaLoja.length > 0 && <><Sec t="Visita feita, falta agendar a loja" n={d.faltaLoja.length} on={d.faltaLoja.length > 6 ? () => irFiltro("loja") : undefined} />
      {d.faltaLoja.slice(0, 6).map((c: any) => <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataVisita), dia: diaCurto(c.dataVisita), sub: "Toque para agendar a vinda à loja" }} destaque />)}</>}
    {(["confirmacao", "pos"] as const).map(k => { const l = md.aFazer.filter((c: any) => tipoMedida(c, st) === k && !naLista.has(c.id)); const x = TIPO_CLIENTE[k]; return l.length > 0 && <div key={k}>
      <Sec t={k === "pos" ? "Medidas pós-venda" : "Confirmações de medida"} n={l.length} on={l.length > 6 ? () => irFiltro(k === "pos" ? "pos" : "conf") : undefined} />
      <div className="pc-nota">{x.s}{k === "pos" && R.cfg().pagamentoVisita ? " · R$ " + R.cfg().pagamentoVisita + " cada" : ""}</div>
      {l.slice(0, 6).map((c: any) => <CartaoMedida key={c.id} c={c} abrir={abrir} />)}</div>; })}
    {d.cancelados.length > 0 && <><Sec t="Cancelaram a visita" n={d.cancelados.length} /><div className="pc-nota">Toque para reabilitar com nova data.</div>
      {d.cancelados.slice(0, 8).map((c: any) => <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: "", dia: c.tratativa?.cancelouEm ? diaCurto(c.tratativa.cancelouEm) : "", sub: "♻️ Reabilitar e marcar nova visita" + (c.tratativa?.situacaoObs ? " · " + c.tratativa.situacaoObs : "") }} />)}</>}
  </>;
}
/** os dois botões do cartão verde: abrir a rota e ligar (os outros contatos ficam na ficha) */
export function Atalhos({ c }: any) {
  const { R } = useApp() as any;
  const t: any = c.tratativa || {};
  const n = telefonesDe([c.telefone, c.telefone2, t.medida?.telefone2, t.checklist?.telefone2].filter(Boolean).join(" / "))[0];
  const maps = R.mapsLink(c), waze = R.wazeLink(c), wa = n ? R.waLinkCliente(c, n) : "";
  return <>{maps && <a className="pc-b" href={maps} target="_blank" rel="noopener">🗺 Abrir rota</a>}{n && <a className="pc-b v" href={"tel:" + n.replace(/\D/g, "")}>📞 Ligar</a>}
    {wa && <a className="pc-b v" href={wa} target="_blank" rel="noopener">💬 WhatsApp</a>}{waze && <a className="pc-b v" href={waze} target="_blank" rel="noopener">🚗 Waze</a>}</>;
}
// busca por nome, telefone, produto, endereço ou nº do chamado
const busca = (l: any[], q: string) => { const t = q.trim().toLowerCase(); if (!t) return l; const dg = t.replace(/\D/g, "");
  return l.filter((c: any) => (c.cliente + " " + (c.produto || "") + " " + (c.endereco || "") + " " + c.id + " " + numsVenda(c)).toLowerCase().includes(t) || (dg.length >= 3 && String(c.telefone || "").replace(/\D/g, "").includes(dg))); };
const Busca = ({ q, setQ }: any) => <input className="mv-busca" type="search" placeholder="🔎 Buscar cliente, telefone, produto…" value={q} onChange={e => setQ(e.target.value)} />;
/** a data que importa em cada cliente de campo: visita (pré-venda) ou medida (pós-venda) */
/** cliente que existe mas não é para visitar agora — sai do fluxo do dia do consultor */
const PARADOS = ["standby", "em_obras", "visita_cancelada", "nao_vai_comprar"];
const dataCampo = (c: any) => c.tipo === "medidas" ? c.dataMedida : c.dataVisita;
const porDataCampo = (a: any, b: any) => String(dataCampo(a) || "9").localeCompare(String(dataCampo(b) || "9"));
function ConsClientes({ abrir, inicio }: any) {
  const { R, st } = useApp() as any;
  const d = consDados(R, st);
  const [f, setF] = useState<"fazer" | "pre" | "pos" | "conf" | "loja" | "anexo" | "resultado" | "vendidos" | "cancel" | "todas" | "medidas" | "resgatar" | "lojaag" | "rota" | "atrasados" | "espera">(inicio || "fazer");
  const [dDe, setDDe] = useState(""); const [dAte, setDAte] = useState("");
  const md = medDados(R);
  const [q, setQ] = useState("");
  const [ctF, setCtF] = useState<"" | "com" | "sem">("");
  const [per, setPer] = usePeriodo(true);
  const np = (c: any) => noPeriodo(per, c);
  const res = d.meus.filter((c: any) => np(c)).filter((c: any) => c.venda || (c.tratativa && c.tratativa.parecerEm) || R.statusClienteDe(c) === "nao_compareceu").sort((a: any, b: any) => String(b.dataLoja || "").localeCompare(String(a.dataLoja || "")));
  const tudo = d.meus.slice().sort((a: any, b: any) => +new Date(b.criadoEm) - +new Date(a.criadoEm));
  const todas = tudo.filter(np);
  const vendidos = todas.filter((c: any) => vendaContaVolume(c.venda)), cancel = todas.filter(temCancelamento);
  const resgatar = tudo.filter((c: any) => RESGATAR.includes(R.statusClienteDe(c)) && !c.venda);
  const comPeriodo = ["resultado", "vendidos", "cancel"].includes(f);
  const eu = R.currentUserId;
  const nCom = d.aFazer.filter((c: any) => contatoFeito(c, eu)).length;
  const aFazerF = ctF === "com" ? d.aFazer.filter((c: any) => contatoFeito(c, eu)) : ctF === "sem" ? d.aFazer.filter((c: any) => !contatoFeito(c, eu)) : d.aFazer;
  // visitas a fazer = pré-venda (visita de venda) + pós-venda (medidas), na mesma conta e na mesma lista
  const T = porTipo(st, d.aFazer, md.aFazer);
  const campo = [...d.aFazer, ...md.aFazer].sort(porDataCampo);
  const atrasados = [...d.atrasadas, ...md.atrasadas].sort(porDataCampo);
  const deCampo = ["fazer", "pre", "pos", "conf", "atrasados", "rota"].includes(f);
  // filtro por data: visita/medida (campo), loja (abas da loja) ou a data mais relevante do cliente
  const dataRef = (c: any) => String((["lojaag", "loja"].includes(f) ? c.dataLoja : deCampo ? dataCampo(c) : (c.dataVisita || c.dataLoja || c.criadoEm)) || "").slice(0, 10);
  const porData = (l: any[]) => (!dDe && !dAte) || comPeriodo ? l : l.filter((c: any) => { const x = dataRef(c); return !!x && (!dDe || x >= dDe) && (!dAte || x <= dAte); });
  const lista = porData(busca(q ? tudo : f === "fazer" ? campo : f === "atrasados" ? atrasados : f === "pre" ? aFazerF : f === "pos" ? T.pos : f === "conf" ? T.confirmacao : f === "loja" ? d.faltaLoja : f === "anexo" ? d.semAnexo : f === "resultado" ? res : f === "vendidos" ? vendidos : f === "cancel" ? cancel : f === "resgatar" ? resgatar : f === "espera" ? d.emEspera : f === "lojaag" ? d.naLoja : tudo, q));
  const sub = (c: any) => f === "resultado" && !q ? ((c.tratativa && c.tratativa.parecer) || (c.venda ? "venda " + c.venda.numero : "—"))
    : c.dataLoja ? "loja " + diaCurto(c.dataLoja) + " " + hora(c.dataLoja) + (c.atendenteId ? " · vendedor " + primeiro(R.nomeUser(c.atendenteId)) : " · sem vendedor") : (c.endereco || c.produto);
  // os clientes de campo (venda e pós-venda) vêm primeiro; o resto do cadastro fica depois
  const chips: [string, string, number][] = [["fazer", "🧭 A fazer · tudo", T.total], ["atrasados", "⏰ Atrasados", atrasados.length],
    ["rota", "🗺 Rota do dia", campo.filter((c: any) => String(dataCampo(c) || "").slice(0, 10) === hojeISO()).length], ["medidas", "📐 Todas as medidas", md.todas.length],
    ["loja", "Agendar loja", d.faltaLoja.length], ["lojaag", "🏬 Na loja", d.naLoja.length], ["resgatar", "🔄 Resgatar", resgatar.length],
    ["espera", "⏸ Em espera", d.emEspera.length],
    ["todas", "📋 Todos os meus", d.meus.length], ["anexo", "Sem anexo", d.semAnexo.length], ["resultado", "Resultado", res.length],
    ["vendidos", "Vendidos", vendidos.length], ["cancel", "❌ Venda cancelada", cancel.length]];
  return <>
    <Busca q={q} setQ={setQ} />
    {!q && <QuadroTipos t={T} titulo="🧭 Visitas a fazer" nota="toque para ver só um tipo · 🟢 você vende · 🟣 e 🔵 o cliente já comprou"
      sel={f === "pre" ? "pre" : f === "pos" ? "pos" : f === "conf" ? "confirmacao" : ""}
      on={k => { const alvo = k === "pre" ? "pre" : k === "pos" ? "pos" : "conf"; setF(f === alvo ? "fazer" : alvo as any); }} />}
    {!q && <div className="mv-seg">{chips.map(([k, l, n]) =>
      <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k as any)}>{l}<i>{n}</i></button>)}</div>}
    {!q && comPeriodo && <FiltroPeriodo p={per} setP={setPer} ciclo />}
    {!q && !comPeriodo && f !== "rota" && f !== "medidas" && <FiltroData titulo={["lojaag", "loja"].includes(f) ? "Data da loja" : deCampo ? "Data da visita / medida" : "Data"} de={dDe} ate={dAte} setDe={setDDe} setAte={setDAte} />}
    {!q && f === "atrasados" && <div className="mv-resg-dica">Visitas e medidas que já passaram da data e ainda não foram marcadas como feitas. Marque a visita ou combine uma nova data com o cliente.</div>}
    {!q && f === "pre" && d.aFazer.length > 0 && <div className="mv-seg mv-seg-ctt">{([["", "Todos", d.aFazer.length], ["com", "✅ Contato feito", nCom], ["sem", "⏳ Sem contato", d.aFazer.length - nCom]] as [any, string, number][]).map(([k, l, n]) =>
      <button key={k} className={ctF === k ? "on" : ""} onClick={() => setCtF(k)}>{l}<i>{n}</i></button>)}</div>}
    {!q && f === "espera" && <div className="mv-resg-dica">Clientes em <b>standby</b> ou <b>em obras</b>. Eles continuam seus, mas saem das visitas a fazer para não atrapalhar o dia. Quando o cliente voltar a andar, abra e mude o status.</div>}
    {!q && f === "resgatar" && <div className="mv-resg-dica">Clientes que cancelaram, não vieram ou não responderam. Eles continuam com você até a supervisão passar para outro consultor — tente resgatar e atualize o status.</div>}
    {!q && f === "todas" && <div className="mv-resg-dica" style={{ background: "var(--surface-2)", borderColor: "var(--line)" }}>Todos os clientes que já foram direcionados para você, com o status atual.</div>}
    {f === "rota" && !q ? <RotaVisitas clientes={[
      ...d.meus.filter((c: any) => !c.venda && !["visita_cancelada", "loja_cancelada", "nao_vai_comprar"].includes(R.statusClienteDe(c))),
      // as medidas do checklist entram na MESMA rota: o consultor faz visita e medida no mesmo
      // dia, e vê-las em listas separadas quebrava o roteiro dele
      ...md.aFazer,
    ]} abrir={abrir} /> : f === "medidas" && !q ? <MedLista abrir={abrir} /> : lista.length ? lista.map((c: any) => c.tipo === "medidas" ? <CartaoMedida key={c.id} c={c} abrir={abrir} /> : <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataVisita), dia: diaCurto(c.dataVisita), sub: sub(c) }} />) : <Vazio t={q ? "Nenhum cliente encontrado." : "Nada aqui."} />}
  </>;
}

// ---------- vendedor ----------
function vendDados(R: any, st: any) {
  const eu = R.currentUserId, hoje = hojeISO();
  const meus = st.chamados.filter((c: any) => R.domMarketing(c) && c.atendenteId === eu);
  const abertos = meus.filter((c: any) => !c.venda && EM_ATENDIMENTO.includes(R.statusClienteDe(c)));
  const deHoje = abertos.filter((c: any) => dia(c.dataLoja) === hoje).sort((a: any, b: any) => String(a.dataLoja).localeCompare(String(b.dataLoja)));
  const proximos = abertos.filter((c: any) => c.dataLoja && dia(c.dataLoja) > hoje).sort((a: any, b: any) => String(a.dataLoja).localeCompare(String(b.dataLoja)));
  const cobrados = meus.filter((c: any) => R.parecerCobrado(c));
  const semParecer = meus.filter((c: any) => R.semParecer(c) && !cobrados.includes(c));
  const semAtual = meus.filter((c: any) => !c.venda && R.clienteCriticoInatividade(c) && !cobrados.includes(c) && !semParecer.includes(c));
  return { meus, abertos, deHoje, proximos, cobrados, semParecer, semAtual };
}
function VendHoje({ abrir, ir }: any) {
  const { R, st, executar: ex } = useApp() as any;
  const d = vendDados(R, st);
  const [f, setF] = useState<"hoje" | "prox">("hoje");
  const atd = d.deHoje.find((c: any) => R.atendendoAgora(c));
  const prox = atd || d.deHoje.find((c: any) => R.podeIniciarAtend(c)) || d.deHoje[0] || d.proximos[0];
  const ehHoje = prox && dia(prox.dataLoja) === hojeISO();
  const lista = (f === "hoje" ? d.deHoje : d.proximos).filter((c: any) => c !== prox);
  const pend = d.cobrados.length + d.semParecer.length;
  const mes = mesPeriodo(0), vendasMes = vendasDoPeriodo(d.meus, mes.de, mes.ate).length;
  const iniciar = () => { if (confirm("Iniciar o atendimento de " + prox.cliente + "?")) ex(() => A.iniciarAtendimento(prox.id), "Atendimento iniciado").then(() => abrir(prox.id)); };
  return <>
    <Saudacao resumo={(d.deHoje.length ? plural(d.deHoje.length, "cliente hoje", "clientes hoje") : "Nenhum cliente seu hoje") + (pend ? " e " + plural(pend, "parecer para dar.", "pareceres para dar.") : ".")} />
    {d.cobrados.length > 0 && <Aviso tom="verm" t={plural(d.cobrados.length, "parecer cobrado", "pareceres cobrados")} s={d.cobrados.slice(0, 2).map((c: any) => c.cliente).join(", ") + (d.cobrados.length > 2 ? " e outros" : "") + ": o suporte espera a sua resposta."} on={() => ir("clientes")} />}
    {d.semAtual.length > 0 && <Aviso tom="ouro" ic="🕒" t={plural(d.semAtual.length, "cliente parado", "clientes parados") + " há mais de 24 h"} s="Atualize a situação de cada um." on={() => ir("clientes")} />}
    {prox ? <Heroi des="sofa" on={() => abrir(prox.id)} rot={(atd ? "Em atendimento agora" : "Próximo cliente") + " · " + diaCurto(prox.dataLoja) + " " + hora(prox.dataLoja)} t={prox.cliente} s={<>{prox.produto || "—"}{prox.tratativa?.querProjeto === "sim" ? <><br />Quer ver projeto</> : null}</>}>
      {ehHoje && !atd && R.podeIniciarAtend(prox) ? <button type="button" className="pc-b" onClick={iniciar}>▶️ Iniciar atendimento</button> : <button type="button" className="pc-b" onClick={() => abrir(prox.id)}>Abrir a ficha</button>}
    </Heroi> : <Vazio t="Nenhum cliente marcado com você." />}
    <Numeros itens={[{ n: d.deHoje.length, l: "clientes hoje", ic: "👥", on: () => setF("hoje"), sel: f === "hoje" }, { n: pend, l: "falta parecer", ic: "📝", tom: pend ? "verm" : "ouro", on: () => ir("clientes") }, { n: vendasMes, l: "vendas no ciclo", ic: "⭐", on: () => ir("painel") }]} />
    <div className="mv-seg"><button className={f === "hoje" ? "on" : ""} onClick={() => setF("hoje")}>Mais hoje<i>{d.deHoje.length}</i></button><button className={f === "prox" ? "on" : ""} onClick={() => setF("prox")}>Próximos dias<i>{d.proximos.length}</i></button></div>
    {lista.length ? lista.map((c: any) => <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataLoja), dia: diaCurto(c.dataLoja), sub: (c.tratativa && c.tratativa.querProjeto === "sim" ? "📐 quer projeto · " : "") + (c.produto || "—") }} />)
      : <Vazio t={f === "hoje" ? (d.deHoje.length ? "É só este cliente hoje." : "Nenhum cliente seu hoje.") : "Nenhum outro agendamento futuro."} />}
    {R.podeConsultaProduto() && <button type="button" className="mv-btn-produto" onClick={() => ir("produto")}><span>🏷</span><b>Consultar produto</b><small>ler o código de barras da etiqueta · estoque e preço</small></button>}
  </>;
}
function VendClientes({ abrir }: any) {
  const { R, st } = useApp() as any;
  const d = vendDados(R, st);
  const nPend = d.cobrados.length + d.semParecer.length;
  const [f, setF] = useState<"parecer" | "abertos" | "vendidos" | "cancel" | "todos">(nPend || d.semAtual.length ? "parecer" : "abertos");
  const [q, setQ] = useState("");
  const [per, setPer] = usePeriodo();
  const tudo = d.meus.slice().sort((a: any, b: any) => String(b.dataLoja || "").localeCompare(String(a.dataLoja || "")));
  const todos = tudo.filter((c: any) => noPeriodo(per, c));
  const grupo = (t: string, l: any[], cor: string) => l.length ? <><div className="mv-sec" style={{ color: cor }}>{t}</div>{l.map((c: any) => <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataLoja), dia: diaCurto(c.dataLoja), sub: c.produto }} destaque />)}</> : null;
  const vendidos = todos.filter((c: any) => vendaContaVolume(c.venda)), cancel = todos.filter(temCancelamento);
  const lista = busca(q ? tudo : f === "abertos" ? d.abertos : f === "vendidos" ? vendidos : f === "cancel" ? cancel : todos, q);
  return <>
    <Busca q={q} setQ={setQ} />
    {!q && <div className="mv-seg">{([["parecer", "Falta parecer", nPend + d.semAtual.length], ["abertos", "Em atendimento", d.abertos.length], ["vendidos", "Vendidos", vendidos.length], ["cancel", "❌ Cancelamentos", cancel.length], ["todos", "Todos", todos.length]] as any[]).map(([k, l, n]) =>
      <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k)}>{l}<i>{n}</i></button>)}</div>}
    {!q && ["vendidos", "cancel", "todos"].includes(f) && <FiltroPeriodo p={per} setP={setPer} />}
    {!q && f === "parecer" ? (!nPend && !d.semAtual.length ? <Vazio t="Tudo em dia. Nenhum parecer pendente. 👍" /> : <>
      {grupo("Parecer cobrado pelo Suporte", d.cobrados, "var(--critico)")}
      {grupo("Já vieram — falta seu parecer", d.semParecer, "var(--danger)")}
      {grupo("Sem atualização há mais de 24h", d.semAtual, "var(--warn)")}</>)
      : lista.length ? lista.map((c: any) => <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataLoja), dia: diaCurto(c.dataLoja), sub: (c.venda ? "venda " + c.venda.numero + " · " : "") + (c.produto || "—") }} />) : <Vazio t={q ? "Nenhum cliente encontrado." : "Nada aqui."} />}
    {q.trim().length >= 3 && <BuscaAssumir q={q} movel />}
  </>;
}

// ---------- painel (dashboard) do consultor e do vendedor ----------
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
// O período do painel é sempre o CICLO de pagamento (29 a 28), o mesmo do fechamento que vai para o Financeiro.
// Antes era o mês do calendário (1 a 30), e o consultor via números diferentes dos que eram pagos.
function mesPeriodo(off: number) {
  const ym = somaMes(cicloDe(hojeISO()), -off); const [de, fim] = cicloDoMes(ym);
  const nome = nomeCiclo(ym).replace(/^./, (x: string) => x.toUpperCase()) + " · " + brCurto(de) + " a " + brCurto(fim);
  return { de, ate: off === 0 && hojeISO() < fim ? hojeISO() : fim, nome };
}
function Painel({ perfil, abrir }: any) {
  const { R, st } = useApp() as any;
  const [off, setOff] = useState(0);
  const [lista, setLista] = useState<string>("");
  const P = mesPeriodo(off);
  const eu = R.currentUserId;
  // ciclo já fechado: mostra exatamente o que foi pago (foto do fechamento), não um recálculo
  const snap = useFechSalvo(eu, somaMes(cicloDe(hojeISO()), -off), off > 0);
  const caixaPago = snap ? <div className="mv-receber"><span>✅ Pago · {P.nome}</span><b>{fmtMoeda(snap.total)}</b><small>{snap.qtdVisitas ? snap.qtdVisitas + " visita(s) " + fmtMoeda(snap.totalVisitas) + " + " : ""}{snap.qtdMedidas ? snap.qtdMedidas + " medida(s) " + fmtMoeda(snap.totalMedidas) + " + " : ""}{snap.totalVendas ? "comissão " + fmtMoeda(snap.comissao) + " + " : ""}{snap.complemento ? "complemento " + fmtMoeda(snap.complemento) + " + " : ""}{snap.reembolso ? "reembolsos " + fmtMoeda(snap.reembolso) + " + " : ""}auxílio fixo {fmtMoeda(snap.auxilio)}</small></div> : null;
  const linhaCompl = (ex: any) => ex.complemento > 0 ? <div className="mv-receber" style={{ marginTop: 6 }}><span>Complemento de visitas de {nomeCiclo(ex.complOrigem).split(" ")[0]}</span><b>{fmtMoeda(ex.complemento)}</b><small>{ex.complVisitas + ex.complMedidas} visita(s)/medida(s) de {nomeCiclo(ex.complOrigem).split(" ")[0]} que não entraram no pagamento do ciclo · já somado na previsão acima</small></div> : null;
  const Tile = ({ n, l, cor, on, k }: any) => <button className={"mv-tile" + (typeof n === "string" ? " din" : "") + (on ? " clic" : "") + (lista === k && k ? " sel" : "")} onClick={on}><b style={cor ? { color: cor } : undefined}>{n}</b><span>{l}</span></button>;
  const barra = (l: string, n: number, max: number, cor: string) => <div className="mv-barra"><span>{l}</span><i><em style={{ width: (max ? Math.min(100, n / max * 100) : 0) + "%", background: cor }}></em></i><b>{n}</b></div>;
  const pctTxt = (p: number | null) => p === null ? "—" : p + "%";
  const alternar = (k: string) => setLista(lista === k ? "" : k);
  const meses = <div className="mv-seg">{[0, 1, 2].map(o => <button key={o} className={off === o ? "on" : ""} onClick={() => { setOff(o); setLista(""); }}>{o === 0 ? "Este ciclo" : mesPeriodo(o).nome.split(" · ")[0]}</button>)}</div>;
  let conteudo: any, itens: any[] = [], tituloLista = "";
  // a lista abre logo abaixo do quadro tocado (antes ficava lá no fim da tela)
  const inline = new Set<string>();
  const listaUI = (keys?: string[]) => { if (!lista || (keys && !keys.includes(lista))) return null; keys?.forEach(k => inline.add(k));
    return <div className="mv-lista-painel" style={{ border: "2px solid var(--primary)", borderRadius: 12, padding: "4px 8px 8px", margin: "8px 0 12px" }}>
      <div className="mv-sec" style={{ display: "flex", alignItems: "center" }}>{tituloLista} <i>{itens.length}</i><button className="mv-mini" style={{ marginLeft: "auto" }} onClick={() => setLista("")}>fechar ✕</button></div>
      {itens.length ? itens.map((c: any) => c.tipo === "medidas" ? <CartaoMedida key={c.id} c={c} abrir={abrir} /> : <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: c.venda ? "" : hora(c.dataLoja || c.dataVisita), dia: c.venda ? fmtDate(c.venda.dataVenda || c.venda.quando).slice(0, 5) : diaCurto(c.dataLoja || c.dataVisita), sub: c.venda ? "venda " + c.venda.numero + " · " + fmtMoeda(parseMoeda(c.venda.valor)) : (c.produto || "—") }} />) : <Vazio t="Nenhum cliente aqui." />}</div>; };
  if (perfil === "medidor") {
    const cfg = R.cfg();
    const ex = R.extratoConsultor(eu, P.de, P.ate);
    // o medidor só faz visita de pós-venda: o quadro diz qual é pós-venda e qual é confirmação de medida
    const mdM = medDados(R);
    const feitasM = mdM.feitas.filter((c: any) => R.dentroPeriodo((c.tratativa.medida || {}).realizadaEm, P.de, P.ate));
    const TfeitasM = porTipo(st, [], feitasM), TfazerM = porTipo(st, [], mdM.aFazer);
    if (lista === "medidas") { itens = ex.medidas; tituloLista = "Medidas feitas (pagas)"; }
    if (lista === "fazerpos") { itens = TfazerM.pos; tituloLista = "🟣 Medidas pós-venda a fazer"; }
    if (lista === "fazerconf") { itens = TfazerM.confirmacao; tituloLista = "🔵 Confirmações de medida a fazer"; }
    if (lista === "feitaspos") { itens = TfeitasM.pos; tituloLista = "🟣 Medidas pós-venda feitas"; }
    if (lista === "feitasconf") { itens = TfeitasM.confirmacao; tituloLista = "🔵 Confirmações de medida feitas"; }
    conteudo = <>
      {caixaPago || <div className="mv-receber"><span>Previsão a receber · {off === 0 ? P.nome + " (até hoje)" : P.nome}</span><b>{fmtMoeda(ex.total)}</b><small>{ex.qtdMedidas} medida(s) × {fmtMoeda(cfg.pagamentoVisita)}{ex.oficial && ex.oficial.papel === "medidor" ? " (nº oficial do ciclo" + (ex.oficial.visitas !== ex.medidas.length ? ", lançado pela Gestão" : "") + ")" : ""} + reembolsos aprovados {fmtMoeda(ex.totalReembolsos)}{ex.auxilio ? " + auxílio fixo " + fmtMoeda(ex.auxilio) + " (dia " + (cfg.diaAuxilio || 15) + ")" : ""}</small></div>}
      {!snap && linhaCompl(ex)}
      <Quadro><div className="pc-lado"><Anel v={feitasM.length} max={feitasM.length + mdM.aFazer.length} centro={feitasM.length} sub={"de " + (feitasM.length + mdM.aFazer.length)} />
        <div><h3>{plural(feitasM.length, "medida feita", "medidas feitas")}</h3><p>{mdM.aFazer.length ? (mdM.aFazer.length === 1 ? "Falta 1" : "Faltam " + mdM.aFazer.length) + " das que estão com você agora." : "Nenhuma medida pendente com você."}</p></div></div></Quadro>
      {off === 0 && <Quadro t="Medidas por dia" s="últimos 7 dias"><Colunas d={porDia(mdM.feitas, (c: any) => c.tratativa.medida.realizadaEm)} /></Quadro>}
      <QuadroTipos t={TfazerM} semPre titulo="🧭 Medidas a fazer" nota="toda medida é visita de pós-venda · toque para ver os clientes"
        sel={lista === "fazerpos" ? "pos" : lista === "fazerconf" ? "confirmacao" : ""} on={k => alternar(k === "pos" ? "fazerpos" : "fazerconf")} />
      {listaUI(["fazerpos", "fazerconf"])}
      <QuadroTipos t={TfeitasM} semPre titulo="✅ Medidas feitas" nota="🟣 o cliente comprou e você foi medir · 🔵 medida que voltou para completar"
        sel={lista === "feitaspos" ? "pos" : lista === "feitasconf" ? "confirmacao" : ""} on={k => alternar(k === "pos" ? "feitaspos" : "feitasconf")} />
      {listaUI(["feitaspos", "feitasconf"])}
      <div className="mv-sec">💰 Previsão de pagamento</div>
      <div className="mv-tiles">
        <Tile k={snap ? undefined : "medidas"} n={snap ? snap.qtdMedidas : ex.qtdMedidas} l={snap ? "Medidas pagas" : ex.oficial && ex.oficial.papel === "medidor" ? "Medidas que contam (nº oficial)" : "Medidas que contam para pagamento"} on={snap ? undefined : () => alternar("medidas")} /><Tile n={fmtMoeda(snap ? snap.totalMedidas : ex.pagamentoMedidas)} l="Pagamento por medidas" />
        <Tile n={fmtMoeda(ex.totalReembolsos)} l="Reembolsos aprovados" /><Tile n={mdM.atrasadas.length} l="Medidas atrasadas" cor={mdM.atrasadas.length ? "var(--danger)" : undefined} />
      </div>
      {listaUI(["medidas"])}
      <FechamentoMeu uid={eu} movel />
      <Reembolsos de={P.de} ate={P.ate} />
    </>;
  } else if (perfil === "consultor") {
    const cfg = R.cfg();
    const ex = R.extratoConsultor(eu, P.de, P.ate);
    const F = R.funilConsultor(eu, P.de, P.ate);
    const aConfirmar = st.chamados.filter((c: any) => c.consultorId === eu && c.venda && ["registrada"].includes(c.venda.status) && R.dentroPeriodo(c.venda.dataVenda || c.venda.quando, P.de, P.ate));
    const doPer = R.clientesConsultor(eu, P.de, P.ate);
    const AT = R.atividadeConsultor(eu, P.de, P.ate);
    // o painel separa o que é venda do que é pós-venda: antes "visitas realizadas" era um número só
    const mdP = medDados(R);
    const feitasPer = mdP.feitas.filter((c: any) => R.dentroPeriodo((c.tratativa.medida || {}).realizadaEm, P.de, P.ate));
    const Tfeitas = porTipo(st, AT.visitadas, feitasPer);
    const Tfazer = porTipo(st, AT.aVisitar, mdP.aFazer);
    if (lista === "visitas") { itens = AT.visitadas; tituloLista = "🟢 Visitas de venda realizadas (pré-venda)"; }
    if (lista === "feitaspos") { itens = feitasPer.filter((c: any) => tipoMedida(c, st) === "pos"); tituloLista = "🟣 Medidas pós-venda feitas"; }
    if (lista === "feitasconf") { itens = feitasPer.filter((c: any) => tipoMedida(c, st) === "confirmacao"); tituloLista = "🔵 Confirmações de medida feitas"; }
    if (lista === "fazerpos") { itens = Tfazer.pos; tituloLista = "🟣 Medidas pós-venda a fazer"; }
    if (lista === "fazerconf") { itens = Tfazer.confirmacao; tituloLista = "🔵 Confirmações de medida a fazer"; }
    if (lista === "avisitar") { itens = AT.aVisitar; tituloLista = "🟢 Clientes para visitar (pré-venda)"; }
    if (lista === "atrasadas") { itens = AT.atrasadas; tituloLista = "Visitas atrasadas"; }
    if (lista === "vieram") { itens = AT.vieram; tituloLista = "Clientes que vieram na loja"; }
    if (lista === "naloja") { itens = AT.naLoja; tituloLista = "Agendados na loja"; }
    if (lista === "faltaloja") { itens = AT.faltaLoja; tituloLista = "Visitados sem agendamento na loja"; }
    if (lista === "vendas") { itens = ex.vendas; tituloLista = "Vendas efetivadas"; }
    if (lista === "confirmar") { itens = aConfirmar; tituloLista = "Vendas aguardando confirmação"; }
    if (lista === "futura") { itens = ex.pendentes; tituloLista = "Vendas com promissória em aberto (comissão quando pagar)"; }
    if (lista === "clientes") { itens = doPer; tituloLista = "Clientes do mês"; }
    if (lista === "medidas") { itens = ex.medidas; tituloLista = "Medidas feitas (pagas, sem comissão)"; }
    conteudo = <>
      {caixaPago || <div className="mv-receber"><span>Previsão a receber · {off === 0 ? P.nome + " (até hoje)" : P.nome}</span><b>{fmtMoeda(ex.total)}</b><small>{ex.visitas.length} visita(s) + {ex.medidas.length} medida(s) × {fmtMoeda(cfg.pagamentoVisita)} + comissão {String(cfg.comissaoPct).replace(".", ",")}% das vendas efetivadas{ex.totalReembolsos ? " + reembolsos " + fmtMoeda(ex.totalReembolsos) : ""}{ex.auxilio ? " + auxílio fixo " + fmtMoeda(ex.auxilio) + " (dia " + (cfg.diaAuxilio || 15) + ")" : ""}</small></div>}
      {!snap && linhaCompl(ex)}
      <QuadroTipos t={Tfeitas} titulo="✅ Visitas realizadas" nota="🟢 visita de venda (gera comissão) · 🟣 e 🔵 medida de quem já comprou (sem comissão)"
        sel={lista === "visitas" ? "pre" : lista === "feitaspos" ? "pos" : lista === "feitasconf" ? "confirmacao" : ""}
        on={k => alternar(k === "pre" ? "visitas" : k === "pos" ? "feitaspos" : "feitasconf")} />
      {listaUI(["visitas", "feitaspos", "feitasconf"])}
      <Quadro t="Visitas por semana" s="vendas e medidas feitas no ciclo"><Colunas d={porSemana([...AT.visitadas.map((c: any) => ({ d: (c.tratativa || {}).visitaRealizadaEm || c.dataVisita })), ...feitasPer.map((c: any) => ({ d: c.tratativa.medida.realizadaEm }))], (x: any) => x.d, P.de, P.ate)} /></Quadro>
      <div onClick={() => alternar("clientes")} role="button"><Quadro t="Da visita à venda" s="clientes do ciclo"><Barras d={[{ l: "Clientes", n: F.total }, { l: "Visitados", n: F.realizadas }, { l: "Agend. loja", n: F.agendadas }, { l: "Vieram", n: F.vieram }, { l: "Compraram", n: F.vendas }]} />
        <Taxas d={[[pctTxt(F.pPresenca), "presença na loja"], [pctTxt(F.pVisitaVenda), "visita vira venda"], [pctTxt(F.pLojaVenda), "loja vira venda"]]} /></Quadro></div>
      {listaUI(["clientes"])}
      <QuadroTipos t={Tfazer} titulo="🧭 Visitas a fazer" nota="toque em um tipo para ver os clientes"
        sel={lista === "avisitar" ? "pre" : lista === "fazerpos" ? "pos" : lista === "fazerconf" ? "confirmacao" : ""}
        on={k => alternar(k === "pre" ? "avisitar" : k === "pos" ? "fazerpos" : "fazerconf")} />
      {listaUI(["avisitar", "fazerpos", "fazerconf"])}
      <div className="mv-tiles">
        <Tile k="atrasadas" n={AT.atrasadas.length} l="Visitas atrasadas" cor={AT.atrasadas.length ? "var(--danger)" : undefined} on={() => alternar("atrasadas")} /><Tile k="faltaloja" n={AT.faltaLoja.length} l="Visitados sem loja agendada" cor={AT.faltaLoja.length ? "var(--warn)" : undefined} on={() => alternar("faltaloja")} />
        <Tile k="naloja" n={AT.naLoja.length} l="Agendados na loja" on={() => alternar("naloja")} /><Tile k="vieram" n={AT.vieram.length} l="Vieram na loja" cor="var(--st-concluida)" on={() => alternar("vieram")} />
      </div>
      {listaUI(["atrasadas", "faltaloja", "naloja", "vieram"])}
      <div className="mv-sec">{snap ? "💰 Pagamento do ciclo (fechado)" : "💰 Previsão de pagamento (até a autorização da Gestão)"}</div>
      <div className="mv-tiles">
        <Tile n={snap ? snap.qtdVisitas : ex.qtdVisitas} l={snap ? "Visitas pagas" : "Visitas que contam para pagamento"} /><Tile n={fmtMoeda(snap ? snap.totalVisitas : ex.pagamentoVisitas)} l="Pagamento por visitas" />
        <Tile k={snap ? undefined : "medidas"} n={snap ? snap.qtdMedidas : ex.medidas.length} l={snap ? "📐 Medidas pagas" : "📐 Medidas feitas"} on={snap ? undefined : () => alternar("medidas")} /><Tile n={fmtMoeda(snap ? snap.totalMedidas : ex.pagamentoMedidas)} l="Pagamento por medidas" />
        <Tile k={snap ? undefined : "vendas"} n={snap ? snap.linhas.length : ex.vendas.length} l={snap ? "Vendas pagas" : "Vendas efetivadas"} cor="var(--st-concluida)" on={snap ? undefined : () => alternar("vendas")} /><Tile n={fmtMoeda(snap ? snap.totalVendas : ex.totalVendido)} l="Total vendido" />
        <Tile n={fmtMoeda(snap ? snap.comissao : ex.comissao)} l={(snap ? "Comissão paga (" : "Previsão de comissão (") + String(cfg.comissaoPct).replace(".", ",") + "%)"} cor="var(--st-concluida)" /><Tile k="futura" n={fmtMoeda(ex.comissaoFutura)} l={"Comissão futura · " + ex.pendentes.length + " promissória(s)"} cor={ex.pendentes.length ? "var(--warn)" : undefined} on={() => alternar("futura")} /><Tile k="confirmar" n={aConfirmar.length} l="Vendas a confirmar" cor={aConfirmar.length ? "var(--warn)" : undefined} on={() => alternar("confirmar")} />
      </div>
      {listaUI(["vendas", "futura", "confirmar", "medidas"])}
      <FechamentoMeu uid={eu} movel />
      {aConfirmar.length > 0 && <div className="mv-dica">A comissão entra quando a Gestão valida a venda (efetivada ou entrada). {aConfirmar.length} venda(s) pendente(s) de análise.</div>}
      <Reembolsos de={P.de} ate={P.ate} />
    </>;
  } else {
    const meus = st.chamados.filter((c: any) => R.domMarketing(c) && c.atendenteId === eu);
    const noPer = (v: any) => R.dentroPeriodo(v, P.de, P.ate);
    const atendidos = meus.filter((c: any) => noPer(c.dataLoja));
    const vieram = atendidos.filter(R.compareceu);
    const faltaram = atendidos.filter((c: any) => R.statusClienteDe(c) === "nao_compareceu");
    const vendas = vendasDoPeriodo(meus, P.de, P.ate);
    const total = vendas.reduce((s: number, c: any) => s + parseMoeda(c.venda.valor), 0);
    const orc = atendidos.filter((c: any) => ["orcamento", "sem_resposta", "reagendado"].includes(R.statusClienteDe(c)) && !c.venda);
    const conv = vieram.length ? Math.round(vendas.length / vieram.length * 100) : null;
    const acumulado = (() => { const r: { l: string; n: number }[] = []; let t = 0; const d = new Date(P.de + "T12:00"), f = new Date(P.ate + "T12:00");
      for (; d <= f; d.setDate(d.getDate() + 1)) { const k = isoLocal(d); vendas.forEach((c: any) => { if (dia(c.venda.dataVenda || c.venda.quando) === k) t += parseMoeda(c.venda.valor); }); r.push({ l: k.slice(8) + "/" + k.slice(5, 7), n: t }); } return r; })();
    if (lista === "atendidos") { itens = atendidos; tituloLista = "Clientes agendados com você"; }
    if (lista === "vendas") { itens = vendas; tituloLista = "Suas vendas"; }
    if (lista === "orc") { itens = orc; tituloLista = "Orçamentos em aberto"; }
    if (lista === "faltaram") { itens = faltaram; tituloLista = "Não compareceram"; }
    conteudo = <>
      <div className="mv-receber"><span>Total vendido · {off === 0 ? P.nome + " (até hoje)" : P.nome}</span><b>{fmtMoeda(total)}</b><small>Comissão estimada (2%): <b>{fmtMoeda(total * 0.02)}</b> — o valor oficial é calculado no Tático</small></div>
      {vendas.length > 0 && <Quadro t="Vendido no ciclo" s="somando dia a dia"><Area d={acumulado} fmt={fmtMoeda} /></Quadro>}
      <Quadro t="Quem veio e comprou"><div className="pc-lado"><Anel v={vendas.length} max={vieram.length} centro={pctTxt(conv)} /><div><Barras d={[{ l: "Agendados", n: atendidos.length }, { l: "Vieram", n: vieram.length }, { l: "Vendas", n: vendas.length }]} /></div></div></Quadro>
      <div className="mv-tiles">
        <Tile k="vendas" n={vendas.length} l="Vendas" cor="var(--st-concluida)" on={() => alternar("vendas")} /><Tile n={vendas.length ? fmtMoeda(total / vendas.length) : "—"} l="Ticket médio" />
        <Tile k="atendidos" n={atendidos.length} l="Clientes agendados" on={() => alternar("atendidos")} /><Tile n={vieram.length} l="Vieram à loja" />
        <Tile k="orc" n={orc.length} l="Orçamentos em aberto" cor={orc.length ? "var(--warn)" : undefined} on={() => alternar("orc")} /><Tile k="faltaram" n={faltaram.length} l="Não compareceram" cor={faltaram.length ? "var(--danger)" : undefined} on={() => alternar("faltaram")} />
      </div>
    </>;
  }
  return <>
    {meses}
    {conteudo}
    {lista && !inline.has(lista) && listaUI()}
    {!lista && <div className="mv-dica" style={{ marginTop: 10 }}>Toque nos quadros para ver a lista de clientes.</div>}
  </>;
}

// ---------- ficha do cliente no celular ----------
function Folha({ id, fechar, perfil }: any) {
  const { R, st, abrirDetalhe } = useApp() as any;
  const c = st.chamados.find((x: any) => x.id === id);
  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, []);
  if (!c) return null;
  const sc = R.statusClienteDe(c);
  const t = c.tratativa || {};
  if (c.tipo === "medidas") return (
    <div className="mv-folha">
      <div className="mv-folha-top"><button className="mv-voltar" onClick={fechar}>‹ Voltar</button></div>
      <div className="mv-folha-corpo"><FolhaMedida c={c} Contato={Contato} Anexar={Anexar} /></div>
    </div>
  );
  return (
    <div className="mv-folha">
      <div className="mv-folha-top"><button className="mv-voltar" onClick={fechar}>‹ Voltar</button><span className={"sc sc-" + sc}>{STATUS_CLIENTE[sc] || "—"}</span></div>
      <div className="mv-folha-corpo">
        <div className="mv-cli">{c.cliente}</div>
        {perfil === "consultor" && c.tipo === "visita_consultor" && <SeloTipo tipo="pre" grande />}
        <div className="mv-cli-s">{c.produto || "—"}{R.verProspeccao(c) ? " · 🧭 prospecção própria do consultor" : c.solicitante ? " · marcado por " + primeiro(c.solicitante) : ""}</div>
        <div className="mv-info">
          {c.dataVisita && perfil === "consultor" && <div><span>Visita</span><b>{fmtDateTime(c.dataVisita)}</b></div>}
          {c.dataLoja && <div><span>Na loja</span><b>{fmtDateTime(c.dataLoja)}</b></div>}
          {c.endereco && perfil === "consultor" && <div><span>Endereço</span><b>{c.endereco}</b></div>}
          {perfil === "vendedor" && c.consultorId && <div><span>Consultor</span><b>{R.nomeUser(c.consultorId)}</b></div>}
          {perfil === "consultor" && c.dataLoja && <div><span>Vendedor</span><b>{c.atendenteId ? R.nomeUser(c.atendenteId) : "Sem vendedor · fila"}</b></div>}
          {t.querProjeto && <div><span>Projeto pronto</span><b>{t.querProjeto === "sim" ? "📐 Sim, quer ver" : "Não"}</b></div>}
          {t.medidas && <div><span>Medidas</span><b>{t.medidas}</b></div>}
          {t.obs && <div><span>Obs. do consultor</span><b>{t.obs}</b></div>}
          {t.parecer && <div><span>Parecer do vendedor</span><b>{t.parecer}</b></div>}
        </div>
        {perfil === "consultor" && <ReabilitarVisita c={c} movel />}
        {(perfil === "consultor" || R.ehGestao() || R.mySetores().some((x: string) => ["marketing_supervisao", "suporte_consultores"].includes(x))) && <VisitaRealizada c={c} movel />}
        {perfil === "consultor" && R.statusClienteDe(c) !== "visita_cancelada" && <RemarcarData c={c} tipo="visita" movel />}
        {perfil !== "consultor" || c.dataLoja ? <RemarcarData c={c} tipo="loja" movel /> : null}
        <Contato c={c} rota={perfil === "consultor"} />
        {perfil === "consultor" && <SituacaoConsultor c={c} movel />}
        <ConfirmarVinda c={c} movel />
        {(perfil === "consultor" || perfil === "vendedor") && <CancelouLoja c={c} movel />}
        {perfil === "consultor" && <PassosConsultor c={c} />}
        {perfil === "vendedor" && <AcoesVendedor c={c} />}
        <Anexar c={c} />
        <button className="mv-link" onClick={() => abrirDetalhe(c.id)}>Ver ficha completa e histórico ›</button>
      </div>
    </div>
  );
}
function Contato({ c, rota = true }: any) {
  const { R, toast } = useApp() as any;
  // O cadastro do Exact traz DOIS telefones no mesmo campo ("(41) 99805-6332 / (41) 99147-7993"),
  // e às vezes o segundo fica na tratativa. Antes o app lia só o primeiro — e o botão Ligar
  // juntava os dígitos dos dois num número que não existe. Agora cada um vale por si.
  const t: any = c.tratativa || {};
  const nums: string[] = telefonesDe([c.telefone, c.telefone2, t.medida?.telefone2, t.checklist?.telefone2].filter(Boolean).join(" / "));
  const tel = nums[0] ? nums[0].replace(/\D/g, "") : "";
  const wa = R.waLinkCliente(c, nums[0] || ""), maps = R.mapsLink(c), waze = R.wazeLink(c);
  const copiar = async (t: string) => { const d = t.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); try { await navigator.clipboard.writeText(d); toast("Telefone copiado: " + fmtTel(d)); } catch { window.prompt("Copie o telefone:", d); } };
  return (<>
    {nums.length > 0 && <div className="mv-tels" onClick={e => e.stopPropagation()}>{nums.map((n, i) => <div key={i} className="mv-tel">
      <a href={"tel:" + n.replace(/\D/g, "")}>📞 <b>{fmtTel(n)}</b></a>
      {nums.length > 1 && <span style={{ fontSize: 11, opacity: .7, fontWeight: 700 }}>{i === 0 ? "1º" : i + 1 + "º"}</span>}
      <button type="button" onClick={() => copiar(n)}>📋 Copiar</button>
      {R.waLinkCliente(c, n) ? <a href={R.waLinkCliente(c, n)} target="_blank" rel="noopener" style={{ background: "#075E54", color: "#fff", borderRadius: 8, padding: "4px 10px", fontWeight: 700, textDecoration: "none" }}>💬 WhatsApp</a> : null}</div>)}</div>}
    <div className="mv-contato" onClick={e => e.stopPropagation()}>
      {tel ? <a href={"tel:" + tel} className="mv-bt">📞<span>Ligar</span></a> : <span className="mv-bt off">📞<span>Sem tel.</span></span>}
      {wa ? <a href={wa} target="_blank" rel="noopener" className="mv-bt wa">💬<span>WhatsApp</span></a> : null}
      {rota && maps ? <a href={maps} target="_blank" rel="noopener" className="mv-bt">🗺<span>Maps</span></a> : null}
      {rota && waze ? <a href={waze} target="_blank" rel="noopener" className="mv-bt">🚗<span>Waze</span></a> : null}
    </div>
  </>);
}
/** `unidade`: anexa e mostra só os arquivos daquela unidade da medida (cliente com vários apartamentos).
 *  `soSemUnidade`: mostra só o que não pertence a nenhuma unidade. Sem os dois, funciona como antes. */
function Anexar({ c, unidade, soSemUnidade }: any) {
  const { R, executar: ex, toast, openImg } = useApp() as any;
  const [status, setStatus] = useState("");
  const [pend, setPend] = useState<Pendente[]>([]);
  const todos = c.anexos || [];
  const anexos = unidade ? todos.filter((a: any) => a.unidade === unidade)
    : soSemUnidade ? todos.filter((a: any) => !a.unidade) : todos;
  const qtd = anexos.length;
  if (!R.podeAnexar(c)) return null;
  // escolher NÃO envia: vai para a conferência; só sobe ao tocar em "Enviar"
  const escolher = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setStatus("Preparando…");
    try {
      const { fotos, outros, recusados } = await prepararArquivos(Array.from(files), s => setStatus(s || "Preparando…"));
      if (recusados.length) toast("Não anexado: " + recusados.join(", "));
      setPend(p => juntarPendentes(p, fotos, outros));
    } finally { setStatus(""); }
  };
  const enviar = async () => {
    const { fotos, outros } = separarPendentes(pend); if (!fotos.length && !outros.length) return;
    setStatus("Enviando " + pend.length + " arquivo(s)…");
    try { const ok = await ex(async () => {
      const itens = [...await enviarFotos(c.id, fotos), ...await enviarArquivos(c.id, outros)]
        .map(i => unidade ? { ...i, unidade } : i);   // o arquivo já nasce na unidade certa
      await A.adicionarAnexos(c.id, itens, true); }, unidade ? "Anexo(s) de " + unidade + " enviado(s)" : "Anexo(s) enviado(s)"); if (ok !== false) setPend([]); }
    finally { setStatus(""); }
  };
  const apagar = (a: any) => { if (confirm("Apagar " + (a.tipo === "img" ? "esta foto" : "este arquivo") + " do cliente " + c.cliente + "?")) ex(() => A.removerAnexo(a.id), "Anexo apagado"); };
  const imgs = anexos.filter((a: any) => a.tipo === "img");
  return (
    <div className="mv-bloco">
      <div className="mv-bloco-t">{unidade ? "Arquivos de " + unidade : "Planta, fotos e vídeos"} {qtd ? <small>({qtd} anexado{qtd > 1 ? "s" : ""})</small> : c.consultorId && !(c.tratativa && c.tratativa.realizada) ? <small>(anexe na visita)</small> : <small style={{ color: "#b07a00" }}>⚠️ sem anexo</small>}</div>
      {qtd > 0 && <div className="mv-anx-g">{anexos.map((a: any) => <div key={a.id} className="mv-anx-i">
        {a.tipo === "img" ? <FotoAnexo a={a} onClick={() => openImg(imgs, imgs.indexOf(a))} /> : <a className="arq" href={a.url} target="_blank" rel="noopener">{a.tipo === "pdf" ? "📄" : a.tipo === "video" ? "🎬" : "🔗"}</a>}
        {R.podeRemoverAnexo(a, c) && <button className="mv-anx-del" title="Apagar" onClick={() => apagar(a)}>🗑</button>}</div>)}</div>}
      {imgs.length > 1 && <button type="button" className="mv-grande" style={{ margin: "8px 0" }} disabled={!!status} onClick={async () => { setStatus("Preparando " + imgs.length + " fotos…"); try { const m = await baixarTodasFotos(imgs, c.cliente); if (m) toast(m); } finally { setStatus(""); } }}>⬇ Baixar todas as fotos ({imgs.length})</button>}
      {status ? <div className="mv-status">{status}</div> : pend.length ? <PreviaEnvio movel itens={pend} aceita={ACEITA_ANEXO} remover={i => setPend(p => p.filter((_, j) => j !== i))} enviar={enviar} cancelar={() => setPend([])} mais={escolher} /> : <div className="mv-2">
        <label className="mv-grande">📷 Tirar foto<input type="file" accept="image/*" capture="environment" hidden onChange={e => { escolher(e.target.files); e.target.value = ""; }} /></label>
        {/* Galeria em botão próprio e com accept só de imagem/vídeo: é isso que faz o celular
            abrir as fotos direto. O botão antigo aceitava PDF junto e o Android mandava para o
            gerenciador de arquivos, obrigando a caçar a foto pelas pastas. */}
        <label className="mv-grande">🖼 Galeria<input type="file" accept={ACEITA_GALERIA} multiple hidden onChange={e => { escolher(e.target.files); e.target.value = ""; }} /></label>
        <label className="mv-grande" style={{ gridColumn: "1 / -1" }}>📎 PDF ou outro arquivo<input type="file" accept={ACEITA_ANEXO} multiple hidden onChange={e => { escolher(e.target.files); e.target.value = ""; }} /></label>
      </div>}
    </div>
  );
}
function PassosConsultor({ c }: any) {
  const { executar: ex, toast } = useApp() as any;
  const t = c.tratativa || {};
  const etapa = c.setorDestino === "consultor_externo";
  const [dl, setDl] = useState(""); const [qp, setQp] = useState(""); const [obs, setObs] = useState(t.obs || ""); const [med, setMed] = useState(t.medidas || "");
  // Depois de agendar na loja o cliente sai do setor do consultor e a tela virava só um aviso.
  // Só que o consultor é quem continua falando com o cliente, e o cliente pede coisa depois de
  // agendar. Então a observação continua aberta — é a única coisa que fica, e é dele.
  if (!etapa) return c.dataLoja ? <div className="mv-bloco">
    <div className="mv-ok">✓ Agendado na loja para {fmtDateTime(c.dataLoja)}</div>
    <div className="mv-passo col"><div className="mv-passo-l"><span>📝</span><div>Observações para a loja</div></div>
      <div className="mv-dica" style={{ margin: "2px 0 4px" }}>O cliente pediu mais alguma coisa depois de agendar? Escreva aqui — o vendedor vê antes do atendimento.</div>
      <textarea value={obs} onChange={e => setObs(e.target.value)} placeholder="O que o cliente pediu, mudou de ideia, trouxe de novo…" rows={3} />
      <input value={med} onChange={e => setMed(e.target.value)} placeholder="Complemento de medidas (opcional)" />
      <button className="btn sm" disabled={obs === (t.obs || "") && med === (t.medidas || "")}
        onClick={() => ex(() => A.salvarTratativa(c.id, { obs, medidas: med }), "Observação salva ✓")}>Salvar observação</button></div>
  </div> : null;
  const marcar = (campo: string, ok: string) => ex(() => A.alternarMarcacao(c.id, campo), ok);
  return (
    <div className="mv-bloco">
      <div className="mv-passo"><span className={t.contatoIniciado ? "ok" : ""}>1</span><div>Contato com o cliente</div>
        <button className={"mv-tg" + (t.contatoIniciado ? " on" : "")} onClick={() => marcar("contatoIniciado", "Atualizado")}>{t.contatoIniciado ? "Feito ✓" : "Marcar"}</button></div>
      <div className="mv-passo"><span className={t.realizada ? "ok" : ""}>2</span><div>Visita realizada</div>
        <button className={"mv-tg" + (t.realizada ? " on" : "")} disabled={!!t.realizada} onClick={() => { if (confirm("Confirmar: a visita ao cliente " + c.cliente + " foi realizada?")) ex(() => A.visitaRealizada(c.id, ""), "Visita realizada registrada ✓"); }}>{t.realizada ? "Feita ✓" : "Marcar"}</button></div>
      <div className="mv-passo col"><div className="mv-passo-l"><span>3</span><div>Observações da visita</div></div>
        <textarea value={obs} onChange={e => setObs(e.target.value)} placeholder="Condições do local, o que o cliente quer…" rows={2} />
        <input value={med} onChange={e => setMed(e.target.value)} placeholder="Complemento de medidas (opcional)" />
        <button className="btn sm" onClick={() => ex(() => A.salvarTratativa(c.id, { obs, medidas: med }), "Salvo")}>Salvar observação</button></div>
      <div className="mv-passo col"><div className="mv-passo-l"><span>4</span><div>Agendar a vinda à loja</div></div>
        <DataCalendario value={dl} onChange={setDl} min={hojeISO() + "T00:00"} />
        <div className="mv-dica" style={{ margin: "2px 0 0" }}>Projeto pronto (opcional):</div>
        <div className="mv-2"><button className={"mv-op" + (qp === "sim" ? " on" : "")} onClick={() => setQp(qp === "sim" ? "" : "sim")}>📐 Quer projeto pronto</button><button className={"mv-op" + (qp === "nao" ? " on" : "")} onClick={() => setQp(qp === "nao" ? "" : "nao")}>Não quer projeto</button></div>
        <button className="mv-principal" onClick={() => {
          if (!dl || dl.length < 16) { toast("Escolha o dia e o horário na loja"); return; }
          if (!(c.anexos || []).length && !confirm("Este cliente está SEM ANEXO (planta/fotos). Agendar mesmo assim?")) return;
          ex(() => A.agendarLoja(c.id, dl, med, obs, qp), "Agendado na loja ✓");
        }}>Agendar na loja</button></div>
    </div>
  );
}
function AcoesVendedor({ c }: any) {
  const { R, executar: ex, toast } = useApp() as any;
  const t = c.tratativa || {};
  const sc = R.statusClienteDe(c);
  const [st, setSt] = useState(""); const [txt, setTxt] = useState(""); const [data, setData] = useState("");
  const [ger, setGer] = useState(""); const [linhas, setLinhas] = useState<Linha[]>(() => linhasDoTipo("")); const [add, setAdd] = useState(false);
  const lancar = (sub: boolean) => {
    const r = conferirLinhas(linhas); if (r.erro) { toast(r.erro); return; }
    if (!ger) { toast("Informe o gerente que negociou"); return; }
    ex(() => A.registrarVendaItens(c.id, r.itens!, hojeISO(), R.me()?.nome || "", ger, sub), c.venda ? "Venda lançada — a Gestão analisa" : "Venda registrada — a Gestão analisa")
      .then((ok: boolean) => { if (ok) { setSt(""); setAdd(false); setLinhas(linhasDoTipo("")); } });
  };
  const selGer = <select className="mv-sel" value={ger} onChange={e => setGer(e.target.value)}><option value="">Gerente que negociou *</option>{R.gerentesVenda().map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>;
  if (c.venda && (R.podeTratar(c) || R.ehGestao())) return <div className="mv-bloco">
    <div className="mv-ok">✓ Venda registrada <SeloVenda c={c} /></div>
    {!add ? <button className="btn sm" onClick={() => { setLinhas(linhasDoTipo("")); setAdd(true); }}>＋ Adicionar venda / promissória</button> : <>
      <div className="mv-bloco-t" style={{ marginTop: 8 }}>Outro nº de venda deste cliente</div>
      <LinhasVenda linhas={linhas} setLinhas={setLinhas} pedirTipo />{selGer}
      <div className="mv-2"><button className="mv-principal" onClick={() => lancar(false)}>Lançar venda</button><button className="mv-op" onClick={() => setAdd(false)}>Cancelar</button></div>
    </>}
  </div>;
  if (c.setorDestino !== "atendente_cliente" || c.venda) return c.venda ? <div className="mv-ok">✓ Venda nº {c.venda.numero} registrada</div> : null;
  if (["reprovado", "nao_vai_comprar", "atendido", "nao_compareceu"].includes(sc)) return <div className="mv-bloco"><div className="mv-ok" style={{ color: sc === "atendido" ? "var(--ink-soft)" : "var(--danger)" }}>{STATUS_CLIENTE[sc]}</div>{t.parecer ? <div className="hint" style={{ margin: "4px 0 8px" }}>{t.parecer}</div> : null}
    <button className="btn sm" onClick={() => sc !== "nao_compareceu" ? ex(() => A.vendedorStatus(c.id, "com_vendedor", "", "Atendimento reaberto"), "Reaberto") : ex(() => A.marcarComparecimento(c.id, "voltou"), "Reaberto")}>Reabrir atendimento</button></div>;
  const OPC: [string, string][] = [["orcamento", "Orçamento"], ["sem_resposta", "Sem resposta"], ["reagendado", "Reagendado"], ["reprovado", "Reprovado"], ["nao_compareceu", "Não veio"], ["vendido", "Vendido"]];
  const MAIS: [string, string][] = [["nao_vai_comprar", "Cliente não vai comprar"], ["atendido", "Atendimento finalizado"], ["vendido_entrada", "Vendido — entrada + promissória"], ["vendido_promissoria", "Vendido — 100% promissória"], ["em_obras", "Em obras"], ["standby", "Standby"], ["em_analise", "Em análise"], ["nao_compareceu", "Não compareceu"]];
  const ehVenda = st === "vendido" || st === "vendido_entrada" || st === "vendido_promissoria";
  const tipoDe = (k: string) => k === "vendido_entrada" ? "entrada" : k === "vendido_promissoria" ? "promissoria" : "efetivada";
  const escolher = (k: string) => { setSt(k); if (["vendido", "vendido_entrada", "vendido_promissoria"].includes(k) && !linhas.some(l => l.numero || l.valor)) setLinhas(linhasDoTipo(tipoDe(k))); };
  const salvar = () => {
    if (!st) { toast("Escolha o status"); return; }
    if (ehVenda) { lancar(false); return; }
    if (st === "reagendado" && (!data || data.length < 16)) { toast("Escolha a nova data e horário"); return; }
    if (["orcamento", "sem_resposta", "reprovado", "nao_vai_comprar", "atendido", "em_obras", "standby", "em_analise"].includes(st) && !txt.trim()) { toast("Escreva o parecer"); return; }
    ex(() => A.vendedorStatus(c.id, st, st === "reagendado" ? data : "", txt.trim()), "Status salvo").then((ok: boolean) => { if (ok) { setSt(""); setTxt(""); setData(""); } });
  };
  return (
    <div className="mv-bloco">
      {t.cobradoEm && <div className="mv-alerta">Parecer cobrado por {t.cobradoPor} · {fmtDateTime(t.cobradoEm)}</div>}
      {R.atendendoAgora(c) ? <div className="mv-ematd">🟢 Em atendimento desde {new Date(t.emAtendimento).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</div>
        : <button className="mv-principal mv-iniciar" onClick={() => ex(() => A.iniciarAtendimento(c.id), "Atendimento iniciado")}>▶️ Iniciar atendimento</button>}
      <div className="mv-2">
        <button className={"mv-op" + (t.emContato ? " on" : "")} onClick={() => ex(() => A.alternarMarcacao(c.id, "emContato"), "Atualizado")}>{t.emContato ? "✓ Em contato" : "Já estou em contato"}</button>
        <button className={"mv-op" + (t.projetoSistema ? " on" : "")} onClick={() => ex(() => A.alternarMarcacao(c.id, "projetoSistema"), "Atualizado")}>{t.projetoSistema ? "✓ Projeto no sistema" : "Projeto pronto no sistema"}</button>
      </div>
      <div className="mv-bloco-t" style={{ marginTop: 12 }}>Como foi o atendimento?</div>
      <div className="mv-3">{OPC.map(([k, l]) => <button key={k} className={"mv-op" + (st === k ? " on" : "") + (k === "vendido" ? " venda" : "")} onClick={() => escolher(k)}>{l}</button>)}</div>
      <select className={"mv-mais" + (MAIS.some(([k]) => k === st) ? " on" : "")} value={MAIS.some(([k]) => k === st) ? st : ""} onChange={e => escolher(e.target.value)}>
        <option value="">Mais opções ▾</option>{MAIS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {st === "reagendado" && <input type="datetime-local" value={data} onChange={e => setData(e.target.value)} />}
      {ehVenda && <LinhasVenda linhas={linhas} setLinhas={setLinhas} />}
      {ehVenda && selGer}
      {st && !ehVenda && <textarea rows={2} placeholder="Parecer: o que aconteceu, próximo passo…" value={txt} onChange={e => setTxt(e.target.value)} />}
      {st && <button className="mv-principal" onClick={salvar}>{ehVenda ? "Registrar venda" : "Salvar"}</button>}
      {t.parecerEm && <div className="mv-ult">Último parecer: <b>{STATUS_CLIENTE[t.parecerStatus] || t.parecerStatus}</b>{t.parecer ? " — " + t.parecer : ""}</div>}
    </div>
  );
}

// ---------- eu / mais ----------
// Status gerais (dono): quantos clientes em cada status e chamados do call center por situação — toca e vê a lista
function StatusGeral({ abrir }: any) {
  const { R, st, abrirDetalhe } = useApp() as any;
  const [sel, setSel] = useState<{ t: string; l: any[]; cc?: boolean } | null>(null);
  const [q, setQ] = useState("");
  const mes = hojeISO().slice(0, 7);
  const mkt = st.chamados.filter((c: any) => R.domMarketing(c));
  const porSt: Record<string, any[]> = {};
  mkt.forEach((c: any) => { const s = R.statusClienteDe(c); (porSt[s] = porSt[s] || []).push(c); });
  const FINAIS = ["vendido", "vendido_promissoria", "vendido_entrada", "vendido_revisao", "venda_cancelada", "reprovado", "nao_vai_comprar", "nao_compareceu", "atendido"];
  const ordem = Object.keys(STATUS_CLIENTE).filter(k => porSt[k]?.length);
  const doMes = (l: any[]) => l.filter((c: any) => String(c.dataLoja || c.dataVisita || c.criadoEm).slice(0, 7) === mes);
  const abertos = ordem.filter(k => !FINAIS.includes(k)), finais = ordem.filter(k => FINAIS.includes(k));
  const cc = st.chamados.filter((c: any) => R.doCC(c));
  const ccSt = ["aberta", "tratativa", "respondida", "informar"].map(k => [k, cc.filter((c: any) => c.status === k)] as [string, any[]]);
  const ccAtras = cc.filter((c: any) => ["atrasado", "critico"].includes(R.prioridade(c)));
  const Bloco = ({ k, l, n, cor, on }: any) => <button className="mv-st" style={{ borderLeftColor: cor }} onClick={on}><b>{n}</b><span>{l}</span></button>;
  if (sel) { const lista = busca(sel.l, q); return <>
    <button className="mv-voltar" onClick={() => { setSel(null); setQ(""); }}>‹ Status</button>
    <div className="mv-sec">{sel.t} <i>{sel.l.length}</i></div>
    <Busca q={q} setQ={setQ} />
    {lista.length ? lista.slice(0, 300).map((c: any) => sel.cc
      ? <button key={c.id} className="mv-card" onClick={() => abrirDetalhe(c.id)}><div className="mv-card-h"><b>{c.id.replace("ALM-", "")}</b><small>{fmtDate(c.criadoEm).slice(0, 5)}</small></div><div className="mv-card-c"><div className="nm">{c.cliente}</div><div className="sb">{R.tipoNome(c.tipo)} · {R.setorNome(c.setorDestino)}</div></div><span className="sc">{(STATUS as any)[c.status]?.label || c.status}</span></button>
      : <Cartao key={c.id} c={c} abrir={abrir} linha={{ hora: hora(c.dataLoja || c.dataVisita), dia: diaCurto(c.dataLoja || c.dataVisita), sub: (c.atendenteId ? "vend. " + primeiro(R.nomeUser(c.atendenteId)) : c.consultorId ? "cons. " + primeiro(R.nomeUser(c.consultorId)) : "") + (c.produto ? " · " + c.produto : "") }} />) : <Vazio t="Nenhum cliente." />}
  </>; }
  return <>
    <div className="mv-sec">🧭 Clientes em andamento (marketing e consultores)</div>
    <div className="mv-stg">{abertos.map(k => { const cc0 = corCliente(R, porSt[k][0]); return <Bloco key={k} l={STATUS_CLIENTE[k]} n={porSt[k].length} cor={RESGATAR.includes(k) ? "#c0392b" : cc0.cor} on={() => setSel({ t: STATUS_CLIENTE[k], l: porSt[k] })} />; })}</div>
    <div className="mv-sec">🏁 Resultado no mês</div>
    <div className="mv-stg">{finais.map(k => { const l = doMes(porSt[k]); return l.length ? <Bloco key={k} l={STATUS_CLIENTE[k]} n={l.length} cor={/vendido/.test(k) ? "#0f8a5f" : "#c0392b"} on={() => setSel({ t: STATUS_CLIENTE[k] + " (mês)", l })} /> : null; })}</div>
    <div className="mv-sec">☎ Call center e pós-venda</div>
    <div className="mv-stg">
      {ccSt.map(([k, l]) => <Bloco key={k} l={(STATUS as any)[k]?.label || k} n={l.length} cor="#006A3E" on={() => setSel({ t: (STATUS as any)[k]?.label || k, l, cc: true })} />)}
      <Bloco l="Atrasados / críticos" n={ccAtras.length} cor="#c0392b" on={() => setSel({ t: "Atrasados / críticos", l: ccAtras, cc: true })} />
    </div>
  </>;
}

function Eu({ perfil, completa, irTime, irVend }: any) {
  const { R, st, setModal } = useApp() as any;
  const u = R.me();
  const hoje = hojeISO(), de = hoje.slice(0, 8) + "01";
  return <>
    <Notificacoes />
    <TrocarUsuario />
    <div className="mv-perfil"><div className="av">{(u?.nome || "?").replace(/^.*—\s*/, "").slice(0, 1)}</div><div><b>{u?.nome}</b><span>{R.setoresLabel(u)}</span></div></div>
    <div className="mv-sec">Minha conta</div>
    <button className="mv-linha" onClick={() => setModal(<AlterarSenha />)}><b>🔑 Alterar minha senha</b><span>Troque a senha inicial por uma só sua</span></button>
    <button className="mv-linha" onClick={() => setModal(<MeusDados />)} style={!u?.nomeCompleto || !u?.telefone ? { borderLeftColor: "var(--warn)" } : undefined}><b>👤 Meus dados</b><span>{u?.nomeCompleto && u?.telefone ? u.nomeCompleto + " · " + fmtTel(u.telefone) : "Preencha seu nome completo e telefone"}</span></button>
    <button className="mv-linha" onClick={() => setModal(<Configuracoes telas={[]} />)}><b>⚙ Configurações</b><span>Tema claro ou escuro, tamanho do texto e notificações</span></button>
    {irTime && <><div className="mv-sec">Marketing</div><button className="mv-linha" onClick={irTime}><b>🎯 Metas e pagamento do time de marketing</b><span>Meta do dia, bônus, produtividade e aprovação</span></button></>}
    {irVend && <><div className="mv-sec">Vendedores</div><button className="mv-linha" onClick={irVend}><b>👔 Controle dos vendedores</b><span>Horário que atende, almoço, folga da semana, domingos e férias</span></button></>}
    <div className="mv-sec">Aplicativo</div>
    <Instalar />
    {perfil !== "montador" && <button className="mv-linha" onClick={completa}><b>Abrir versão completa</b><span>Todas as telas do sistema (melhor no computador)</span></button>}
    <button className="mv-linha" onClick={() => sair()} style={{ borderLeftColor: "var(--danger)" }}><b>Sair</b><span>Encerrar a sessão neste aparelho</span></button>
  </>;
}

// botão "Instalar" (Android/Chrome) e instrução para iPhone
let promptInstalar: any = null;
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (e: any) => { e.preventDefault(); promptInstalar = e; });
export function Instalar() {
  const [, set] = useState(0);
  const inst = typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const tick = useRef<any>(); useEffect(() => { tick.current = setInterval(() => set(x => x + 1), 1500); return () => clearInterval(tick.current); }, []);
  if (inst) return <div className="mv-ok">✓ Aplicativo instalado neste aparelho</div>;
  if (promptInstalar) return <button className="mv-principal" onClick={async () => { promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; set(x => x + 1); }}>📲 Instalar o aplicativo</button>;
  return <div className="mv-dica">{ios ? <>No iPhone: toque em <b>Compartilhar</b> (quadrado com seta) e depois em <b>Adicionar à Tela de Início</b>.</> : <>No Android: toque no menu <b>⋮</b> do Chrome e em <b>Instalar aplicativo</b> (ou "Adicionar à tela inicial").</>}</div>;
}

// ---------- modo de teste: a Gestão entra como outro usuário ----------
function Simulando() {
  const { toast } = useApp() as any;
  const sim = simulacao();
  const [ind, setInd] = useState(false);
  if (!sim) return null;
  return <div className="mv-sim">🧪 Teste: você está como <b>{sim.comoNome || "outro usuário"}</b>
    <button disabled={ind} onClick={async () => { setInd(true); try { await voltarGestao(); } catch (e: any) { toast(e.message); setInd(false); } }}>{ind ? "Voltando…" : "Voltar para " + primeiro(sim.nome)}</button></div>;
}
function TrocarUsuario() {
  const { R, st, toast } = useApp() as any;
  const sim = simulacao();
  const [ind, setInd] = useState(false);
  const [q, setQ] = useState("");
  if (!((R.ehGestao() || sim) && st.config.modoTeste !== false)) return null;
  const lista = st.usuarios.filter((u: any) => u.ativo && u.id !== R.currentUserId && (!q || (u.nome + " " + R.setoresLabel(u)).toLowerCase().includes(q.toLowerCase()))).sort((a: any, b: any) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
  const trocar = async (u: any) => { setInd(true); try { await entrarComo(u.id, u.nome, R.me()?.nome || ""); } catch (e: any) { toast(e.message); setInd(false); } };
  return (
    <div className="mv-bloco" style={{ marginTop: 0, marginBottom: 12 }}>
      <div className="mv-bloco-t">🧪 Entrar como outro usuário (teste)</div>
      {sim && <button className="mv-principal" disabled={ind} onClick={async () => { setInd(true); try { await voltarGestao(); } catch (e: any) { toast(e.message); setInd(false); } }}>Voltar para {sim.nome}</button>}
      <input placeholder="Buscar: consultor, vendedor, nome…" value={q} onChange={e => setQ(e.target.value)} />
      <div className="mv-usuarios">{ind ? <div className="mv-status">Trocando…</div> : lista.map((u: any) => (
        <button key={u.id} className="mv-linha" onClick={() => trocar(u)}><b>{u.nome}</b><span>{R.setoresLabel(u)}</span></button>))}</div>
    </div>
  );
}
