import { telasDoMenu, itemDaTela } from "../lib/menuNovo";
import BuscaCliente from "./BuscaCliente";
import { NotifPC } from "../comp/NotifPC";
import { MtWhats, CkWhats, AsWhats, CcWhats } from "./MtWhats";
import SuporteMontagem, { useSuporteN } from "../comp/Suporte";
import { MtAvulsos } from "../comp/AvulsoNovo";
import { MtMassa } from "./MontagemMassa";
import { MtQuadro } from "./MontagemQuadro";
import { SinoAvisos } from "../comp/Avisos";
import AlertaMedidaCk from "../comp/AlertaMedidaCk";
import { ChatFlutuante } from "../comp/Chat";
import { BotaoAssistente } from "../comp/Assistente";
import EncontrarVendas360 from "./EncontrarVendas360";
import VendasConsultores from "./VendasConsultores";
import ConfirmacaoVendas from "./ConfirmacaoVendas";
import ConsultaProduto from "./ConsultaProduto";
import Negociacao from "./Negociacao";
import MontagemAgend from "./MontagemAgend";
import RhPonto from "./RhPonto";
import RhFuncionarios from "./RhFuncionarios";
import RhGestao from "./RhGestao";
import RhFerias from "./RhFerias";
import PainelGeral from "./PainelGeral";
import AgendaDono from "./AgendaDono";
import RhConsultaDia from "./RhConsultaDia";
import Presenca from "./Presenca";
import Anuncios from "./Anuncios";
import Orquestrador from "./Orquestrador";
import OrquestradorVisual from "./OrquestradorVisual";
import PainelOrquestrador from "./PainelOrquestrador";
import Galeria from "./Galeria";
import TreinamentoAnuncios from "./TreinamentoAnuncios";
import Qualidade from "./Qualidade";
import AgendaConsultores from "./AgendaConsultores";
import VisitasRealizadas from "./VisitasRealizadas";
import AssistEtapas from "./AssistEtapas";
import MontagemPagamento from "./MontagemPagamento";
import FinPagamentos from "./FinPagamentos";
import Fretes from "./Fretes";
import FretesGestao from "./FretesGestao";
import FretesLancamento from "./FretesLancamento";
import FretesFechamento from "./FretesFechamento";
import MontagemMeus from "./MontagemMeus";
import AgendaVendedores from "./AgendaVendedores";
import ControleVendedores from "./ControleVendedores";
import VendedoresExact from "./VendedoresExact";
import Projeto3D from "./Projeto3D";
import { useEffect, useMemo, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { inicial } from "../lib/regras";
import { entrarComo, sair, simulacao, voltarGestao } from "../lib/teste";
import Nova from "./Nova";
import { Fila, AcompMkt, Direcionamento, Consulta } from "./Listas";
import Definir from "./Definir";
import Operadoras from "./Operadoras";
import { LeadChat, PainelChat, ControleChat } from "../comp/LeadChat";
import Produtividade from "./Produtividade";
import Dashboard from "./Dashboard";
import { Pendencias, Aprovacoes } from "./Pendencias";
import Agenda from "./Agenda";
import { Pessoas, Carteira, Clientes } from "./Pessoas";
import Financeiro from "./Financeiro";
import Atividades from "./Atividades";
import Relatorios from "./Relatorios";
import PosVenda from "./PosVenda";
import PosVendaRapido from "./PosVendaRapido";
import Checklist from "./Checklist";
import Medidas from "./Medidas";
import EncontrarVendas from "./EncontrarVendas";
import Treino from "./Treino";
import { Juridico, SetorFila, listaSetor } from "./Setores";
import { JuridicoDossie } from "./JuridicoDossie";
import { JuridicoContratos } from "./JuridicoContratos";
import Consultores from "./Consultores";
import { MensagensChecklist, ProdutividadeChecklist } from "./PainelChecklist";
import RecuperacaoCk, { AgendaGeralProjetista, ValidacoesDoDia } from "./RecuperacaoCk";
import ChecklistEmMassa from "./ChecklistEmMassa";
import ChecklistCupons from "./ChecklistCupons";
import ProjetistaChecklist from "./ProjetistaChecklist";
import BaseClientes from "./BaseClientes";
import ClientesVisitados from "./ClientesVisitados";
import ImagensMontagem from "./ImagensMontagem";
import { MtFila, MtAgenda, MtMontadores, MtCalendario, MtFinalizados, MtBuscar, MtAnalise, MtAdicionais } from "./MontagemAgendar";
import { AssistMotivo } from "./AssistMotivo";
import { AssistErros } from "./AssistErros";
import { Entregas } from "./Entregas";
import { Jornada } from "./Jornada";
import { SETORES_MENU } from "../lib/regras";
import { Cadastros, Admin } from "./Cadastros";
import Detalhe from "../comp/Detalhe";
import { AlterarSenha, Configuracoes, MeusDados } from "../comp/Modal";
import { menuRecolhido } from "../lib/preferencias";

const DOTS: Record<string, string> = { definir: "dotDefinir", fila: "dotFila", direcionamento: "dotDirecionamento", aprovacoes: "dotAprovacoes", pendencias: "dotPendencias", md_callcenter: "dotMdCC", pv_clientes: "dotPvCli", pv_montadores: "dotPvMont", sup_abertos: "dotSup" };

// 💬 itens de WhatsApp: em verde, com as conversas que têm mensagem não lida
const WA = new Set(["mt_whats", "ck_whats", "lead_chat", "as_whats", "cc_whats"]);
const temDot = (v: string) => !!DOTS[v] || /^st_.+_(fila|mim|cc)$/.test(v) || v === "jur_prazos" || WA.has(v);
export default function Shell() {
  const { R, st, view, irPara, detalheId, modal, setModal, toast } = useApp();
  const sim = simulacao();
  // menu do usuário no rodapé da barra lateral: sempre começa recolhido (abre clicando no nome)
  // e recolhe sozinho ao escolher uma opção ou trocar de tela — não fica guardado aberto.
  const [peAberto, setPeAberto] = useState(false);
  const alternaPe = () => setPeAberto(v => !v);
  useEffect(() => { setPeAberto(false); }, [view, modal]);
  const podeTestar = (R.ehGestao() || !!sim) && st.config.modoTeste !== false;
  const [trocando, setTrocando] = useState(false);
  async function trocar(id: string) {
    if (!id) return;
    const alvo = st.usuarios.find(u => u.id === id);
    setTrocando(true);
    try { await entrarComo(id, alvo?.nome || "", R.me()?.nome || ""); }
    catch (e: any) { toast(e.message); setTrocando(false); }
  }
  async function voltar() { setTrocando(true); try { await voltarGestao(); } catch (e: any) { toast(e.message); setTrocando(false); } }
  const G = R.menuPerfil();
  const existe = telasDoMenu(G).includes(view);
  const telaInicial = R.oculto("so_anuncios") ? (G[0]?.itens[0]?.[0] || "dashboard") : "dashboard";
  const atual = existe ? view : telaInicial;
  const grupoDe = (v: string) => (itemDaTela(G, v)?.g || G[0]).g;
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set([grupoDe(atual)]));
  const [mini, setMini] = useState(() => menuRecolhido());
  const [mob, setMob] = useState(false);

  useEffect(() => { if (!existe) irPara(telaInicial); }, [existe]);
  useEffect(() => { setAbertos(new Set([grupoDe(atual)])); }, [atual]);

  const u = R.me()!;
  const nSup = useSuporteN();
  const [waN, setWaN] = useState<any>({});
  useEffect(() => { const ler = () => { if (!document.hidden) sb.rpc("wa_nao_lidas").then(({ data }: any) => data && setWaN(data), () => null); };
    ler(); const t = setInterval(ler, 30000); return () => clearInterval(t); }, []);
  const contagens = useMemo(() => {
    const n: Record<string, number> = { mt_whats: Number(waN.mtm ?? waN.mt) || 0, as_whats: Number(waN.as) || 0, cc_whats: Number(waN.cc) || 0, ck_whats: Number(waN.ck) || 0, lead_chat: Number(waN.mk) || 0 };
    n.fila = R.state.chamados.filter(c => R.doCC(c) && R.naMinhaFila(c) && (c.status === "aberta" || c.status === "tratativa" || (c.status === "informar" && R.ehCallcenter()))).length;
    n.direcionamento = R.pendentesDirecionamento().length;
    { const hj = new Date(); const hoje = hj.getFullYear() + "-" + String(hj.getMonth() + 1).padStart(2, "0") + "-" + String(hj.getDate()).padStart(2, "0");
      n.definir = R.podeEditarAgenda() ? R.state.chamados.filter(c => R.domMarketing(c) && c.setorDestino === "suporte_consultores" && !c.atendenteId && R.podeVer(c) && R.statusClienteDe(c) === "agendado_loja" && R.precisaDefinirVendedor(c) && String(c.dataLoja || c.criadoEm || "").slice(0, 10) >= "2026-10-14" && !(c.dataLoja && String(c.dataLoja).slice(0, 10) < hoje)).length : 0; }
    n.aprovacoes = R.ehGestao() ? R.pendenciasGestao().total : 0;
    n.pendencias = R.minhasPendencias().total;
    const pvAb = R.state.chamados.filter(c => c.tipo === "posvenda" && ["aberta", "tratativa"].includes(c.status) && R.podeVer(c));
    n.pv_clientes = pvAb.filter(c => ((c as any).posvenda?.origem || "cliente") !== "montador").length;
    n.sup_abertos = nSup;
    n.pv_montadores = pvAb.filter(c => (c as any).posvenda?.origem === "montador").length;
    SETORES_MENU.forEach(([id]) => { n["st_" + id + "_fila"] = listaSetor(R, R.state, id, "fila").length; n["st_" + id + "_mim"] = listaSetor(R, R.state, id, "mim").length; });
    n.st_checklist_cc = listaSetor(R, R.state, "checklist", "cc").length;
    { const lim = new Date(); lim.setDate(lim.getDate() + 3); const li = lim.toISOString().slice(0, 10); n.jur_prazos = R.state.chamados.filter((c: any) => c.tipo === "juridico" && c.status !== "concluida" && R.podeVer(c) && (c.tratativa?.juridico?.prazo || "") && c.tratativa.juridico.prazo <= li).length; }
    n.md_callcenter = R.state.chamados.filter(c => c.tipo === "solicitacao_medida" && ["aberta", "tratativa"].includes(c.status) && R.podeVer(c)).length;
    return n;
  }, [R, nSup, waN]);

  // item do menu da tela aberta (a tela pode ser uma aba de um item) — a trilha mostra grupo › item › aba
  const achado = itemDaTela(G, atual);
  const abasAtual: [string, string][] | null = achado?.it[2] || null;
  const abaAtual = abasAtual ? abasAtual.find(t => t[0] === atual) : null;
  const itemAtual = achado ? { g: achado.g.g, v: achado.it[0], l: achado.it[1] + (abaAtual ? " › " + abaAtual[1] : "") } : null;
  const somaItem = (it: any[]) => (it[2] ? it[2].map((t: string[]) => t[0]) : [it[0]]).reduce((t: number, v: string) => t + (temDot(v) && !v.endsWith("_mim") ? contagens[v] || 0 : 0), 0);

  const clicarGrupo = (g: string) => setAbertos(prev => { const n = new Set(prev); if (n.has(g)) n.delete(g); else n.add(g); return n; });
  const clicarItem = (v: string, g: string, abas?: [string, string][]) => {
    // item com abas: volta para a última aba usada nele
    if (abas) { let u = ""; try { u = localStorage.getItem("a360-aba-" + v) || ""; } catch { /* */ } if (abas.some(t => t[0] === u)) v = u; }
    setAbertos(new Set([g])); irPara(v);
    if (window.innerWidth <= 900) setMob(false);
  };

  return (
    <div id="telaApp">
      <div className={"backdrop" + (mob ? " on" : "")} id="backdrop" onClick={() => setMob(false)}></div>
      <div className="app">
        <aside className={"side" + (mini ? " mini" : "") + (mob ? " abertoMob" : "")} id="side">
          <div className="side-topo"><img className="mark-img" src="/logo.png" alt="" /><div className="side-nome">ALIANÇA 360<span>Aliança Móveis</span></div></div>
          <div className="side-rolar" id="tabs">
            {G.map((gr: any) => {
              const aberto = abertos.has(gr.g);
              const soma = gr.itens.reduce((t: number, it: any[]) => t + (WA.has(it[0]) && !it[2] ? 0 : somaItem(it)), 0);
              return (
                <div key={gr.g} className={"grupo" + (aberto ? " aberto" : "")} data-g={gr.g}>
                  <div className="gcab" onClick={() => clicarGrupo(gr.g)}>
                    <span className="ic">{gr.ic}</span><span className="lbl">{gr.g}</span>
                    {soma > 0 && <span className={"dot grp" + (aberto ? "" : " cinza")} style={{ display: "inline-block" }}>{soma}</span>}
                    <span className="seta" aria-hidden="true">›</span>
                  </div>
                  <div className="sub">
                    {gr.itens.map((item: any[]) => { const [v, l, abas] = item; const n = somaItem(item);
                      const on = v === atual || !!(abas && abas.some((t: string[]) => t[0] === atual));
                      return (
                      <div key={v} className={"it" + (on ? " on" : "")} onClick={() => clicarItem(v, gr.g, abas)}>
                        <span className="pt" style={WA.has(v) ? { background: "#25D366" } : undefined}></span><span className="it-l" style={WA.has(v) ? { color: "#1AA06D", fontWeight: 800 } : undefined}>{semIcone(l)}</span>
                        {n > 0 && <span className="dot" id={abas ? undefined : DOTS[v] || "dot_" + v} title={WA.has(v) ? "conversas com mensagem não lida" : undefined} style={{ display: "inline-block", ...(WA.has(v) ? { background: "#25D366", color: "#fff" } : {}) }}>{n}</span>}
                      </div>); })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="side-pe">
            <div className="side-av" id="sideAv" style={{ cursor: "pointer" }} onClick={alternaPe}>{inicial(u.nome.includes("— ") ? u.nome.split("— ")[1] : u.nome)}</div>
            <div className="side-txt" style={{ flex: 1, minWidth: 0 }}>
              <div onClick={alternaPe} title={peAberto ? "Recolher" : "Expandir: meus dados, senha, sair"} style={{ cursor: "pointer", display: "flex", alignItems: "flex-start", gap: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}><b id="sideNome">{u.nome}</b><span id="sideSetor">{R.setoresLabel(u)}</span></div>
                <span className={"pe-seta" + (peAberto ? " on" : "")}>›</span>
              </div>
              {sim && !peAberto && <button onClick={voltar} disabled={trocando} style={{ ...estiloBtSide, color: "#7A4E00", borderColor: "#EBC570" }}>← Voltar para {sim.nome}</button>}
              {peAberto && <>
              <button onClick={() => setModal(<MeusDados />)} style={estiloBtSide}>Meus dados{!u.nomeCompleto || !u.telefone ? " ⚠️" : ""}</button>
              <button onClick={() => setModal(<Configuracoes telas={G.flatMap((g: any) => g.itens.flatMap((it: any[]) => it[2] ? it[2].map((t: string[]) => [t[0], g.g + " · " + semIcone(it[1]) + " · " + t[1]] as [string, string]) : [[it[0], g.g + " · " + it[1]] as [string, string]]))} />)} style={estiloBtSide}>⚙ Configurações</button>
              <button id="btSair" onClick={() => setModal(<AlterarSenha />)} style={estiloBtSide}>Alterar minha senha</button>
              {podeTestar && (
                <select value="" disabled={trocando} onChange={e => trocar(e.target.value)} style={{ ...estiloBtSide, appearance: "auto" }} title="Modo de teste: entrar como outro usuário">
                  <option value="">{trocando ? "Trocando…" : "Entrar como… (teste)"}</option>
                  {st.usuarios.filter(x => x.ativo && x.id !== R.currentUserId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })).map(x => <option key={x.id} value={x.id}>{x.nome} · {R.setoresLabel(x)}</option>)}
                </select>
              )}
              {sim && <button onClick={voltar} disabled={trocando} style={{ ...estiloBtSide, color: "#7A4E00", borderColor: "#EBC570" }}>← Voltar para {sim.nome}</button>}
              <button id="btSair2" className="btSair" onClick={() => sair()} style={estiloBtSide}>← Sair</button>
              </>}
            </div>
          </div>
        </aside>
        <div className="main-col">
          <div className="barra-topo">
            <button className="hb" id="btMenu" title="Recolher menu" onClick={() => { if (window.innerWidth <= 900) setMob(m => !m); else setMini(m => !m); }}>☰</button>
            <div className="trilha"><span id="trGrupo">{itemAtual ? itemAtual.g : "Pessoal"}</span><b id="trItem">{itemAtual ? semIcone(itemAtual.l) : "Dashboard"}</b></div>
            {sim && <div style={{ marginLeft: 16, fontSize: 12, background: "var(--warn-bg)", color: "var(--warn)", border: "1px solid var(--warn)", borderRadius: 8, padding: "4px 10px" }}>Modo de teste: você está como <b>{R.me()?.nome}</b> · <a href="#" onClick={e => { e.preventDefault(); voltar(); }} style={{ color: "inherit" }}>voltar para {sim.nome}</a></div>}
            {/* 🔎 busca única no topo, para todo mundo */}
            {telasDoMenu(G).includes("busca_cliente") && <form className="busca-topo" onSubmit={e => { e.preventDefault(); const t = String(new FormData(e.currentTarget).get("q") || "").trim(); if (t.length >= 3) { irPara("busca_cliente", { busca: t, em: Date.now() }); (e.currentTarget as HTMLFormElement).reset(); } }}>
              <input name="q" placeholder="🔎 Buscar cliente: nome, telefone, CPF, venda ou O.S." aria-label="Buscar cliente" />
            </form>}
            <div className="topo-acoes">
              <BotaoAssistente />
              <ChatFlutuante />
              <SinoAvisos />
            </div>
          </div>
          <main>
            {abasAtual && <div className="abas-menu" role="tablist">
              {abasAtual.map(([v, l]) => { const n = temDot(v) && !v.endsWith("_mim") ? contagens[v] || 0 : 0; return (
                <button key={v} role="tab" aria-selected={v === atual} className={"aba-menu" + (v === atual ? " on" : "")}
                  onClick={() => { try { localStorage.setItem("a360-aba-" + achado!.it[0], v); } catch { /* */ } irPara(v); }}>
                  {semIcone(l)}{n > 0 && <span className="dot" style={{ display: "inline-block", marginLeft: 6, ...(WA.has(v) ? { background: "#25D366", color: "#fff" } : {}) }}>{n}</span>}
                </button>); })}
            </div>}
            <NotifPC />
            <AlertaMedidaCk />
            {(atual === "nova" || atual === "novocli" || atual.startsWith("novopv")) && <Nova key={atual} escopo={atual === "novocli" ? "mkt" : atual.startsWith("novopv") ? "pv" : "cc"} pvFixo={atual === "novopv_mont" ? "montador" : atual.startsWith("novopv") ? "cliente" : undefined} />}
            {atual === "fila" && <Fila />}
            {atual === "acompmkt" && <AcompMkt />}
            {atual === "direcionamento" && <Direcionamento />}
            {atual === "definir" && <Definir />}
            {atual === "consulta" && <Consulta />}
            {atual === "dashboard" && (R.ehProprietario() && R.temAcesso("painel_geral") ? <PainelGeral /> : <Dashboard />)}
            {atual === "pendencias" && <Pendencias />}
            {atual === "aprovacoes" && <Aprovacoes />}
            {atual === "agenda" && <Agenda />}
            {atual === "agenda_dono" && (R.ehProprietario() || R.ehGestao()) && <AgendaDono />}
            {atual === "vendedores" && <Pessoas key="v" qual="vendedores" />}
            {atual === "ctl_vendedores" && <ControleVendedores />}
            {atual === "vend_exact" && <VendedoresExact />}
            {atual === "consultores" && <Pessoas key="c" qual="consultores" />}
            {atual === "carteira" && <Carteira />}
            {atual === "clientes" && <Clientes />}
            {atual === "operadoras" && <Operadoras />}
            {atual === "lead_chat" && <section className="view active"><LeadChat /></section>}
            {atual === "lead_painel" && <section className="view active"><div className="view-head"><div><h2>📊 Painel do chat</h2><p>Mensagens, tempo de resposta e conversas sem resposta.</p></div></div><PainelChat /></section>}
            {atual === "lead_controle" && <section className="view active"><div className="view-head"><div><h2>⚙ Controle do chat</h2><p>Como cada campanha distribui as conversas, quem atende e o que fazer com conversa parada.</p></div></div><ControleChat /></section>}
            {atual === "produtividade" && <Produtividade />}
            {atual === "financeiro" && <Financeiro />}
            {atual === "atividades" && <Atividades />}
            {atual === "cadastros" && <Cadastros />}
            {atual === "admin" && <Admin />}
            {atual === "admin_usuarios" && R.podeUsuarios() && <Admin soUsuarios />}
            {atual === "relatorios" && <Relatorios />}
            {(atual === "posvenda" || atual.startsWith("pv_")) && <PosVenda key={atual} aba={atual === "posvenda" ? "clientes" : atual.slice(3)} />}
            {atual.startsWith("pvr_") && <PosVendaRapido key={atual} aba={atual.slice(4)} />}
            {atual === "ck_produtividade" && <ProdutividadeChecklist />}
            {atual === "ck_mensagens" && <MensagensChecklist />}
            {atual === "ck_recuperacao" && <RecuperacaoCk />}
            {atual === "ck_massa" && <ChecklistEmMassa />}
            {atual === "ck_cupons" && <ChecklistCupons />}
            {atual === "ck_validacoes" && <ValidacoesDoDia />}
            {atual === "ck_agenda_geral" && <AgendaGeralProjetista />}
            {atual === "projetista_ck" && <ProjetistaChecklist />}
            {atual === "projeto3d" && <Projeto3D />}
            {atual === "cli_base" && <BaseClientes />}
            {atual === "cli_visitados" && <ClientesVisitados />}
            {atual === "mt_fila" && <MtFila />}
            {atual === "mt_aguardando" && <MtFila key="ag" tipoIni="etapa:aguardando" />}
            {atual === "mt_atender" && <MtFila key="at" tipoIni="etapa:manual" />}
            {atual === "mt_agendados" && <MtFila key="ok" tipoIni="etapa:agendado" />}
            {atual === "mt_obra" && <MtFila key="ob" tipoIni="indisponivel" />}
            {atual === "mt_agenda" && <MtCalendario />}
            {atual === "mt_calendario" && <MtCalendario />}
            {atual === "mt_montadores" && <MtMontadores />}
            {atual === "mt_finalizados" && <MtFinalizados />}
            {atual === "mt_buscar" && <MtBuscar />}
            {atual === "mt_avulso" && <MtAvulsos />}
            {atual === "mt_massa" && <MtMassa />}
            {atual === "mt_quadro" && <MtQuadro />}
            {atual === "mt_analise" && <MtAnalise />}
            {atual === "mt_imagens" && <ImagensMontagem />}
            {atual === "mt_whats" && <MtWhats />}
            {atual === "as_whats" && <AsWhats />}
            {atual === "cc_whats" && <CcWhats />}
            {atual === "ck_whats" && <CkWhats />}
            {(atual === "sup_abertos" || atual === "sup_resolvidos") && <SuporteMontagem key={atual} resolvidos={atual === "sup_resolvidos"} />}
            {atual === "mt_motivo" && <AssistMotivo />}
            {atual === "mt_erros" && <AssistErros />}
            {atual === "as_etapas" && <AssistEtapas />}
            {atual === "mt_entregas" && <Entregas />}
            {atual === "jornada" && <Jornada />}
            {atual === "busca_cliente" && <BuscaCliente />}
            {atual === "mt_adicionais" && <MtAdicionais />}
            {(atual === "checklist" || (atual.startsWith("ck_") && !["ck_produtividade", "ck_mensagens", "ck_recuperacao", "ck_validacoes", "ck_agenda_geral", "ck_massa"].includes(atual))) && <Checklist key={atual} aba={atual === "checklist" ? "agendar" : atual.slice(3)} />}
            {atual.startsWith("md_") && <Medidas key={atual} aba={atual.slice(3)} />}
            {atual === "encontrar_vendas" && R.podeEncontrarVendas() && <EncontrarVendas />}
            {atual === "montagem_agend" && <MontagemAgend />}
            {atual === "fin_pag" && <FinPagamentos />}
            {atual === "fin_notas" && <FinPagamentos inicio="notas" />}
            {atual === "fin_frete" && <FinPagamentos inicio="frete" />}
            {atual === "fin_cons" && <FinPagamentos inicio="cons" />}
            {atual === "rh_ponto" && <RhPonto />}
            {atual === "rh_funcionarios" && <RhFuncionarios />}
            {atual === "rh_admissao" && <RhFuncionarios abaInicial="adm" />}
            {atual === "rh_gestao" && <RhGestao />}
            {atual === "painel_geral" && R.temAcesso("painel_geral") && <PainelGeral />}
            {atual === "rh_ferias" && <RhFerias />}
            {atual === "rh_consulta_dia" && <RhConsultaDia />}
            {atual === "ce_agenda" && <AgendaConsultores />}
            {(atual === "presenca" || atual === "presenca_porta") && R.temPresenca() && <Presenca key={atual} novoPorta={atual === "presenca_porta"} />}
            {atual === "qualidade" && R.veQualidade() && <Qualidade />}
            {atual === "anuncios" && R.veAnuncios() && <section className="view active anx"><div className="view-head"><div><h2>Anúncios</h2><p>Investimento e resultado das campanhas do Meta (Instagram/Facebook) e do Google, e o que viraram no 360. Dados do Reportei.</p></div></div><Anuncios /></section>}
            {atual === "galeria_anuncios" && R.veAnuncios() && <section className="view active anx"><div className="view-head"><div><h2>Galeria</h2><p>Logos, arquivos (fotos reais), peças geradas pela IA e as vozes autorizadas. Daqui saem as peças dos anúncios.</p></div></div><Galeria /></section>}
            {atual === "treino_anuncios" && R.veAnuncios() && <section className="view active anx"><div className="view-head"><div><h2>Treinamento</h2><p>Como funciona cada agente, cada etapa e cada ação da operação de anúncios — e os ajustes de cada agente.</p></div></div><TreinamentoAnuncios /></section>}
            {atual === "orquestrador_visual" && R.veAnuncios() && <section className="view active anx"><OrquestradorVisual /></section>}
            {atual === "orquestrador" && R.veAnuncios() && <section className="view active anx"><PainelOrquestrador /></section>}
            {atual === "orquestrador_lista" && R.veAnuncios() && <section className="view active anx"><div className="view-head"><div><h2>Lista do Orquestrador</h2><p>A equipe de agentes de IA dos anúncios. Você dá a direção, o Diretor distribui o trabalho, e as peças chegam aqui revisadas para você aprovar. Nada vai para o Meta/Google sem a sua aprovação.</p></div></div><Orquestrador /></section>}
            {atual === "ce_realizadas" && <VisitasRealizadas />}
            {atual === "ce_vendas" && (R.ehGestao() || R.mySetores().includes("marketing_supervisao")) && <VendasConsultores />}
            {atual === "montagem_pag" && <MontagemPagamento />}
            {atual === "fretes" && <Fretes />}
            {atual === "fretes_gestao" && <FretesGestao />}
            {atual === "fretes_lanc" && <FretesLancamento />}
            {atual === "fretes_fech" && <FretesFechamento />}
            {atual === "montagem_meus" && <MontagemMeus />}
            {atual === "agenda_vendedores" && <AgendaVendedores />}
            {atual === "encontrar_vendas360" && R.podeEncontrarVendas() && <EncontrarVendas360 />}
            {atual === "confirmacao_vendas" && R.podeEncontrarVendas() && <ConfirmacaoVendas />}
            {atual === "consulta_produto" && R.podeConsultaProduto() && <ConsultaProduto />}
            {atual === "negociacao" && R.podeNegociacao() && <section className="view active cp"><Negociacao /></section>}
            {atual === "treino" && <Treino />}
            {atual.startsWith("st_") && (() => { const m = atual.match(/^st_(.+)_([a-z]+)$/); return m ? <SetorFila key={atual} setor={m[1]} aba={m[2]} /> : null; })()}
            {atual === "jur_dossie" && <JuridicoDossie />}
            {atual === "jur_contratos" && <JuridicoContratos />}
            {atual.startsWith("jur_") && !["jur_dossie", "jur_contratos"].includes(atual) && <Juridico key={atual} aba={atual.slice(4)} />}
            {atual.startsWith("ce_") && !["ce_agenda", "ce_realizadas", "ce_vendas"].includes(atual) && <Consultores key={atual} aba={atual.slice(3)} />}
          </main>
        </div>
      </div>
      {detalheId && <Detalhe id={detalheId} />}
      {modal}
    </div>
  );
}
const estiloBtSide: React.CSSProperties = {};
/** menu sem enfeite: o ícone fica só no grupo */
const semIcone = (l: string) => l.replace(/^[^\p{L}\d]+/u, "");
