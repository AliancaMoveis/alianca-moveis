// 🔧 Montagem no 360 — fase de teste (só com o acesso "montagem_360").
//
// Três telas, cada uma no seu item de menu:
//   · Fila a agendar      → a coluna "Pendente agendamento" do Exact, com a ficha do cliente
//   · Agenda da montagem  → por dia (como a agenda do checklist) e por montador
//   · Calendário          → espelho do calendário de montagem do Exact (só leitura) + o que o 360 agendou, em Dia/Semana/Mês
//   · Montadores          → o que cada um monta, capacidade e bloqueios
//   · Tickets finalizados → o que o 360 finalizou (ex.: montagem realizada pelo próprio cliente)
//
// Escrita no Exact: só para as O.S. liberadas no banco (mt_exact_escrever ou mt_exact_teste_os).
// Agendar vira evento na agenda da montagem do Exact; "montagem realizada pelo cliente" muda a
// O.S. para FINALIZADO lá. Nada dispara pela Kommo.
//
// Cores, como ficou definido: projetado = roxo, linha pronta = verde.
import { ViagensMontadores } from "../comp/ViagensMontadores";
import { ComprovantesOS, VerAnexos } from "../comp/Comprovantes";
import { SuporteDaOs } from "../comp/Suporte";
import { createPortal } from "react-dom";
import ControleWhats from "../comp/ControleWhats";
import { ETAPAS, PlacaAnalise, nomeCat, ordemCat, useEtapasAnalise } from "../comp/EtapasMontagem";
import { AcoesMont, RespostaMont, sitForm, useFormMont } from "../comp/FormMontadorEquipe";
import { DURACOES, passaDuracao, zonasTxt, Nivel, NIVEL, horarios } from "../comp/OSFiltros";
import { Conversa } from "../comp/Conversa";
import { useEffect, useMemo, useRef, useState } from "react";
import { FecharAgendaMont } from "./MontagemQuadro";
import { useApp } from "../estado";
import { A, agendarComConfirma } from "../lib/acoes";
import FotoTatico from "../comp/FotoTatico";
import { fmtDate, fmtDateTime, fmtMoeda } from "../lib/regras";
import { interpretar, cabe, horaDoPedido, brData } from "../lib/interpretarResposta";
import { fmtTel } from "../lib/baseClientes";
import { FotoViewer } from "../comp/Fotos";
import { sb } from "../lib/supabase";
import VerPromob3D from "../comp/VerPromob3D";
import { Fabrica } from "../comp/Fabrica";

export const COR: Record<string, string> = { projetado: "#7a5bb5", pronta: "#1f9c7a", misto: "#b45309" };
const CLASSE: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Projetado + linha pronta" };
const TIPO: Record<string, string> = { normal: "Normal", assistencia: "Assistência", avulsa: "Avulsa" };
const ETAPA: Record<string, string> = { a_agendar: "a agendar", aguardando: "data a confirmar (aguardando o cliente)", agendado: "agendado", realizado: "realizado", outra_data: "cliente pediu outra data", local_nao_pronto: "local não está pronto",
  manual: "cliente respondeu — atender", sem_resposta: "sem resposta — data liberada", ligar: "ligar para o cliente", cancelado: "não precisa de montagem" };
const MONTA: Record<string, string> = { projetado: "só projetado", pronta: "só linha pronta", ambos: "projetado e linha pronta" };
const DIAS_SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const hoje = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const maisDias = (d: string, n: number) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const faixa = (dias: string[]) => !dias?.length ? "" : dias.length === 1 ? fmtDate(dias[0]) : fmtDate(dias[0]) + " a " + fmtDate(dias[dias.length - 1]) + " · " + dias.length + " dias";
const soDig = (x: any) => String(x || "").replace(/\D/g, "");

/** o selo colorido da classe — é o que separa projetado de linha pronta na tela inteira; com a O.S., diz também a fábrica do projetado */
export function SeloClasse({ c, pequeno, os }: { c?: string; pequeno?: boolean; os?: any }) {
  if (!c) return <span className="pill" title="o Exact não trouxe produto nesta O.S.">classe não identificada</span>;
  const cor = COR[c] || "var(--ink-faint)";
  return <><span className="pill" style={{ background: cor + "22", color: cor, border: "1px solid " + cor + "66", fontWeight: 800, fontSize: pequeno ? 11 : 12 }}>
    {c === "projetado" ? "🪵 " : c === "misto" ? "🧩 " : "📦 "}{CLASSE[c] || c}</span>{os ? <> <Fabrica os={os} c={c} /></> : null}</>;
}

/* ══════════════════════════════════════════════════════ 1 · FILA A AGENDAR */
const TITULO_FILA: Record<string, [string, string]> = {
  "etapa:aguardando": ["📨 Aguardando resposta", "Mensagem enviada e data reservada — esperando o cliente. Quem não responde em 24 h volta sozinho para a fila."],
  "etapa:manual": ["💬 Responderam — atender", "Escreveram em vez de apertar o botão: leia, confirme, ofereça nova data ou finalize o atendimento."],
  "etapa:agendado": ["✅ Agendados", "Montagens confirmadas, ainda não realizadas."],
  "indisponivel": ["🏗 Em obra / indisponível", "Fora da fila a agendar — acompanhar até o cliente liberar."] };
export function MtFila({ tipoIni = "" }: { tipoIni?: string } = {}) {
  const { toast } = useApp() as any;
  const [tipo, setTipo] = useState(tipoIni);       // "" = Todas
  const [classe, setClasse] = useState("");
  const [q, setQ] = useState("");
  const [ordem, setOrdem] = useState<"antigas" | "novas">("antigas");
  const [de, setDe] = useState("");               // dia da entrega: de … até
  const [ate, setAte] = useState("");
  const [lista0, setLista] = useState<any[] | null>(null);
  const [dur, setDur] = useState("");              // duração da montagem (mesmo filtro do agendamento em massa)
  const [fMont, setFMont] = useState("");        // aba "com montador": só as de um montador
  useEffect(() => { if (tipo !== "assist_mont") setFMont(""); }, [tipo]);
  // 💰 filtro por valor pago ao montador (e ordem pelo maior valor)
  const [vMin, setVMin] = useState(""), [vMax, setVMax] = useState(""), [porValor, setPorValor] = useState(false);
  const lista1 = lista0 === null ? null : lista0.filter((o: any) => passaDuracao(o.horas, dur) && (!fMont || o.montador === fMont)
    && (!vMin || Number(o.valor || 0) >= Number(vMin)) && (!vMax || Number(o.valor || 0) <= Number(vMax)));
  const lista = lista1 && porValor ? [...lista1].sort((a: any, b: any) => Number(b.valor || 0) - Number(a.valor || 0)) : lista1;
  // montadores donos das assistências que voltaram (com quantas cada um)
  const montsFila: [string, number][] = tipo !== "assist_mont" || !lista0 ? [] : Object.entries(lista0.reduce((m: Record<string, number>, o: any) => { if (o.montador) m[o.montador] = (m[o.montador] || 0) + 1; return m; }, {}))
    .sort((a: any, b: any) => b[1] - a[1] || a[0].localeCompare(b[0])) as [string, number][];
  const [resumo, setResumo] = useState<any>(null);
  const [ficha, setFicha] = useState<number | null>(null);
  const [respostas, setRespostas] = useState(false);
  const [controle, setControle] = useState(false);
  const [semMont, setSemMont] = useState(false);
  const [nSemMont, setNSemMont] = useState<number | null>(null);
  useEffect(() => { A.mtSemMontagem().then(r => setNSemMont((r || []).length)).catch(() => {}); }, [semMont]);
  const [sinc, setSinc] = useState("");
  // região: cidade → bairro (com quantas O.S. em cada, dentro da aba e da classe escolhidas)
  const [cidade, setCidade] = useState("");
  const [bairro, setBairro] = useState("");
  const [regioes, setRegioes] = useState<any[]>([]);
  const [wres, setWres] = useState<any>({});
  const [podeWhats, setPodeWhats] = useState(false);
  const [msg, setMsg] = useState<any>(null);   // O.S. com a janela "Enviar mensagem" aberta
  useEffect(() => { A.mtPodeWhats().then(v => setPodeWhats(!!v)).catch(() => setPodeWhats(false)); }, []);
  useEffect(() => { A.mtFilaRegioes(tipo, classe).then(r => setRegioes(r || [])).catch(() => setRegioes([])); }, [tipo, classe]);
  const bairros: any[] = (regioes.find((r: any) => r.cidade === cidade) || {}).bairros || [];

  // erro passageiro do banco: mantém a lista que já está na tela e tenta de novo sozinha (5 s, 15 s, 30 s…)
  const [falha, setFalha] = useState("");
  const tRetry = useRef<any>(null);
  const carregar = async (tent = 0) => {
    clearTimeout(tRetry.current);
    if (tent === 0) setLista(null);
    try {
      const [l, r, w] = await Promise.all([A.mtFila(tipo, classe, q, 600, ordem, de || null, ate || null, cidade, bairro), A.mtFilaResumo().catch(() => null), A.mtWhatsResumo().catch(() => ({}))]);
      setLista(l || []); if (r) setResumo(r); setWres(w || {}); setFalha("");
    } catch (e: any) {
      const espera = Math.min(60, [5, 15, 30, 60][tent] || 60);
      setFalha(`${e.message} — tentando de novo em ${espera} s…`);
      setLista(l => l === null ? [] : l);
      tRetry.current = setTimeout(() => carregar(tent + 1), espera * 1000);
    }
  };
  useEffect(() => () => clearTimeout(tRetry.current), []);
  useEffect(() => { const t = setTimeout(carregar, q ? 400 : 0); return () => clearTimeout(t); }, [tipo, classe, q, ordem, de, ate, cidade, bairro]);

  const atualizarDoExact = async () => {
    setSinc("Lendo o quadro do Exact… isso leva até um minuto.");
    try {
      const req = await A.mtSincronizar();
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 3000));
        const r = await A.mtExactResultado(req);
        if (!r) continue;
        if (r.erro) { setSinc("Não deu: " + r.erro); return; }
        setSinc(`Fila atualizada: ${r.lidos} O.S. no Exact · ${r.novos} novas aqui · ${r.saiu} saíram da fila.`);
        carregar(); return;
      }
      setSinc("O Exact demorou demais para responder. Tente de novo daqui a pouco.");
    } catch (e: any) { setSinc("Não deu: " + e.message); }
  };

  return <section className="view active" id="view-mt-fila">
    <div className="view-head"><div><h2>{TITULO_FILA[tipoIni]?.[0] || "🔧 Fila a agendar"}</h2>
      {TITULO_FILA[tipoIni] && <p>{TITULO_FILA[tipoIni][1]}</p>}
      <p>A coluna <b>Pendente agendamento</b> do Exact. Clique no cliente para abrir a ficha com endereço de entrega, valor do montador, produtos e imagens. O que for agendado aqui vai junto para o Exact. Filtre por <b>cidade e bairro</b> para montar a rota do montador.</p></div></div>
    <AlertaExact abrir={setFicha} />

    {resumo && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginBottom: 12 }}>
      {([["normal", "📋 Para agendar", Number(resumo.total || 0) + Number(wres.sem_resposta || 0), "#486356", "inclui quem não respondeu em 24 h (volta sozinho)"],
         ["etapa:aguardando", "📨 Aguardando resposta", wres.aguardando, "#2F86CC", "mensagem enviada, data reservada"],
         ["etapa:manual", "💬 Responderam — atender", wres.manual, "#dc2626", "escreveram em vez de apertar o botão"],
         ["etapa:agendado", "✅ Agendados", wres.agendado, "#15803d", wres.escreveram_agendados ? wres.escreveram_agendados + " escreveram depois — finalizar" : "confirmados, a montar"],
         ["etapa:outra_data", "🔁 Pediram nova data", wres.outra_data, "#b45309", ""],
         ["etapa:ligar", "📞 Ligar", wres.ligar, "#7c3aed", "não responderam 2 vezes"],
         ["indisponivel", "🏗 Em obra / indisponível", resumo.indisponivel, "#92400e", "fora da fila — acompanhar"]] as [string, string, number, string, string][]).map(([k, t, n, c, sub]) =>
        <button key={k} onClick={() => setTipo(k)} style={{ textAlign: "left", background: tipo === k ? c : "#fff", color: tipo === k ? "#fff" : c, border: "2px solid " + c, borderRadius: 12, padding: "8px 12px", cursor: "pointer" }}>
          <div style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.1 }}>{n || 0}</div>
          <div style={{ fontWeight: 800, fontSize: 13 }}>{t}</div>
          {sub && <div style={{ fontSize: 11, opacity: .8 }}>{sub}</div>}
        </button>)}
    </div>}

    {resumo && <div className="chips" style={{ marginBottom: 10 }}>
      {([["", "Todas", resumo.total], ["normal", "Normais", resumo.normal], ["assist_sem", "Assistências sem montador", resumo.assist_sem], ["assist_mont", "🧰 Assistências entregues · com montador", resumo.assist_mont], ["avulsa", "Avulsas", resumo.avulsa], ["alta", "🔺 Alta prioridade", resumo.alta], ["indisponivel", "🏗 Em obra / indisponível — acompanhar (fora da fila)", resumo.indisponivel]] as [string, string, number][]).map(([k, nome, n]) =>
        <button key={k} className={"chip" + (tipo === k ? " on" : "")} onClick={() => setTipo(k)}>{nome} <span className="n">{n || 0}</span></button>)}
      <span className="chip" style={{ color: COR.projetado }}>🪵 Projetado <span className="n">{resumo.projetado || 0}</span></span>
      <span className="chip" style={{ color: COR.pronta }}>📦 Linha pronta <span className="n">{resumo.pronta || 0}</span></span>
      <span className="chip" style={{ color: COR.misto }}>🧩 Misto <span className="n">{resumo.misto || 0}</span></span>
      <span className="chip">⚠️ Endereço a conferir <span className="n">{resumo.conflito || 0}</span></span>
      <span className="hint">espelho de {resumo.espelho ? fmtDateTime(resumo.espelho) : "—"}</span>
    </div>}
    {<div className="chips" style={{ marginBottom: 10 }}>
      <span className="hint" style={{ alignSelf: "center" }}>📲 WhatsApp:</span>
      <button className="chip" style={{ color: "#15803d", fontWeight: 800, borderColor: "#86efac", background: "#f0fdf4" }} onClick={() => setRespostas(true)}>✅ Clientes que confirmaram</button>
      <button className="chip" style={{ color: "#1d4ed8", fontWeight: 800, borderColor: "#bfdbfe", background: "#eff6ff" }} onClick={() => setControle(true)}>📊 Mensagens enviadas no dia</button>
      <button className="chip" style={{ color: "#486356", fontWeight: 800, borderColor: "#BFE0CE", background: "#F1F8F4" }} onClick={() => setSemMont(true)}>🚫 Não precisam da montagem{nSemMont ? <span className="n">{nSemMont}</span> : null}</button>
      {([["etapa:aguardando", "📨 Data a confirmar", wres.aguardando, "#2F86CC"], ["etapa:manual", "💬 Respondeu — atender", wres.manual, "#dc2626"], ["etapa:outra_data", "🔁 Pediu nova data", wres.outra_data, "#b45309"],
         ["etapa:sem_resposta", "⏳ Sem resposta", wres.sem_resposta, "#b45309"], ["etapa:ligar", "📞 Ligar para o cliente", wres.ligar, "#dc2626"]] as [string, string, number, string][])
        .filter(x => Number(x[2]) > 0).map(([k, nome, n, c]) =>
        <button key={k} className={"chip" + (tipo === k ? " on" : "")} style={{ color: tipo === k ? undefined : c, fontWeight: 700 }} onClick={() => setTipo(tipo === k ? "" : k)}>{nome} <span className="n">{n}</span></button>)}
    </div>}

    <div className="toolbar">
      <div className="search"><input placeholder="Cliente, venda, cidade, bairro ou nº da O.S." value={q} onChange={e => setQ(e.target.value)} /></div>
      <select value={classe} onChange={e => setClasse(e.target.value)} style={{ maxWidth: 210 }}>
        <option value="">Projetado e linha pronta</option><option value="projetado">Só projetado</option>
        <option value="pronta">Só linha pronta</option><option value="misto">Só misto</option>
      </select>
      <select value={cidade} onChange={e => { setCidade(e.target.value); setBairro(""); }} style={{ maxWidth: 230 }} title="região: cidade">
        <option value="">📍 Todas as cidades</option>
        {regioes.map((r: any) => <option key={r.cidade} value={r.cidade}>{r.cidade || "(sem cidade)"} · {r.n}</option>)}
      </select>
      {cidade && <select value={bairro} onChange={e => setBairro(e.target.value)} style={{ maxWidth: 230 }} title="região: bairro">
        <option value="">Todos os bairros ({bairros.length})</option>
        {bairros.map((b: any) => <option key={b.bairro} value={b.bairro}>{b.bairro || "(sem bairro)"} · {b.n}</option>)}
      </select>}
      {cidade && <button className="btn ghost sm" onClick={() => { setCidade(""); setBairro(""); }}>limpar região</button>}
      <select value={dur} onChange={e => setDur(e.target.value)} style={{ maxWidth: 190 }} title="duração da montagem">
        {DURACOES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
      </select>
      <select value={ordem} onChange={e => setOrdem(e.target.value as any)} style={{ maxWidth: 230 }} title="ordem da lista">
        <option value="antigas">⏳ Mais tempo parado primeiro</option><option value="novas">🆕 Mais novas primeiro</option>
      </select>
      <label className="hint" style={{ display: "flex", alignItems: "center", gap: 4 }}>Entrega de
        <input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ maxWidth: 150 }} /></label>
      <label className="hint" style={{ display: "flex", alignItems: "center", gap: 4 }}>até
        <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ maxWidth: 150 }} /></label>
      {(de || ate) && <button className="btn ghost sm" onClick={() => { setDe(""); setAte(""); }}>limpar datas</button>}
      <span className="hint" style={{ display: "flex", alignItems: "center", gap: 4 }}>💰 Valor de
        <input type="number" min={0} step={10} placeholder="R$ mín." value={vMin} onChange={e => setVMin(e.target.value)} style={{ maxWidth: 95 }} /> a
        <input type="number" min={0} step={10} placeholder="R$ máx." value={vMax} onChange={e => setVMax(e.target.value)} style={{ maxWidth: 95 }} /></span>
      <button className={"btn sm" + (porValor ? " primary" : "")} onClick={() => setPorValor(v => !v)} title="ordena pelo valor pago ao montador">{porValor ? "✓ " : ""}Maior valor primeiro</button>
      {(vMin || vMax) && <button className="btn ghost sm" onClick={() => { setVMin(""); setVMax(""); }}>limpar valor</button>}
      <button className="btn sm" onClick={atualizarDoExact}>↻ Atualizar do Exact agora</button>
    </div>
    {tipo === "assist_mont" && <div className="aviso-anexo" style={{ marginBottom: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span>🧰 <b>Assistências entregues aguardando agendamento</b> — a peça foi entregue, a O.S. voltou para a fila e <b>já tem montador definido</b> no Exact. Ao abrir, o montador já vem escolhido: é só pôr na agenda dele. A data que aparece é a antiga (da entrega), que já passou.</span>
      <select value={fMont} onChange={e => setFMont(e.target.value)} style={{ maxWidth: 260 }}>
        <option value="">Todos os montadores ({montsFila.length})</option>
        {montsFila.map(([n, q]) => <option key={n} value={n}>{n} · {q}</option>)}
      </select>
    </div>}
    {sinc && <div className="aviso-anexo" style={{ marginBottom: 10 }}>{sinc}</div>}
    {falha && <div className="aviso-anexo" style={{ marginBottom: 10 }}>⏳ {falha} <button className="btn sm" onClick={() => carregar(0)}>Tentar agora</button></div>}

    {lista === null ? <div className="empty">Carregando a fila…</div>
      : !lista.length && falha ? <div className="empty"><div className="big">Buscando a fila…</div>O banco está demorando para responder; a lista aparece assim que ele voltar.</div>
      : !lista.length ? <div className="empty"><div className="big">Nada nesta gaveta</div>Troque o tipo ou a busca.</div>
      : <div className="list">
        <div className="hint" style={{ marginBottom: 6 }}>{lista.length} O.S.{lista.length >= 600 ? " (mostrando as 600 primeiras — refine pelo filtro)" : ""}</div>
        {lista.map((o: any) => {
          const dias = Number(o.idade) || 0;
          const cor = dias >= 90 ? "#c0392b" : dias >= 30 ? "#b45309" : "#1f7a4d";
          return <div key={o.id} className="cli-row" onClick={() => setFicha(o.id)}
            style={{ borderLeft: "4px solid " + (COR[o.classe] || "transparent"), display: "flex", gap: 14, alignItems: "center" }}>
            <div style={{ minWidth: 118, textAlign: "center", borderRight: "1px solid var(--line)", paddingRight: 12 }} title="dia da entrega (entrada na fila do Exact)">
              <div className="hint" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: ".04em" }}>Entrega</div>
              <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.1 }}>{o.entrega ? fmtDate(o.entrega) : "—"}</div>
              <div style={{ marginTop: 4, fontWeight: 800, fontSize: 12, color: cor, background: cor + "1a", borderRadius: 999, padding: "2px 8px", display: "inline-block" }}>
                {dias === 0 ? "entrou hoje" : dias === 1 ? "1 dia parado" : dias + " dias parados"}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="nome">{o.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {o.externo || o.id}{o.venda ? " · venda " + o.venda : ""}</small>
                {o.etapa && o.etapa !== "a_agendar" && <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: ["manual", "ligar"].includes(o.etapa) ? "#fee2e2" : o.etapa === "aguardando" ? "#E4F1FD" : "#fef3c7",
                  color: ["manual", "ligar"].includes(o.etapa) ? "#b91c1c" : o.etapa === "aguardando" ? "#155C9C" : "#92400e" }}>{ETAPA[o.etapa] || o.etapa}{o.tentativas > 0 ? " · " + o.tentativas + "ª tent." : ""}{o.reservado_com ? " · " + o.reservado_com : ""}</span>}
                {o.kommo === "falhou" && o.etapa === "a_agendar" && <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 800, color: "#b91c1c" }}>⚠️ WhatsApp não saiu: {o.kommo_erro}</span>}</div>
              {o.resposta && ["manual", "outra_data"].includes(o.etapa) && <div className="meta" style={{ color: "#b91c1c" }}>💬 “{String(o.resposta).slice(0, 140)}”</div>}
              <div className="meta">📍 {o.endereco || "sem endereço de entrega"}{o.conflito ? <b style={{ color: "#b45309" }}> · ⚠️ endereço do título diferente</b> : null}</div>
              {o.montador && o.tipo === "assistencia" && <div className="meta" style={{ fontWeight: 700, color: "#7c3aed" }}>🔧 Montador: {o.montador}{o.data_antiga ? <span style={{ fontWeight: 500, color: "var(--ink-faint)" }}> · data antiga {fmtDate(String(o.data_antiga).slice(0, 10))} (já passou — agendar de novo)</span> : null}</div>}
              <div className="meta">{TIPO[o.tipo] || o.tipo} · ⏱ {o.horas} h{Number(o.horas) > 10 ? " (mais de um dia)" : ""}{o.indisponivel ? " · 🚫 indisponível no Exact" : ""}{o.etapa === "em_obra" ? " · 🏗 " + (o.acompanharMotivo || "em obra") + (o.acompanharAte ? " · retomar " + fmtDate(o.acompanharAte) + (o.acompanharAte <= new Date().toISOString().slice(0, 10) ? " ⏰" : "") : "") : ""}</div>
              {(o.itens || []).length > 0 && <div className="meta" style={{ color: "var(--ink)" }} title={(o.itens || []).join("\n")}>🛋 {(o.itens || []).slice(0, 3).join(" · ")}{o.itens.length > 3 ? ` · +${o.itens.length - 3} item(ns)` : ""}</div>}
              {o.oque && <div className="meta" style={{ color: "#7c3aed" }}>🧩 {o.oque}</div>}
            </div>
            <div className="dir"><SeloClasse c={o.classe} os={o.id} />
              <div style={{ fontSize: 17, fontWeight: 900, color: "#1F5E3F", marginTop: 4 }} title="valor pago ao montador">💰 {fmtMoeda(o.valor)}</div>
              <div className="venda">{o.tel1 ? fmtTel(o.tel1) : ""}</div>
              {o.ultima_oferta && ["outra_data", "sem_resposta", "ligar", "manual", "a_agendar"].includes(o.etapa || "a_agendar") && <div className="hint" style={{ fontSize: 11.5, marginTop: 4, color: "#92400e" }}
                title="última data oferecida pelo WhatsApp — não repita">já oferecido: <b>{(o.ultima_oferta.dias || []).map((d: string) => d.slice(8, 10) + "/" + d.slice(5, 7)).join(", ")}</b> com {String(o.ultima_oferta.montador || "").split(" ")[0]}{o.ofertas > 1 ? " · " + o.ofertas + " ofertas" : ""}</div>}
              {podeWhats && (o.ofertas > 0 || o.resposta_em) && <div style={{ marginTop: 6 }} onClick={e => e.stopPropagation()}><BotaoConversaMt os={o.id} cliente={o.cliente} respostaEm={o.resposta_em} rotulo="💬 Conversa" /></div>}
              {podeWhats && Number(o.horas) <= 10 && ["a_agendar", "outra_data", "sem_resposta", "ligar", "manual", "", null, undefined].includes(o.etapa) &&
                <button className="btn sm" style={{ marginTop: 6, background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}
                  onClick={e => { e.stopPropagation(); setMsg(o); }}>📨 Enviar mensagem</button>}</div>
          </div>;
        })}
      </div>}

    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
    {msg && <ModalMtWhats o={msg} toast={toast} fechar={() => setMsg(null)} abrirTicket={() => { setFicha(msg.id); setMsg(null); }} mudou={carregar} />}
    {controle && <ControleWhatsMont toast={toast} fechar={() => setControle(false)} abrir={(os: number) => setFicha(os)} />}
    {respostas && <RespostasWhats toast={toast} fechar={() => setRespostas(false)} abrir={(os: number) => setFicha(os)} />}
    {semMont && <SemMontagem toast={toast} fechar={() => setSemMont(false)} abrir={(os: number) => setFicha(os)} />}
  </section>;
}

/* Clientes que não precisam da montagem: responderam pelo WhatsApp ou a agendadora marcou que o cliente já montou.
   Essas O.S. saem da fila (finalizadas no Exact); aqui é só para ver. */
const MOT_SEM: Record<string, [string, string]> = { cliente_nao_precisa: ["📲 Respondeu no WhatsApp que não precisa", "#486356"], cliente_montou: ["🔧 Cliente já montou (marcado pela agendadora)", "#b45309"] };
function SemMontagem({ toast, fechar, abrir }: any) {
  const h = hoje();
  const menos = (n: number) => { const d = new Date(h + "T12:00"); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const [de, setDe] = useState(menos(30));
  const [ate, setAte] = useState(h);
  const [mot, setMot] = useState("");
  const [l, setL] = useState<any[] | null>(null);
  useEffect(() => { setL(null); A.mtSemMontagem(de, ate).then(r => setL(r || [])).catch((e: any) => { toast(e.message); setL([]); }); }, [de, ate]);
  const vis = (l || []).filter(x => !mot || x.motivo === mot);
  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", zIndex: 1100, display: "flex", justifyContent: "flex-end" }}>
    <div onClick={e => e.stopPropagation()} style={{ width: "min(900px, 100%)", height: "100%", background: "#fff", display: "flex", flexDirection: "column", boxShadow: "-10px 0 40px rgba(0,0,0,.25)" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1, fontSize: 18, fontWeight: 900 }}>🚫 Clientes que não precisam da montagem</div>
          <button className="btn sm ghost" onClick={fechar}>✕</button></div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          <span className="hint">de</span><input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ maxWidth: 150 }} />
          <span className="hint">até</span><input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ maxWidth: 150 }} />
          {([["Hoje", h], ["7 dias", menos(7)], ["30 dias", menos(30)], ["90 dias", menos(90)]] as [string, string][]).map(([t, d]) =>
            <button key={t} className={"btn sm" + (de === d && ate === h ? " primary" : " ghost")} onClick={() => { setDe(d); setAte(h); }}>{t}</button>)}
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          <button className={"chip" + (!mot ? " on" : "")} onClick={() => setMot("")}>Todos <span className="n">{(l || []).length}</span></button>
          {Object.entries(MOT_SEM).map(([k, [n, c]]) => <button key={k} className={"chip" + (mot === k ? " on" : "")} style={{ color: mot === k ? undefined : c, fontWeight: 700 }} onClick={() => setMot(mot === k ? "" : k)}>{n} <span className="n">{(l || []).filter(x => x.motivo === k).length}</span></button>)}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 16px" }}>
        {l === null ? <div className="hint">Carregando…</div> : !vis.length ? <div className="empty">Nenhum cliente assim no período.</div>
          : vis.map((x: any) => { const [n, c] = MOT_SEM[x.motivo] || [x.motivo, "#486356"];
            return <div key={x.os} className="cli-row" style={{ borderLeft: "4px solid " + c, display: "block" }} onClick={() => abrir(x.os)}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                <span className="nome" style={{ flex: 1 }}>{x.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {x.externo || x.os}{x.venda ? " · venda " + x.venda : ""}</small></span>
                <span className="hint">{fmtDateTime(x.em)}</span></div>
              <div className="meta"><b style={{ color: c }}>{n}</b> · por {x.por || "—"}{x.bairro || x.cidade ? " · 📍 " + [x.bairro, x.cidade].filter(Boolean).join(" · ") : ""} · {fmtMoeda(x.valor || 0)}</div>
              {(x.texto || x.obs) && <div className="meta">“{String(x.motivo === "cliente_nao_precisa" && x.texto ? x.texto : x.obs).slice(0, 160)}”</div>}
              <div className="meta" style={{ fontWeight: 700, color: x.exact === "ok" ? "#15803d" : x.exact === "erro" ? "#dc2626" : "#b45309" }}>
                {x.exact === "ok" ? "✓ finalizado no Exact" : x.exact === "erro" ? "✗ não finalizou no Exact" + (x.exactErro ? ": " + String(x.exactErro).slice(0, 120) : "") : x.exact === "desligado" ? "só no 360 (Exact desligado)" : "⏳ enviando ao Exact"}</div>
            </div>; })}
      </div>
      <div className="hint" style={{ padding: "8px 16px", borderTop: "1px solid var(--line)" }}>Essas O.S. já saíram da fila. Só acompanhamento — clicar no cliente abre a O.S.</div>
    </div>
  </div>, document.body);
}

/* 📊 Controle do operacional da montagem: o painel é o mesmo do checklist (comp/ControleWhats). */
function ControleWhatsMont({ toast, fechar, abrir }: any) {
  const carregar = async (de: string, ate: string) => {
    const r = await A.mtWhatsControle(de, ate); const agora = Date.now();
    return (r?.envios || []).map((x: any) => {
      const oferta = x.modelo === "oferta" && !x.falhou;
      const res = !oferta ? "" : x.resposta === "ciente" ? "confirmou" : x.resposta === "resolvido" ? "resolvido" : x.resposta ? x.resposta
        : x.etapa === "aguardando" && x.prazo && +new Date(x.prazo) > agora ? "aguardando" : "sem";
      const dd = (Array.isArray(x.dias) && x.dias[0]) ? fmtDate(x.dias[0]) + (x.hora ? " às " + x.hora : "") + (x.montador ? " · " + x.montador : "") : "";
      const situacao: [string, string, string?] | undefined =
        ["ASSEMBLE_WAITING_ANALYSIS", "ASSEMBLE_APPROVED", "ASSEMBLE_PAYMENT_APPROVED"].includes(x.statusOS) || x.etapa === "realizado" ? ["✔ MONTADO", "#486356"]
        : x.etapa === "agendado" ? ["✅ AGENDADO", "#15803d", dd]
        : x.etapa === "aguardando" ? ["⏳ AGUARDANDO O CLIENTE", "#2F86CC", "data reservada: " + dd]
        : x.etapa === "manual" ? ["💬 ATENDER — RESPONDER O CLIENTE", "#dc2626", "data reservada: " + dd]
        : x.etapa === "outra_data" ? ["🔁 QUER OUTRA DATA", "#b45309"]
        : x.etapa === "ligar" || x.etapa === "sem_resposta" ? ["📞 LIGAR", "#7c3aed"]
        : x.etapa === "cancelado" || x.etapa === "nao_precisa" ? ["🚫 NÃO PRECISA", "#6b7280"]
        : x.etapa ? ["↩ NA FILA — AGENDAR DE NOVO", "#92400e"] : undefined;
      return { ...x, id: x.os, ref: "O.S. " + (x.externo || x.os) + (x.venda ? " · venda " + x.venda : ""), oferta, res, situacao, auto: x.modelo === "sem_resposta",
        leitura: x.respTexto && (res === "outro" || x.etapa === "manual") ? interpretar(x.respTexto, new Date(), Array.isArray(x.dias) ? x.dias[0] : null).resumo : undefined,
        tipoTxt: x.modelo === "texto" ? "mensagem livre" : x.modelo === "sem_resposta" ? "aviso automático" : "" };
    });
  };
  return <ControleWhats titulo="📊 Mensagens de agendamento da montagem" carregar={carregar} toast={toast} fechar={fechar} abrir={abrir}
    cats={[["confirmou", "✅ Aceitaram", "#15803d"], ["outra_data", "🔁 Pediram nova data", "#b45309"], ["nao_precisa", "🚫 Negaram / não precisam", "#486356"],
      ["outro", "💬 Escreveram outra coisa", "#dc2626"], ["resolvido", "✔ Atendidos / finalizados", "#486356"], ["aguardando", "📨 Aguardando resposta", "#2F86CC"], ["sem", "⏳ Não responderam", "#6b7280"]]}
    acao={(x: any, recarregar: () => void) => x.res === "outro" ? <button className="btn sm" onClick={async e => { e.stopPropagation(); try { await A.mtWhatsResolvido(x.os); toast("✔ Atendimento finalizado"); recarregar(); } catch (er: any) { toast(er.message); } }}>✔ Finalizar atendimento</button> : null}
    nota="A resposta conta para a mensagem enviada antes dela, mesmo que o cliente responda em outro dia. “Não responderam” = passou o prazo de 1 dia sem resposta. “Avisos automáticos” são as mensagens que o 360 manda sozinho quando o cliente não responde." />;
}

/* Acompanhamento: o que os clientes responderam ao WhatsApp de agendamento (só para ver — não muda nada). */
const RESP: Record<string, [string, string]> = { confirmou: ["✅ Confirmou", "#15803d"], outra_data: ["🔁 Pediu outra data", "#b45309"], nao_precisa: ["🚫 Não precisa de montagem", "#486356"], outro: ["💬 Escreveu outra coisa", "#dc2626"] };
function RespostasWhats({ toast, fechar, abrir }: any) {
  const h = hoje();
  const menos = (n: number) => { const d = new Date(h + "T12:00"); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const [de, setDe] = useState(menos(7));
  const [ate, setAte] = useState(h);
  const [tipo, setTipo] = useState("confirmou");
  const [l, setL] = useState<any[] | null>(null);
  useEffect(() => { setL(null); A.mtRespostasWhats(de, ate).then(r => setL(r || [])).catch((e: any) => { toast(e.message); setL([]); }); }, [de, ate]);
  const cont = (k: string) => (l || []).filter(x => x.tipo === k).length;
  const vis = (l || []).filter(x => !tipo || x.tipo === tipo);
  const dias = (d: any) => (Array.isArray(d) ? d : []).map((x: string) => fmtDate(x)).join(", ");
  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", zIndex: 1100, display: "flex", justifyContent: "flex-end" }}>
    <div onClick={e => e.stopPropagation()} style={{ width: "min(900px, 100%)", height: "100%", background: "#fff", display: "flex", flexDirection: "column", boxShadow: "-10px 0 40px rgba(0,0,0,.25)" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1, fontSize: 18, fontWeight: 900 }}>📲 Respostas dos clientes pelo WhatsApp</div>
          <button className="btn sm ghost" onClick={fechar}>✕</button></div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          <span className="hint">respondeu de</span><input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ maxWidth: 150 }} />
          <span className="hint">até</span><input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ maxWidth: 150 }} />
          {([["Hoje", h], ["7 dias", menos(7)], ["30 dias", menos(30)]] as [string, string][]).map(([t, d]) =>
            <button key={t} className={"btn sm" + (de === d && ate === h ? " primary" : " ghost")} onClick={() => { setDe(d); setAte(h); }}>{t}</button>)}
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          {Object.entries(RESP).map(([k, [n, c]]) => <button key={k} className={"chip" + (tipo === k ? " on" : "")} style={{ color: tipo === k ? undefined : c, fontWeight: 700 }} onClick={() => setTipo(tipo === k ? "" : k)}>{n} <span className="n">{cont(k)}</span></button>)}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 16px" }}>
        {l === null ? <div className="hint">Carregando…</div> : !vis.length ? <div className="empty">Nenhuma resposta assim no período.</div>
          : vis.map((x: any, i: number) => { const [n, c] = RESP[x.tipo] || [x.tipo, "#486356"];
            const marcado = x.etapa === "agendado";
            return <div key={i} className="cli-row" style={{ borderLeft: "4px solid " + c, display: "block" }} onClick={() => abrir(x.os)}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                <b style={{ color: c }}>{n}</b>
                <span className="nome" style={{ flex: 1 }}>{x.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {x.externo || x.os}{x.venda ? " · venda " + x.venda : ""}</small></span>
                <span className="hint">{fmtDateTime(x.em)}</span></div>
              <div className="meta">
                {x.tipo === "confirmou" && marcado ? <>📅 <b>{dias(x.dias)}{x.hora ? " às " + x.hora : ""}</b> · 🧰 {x.montador || "—"}</>
                  : x.oferta ? <>Oferecido: {dias(x.oferta.dias)} · 🧰 {x.oferta.montador || "—"}{x.oferta.por ? " · por " + x.oferta.por : ""}</> : null}
                {x.bairro || x.cidade ? " · 📍 " + [x.bairro, x.cidade].filter(Boolean).join(" · ") : ""}
                {x.texto && x.tipo !== "confirmou" ? <> · “{String(x.texto).slice(0, 120)}”</> : null}
              </div>
              <div className="meta" style={{ fontWeight: 700 }}>
                {x.tipo === "confirmou" && (marcado
                  ? (x.exact === "ok" ? <span style={{ color: "#15803d" }}>✓ agendado no Exact</span>
                    : x.exact === "erro" ? <span style={{ color: "#dc2626" }}>✗ não foi para o Exact{x.exactErro ? ": " + String(x.exactErro).slice(0, 120) : ""}</span>
                    : <span style={{ color: "#b45309" }}>⏳ enviando ao Exact</span>)
                  : <span style={{ color: "#b45309" }}>situação hoje: {x.etapa === "a_agendar" ? "voltou para a fila" : x.etapa}</span>)}
              </div>
            </div>; })}
      </div>
      <div className="hint" style={{ padding: "8px 16px", borderTop: "1px solid var(--line)" }}>Só acompanhamento — clicar no cliente abre a O.S.</div>
    </div>
  </div>, document.body);
}

/* Horário livre do montador no dia: lê o que ele já tem (360 + calendário do Exact) e sugere o 1º horário
   que não bate com nada, respeitando a 1 h que o Exact exige entre dois eventos. Troca a hora sozinho
   quando muda o montador ou o dia; a pessoa ainda pode mudar à mão. */
function useHoraLivre(montNome: string, dia: string, horas: number, osId: number, setHora: (h: string) => void) {
  const [ocup, setOcup] = useState<{ ini: string; fim: string; cliente: string }[]>([]);
  useEffect(() => {
    if (!montNome || !dia) { setOcup([]); return; }
    let vivo = true;
    const nm = (s: any) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const hm = (iso: any) => { const d = new Date(iso); return isNaN(+d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }); };
    const mais = (h: string, hs: number) => { const [a, b] = h.split(":").map(Number); const t = Math.min(a * 60 + b + Math.round(hs * 60), 23 * 60 + 59); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };
    Promise.all([A.mtAgenda(dia, dia, null).catch(() => []), A.mtCalendario(dia, dia, null).catch(() => [])]).then(([ag, cal]: any) => {
      if (!vivo) return;
      const l: { ini: string; fim: string; cliente: string }[] = []; const vistos = new Set<any>();
      (cal || []).forEach((e: any) => { if (nm(e.montadorNome) !== nm(montNome) || e.os === osId) return; vistos.add(e.os);
        l.push({ ini: e.de === dia ? hm(e.inicio) : "00:00", fim: e.ate === dia ? hm(e.fim) : "23:59", cliente: String(e.cliente || e.descricao || "—").split(" - ")[0] }); });
      (ag || []).forEach((a: any) => { if (nm(a.montadorNome) !== nm(montNome) || a.os === osId || vistos.has(a.os) || a.exact === "erro") return;
        const i = (a.dias || []).indexOf(dia); if (i < 0) return; const h0 = i ? "08:00" : hm(a.inicio); if (!h0) return;
        l.push({ ini: h0, fim: mais(h0, Math.min(Math.max(Number(a.horas || 0) - 10 * i, 0.5), 10)), cliente: String(a.cliente || "—").split(" - ")[0] }); });
      l.sort((x, y) => x.ini.localeCompare(y.ini));
      setOcup(l);
      if (l.length) setHora(horarios([horas || 1], "08:00", l.map(x => [x.ini, x.fim] as [string, string]))[0]);
    });
    return () => { vivo = false; };
  }, [montNome, dia, horas, osId]);
  return ocup;
}
function OcupadoNoDia({ ocup, nome }: { ocup: { ini: string; fim: string; cliente: string }[]; nome: string }) {
  if (!ocup.length) return null;
  return <div className="hint" style={{ marginTop: 4 }}>🗓 {nome.split(" ")[0]} já tem nesse dia: {ocup.map(x => x.ini + "–" + x.fim + " " + x.cliente).join(" · ")} — a hora foi ajustada para não bater (o Exact exige 1 h entre um e outro).</div>;
}

/* 📨 "Enviar mensagem" direto da fila, como no checklist: mostra as sugestões de dia × montador,
   escolhe uma e o 360 reserva a data e manda o modelo aprovado pelo WhatsApp da montagem. */
function ModalMtWhats({ o, toast, fechar, abrirTicket, mudou }: any) {
  const [esc, setEsc] = useState<any>(null);   // { mont, nome, dias }
  const [hora, setHora] = useState("08:00");
  const [obs, setObs] = useState("");
  const [indo, setIndo] = useState(false);
  const ocupW = useHoraLivre(esc?.nome || "", esc?.dias?.[0] || "", Number(o.horas || 0), o.id, setHora);
  const periodo = Number(hora.slice(0, 2)) < 12 ? "manhã" : "tarde";
  const enviar = async () => {
    if (!esc) { toast("Escolha o dia e o montador"); return; }
    setIndo(true);
    try { await A.mtAgendarWhats(o.id, esc.mont, esc.dias, hora, obs); toast("📲 Data reservada e mensagem enviada pelo WhatsApp da montagem"); mudou?.(); fechar(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  return createPortal(<div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", zIndex: 1200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "4vh 12px", overflowY: "auto" }}>
    <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "min(860px, 100%)", padding: 18, boxShadow: "0 20px 50px rgba(0,0,0,.3)" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 18, fontWeight: 900 }}>📨 Enviar mensagem — {o.cliente}</div>
          <div className="hint">O.S. {o.externo || o.id} · {CLASSE[o.classe] || o.classe} <Fabrica os={o.id} c={o.classe} mini /> · ⏱ {o.horas} h · {o.tel1 ? fmtTel(o.tel1) : "sem telefone"}</div>
          <div className="hint">📍 {o.endereco || "sem endereço de entrega"}</div>
        </div>
        <button className="btn sm" onClick={abrirTicket}>📂 Abrir o ticket</button>
        <button className="btn sm ghost" onClick={fechar}>✕</button>
      </div>
      <div style={{ marginTop: 12 }}>
        <Disponiveis os={o} toast={toast} mont={esc?.mont || ""} escolha={esc ? { inicio: esc.dias[0] } : null}
          onPick={(m: any) => setEsc({ mont: m.id, nome: m.nome, dias: m.dias })} />
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
        <span className="hint">Começa às</span><input type="time" value={hora} onChange={e => setHora(e.target.value)} style={{ maxWidth: 120 }} />
        <input placeholder="Observação para o montador (opcional)" value={obs} onChange={e => setObs(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
      </div>
      <OcupadoNoDia ocup={ocupW} nome={esc?.nome || ""} />
      <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: "#f0fdf4", border: "1px solid #bbf7d0", fontSize: 13.5, whiteSpace: "pre-wrap" }}>
        {esc ? <>Vai pelo WhatsApp da montagem (modelo aprovado): <b>“Olá, {String(o.cliente || "").split(" ")[0]}! … disponibilidade em {faixa(esc.dias)}, no período da {periodo}…”</b> com os botões
          <b> Sim, confirmo a data · Quero outra data · Não preciso</b>.<br />Montador (o cliente não vê): <b>{esc.nome}</b>. A data fica reservada e só vai para o montador quando o cliente confirmar.</>
          : <span className="hint">Clique em um montador num dos dias acima para escolher a data.</span>}
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn" disabled={!esc || indo} onClick={enviar} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}>
          {indo ? "Enviando…" : "📲 Reservar e enviar"}</button>
      </div>
    </div>
  </div>, document.body);
}

/* ══════════════════════════════════════════════════════ ficha do cliente (o "ticket") */
/* quem monta e quando — do 360 ou, se foi agendada direto no Exact, do evento do Exact */
const hmSP = (iso: any) => { if (!iso) return ""; const d = new Date(iso); return isNaN(+d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }); };
const diaSem = (s: string) => s ? DIAS_SEM[new Date(s + "T12:00").getDay()] + " " + fmtDate(s) : "";
export function textoAgenda(g: any) {
  if (!g || !g.de) return "";
  const per = g.de === g.ate || !g.ate ? diaSem(g.de) : diaSem(g.de) + " a " + diaSem(g.ate);
  const h1 = hmSP(g.inicio), h2 = hmSP(g.fim);
  return per + (h1 ? " · " + h1 + (h2 && g.de === g.ate ? "–" + h2 : "") : "");
}
export function CaixaAgenda({ g }: { g: any }) {
  if (!g || !g.de) return null;
  const aguard = g.etapa === "aguardando";
  return <div style={{ border: "2px solid " + (aguard ? "#2F86CC" : "#15803d"), background: aguard ? "#E4F1FD" : "#f0fdf4", borderRadius: 12, padding: "10px 14px", marginBottom: 12 }}>
    <div style={{ fontSize: 12, fontWeight: 800, color: aguard ? "#155C9C" : "#15803d", textTransform: "uppercase", letterSpacing: .3 }}>
      {aguard ? "⏳ Data oferecida — aguardando o cliente confirmar" : "📅 Montagem agendada"}{g.origem === "exact" ? " · direto no Exact" : ""}</div>
    <div style={{ fontSize: 19, fontWeight: 900, marginTop: 2 }}>🧰 {g.montador || "—"}</div>
    <div style={{ fontSize: 16, fontWeight: 800 }}>{textoAgenda(g)}</div>
    {(g.notas || (g.origem === "360" && g.exact && g.exact !== "ok")) && <div className="meta" style={{ marginTop: 2 }}>
      {g.notas ? "Obs. no Exact: " + g.notas : ""}{g.origem === "360" && g.exact === "erro" ? " ✗ não foi para o Exact" : g.origem === "360" && g.exact && g.exact !== "ok" ? " ⏳ enviando ao Exact" : ""}</div>}
  </div>;
}

export function FichaOS({ os, fechar, mudou }: { os: number; fechar: () => void; mudou?: () => void }) {
  const { toast, R } = useApp() as any;
  const [f, setF] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [arq, setArq] = useState<any>(null);
  const [buscando, setBuscando] = useState(false);
  const [vendo, setVendo] = useState<any>(null);
  const [modelo, setModelo] = useState("");
  const [foto, setFoto] = useState<{ lista: { url: string; nome?: string }[]; i: number } | null>(null);
  const [fin, setFin] = useState<any>(null);
  const [finalizando, setFinalizando] = useState(false);
  const [remarcando, setRemarcando] = useState(false);
  // desmarcar: tira da agenda do montador e do Exact e devolve o cliente para a fila "a agendar" (também quando foi marcada direto no Exact)
  const desmarcar = async () => {
    const m = prompt("❌ Desmarcar esta montagem\n\nTira da agenda do montador e do Exact e devolve o cliente para o agendamento (fila a agendar).\nAvise o cliente.\n\nMotivo (opcional):", "");
    if (m === null) return;
    try { await A.mtDesagendar(os, m); toast("Desmarcada — o cliente voltou para o agendamento"); setRemarcando(false); carregar(); mudou?.(); } catch (e: any) { toast(e.message); }
  };
  const Desmarcar = () => <button className="btn sm" style={{ borderColor: "#dc2626", color: "#dc2626" }} onClick={desmarcar}>❌ Desmarcar · devolver para o agendamento</button>;
  const [ver3d, setVer3d] = useState(false);

  const carregar = async () => {
    try {
      const [d, fz] = await Promise.all([A.mtFicha(os), A.mtFinalizacao(os).catch(() => null)]);
      if (!d || !d.os) { setErro("O.S. não encontrada"); return; }
      setF(d); setFin(fz || null);
    } catch (e: any) { setErro(e.message); }
  };
  // enquanto o Exact não responde a finalização, a ficha confere sozinha a cada 3 s
  useEffect(() => {
    if (fin?.exact !== "enviando") return;
    const t = setTimeout(async () => { try { setFin(await A.mtFinalizacao(os)); } catch { /* tenta de novo no próximo */ } }, 3000);
    return () => clearTimeout(t);
  }, [fin]);

  const finalizarCliente = async () => {
    const obs = prompt("Montagem realizada pelo próprio cliente.\n\nO ticket será FINALIZADO no 360 e no Exact, sem montador e sem pagamento a ninguém." +
      "\n\nObservação (opcional — ex.: cliente avisou por WhatsApp que montou):", "");
    if (obs === null) return;
    setFinalizando(true);
    try {
      const r = await A.mtFinalizarCliente(os, obs);
      toast(r?.exact ? "Finalizada no 360 — enviando ao Exact…" : "Finalizada no 360 (envio ao Exact desligado para esta O.S.)");
      await carregar(); mudou?.();
    } catch (e: any) { toast(e.message); } finally { setFinalizando(false); }
  };
  useEffect(() => { carregar(); }, [os]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);

  // Os arquivos do projeto não chegam pela O.S.: ficam anexados à VENDA, e o Exact não devolve link
  // nenhum — devolve o conteúdo do arquivo. Quem resolve isso é a exact-assemble, que baixa uma vez,
  // guarda e devolve link assinado. Aqui isso roda SOZINHO ao abrir o cliente, agendado ou não,
  // porque a operadora precisa ver o projeto justamente antes de decidir quem vai.
  const indo = useRef(false);
  const buscarArquivos = async () => {
    if (indo.current) return;
    indo.current = true;
    setBuscando(true);
    try {
      // em voltas: a função baixa de 6 em 6 para não estourar o tempo dela
      for (let volta = 0; volta < 4; volta++) {
        const req = await A.mtArquivos(os);
        let r: any = null;
        for (let i = 0; i < 80 && !r; i++) { await new Promise(s => setTimeout(s, 2000)); r = await A.mtExactResultado(req); }
        if (!r) { setArq((a: any) => a || { erro: "o Exact demorou demais" }); return; }
        if (r.erro) { setArq((a: any) => a || { erro: r.erro }); return; }
        setArq(r);
        if (!Number(r.faltam)) return;
      }
    } catch (e: any) { setArq((a: any) => a || { erro: e.message }); }
    finally { indo.current = false; setBuscando(false); }
  };
  useEffect(() => { if (f?.os?.venda && !arq) buscarArquivos(); }, [f?.os?.venda]);
  // o primeiro desenho já abre na tela; ela não precisa clicar para ver o projeto
  useEffect(() => {
    if (vendo) return;
    const p = (arq?.outros || []).filter((x: any) => x.mime === "application/pdf");
    if (p.length) setVendo(p.find((x: any) => /imagem|imagens|projeto/i.test(x.nome)) || p[0]);
  }, [arq]);

  const verModelo = async (qual: string) => { try { setModelo(await A.mtModelo(os, qual) || ""); } catch (e: any) { toast(e.message); } };

  const o = f?.os, en = f?.endereco, ag = f?.agendamento;

  /* O PROJETO. Imagem em miniatura, desenho em PDF abrindo aqui mesmo — a operadora não deveria
     precisar entrar no Exact para saber o que está mandando o montador montar. */
  const imgs = (arq?.imagens || []).filter((x: any) => x?.url);
  // anexos da própria O.S. no Exact (foto da agendadora, do montador, recado do cliente…)
  const ehPdf = (x: any) => /pdf/i.test(x?.mime || "") || /\.pdf($|\?)/i.test(x?.url || "");
  const osImgs = (f?.imagens || []).filter((x: any) => x?.url && !ehPdf(x));
  const osPdfs = (f?.imagens || []).filter((x: any) => x?.url && ehPdf(x));
  // Em muitas vendas o projeto não vem como foto: vem num PDF chamado "imagens …".
  // Esse é o que a operadora quer ver, então vai na frente e já abre aberto.
  const pdfs = (arq?.outros || []).filter((x: any) => x.mime === "application/pdf")
    .sort((a: any, b: any) => (/imagem|imagens|projeto/i.test(b.nome) ? 1 : 0) - (/imagem|imagens|projeto/i.test(a.nome) ? 1 : 0));
  const bloqueados = (arq?.orcamento || []);
  const projeto = <div className="panel" style={{ marginTop: 12 }}>
    <h3 style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>🖼 O projeto {o?.venda ? <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>— anexos da venda {o.venda} no Exact</small> : null}
      {o?.venda && R?.ehGestao?.() && <button className="btn sm pri" style={{ marginLeft: "auto" }} onClick={() => setVer3d(true)}>🧊 Ver projeto em 3D</button>}</h3>

    {imgs.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
      {imgs.map((im: any, i: number) => <button key={i} type="button" title={"ver " + (im.nome || "imagem") + " na tela"}
        onClick={() => setFoto({ lista: imgs.map((x: any) => ({ url: x.url, nome: x.nome })), i })}
        style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }}>
        <img src={im.url} alt={im.nome} style={{ width: 132, height: 132, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }} /></button>)}
    </div>}

    {pdfs.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
      {pdfs.map((x: any, i: number) => <button key={i} className={"btn sm" + (vendo?.url === x.url ? "" : " ghost")}
        onClick={() => setVendo(vendo?.url === x.url ? null : x)} title={x.nome}>
        📄 {x.nome}{x.bytes ? " · " + Math.round(x.bytes / 1024) + " KB" : ""}</button>)}
    </div>}

    {vendo && <div style={{ marginBottom: 8 }}>
      <iframe src={vendo.url} title={vendo.nome} style={{ width: "100%", height: 460, border: "1px solid var(--line)", borderRadius: 10, background: "#fff" }} />
      <div className="meta" style={{ marginTop: 4 }}><a href={vendo.url} target="_blank" rel="noreferrer">abrir {vendo.nome} em outra aba</a></div>
    </div>}

    {!o?.venda ? <div className="hint">Esta O.S. veio do Exact sem número de venda, então não há onde buscar o projeto.</div>
      : arq?.erro ? <>
        <div className="aviso-anexo">{arq.erro}</div>
        <button className="btn sm" style={{ marginTop: 6 }} onClick={() => { setArq(null); buscarArquivos(); }}>Tentar de novo</button>
      </>
      : buscando && !imgs.length && !pdfs.length ? <div className="hint">Buscando o projeto no Exact… na primeira vez demora, depois abre na hora.</div>
      : !imgs.length && !pdfs.length ? <>
        <div className="hint">Esta venda não tem imagem nem desenho anexado no Exact{bloqueados.length > 0 ? " — só o orçamento, que não entra aqui" : ""}.</div>
        <button className="btn sm" style={{ marginTop: 6 }} onClick={buscarArquivos}>Procurar de novo</button>
      </>
      : <div className="meta">
        {buscando ? "trazendo o resto… " : ""}
        {bloqueados.length > 0 ? <>🔒 {bloqueados.length === 1 ? "1 PDF em retrato não entra aqui" : bloqueados.length + " PDF em retrato não entram aqui"} ({bloqueados.map((x: any) => x.nome).join(", ")}): é o <b>orçamento</b>, com os valores do cliente.<br /></> : null}
        {(arq?.fonte || []).length > 0 ? "No Exact há também " + arq.fonte.map((x: any) => x.nome).join(", ") + " — arquivo-fonte do projetista; não é aberto pelo navegador." : ""}
      </div>}
  </div>;
  // abre por cima da tela inteira (portal no body): aberta de dentro do painel do cliente, ficava presa e cortada nele
  return createPortal(<div style={{ position: "fixed", inset: 0, background: "rgba(15,20,35,.55)", zIndex: 1200, display: "flex", justifyContent: "center", alignItems: "flex-start", overflow: "auto", padding: "24px 12px" }}
    onClick={e => { if (e.target === e.currentTarget) fechar(); }}>
    <div className="card" style={{ width: "min(1000px,100%)", padding: 18 }}>
      {erro ? <><div className="aviso-anexo">{erro}</div><button className="btn sm" onClick={fechar}>fechar</button></>
        : !f ? <div className="empty">Abrindo a ficha…</div>
        : <>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", borderBottom: "1px solid var(--line)", paddingBottom: 10, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{o.cliente}</h2>
              <div className="meta">O.S. {o.externo || o.id} · {TIPO[o.tipo] || o.tipo} · {o.venda ? "venda " + o.venda : "sem venda"} · aberta há {o.idade} dia(s){o.doc ? " · CPF/CNPJ " + o.doc : ""}</div>
            </div>
            <SeloClasse c={o.classe} os={o.id} />
            <button className="btn sm ghost" onClick={fechar}>✕</button>
          </div>

          {/* o que não existia em lugar nenhum: o mesmo cliente com outra montagem em aberto */}
          {(f.outras || []).length > 0 && <div style={{ border: "2px solid #b45309", background: "rgba(180,83,9,.10)", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
            <div style={{ fontWeight: 900, color: "#b45309" }}>⚠️ Este cliente tem mais {(f.outras || []).length === 1 ? "uma montagem" : (f.outras || []).length + " montagens"} em aberto</div>
            <div className="hint" style={{ marginBottom: 6 }}>Confirme antes de mandar o montador: pode faltar produto a entregar.</div>
            {f.outras.map((x: any) => <div key={x.id} className="meta" style={{ marginTop: 3 }}>
              • O.S. {x.externo || x.id} · <SeloClasse c={x.classe} pequeno os={x.id} /> · {TIPO[x.tipo] || x.tipo} · {x.horas} h · {fmtMoeda(x.valor)} · <b>{String(x.status).replace("ASSEMBLE_", "").toLowerCase()}</b>{x.agendada ? " · " + (ETAPA[x.agendada] || x.agendada) : ""}
            </div>)}
          </div>}

          {o.oque && <div style={{ border: "2px solid #d97706", background: "#fffbeb", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
            <div style={{ fontWeight: 900, color: "#92400e" }}>🔧 O que fazer nesta assistência · ⏱ {o.horas} h</div>
            <div style={{ marginTop: 4, fontWeight: 700 }}>{o.oque}</div>
            <div className="hint" style={{ marginTop: 2 }}>O tempo conta só os itens de assistência — não o produto inteiro que o Exact copia da venda. Ajuste se precisar.</div>
          </div>}
          <CaixaAgenda g={o.agendaAtual} />
          <div style={{ marginBottom: 12 }}><button className="btn sm" onClick={async () => { toast("Gerando o PDF no Exact…"); try { await A.mtFichaPdf(os); } catch (e: any) { toast(e.message); } }}>📄 Baixar a ficha da agenda (PDF do Exact)</button></div>

          {o.indisponivel && <div className="aviso-anexo" style={{ marginBottom: 12 }}>🚫 Marcada como indisponível no Exact{o.motivoIndisp ? ": " + o.motivoIndisp : ""}</div>}
          <EmObra os={os} toast={toast} mudou={() => { carregar(); mudou?.(); }} />

          {fin && <div style={{ border: "2px solid var(--st-concluida)", background: "var(--st-concluida-bg)", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
            <div style={{ fontWeight: 900, color: "var(--st-concluida)" }}>✅ Ticket finalizado — montagem realizada pelo cliente</div>
            <div className="meta">por {fin.por || "—"} em {fmtDateTime(fin.em)}{fin.obs ? " · " + fin.obs : ""} · sem montador e sem pagamento</div>
            <div className="meta" style={{ marginTop: 4 }}>
              <b>No Exact: </b>{fin.exact === "ok" ? <span style={{ color: "var(--st-concluida)" }}>✓ finalizado ({fin.exactStatus}) em {fmtDateTime(fin.exactEm)}</span>
                : fin.exact === "enviando" ? "⏳ enviando…"
                : fin.exact === "erro" ? <span style={{ color: "#c0392b" }}>✗ não finalizou: {fin.exactErro}</span>
                : "envio desligado para esta O.S. — finalizado só no 360"}
              {(fin.exact === "erro" || (fin.exact === "desligado" && fin.liberado)) && <button className="btn sm" style={{ marginLeft: 8 }}
                onClick={async () => { try { await A.mtFinalizarReenviar(os); toast("Enviando ao Exact…"); carregar(); } catch (e: any) { toast(e.message); } }}>Enviar ao Exact de novo</button>}
              {fin.exact !== "ok" && <button className="btn sm ghost" style={{ marginLeft: 8 }}
                onClick={async () => { if (!confirm("Desfazer a finalização no 360? A O.S. volta para a fila a agendar.")) return;
                  try { await A.mtFinalizacaoDesfazer(os); toast("Finalização desfeita — a O.S. voltou para a fila"); carregar(); mudou?.(); } catch (e: any) { toast(e.message); } }}>
                ↩ Desfazer (voltar para a fila)</button>}
            </div>
          </div>}

          {(osImgs.length > 0 || osPdfs.length > 0) && <div className="panel" style={{ marginBottom: 12 }}>
            <h3>📷 Fotos e anexos da O.S. <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>— no ticket do Exact · clique para ver na tela</small></h3>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {osImgs.map((im: any, i: number) => <button key={i} type="button" title={"ver " + (im.nome || "foto") + " na tela"}
                onClick={() => setFoto({ lista: osImgs.map((x: any) => ({ url: x.url, nome: x.nome })), i })}
                style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }}>
                <img src={im.url} alt={im.nome} loading="lazy" style={{ width: 120, height: 120, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }} /></button>)}
              {osPdfs.map((x: any, i: number) => <button key={"p" + i} className={"btn sm" + (vendo?.url === x.url ? "" : " ghost")}
                onClick={() => setVendo(vendo?.url === x.url ? null : x)} title={x.nome}>📄 {x.nome}</button>)}
            </div>
            {vendo && osPdfs.some((x: any) => x.url === vendo.url) && <iframe src={vendo.url} title={vendo.nome} style={{ width: "100%", height: 460, marginTop: 8, border: "1px solid var(--line)", borderRadius: 10, background: "#fff" }} />}
          </div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12 }}>
            <div className="panel">
              <h3>📍 Endereço da montagem</h3>
              <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.35 }}>{en.entrega || "— o Exact não trouxe endereço de entrega —"}</div>
              {en.conflito && <div className="aviso-anexo" style={{ marginTop: 8 }}>
                ⚠️ O título da O.S. no Exact diz <b>{en.doTitulo}</b>, que é o endereço de <b>cadastro</b>. O que vale é o de entrega, acima. Confirme com o cliente.</div>}
              {en.entrega && <a className="btn sm" style={{ marginTop: 8, display: "inline-block" }} target="_blank" rel="noreferrer"
                href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(en.entrega)}>Abrir no mapa</a>}
              <div className="meta" style={{ marginTop: 8 }}>
                {o.tel1 ? <a href={"https://wa.me/55" + soDig(o.tel1)} target="_blank" rel="noreferrer">💬 {fmtTel(o.tel1)}</a> : null}
                {o.tel2 ? <> · <a href={"https://wa.me/55" + soDig(o.tel2)} target="_blank" rel="noreferrer">💬 {fmtTel(o.tel2)}</a></> : null}
              </div>
            </div>

            <div className="panel">
              <h3>💰 O que vai ser pago ao montador</h3>
              <div style={{ fontSize: 26, fontWeight: 900 }}>{fmtMoeda(o.valorMontador)}</div>
              <div className="meta">⏱ {o.horas} h previstas{Number(o.horas) > 10 ? " — não cabe em um dia" : ""}</div>
              <div className="hint" style={{ marginTop: 6 }}>Conferido contra o relatório de pagamento do Exact: é este o valor que entra no fechamento do montador.</div>
            </div>
          </div>

          {/* quando é projetado, o desenho é a informação principal: vem antes da lista */}
          {o.classe !== "pronta" && projeto}

          <ValoresOS os={os} produtosFicha={f.produtos || []} mudou={() => { carregar(); mudou?.(); }} />

          {o.classe === "pronta" && projeto}

          <SuporteDaOs os={os} />
          <div className="panel" style={{ marginTop: 12 }}>
            <h3>📅 Agendamento</h3>
            <WhatsPainel os={os} toast={toast} mudou={() => { carregar(); mudou?.(); }} />
            {ag && ["aguardando", "agendado", "manual", "realizado"].includes(ag.etapa)
              ? <>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{ETAPA[ag.etapa] || ag.etapa} · {ag.montadorNome} · {faixa(ag.dias || [])}</div>
                <div className="meta">{ag.canal ? "combinado por " + ag.canal : ""}{ag.obs ? " · " + ag.obs : ""}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  {ag.etapa === "agendado" && <button className="btn sm primary" onClick={() => setRemarcando(r => !r)}>{remarcando ? "Fechar remarcação" : "🔁 Remarcar / trocar montador"}</button>}
                  <Desmarcar />
                  <button className="btn sm" onClick={() => verModelo("agendamento")}>Ver o texto do WhatsApp</button>
                  <button className="btn sm" onClick={() => verModelo("lembrete")}>Lembrete D-1</button>
                  <button className="btn sm" onClick={() => verModelo("pos")}>Pós-montagem</button>
                </div>
                {remarcando && ag.etapa === "agendado" && <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
                  <div className="hint" style={{ marginBottom: 6 }}>Escolha o novo dia e/ou outro montador. Ao confirmar, a marcação antiga sai da agenda (e do Exact) e entra a nova.</div>
                  <Agendar os={o} toast={toast} recarregar={() => { carregar(); mudou?.(); }} pronto={() => { setRemarcando(false); carregar(); mudou?.(); }} />
                </div>}
              </>
              : fin ? <div className="hint">Ticket finalizado — não há o que agendar.</div>
              : o.agendaAtual?.de ? <>
                {/* já agendada direto no Exact: não oferece nova data — só remarcar */}
                <div style={{ fontSize: 15, fontWeight: 700 }}>Agendada no Exact · {o.agendaAtual.montador} · {textoAgenda(o.agendaAtual)}</div>
                <div className="meta">Foi marcada direto no Exact (não pelo 360). Para mudar o dia ou o montador, use Remarcar — o evento do Exact é movido, não duplicado.</div>
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  <button className="btn sm primary" onClick={() => setRemarcando(r => !r)}>{remarcando ? "Fechar remarcação" : "🔁 Remarcar / trocar montador"}</button>
                  <Desmarcar /></div>
                {remarcando && <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
                  <Agendar os={o} toast={toast} recarregar={() => { carregar(); mudou?.(); }} pronto={() => { setRemarcando(false); carregar(); mudou?.(); }} />
                </div>}
              </>
              : <Agendar os={o} toast={toast} recarregar={() => { carregar(); mudou?.(); }} pronto={() => { carregar(); mudou?.(); }} />}
            {modelo && <div style={{ marginTop: 10, border: "1px dashed var(--line)", borderRadius: 10, padding: 10, whiteSpace: "pre-wrap", fontSize: 13.5 }}>
              <div className="hint" style={{ marginBottom: 6 }}>Modelo pronto para quando a Kommo for ligada — <b>nada é enviado</b>.</div>{modelo}</div>}
          </div>

          {!fin && (!ag || !["aguardando", "agendado"].includes(ag.etapa)) && ["ASSEMBLE_PENDING_SCHEDULE", "ASSEMBLE_PENDING"].includes(o.status) &&
            <div style={{ marginTop: 18, paddingTop: 10, borderTop: "1px dashed var(--line)", display: "flex", gap: 10, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <span className="hint" style={{ fontSize: 12 }}>O próprio cliente montou? Finaliza o ticket no 360 e no Exact, sem montador e sem pagamento.</span>
              <button className="btn sm" disabled={finalizando} onClick={finalizarCliente}
                style={{ background: "#fff", borderColor: "#dc2626", color: "#dc2626", fontSize: 12, padding: "4px 10px" }}>
                🏁 Montagem realizada pelo cliente — finalizar</button>
            </div>}
        </>}
    </div>
    {foto && <FotoViewer fotos={foto.lista} inicio={foto.i} onFechar={() => setFoto(null)} />}
    {ver3d && <VerPromob3D os={os} onFechar={() => setVer3d(false)} />}
  </div>, document.body);
}

/* escolher montador (só quem monta aquela classe) → ver as datas que cabem → marcar */
function Agendar({ os, toast, pronto, recarregar }: any) {
  // tempo de montagem: vem do Exact, mas dá para ajustar aqui para encaixar (ex.: retorno para terminar).
  // Vale para a agenda, para a sugestão de dias e para o evento no Exact; a sincronização não desfaz.
  const [hEdit, setHEdit] = useState(String(os.horas ?? ""));
  const [hInfo, setHInfo] = useState<any>(null);
  useEffect(() => { setHEdit(String(os.horas ?? "")); }, [os.id, os.horas]);
  const ajustarHoras = async (zerar = false) => {
    const v = Number(String(hEdit).replace(",", "."));
    if (!zerar && !(v > 0)) { toast("Informe as horas"); return; }
    try { const r = await A.mtOsHoras(os.id, zerar ? null : v); setHInfo(r); toast(zerar ? "Voltou ao tempo do Exact (" + r.horas + " h)" : "Tempo de montagem: " + r.horas + " h"); recarregar?.(); }
    catch (e: any) { toast(e.message); }
  };
  const [monts, setMonts] = useState<any[] | null>(null);
  // assistência que voltou para a fila com montador definido no Exact: ele já vem escolhido
  const donoFila = os.status === "ASSEMBLE_PENDING_SCHEDULE" && os.donoId ? String(os.donoId) : "";
  const [mont, setMont] = useState(donoFila);
  const [de, setDe] = useState("");
  const [ops, setOps] = useState<any[] | null>(null);
  const [escolha, setEscolha] = useState<any>(null);
  const [auto, setAuto] = useState(false);   // escolha feita sozinha a partir da data digitada
  const [hora, setHora] = useState("08:00");
  const [canal, setCanal] = useState("telefone");
  const [obs, setObs] = useState("");
  const [indo, setIndo] = useState(false);
  const [podeWhats, setPodeWhats] = useState(false);
  useEffect(() => { A.mtPodeWhats().then(v => setPodeWhats(!!v)).catch(() => setPodeWhats(false)); }, []);
  // escolha feita no quadro "Dias disponíveis": vale assim que as datas do montador chegarem
  const pego = useRef<string[] | null>(null);
  // outras O.S. pendentes do MESMO cliente (mesmo CPF): vão juntas, mesmo montador e mesmo dia
  const [irmas, setIrmas] = useState<any[]>([]);
  const [juntas, setJuntas] = useState<number[]>([]);
  useEffect(() => { A.mtOsIrmas(os.id).then(l => { setIrmas(l || []); setJuntas((l || []).filter((x: any) => x.mesmo_endereco).map((x: any) => x.id)); }).catch(() => setIrmas([])); }, [os.id]);
  const horasJuntas = Number(os.horas || 0) + irmas.filter(x => juntas.includes(x.id)).reduce((s, x) => s + Number(x.horas || 0), 0);
  // 29/12: quantos dias a visita toda precisa — a mesma conta do agendamento (cada O.S. em sequência, 1 h entre elas, almoço 12–13)
  const diasJuntas = (hd: number) => {
    if (!hd) return 1; const ini = (() => { const [a, b] = (hora || "08:00").split(":").map(Number); return a * 60 + (b || 0); })();
    let n0 = Math.max(1, Math.ceil(Number(os.horas || 0) / hd)), k = n0, t = ini + Math.round((Number(os.horas || 0) - hd * (n0 - 1)) * 60) + 60;
    for (const x of irmas.filter(y => juntas.includes(y.id))) { const h = Number(x.horas || 0), n = Math.max(1, Math.ceil(h / hd));
      if (t >= 720 && t < 780) t = 780;
      if (n > 1 || t + h * 60 > ini + (hd + 1) * 60) { k++; t = ini; }
      if (n > 1) { k += n - 1; t = ini + Math.round((h - hd * (n - 1)) * 60) + 60; } else t += Math.round(h * 60) + 60; }
    return k; };
  const hdMont = Number((monts || []).find((m: any) => String(m.id) === String(mont))?.horasDia || 0);
  const nJuntas = juntas.length && hdMont ? diasJuntas(hdMont) : null;
  const [hIrma, setHIrma] = useState<Record<number, string>>({});
  const salvarHoraIrma = async (x: any) => { const v = Number(String(hIrma[x.id] ?? "").replace(",", "."));
    if (!v || v === Number(x.horas)) return;
    try { const r: any = await A.mtOsHoras(x.id, v); setIrmas(l => l.map(y => y.id === x.id ? { ...y, horas: r?.horas ?? v } : y)); toast("O.S. " + (x.externo || x.id) + ": " + (r?.horas ?? v) + " h"); }
    catch (e: any) { toast(e.message); } };
  const nomeMont = (monts || []).find((m: any) => String(m.id) === String(mont))?.nome || "";
  const ocupA = useHoraLivre(nomeMont, escolha?.inicio || "", horasJuntas, os.id, setHora);
  // o que o montador já tem NESSE dia e se o cliente novo fica na rota (mesma região ou vizinha)
  const [diaM, setDiaM] = useState<any>(null);
  useEffect(() => { setDiaM(null); if (!mont || !escolha?.inicio) return;
    A.mtDiaMontador(String(mont), escolha.inicio, os.id).then(setDiaM).catch(() => setDiaM(null)); }, [mont, escolha?.inicio, os.id]);
  const rotaOk = () => !diaM?.longe || confirm(`⚠️ ${diaM.montador} já tem agenda em ${fmtDate(diaM.dia)}:\n`
    + (diaM.itens || []).map((x: any) => `• ${x.hora || ""} ${x.cliente} — ${x.bairro}${x.regiao ? " (" + x.regiao + ")" : ""}`).join("\n")
    + `\n\nEste cliente fica em ${diaM.regiaoNova || "outra região"} — LONGE da rota dele nesse dia.\n\nQuer agendar mesmo assim?`);

  useEffect(() => { Promise.all([A.mtMontadores(undefined, undefined, os.classe || ""), A.mtMontadores(undefined, undefined, "")])
    .then(([da, todos]) => { const ids = new Set((da || []).map((m: any) => m.id)); setMonts([...(da || []), ...(todos || []).filter((m: any) => !ids.has(m.id)).map((m: any) => ({ ...m, foraClasse: true }))]); })
    .catch(() => setMonts([])); }, [os.classe]);
  // agendar mesmo assim (sem data livre na agenda dele ou outra classe): o gestor escolhe o dia e a hora e confirma
  const [forcaDia, setForcaDia] = useState(hoje());
  useEffect(() => {
    if (!mont) { setOps(null); return; }
    setOps(null); setEscolha(null);
    A.mtSugerir(os.id, mont, de || null, 8, juntas.length ? horasJuntas : null, nJuntas).then(r => {
      setOps(r || []);
      if (pego.current) { const d = pego.current; pego.current = null; setEscolha({ inicio: d[0], dias: d, n: d.length }); }
      // montador + data escolhidos: já fica marcada a primeira data livre a partir dela (não precisa clicar no chip)
      else if (de && (r || []).length) { setEscolha(r[0]); setAuto(true); }
    }).catch((e: any) => { toast(e.message); setOps([]); });
  }, [mont, de, os.horas, horasJuntas, nJuntas]);

  const pegarDisponivel = (m: any) => {
    // O.S. juntas: o 360 recalcula os dias certos a partir desse dia (soma das O.S. + 1 h entre elas)
    if (juntas.length) { pego.current = null; setDe(m.dias[0]); setMont(m.id); return; }
    if (m.id === mont) { setEscolha({ inicio: m.dias[0], dias: m.dias, n: m.dias.length }); return; }
    pego.current = m.dias; setMont(m.id);
  };

  const marcar = async (aguardando: boolean) => {
    if (!mont || !escolha) { toast("Escolha o montador e a data"); return; }
    if (!rotaOk()) return;
    setIndo(true);
    try {
      const r: any = juntas.length
        ? await agendarComConfirma(() => A.mtAgendarVarias(os.id, juntas, mont, escolha.dias, hora, aguardando, canal, obs), () => A.mtAgendarVariasForcar(os.id, juntas, mont, escolha.dias, hora, aguardando, canal, obs || "Agendado mesmo assim"))
        : await agendarComConfirma(() => A.mtAgendar(os.id, mont, escolha.dias, hora, aguardando, canal, obs), () => A.mtAgendarForcar(os.id, mont, escolha.dias, hora, aguardando, canal, obs || "Agendado mesmo assim"));
      if (!r) return;
      const mais = juntas.length ? " + " + juntas.length + " O.S. junto" : "";
      toast(aguardando ? "Data reservada" + mais + " — aguardando o cliente confirmar" : "Montagem agendada ✓ (" + r.montador + ")" + mais); pronto();
    } catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };

  return <>
    {irmas.length > 0 && <div className="card" style={{ padding: 10, marginBottom: 10, borderLeft: "4px solid #f59e0b", background: "#fffbeb" }}>
      <b>🔗 Este cliente tem mais {irmas.length} O.S. para agendar</b>
      <div className="hint" style={{ margin: "2px 0 6px" }}>Marque as que vão junto: mesmo montador, mesmo dia e horário — uma visita só.</div>
      {irmas.map((x: any) => <label key={x.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={juntas.includes(x.id)} onChange={e => setJuntas(j => e.target.checked ? [...j, x.id] : j.filter(y => y !== x.id))} />
        <span><b>O.S. {x.externo || x.id}</b>{x.venda ? " · venda " + x.venda : ""} · {CLASSE[x.classe] || x.classe || "—"} <Fabrica os={x.id} c={x.classe} mini /> · ⏱{" "}
          <input type="number" min={0.5} step={0.5} value={hIrma[x.id] ?? String(x.horas ?? "")} onClick={e => e.preventDefault()}
            onChange={e => setHIrma(m => ({ ...m, [x.id]: e.target.value }))} onBlur={() => salvarHoraIrma(x)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); salvarHoraIrma(x); } }}
            title="Tempo desta O.S. — mude e clique fora (ou Enter) para salvar" style={{ width: 64, padding: "1px 4px", display: "inline-block" }} /> h · 💰 {fmtMoeda(x.valor)}
          {!x.mesmo_endereco && <b style={{ color: "#b45309" }}> · ⚠️ outro endereço: {x.endereco}</b>}
          {x.oque && <span style={{ display: "block", color: "#92400e", fontWeight: 700, fontSize: 12.5 }}>🔧 {x.oque}</span>}</span>
      </label>)}
      {juntas.length > 0 && (() => {
        const lst = [{ id: os.id, externo: os.externo, horas: Number(os.horas || 0) }, ...irmas.filter(x => juntas.includes(x.id)).map(x => ({ id: x.id, externo: x.externo, horas: Number(x.horas || 0) }))];
        const hs = horarios(lst.map(x => x.horas), hora);
        return <div className="hint" style={{ marginTop: 4 }}>Total da visita: <b>{horasJuntas} h</b> (esta O.S. {os.horas} h + {juntas.length} junto).
          {" "}No Exact cada O.S. vira um horário, uma depois da outra com 1 h entre elas (regra do Exact): {lst.map((x, i) => <b key={x.id}>{i ? " → " : ""}{hs[i]} O.S. {x.externo || x.id}</b>)}. O que não couber no dia vai para o dia seguinte escolhido.</div>;
      })()}
    </div>}
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10, padding: "8px 10px", borderRadius: 10, background: "#F1F8F4", border: "1px solid var(--line)" }}>
      <b>⏱ Tempo desta montagem</b>
      <input type="number" min={0.5} step={0.5} value={hEdit} onChange={e => setHEdit(e.target.value)} style={{ maxWidth: 90 }} /> <span>h</span>
      <button className="btn sm primary" disabled={Number(hEdit) === Number(os.horas)} onClick={() => ajustarHoras(false)}>Ajustar</button>
      {(os.horas_manual != null || hInfo?.manual) && <button className="btn sm ghost" onClick={() => ajustarHoras(true)}>voltar ao do Exact{os.horas_exact != null || hInfo?.horas_exact != null ? " (" + (hInfo?.horas_exact ?? os.horas_exact) + " h)" : ""}</button>}
      <span className="hint">Mude para encaixar (ex.: retorno para finalizar = 2 h). A jornada do montador é de {monts?.[0]?.horasDia || 10} h por dia; acima disso vira dias seguidos.</span>
    </div>
    {donoFila && <div className="card" style={{ padding: 10, marginBottom: 10, borderLeft: "4px solid #7c3aed", background: "#f5f3ff" }}>
      <b>🧰 Esta O.S. já tem montador: {os.dono}</b>
      <div className="hint">Voltou para a fila depois da entrega{os.dataAntiga ? " (data antiga " + fmtDate(String(os.dataAntiga).slice(0, 10)) + ", já passou)" : ""}. Ele já está escolhido abaixo — escolha a data na agenda dele. Se for outro montador, é só trocar.</div>
    </div>}
    <Disponiveis os={os} toast={toast} mont={mont} escolha={escolha} onPick={pegarDisponivel} horasTotal={juntas.length ? horasJuntas + juntas.length : null} />
    <div className="hint" style={{ margin: "10px 0 6px" }}>Ou escolha o montador direto:</div>
    <div className="toolbar" style={{ marginBottom: 8 }}>
      <select value={mont} onChange={e => { pego.current = null; setMont(e.target.value); }} style={{ maxWidth: 300 }}>
        <option value="">{monts === null ? "carregando montadores…" : "Escolha o montador…"}</option>
        {(monts || []).filter((m: any) => !m.foraClasse).map((m: any) => <option key={m.id} value={m.id}>{m.nome} — {m.horasDia} h/dia · {MONTA[m.monta]}</option>)}
        {(monts || []).some((m: any) => m.foraClasse) && <optgroup label={"Não montam " + (CLASSE[os.classe] || "esta classe").toLowerCase() + " — só agendando mesmo assim"}>
          {(monts || []).filter((m: any) => m.foraClasse).map((m: any) => <option key={m.id} value={m.id}>⚠️ {m.nome} — {MONTA[m.monta]}</option>)}</optgroup>}
      </select>
      <input type="date" value={escolha?.inicio || de} onChange={e => setDe(e.target.value)} min={hoje()} title="data da montagem" style={{ maxWidth: 160 }} />
      <input type="time" value={hora} onChange={e => setHora(e.target.value)} title="hora de começar" style={{ maxWidth: 120 }} />
      <select value={canal} onChange={e => setCanal(e.target.value)} style={{ maxWidth: 180 }}>
        <option value="telefone">Combinado por telefone</option><option value="whatsapp">Combinado por WhatsApp</option>
      </select>
    </div>
    <OcupadoNoDia ocup={ocupA} nome={nomeMont} />
    {diaM && (diaM.itens || []).length > 0 && <div className="card" style={{ padding: 10, margin: "8px 0", borderLeft: "4px solid " + (diaM.longe ? "#dc2626" : "#16a34a"), background: diaM.longe ? "#fef2f2" : "#f0fdf4" }}>
      <b style={{ color: diaM.longe ? "#b91c1c" : "#15803d" }}>{diaM.longe ? "⚠️ Fica longe da rota" : "✓ Na rota"} — {diaM.montador} já tem {diaM.itens.length} cliente{diaM.itens.length > 1 ? "s" : ""} nesse dia</b>
      {diaM.itens.map((x: any) => <div key={String(x.os) + x.hora} style={{ fontSize: 12.5 }}>• {x.hora} {x.cliente} — {x.bairro}{x.cidade ? ", " + x.cidade : ""}{x.regiao ? " · " + x.regiao : ""}{x.etapa === "aguardando" || x.etapa === "manual" ? " (pré-agendado)" : ""}</div>)}
      <div className="hint">Este cliente: {diaM.regiaoNova || "região não identificada"}.{diaM.longe ? " Ao agendar, o 360 pergunta se quer mesmo assim." : ""}</div>
    </div>}
    {monts !== null && !monts.length && <div className="aviso-anexo">Nenhum montador ativo monta <b>{CLASSE[os.classe] || "esta classe"}</b>. Ajuste em Montadores.</div>}
    {!mont ? <div className="hint">A lista traz primeiro quem monta <b>{CLASSE[os.classe] || "esta classe"}</b>; os outros vêm no fim, com ⚠️, para agendar mesmo assim. A data já desconta o que ele tem marcado, os dias que não trabalha e os bloqueios.</div>
      : ops === null ? <div className="hint">Procurando datas…</div>
      : (!ops.length || (monts || []).find((m: any) => m.id === mont)?.foraClasse) ? (() => { const mm = (monts || []).find((m: any) => m.id === mont) || {};
        const motivo = mm.foraClasse ? `${mm.nome} não monta ${(CLASSE[os.classe] || "esta classe").toLowerCase()} (${MONTA[mm.monta]})` + (!ops.length ? " e não tem data livre" : "") : `${mm.nome} não tem mais data livre para ${os.horas} h nos próximos 4 meses`;
        const forcar = async (whats: boolean) => {
          if (!confirm(`⚠️ ${motivo}.\n\nQuer agendar mesmo assim a partir de ${fmtDate(forcaDia)} às ${hora}${juntas.length ? " (as " + (juntas.length + 1) + " O.S. juntas)" : ""}?\nVai para a agenda dele mesmo passando da capacidade do dia.`)) return;
          if (!rotaOk()) return; setIndo(true);
          // com O.S. juntas: dias seguidos a partir do escolhido, quantos a visita toda precisa
          const nn = Math.max(1, juntas.length ? diasJuntas(Number(mm.horasDia || 10)) : Math.ceil(Number(os.horas || 0) / Number(mm.horasDia || 10)));
          const ds: string[] = []; for (const d = new Date(forcaDia + "T12:00"); ds.length < nn; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0 || !ds.length) ds.push(d.toISOString().slice(0, 10));
          try { if (juntas.length) {
              if (whats) await A.mtAgendarWhatsVariasForcar(os.id, juntas, mont, ds, hora, obs || "Agendado mesmo assim");
              else await A.mtAgendarVariasForcar(os.id, juntas, mont, ds, hora, false, canal, obs || "Agendado mesmo assim");
              toast("✅ Agendado mesmo assim com " + mm.nome + " — " + (juntas.length + 1) + " O.S. em " + ds.length + " dia(s)"); }
            else if (whats) { await A.mtAgendarWhatsForcar(os.id, mont, ds, hora, obs || "Agendado mesmo assim"); toast("📲 Reservado mesmo assim e mensagem enviada"); }
            else { await A.mtAgendarForcar(os.id, mont, ds, hora, false, canal, obs || "Agendado mesmo assim"); toast("✅ Agendado mesmo assim com " + mm.nome); }
            pronto(); } catch (e: any) { toast(e.message); } finally { setIndo(false); } };
        return <div style={{ border: "2px solid #b45309", background: "#fffbeb", borderRadius: 12, padding: 12 }}>
          <b style={{ color: "#92400e" }}>⚠️ {motivo}.</b>
          <div className="hint" style={{ margin: "4px 0 8px" }}>Quer agendar mesmo assim? Escolha o dia e a hora (ex.: ele já está no cliente e vai encaixar esta montagem).</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input type="date" value={forcaDia} min={hoje()} onChange={e => setForcaDia(e.target.value)} style={{ maxWidth: 160 }} />
            <input type="time" value={hora} onChange={e => setHora(e.target.value)} style={{ maxWidth: 120 }} />
            <input placeholder="Observação (opcional)" value={obs} onChange={e => setObs(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button className="btn sm" disabled={indo} style={{ background: "#b45309", borderColor: "#b45309", color: "#fff", fontWeight: 800 }} onClick={() => forcar(false)}>✅ Confirmar e agendar mesmo assim</button>
            {podeWhats && <button className="btn sm" disabled={indo} style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }} onClick={() => forcar(true)}>📲 Mesmo assim, reservar e enviar pelo WhatsApp</button>}
          </div></div>; })()
      : <>
        <div className="hint" style={{ marginBottom: 6 }}>
          {ops[0].n > 1 ? <>São <b>{ops[0].n} dias seguidos</b> ({juntas.length ? horasJuntas + " h somando as " + (juntas.length + 1) + " O.S." : os.horas + " h"} a {ops[0].horasDia} h por dia), sempre com o mesmo montador.</> : <>Cabe em um dia{juntas.length ? " (as " + (juntas.length + 1) + " O.S. juntas)" : ""}.</>}
        </div>
        <div className="chips" style={{ marginBottom: 8 }}>
          {ops.map((o: any, i: number) => <button key={i} className={"chip" + (escolha && escolha.inicio === o.inicio ? " on" : "")} onClick={() => { setEscolha(o); setAuto(false); }}>
            {faixa(o.dias)}<span className="n">{DIAS_SEM[new Date(o.inicio + "T12:00").getDay()]}</span></button>)}
        </div>
        {escolha && auto && de && escolha.inicio !== de && <div className="aviso-anexo" style={{ marginBottom: 8 }}>⚠️ {fmtDate(de)} não está livre para este montador (a agenda dele já está cheia nesse dia) — marquei o primeiro dia livre depois dela.
          <button className="btn sm" style={{ marginLeft: 8, background: "#b45309", borderColor: "#b45309", color: "#fff", fontWeight: 800 }} disabled={indo}
            onClick={async () => { const nm = (monts || []).find((m: any) => m.id === mont)?.nome || "o montador";
              if (!confirm(`${nm} não tem horário livre em ${fmtDate(de)}.\n\nQuer agendar mesmo assim em ${fmtDate(de)} às ${hora}?`)) return;
              if (!rotaOk()) return; setIndo(true);
              try { await A.mtAgendarForcar(os.id, mont, [de], hora, false, canal, obs || "Agendado mesmo assim"); toast("✅ Agendado mesmo assim em " + fmtDate(de)); pronto(); }
              catch (e: any) { toast(e.message); } finally { setIndo(false); } }}>Agendar mesmo assim em {fmtDate(de)}</button></div>}
        {escolha && <div className="hint" style={{ marginBottom: 8 }}>Data: <b>{escolha.dias.map((d: string) => fmtDate(d)).join(" · ")}</b></div>}
        <input placeholder="Observação para o montador (opcional)" value={obs} onChange={e => setObs(e.target.value)} style={{ marginBottom: 8 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn primary sm" disabled={!escolha || indo} onClick={() => marcar(false)}>✅ Agendar</button>
          {/* 29/12: sem "reservar e aguardar" solto — reserva só junto com o envio do WhatsApp */}
          {podeWhats && <button className="btn sm" disabled={!escolha || indo} title={juntas.length ? "Manda ao cliente a mensagem normal do 1º dia; as " + juntas.length + " O.S. juntas ficam reservadas e entram na agenda do montador quando o cliente confirmar" : "Trava a data na agenda (o montador ainda não vê) e manda a mensagem pelo WhatsApp da montagem"}
            style={{ background: "#25D366", borderColor: "#25D366", color: "#fff", fontWeight: 800 }}
            onClick={async () => { if (!mont || !escolha) return; if (!rotaOk()) return; setIndo(true);
              try {
                if (juntas.length) { if (!await agendarComConfirma(() => A.mtAgendarWhatsVarias(os.id, juntas, mont, escolha.dias, hora, obs), () => A.mtAgendarWhatsVariasForcar(os.id, juntas, mont, escolha.dias, hora, obs || "Agendado mesmo assim"))) return; toast("📲 Mensagem enviada (1º dia) e " + (juntas.length + 1) + " O.S. reservadas — confirmam juntas quando o cliente responder"); }
                else { if (!await agendarComConfirma(() => A.mtAgendarWhats(os.id, mont, escolha.dias, hora, obs), () => A.mtAgendarWhatsForcar(os.id, mont, escolha.dias, hora, obs || "Agendado mesmo assim"))) return; toast("📲 Data reservada e mensagem enviada pelo WhatsApp da montagem"); }
                pronto(); }
              catch (e: any) { toast(e.message); } finally { setIndo(false); } }}>📲 Reservar e enviar pelo WhatsApp</button>}
        </div>
      </>}
  </>;
}

/* "Dias disponíveis", como no checklist: os próximos dias e, em cada um, quem pode ir.
   Já desconta o que o montador tem no 360 e no calendário do Exact, os dias que não trabalha e os bloqueios.
   Um clique escolhe o dia e o montador de uma vez. */
function Disponiveis({ os, toast, mont, escolha, onPick, horasTotal }: any) {
  const [d, setD] = useState<any>(null);
  const [de, setDe] = useState("");
  const [q, setQ] = useState("");
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setD(null);
    A.mtDisponiveis(os.id, de || null, 21, horasTotal).then(r => setD(r || { dias: [] })).catch((e: any) => { toast(e.message); setD({ dias: [] }); });
  }, [os.id, de, os.horas, horasTotal]);
  const filtro = q.trim().toLowerCase();
  const dias = (d?.dias || []).map((x: any) => ({ ...x, montadores: (x.montadores || []).filter((m: any) => !filtro || m.nome.toLowerCase().includes(filtro) || (m.regiao || "").toLowerCase().includes(filtro)) }))
    .filter((x: any) => x.montadores.length);
  const pn = (n: string) => String(n || "").split(" ")[0];
  return <div style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 10 }}>
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
      <b>📅 Dias disponíveis</b>
      <span className="hint">{horasTotal ? "visita toda: " + horasTotal + " h (O.S. juntas + 1 h entre elas)" : os.horas + " h de montagem"}{Number(horasTotal || os.horas) > 10 ? " — vários dias seguidos com o mesmo montador" : ""} · só quem monta {CLASSE[os.classe] || "esta classe"}{os.nivel ? " e é " + NIVEL[Number(os.nivel)] + (Number(os.nivel) < 3 ? " ou acima" : "") : ""}</span>
      {d && <span style={{ fontSize: 12, fontWeight: 800, color: (d.zonasCliente || []).length ? "#155C9C" : "#b45309" }}>
        📍 {(d.zonasCliente || []).length ? "Região do cliente: " + d.zonasCliente.join(", ") + " — quem atende vem primeiro" : "Bairro/cidade do cliente fora das regiões do Exact"}</span>}
      <input type="date" value={de} onChange={e => setDe(e.target.value)} min={hoje()} title="a partir de" style={{ maxWidth: 150, marginLeft: "auto" }} />
      <input placeholder="filtrar montador ou região" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 200 }} />
    </div>
    {d === null ? <div className="hint">Procurando os dias livres…</div>
      : !dias.length ? <div className="aviso-anexo">Nenhum dia livre nas próximas 3 semanas{filtro ? " com esse filtro" : ""}.</div>
      : <div style={{ maxHeight: 320, overflowY: "auto", paddingRight: 6 }}>
        {dias.map((x: any) => {
          const dd = new Date(x.dia + "T12:00");
          const lista = abertos[x.dia] ? x.montadores : x.montadores.slice(0, 10);
          return <div key={x.dia} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "6px 0", borderTop: "1px solid var(--line-soft)" }}>
            <span style={{ minWidth: 92, fontWeight: 700, fontSize: 13 }}>{DIAS_SEM[dd.getDay()]}<br />
              <span style={{ fontWeight: 400, opacity: .8 }}>{fmtDate(x.dia)}</span><br />
              <span className="hint" style={{ fontSize: 11 }}>{x.montadores.length} livre(s)</span></span>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {lista.map((m: any) => {
                const on = mont === m.id && escolha?.inicio === x.dia;
                const reg = m.naRegiao == null ? null : Number(m.naRegiao);
                return <button key={m.id} type="button" className={"chip" + (on ? " on" : "")} onClick={() => onPick(m)}
                  style={!on && reg != null ? (reg > 0 ? { borderColor: "#2F86CC", boxShadow: "inset 0 0 0 1px #2F86CC" } : { opacity: .6, borderStyle: "dashed" }) : undefined}
                  title={m.nome + " · " + (reg == null ? "sem região no Exact" : reg > 0 ? "atende a região do cliente" : "fora da região dele") + " · " + m.livre + " h livres neste dia" + (m.dias.length > 1 ? "\n" + faixa(m.dias) : "")}>
                  {reg != null && reg > 0 ? "📍 " : ""}{pn(m.nome)}<span style={{ display: "block", fontSize: 11, opacity: .8, fontWeight: 400 }}>{m.livre} h livres{m.dias.length > 1 ? " · " + m.dias.length + " dias" : ""}{reg === 0 ? " · fora" : ""}</span>
                </button>;
              })}
              {x.montadores.length > 10 && <button type="button" className="btn ghost sm" onClick={() => setAbertos(a => ({ ...a, [x.dia]: !a[x.dia] }))}>
                {abertos[x.dia] ? "menos" : "+" + (x.montadores.length - 10) + " montadores"}</button>}
            </span>
          </div>;
        })}
      </div>}
  </div>;
}

/* ══════════════════════════════════════════════════════ 2 · AGENDA */
/** Conferência 360 × Exact: agendado no 360 que não está no calendário do Exact (mesmo montador e dia). Nunca pode ter.
 *  A rotina automática (15h15 e 18h15) reenvia, aperta o horário quando o Exact recusa por conflito, e lista o que precisa de gente. */
export function AlertaExact({ abrir }: { abrir?: (os: number) => void }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { A.mtConferenciaExact().then(r => setD(r || null)).catch(() => setD(null)); }, []);
  const l: any[] = d?.pendentes || []; const u = d?.ultima; const fmt = (x: string) => String(x).split("-").reverse().join("/");
  const resumoU = u ? `Conferência automática ${new Date(u.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}: ${u.resumo?.reenviados || 0} reenviado(s) ao Exact, ${u.resumo?.ajustados || 0} com horário apertado, ${u.resumo?.olhar || 0} para olhar.` : "";
  if (!l.length) return u ? <div style={{ fontSize: 12, color: "#2e7d32", margin: "0 0 10px" }}>✅ 360 e Exact batendo. {resumoU}</div> : null;
  return <div style={{ background: "#fdecec", border: "2px solid #c0392b", borderRadius: 10, padding: "10px 12px", margin: "0 0 12px" }}>
    <b style={{ color: "#c0392b" }}>⚠️ {l.length} agendamento{l.length > 1 ? "s" : ""} do 360 que não {l.length > 1 ? "estão" : "está"} no Exact</b>
    <div style={{ fontSize: 12, color: "#6b2a22", margin: "2px 0 6px" }}>O montador não vai ver no app. Abra, confira e agende de novo.{resumoU ? " " + resumoU : ""}</div>
    {l.map((x: any, i: number) => <div key={i} style={{ fontSize: 13, padding: "4px 0", borderTop: i ? "1px solid #f3c6c1" : "none", cursor: abrir ? "pointer" : "default" }} onClick={() => abrir && abrir(x.os)}>
      <b>{fmt(x.dia)}</b> · {x.montador} · {x.cliente}
      <div style={{ fontSize: 11, color: "#8a3b31" }}>{x.motivo}{x.no_exact ? " — no Exact: " + x.no_exact : ""}</div>
    </div>)}
  </div>;
}

export function MtAgenda() {
  const { toast } = useApp() as any;
  const [modo, setModo] = useState<"dia" | "montador">("dia");
  const [de, setDe] = useState(hoje());
  const [ate, setAte] = useState(maisDias(hoje(), 13));
  const [mont, setMont] = useState("");
  const [monts, setMonts] = useState<any[]>([]);
  const [lista, setLista] = useState<any[] | null>(null);
  const [ficha, setFicha] = useState<number | null>(null);

  const carregar = async () => {
    setLista(null);
    try { setLista(await A.mtAgenda(de, ate, mont || null) || []); } catch (e: any) { toast(e.message); setLista([]); }
  };
  useEffect(() => { A.mtMontadores(de, ate).then(setMonts).catch(() => setMonts([])); }, [de, ate]);
  useEffect(() => { carregar(); }, [de, ate, mont]);

  const acao = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); carregar(); } catch (e: any) { toast(e.message); } };

  const cartao = (a: any) => <div className="cli-row" key={a.os} style={{ display: "block", cursor: "pointer", borderLeft: "4px solid " + (COR[a.classe] || "transparent") }}
    onClick={e => { if ((e.target as HTMLElement).tagName !== "BUTTON") setFicha(a.os); }}>
    <div className="nome">{a.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {a.externo || a.os}</small> <Fabrica os={a.os} c={a.classe} /></div>
    <div className="meta">🔧 {a.montadorNome} · ⏱ {a.horas} h · {faixa(a.dias || [])} · {TIPO[a.tipo] || a.tipo}</div>
    <div className="meta">📍 {a.endereco || "—"}{a.conflito ? " · ⚠️ endereço a conferir" : ""}{a.tel1 ? " · " + fmtTel(a.tel1) : ""}</div>
    <div className="meta"><b>{ETAPA[a.etapa] || a.etapa}</b>{a.obs ? " · " + a.obs : ""}</div>
    {a.exactLiberado && <div className="meta" style={{ color: a.exact === "ok" ? "var(--st-concluida)" : a.exact === "erro" ? "#c0392b" : "#b45309" }}>
      <b>Exact: </b>{a.exact === "ok" ? "✓ na agenda do Exact" + ((a.exactEventos || []).length ? " (" + a.exactEventos.length + " evento(s))" : "") + (a.exactEm ? " · " + fmtDateTime(a.exactEm) : "")
        : a.exact === "erro" ? "✗ " + (a.exactErro || "não gravou") : a.exact === "enviando" ? "⏳ enviando…" : a.etapa === "aguardando" ? "vai para o Exact quando o cliente confirmar" : "—"}</div>}
    <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
      {a.etapa === "aguardando" && <>
        <button className="btn primary sm" onClick={() => acao(() => A.mtResposta(a.os, "confirmou"), "Cliente confirmou ✓")}>Cliente confirmou</button>
        <button className="btn sm" onClick={() => acao(() => A.mtResposta(a.os, "outra_data"), "Voltou para a fila")}>Pediu outra data</button>
        <button className="btn sm" onClick={() => acao(() => A.mtResposta(a.os, "em_obra"), "Voltou para a fila")}>Local não está pronto</button>
      </>}
      <button className="btn sm ghost" onClick={() => { const m = prompt("Desagendar. Motivo (opcional):", ""); if (m === null) return; acao(() => A.mtDesagendar(a.os, m), "Desagendada"); }}>Desagendar</button>
    </div>
  </div>;

  const porDia: Record<string, any[]> = {};
  const porMont: Record<string, any[]> = {};
  (lista || []).forEach(a => {
    (a.dias || []).forEach((d: string) => { if (d >= de && d <= ate) (porDia[d] = porDia[d] || []).push(a); });
    (porMont[a.montadorNome || "—"] = porMont[a.montadorNome || "—"] || []).push(a);
  });

  return <section className="view active" id="view-mt-agenda">
    <div className="view-head"><div><h2>📅 Agenda da montagem</h2>
      <p>O que está marcado, por dia ou por montador. Clique no cliente para abrir a ficha.</p></div></div>
    <AlertaExact abrir={setFicha} />
    <div className="toolbar">
      <div className="chips">
        <button className={"chip" + (modo === "dia" ? " on" : "")} onClick={() => setModo("dia")}>Por dia</button>
        <button className={"chip" + (modo === "montador" ? " on" : "")} onClick={() => setModo("montador")}>Por montador</button>
      </div>
      <input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ maxWidth: 160 }} />
      <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ maxWidth: 160 }} />
      <select value={mont} onChange={e => setMont(e.target.value)} style={{ maxWidth: 280 }}>
        <option value="">Todos os montadores</option>
        {monts.map((m: any) => <option key={m.id} value={m.id}>{m.nome}</option>)}
      </select>
      <button className="btn ghost sm" onClick={() => { setDe(hoje()); setAte(maisDias(hoje(), 13)); }}>Duas semanas</button>
    </div>

    {lista === null ? <div className="empty">Carregando a agenda…</div>
      : !lista.length ? <div className="empty"><div className="big">Nada marcado neste período</div>O que você agendar na fila aparece aqui.</div>
      : modo === "dia"
        ? Object.keys(porDia).sort().map(d => <div className="panel" key={d} style={{ marginBottom: 12 }}>
            <h3>{DIAS_SEM[new Date(d + "T12:00").getDay()]} · {fmtDate(d)} <span className="pill">{porDia[d].length}</span>
              <span className="hint" style={{ marginLeft: 8 }}>{porDia[d].reduce((s, a) => s + Number(a.horas || 0), 0)} h no total</span></h3>
            <div className="list">{porDia[d].map(cartao)}</div>
          </div>)
        : Object.keys(porMont).sort().map(n => <div className="panel" key={n} style={{ marginBottom: 12 }}>
            <h3>🔧 {n} <span className="pill">{porMont[n].length}</span>
              <span className="hint" style={{ marginLeft: 8 }}>{porMont[n].reduce((s, a) => s + Number(a.horas || 0), 0)} h no período</span></h3>
            <div className="list">{porMont[n].map(cartao)}</div>
          </div>)}

    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/* ══════════════════════════════════════════════════════ 3 · MONTADORES */
export function MtMontadores() {
  const { toast } = useApp() as any;
  const [lista, setLista] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [horas, setHoras] = useState(8);
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [bl, setBl] = useState<{ m: string; de: string; ate: string; motivo: string } | null>(null);

  const carregar = async () => { try { setLista(await A.mtMontadores() || []); } catch (e: any) { toast(e.message); setLista([]); } };
  useEffect(() => { carregar(); }, []);
  const [filtroMonta, setFiltroMonta] = useState("");
  const [filtroNivel, setFiltroNivel] = useState("");
  const { f: forms, ler: lerForms } = useFormMont(); const [filtroForm, setFiltroForm] = useState("");
  // regiões = Zonas do Exact (Regiões › Zonas), lidas todo dia às 6h40 ou pelo botão
  const [zonas, setZonas] = useState<any[] | null>(null);
  const [verZonas, setVerZonas] = useState(false);
  const carregarZonas = () => A.mtZonas().then(z => setZonas(z || [])).catch(() => setZonas([]));
  useEffect(() => { carregarZonas(); }, []);
  const atualizarZonas = async () => {
    try { await A.mtZonasAtualizar(); toast("Buscando as regiões no Exact…"); setTimeout(() => { carregarZonas(); carregar(); }, 6000); } catch (e: any) { toast(e.message); } };

  const arr = (lista || []).filter((m: any) => (!q.trim() || m.nome.toLowerCase().includes(q.trim().toLowerCase()) || (m.zonas || []).some((r: string) => r.toLowerCase().includes(q.trim().toLowerCase())))
    && (!filtroMonta || m.monta === filtroMonta) && (!filtroNivel || String(m.senioridade || "") === filtroNivel) && (!filtroForm || sitForm(forms[m.id]) === filtroForm));
  const nForm = (k: string) => (lista || []).filter((m: any) => sitForm(forms[m.id]) === k).length;
  const abrir = (m: any) => { setEdit(m.id); setHoras(Number(m.horasDia) || 8); setDias(m.dias || [1, 2, 3, 4, 5, 6]); };
  const salvar = async () => { try { await A.mtCapacidade(edit!, horas, dias); toast("Capacidade salva ✓"); setEdit(null); carregar(); } catch (e: any) { toast(e.message); } };
  const salvarBloqueio = async () => {
    if (!bl || !bl.de || !bl.ate || !bl.motivo.trim()) { toast("Preencha o período e o motivo"); return; }
    try { await A.mtBloqueioAdd(bl.m || null, bl.de, bl.ate, bl.motivo); toast("Bloqueio salvo ✓"); setBl(null); carregar(); } catch (e: any) { toast(e.message); }
  };

  return <section className="view active" id="view-mt-montadores">
    <div className="view-head"><div><h2>🧰 Montadores, capacidade e bloqueios</h2>
      <p>O que cada um monta, quantas horas faz por dia e em que dias. É isso que decide as datas que a fila oferece.</p></div></div>
    <div className="toolbar">
      <div className="search"><input placeholder="Buscar montador ou região" value={q} onChange={e => setQ(e.target.value)} /></div>
      <select value={filtroMonta} onChange={e => setFiltroMonta(e.target.value)} style={{ maxWidth: 200 }}>
        <option value="">Todas as linhas</option><option value="projetado">🪵 Só projetado</option><option value="pronta">📦 Só linha pronta</option><option value="ambos">Os dois</option>
      </select>
      <select value={filtroNivel} onChange={e => setFiltroNivel(e.target.value)} style={{ maxWidth: 180 }}>
        <option value="">Toda senioridade</option><option value="1">⭐ Sênior</option><option value="2">Pleno</option><option value="3">Júnior</option><option value="">—</option>
      </select>
      <select value={filtroForm} onChange={e => setFiltroForm(e.target.value)} style={{ maxWidth: 230 }}>
        <option value="">Formulário: todos</option><option value="nao">Não enviado ({nForm("nao")})</option><option value="espera">Aguardando resposta ({nForm("espera")})</option><option value="ok">Respondido ({nForm("ok")})</option>
      </select>
      <button className="btn sm" onClick={() => setBl({ m: "", de: hoje(), ate: hoje(), motivo: "" })}>＋ Bloqueio (feriado, férias, atestado)</button>
    </div>
    <p className="hint" style={{ marginBottom: 10 }}>Padrão de quem nunca foi mexido: <b>10 h por dia, de segunda a sábado</b>, montando <b>projetado e linha pronta</b>.
      As <b>regiões</b> de cada montador vêm do Exact (<b>Regiões › Zonas</b>: municípios e bairros de Curitiba). Para mudar, mude no Exact e clique em “Atualizar do Exact”. Quando o montador responde o <b>formulário</b>, valem as regiões, os dias e a linha que ele marcou.
      Na fila, no agendamento em massa e na agenda dos montadores, quem atende a região do cliente vem primeiro.
      A <b>senioridade</b> (⭐ Sênior, Pleno, Júnior) também vem do Exact (<b>Montadores</b>): O.S. de projetado/misto e as que têm produto de Sênior só vão para Sênior — o próprio Exact recusa montador abaixo do nível.</p>
    <div className="panel" style={{ marginBottom: 12, padding: "8px 12px" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <b>📍 Regiões do Exact</b>
        <span className="hint">{zonas === null ? "carregando…" : zonas.filter(z => z.ativa).length + " ativas" + (zonas[0]?.lidoEm ? " · lidas em " + fmtDateTime(zonas.reduce((a, z) => z.lidoEm > a ? z.lidoEm : a, "")) : "")}</span>
        <span style={{ flex: 1 }} />
        <button className="btn sm ghost" onClick={() => setVerZonas(v => !v)}>{verZonas ? "▲ esconder" : "▼ ver as regiões"}</button>
        <button className="btn sm ghost" onClick={atualizarZonas}>↻ Atualizar do Exact</button>
      </div>
      {verZonas && zonas && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 10, marginTop: 10 }}>
        {zonas.map((z: any) => <div key={z.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 10, opacity: z.ativa ? 1 : .5 }}>
          <div style={{ fontWeight: 900 }}>{z.nome}{!z.ativa && " (inativa)"}</div>
          <div className="hint" style={{ fontSize: 11.5 }}>🏙 {(z.municipios || []).join(", ") || "—"}</div>
          {(z.bairros || []).length > 0 && <div className="hint" style={{ fontSize: 11.5 }}>🏘 {z.bairros.join(", ")}</div>}
          <div style={{ fontSize: 12, marginTop: 4 }}>🧰 {(z.montadores || []).length ? z.montadores.map((x: any, i: number) => <span key={i} title={x.no360 ? "" : "não está entre os montadores ativos do 360"}
            style={{ color: x.no360 ? undefined : "#b45309" }}>{i ? ", " : ""}{x.nome}{x.no360 ? "" : " ⚠️"}</span>) : <span className="hint">ninguém</span>}</div>
        </div>)}
      </div>}
    </div>

    {bl && <div className="panel" style={{ marginBottom: 12 }}>
      <h3>Novo bloqueio</h3>
      <div className="toolbar">
        <select value={bl.m} onChange={e => setBl({ ...bl, m: e.target.value })} style={{ maxWidth: 280 }}>
          <option value="">Todos os montadores (feriado)</option>
          {(lista || []).map((m: any) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
        <input type="date" value={bl.de} onChange={e => setBl({ ...bl, de: e.target.value })} style={{ maxWidth: 160 }} />
        <input type="date" value={bl.ate} onChange={e => setBl({ ...bl, ate: e.target.value })} style={{ maxWidth: 160 }} />
        <input placeholder="Motivo (férias, atestado, feriado)" value={bl.motivo} onChange={e => setBl({ ...bl, motivo: e.target.value })} />
        <button className="btn primary sm" onClick={salvarBloqueio}>Salvar</button>
        <button className="btn ghost sm" onClick={() => setBl(null)}>cancelar</button>
      </div>
    </div>}

    {lista === null ? <div className="empty">Carregando…</div> : <div className="list">
      {arr.map((m: any) => <div className="cli-row" key={m.id} style={{ display: "block", cursor: "default" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="nome" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>{m.nome} <Nivel n={m.senioridade} />{!m.senioridade && <span className="hint" style={{ fontSize: 11 }}>sem senioridade no Exact</span>}{m.telefone ? <small style={{ color: "var(--ink-faint)" }}> · {fmtTel(m.telefone)}</small> : null}</div>
            <div className="meta">⏱ {m.horasDia} h/dia · {(m.dias || []).map((d: number) => DIAS_SEM[d]).join(", ")}{!m.temCap ? " (padrão)" : ""} · {m.agendadas} marcada(s) no 360</div>
            <div className="meta" style={{ marginTop: 4, color: (m.zonas || []).length ? "#155C9C" : "#b45309" }} title={(m.zonas || []).join("\n")}>
              📍 {(m.zonas || []).length ? zonasTxt(m) : "sem região no Exact — entra em qualquer região"}{m.regiaoObs ? " (definido pela gestão)" : forms[m.id]?.respondido_em ? " (preferência dele)" : ""}</div>
            {(m.zonasProx || []).length > 0 && <div className="meta" style={{ marginTop: 2, color: "#6B8576" }}>↔ próximas: {m.zonasProx.join(", ")}</div>}
            {m.regiaoObs && <div className="meta" style={{ marginTop: 2 }}>📝 {m.regiaoObs}</div>}
            <RespostaMont x={forms[m.id]} />
            {(m.bloqueios || []).length > 0 && <div className="meta">{m.bloqueios.map((b: any) => <span key={b.id} className="pill" style={{ marginRight: 6 }}>
              🚫 {fmtDate(b.de)}–{fmtDate(b.ate)} {b.motivo}
              <button className="btn ghost sm" style={{ marginLeft: 4, padding: "0 4px" }}
                onClick={async () => { try { await A.mtBloqueioRemover(b.id); toast("Bloqueio removido"); carregar(); } catch (e: any) { toast(e.message); } }}>✕</button></span>)}</div>}
          </div>
          <div className="chips">
            {(["projetado", "pronta", "ambos"] as const).map(k => <button key={k} className={"chip" + (m.monta === k ? " on" : "")}
              style={m.monta === k && k !== "ambos" ? { background: COR[k], borderColor: COR[k], color: "#fff" } : undefined}
              onClick={async () => { try { await A.mtMontadorMonta(m.id, k); carregar(); } catch (e: any) { toast(e.message); } }}>
              {k === "projetado" ? "🪵 Projetado" : k === "pronta" ? "📦 Linha pronta" : "Os dois"}</button>)}
          </div>
          <button className="btn sm" onClick={() => edit === m.id ? setEdit(null) : abrir(m)}>{edit === m.id ? "fechar" : "Capacidade"}</button>
          <AcoesMont m={m} x={forms[m.id]} ler={lerForms} recarregar={carregar} />
        </div>
        {edit === m.id && <div className="toolbar" style={{ marginTop: 8 }}>
          <label className="hint">Horas por dia <input type="number" min={1} max={16} step={1} value={horas} onChange={e => setHoras(Number(e.target.value))} style={{ maxWidth: 90 }} /></label>
          {DIAS_SEM.map((l, i) => <button key={i} className={"chip" + (dias.includes(i) ? " on" : "")}
            onClick={() => setDias(d => d.includes(i) ? d.filter(x => x !== i) : [...d, i].sort())}>{l}</button>)}
          <button className="btn primary sm" onClick={salvar}>Salvar</button>
        </div>}
      </div>)}
    </div>}
  </section>;
}

/* ══════════════════════════════════════════════════════ 4 · CALENDÁRIO (espelho do Exact) */
// Cores combinadas: projetado = roxo · linha pronta = verde · assistência = amarelo.
// O que não é montagem de cliente (consulta, continuação, bloqueio escrito à mão no Exact) fica cinza.
const AMARELO = "#d9a400";
const iso = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const dataDe = (s: string) => new Date(s + "T12:00");
const NOME_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const hhmmBR = (t: string) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

type EvCal = { key: string; os?: number | null; ficha: boolean; dia: string; n: number; total: number; montador: string; cliente: string; titulo: string;
  tipo?: string; classe?: string | null; manutencao?: boolean; origem: "exact" | "360"; etapa?: string; hora?: string; status?: string; semOS: boolean;
  est?: "andamento" | "finalizada"; estHora?: string; exErro?: string };
const hhmm = (iso: string) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "";

function corEv(e: EvCal) {
  if (e.semOS) return { bg: "#e5e7eb", fg: "#374151", borda: "#9ca3af" };
  if (e.tipo === "assistencia" || e.tipo === "avulsa" || e.manutencao) return { bg: AMARELO, fg: "#3b2f00", borda: "#a67c00" };
  const c = COR[e.classe || ""] || "#486356";
  return { bg: c, fg: "#fff", borda: c };
}

export function MtCalendario() {
  const { toast } = useApp() as any;
  const [modo, setModo] = useState<"dia" | "semana" | "mes" | "lista">("semana");
  const [ref, setRef] = useState(hoje());
  const [mont, setMont] = useState("");
  const [busca, setBusca] = useState("");
  const [cat, setCat] = useState<"" | "projetado" | "pronta" | "assistencia">("");
  const [com360, setCom360] = useState(true);
  const [exact, setExact] = useState<any[] | null>(null);
  const [do360, setDo360] = useState<any[]>([]);
  const [resumo, setResumo] = useState<any>(null);
  const [ficha, setFicha] = useState<number | null>(null);
  const [sinc, setSinc] = useState("");
  const [lendo, setLendo] = useState(false);
  const [exec, setExec] = useState<Record<string, any>>({});   // o.s.|dia → iniciada / finalizada pelo montador no app
  // arrastar e soltar: remarcar o dia (e, no modo Dia, trocar o montador)
  const [arrastando, setArrastando] = useState<EvCal | null>(null);
  const [alvo, setAlvo] = useState("");
  const [movendo, setMovendo] = useState(false);
  const [todosMont, setTodosMont] = useState<any[]>([]);
  const lerMont = () => A.mtMontadores().then(l => setTodosMont(l || [])).catch(() => setTodosMont([]));
  useEffect(() => { lerMont(); }, []);
  // 🔒 agenda fechada (folga, férias, viagem…): riscada na agenda, como no checklist
  const bloqDia = (dia: string, nomeM?: string) => (todosMont || []).flatMap((m: any) => (m.bloqueios || [])
    .filter((b: any) => b.de <= dia && b.ate >= dia && (!nomeM || m.nome === nomeM)).map((b: any) => ({ id: b.id, montador: m.nome, motivo: b.motivo, de: b.de, ate: b.ate })));
  const RISCO = "repeating-linear-gradient(135deg, rgba(138,46,19,.10) 0 6px, transparent 6px 12px)";
  const Bloq = ({ dia, nomeM }: { dia: string; nomeM?: string }) => {
    const l = bloqDia(dia, nomeM);
    if (!l.length) return null;
    // feriado (todos): uma faixa só
    const todos = l.length >= (todosMont || []).length && (todosMont || []).length > 1;
    const itens = todos ? [{ ...l[0], montador: "Todos os montadores" }] : (mont ? l.filter(b => b.montador === mont) : l);
    return <>{itens.map(b => <div key={b.id + b.montador} title={`${b.montador} · agenda fechada de ${fmtDate(b.de)} a ${fmtDate(b.ate)} — ${b.motivo}`}
      style={{ fontSize: 11, fontWeight: 800, color: "#8A2E13", background: RISCO, border: "1px dashed #C98A6B", borderRadius: 6, padding: "2px 5px", marginBottom: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      <span style={{ textDecoration: "line-through", textDecorationColor: "rgba(138,46,19,.45)" }}>🔒 {mont && !todos ? "" : String(b.montador).split(" ")[0] + " · "}{b.motivo}</span>
      <div style={{ fontWeight: 600, fontSize: 10.5 }}>{b.de === b.ate ? "dia " + fmtDate(b.de) : "de " + fmtDate(b.de).slice(0, 5) + " a " + fmtDate(b.ate).slice(0, 5)}</div></div>)}</>;
  };
  // dia inteiro fechado para o montador filtrado (ou para todos): o dia todo fica riscado
  const fechadoTodo = (dia: string) => { const l = bloqDia(dia); return l.length > 0 && (mont ? l.some(b => b.montador === mont) : l.length >= (todosMont || []).length && (todosMont || []).length > 1); };

  // período visível: o mês inteiro com as semanas das pontas; a semana; o dia
  const r = dataDe(ref);
  const seg = new Date(r); seg.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  const iniMes = new Date(r.getFullYear(), r.getMonth(), 1); const g0 = new Date(iniMes); g0.setDate(1 - ((iniMes.getDay() + 6) % 7));
  const de = modo === "mes" ? iso(g0) : modo === "semana" ? iso(seg) : ref;
  const ate = modo === "mes" ? iso(new Date(g0.getTime() + 41 * 864e5)) : modo === "semana" ? maisDias(iso(seg), 6) : modo === "lista" ? maisDias(ref, 13) : ref;

  const carregar = async () => {
    setExact(null);
    try {
      const [a, b, c] = await Promise.all([A.mtCalendario(de, ate, null), A.mtAgenda(de, ate, null), A.mtCalendarioResumo()]);
      setExact(a || []); setDo360(b || []); setResumo(c || {});
      lerExec();
    } catch (e: any) { toast(e.message); setExact([]); }
  };
  const lerExec = () => { const di = de < hoje() ? de : hoje(); A.mtExecucoes(di, ate > hoje() ? ate : hoje()).then(l => { const m: Record<string, any> = {}; (l || []).forEach((x: any) => { m[x.os + "|" + x.dia] = x; }); setExec(m); }).catch(() => { /* fica o que tinha */ }); };
  useEffect(() => { carregar(); }, [de, ate]);
  // o que os montadores marcam no app aparece sozinho: confere a cada minuto
  useEffect(() => { const t = setInterval(lerExec, 60e3); return () => clearInterval(t); }, [de, ate]);

  const atualizar = async () => {
    setLendo(true); setSinc("Lendo o calendário do Exact… leva cerca de um minuto.");
    try {
      const req = await A.mtCalendarioSincronizar();
      for (let i = 0; i < 70; i++) {
        await new Promise(s => setTimeout(s, 3000));
        const x = await A.mtExactResultado(req);
        if (!x) continue;
        if (x.erro) { setSinc("Não deu: " + x.erro); return; }
        setSinc(`Calendário atualizado: ${x.naJanela} eventos de ${x.montadores} montadores${x.saiu ? " · " + x.saiu + " saíram do Exact" : ""}.`);
        carregar(); return;
      }
      setSinc("O Exact demorou demais. Tente de novo daqui a pouco.");
    } catch (e: any) { setSinc("Não deu: " + e.message); } finally { setLendo(false); }
  };

  // um evento do Exact que dura vários dias vira um bloco em cada dia
  const evs: EvCal[] = [];
  (exact || []).forEach((e: any) => {
    const semOS = !e.os;
    let d = e.de; let n = 0; const total = Math.max(1, Math.round((dataDe(e.ate).getTime() - dataDe(e.de).getTime()) / 864e5) + 1);
    // a cópia do calendário do Exact só é relida de tempos em tempos: se o 360 já remarcou e gravou no Exact
    // (exact = ok), o dia antigo que ainda está na cópia não aparece mais (senão o cliente fica nos dois dias)
    const a360 = e.os ? do360.find((x: any) => Number(x.os) === Number(e.os)) : null;
    while (d <= e.ate && n < 60) {
      n++;
      if (a360 && a360.exact === "ok" && !(a360.dias || []).includes(d)) { d = maisDias(d, 1); continue; }
      const curto = (new Date(e.fim).getTime() - new Date(e.inicio).getTime()) < 11 * 3600e3;
      const xe = exec[e.os + "|" + d];
      evs.push({ key: "x" + e.id + d, os: e.os, ficha: !!e.ficha, dia: d, n, total, montador: e.montadorNome || "—", cliente: e.cliente || e.descricao || "—",
        titulo: e.descricao || "", tipo: e.tipo, classe: e.classe, manutencao: e.manutencao, origem: "exact", hora: curto ? hhmmBR(e.inicio) + "–" + hhmmBR(e.fim) : "", status: e.status, semOS,
        est: xe?.estado || undefined, estHora: xe ? (xe.finalizado ? "finalizada " + hhmm(xe.finalizado) : "iniciada " + hhmm(xe.iniciado)) : "" });
      d = maisDias(d, 1);
    }
  });
  if (com360) do360.forEach((a: any) => (a.dias || []).forEach((d: string, i: number) => {
    if (d < de || d > ate) return;
    const xe = exec[a.os + "|" + d];
    // já está no calendário do Exact (o 360 gravou lá): não desenha duas vezes
    if ((exact || []).some((e: any) => e.os === a.os && d >= e.de && d <= e.ate)) return;
    evs.push({ key: "p" + a.os + d, os: a.os, ficha: true, dia: d, n: i + 1, total: (a.dias || []).length, montador: a.montadorNome || "—", cliente: a.cliente, titulo: a.cliente,
      // o 360 já gravou no Exact (exact = ok): mostra cheio, como os do Exact — a cópia do calendário só chega na próxima leitura
      tipo: a.tipo, classe: a.classe, origem: a.exact === "ok" ? "exact" : "360", etapa: a.etapa, semOS: false,
      exErro: a.exact === "erro" ? String(a.exactErro || "o Exact recusou").replace(/^\["?|"?\]$/g, "").replace(/^(POST|PUT) [^{]*\{\\?"error\\?":\\?"|\\?"\}$/g, "") : "",
      hora: a.inicio ? hhmm(a.inicio) : undefined,
      est: xe?.estado || undefined, estHora: xe ? (xe.finalizado ? "finalizada " + hhmm(xe.finalizado) : "iniciada " + hhmm(xe.iniciado)) : "" });
  }));

  // todos os montadores ativos (mesmo sem nada na semana que está na tela) + quem aparece no calendário do Exact
  const nomes = Array.from(new Set([...(todosMont || []).map((m: any) => m.nome), ...(exact || []).map((e: any) => e.montadorNome)].filter(Boolean))).sort((a: any, b: any) => String(a).localeCompare(String(b), "pt-BR")) as string[];

  // Remarca pelo mesmo caminho do agendamento (mt_agendar: confere linha, capacidade, dias de trabalho e bloqueios,
  // e grava no Exact). O.S. de vários dias: os dias seguidos a partir do novo dia, como o 360 sugere.
  const remarcar = async (e: EvCal, novoDia: string, novoMontNome?: string) => {
    if (!e.os) return;
    const a = do360.find((x: any) => Number(x.os) === Number(e.os));
    if (a?.etapa === "aguardando") { toast("Esta data está aguardando o cliente confirmar — remarque pela ficha e reenvie a mensagem"); return; }
    const nomeM = novoMontNome || a?.montadorNome || e.montador;
    const m = novoMontNome ? todosMont.find(x => x.nome === novoMontNome)
      : (a?.montador ? todosMont.find(x => x.id === a.montador) : null) || todosMont.find(x => String(x.nome).toLowerCase() === String(e.montador).toLowerCase());
    if (!m) { toast("Não achei o montador " + nomeM + " no 360 — remarque pela ficha"); return; }
    const diaAntigo = a?.dias?.[0] || e.dia;
    if (novoDia === diaAntigo && m.id === (a?.montador || m.id) && !novoMontNome) return;
    const hora = a?.inicio ? String(a.inicio).slice(11, 16) : (e.hora ? e.hora.slice(0, 5) : "08:00");
    setMovendo(true);
    try {
      let dias = [novoDia];
      if ((e.total || 1) > 1 || Number(a?.horas || 0) > Number(m.horasDia || 10)) {
        const ops = await A.mtSugerir(Number(e.os), m.id, novoDia, 1);
        if (!ops?.length || ops[0].inicio !== novoDia) { toast(`${fmtDate(novoDia)} não cabe para ${m.nome} (são ${ops?.[0]?.n || "vários"} dias seguidos) — escolha outro dia`); return; }
        dias = ops[0].dias;
      }
      const txt = `Remarcar ${e.cliente.split(" - ")[0]}\nde ${fmtDate(diaAntigo)} (${e.montador}) para ${dias.map(fmtDate).join(", ")} às ${hora} com ${m.nome}?\n\nO Exact é atualizado na hora. Avise o cliente.`;
      if (!confirm(txt)) return;
      await A.mtAgendar(Number(e.os), m.id, dias, hora, false, a?.canal || "telefone", "remarcado na agenda");
      toast("Remarcado ✓ — " + fmtDate(dias[0]) + " com " + m.nome);
      carregar();
    } catch (x: any) { toast(x.message); } finally { setMovendo(false); setArrastando(null); setAlvo(""); }
  };
  // área onde se solta: um dia (semana/mês) ou o quadro de um montador no dia (modo Dia)
  const soltar = (dia: string, montNome?: string) => ({
    onDragOver: (ev: React.DragEvent) => { if (arrastando) { ev.preventDefault(); setAlvo(dia + "|" + (montNome || "")); } },
    onDragLeave: () => setAlvo(a => a === dia + "|" + (montNome || "") ? "" : a),
    onDrop: (ev: React.DragEvent) => { ev.preventDefault(); const e = arrastando; setAlvo(""); setArrastando(null); if (e) remarcar(e, dia, montNome && montNome !== e.montador ? montNome : undefined); },
  });
  const realce = (dia: string, montNome?: string) => alvo === dia + "|" + (montNome || "") ? { outline: "3px dashed #2F86CC", outlineOffset: -3, background: "#E4F1FD" } : {};
  const bq = busca.trim().toLowerCase();
  const vis = evs.filter(e => (!mont || e.montador === mont) && (!bq || (e.cliente + " " + e.titulo + " " + (e.os || "") + " " + e.montador).toLowerCase().includes(bq))
    && (!cat || (cat === "assistencia" ? (e.tipo === "assistencia" || e.tipo === "avulsa" || e.manutencao) && !e.semOS
        : !e.semOS && e.tipo !== "assistencia" && e.tipo !== "avulsa" && !e.manutencao && (e.classe === cat || (e.classe === "misto")))));
  const porDia: Record<string, EvCal[]> = {};
  vis.forEach(e => (porDia[e.dia] = porDia[e.dia] || []).push(e));
  Object.values(porDia).forEach(l => l.sort((a, b) => a.montador.localeCompare(b.montador)));

  const mover = (k: number) => {
    const d = dataDe(ref);
    if (modo === "mes") d.setMonth(d.getMonth() + k, 1); else d.setDate(d.getDate() + (modo === "semana" ? 7 : modo === "lista" ? 14 : 1) * k);
    setRef(iso(d));
  };
  const titulo = modo === "lista" ? `De ${fmtDate(ref)} a ${fmtDate(maisDias(ref, 13))}` : modo === "dia" ? `${NOME_DIA[r.getDay()]}, ${fmtDate(ref)}` : modo === "semana" ? `Semana de ${fmtDate(iso(seg))} a ${fmtDate(maisDias(iso(seg), 6))}`
    : r.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  const Chip = ({ e, compacto }: { e: EvCal; compacto?: boolean }) => {
    const c = corEv(e);
    const clicavel = e.ficha && e.os;
    const arrasta = !!clicavel && e.est !== "finalizada" && e.est !== "andamento" && !movendo;
    // aguardando o cliente confirmar pelo WhatsApp: pontilhado e com ampulheta, como na agenda do checklist
    const agu = e.etapa === "aguardando";
    const vazado = e.origem === "360" || agu;
    return <div onClick={ev => { ev.stopPropagation(); if (clicavel) setFicha(Number(e.os)); }}
      draggable={arrasta} onDragStart={ev => { ev.stopPropagation(); ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", String(e.os)); setArrastando(e); }}
      onDragEnd={() => { setArrastando(null); setAlvo(""); }}
      title={`${e.est === "finalizada" ? "✅ " : e.est === "andamento" ? "🔧 em andamento · " : ""}${e.estHora ? e.estHora + "\n" : ""}${e.montador}\n${e.titulo}${e.hora ? "\n" + e.hora : ""}${e.total > 1 ? "\ndia " + e.n + " de " + e.total : ""}${e.exErro ? "\n✗ NÃO FOI PARA O EXACT: " + e.exErro + "\nAbra a ficha e remarque (outro horário ou dia)." : e.etapa === "aguardando" ? "\n⏳ aguardando o cliente confirmar pelo WhatsApp" : e.origem === "360" ? "\nagendado no 360 (ainda não está no Exact)" : ""}${!clicavel && e.os ? "\n(esta O.S. não está na fila do 360)" : ""}`}
      style={{ cursor: arrasta ? "grab" : clicavel ? "pointer" : "default", borderRadius: 7, padding: compacto ? "2px 6px" : "5px 8px", marginBottom: 4, fontSize: compacto ? 11.5 : 12.5, lineHeight: 1.25,
        background: e.exErro ? "#fef2f2" : vazado ? "#fff" : c.bg, color: e.exErro ? "#b91c1c" : vazado ? c.borda : c.fg, border: e.exErro ? "2px solid #dc2626" : (vazado ? "2px dashed " : "1px solid ") + c.borda,
        outline: e.est === "andamento" ? "3px solid #f59e0b" : undefined, outlineOffset: e.est === "andamento" ? 1 : undefined, opacity: e.est === "finalizada" ? .6 : 1,
        whiteSpace: compacto ? "nowrap" : undefined, overflow: "hidden", textOverflow: "ellipsis" }}>
      {agu ? "⏳ " : ""}{e.est === "finalizada" ? "✅ " : e.est === "andamento" ? "🔧 " : ""}{e.exErro ? <b>✗ Exact · </b> : e.origem === "360" && !agu && <b>360 · </b>}<b>{e.montador.split(" ")[0]}</b> · {e.cliente.split(" - ")[0]}{e.total > 1 && <b> · {e.n}/{e.total}</b>}
      {!compacto && e.hora ? <span style={{ opacity: .85 }}> · {e.hora}</span> : null}
      {!compacto && e.origem === "360" && e.etapa ? <span style={{ opacity: .85 }}> · {ETAPA[e.etapa] || e.etapa}</span> : null}
      {e.os ? <div style={{ lineHeight: 1.2 }}><Fabrica os={e.os} c={e.classe || ""} mini /></div> : null}
    </div>;
  };

  const th: React.CSSProperties = { padding: "8px 6px", fontSize: 12.5, fontWeight: 700, borderBottom: "1px solid var(--line)", textAlign: "center", background: "var(--surface-2)" };
  const hojeIso = hoje();
  const celulas = Array.from({ length: 42 }, (_, i) => { const d = new Date(g0); d.setDate(g0.getDate() + i); return d; });
  const diasSemana = Array.from({ length: 7 }, (_, i) => { const d = new Date(seg); d.setDate(seg.getDate() + i); return d; });

  const [fecharAg, setFecharAg] = useState(false);
  return <section className="view active" id="view-mt-calendario">
    <div className="view-head"><div><h2>📅 Agenda da montagem</h2>
      <p>A mesma agenda do Exact (Agenda de montagem e Calendário de lá), com o que foi agendado pelo 360 e pelo Exact. Agendar no 360 grava no Exact; o que é marcado no Exact aparece aqui em até 15 minutos.
        Borda tracejada = agendado no 360 e ainda não confirmado no Exact. <b style={{ color: "#b91c1c" }}>Vermelho “✗ Exact”</b> = o Exact recusou (em geral horário batendo com outro evento do montador — ele exige 1 h entre um e outro): abra e remarque. Veja por dia, semana, mês ou em lista.</p></div></div>

    <div className="card" style={{ padding: "12px 14px", margin: "6px 0 14px" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <button className="btn sm" onClick={() => mover(-1)}>‹</button>
        <button className="btn sm" onClick={() => setRef(hoje())}>Hoje</button>
        <button className="btn sm" onClick={() => mover(1)}>›</button>
        <b style={{ fontSize: 16, marginLeft: 6, textTransform: "capitalize" }}>{titulo}</b>
        <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setFecharAg(true)} title="Folga, férias, viagem, atestado, feriado">🔒 Fechar agenda de montador</button>
        {fecharAg && <FecharAgendaMont monts={todosMont} inicial={todosMont.find((m: any) => m.nome === mont)?.id || ""} onFechar={() => setFecharAg(false)} onSalvo={lerMont} />}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <select value={mont} onChange={e => setMont(e.target.value)} style={{ padding: "6px 8px", borderRadius: 8, width: "auto", maxWidth: 230 }}>
            <option value="">Todos os montadores</option>{nomes.map(n => <option key={n} value={n}>{n}</option>)}</select>
          <label style={{ fontSize: 12.5, display: "flex", gap: 5, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={com360} onChange={e => setCom360(e.target.checked)} />mostrar agendado no 360</label>
          <div className="subnav" style={{ margin: 0 }}>
            <button className={modo === "dia" ? "on" : ""} onClick={() => setModo("dia")}>Dia</button>
            <button className={modo === "semana" ? "on" : ""} onClick={() => setModo("semana")}>Semana</button>
            <button className={modo === "mes" ? "on" : ""} onClick={() => setModo("mes")}>Mês</button>
            <button className={modo === "lista" ? "on" : ""} onClick={() => setModo("lista")}>☰ Lista</button>
          </div>
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="cliente, O.S., montador" style={{ padding: "6px 8px", borderRadius: 8, width: 170 }} />
          <button className="btn sm" disabled={lendo} onClick={atualizar}>↻ Atualizar do Exact agora</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, fontSize: 12, alignItems: "center" }}>
        {([["", "Tudo"], ["projetado", "🪵 Projetado"], ["pronta", "📦 Linha pronta"], ["assistencia", "🛠 Assistência"]] as [string, string][]).map(([k, n]) =>
          <button key={k} className={"chip" + (cat === k ? " on" : "")} onClick={() => setCat(k as any)}>{n}</button>)}
        <span style={{ display: "flex", gap: 5, alignItems: "center", marginLeft: 8 }}><i style={{ width: 11, height: 11, borderRadius: 3, background: COR.projetado, display: "inline-block" }} />projetado</span>
        <span style={{ display: "flex", gap: 5, alignItems: "center" }}><i style={{ width: 11, height: 11, borderRadius: 3, background: COR.pronta, display: "inline-block" }} />linha pronta</span>
        <span style={{ display: "flex", gap: 5, alignItems: "center" }}><i style={{ width: 11, height: 11, borderRadius: 3, background: AMARELO, display: "inline-block" }} />assistência</span>
        <span style={{ display: "flex", gap: 5, alignItems: "center" }}><i style={{ width: 11, height: 11, borderRadius: 3, background: "#e5e7eb", border: "1px solid #9ca3af", display: "inline-block" }} />aviso sem O.S. (consulta, continuação…)</span>
        <span className="hint" style={{ marginLeft: "auto" }}>espelho de {resumo?.espelho ? fmtDateTime(resumo.espelho) : "— ainda não lido"}</span>
      </div>
      {sinc && <div className="aviso-anexo" style={{ marginBottom: 10 }}>{sinc}</div>}

      {exact !== null && (() => {
        // placar do dia: o dia aberto (no modo Dia) ou hoje
        const dP = modo === "dia" ? ref : hojeIso;
        const porOs = new Map<number, EvCal>();
        vis.filter(e => e.dia === dP && !e.semOS && e.os).forEach(e => { const k = Number(e.os); const ja = porOs.get(k); if (!ja || (e.est && !ja.est)) porOs.set(k, e); });
        const l = Array.from(porOs.values());
        const and = l.filter(e => e.est === "andamento").length, fin = l.filter(e => e.est === "finalizada").length;
        const caixa = (n: number, t: string, cor: string) => <div style={{ flex: "1 1 140px", border: "1px solid " + cor + "66", background: cor + "14", borderRadius: 12, padding: "8px 12px" }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: cor, lineHeight: 1.1 }}>{n}</div><div style={{ fontSize: 12.5, fontWeight: 700 }}>{t}</div></div>;
        return <div style={{ marginBottom: 12 }}>
          <div className="hint" style={{ marginBottom: 6 }}>{dP === hojeIso ? "Hoje" : NOME_DIA[dataDe(dP).getDay()]} · {fmtDate(dP)}{mont ? " · " + mont : ""} — conta cada O.S. uma vez; atualiza sozinho a cada minuto</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {caixa(l.length - and - fin, "a realizar", "#486356")}
            {caixa(and, "🔧 em andamento", "#d97706")}
            {caixa(fin, "✅ finalizadas pelo montador", "#16a34a")}
            {caixa(l.length, "no total do dia", "#006A3E")}
          </div>
        </div>;
      })()}

      {exact === null ? <div className="empty">Carregando a agenda…</div>
      : modo === "lista" ? (() => {
        const dias = Array.from(new Set([...Object.keys(porDia), ...Array.from({ length: 14 }, (_, k) => maisDias(de, k)).filter(d => bloqDia(d).length)])).filter(d => d >= de && d <= ate).sort();
        if (!dias.length) return <div className="empty"><div className="big">Nada nestes 14 dias</div>Use ‹ › para andar no tempo.</div>;
        return <div>{dias.map(d => <div key={d} style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 900, padding: "6px 2px", borderBottom: "2px solid var(--line)", color: d === hojeIso ? "var(--st-concluida)" : undefined }}>
            {d === hojeIso ? "Hoje · " : ""}{NOME_DIA[dataDe(d).getDay()]}, {fmtDate(d)} <span className="pill">{(porDia[d] || []).length}</span></div>
          <div style={{ marginTop: 4 }}><Bloq dia={d} /></div>
          {(porDia[d] || []).map(e => { const c = corEv(e); const clicavel = e.ficha && e.os;
            return <div key={e.key} className="cli-row" onClick={() => clicavel && setFicha(Number(e.os))} style={{ cursor: clicavel ? "pointer" : "default", borderLeft: "5px " + (e.origem === "360" || e.etapa === "aguardando" ? "dashed " : "solid ") + c.borda, opacity: e.est === "finalizada" ? .65 : 1 }}>
              <div style={{ minWidth: 92, fontWeight: 800 }}>{e.hora || "dia todo"}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="nome">{e.etapa === "aguardando" ? "⏳ " : ""}{e.est === "finalizada" ? "✅ " : e.est === "andamento" ? "🔧 " : ""}{e.cliente.split(" - ")[0]} {e.os ? <><small style={{ color: "var(--ink-faint)" }}>O.S. {e.os}</small> <Fabrica os={e.os} c={e.classe || ""} /></> : null}{e.total > 1 ? <b> · dia {e.n}/{e.total}</b> : null}</div>
                <div className="meta">🧰 {e.montador}{e.semOS ? " · aviso sem O.S." : ""}{e.origem === "360" ? " · agendado no 360 (aguardando o Exact)" : ""}{e.estHora ? " · " + e.estHora : ""}</div>
              </div>
            </div>; })}
        </div>)}</div>;
      })()
      : modo === "dia" ? (
        !(porDia[ref] || []).length && !bloqDia(ref).length ? <div className="empty"><div className="big">Nada neste dia</div>{resumo?.eventos ? "Nenhum montador com agenda." : "O calendário do Exact ainda não foi lido: toque em “Atualizar do Exact agora”."}</div>
        : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 10 }}>
          {Array.from(new Set([...(porDia[ref] || []).map(e => e.montador), ...bloqDia(ref).map(b => b.montador)])).filter(m => !mont || m === mont).map(m => { const fb = bloqDia(ref, m).length > 0;
            return <div key={m} className="panel" style={{ padding: 10, ...(fb ? { background: RISCO, borderStyle: "dashed" } : {}), ...realce(ref, m) }} {...soltar(ref, m)}>
            <h3 style={{ margin: "0 0 6px", fontSize: 14, ...(fb ? { textDecoration: "line-through", color: "#8A2E13" } : {}) }}>🔧 {m}</h3><Bloq dia={ref} nomeM={m} />{(porDia[ref] || []).filter(e => e.montador === m).map(e => <Chip key={e.key} e={e} />)}</div>; })}
        </div>)
      : modo === "semana" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden" }}>
          {diasSemana.map(d => { const i = iso(d); return <div key={i} style={{ ...th, color: i === hojeIso ? "var(--st-concluida)" : undefined }}>{DIAS_SEM[d.getDay()]}<div style={{ fontSize: 11, fontWeight: 400 }}>{fmtDate(i)}</div></div>; })}
          {diasSemana.map(d => { const i = iso(d), l = porDia[i] || [];
            return <div key={i} onClick={() => { setRef(i); setModo("dia"); }} {...soltar(i)} style={{ minHeight: 220, padding: 5, borderLeft: "1px solid var(--line-soft)", cursor: "pointer", background: fechadoTodo(i) ? RISCO : i === hojeIso ? "var(--st-concluida-bg)" : undefined, ...realce(i) }}>
              <Bloq dia={i} />
              {l.length > 0 && <div className="hint" style={{ marginBottom: 4 }}>{l.length} marcação(ões)</div>}
              {l.map(e => <Chip key={e.key} e={e} compacto />)}
            </div>; })}
        </div>)
      : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden" }}>
          {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(n => <div key={n} style={th}>{n}</div>)}
          {celulas.map(d => { const i = iso(d), l = porDia[i] || [], fora = d.getMonth() !== r.getMonth();
            return <div key={i} onClick={() => { setRef(i); setModo("semana"); }} {...soltar(i)} style={{ minHeight: 100, padding: 5, borderTop: "1px solid var(--line-soft)", borderLeft: "1px solid var(--line-soft)", cursor: "pointer", opacity: fora ? .5 : 1, background: fechadoTodo(i) ? RISCO : i === hojeIso ? "var(--st-concluida-bg)" : undefined, ...realce(i) }}>
              <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 3, display: "flex", justifyContent: "space-between" }}><span>{d.getDate()}</span>{l.length > 0 && <span className="pill">{l.length}</span>}</div>
              <Bloq dia={i} />
              {l.slice(0, 4).map(e => <Chip key={e.key} e={e} compacto />)}
              {l.length > 4 && <div style={{ fontSize: 11, color: "var(--ink-faint)" }}>+{l.length - 4} — clique para ver</div>}
            </div>; })}
        </div>)}
      <div className="hint" style={{ marginTop: 8 }}>{movendo ? "⏳ Remarcando…" : <>✋ <b>Arraste o cliente</b> para outro dia para remarcar (no modo <b>Dia</b>, arraste para o quadro de outro montador para trocar o montador). Clique na marcação para abrir a ficha — lá dá para remarcar, trocar o montador ou devolver para a fila. Na semana e no mês, clique no dia para abrir.</>}</div>
    </div>

    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/* ══════════════════════════════════════════════════════ 5 · TICKETS FINALIZADOS */
// O que o 360 finalizou — hoje, "montagem realizada pelo cliente" — e se o Exact confirmou o FINALIZADO.
export function MtFinalizados() {
  const { toast } = useApp() as any;
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);
  const [ficha, setFicha] = useState<number | null>(null);
  const carregar = async () => { try { setLista(await A.mtFinalizados(q, 300) || []); } catch (e: any) { toast(e.message); setLista([]); } };
  useEffect(() => { const t = setTimeout(carregar, q ? 400 : 0); return () => clearTimeout(t); }, [q]);
  const EX: Record<string, [string, string]> = { ok: ["✓ finalizado no Exact", "var(--st-concluida)"], enviando: ["⏳ enviando ao Exact", "#b45309"],
    erro: ["✗ Exact não finalizou", "#c0392b"], desligado: ["só no 360 (envio desligado)", "var(--ink-faint)"] };
  return <section className="view active" id="view-mt-finalizados">
    <div className="view-head"><div><h2>✅ Tickets finalizados</h2>
      <p>Tickets de montagem finalizados pelo 360 sem montador e sem pagamento — hoje, quando <b>o próprio cliente montou</b>. Clique para abrir a ficha.</p></div></div>
    <div className="toolbar">
      <div className="search"><input placeholder="Cliente, venda ou nº da O.S." value={q} onChange={e => setQ(e.target.value)} /></div>
      <button className="btn sm" onClick={carregar}>↻ Atualizar</button>
    </div>
    {lista === null ? <div className="empty">Carregando…</div>
      : !lista.length ? <div className="empty"><div className="big">Nenhum ticket finalizado pelo 360</div>Na ficha da O.S., use “Montagem realizada pelo cliente — finalizar ticket”.</div>
      : <div className="list">{lista.map((x: any) => {
        const [txt, cor] = EX[x.exact] || [x.exact || "—", "var(--ink-faint)"];
        return <div key={x.os} className="cli-row" onClick={() => setFicha(x.os)} style={{ borderLeft: "4px solid " + (COR[x.classe] || "transparent") }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="nome">{x.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {x.externo || x.os}{x.venda ? " · venda " + x.venda : ""}</small></div>
            <div className="meta">🏁 montagem realizada pelo cliente · {fmtDateTime(x.em)} · por {x.por || "—"}{x.obs ? " · " + x.obs : ""}</div>
            <div className="meta">📍 {x.endereco || "—"} · {TIPO[x.tipo] || x.tipo} · ⏱ {x.horas} h · {fmtMoeda(x.valor)} que <b>não</b> serão pagos</div>
            {x.exact === "erro" && x.exactErro && <div className="meta" style={{ color: "#c0392b" }}>{x.exactErro}</div>}
          </div>
          <div className="dir"><SeloClasse c={x.classe} os={x.os} /><div style={{ fontWeight: 800, fontSize: 12, color: cor, marginTop: 4 }}>{txt}</div></div>
        </div>;
      })}</div>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/* ═══════════════ 🔎 BUSCAR CLIENTE — todas as O.S. de montagem, com a situação de cada uma */
const SIT: Record<string, [string, string]> = {
  a_agendar: ["⏳ A agendar", "var(--ink-soft)"], agendada: ["📅 Agendada", "var(--primary)"], andamento: ["🔧 Em andamento", "#b45309"],
  montada: ["✅ Montada · análise/pagamento", "var(--st-concluida)"], finalizada: ["🏁 Finalizada", "var(--st-concluida)"],
  assistencia: ["🛠 Assistência / peça", "#d97706"], rejeitada: ["✗ Rejeitada", "#c0392b"], cancelada: ["Cancelada / saiu", "var(--ink-faint)"],
};
export function MtBuscar() {
  const { toast } = useApp() as any;
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [lista, setLista] = useState<any[] | null>(null);
  const [cont, setCont] = useState<Record<string, number>>({});
  const [ficha, setFicha] = useState<number | null>(null);
  const carregar = async () => {
    setLista(null);
    try { setLista(await A.mtBuscar(q, filtro, q ? 150 : 80) || []); } catch (e: any) { toast(e.message); setLista([]); }
  };
  useEffect(() => { A.mtBuscarContagem().then(c => setCont(c || {})).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(carregar, q ? 400 : 0); return () => clearTimeout(t); }, [q, filtro]);
  const total = Object.values(cont).reduce((a, b) => a + Number(b || 0), 0);
  const ETQ: Record<string, string> = { ASSEMBLE_PENDING_SCHEDULE: "pendente de agendamento", ASSEMBLE_PENDING: "aguardando montagem", ASSEMBLE_WAITING_ANALYSIS: "aguardando análise",
    ASSEMBLE_REJECTED: "rejeitada", ASSEMBLE_TECHNICAL_ASSISTANCE: "assistência técnica", ASSEMBLE_WAITING_PARTS: "aguardando peça", ASSEMBLE_APPROVED: "aprovada",
    ASSEMBLE_PAYMENT_APPROVED: "pagamento aprovado", ASSEMBLE_FINALIZED: "finalizada", ASSEMBLE_CANCELLED: "cancelada" };
  return <section className="view active" id="view-mt-buscar">
    <div className="view-head"><div><h2>🔎 Buscar cliente</h2>
      <p>Todas as O.S. de montagem, em qualquer situação. Busque pelo <b>nº da O.S.</b> (o do Exact ou o interno), <b>venda</b>, <b>nome</b>, <b>telefone</b> ou <b>CPF</b>. Clique para abrir a ficha.</p></div></div>
    <div className="toolbar">
      <div className="search"><input autoFocus placeholder="O.S., venda, nome, telefone ou CPF" value={q} onChange={e => setQ(e.target.value)} /></div>
      <button className="btn sm" onClick={carregar}>↻ Atualizar</button>
    </div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "4px 0 12px" }}>
      <button className={"btn sm" + (filtro === "todos" ? "" : " ghost")} onClick={() => setFiltro("todos")}>Todas {total ? "· " + total : ""}</button>
      {Object.entries(SIT).map(([k, [l]]) => <button key={k} className={"btn sm" + (filtro === k ? "" : " ghost")} onClick={() => setFiltro(k)}>{l}{cont[k] ? " · " + cont[k] : ""}</button>)}
    </div>
    {lista === null ? <div className="empty">Buscando…</div>
      : !lista.length ? <div className="empty"><div className="big">Nada encontrado</div>{q ? "Confira o número ou tente pelo nome do cliente." : "Nenhuma O.S. nesta situação."}</div>
      : <>{!q && <div className="hint" style={{ marginBottom: 6 }}>Mostrando as {lista.length} mais recentes{filtro !== "todos" ? " desta situação" : ""}. Digite para achar qualquer uma.</div>}
        <div className="list">{lista.map((x: any) => {
        const [txt, cor] = SIT[x.situacao] || [x.situacao, "var(--ink-faint)"];
        return <div key={x.os} className="cli-row" onClick={() => setFicha(x.os)} style={{ borderLeft: "4px solid " + (COR[x.classe] || "transparent") }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="nome">{x.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {x.numero}{x.numero !== x.os ? " (" + x.os + ")" : ""}{x.venda ? " · venda " + x.venda : ""}</small></div>
            <div className="meta">
              {x.agenda?.de ? <span style={{ color: x.agenda.etapa === "aguardando" ? "#155C9C" : "#15803d" }}>{x.agenda.etapa === "aguardando" ? "⏳ oferecido " : "📅 "}<b>{textoAgenda(x.agenda)}</b> · 🧰 <b>{x.agenda.montador || "—"}</b>{x.agenda.origem === "exact" ? " · (agendado no Exact)" : x.agendadoPor ? " · agendou " + x.agendadoPor : ""}</span>
                : x.dias?.length ? <>📅 <b>{faixa(x.dias)}</b>{x.hora ? " às " + String(x.hora).slice(11, 16) : ""} · 🧰 {x.montador || "—"}{x.agendadoPor ? " · agendou " + x.agendadoPor : ""}</> : "sem agendamento"}
              {x.iniciado && !x.concluido ? " · 🔧 iniciada " + fmtDateTime(x.iniciado) : ""}{x.concluido ? " · ✅ montador finalizou " + fmtDateTime(x.concluido) : ""}
            </div>
            <div className="meta">{x.cidade || "—"} · {TIPO[x.tipo] || x.tipo} · ⏱ {x.horas} h · {fmtMoeda(x.valor)} · Exact: <b>{ETQ[x.status] || x.status}</b>{x.pai ? " · assistência da O.S. " + x.pai : ""}</div>
          </div>
          <div className="dir"><SeloClasse c={x.classe} os={x.os} /><div style={{ fontWeight: 800, fontSize: 12, color: cor, marginTop: 4 }}>{txt}</div></div>
        </div>;
      })}</div></>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/* ═══════════════ 🔍 ANÁLISE DE MONTAGENS — o montador finalizou no app; olhar as fotos e aprovar ou devolver */
const mapa = (g: any) => g ? "https://www.google.com/maps?q=" + g.lat + "," + g.lng : "";
const dur = (a: string, b: string) => { const m = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
function CartaoAnalise({ x, links, mudou }: { x: any; links: Record<string, string>; mudou: () => void }) {
  const { toast } = useApp() as any;
  const [ver, setVer] = useState<number | null>(null);
  const [devolvendo, setDevolvendo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [indo, setIndo] = useState(false);
  const [conc, setConc] = useState<any>(undefined);
  const [selfie, setSelfie] = useState("");
  useEffect(() => { A.mtAnaliseConclusao(x.exec).then(async (c: any) => { setConc(c || null);
    if (c?.selfie) { const { data } = await sb.storage.from("montagem").createSignedUrl(c.selfie, 3600); setSelfie(data?.signedUrl || ""); } }).catch(() => setConc(null)); }, [x.exec]);
  const fotos = (x.fotos || []).map((f: any) => ({ url: links[f.path] || "", nome: /checklist/.test(f.path) ? "Checklist assinado" : fmtDateTime(f.em) }));
  const BOM = [1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 0, 1];
  const probl = (conc?.itens || []).filter((it: any, i: number) => it.r !== "na" && (it.r === "sim" ? 1 : 0) !== BOM[i]);
  const aprovar = async () => {
    setIndo(true);
    try { const r = await A.mtAnaliseAprovar(x.exec); toast(r?.exact ? "✅ Aprovada — enviando ao Exact (Aguardando aprovação de pagamento)" : "✅ Aprovada no 360"); mudou(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  const devolver = async () => {
    if (motivo.trim().length < 5) { toast("Escreva o motivo — é o que o montador vai ler"); return; }
    setIndo(true);
    try { await A.mtAnaliseDevolver(x.exec, motivo.trim()); toast("↩️ Devolvida ao montador"); mudou(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  const RAPIDOS = ["A foto precisa ser do cliente segurando a plaquinha, com o rosto aparecendo", "Faltou foto de um dos ambientes", "Foto sem mostrar a montagem inteira", "Faltou a foto da placa / aprovação do cliente", "Acabamento ou regulagem de portas a ajustar", "Faltou instalar puxadores / acessórios"];
  return <div className="panel" style={{ marginBottom: 14, borderLeft: "5px solid " + (x.analise === "devolvida" ? "#c0392b" : x.analise === "aprovada" ? "var(--st-concluida)" : "#d97706") }}>
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 260 }}>
        <h3 style={{ margin: 0 }}>{x.cliente || "—"} <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>O.S. {x.numero}{x.venda ? " · venda " + x.venda : ""}</small></h3>
        <div className="meta">🧰 <b>{x.montador}</b> · 📅 {fmtDate(x.dia)} · ▶ {fmtDateTime(x.iniciado)} → ✅ {fmtDateTime(x.finalizado)} ({dur(x.iniciado, x.finalizado)})</div>
        <div className="meta">📍 {x.endereco || "—"} · ⏱ {x.horas} h previstas · {fmtMoeda(x.valor)}</div>
        <div className="meta">GPS: {x.gpsIni ? <a href={mapa(x.gpsIni)} target="_blank" rel="noreferrer">início no mapa</a> : "início sem GPS"} · {x.gpsFim ? <a href={mapa(x.gpsFim)} target="_blank" rel="noreferrer">fim no mapa</a> : "fim sem GPS"}</div>
        {(x.produtos || []).length > 0 && <div className="meta">🧱 {(x.produtos || []).join(" · ")}</div>}
        {x.obs && <div className="meta" style={{ whiteSpace: "pre-wrap" }}>📝 {x.obs}</div>}
        {x.reenvios > 0 && <div className="meta" style={{ color: "#b45309", fontWeight: 700 }}>🔁 reenviada {x.reenvios}× depois de devolvida</div>}
        {(x.hist || []).filter((h: any) => h.o_que === "devolvida").map((h: any, i: number) => <div key={i} className="meta" style={{ color: "#c0392b" }}>↩️ devolvida por {h.por} em {fmtDateTime(h.em)}: {h.motivo}</div>)}
        {x.analise === "aprovada" && <div className="meta" style={{ color: "var(--st-concluida)", fontWeight: 800 }}>✅ aprovada por {x.analisePor} em {fmtDateTime(x.analiseEm)}</div>}
        <div className="meta">Exact: {x.exact === "ok" ? <b>{String(x.exactStatus || "").replace("ASSEMBLE_", "").toLowerCase().replace(/_/g, " ")}</b> : x.exact === "enviando" ? "⏳ enviando…" : x.exact === "erro" ? <span style={{ color: "#c0392b" }}>✗ {x.exactErro}</span> : "—"}</div>
      </div>
    </div>
    {conc === null ? <div className="aviso-anexo" style={{ marginTop: 8 }}>Sem checklist de conclusão assinado (finalizada antes da regra nova)</div>
      : conc && <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 8, padding: 10, borderRadius: 10, background: probl.length || conc.assistencia ? "rgba(192,57,43,.07)" : "var(--st-concluida-bg)" }}>
        {selfie && <img src={selfie} alt="" style={{ width: 70, height: 88, objectFit: "cover", borderRadius: 8 }} />}
        <div className="meta" style={{ flex: 1 }}>
          📋 <b>{conc.manual ? "Checklist em papel" : "Checklist assinado por " + conc.cliente_nome}</b> em {fmtDateTime(conc.criado_em)} {conc.manual ? "" : conc.satisfeito ? " · ✅ satisfeito(a)" : " · não marcou satisfeito"}{conc.ciente_pendencia ? " · ciente de pendência" : ""}<br />
          {probl.length ? <span style={{ color: "#c0392b", fontWeight: 700 }}>⚠ {probl.map((p: any) => p.p.replace("?", "") + ": " + (p.r === "sim" ? "sim" : "não")).join(" · ")}</span> : conc.manual ? "Confira os itens e a assinatura na foto do papel" : "Todos os 13 itens conferidos sem problema"}
          {conc.assistencia && <><br /><span style={{ color: "#c0392b", fontWeight: 700 }}>🛠 Assistência: {conc.assistencia_desc}</span></>}
          {conc.obs && <><br />📝 {conc.obs}</>}
        </div>
      </div>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
      {fotos.length ? fotos.map((f: any, i: number) => <button key={i} type="button" onClick={() => setVer(i)} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }}>
        {f.url ? <img src={f.url} alt="" loading="lazy" style={{ width: 190, height: 190, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />
          : <div style={{ width: 190, height: 190, borderRadius: 10, background: "var(--surface-2)" }} />}</button>)
        : <div className="aviso-anexo">Sem fotos</div>}
    </div>
    {x.analise === "pendente" && (indo ? <div className="hint">Registrando…</div> : !devolvendo
      ? <div style={{ display: "flex", gap: 8 }}>
        <button className="btn" style={{ background: "var(--st-concluida)", borderColor: "var(--st-concluida)", color: "#fff", fontWeight: 800 }} onClick={aprovar}>✅ Aprovar</button>
        <button className="btn ghost" style={{ color: "#c0392b", borderColor: "#c0392b", fontWeight: 800 }} onClick={() => setDevolvendo(true)}>↩️ Devolver ao montador</button>
      </div>
      : <div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
          {RAPIDOS.map(r => <button key={r} className="btn sm ghost" onClick={() => setMotivo(m => (m ? m + "; " : "") + r)}>{r}</button>)}
        </div>
        <textarea value={motivo} onChange={e => setMotivo(e.target.value)} rows={3} autoFocus placeholder="Por que está devolvendo? O que o montador precisa ajustar?"
          style={{ width: "100%", padding: 8, borderRadius: 8, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)", fontSize: 14 }} />
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
          <button className="btn" style={{ background: "#c0392b", borderColor: "#c0392b", color: "#fff", fontWeight: 800 }} onClick={devolver}>Devolver com esta justificativa</button>
          <button className="btn ghost" onClick={() => { setDevolvendo(false); setMotivo(""); }}>Cancelar</button>
        </div>
      </div>)}
    {ver !== null && <FotoViewer fotos={fotos} inicio={ver} onFechar={() => setVer(null)} />}
  </div>;
}
/** fotos da análise de uma O.S.: as do app do Exact (por produto/categoria) + anexos do ticket */
export function FotosAnaliseOS({ os, exec }: { os: number; exec?: number }) {
  const [f, setF] = useState<any[] | null>(null); const [anexos, setAnexos] = useState<any[]>([]); const [erro, setErro] = useState("");
  const [ver, setVer] = useState<number | null>(null); const [conc, setConc] = useState<any>(null);
  useEffect(() => { (async () => {
    try {
      const [req, fi] = await Promise.all([A.mtAnaliseFotos(os), A.mtFicha(os).catch(() => null)]);
      setAnexos(((fi as any)?.imagens || []).filter((x: any) => x?.url && !/pdf/i.test(x.mime || "")));
      if (exec) A.mtAnaliseConclusao(exec).then(setConc).catch(() => {});
      for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 1200)); const r = await A.mtExactResultado(req); if (!r) continue;
        if (r.erro) { setErro(r.erro); setF([]); return; } setF(r.fotos || []); return; }
      setErro("O Exact demorou demais"); setF([]);
    } catch (e: any) { setErro(e.message); setF([]); }
  })(); }, [os]);
  const et = useEtapasAnalise(os);
  // a plaquinha do cliente é sempre a primeira; as fotos do 360 voltam do Exact como anexo, então não repete
  const ePlaca = (x: any) => x.etapa === "plaquinha" || (x.cat && ordemCat(x.cat) === 0);
  const todas = [...et.filter(x => x.url).map(x => ({ url: x.url, nome: ETAPAS[x.etapa]?.t || "", etapa: x.etapa, aprovado: x.aprovado, motivo: x.motivo, em: x.em, cat: "" })),
    ...(f || []).filter(x => !/video/.test(x.mime || "")).sort((x, y) => ordemCat(x.cat || "") - ordemCat(y.cat || "")).map(x => ({ url: x.url, cat: x.cat || "", nome: nomeCat(x.cat || "") + (x.produto ? " · " + x.produto : "") })),
    ...anexos.filter((x: any) => !et.length || !/^([1-4]-(caixas|movel|plaquinha)|checklist-)/.test(x.nome || "")).map((x: any) => ({ url: x.url, cat: "", nome: "Anexo · " + (x.nome || "") }))] as any[];
  const imgs = [...todas.filter(ePlaca), ...todas.filter(x => !ePlaca(x))];
  const placa = imgs.length && ePlaca(imgs[0]) ? imgs[0] : null;
  const videos = (f || []).filter(x => /video/.test(x.mime || ""));
  return <div style={{ padding: "8px 0 4px" }}>
    {conc && <div className="meta" style={{ marginBottom: 6 }}>{conc.manual ? <>📄 <b>Checklist em papel</b>: confira os itens e a assinatura na foto</> : <>📋 Checklist assinado por <b>{conc.cliente_nome}</b> · {conc.satisfeito ? "satisfeito(a)" : "não marcou satisfeito"}</>}{conc.assistencia ? " · 🛠 " + conc.assistencia_desc : ""}</div>}
    {(placa || f !== null) && <PlacaAnalise url={placa?.url} feliz={placa?.aprovado} motivo={placa?.motivo} em={placa?.em} abrir={() => setVer(0)} />}
    {f === null && !imgs.length ? <div className="hint">Buscando as fotos no Exact…</div> : erro && !imgs.length ? <div className="aviso-anexo">{erro}</div>
      : !imgs.length && !videos.length ? <div className="aviso-anexo">Sem fotos nesta O.S.</div>
      : <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {imgs.map((x, i) => x === placa ? null : <button key={i} type="button" onClick={() => setVer(i)} title={x.nome} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in", textAlign: "left" }}>
          <img src={x.url} loading="lazy" alt="" style={{ width: 150, height: 150, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)", display: "block" }} />
          <div style={{ fontSize: 11, width: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--ink-soft)" }}>{x.nome}</div></button>)}
        {videos.map((x, i) => <video key={"v" + i} src={x.url} controls preload="none" style={{ width: 220, height: 150, borderRadius: 8, background: "#000" }} />)}
      </div>}
    {ver !== null && <FotoViewer fotos={imgs} inicio={ver} onFechar={() => setVer(null)} />}
  </div>;
}
export function MtAnalise() {
  const { toast } = useApp() as any;
  const [aba, setAba] = useState<"fila" | "decididas">("fila");
  const [monts, setMonts] = useState<any[]>([]);
  const [mont, setMont] = useState("");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [aberta, setAberta] = useState<number | null>(null);
  const [ficha, setFicha] = useState<number | null>(null);
  const [pode, setPode] = useState(false);          // gestor: vê valores
  const [podeAprovar, setPodeAprovar] = useState(false); // equipe da montagem: aprova e rejeita
  const [rejeitando, setRejeitando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [indo, setIndo] = useState(false);
  const [dec, setDec] = useState<any[] | null>(null);
  // período pela data de FINALIZAÇÃO da montagem (o ciclo de pagamento do montador)
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [todas, setTodas] = useState<any[] | null>(null);
  const carregar = async () => {
    try { const l = await A.mtAnaliseFila("", q, 3000); setTodas(l || []); }
    catch (e: any) { toast(e.message); setTodas([]); }
  };
  useEffect(() => { sb.rpc("_mt_pode_valor").then(({ data }) => setPode(!!data)); sb.rpc("pode_mt_analise").then(({ data }) => setPodeAprovar(!!data)); }, []);
  useEffect(() => { setTodas(null); const t = setTimeout(carregar, q ? 400 : 0); return () => clearTimeout(t); }, [q]);
  const diaFin = (x: any) => x.finalizada ? new Date(new Date(x.finalizada).getTime() - 3 * 3600e3).toISOString().slice(0, 10) : "";
  const noPeriodo = (x: any) => (!de && !ate) || (!!diaFin(x) && (!de || diaFin(x) >= de) && (!ate || diaFin(x) <= ate));
  const doPeriodo = (todas || []).filter(noPeriodo);
  const semData = (de || ate) ? (todas || []).filter(x => !x.finalizada).length : 0;
  useEffect(() => {
    if (todas === null) { setLista(null); return; }
    const g: Record<string, number> = {};
    doPeriodo.forEach(x => { g[x.montador || "—"] = (g[x.montador || "—"] || 0) + 1; });
    setMonts(Object.entries(g).map(([montador, n]) => ({ montador, n })).sort((a, b) => a.montador.localeCompare(b.montador)));
    const l = doPeriodo.filter(x => !mont || x.montador === mont);
    setLista(l); setSel(s => s.filter(id => l.some((x: any) => x.os === id)));
  }, [todas, mont, de, ate]);
  const hojeL = hoje();
  const somaD = (d: string, n: number) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const segunda = somaD(hojeL, -((new Date(hojeL + "T12:00").getDay() + 6) % 7));
  const periodos: [string, string, string][] = [
    ["Esta semana", segunda, hojeL], ["Semana passada", somaD(segunda, -7), somaD(segunda, -1)],
    ["Este mês", hojeL.slice(0, 8) + "01", hojeL],
    ["Mês passado", (() => { const d = new Date(hojeL.slice(0, 8) + "01T12:00"); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 10); })(), somaD(hojeL.slice(0, 8) + "01", -1)]];
  const totalPeriodo = doPeriodo.reduce((s, x) => s + Number(x.valor || 0), 0);
  useEffect(() => { if (aba !== "decididas") return; const f = () => A.mtAnaliseDecisoes(200).then(setDec).catch(() => {}); f(); const t = setInterval(f, 5000); return () => clearInterval(t); }, [aba]);
  const total = doPeriodo.length;
  const selV = (lista || []).filter(x => sel.includes(x.os)).reduce((s, x) => s + Number(x.valor || 0), 0);
  const decidir = async (acao: "aprovar" | "devolver") => {
    if (acao === "aprovar" && !confirm(`Aprovar ${sel.length} O.S. (${fmtMoeda(selV)})? No Exact elas vão para "Aguardando aprovação de pagamento".`)) return;
    setIndo(true);
    try { const r = await A.mtAnaliseDecidir(sel, acao, motivo); toast((acao === "aprovar" ? "✅ " : "↩️ ") + r.n + " O.S. enviadas ao Exact"); setSel([]); setRejeitando(false); setMotivo(""); await carregar(); setAba("decididas"); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  const RAP = ["A foto precisa ser do cliente segurando a plaquinha, com o rosto aparecendo", "Faltam fotos obrigatórias", "Faltou a foto da placa / aprovação do cliente", "Fotos não mostram a montagem completa", "Faltou o checklist assinado", "Montagem com pendência"];
  return <section className="view active" id="view-mt-analise">
    <div className="view-head"><div><h2>🔍 Análise de montagens <span className="pill">{total} aguardando</span></h2>
      <p>A coluna <b>Aguardando análise</b> do Exact (atualiza a cada 30 min). Escolha o montador, abra as fotos e aprove ou rejeite — uma ou várias de uma vez.
        Aprovar → <b>Aguardando aprovação de pagamento</b> no Exact; rejeitar → <b>Rejeitados</b>, com o motivo no comentário da O.S.{!podeAprovar && " Só a equipe da montagem aprova e rejeita."}</p></div></div>
    <div className="subnav" style={{ marginBottom: 10 }}>
      <button className={aba === "fila" ? "on" : ""} onClick={() => setAba("fila")}>Aguardando análise</button>
      <button className={aba === "decididas" ? "on" : ""} onClick={() => setAba("decididas")}>Decididas pelo 360</button>
    </div>
    {aba === "decididas" ? (dec === null ? <div className="empty">Carregando…</div> : !dec.length ? <div className="empty">Nenhuma decisão ainda.</div>
      : <div className="list">{dec.map((x: any, i: number) => <div key={i} className="cli-row" style={{ cursor: "default", borderLeft: "4px solid " + (x.acao === "aprovar" ? "var(--st-concluida)" : "#c0392b") }}>
        <div style={{ flex: 1 }}><div className="nome">{x.acao === "aprovar" ? "✅ Aprovada" : "↩️ Rejeitada"} · {x.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {x.numero}</small></div>
          <div className="meta">🧰 {x.montador || "—"} · {fmtMoeda(x.valor)} · {x.por} · {fmtDateTime(x.em)}{x.motivo ? " · " + x.motivo : ""}</div></div>
        <div className="dir" style={{ fontWeight: 800, fontSize: 12, color: x.exact === "ok" ? "var(--st-concluida)" : x.exact === "erro" ? "#c0392b" : "#b45309" }}>
          {x.exact === "ok" ? "✓ no Exact" : x.exact === "erro" ? "✗ " + (x.erro || "erro") : "⏳ enviando"}</div>
      </div>)}</div>)
    : <>
    <div className="panel" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10, padding: "8px 12px" }}>
      <b>📅 Finalizadas de</b><input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ maxWidth: 160 }} />
      <b>até</b><input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ maxWidth: 160 }} />
      {periodos.map(([t, a, b]) => <button key={t} className={"btn sm" + (de === a && ate === b ? " primary" : " ghost")} onClick={() => { setDe(a); setAte(b); }}>{t}</button>)}
      {(de || ate) && <button className="btn sm ghost" onClick={() => { setDe(""); setAte(""); }}>✕ sem filtro de data</button>}
      <span style={{ flex: 1 }} />
      <span><b>{total}</b> O.S.{pode ? " · " + fmtMoeda(totalPeriodo) : ""}{semData ? <span className="hint"> · {semData} sem data de finalização (fora do filtro)</span> : null}</span>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "minmax(200px, 260px) 1fr", gap: 14, alignItems: "start" }}>
      <div className="panel" style={{ padding: 8, maxHeight: "75vh", overflow: "auto" }}>
        <div onClick={() => setMont("")} className="cli-row" style={{ padding: "6px 8px", fontWeight: mont === "" ? 900 : 500, background: mont === "" ? "var(--surface-2)" : undefined }}>
          <span style={{ flex: 1 }}>Todos</span><span className="pill">{total}</span></div>
        {monts.map((m: any) => <div key={m.montador} onClick={() => setMont(m.montador)} className="cli-row" style={{ padding: "6px 8px", fontWeight: mont === m.montador ? 900 : 500, background: mont === m.montador ? "var(--surface-2)" : undefined }}>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{m.montador}</span><span className="pill">{m.n}</span></div>)}
      </div>
      <div>
        <div className="toolbar" style={{ flexWrap: "wrap" }}>
          <div className="search"><input placeholder="cliente, O.S. ou venda" value={q} onChange={e => setQ(e.target.value)} /></div>
          {podeAprovar && <>
            <button className="btn sm ghost" disabled={!lista?.length} onClick={() => setSel(sel.length === (lista || []).length ? [] : (lista || []).map(x => x.os))}>{sel.length && sel.length === (lista || []).length ? "Desmarcar todas" : "Marcar todas" + (mont ? " de " + mont.split(" ")[0] : "")}</button>
            <button className="btn sm" disabled={!sel.length || indo} style={{ background: "var(--st-concluida)", borderColor: "var(--st-concluida)", color: "#fff" }} onClick={() => decidir("aprovar")}>✅ Aprovar {sel.length || ""}{sel.length && pode ? " · " + fmtMoeda(selV) : ""}</button>
            <button className="btn sm ghost" disabled={!sel.length || indo} style={{ color: "#c0392b", borderColor: "#c0392b" }} onClick={() => setRejeitando(true)}>↩️ Rejeitar {sel.length || ""}</button>
          </>}
          <button className="btn sm ghost" onClick={carregar}>↻</button>
        </div>
        {rejeitando && <div className="panel" style={{ marginBottom: 10, borderLeft: "4px solid #c0392b" }}>
          <b>Rejeitar {sel.length} O.S. — o motivo vai para o comentário de cada uma no Exact{sel.length ? "" : ""}</b>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>{RAP.map(r => <button key={r} className="btn sm ghost" onClick={() => setMotivo(m => (m ? m + "; " : "") + r)}>{r}</button>)}</div>
          <textarea value={motivo} onChange={e => setMotivo(e.target.value)} rows={2} autoFocus placeholder="Motivo da rejeição" style={{ width: "100%", padding: 8, borderRadius: 8, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }} />
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <button className="btn" disabled={indo} style={{ background: "#c0392b", borderColor: "#c0392b", color: "#fff" }} onClick={() => decidir("devolver")}>Rejeitar com este motivo</button>
            <button className="btn ghost" onClick={() => { setRejeitando(false); setMotivo(""); }}>Cancelar</button></div>
        </div>}
        {lista === null ? <div className="empty">Carregando…</div> : !lista.length ? <div className="empty"><div className="big">Nada aguardando análise{mont ? " de " + mont : ""}</div></div>
          : <div className="list">{lista.map((x: any) => <div key={x.os} style={{ borderBottom: "1px solid var(--line-soft)" }}>
            <div className="cli-row" style={{ borderLeft: "4px solid " + (COR[x.classe] || "transparent") }} onClick={() => setAberta(aberta === x.os ? null : x.os)}>
              {podeAprovar && <input type="checkbox" checked={sel.includes(x.os)} onClick={e => e.stopPropagation()} onChange={e => setSel(s => e.target.checked ? [...s, x.os] : s.filter(i => i !== x.os))} style={{ width: 20, height: 20, marginRight: 10 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="nome">{x.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {x.numero}{x.venda ? " · venda " + x.venda : ""}</small></div>
                <div className="meta">🧰 {x.montador} · {TIPO[x.tipo] || x.tipo} · {x.cidade || "—"}{x.finalizada ? " · finalizada " + fmtDateTime(x.finalizada) : ""}
                  {x.app ? <b style={{ color: "var(--primary)" }}> · 📱 app 360 ({x.app.fotos} foto{x.app.fotos === 1 ? "" : "s"}{x.app.checklist ? ", checklist assinado" : ""})</b> : null}</div>
              </div>
              <div className="dir"><b>{fmtMoeda(x.valor)}</b><div style={{ fontSize: 12, color: "var(--primary)" }}>{aberta === x.os ? "▲ fechar" : "📷 ver fotos"}</div></div>
            </div>
            {aberta === x.os && <div style={{ padding: "0 10px 10px 34px" }}>
              <FotosAnaliseOS os={x.os} exec={x.app?.exec} />
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                {podeAprovar && <><button className="btn sm" style={{ background: "var(--st-concluida)", borderColor: "var(--st-concluida)", color: "#fff" }} onClick={async () => { setSel([x.os]); if (!confirm("Aprovar esta O.S.?")) return; setIndo(true); try { await A.mtAnaliseDecidir([x.os], "aprovar"); toast("✅ Aprovada"); setSel([]); carregar(); } catch (e: any) { toast(e.message); } finally { setIndo(false); } }}>✅ Aprovar esta</button>
                  <button className="btn sm ghost" style={{ color: "#c0392b", borderColor: "#c0392b" }} onClick={() => { setSel([x.os]); setRejeitando(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}>↩️ Rejeitar esta</button></>}
                <button className="btn sm ghost" onClick={() => setFicha(x.os)}>Abrir a ficha</button>
              </div>
            </div>}
          </div>)}</div>}
      </div>
    </div>
    </>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/** 📷 debaixo do nome de cada produto: as fotos tiradas na venda (Exact); sem nenhuma, a foto do cadastro pelo código */
function FotosProdutoOS({ f }: { f?: { codigo: string | null; fotos: number[] } }) {
  const [urls, setUrls] = useState<string[] | null>(null);
  const ids = (f?.fotos || []).slice(0, 6);
  useEffect(() => {
    let vivo = true;
    if (!ids.length) { setUrls([]); return; }
    Promise.all(ids.map(i => A.exactFotoItem(i).catch(() => ""))).then(l => { if (vivo) setUrls(l.filter(Boolean)); });
    return () => { vivo = false; };
  }, [ids.join(",")]);
  if (!f) return null;
  if (urls === null) return <div className="hint" style={{ margin: "6px 0 0", fontSize: 12 }}>📷 carregando foto…</div>;
  if (!urls.length) return f.codigo ? <div style={{ marginTop: 6, maxWidth: 170 }}><FotoTatico codigo={f.codigo} style={{ width: 160, height: 120, objectFit: "contain", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }} /></div> : null;
  return <div style={{ marginTop: 6 }}>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {urls.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" title="Abrir a foto em tamanho grande">
        <img src={u} alt="" style={{ width: 160, height: 120, objectFit: "cover", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }} /></a>)}
    </div>
    <div style={{ fontSize: 11, color: "#1f9c7a", fontWeight: 700, marginTop: 2 }}>📷 foto da venda (Exact)</div>
  </div>;
}

/* ═══════════════ 💰 VALOR DO MONTADOR (só o gestor altera) + ADICIONAIS (as meninas lançam, o gestor aprova) */
function ValoresOS({ os, produtosFicha, mudou }: { os: number; produtosFicha: any[]; mudou?: () => void }) {
  const { toast } = useApp() as any;
  const [v, setV] = useState<any>(null);
  const [edit, setEdit] = useState<Record<number, string>>({});
  const [desc, setDesc] = useState(""); const [val, setVal] = useState("");
  const [indo, setIndo] = useState(false);
  const ler = () => A.mtValores(os).then(setV).catch((e: any) => toast(e.message));
  useEffect(() => { ler(); }, [os]);
  // 📷 fotos da venda de cada produto (relatório Venda do Exact); sem foto da venda, tenta a do cadastro pelo código
  const [fotos, setFotos] = useState<Record<string, { codigo: string | null; fotos: number[] }>>({});
  useEffect(() => { A.mtOsFotosVenda(os).then(m => setFotos(m || {})).catch(() => setFotos({})); }, [os]);
  useEffect(() => { if (!v) return; const pend = [...(v.ajustes || []), ...(v.adicionais360 || [])].some((x: any) => (x.exact || x.exactEstado) === "enviando");
    if (!pend) return; const t = setTimeout(ler, 3000); return () => clearTimeout(t); }, [v]);
  const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", "."));
  const salvar = async (p: any) => {
    const novo = num(edit[p.frp]); if (!(novo >= 0)) { toast("Valor inválido"); return; }
    const motivo = prompt(`Alterar ${p.nome}\nde ${fmtMoeda(p.valor)} para ${fmtMoeda(novo)}.\n\nMotivo (fica no histórico):`, "");
    if (motivo === null) return;
    setIndo(true);
    try { await A.mtValorAlterar(os, p.frp, novo, motivo); toast("💰 Valor alterado — enviando ao Exact"); setEdit(e => { const n = { ...e }; delete n[p.frp]; return n; }); await ler(); mudou?.(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  const lancar = async () => {
    setIndo(true);
    try { await A.mtAdicionalLancar(os, desc, num(val)); toast("➕ Adicional lançado — aguardando aprovação do gestor"); setDesc(""); setVal(""); await ler(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  const classe = (frp: number, nome: string) => (produtosFicha.find((p: any) => p.nome === nome) || {}).classe;
  const EX: Record<string, string> = { enviando: "⏳ enviando ao Exact", ok: "✓ no Exact", erro: "✗ Exact não aceitou", desligado: "só no 360" };
  if (!v) return <div className="panel" style={{ marginTop: 12 }}><h3>🧱 Produtos e valor do montador</h3><div className="hint">Carregando…</div></div>;
  const totAdic = [...(v.adicionaisExact || []).filter((a: any) => !(v.adicionais360 || []).some((b: any) => b.exact === a.exact)), ...(v.adicionais360 || [])]
    .reduce((s: number, a: any) => s + Number(a.valor || 0), 0);
  return <div className="panel" style={{ marginTop: 12 }}>
    <h3>🧱 Produtos e valor do montador {v.podeEditar && <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>— você pode alterar o valor de cada produto</small>}</h3>
    <div className="list">
      {(v.produtos || []).map((p: any) => <div key={p.frp} className="cli-row" style={{ cursor: "default", borderLeft: "4px solid " + (COR[classe(p.frp, p.nome)] || "transparent") }}>
        <div style={{ flex: 1 }}><div className="nome" style={{ fontSize: 14 }}>{p.nome || "—"}</div>
          <div className="meta">{p.qtd} un · {p.horas} h{p.senioridade ? " · " + p.senioridade + (p.hora ? " (" + fmtMoeda(p.hora) + "/h)" : "") : ""}</div>
          <FotosProdutoOS f={fotos[String(p.frp)]} /></div>
        <div className="dir" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {v.podeEditar && edit[p.frp] !== undefined ? <>
            <input value={edit[p.frp]} onChange={e => setEdit(x => ({ ...x, [p.frp]: e.target.value }))} autoFocus style={{ width: 100, textAlign: "right" }} />
            <button className="btn sm" disabled={indo} onClick={() => salvar(p)}>Salvar</button>
            <button className="btn sm ghost" onClick={() => setEdit(x => { const n = { ...x }; delete n[p.frp]; return n; })}>✕</button>
          </> : <>
            <span className="pill">{fmtMoeda(p.valor)}</span>
            {v.podeEditar && <button className="btn sm ghost" title="Alterar o valor deste produto" onClick={() => setEdit(x => ({ ...x, [p.frp]: String(Number(p.valor || 0).toFixed(2)).replace(".", ",") }))}>✏️</button>}
          </>}
        </div>
      </div>)}
      {!(v.produtos || []).length && <div className="hint">O Exact não trouxe produto nesta O.S.</div>}
    </div>
    <div style={{ display: "flex", gap: 16, marginTop: 8, fontWeight: 800 }}>
      <span>Produtos: {fmtMoeda(v.total)}</span>{totAdic > 0 && <span>Adicionais: {fmtMoeda(totAdic)}</span>}<span>Total da O.S.: {fmtMoeda(Number(v.total || 0) + totAdic)}</span>
    </div>

    {v.podeEditar && (v.produtos || []).length > 0 && <Recalculo os={os} v={v} depois={async () => { await ler(); mudou?.(); }} />}

    <h4 style={{ margin: "14px 0 6px" }}>➕ Adicionais <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>— auxílio viagem, quilometragem, peça extra… entram depois da aprovação do gestor</small></h4>
    {(v.adicionaisExact || []).filter((a: any) => !(v.adicionais360 || []).some((b: any) => b.exact === a.exact)).map((a: any) => <div key={"e" + a.exact} className="meta">
      • {a.descricao} · <b>{fmtMoeda(a.valor)}</b> · {a.status === "APPROVED" ? "✓ aprovado" : a.status === "PENDING_APPROVEMENT" ? "aguardando aprovação" : a.status} <small>(lançado no Exact)</small></div>)}
    {(v.adicionais360 || []).map((a: any) => <div key={a.id} className="meta" style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <span>• {a.descricao} · <b>{fmtMoeda(a.valor)}</b> · {a.status === "aprovado" ? "✓ aprovado por " + a.aprovadoPor : "⏳ aguardando aprovação"} · lançado por {a.por} {fmtDateTime(a.em)}
        {a.exactEstado ? " · " + (EX[a.exactEstado] || a.exactEstado) : ""}{a.exactErro ? ": " + a.exactErro : ""}</span>
      {(a.status === "pendente" || v.podeEditar) && <button className="btn sm ghost" onClick={async () => { if (!confirm("Excluir este adicional?")) return; try { await A.mtAdicionalExcluir(a.id); ler(); } catch (e: any) { toast(e.message); } }}>excluir</button>}
      {v.podeEditar && a.status === "pendente" && <button className="btn sm" onClick={async () => { try { await A.mtAdicionalAprovar([a.id]); toast("✓ Adicional aprovado"); ler(); } catch (e: any) { toast(e.message); } }}>aprovar</button>}
    </div>)}
    <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
      <select value={desc} onChange={e => setDesc(e.target.value)} style={{ minWidth: 180 }}>
        <option value="">Tipo de adicional…</option>
        {["Auxílio viagem", "Quilometragem", "Pedágio", "Estacionamento", "Montagem de produto extra", "Desmontagem", "Retorno ao cliente"].map(x => <option key={x}>{x}</option>)}
      </select>
      <input value={desc && !["Auxílio viagem", "Quilometragem", "Pedágio", "Estacionamento", "Montagem de produto extra", "Desmontagem", "Retorno ao cliente"].includes(desc) ? desc : ""} placeholder="ou descreva"
        onChange={e => setDesc(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
      <input value={val} onChange={e => setVal(e.target.value)} placeholder="R$ 0,00" style={{ width: 110, textAlign: "right" }} />
      <button className="btn sm" disabled={indo || !desc || !val} onClick={lancar}>Lançar adicional</button>
    </div>
    <ComprovantesOS os={os} />

    {(v.ajustes || []).length > 0 && <>
      <h4 style={{ margin: "14px 0 6px" }}>🧾 Alterações de valor</h4>
      {(v.ajustes || []).map((x: any, i: number) => <div key={i} className="meta">{fmtDateTime(x.em)} · {x.por} · {x.produto}: {fmtMoeda(x.antes)} → <b>{fmtMoeda(x.depois)}</b> · {x.motivo}
        {x.exact ? " · " + (EX[x.exact] || x.exact) : ""}{x.exactErro ? ": " + x.exactErro : ""}</div>)}
    </>}
  </div>;
}

/* ═══════════════ ✅ ADICIONAIS A APROVAR (tela do gestor) */
export function MtAdicionais() {
  const { toast } = useApp() as any;
  const [l, setL] = useState<any[] | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [ficha, setFicha] = useState<number | null>(null);
  const [pode, setPode] = useState(false);
  const carregar = async () => { try { setL(await A.mtAdicionaisPendentes() || []); setSel([]); } catch (e: any) { toast(e.message); setL([]); } };
  useEffect(() => { carregar(); sb.rpc("_mt_pode_valor").then(({ data }) => setPode(!!data)); }, []);
  const tot = (l || []).filter(x => sel.includes(x.id)).reduce((s, x) => s + Number(x.valor || 0), 0);
  return <section className="view active" id="view-mt-adicionais">
    <div className="view-head"><div><h2>➕ Adicionais a aprovar</h2>
      <p>Auxílio viagem, quilometragem e outros lançados pela equipe. {pode ? "Só você aprova: ao aprovar, vai para o Exact como aprovado e entra no pagamento do montador." : "Só o gestor aprova."}</p></div></div>
    {pode && <ViagensMontadores abrirOS={setFicha} />}
    {pode && (l || []).length > 0 && <div className="toolbar">
      <button className="btn sm ghost" onClick={() => setSel(sel.length === (l || []).length ? [] : (l || []).map(x => x.id))}>{sel.length === (l || []).length ? "Desmarcar todos" : "Marcar todos"}</button>
      <button className="btn sm" disabled={!sel.length} onClick={async () => { try { await A.mtAdicionalAprovar(sel); toast("✓ " + sel.length + " adicional(is) aprovado(s)"); carregar(); } catch (e: any) { toast(e.message); } }}>
        ✓ Aprovar {sel.length || ""} {sel.length ? "· " + fmtMoeda(tot) : ""}</button>
    </div>}
    {l === null ? <div className="empty">Carregando…</div> : !l.length ? <div className="empty"><div className="big">Nenhum adicional aguardando</div>Lance pela ficha da O.S., no quadro de produtos.</div>
      : <div className="list">{l.map((x: any) => <div key={x.id} className="cli-row" onClick={() => setFicha(x.os)}>
        {pode && <input type="checkbox" checked={sel.includes(x.id)} onClick={e => e.stopPropagation()} onChange={e => setSel(s => e.target.checked ? [...s, x.id] : s.filter(i => i !== x.id))} style={{ width: 20, height: 20, marginRight: 10 }} />}
        <div style={{ flex: 1 }}><div className="nome">{x.descricao} · {fmtMoeda(x.valor)}</div>
          <div className="meta">{x.cliente} · O.S. {x.numero} · O.S. vale {fmtMoeda(x.valorOS)} · lançado por {x.por} em {fmtDateTime(x.em)}{x.liberadoPor ? " · liberado por " + x.liberadoPor : ""}</div>
          <VerAnexos paths={x.anexos} /></div>
        {pode && <button className="btn sm ghost" onClick={async e => { e.stopPropagation(); if (!confirm("Recusar e tirar este adicional da O.S.?")) return; try { await A.mtAdicionalExcluir(x.id); toast("Adicional recusado"); carregar(); } catch (er: any) { toast(er.message); } }}>Recusar</button>}
      </div>)}</div>}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/* 🧮 Recálculo do valor do montador (gestor): preço cheio do Tático − desconto aceitável × taxa (5,5% pronta · 9% projetado).
   O preço cheio vem da própria conta do Exact desfeita: valor ÷ taxa ÷ (recebido ÷ total da venda). Dá para corrigir à mão. */
function Recalculo({ os, v, depois }: { os: number; v: any; depois: () => Promise<void> }) {
  const { toast } = useApp() as any;
  const [aberto, setAberto] = useState(false);
  const [desc, setDesc] = useState("35");
  const [txPronta, setTxPronta] = useState("5,5");
  const [txProj, setTxProj] = useState("9");
  const [cheio, setCheio] = useState<Record<number, string>>({});
  const [indo, setIndo] = useState(false);
  const n = (s: string) => { const x = Number(String(s).replace(/\./g, "").replace(",", ".")); return isFinite(x) ? x : NaN; };
  const br = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vv = v.vendaValores || {}; const fator = Number(vv.recebido) > 0 && Number(vv.total) > 0 ? Number(vv.recebido) / Number(vv.total) : 0;
  // valor original do Exact (antes de qualquer ajuste feito pelo 360) para desfazer a conta
  const original = (p: any) => { const a = (v.ajustes || []).filter((x: any) => x.produto === p.nome).sort((a: any, b: any) => String(a.em).localeCompare(String(b.em)))[0]; return a ? Number(a.antes) : Number(p.valor); };
  const taxaDe = (p: any) => n(p.classe === "projetado" ? txProj : txPronta) / 100;
  const taxaOriginal = (p: any) => p.classe === "projetado" ? 0.09 : 0.055;
  useEffect(() => { if (!aberto) return; const m: Record<number, string> = {};
    (v.produtos || []).forEach((p: any) => { m[p.frp] = fator ? br(original(p) / taxaOriginal(p) / fator / (p.qtd || 1)) : ""; }); setCheio(m); }, [aberto]);
  const linhas = (v.produtos || []).map((p: any) => { const c = n(cheio[p.frp] || ""); const d = n(desc) / 100; const t = taxaDe(p);
    const liquido = isFinite(c) ? c * (p.qtd || 1) * (1 - (isFinite(d) ? d : 0)) : NaN; const novo = isFinite(liquido) && isFinite(t) ? liquido * t : NaN; return { p, c, liquido, t, novo }; });
  const totNovo = linhas.reduce((s: number, l: any) => s + (isFinite(l.novo) ? l.novo : 0), 0);
  const totAtual = (v.produtos || []).reduce((s: number, p: any) => s + Number(p.valor || 0), 0);
  const aplicar = async () => {
    const itens = linhas.filter((l: any) => isFinite(l.novo)).map((l: any) => ({ frp: l.p.frp, valor: Math.round(l.novo * 10000) / 10000,
      conta: `cheio ${br(l.c)}${l.p.qtd > 1 ? " ×" + l.p.qtd : ""} − ${desc}% = ${br(l.liquido)} × ${br(l.t * 100)}%` }));
    if (!itens.length) { toast("Preencha o preço cheio dos produtos"); return; }
    const motivo = prompt(`Aplicar o recálculo em ${itens.length} produto(s)?\nTotal da O.S. passa de ${fmtMoeda(totAtual)} para ${fmtMoeda(totNovo)}.\n\nMotivo (fica no histórico):`, `Recálculo: venda com desconto fora do padrão — ${desc}% de desconto aceitável`);
    if (motivo === null) return;
    setIndo(true);
    try { await A.mtValorRecalcular(os, itens, motivo); toast("💰 Recálculo aplicado — enviando ao Exact"); setAberto(false); await depois(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  if (!aberto) return <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setAberto(true)}>🧮 Recalcular valor do montador (preço cheio − desconto × taxa)</button>;
  const inp: React.CSSProperties = { width: 70, textAlign: "right", padding: "4px 6px" };
  return <div style={{ marginTop: 12, border: "2px solid var(--primary)", borderRadius: 12, padding: 12 }}>
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <b>🧮 Recálculo</b>
      <label className="meta">Desconto aceitável <input value={desc} onChange={e => setDesc(e.target.value)} style={inp} />%</label>
      <label className="meta">Taxa linha pronta <input value={txPronta} onChange={e => setTxPronta(e.target.value)} style={inp} />%</label>
      <label className="meta">Taxa projetado <input value={txProj} onChange={e => setTxProj(e.target.value)} style={inp} />%</label>
      <button className="btn sm ghost" style={{ marginLeft: "auto" }} onClick={() => setAberto(false)}>fechar</button>
    </div>
    <div className="hint" style={{ margin: "6px 0" }}>{fator ? <>Preço cheio puxado da venda {v.venda}: o Exact pagou sobre {fmtMoeda(vv.recebido)} recebidos de {fmtMoeda(vv.total)} ({br(fator * 100)}% do valor). Confira com o Tático e corrija se precisar.</>
      : <>Não achei o total e o recebido da venda {v.venda || ""}: digite o preço cheio de cada produto (o valor unitário do Tático).</>}</div>
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead><tr style={{ textAlign: "left", color: "var(--ink-soft)" }}><th>Produto</th><th style={{ textAlign: "right" }}>Preço cheio (un.)</th><th style={{ textAlign: "right" }}>− {desc}%</th><th style={{ textAlign: "right" }}>Taxa</th><th style={{ textAlign: "right" }}>Novo p/ montador</th><th style={{ textAlign: "right" }}>Hoje</th></tr></thead>
      <tbody>{linhas.map((l: any) => <tr key={l.p.frp} style={{ borderTop: "1px solid var(--line-soft)" }}>
        <td style={{ padding: "5px 4px" }}>{l.p.qtd > 1 ? l.p.qtd + "× " : ""}{l.p.nome}</td>
        <td style={{ textAlign: "right" }}><input value={cheio[l.p.frp] || ""} onChange={e => setCheio(c => ({ ...c, [l.p.frp]: e.target.value }))} style={{ width: 110, textAlign: "right", padding: "4px 6px" }} /></td>
        <td style={{ textAlign: "right" }}>{isFinite(l.liquido) ? br(l.liquido) : "—"}</td>
        <td style={{ textAlign: "right" }}>{br(l.t * 100)}%</td>
        <td style={{ textAlign: "right", fontWeight: 800 }}>{isFinite(l.novo) ? fmtMoeda(l.novo) : "—"}</td>
        <td style={{ textAlign: "right", color: "var(--ink-soft)" }}>{fmtMoeda(l.p.valor)}</td>
      </tr>)}</tbody>
      <tfoot><tr style={{ borderTop: "2px solid var(--line)", fontWeight: 900 }}><td colSpan={4} style={{ padding: "6px 4px" }}>Total para o montador</td><td style={{ textAlign: "right", color: "var(--st-concluida)" }}>{fmtMoeda(totNovo)}</td><td style={{ textAlign: "right", color: "var(--ink-soft)" }}>{fmtMoeda(totAtual)}</td></tr></tfoot>
    </table>
    <button className="btn" disabled={indo || !totNovo} style={{ marginTop: 10, background: "var(--st-concluida)", borderColor: "var(--st-concluida)", color: "#fff", fontWeight: 800 }} onClick={aplicar}>
      ✅ Aplicar {fmtMoeda(totNovo)} ao montador (vai para o Exact)</button>
  </div>;
}


/* 📲 WhatsApp da montagem: a situação da conversa — ✔ cliente · ✔ montador, resposta, tentativas */
function WhatsPainel({ os, toast, mudou }: { os: number; toast: (m: string) => void; mudou: () => void }) {
  const [w, setW] = useState<any>(null);
  const carregar = () => A.mtWhatsSituacao(os).then(setW).catch(() => setW(null));
  useEffect(() => { carregar(); const t = setInterval(carregar, 20000); return () => clearInterval(t); }, [os]);
  if (!w || (w.canal !== "whatsapp" && !w.enviado_em)) return null;
  const quando = (x: string) => x ? new Date(x).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const ok = (v: any, t: string) => <span style={{ display: "inline-flex", gap: 4, alignItems: "center", padding: "3px 10px", borderRadius: 999, fontWeight: 800, fontSize: 13,
    background: v ? "#dcfce7" : "#f3f4f6", color: v ? "#166534" : "#6b7280" }}>{v ? "✔" : "○"} {t}{v ? " · " + quando(v) : ""}</span>;
  const cor = w.etapa === "agendado" ? "#16a34a" : w.etapa === "aguardando" ? "#2F86CC" : ["manual", "ligar"].includes(w.etapa) ? "#dc2626" : "#b45309";
  const atender = async (a: "confirmar" | "fila") => { try { await A.mtWhatsAtendido(os, a); toast(a === "confirmar" ? "Confirmado ✓ — o cliente recebe a confirmação pelo WhatsApp e sai de “escreveram outra coisa”" : "Voltou para a fila"); carregar(); mudou(); } catch (e: any) { toast(e.message); } };
  return <div className="card" style={{ padding: 12, marginBottom: 10, borderLeft: "5px solid " + cor }}>
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <b>📲 WhatsApp da montagem</b>
      <span style={{ fontWeight: 800, color: cor }}>{ETAPA[w.etapa] || w.etapa}</span>
      {w.tentativas > 0 && <span className="hint">· {w.tentativas}ª tentativa</span>}
      {w.kommo === "falhou" && <span style={{ color: "#dc2626", fontWeight: 700 }}>· não enviado: {w.kommo_erro}</span>}
      {w.kommo === "enviando" && <span className="hint">· enviando…</span>}
    </div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
      {ok(w.cliente_ok, "Confirmado pelo cliente")}{ok(w.montador_ok, "Confirmado pelo montador")}
      <span style={{ flex: 1 }} />
      <BotaoConversaMt os={os} cliente={w.cliente || ""} respostaEm={w.resposta_em} />
    </div>
    <OfertasFeitas os={os} />
    {w.etapa === "aguardando" && w.prazo && <div className="hint" style={{ marginTop: 6 }}>Mensagem enviada {quando(w.enviado_em)} · se não responder até {quando(w.prazo)}, a data é liberada e o cliente é avisado.</div>}
    {w.resposta && <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: "#F1F8F4", border: "1px solid var(--line)" }}>💬 <b>Cliente:</b> “{w.resposta}” <span className="hint">{quando(w.resposta_em)}</span>
      {w.resposta_tipo === "resolvido" ? <span style={{ marginLeft: 8, fontWeight: 800, color: "#486356" }}>✔ atendimento finalizado</span>
        : !["manual", "outra_data"].includes(w.etapa) && <button className="btn sm" style={{ marginLeft: 8 }} onClick={async () => { try { await A.mtWhatsResolvido(os); toast("✔ Atendimento finalizado — saiu de “escreveram outra coisa”"); carregar(); mudou(); } catch (e: any) { toast(e.message); } }}>✔ Finalizar atendimento (já resolvido)</button>}</div>}
    {w.resposta && ["manual", "outra_data"].includes(w.etapa) && <LeituraResposta os={os} w={w} toast={toast} depois={() => { carregar(); mudou(); }} confirmar={() => atender("confirmar")} />}
    {["manual", "ligar", "sem_resposta", "outra_data"].includes(w.etapa) && <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
      {w.etapa === "manual" && w.proposta && <button className="btn sm primary" onClick={() => atender("confirmar")}>✅ Combinei com o cliente — confirmar a data reservada</button>}
      <button className="btn sm" onClick={() => atender("fila")}>↩ Resolvido — voltar para a fila e agendar de novo</button>
    </div>}
  </div>;
}

/* 🏗 Em obra / acompanhar: tira a O.S. da fila a agendar (o cliente pediu para entregar depois, está em obra…)
   com o motivo e a data para retomar. Fica na aba "Em obra / indisponível"; um clique devolve para a fila. */
const MOTIVOS_OBRA = ["Cliente em obra / reforma", "Pediu para montar depois", "Mudança — ainda não está no endereço", "Aguardando outro serviço (piso, pintura, gesso)", "Cliente viajando"];
function EmObra({ os, toast, mudou }: { os: number; toast: (m: string) => void; mudou: () => void }) {
  const [v, setV] = useState<any>(undefined);
  const [abrir, setAbrir] = useState(false);
  const [motivo, setMotivo] = useState(MOTIVOS_OBRA[0]);
  const [obs, setObs] = useState("");
  const [ate, setAte] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); });
  const ler = () => A.mtEmObraVer(os).then(setV).catch(() => setV(null));
  useEffect(() => { ler(); }, [os]);
  if (v === undefined) return null;
  if (v?.etapa === "em_obra") {
    const venceu = v.ate && v.ate <= new Date().toISOString().slice(0, 10);
    return <div style={{ border: "2px solid #92400e", background: "#fffbeb", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
      <div style={{ fontWeight: 900, color: "#92400e" }}>🏗 Em obra / acompanhando — fora da fila a agendar</div>
      <div className="meta">{v.motivo}{v.ate ? " · retomar em " + fmtDate(v.ate) : ""}{venceu ? " · ⏰ já passou — ligar para o cliente" : ""}</div>
      <button className="btn sm" style={{ marginTop: 6 }} onClick={async () => { try { await A.mtEmObraVoltar(os); toast("Voltou para a fila a agendar"); ler(); mudou(); } catch (e: any) { toast(e.message); } }}>↩ Cliente liberou — voltar para a fila</button>
    </div>;
  }
  if (["agendado", "aguardando"].includes(v?.etapa)) return null;
  if (!abrir) return <div style={{ marginBottom: 12 }}><button className="btn sm ghost" onClick={() => setAbrir(true)}>🏗 Mandar para “Em obra / acompanhar” (sai da fila)</button></div>;
  return <div style={{ border: "1px solid #d97706", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
    <b>🏗 Mandar para Em obra / acompanhar</b>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>{MOTIVOS_OBRA.map(m => <button key={m} className={"chip" + (motivo === m ? " on" : "")} onClick={() => setMotivo(m)}>{m}</button>)}</div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
      <input value={obs} onChange={e => setObs(e.target.value)} placeholder="detalhe (opcional) — ex.: obra termina em fevereiro" style={{ flex: 1, minWidth: 220 }} />
      <label className="hint">Retomar em <input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
      <button className="btn sm primary" onClick={async () => { try { await A.mtEmObra(os, motivo + (obs.trim() ? " — " + obs.trim() : ""), ate || null); toast("🏗 Saiu da fila — está em “Em obra / indisponível”"); setAbrir(false); ler(); mudou(); } catch (e: any) { toast(e.message); } }}>Mandar</button>
      <button className="btn sm ghost" onClick={() => setAbrir(false)}>cancelar</button>
    </div>
  </div>;
}

/* 🧠 O que o cliente pediu (lido do texto, sem IA) + datas livres do montador que cabem no pedido.
   Um clique reserva a nova data e manda a oferta pelo WhatsApp. Nada é feito sozinho. */
function LeituraResposta({ os, w, toast, depois, confirmar }: { os: number; w: any; toast: (m: string) => void; depois: () => void; confirmar: () => void }) {
  const prop = Array.isArray(w.dias) && w.dias[0] ? w.dias[0] : w.proposta ? String(w.proposta).slice(0, 10) : null;
  const p = useMemo(() => interpretar(w.resposta || "", new Date(), prop), [w.resposta, prop]);
  const [ops, setOps] = useState<any[] | null>(null);
  const [indo, setIndo] = useState(false);
  useEffect(() => {
    if (p.tipo !== "outra_data" || !w.montador_id) { setOps(null); return; }
    const amanha = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const de = p.depois && p.depois >= amanha ? p.depois : p.datas.length ? [...p.datas].sort()[0] : amanha;
    A.mtSugerir(os, w.montador_id, de < amanha ? amanha : de, 20).then(l => setOps((l || []).filter((x: any) => cabe(p, x.inicio)).slice(0, 5))).catch(() => setOps([]));
  }, [os, w.montador_id, p.resumo]);
  const hora = horaDoPedido(p, w.proposta ? String(w.proposta).slice(11, 16) : undefined);
  const mandar = async (x: any) => {
    if (!confirm(`Reservar ${brData(x.inicio)} às ${hora} com ${w.montador} e mandar a nova data ao cliente pelo WhatsApp?`)) return;
    setIndo(true);
    try { await A.mtAgendarWhats(os, w.montador_id, x.dias || [x.inicio], hora, "Nova data pelo pedido do cliente: " + p.resumo); toast("📲 Nova data reservada e enviada ao cliente"); depois(); }
    catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  const cor = p.tipo === "aceitou" ? "#15803d" : p.tipo === "outra_data" ? "#b45309" : p.tipo === "duvida" ? "#6b7280" : "#7c3aed";
  return <div style={{ marginTop: 8, padding: 10, borderRadius: 10, border: "2px solid " + cor, background: "#fff" }}>
    <div style={{ fontWeight: 900, color: cor }}>🧠 {p.resumo}</div>
    {p.tipo === "aceitou" && w.proposta && <button className="btn sm primary" style={{ marginTop: 6 }} onClick={confirmar}>✅ Cliente aceitou — confirmar {prop ? brData(prop) : "a data"} e mandar a confirmação</button>}
    {p.tipo === "obra" && <div className="hint" style={{ marginTop: 4 }}>Marque como indisponível no Exact (obra) — ela sai da fila a agendar e vai para “Em obra / indisponível”. Depois volte esta para a fila.</div>}
    {p.tipo === "nao_precisa" && <div className="hint" style={{ marginTop: 4 }}>Confira na conversa e, se for isso, use “Não precisam da montagem”.</div>}
    {p.tipo === "outra_data" && <div style={{ marginTop: 6 }}>
      {!w.montador_id ? <span className="hint">Sem montador nesta O.S. — escolha na agenda.</span>
        : ops === null ? <span className="hint">Procurando datas livres do {w.montador}…</span>
        : !ops.length ? <span className="hint">O {w.montador} não tem data livre que caiba no pedido — escolha outro montador na agenda.</span>
        : <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}><span className="hint">Datas livres do {w.montador} que cabem ({hora}):</span>
          {ops.map((x: any) => <button key={x.inicio} className="btn sm" disabled={indo} onClick={() => mandar(x)} title="reserva e manda a nova data pelo WhatsApp">📲 {DSEM_CURTO[new Date(x.inicio + "T12:00").getDay()]} {brData(x.inicio)}{x.n > 1 ? " (" + x.n + " dias)" : ""}</button>)}</div>}
    </div>}
  </div>;
}
const DSEM_CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Para a conversa do WhatsApp: lê a situação da O.S. e, se o cliente escreveu em vez de apertar o botão,
 *  mostra o que ele pediu + a ação (confirmar / datas livres). */
export function AcaoRespostaOS({ os, mudou }: { os: number; mudou?: () => void }) {
  const { toast } = useApp() as any;
  const [w, setW] = useState<any>(null);
  const ler = () => A.mtWhatsSituacao(os).then(setW).catch(() => setW(null));
  useEffect(() => { ler(); }, [os]);
  if (w?.resposta && w.etapa === "agendado" && w.resposta_tipo === "outro") return <div style={{ marginTop: 8, padding: 10, borderRadius: 10, border: "2px solid #15803d", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
    <b style={{ color: "#15803d" }}>✅ Já está agendado</b><span className="hint">— o cliente escreveu “{String(w.resposta).slice(0, 80)}”. Respondeu? Finalize para sair de “escreveram outra coisa”.</span>
    <button className="btn sm primary" onClick={async () => { try { await A.mtWhatsResolvido(os); toast("✔ Atendimento finalizado"); ler(); mudou?.(); } catch (e: any) { toast(e.message); } }}>✔ Finalizar atendimento</button></div>;
  if (!w?.resposta || !["manual", "outra_data"].includes(w.etapa)) return null;
  const confirmar = async () => { try { await A.mtWhatsAtendido(os, "confirmar"); toast("Confirmado ✓ — o cliente recebe a confirmação"); ler(); mudou?.(); } catch (e: any) { toast(e.message); } };
  return <LeituraResposta os={os} w={w} toast={toast} depois={() => { ler(); mudou?.(); }} confirmar={confirmar} />;
}

/* 💬 Conversa da montagem dentro do 360 — mesmo painel do checklist, pelo número da montagem.
   Borda verde = janela de 24 h aberta (dá para escrever); laranja = fechada (só modelo aprovado). */
export function BotaoConversaMt({ os, cliente, respostaEm, rotulo = "💬 Conversa com o cliente" }: { os: number; cliente: string; respostaEm?: string | null; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const calc = respostaEm ? { aberta: +new Date(respostaEm) + 24 * 3600e3 > Date.now() } : { aberta: false };
  const [real, setReal] = useState<{ aberta: boolean } | null>(null);
  const j = real || calc;
  return <>
    <button className="btn sm" onClick={ev => { ev.stopPropagation(); setAberto(true); }}
      title={j.aberta ? "Janela de 24 h aberta — dá para escrever o que quiser" : "Janela de 24 h fechada — só sai modelo aprovado"}
      style={j.aberta ? { borderColor: "#1AA06D", boxShadow: "0 0 0 2px rgba(26,160,109,.28), 0 0 9px 1px rgba(26,160,109,.45)" }
        : { borderColor: "#E07A1F", boxShadow: "0 0 0 2px rgba(224,122,31,.25), 0 0 9px 1px rgba(224,122,31,.40)" }}>{rotulo}</button>
    {aberto && <div onClick={e => e.stopPropagation()}><Conversa c={{ id: "mt" + os, cliente }} onFechar={() => setAberto(false)} onJanela={setReal}
      ler={async () => { const d = await A.mtConversa(os); return d; }}
      mandar={async (t: string) => { await A.mtWhatsTexto(os, t); await new Promise(r => setTimeout(r, 3500)); }}
      rodapeFechada="Para falar com ele agora, reenvie a oferta de data pelo botão “Reservar e enviar pelo WhatsApp” (modelo aprovado)." /></div>}
  </>;
}

/* histórico das ofertas feitas pelo WhatsApp (montador + dia), para não oferecer igual de novo */
function OfertasFeitas({ os }: { os: number }) {
  const [l, setL] = useState<any[]>([]);
  useEffect(() => { A.mtConversa(os).then(d => setL(d?.ofertas || [])).catch(() => setL([])); }, [os]);
  if (!l.length) return null;
  const q = (x: string) => new Date(x).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", fontSize: 13 }}>
    <b>📅 Datas já oferecidas</b> <span className="hint">— não repita</span>
    {l.map((o, i) => <div key={i}>• <b>{(o.dias || []).map((d: string) => fmtDate(d)).join(", ")}</b> com <b>{o.montador}</b> <span className="hint">· enviada {q(o.em)}{o.por ? " por " + o.por : ""}</span></div>)}
  </div>;
}
