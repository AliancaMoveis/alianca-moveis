// ➕ Ticket AVULSO no Exact (vistoria, assistência, regulagem…) criado pelo 360 — o mesmo que a agendadora fazia à mão
// em Tickets › ⋮ › "Adicionar Ticket Avulso". Nasce de dois lugares:
//   · da solicitação do call center (ex.: vistoria) — já vem com cliente, CPF, telefone, pedido, endereço e motivo
//   · do menu Montagem › "Montagem avulsa" — busca o cliente e confirma o endereço
// O mesmo CPF costuma ter VÁRIOS cadastros no Exact, cada um com um endereço de entrega: a pessoa escolhe qual
// (é o endereço que vai no ticket) ou importa de novo do Tático. Criado o ticket, abre a ficha da O.S. para agendar.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { A } from "../lib/acoes";
import { FichaOS } from "../telas/MontagemAgendar";

export const TIPOS_AVULSO: [string, string][] = [["VISTORIA", "Vistoria"], ["ASSISTENCIA", "Assistência"], ["REGULAGEM", "Regulagem"],
  ["MONTAGEM", "Montagem"], ["ORDEM DE SERVICO", "Ordem de serviço"], ["FRETE", "Frete"]];
const nomeTipo = (t: string) => (TIPOS_AVULSO.find(x => x[0] === t) || [t, t])[1];

async function esperar(req: number): Promise<any> {
  let r: any = null;
  for (let i = 0; i < 70 && !r; i++) { await new Promise(s => setTimeout(s, 1500)); r = await A.mtCcResultado(req); }
  return r || { erro: "O Exact demorou demais para responder. Tente de novo." };
}
const fmtDoc = (d: string) => d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : d;

type Inicial = { chamado?: string; cliente?: string; doc?: string; telefone?: string; pedido?: string; endereco?: string; motivo?: string; tipo?: string };

export function AvulsoNovo({ inicial, fechar, pronto }: { inicial?: Inicial; fechar: () => void; pronto?: (os: number) => void }) {
  const ini = inicial || {};
  const [q, setQ] = useState(ini.doc || ini.telefone || ini.cliente || "");
  const [cads, setCads] = useState<any[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [escolha, setEscolha] = useState<number | "importar" | null>(null);
  const [tipo, setTipo] = useState(ini.tipo || "VISTORIA");
  const [valor, setValor] = useState("");
  const [prio, setPrio] = useState(2);
  const [motivoPrio, setMotivoPrio] = useState("");
  const [obs, setObs] = useState(ini.motivo || "");
  const [enviando, setEnviando] = useState("");
  const [erro, setErro] = useState("");
  const [criada, setCriada] = useState<number | null>(null);
  const [ficha, setFicha] = useState(false);

  const buscar = async (txt = q) => {
    const s = txt.trim(); if (s.length < 4) { setErro("Digite pelo menos 4 caracteres (CPF, nome ou telefone)"); return; }
    setErro(""); setBuscando(true); setCads(null); setEscolha(null);
    try {
      const r = await esperar(await A.mtAvulsoClientes(s));
      if (r.erro) setErro(r.erro); else { setCads(r.clientes || []); if ((r.clientes || []).length === 0) setEscolha("importar"); }
    } catch (e: any) { setErro(e.message); } finally { setBuscando(false); }
  };
  useEffect(() => { if ((ini.doc || ini.telefone || ini.cliente || "").replace(/\s/g, "").length >= 4) buscar(); }, []);

  const cad = typeof escolha === "number" ? (cads || []).find(c => c.id === escolha) : null;
  const docBusca = (q.replace(/\D/g, "").length >= 11 ? q.replace(/\D/g, "") : "") || (ini.doc || "").replace(/\D/g, "");
  const docImportar = cad?.doc || docBusca;

  const criar = async () => {
    setErro("");
    if (!escolha) { setErro("Escolha o cadastro do cliente (é o endereço que vai no ticket) ou importe do Tático."); return; }
    if (escolha === "importar" && docImportar.length < 11) { setErro("Para importar do Tático, busque pelo CPF/CNPJ do cliente."); return; }
    if (prio === 1 && motivoPrio.trim().length < 3) { setErro("Alta prioridade: escreva o motivo."); return; }
    const endTxt = cad ? [cad.endereco, cad.bairro, cad.cidade].filter(Boolean).join(" · ") : (ini.endereco || "");
    const notas = [obs.trim(), ini.telefone ? "Tel.: " + ini.telefone : "", ini.pedido ? "Pedido " + ini.pedido : "", ini.chamado ? "Aberto pelo 360 a partir da solicitação do call center" : "Aberto pelo 360"].filter(Boolean).join(" · ");
    setEnviando("Criando o ticket no Exact…");
    try {
      const { req } = await A.mtAvulsoCriar({
        chamado: ini.chamado || "", cliente: cad?.nome || ini.cliente || q, doc: cad?.doc || docImportar, telefone: ini.telefone || cad?.tel1 || "",
        pedido: ini.pedido || "", exact_cliente: typeof escolha === "number" ? escolha : "", importar: escolha === "importar",
        endereco: endTxt, tipo, valor: Number(String(valor).replace(",", ".")) || 0, notas, prioridade: prio, motivo_prioridade: motivoPrio,
      });
      const r = await esperar(req);
      if (r.erro || !r.os) { setErro("O Exact não criou o ticket: " + (r.erro || "sem número de retorno")); return; }
      setCriada(Number(r.os)); pronto?.(Number(r.os));
    } catch (e: any) { setErro(e.message); } finally { setEnviando(""); }
  };

  const caixa: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 10, padding: 10, cursor: "pointer", background: "var(--card, #fff)" };
  return createPortal(<div style={{ position: "fixed", inset: 0, background: "rgba(15,20,35,.55)", zIndex: 1150, display: "flex", justifyContent: "center", alignItems: "flex-start", overflow: "auto", padding: "24px 12px" }}
    onMouseDown={e => { if (e.target === e.currentTarget && !enviando) fechar(); }}>
    <div className="modal" style={{ maxWidth: 720, width: "100%", position: "relative", margin: 0 }}>
      <div className="mh"><div className="tid">➕ Ticket avulso no Exact{ini.chamado ? " · da solicitação do call center" : ""}</div><button className="x" onClick={fechar} disabled={!!enviando}>&times;</button></div>
      <div className="mb">
        {criada ? <div>
          <div className="aviso-anexo" style={{ background: "#ecfdf5", borderColor: "#10b981" }}>✅ Ticket <b>S.A.A. {criada}</b> ({nomeTipo(tipo)}) criado no Exact e já está na Fila a agendar.</div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button className="btn primary" onClick={() => setFicha(true)}>📅 Agendar agora</button>
            <button className="btn ghost" onClick={fechar}>Fechar</button>
          </div>
        </div> : <>
          <div className="field"><label>1 · Cliente no Exact — busque por CPF/CNPJ, nome ou telefone</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") buscar(); }} placeholder="CPF, nome ou telefone" />
              <button className="btn" onClick={() => buscar()} disabled={buscando}>{buscando ? "Buscando…" : "🔎 Buscar"}</button>
            </div></div>
          {ini.endereco && <div className="hint" style={{ margin: "4px 0 8px" }}>📍 Endereço informado na solicitação: <b>{ini.endereco}</b></div>}
          {cads && <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
            <div className="hint">{cads.length ? "Confirme o endereço: escolha o cadastro com o endereço certo da visita." : "Nenhum cadastro no Exact com essa busca."}</div>
            {cads.map(c => <label key={c.id} style={{ ...caixa, borderColor: escolha === c.id ? "var(--brand, #2563eb)" : "var(--line)", display: "flex", gap: 8 }}>
              <input type="radio" checked={escolha === c.id} onChange={() => setEscolha(c.id)} />
              <div><b>{c.nome}</b> <small className="hint">{c.doc ? fmtDoc(c.doc) : ""}{c.tel1 ? " · " + c.tel1 : ""} · cadastro {c.id}</small>
                <div>📍 {c.endereco || "sem endereço"}{c.bairro ? " — " + c.bairro : ""}{c.cidade ? ", " + c.cidade : ""}{c.cep ? " · CEP " + c.cep : ""}</div></div>
            </label>)}
            <label style={{ ...caixa, borderColor: escolha === "importar" ? "var(--brand, #2563eb)" : "var(--line)", display: "flex", gap: 8 }}>
              <input type="radio" checked={escolha === "importar"} onChange={() => setEscolha("importar")} />
              <div><b>Nenhum serve — importar do Tático</b><div className="hint">Traz o cadastro atual do Tático pelo CPF/CNPJ {docImportar ? fmtDoc(docImportar) : "(busque pelo CPF)"} e usa o endereço de entrega de lá.</div></div>
            </label>
          </div>}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <div className="field"><label>2 · Tipo</label><select value={tipo} onChange={e => setTipo(e.target.value)}>{TIPOS_AVULSO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
            <div className="field"><label>Valor ao montador (R$)</label><input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" /></div>
            <div className="field"><label>Prioridade</label><select value={prio} onChange={e => setPrio(Number(e.target.value))}><option value={2}>Normal</option><option value={1}>🔺 Alta</option></select></div>
          </div>
          {prio === 1 && <div className="field"><label>Motivo da alta prioridade</label><input value={motivoPrio} onChange={e => setMotivoPrio(e.target.value)} /></div>}
          <div className="field"><label>Observação para o montador (o que fazer na visita)</label><textarea rows={3} value={obs} onChange={e => setObs(e.target.value)} /></div>
          {erro && <div className="aviso-anexo" style={{ background: "#fef2f2", borderColor: "#ef4444", marginTop: 8 }}>{erro}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
            <button className="btn primary" onClick={criar} disabled={!!enviando}>{enviando || "Criar ticket no Exact"}</button>
            <button className="btn ghost" onClick={fechar} disabled={!!enviando}>Cancelar</button>
            <span className="hint">Cria na coluna Pendente de agendamento do Exact; em seguida você agenda.</span>
          </div>
        </>}
      </div>
    </div>
    {ficha && criada && <FichaOS os={criada} fechar={() => { setFicha(false); fechar(); }} />}
  </div>, document.body);
}

/** na solicitação do call center: os avulsos já criados para ela e o botão para criar */
export function AvulsoDoChamado({ c }: { c: any }) {
  const [lista, setLista] = useState<any[] | null>(null);
  const [novo, setNovo] = useState(false);
  const [ficha, setFicha] = useState<number | null>(null);
  const carregar = () => A.mtAvulsoLista(String(c.id)).then(setLista).catch(() => setLista([]));
  useEffect(() => { carregar(); }, [c.id]);
  const ativos = (lista || []).filter(a => a.estado !== "erro");
  return <div className="card" style={{ padding: 12, margin: "10px 0", borderLeft: "4px solid #1890ff" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <b>🧾 Ticket avulso no Exact</b>
      {!ativos.length && <button className="btn primary sm" onClick={() => setNovo(true)}>➕ Criar ticket de {c.tipo === "vistoria" ? "vistoria" : "avulso"} e agendar</button>}
    </div>
    {lista === null ? <div className="hint">Carregando…</div> : !lista.length ? <div className="hint" style={{ marginTop: 4 }}>Esta solicitação ainda não tem ticket no Exact.</div>
      : lista.map(a => <div key={a.id} style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {a.estado === "ok" ? <>✅ <b>S.A.A. {a.os}</b> · {nomeTipo(a.tipo)} · {a.montador ? "montador " + a.montador : a.situacao === "ASSEMBLE_PENDING_SCHEDULE" ? "aguardando agendamento" : (a.situacao || "")}
          <button className="btn sm" onClick={() => setFicha(Number(a.os))}>📅 Abrir a ficha / agendar</button></>
          : a.estado === "enviando" ? <>⏳ Criando no Exact…</> : <>⚠️ Não criou no Exact: {a.erro}</>}
        <small className="hint">por {a.por} · {new Date(a.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>
      </div>)}
    {novo && <AvulsoNovo inicial={{ chamado: String(c.id), cliente: c.cliente, doc: c.clienteDoc, telefone: c.telefone, pedido: c.pedido, endereco: c.endereco, motivo: c.motivo, tipo: c.tipo === "vistoria" ? "VISTORIA" : "ASSISTENCIA" }}
      fechar={() => { setNovo(false); carregar(); }} pronto={() => carregar()} />}
    {ficha !== null && <FichaOS os={ficha} fechar={() => { setFicha(null); carregar(); }} />}
  </div>;
}

/** Menu Montagem › ➕ Montagem avulsa: criar direto e acompanhar os avulsos abertos pelo 360 */
export function MtAvulsos() {
  const [lista, setLista] = useState<any[] | null>(null);
  const [novo, setNovo] = useState(false);
  const [ficha, setFicha] = useState<number | null>(null);
  const carregar = () => A.mtAvulsoLista(null).then(setLista).catch(() => setLista([]));
  useEffect(() => { carregar(); }, []);
  return <section className="view active">
    <div className="view-head"><div><h2>➕ Montagem avulsa</h2>
      <p>Cria no Exact o ticket avulso (vistoria, assistência, regulagem…) — o mesmo do “Adicionar Ticket Avulso” — puxando o cliente e confirmando o endereço. Depois é só agendar.</p></div>
      <button className="btn primary" onClick={() => setNovo(true)}>➕ Novo ticket avulso</button></div>
    {lista === null ? <div className="empty">Carregando…</div> : !lista.length ? <div className="empty"><div className="big">Nenhum avulso criado pelo 360 ainda</div>Clique em “Novo ticket avulso”.</div>
      : <div className="list">{lista.map(a => <div key={a.id} className="cli-row" style={{ display: "flex", gap: 12, alignItems: "center" }} onClick={() => a.os && setFicha(Number(a.os))}>
        <div style={{ flex: 1 }}>
          <div className="nome">{a.cliente} <small style={{ color: "var(--ink-faint)" }}>{a.os ? "S.A.A. " + a.os : ""} · {nomeTipo(a.tipo)}{a.origem === "callcenter" ? " · ☎ do call center" : ""}</small></div>
          <div className="meta">{a.estado === "ok" ? (a.montador ? "🔧 " + a.montador : a.situacao === "ASSEMBLE_PENDING_SCHEDULE" ? "Aguardando agendamento" : a.situacao || "No Exact") : a.estado === "enviando" ? "⏳ criando no Exact…" : "⚠️ " + a.erro}
            {" · por " + a.por + " em " + new Date(a.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>
        </div>
        {a.os && <button className="btn sm">📅 Ficha</button>}
      </div>)}</div>}
    {novo && <AvulsoNovo fechar={() => { setNovo(false); carregar(); }} pronto={() => carregar()} />}
    {ficha !== null && <FichaOS os={ficha} fechar={() => { setFicha(null); carregar(); }} />}
  </section>;
}
