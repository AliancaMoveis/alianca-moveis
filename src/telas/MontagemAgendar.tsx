// 🔧 Montagem no 360 — fase de teste (só com o acesso "montagem_360").
//
// Três telas, cada uma no seu item de menu:
//   · Fila a agendar      → a coluna "Pendente agendamento" do Exact, com a ficha do cliente
//   · Agenda da montagem  → por dia (como a agenda do checklist) e por montador
//   · Montadores          → o que cada um monta, capacidade e bloqueios
//
// O que esta tela NÃO faz: não escreve no Exact e não dispara nada pela Kommo. As duas
// chamadas ao Exact que existem aqui são de leitura — atualizar a fila e buscar as imagens
// do projeto, que ficam anexadas à venda.
//
// Cores, como ficou definido: projetado = roxo, linha pronta = verde.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtDate, fmtDateTime, fmtMoeda } from "../lib/regras";
import { fmtTel } from "../lib/baseClientes";

export const COR: Record<string, string> = { projetado: "#7a5bb5", pronta: "#1f9c7a", misto: "#b45309" };
const CLASSE: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Projetado + linha pronta" };
const TIPO: Record<string, string> = { normal: "Normal", assistencia: "Assistência", avulsa: "Avulsa" };
const ETAPA: Record<string, string> = { a_agendar: "a agendar", aguardando: "aguardando o cliente confirmar", agendado: "agendado", realizado: "realizado", outra_data: "cliente pediu outra data", local_nao_pronto: "local não está pronto" };
const MONTA: Record<string, string> = { projetado: "só projetado", pronta: "só linha pronta", ambos: "projetado e linha pronta" };
const DIAS_SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const hoje = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const maisDias = (d: string, n: number) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const faixa = (dias: string[]) => !dias?.length ? "" : dias.length === 1 ? fmtDate(dias[0]) : fmtDate(dias[0]) + " a " + fmtDate(dias[dias.length - 1]) + " · " + dias.length + " dias";
const soDig = (x: any) => String(x || "").replace(/\D/g, "");

/** o selo colorido da classe — é o que separa projetado de linha pronta na tela inteira */
export function SeloClasse({ c, pequeno }: { c?: string; pequeno?: boolean }) {
  if (!c) return <span className="pill" title="o Exact não trouxe produto nesta O.S.">classe não identificada</span>;
  const cor = COR[c] || "var(--ink-faint)";
  return <span className="pill" style={{ background: cor + "22", color: cor, border: "1px solid " + cor + "66", fontWeight: 800, fontSize: pequeno ? 11 : 12 }}>
    {c === "projetado" ? "🪵 " : c === "misto" ? "🧩 " : "📦 "}{CLASSE[c] || c}</span>;
}

/* ══════════════════════════════════════════════════════ 1 · FILA A AGENDAR */
export function MtFila() {
  const { toast } = useApp() as any;
  const [tipo, setTipo] = useState("normal");
  const [classe, setClasse] = useState("");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);
  const [resumo, setResumo] = useState<any>(null);
  const [ficha, setFicha] = useState<number | null>(null);
  const [sinc, setSinc] = useState("");

  const carregar = async () => {
    setLista(null);
    try { const [l, r] = await Promise.all([A.mtFila(tipo, classe, q, 300), A.mtFilaResumo()]); setLista(l || []); setResumo(r || {}); }
    catch (e: any) { toast(e.message); setLista([]); }
  };
  useEffect(() => { const t = setTimeout(carregar, q ? 400 : 0); return () => clearTimeout(t); }, [tipo, classe, q]);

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
    <div className="view-head"><div><h2>🔧 Fila a agendar <span className="pill" style={{ background: "rgba(180,83,9,.14)", color: "#b45309" }}>fase de teste</span></h2>
      <p>A coluna <b>Pendente agendamento</b> do Exact. Clique no cliente para abrir a ficha com endereço de entrega, valor do montador, produtos e imagens. <b>Nada é enviado ao Exact nem pela Kommo.</b></p></div></div>

    {resumo && <div className="chips" style={{ marginBottom: 10 }}>
      <span className="chip">Normais <span className="n">{resumo.normal || 0}</span></span>
      <span className="chip">Assistências <span className="n">{resumo.assistencia || 0}</span></span>
      <span className="chip">Avulsas <span className="n">{resumo.avulsa || 0}</span></span>
      <span className="chip" style={{ color: COR.projetado }}>🪵 Projetado <span className="n">{resumo.projetado || 0}</span></span>
      <span className="chip" style={{ color: COR.pronta }}>📦 Linha pronta <span className="n">{resumo.pronta || 0}</span></span>
      <span className="chip" style={{ color: COR.misto }}>🧩 Misto <span className="n">{resumo.misto || 0}</span></span>
      <span className="chip">⚠️ Endereço a conferir <span className="n">{resumo.conflito || 0}</span></span>
      <span className="hint">espelho de {resumo.espelho ? fmtDateTime(resumo.espelho) : "—"}</span>
    </div>}

    <div className="toolbar">
      <div className="search"><input placeholder="Cliente, venda, cidade, bairro ou nº da O.S." value={q} onChange={e => setQ(e.target.value)} /></div>
      <select value={tipo} onChange={e => setTipo(e.target.value)} style={{ maxWidth: 180 }}>
        <option value="normal">Normais</option><option value="assistencia">Assistências</option>
        <option value="avulsa">Avulsas</option><option value="">Todos os tipos</option>
      </select>
      <select value={classe} onChange={e => setClasse(e.target.value)} style={{ maxWidth: 210 }}>
        <option value="">Projetado e linha pronta</option><option value="projetado">Só projetado</option>
        <option value="pronta">Só linha pronta</option><option value="misto">Só misto</option>
      </select>
      <button className="btn sm" onClick={atualizarDoExact}>↻ Atualizar do Exact agora</button>
    </div>
    {sinc && <div className="aviso-anexo" style={{ marginBottom: 10 }}>{sinc}</div>}

    {lista === null ? <div className="empty">Carregando a fila…</div>
      : !lista.length ? <div className="empty"><div className="big">Nada nesta gaveta</div>Troque o tipo ou a busca.</div>
      : <div className="list">
        {lista.map((o: any) => <div key={o.id} className="cli-row" onClick={() => setFicha(o.id)}
          style={{ borderLeft: "4px solid " + (COR[o.classe] || "transparent") }}>
          <div>
            <div className="nome">{o.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {o.id}{o.venda ? " · venda " + o.venda : ""}</small></div>
            <div className="meta">📍 {o.endereco || "sem endereço de entrega"}{o.conflito ? <b style={{ color: "#b45309" }}> · ⚠️ endereço do título diferente</b> : null}</div>
            <div className="meta">{TIPO[o.tipo] || o.tipo} · ⏱ {o.horas} h{Number(o.horas) > 8 ? " (mais de um dia)" : ""} · 💰 {fmtMoeda(o.valor)} ao montador · parada há {o.idade} dia(s){o.indisponivel ? " · 🚫 indisponível no Exact" : ""}</div>
          </div>
          <div className="dir"><SeloClasse c={o.classe} /><div className="venda">{o.tel1 ? fmtTel(o.tel1) : ""}</div></div>
        </div>)}
      </div>}

    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={carregar} />}
  </section>;
}

/* ══════════════════════════════════════════════════════ ficha do cliente (o "ticket") */
export function FichaOS({ os, fechar, mudou }: { os: number; fechar: () => void; mudou?: () => void }) {
  const { toast } = useApp() as any;
  const [f, setF] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [arq, setArq] = useState<any>(null);
  const [buscando, setBuscando] = useState(false);
  const [vendo, setVendo] = useState<any>(null);
  const [modelo, setModelo] = useState("");

  const carregar = async () => {
    try { const d = await A.mtFicha(os); if (!d || !d.os) { setErro("O.S. não encontrada"); return; } setF(d); }
    catch (e: any) { setErro(e.message); }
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
  const imgs = (arq?.imagens || []).concat((f?.imagens || []).filter((x: any) => x?.url));
  // Em muitas vendas o projeto não vem como foto: vem num PDF chamado "imagens …".
  // Esse é o que a operadora quer ver, então vai na frente e já abre aberto.
  const pdfs = (arq?.outros || []).filter((x: any) => x.mime === "application/pdf")
    .sort((a: any, b: any) => (/imagem|imagens|projeto/i.test(b.nome) ? 1 : 0) - (/imagem|imagens|projeto/i.test(a.nome) ? 1 : 0));
  const bloqueados = (arq?.orcamento || []);
  const projeto = <div className="panel" style={{ marginTop: 12 }}>
    <h3>🖼 O projeto {o?.venda ? <small style={{ fontWeight: 400, color: "var(--ink-faint)" }}>— anexos da venda {o.venda} no Exact</small> : null}</h3>

    {imgs.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
      {imgs.map((im: any, i: number) => <a key={i} href={im.url} target="_blank" rel="noreferrer" title={im.nome}>
        <img src={im.url} alt={im.nome} style={{ width: 132, height: 132, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }} /></a>)}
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
  return <div style={{ position: "fixed", inset: 0, background: "rgba(15,20,35,.55)", zIndex: 220, display: "flex", justifyContent: "center", alignItems: "flex-start", overflow: "auto", padding: "24px 12px" }}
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
            <SeloClasse c={o.classe} />
            <button className="btn sm ghost" onClick={fechar}>✕</button>
          </div>

          {/* o que não existia em lugar nenhum: o mesmo cliente com outra montagem em aberto */}
          {(f.outras || []).length > 0 && <div style={{ border: "2px solid #b45309", background: "rgba(180,83,9,.10)", borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
            <div style={{ fontWeight: 900, color: "#b45309" }}>⚠️ Este cliente tem mais {(f.outras || []).length === 1 ? "uma montagem" : (f.outras || []).length + " montagens"} em aberto</div>
            <div className="hint" style={{ marginBottom: 6 }}>Confirme antes de mandar o montador: pode faltar produto a entregar.</div>
            {f.outras.map((x: any) => <div key={x.id} className="meta" style={{ marginTop: 3 }}>
              • O.S. {x.externo || x.id} · <SeloClasse c={x.classe} pequeno /> · {TIPO[x.tipo] || x.tipo} · {x.horas} h · {fmtMoeda(x.valor)} · <b>{String(x.status).replace("ASSEMBLE_", "").toLowerCase()}</b>{x.agendada ? " · " + (ETAPA[x.agendada] || x.agendada) : ""}
            </div>)}
          </div>}

          {o.indisponivel && <div className="aviso-anexo" style={{ marginBottom: 12 }}>🚫 Marcada como indisponível no Exact{o.motivoIndisp ? ": " + o.motivoIndisp : ""}</div>}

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
              <div className="meta">⏱ {o.horas} h previstas{Number(o.horas) > 8 ? " — não cabe em um dia" : ""}</div>
              <div className="hint" style={{ marginTop: 6 }}>Conferido contra o relatório de pagamento do Exact: é este o valor que entra no fechamento do montador.</div>
            </div>
          </div>

          {/* quando é projetado, o desenho é a informação principal: vem antes da lista */}
          {o.classe !== "pronta" && projeto}

          <div className="panel" style={{ marginTop: 12 }}>
            <h3>🧱 Produtos</h3>
            <div className="list">
              {(f.produtos || []).map((p: any, i: number) => <div key={i} className="cli-row" style={{ cursor: "default", borderLeft: "4px solid " + (COR[p.classe] || "transparent") }}>
                <div><div className="nome" style={{ fontSize: 14 }}>{p.nome || "—"}</div>
                  <div className="meta">{p.classe === "projetado" ? "🪵 projetado (Promob)" : "📦 linha pronta"} · {p.qtd} un · {p.horas} h</div></div>
                <div className="dir"><span className="pill">{fmtMoeda(p.valor)}</span></div>
              </div>)}
              {!(f.produtos || []).length && <div className="hint">O Exact não trouxe produto nesta O.S.</div>}
            </div>
          </div>

          {o.classe === "pronta" && projeto}

          <div className="panel" style={{ marginTop: 12 }}>
            <h3>📅 Agendamento</h3>
            {ag && ag.etapa && ag.etapa !== "a_agendar"
              ? <>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{ETAPA[ag.etapa] || ag.etapa} · {ag.montadorNome} · {faixa(ag.dias || [])}</div>
                <div className="meta">{ag.canal ? "combinado por " + ag.canal : ""}{ag.obs ? " · " + ag.obs : ""}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  <button className="btn sm ghost" onClick={async () => { const m = prompt("Desagendar. Motivo (opcional):", ""); if (m === null) return; try { await A.mtDesagendar(os, m); toast("Desagendada"); carregar(); mudou?.(); } catch (e: any) { toast(e.message); } }}>Desagendar</button>
                  <button className="btn sm" onClick={() => verModelo("agendamento")}>Ver o texto do WhatsApp</button>
                  <button className="btn sm" onClick={() => verModelo("lembrete")}>Lembrete D-1</button>
                  <button className="btn sm" onClick={() => verModelo("pos")}>Pós-montagem</button>
                </div>
              </>
              : <Agendar os={o} toast={toast} pronto={() => { carregar(); mudou?.(); }} />}
            {modelo && <div style={{ marginTop: 10, border: "1px dashed var(--line)", borderRadius: 10, padding: 10, whiteSpace: "pre-wrap", fontSize: 13.5 }}>
              <div className="hint" style={{ marginBottom: 6 }}>Modelo pronto para quando a Kommo for ligada — <b>nada é enviado</b>.</div>{modelo}</div>}
          </div>
        </>}
    </div>
  </div>;
}

/* escolher montador (só quem monta aquela classe) → ver as datas que cabem → marcar */
function Agendar({ os, toast, pronto }: any) {
  const [monts, setMonts] = useState<any[] | null>(null);
  const [mont, setMont] = useState("");
  const [de, setDe] = useState("");
  const [ops, setOps] = useState<any[] | null>(null);
  const [escolha, setEscolha] = useState<any>(null);
  const [hora, setHora] = useState("08:00");
  const [canal, setCanal] = useState("telefone");
  const [obs, setObs] = useState("");
  const [indo, setIndo] = useState(false);

  useEffect(() => { A.mtMontadores(undefined, undefined, os.classe || "").then(setMonts).catch(() => setMonts([])); }, [os.classe]);
  useEffect(() => {
    if (!mont) { setOps(null); return; }
    setOps(null); setEscolha(null);
    A.mtSugerir(os.id, mont, de || null, 8).then(r => setOps(r || [])).catch((e: any) => { toast(e.message); setOps([]); });
  }, [mont, de]);

  const marcar = async (aguardando: boolean) => {
    if (!mont || !escolha) { toast("Escolha o montador e a data"); return; }
    setIndo(true);
    try {
      const r = await A.mtAgendar(os.id, mont, escolha.dias, hora, aguardando, canal, obs);
      toast(aguardando ? "Data reservada — aguardando o cliente confirmar" : "Montagem agendada ✓ (" + r.montador + ")"); pronto();
    } catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };

  return <>
    <div className="toolbar" style={{ marginBottom: 8 }}>
      <select value={mont} onChange={e => setMont(e.target.value)} style={{ maxWidth: 300 }}>
        <option value="">{monts === null ? "carregando montadores…" : "Escolha o montador…"}</option>
        {(monts || []).map((m: any) => <option key={m.id} value={m.id}>{m.nome} — {m.horasDia} h/dia · {MONTA[m.monta]}</option>)}
      </select>
      <input type="date" value={de} onChange={e => setDe(e.target.value)} min={hoje()} title="a partir de" style={{ maxWidth: 160 }} />
      <input type="time" value={hora} onChange={e => setHora(e.target.value)} title="hora de começar" style={{ maxWidth: 120 }} />
      <select value={canal} onChange={e => setCanal(e.target.value)} style={{ maxWidth: 180 }}>
        <option value="telefone">Combinado por telefone</option><option value="whatsapp">Combinado por WhatsApp</option>
      </select>
    </div>
    {monts !== null && !monts.length && <div className="aviso-anexo">Nenhum montador ativo monta <b>{CLASSE[os.classe] || "esta classe"}</b>. Ajuste em Montadores.</div>}
    {!mont ? <div className="hint">A lista traz só quem monta <b>{CLASSE[os.classe] || "esta classe"}</b>. A data já desconta o que ele tem marcado, os dias que não trabalha e os bloqueios.</div>
      : ops === null ? <div className="hint">Procurando datas…</div>
      : !ops.length ? <div className="aviso-anexo">Nenhuma data livre para {os.horas} h com esse montador nos próximos 4 meses.</div>
      : <>
        <div className="hint" style={{ marginBottom: 6 }}>
          {ops[0].n > 1 ? <>São <b>{ops[0].n} dias seguidos</b> ({os.horas} h a {ops[0].horasDia} h por dia), sempre com o mesmo montador.</> : <>Cabe em um dia.</>}
        </div>
        <div className="chips" style={{ marginBottom: 8 }}>
          {ops.map((o: any, i: number) => <button key={i} className={"chip" + (escolha && escolha.inicio === o.inicio ? " on" : "")} onClick={() => setEscolha(o)}>
            {faixa(o.dias)}<span className="n">{DIAS_SEM[new Date(o.inicio + "T12:00").getDay()]}</span></button>)}
        </div>
        {escolha && <div className="hint" style={{ marginBottom: 8 }}>Dias reservados: <b>{escolha.dias.map((d: string) => fmtDate(d)).join(" · ")}</b></div>}
        <input placeholder="Observação para o montador (opcional)" value={obs} onChange={e => setObs(e.target.value)} style={{ marginBottom: 8 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn primary sm" disabled={!escolha || indo} onClick={() => marcar(false)}>✅ Agendar</button>
          <button className="btn sm" disabled={!escolha || indo} onClick={() => marcar(true)}>⏳ Reservar e aguardar o cliente confirmar</button>
        </div>
      </>}
  </>;
}

/* ══════════════════════════════════════════════════════ 2 · AGENDA */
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
    <div className="nome">{a.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {a.os}</small></div>
    <div className="meta">🔧 {a.montadorNome} · ⏱ {a.horas} h · {faixa(a.dias || [])} · {TIPO[a.tipo] || a.tipo}</div>
    <div className="meta">📍 {a.endereco || "—"}{a.conflito ? " · ⚠️ endereço a conferir" : ""}{a.tel1 ? " · " + fmtTel(a.tel1) : ""}</div>
    <div className="meta"><b>{ETAPA[a.etapa] || a.etapa}</b>{a.obs ? " · " + a.obs : ""}</div>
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

  const arr = (lista || []).filter((m: any) => !q.trim() || m.nome.toLowerCase().includes(q.trim().toLowerCase()));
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
      <div className="search"><input placeholder="Buscar montador" value={q} onChange={e => setQ(e.target.value)} /></div>
      <button className="btn sm" onClick={() => setBl({ m: "", de: hoje(), ate: hoje(), motivo: "" })}>＋ Bloqueio (feriado, férias, atestado)</button>
    </div>
    <p className="hint" style={{ marginBottom: 10 }}>Padrão de quem nunca foi mexido: <b>8 h por dia, de segunda a sábado</b>, montando <b>projetado e linha pronta</b>.</p>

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
            <div className="nome">{m.nome}{m.telefone ? <small style={{ color: "var(--ink-faint)" }}> · {fmtTel(m.telefone)}</small> : null}</div>
            <div className="meta">⏱ {m.horasDia} h/dia · {(m.dias || []).map((d: number) => DIAS_SEM[d]).join(", ")}{!m.temCap ? " (padrão)" : ""} · {m.agendadas} marcada(s) no 360</div>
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
