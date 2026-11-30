// 🔧 Agendar montagem — fase de teste, dentro do 360.
//
// O que esta tela faz e o que NÃO faz:
//  · lê a fila "Pendente agendamento" do espelho do Exact (mt_os) e marca a montagem nas tabelas mt_*;
//  · NÃO escreve no Exact e NÃO dispara nada pela Kommo — isso é um passo separado, quando a gestão liberar;
//  · não carrega nada no estado global do 360: tudo vem por RPC, sob demanda, só enquanto a tela está aberta.
//
// Regras que estão valendo aqui (as mesmas que ficaram definidas):
//  · a O.S. que não cabe num dia ocupa DIAS SEGUIDOS e sempre o MESMO montador;
//  · o dia só é oferecido se o montador tiver as horas livres (capacidade − o que já está marcado);
//  · férias, atestado e feriado tiram o dia da conta;
//  · normais e assistências são as principais — avulsa aparece, mas separada;
//  · cada O.S. mostra se é projetado, linha pronta ou misto.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtDate, fmtMoeda } from "../lib/regras";
import { fmtTel } from "../lib/baseClientes";

const hoje = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const maisDias = (d: string, n: number) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const CLASSE: Record<string, string> = { projetado: "🪵 Projetado", pronta: "📦 Linha pronta", misto: "🧩 Misto" };
const TIPO: Record<string, string> = { normal: "Normal", assistencia: "Assistência", avulsa: "Avulsa" };
const ETAPA: Record<string, string> = { aguardando: "aguardando o cliente confirmar", agendado: "agendado", realizado: "realizado", outra_data: "cliente pediu outra data", local_nao_pronto: "local não está pronto" };
const DIAS_SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const faixa = (dias: string[]) => !dias?.length ? "" : dias.length === 1 ? fmtDate(dias[0]) : fmtDate(dias[0]) + " a " + fmtDate(dias[dias.length - 1]) + " · " + dias.length + " dias";

export default function MontagemAgendar() {
  const { toast } = useApp() as any;
  const [aba, setAba] = useState<"fila" | "agenda" | "montadores">("fila");
  const [resumo, setResumo] = useState<any>(null);
  const [montadores, setMontadores] = useState<any[]>([]);
  const [erro, setErro] = useState("");

  const recarregarTopo = async () => {
    try { const [r, m] = await Promise.all([A.mtFilaResumo(), A.mtMontadores()]); setResumo(r || {}); setMontadores(m || []); setErro(""); }
    catch (e: any) { setErro(e.message || "Não foi possível carregar"); }
  };
  useEffect(() => { recarregarTopo(); }, []);

  return (
    <section className="view active" id="view-mt-agendar">
      <div className="view-head"><div><h2>🔧 Agendar montagem <span className="pill" style={{ background: "rgba(180,83,9,.14)", color: "#b45309" }}>fase de teste</span></h2>
        <p>Fila do quadro do Exact e a agenda dos montadores, dentro do 360. <b>Nada é enviado ao Exact nem pela Kommo</b> — o que for marcado aqui fica só aqui até você liberar.</p></div></div>

      {erro && <div className="aviso-anexo" style={{ marginBottom: 10 }}>{erro}</div>}

      {resumo && <div className="chips" style={{ marginBottom: 12 }}>
        <span className="lbl">A agendar:</span>
        <span className="chip">Normais <span className="n">{resumo.normal || 0}</span></span>
        <span className="chip">Assistências <span className="n">{resumo.assistencia || 0}</span></span>
        <span className="chip">Avulsas <span className="n">{resumo.avulsa || 0}</span></span>
        <span className="chip">Mais de um dia <span className="n">{resumo.varios_dias || 0}</span></span>
        <span className="chip" title="o endereço do título do Exact não bate com o de entrega">⚠️ Endereço a conferir <span className="n">{resumo.conflito || 0}</span></span>
        <span className="hint">espelho do Exact de {resumo.espelho ? fmtDate(String(resumo.espelho).slice(0, 10)) : "—"}</span>
      </div>}

      <div className="tabs" style={{ marginBottom: 12 }}>
        {([["fila", "Fila a agendar"], ["agenda", "Agenda da montagem"], ["montadores", "Montadores, capacidade e bloqueios"]] as [any, string][])
          .map(([k, l]) => <button key={k} className={"tab" + (aba === k ? " on" : "")} onClick={() => setAba(k)}>{l}</button>)}
      </div>

      {aba === "fila" && <Fila montadores={montadores} toast={toast} feito={recarregarTopo} />}
      {aba === "agenda" && <AgendaMt montadores={montadores} toast={toast} feito={recarregarTopo} />}
      {aba === "montadores" && <Montadores lista={montadores} toast={toast} recarregar={recarregarTopo} />}
    </section>
  );
}

/* ─────────────────────────────────────────────────────────── fila a agendar */
function Fila({ montadores, toast, feito }: any) {
  const [tipo, setTipo] = useState("normal");
  const [classe, setClasse] = useState("");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);

  const carregar = async () => {
    setLista(null);
    try { setLista(await A.mtFila(tipo, classe, q, 300) || []); } catch (e: any) { toast(e.message); setLista([]); }
  };
  useEffect(() => { const t = setTimeout(carregar, q ? 400 : 0); return () => clearTimeout(t); }, [tipo, classe, q]);

  return <>
    <div className="toolbar">
      <div className="search"><input placeholder="Cliente, venda, cidade, bairro ou nº da O.S." value={q} onChange={e => setQ(e.target.value)} /></div>
      <select value={tipo} onChange={e => setTipo(e.target.value)} style={{ maxWidth: 190 }}>
        <option value="normal">Normais</option><option value="assistencia">Assistências</option>
        <option value="avulsa">Avulsas</option><option value="">Todos os tipos</option>
      </select>
      <select value={classe} onChange={e => setClasse(e.target.value)} style={{ maxWidth: 190 }}>
        <option value="">Projetado e linha pronta</option><option value="projetado">Só projetado</option>
        <option value="pronta">Só linha pronta</option><option value="misto">Só misto</option>
      </select>
    </div>

    {lista === null ? <div className="empty">Carregando a fila…</div>
      : !lista.length ? <div className="empty"><div className="big">Nada nesta gaveta</div>Troque o tipo ou a busca.</div>
      : <div className="list">
        {lista.map((o: any) => <div key={o.id} className="cli-row" style={{ display: "block", cursor: "default" }}>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", cursor: "pointer" }} onClick={() => setAberta(aberta === o.id ? null : o.id)}>
            <div style={{ flex: 1 }}>
              <div className="nome">{o.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {o.id}{o.venda ? " · venda " + o.venda : ""}</small></div>
              <div className="meta">📍 {o.endereco || "sem endereço de entrega"} {o.conflito ? <b style={{ color: "#b45309" }}>· ⚠️ endereço do título diferente — confirme antes</b> : null}</div>
              <div className="meta">
                {TIPO[o.tipo] || o.tipo} · {CLASSE[o.classe] || "classe não identificada"} · ⏱ {o.horas} h{Number(o.horas) > 8 ? " (mais de um dia)" : ""}
                {o.valor ? " · " + fmtMoeda(o.valor) : ""} · parada há {o.idade} dia(s)
                {o.tel1 ? " · " + fmtTel(o.tel1) : ""}{o.tel2 ? " / " + fmtTel(o.tel2) : ""}
                {o.indisponivel ? " · 🚫 marcada como indisponível no Exact" : ""}
              </div>
            </div>
            <button className="btn sm">{aberta === o.id ? "fechar" : "Agendar"}</button>
          </div>
          {aberta === o.id && <Agendar os={o} montadores={montadores} toast={toast} pronto={() => { setAberta(null); carregar(); feito(); }} />}
        </div>)}
      </div>}
  </>;
}

/* escolher montador → ver as datas possíveis → marcar */
function Agendar({ os, montadores, toast, pronto }: any) {
  const [mont, setMont] = useState("");
  const [de, setDe] = useState("");
  const [ops, setOps] = useState<any[] | null>(null);
  const [escolha, setEscolha] = useState<any>(null);
  const [hora, setHora] = useState("08:00");
  const [canal, setCanal] = useState("telefone");
  const [obs, setObs] = useState("");
  const [indo, setIndo] = useState(false);

  const buscar = async (m = mont, d = de) => {
    if (!m) { setOps(null); return; }
    setOps(null); setEscolha(null);
    try { setOps(await A.mtSugerir(os.id, m, d || null, 8) || []); } catch (e: any) { toast(e.message); setOps([]); }
  };
  useEffect(() => { buscar(); }, [mont, de]);

  const marcar = async (aguardando: boolean) => {
    if (!mont || !escolha) { toast("Escolha o montador e a data"); return; }
    setIndo(true);
    try {
      const r = await A.mtAgendar(os.id, mont, escolha.dias, hora, aguardando, canal, obs);
      toast(aguardando ? "Data reservada — aguardando o cliente confirmar" : "Montagem agendada ✓ (" + r.montador + ")");
      pronto();
    } catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };

  return <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
    <div className="toolbar" style={{ marginBottom: 8 }}>
      <select value={mont} onChange={e => setMont(e.target.value)} style={{ maxWidth: 280 }}>
        <option value="">Escolha o montador…</option>
        {montadores.map((m: any) => <option key={m.id} value={m.id}>{m.nome} — {m.horasDia} h/dia{m.regiao ? " · " + m.regiao : ""}</option>)}
      </select>
      <input type="date" value={de} onChange={e => setDe(e.target.value)} min={hoje()} title="a partir de" style={{ maxWidth: 160 }} />
      <input type="time" value={hora} onChange={e => setHora(e.target.value)} title="hora de começar" style={{ maxWidth: 120 }} />
      <select value={canal} onChange={e => setCanal(e.target.value)} style={{ maxWidth: 170 }}>
        <option value="telefone">Combinado por telefone</option><option value="whatsapp">Combinado por WhatsApp</option>
      </select>
    </div>

    {!mont ? <div className="hint">Escolha o montador para ver as datas que cabem — a conta já desconta o que ele tem marcado, os dias que ele não trabalha e os bloqueios.</div>
      : ops === null ? <div className="hint">Procurando datas…</div>
      : !ops.length ? <div className="aviso-anexo" style={{ marginBottom: 8 }}>Nenhuma data livre para {os.horas} h com esse montador nos próximos 4 meses. Veja a capacidade dele na aba “Montadores” ou escolha outro.</div>
      : <>
        <div className="hint" style={{ marginBottom: 6 }}>
          {ops[0].n > 1 ? <>Esta O.S. tem <b>{os.horas} h</b> e não cabe num dia: são <b>{ops[0].n} dias seguidos</b>, sempre com o mesmo montador.</> : <>Cabe em um dia ({os.horas} h de {ops[0].horasDia} h).</>}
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
  </div>;
}

/* ─────────────────────────────────────────────────────────── agenda */
function AgendaMt({ montadores, toast, feito }: any) {
  const [de, setDe] = useState(hoje());
  const [ate, setAte] = useState(maisDias(hoje(), 13));
  const [mont, setMont] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);

  const carregar = async () => {
    setLista(null);
    try { setLista(await A.mtAgenda(de, ate, mont || null) || []); } catch (e: any) { toast(e.message); setLista([]); }
  };
  useEffect(() => { carregar(); }, [de, ate, mont]);

  const acao = async (fn: () => Promise<any>, msg: string) => {
    try { await fn(); toast(msg); carregar(); feito(); } catch (e: any) { toast(e.message); }
  };

  // agrupa por dia de início
  const porDia: Record<string, any[]> = {};
  (lista || []).forEach(a => { const d = (a.dias || [])[0] || String(a.inicio || "").slice(0, 10); (porDia[d] = porDia[d] || []).push(a); });
  const dias = Object.keys(porDia).sort();

  return <>
    <div className="toolbar">
      <input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ maxWidth: 160 }} />
      <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ maxWidth: 160 }} />
      <select value={mont} onChange={e => setMont(e.target.value)} style={{ maxWidth: 280 }}>
        <option value="">Todos os montadores</option>
        {montadores.map((m: any) => <option key={m.id} value={m.id}>{m.nome}</option>)}
      </select>
      <button className="btn ghost sm" onClick={() => { setDe(hoje()); setAte(maisDias(hoje(), 13)); }}>Próximas duas semanas</button>
    </div>

    {lista === null ? <div className="empty">Carregando a agenda…</div>
      : !dias.length ? <div className="empty"><div className="big">Nada marcado neste período</div>As montagens que você agendar aparecem aqui.</div>
      : dias.map(d => <div className="panel" key={d} style={{ marginBottom: 12 }}>
        <h3>{DIAS_SEM[new Date(d + "T12:00").getDay()]} · {fmtDate(d)} <span className="pill">{porDia[d].length}</span></h3>
        <div className="list">
          {porDia[d].map((a: any) => <div className="cli-row" key={a.os} style={{ display: "block", cursor: "default" }}>
            <div className="nome">{a.cliente} <small style={{ color: "var(--ink-faint)" }}>O.S. {a.os}{a.venda ? " · venda " + a.venda : ""}</small></div>
            <div className="meta">🔧 {a.montadorNome} · ⏱ {a.horas} h · {faixa(a.dias || [])} · {TIPO[a.tipo] || a.tipo} · {CLASSE[a.classe] || ""}</div>
            <div className="meta">📍 {a.endereco || "—"}{a.conflito ? " · ⚠️ endereço a conferir" : ""}{a.tel1 ? " · " + fmtTel(a.tel1) : ""}</div>
            <div className="meta"><b>{ETAPA[a.etapa] || a.etapa}</b>{a.canal ? " · " + a.canal : ""}{a.obs ? " · " + a.obs : ""}</div>
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
              {a.etapa === "aguardando" && <>
                <button className="btn primary sm" onClick={() => acao(() => A.mtResposta(a.os, "confirmou"), "Cliente confirmou ✓")}>Cliente confirmou</button>
                <button className="btn sm" onClick={() => acao(() => A.mtResposta(a.os, "outra_data"), "Volta para a fila — pediu outra data")}>Pediu outra data</button>
                <button className="btn sm" onClick={() => acao(() => A.mtResposta(a.os, "em_obra"), "Volta para a fila — local não está pronto")}>Local não está pronto</button>
              </>}
              <button className="btn sm ghost" onClick={() => { const m = prompt("Desagendar esta O.S. Motivo (opcional):", ""); if (m === null) return; acao(() => A.mtDesagendar(a.os, m), "Desagendada — voltou para a fila"); }}>Desagendar</button>
            </div>
          </div>)}
        </div>
      </div>)}
  </>;
}

/* ─────────────────────────────────────────────────────────── montadores */
function Montadores({ lista, toast, recarregar }: any) {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [horas, setHoras] = useState(8);
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [bl, setBl] = useState<{ m: string; de: string; ate: string; motivo: string } | null>(null);

  const arr = (lista || []).filter((m: any) => !q.trim() || m.nome.toLowerCase().includes(q.trim().toLowerCase()));
  const abrir = (m: any) => { setEdit(m.id); setHoras(Number(m.horasDia) || 8); setDias(m.dias || [1, 2, 3, 4, 5, 6]); };
  const salvar = async () => {
    try { await A.mtCapacidade(edit!, horas, dias); toast("Capacidade salva ✓"); setEdit(null); recarregar(); }
    catch (e: any) { toast(e.message); }
  };
  const salvarBloqueio = async () => {
    if (!bl || !bl.de || !bl.ate || !bl.motivo.trim()) { toast("Preencha o período e o motivo"); return; }
    try { await A.mtBloqueioAdd(bl.m || null, bl.de, bl.ate, bl.motivo); toast("Bloqueio salvo ✓"); setBl(null); recarregar(); }
    catch (e: any) { toast(e.message); }
  };

  return <>
    <div className="toolbar">
      <div className="search"><input placeholder="Buscar montador" value={q} onChange={e => setQ(e.target.value)} /></div>
      <button className="btn sm" onClick={() => setBl({ m: "", de: hoje(), ate: hoje(), motivo: "" })}>＋ Bloqueio (feriado, férias, atestado)</button>
    </div>
    <p className="hint" style={{ marginBottom: 10 }}>
      Enquanto ninguém mexer, vale o padrão: <b>8 h por dia, de segunda a sábado</b>. É esse número que decide quantos dias
      cada O.S. ocupa e quais datas a tela oferece.
    </p>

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

    <div className="list">
      {arr.map((m: any) => <div className="cli-row" key={m.id} style={{ display: "block", cursor: "default" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <div className="nome">{m.nome}{m.telefone ? <small style={{ color: "var(--ink-faint)" }}> · {fmtTel(m.telefone)}</small> : null}</div>
            <div className="meta">
              ⏱ {m.horasDia} h/dia · {(m.dias || []).map((d: number) => DIAS_SEM[d]).join(", ")}
              {!m.temCap ? " (padrão)" : ""} · {m.agendadas} montagem(ns) marcada(s) no 360
            </div>
            {(m.bloqueios || []).length > 0 && <div className="meta">
              {m.bloqueios.map((b: any) => <span key={b.id} className="pill" style={{ marginRight: 6 }}>
                🚫 {fmtDate(b.de)}–{fmtDate(b.ate)} {b.motivo}
                <button className="btn ghost sm" style={{ marginLeft: 4, padding: "0 4px" }}
                  onClick={async () => { try { await A.mtBloqueioRemover(b.id); toast("Bloqueio removido"); recarregar(); } catch (e: any) { toast(e.message); } }}>✕</button>
              </span>)}
            </div>}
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
    </div>
  </>;
}
