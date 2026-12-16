// Setor de Medidas — cruzamento Minha Visita (customers) × Exact (tickets "aguardando medição") pelo telefone.
// Cliente comprador que foi visitado por um consultor do Minha Visita = medidas oficiais ok; sem visita = sem medidas.
// O resultado fica gravado por nº de venda e aparece nos clientes do Checklist.
import { Ticket } from "../comp/Ticket";
import { Selo360, visitados360, Galeria360, achar360 } from "../comp/Visita360";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { lerXlsx } from "../lib/planilha";
import { linhaMedida } from "../lib/medidasPlanilha";
import { Modal } from "../comp/Modal";
import { tipoMedida, SeloTipo, prazoMedida, rotPrazo, DataLimite } from "../movel/Medidas";
import { ETAPA_MEDIDA, fmtDate, fmtDateTime, grupoMedida, hojeISO, itensVenda } from "../lib/regras";
import { tipoPlanilha } from "../lib/cruzarVendas";
import { obsMedida } from "../comp/ObsMedida";

type Linha = Record<string, string>;
type Arq = { nome: string; linhas: Linha[] };
type Res = { venda: string; comprador: string; telefone: string; visitado: string; consultor: string; statusMv: string; visitaEm: string; medidor: string; situacao: string; resultado: "ok" | "sem"; outros: number };

export const so = (s: string) => (s || "").replace(/\D/g, "");
/** chave do telefone: os 8 últimos dígitos (ignora +55, DDD e o 9 da frente) */
export const chave = (s: string) => { const d = so(s); return d.length >= 8 ? d.slice(-8) : ""; };
export const fmtTel = (s: string) => { let d = so(s); if (d.length > 11 && d.startsWith("55")) d = d.slice(2); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : s; };
export const tira = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** CSV do Minha Visita (separado por ; ou ,, com aspas) */
function lerCsv(txt: string): Linha[] {
  txt = txt.replace(/^﻿/, "");
  const sep = (txt.split("\n")[0].match(/;/g) || []).length >= (txt.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const linhas: string[][] = []; let campo = "", lin: string[] = [], aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (aspas) { if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += ch; }
    else if (ch === '"') aspas = true;
    else if (ch === sep) { lin.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && txt[i + 1] === "\n") i++; lin.push(campo); campo = ""; if (lin.some(x => x.trim())) linhas.push(lin); lin = []; }
    else campo += ch;
  }
  lin.push(campo); if (lin.some(x => x.trim())) linhas.push(lin);
  const cab = (linhas.shift() || []).map(h => h.trim());
  return linhas.map(l => Object.fromEntries(cab.map((h, i) => [h, (l[i] || "").trim()])));
}
export async function lerArquivo(f: File): Promise<Linha[]> {
  if (/\.xlsx$/i.test(f.name)) return lerXlsx(f);
  const buf = await f.arrayBuffer();
  let txt = new TextDecoder("utf-8").decode(buf);
  if (txt.includes("�")) txt = new TextDecoder("windows-1252").decode(buf);
  return lerCsv(txt);
}
export const col = (l: Linha, ...nomes: string[]) => { for (const n of nomes) { const k = Object.keys(l).find(x => tira(x) === tira(n)); if (k && l[k]) return l[k]; } return ""; };

/** nº da venda: "1296255 / NOME", "Venda 1139444" ou citado na descrição ("conf a venda 1285168") */
function vendaDe(l: Linha) {
  const t = col(l, "Título"), d = col(l, "Descrição");
  const m = t.match(/^\s*(\d{6,})/) || t.match(/venda\s*(\d{6,})/i) || d.match(/(?:venda|vd)\D{0,6}(1\d{6})/i) || (t + " " + d).match(/\b(1\d{6})\b/);
  return m ? m[1] : "";
}
function telefonesDe(l: Linha) {
  const d = col(l, "Descrição");
  return [col(l, "Telefone 1"), col(l, "Telefone 2"), ...(d.match(/\(?\d{2}\)?\s?9?[\s-]?\d{4}[\s-]?\d{4}/g) || [])];
}

function cruzar(mv: Linha[], ex: Linha[]): Res[] {
  const idx: Record<string, Linha[]> = {};
  mv.forEach(c => { const k = chave(col(c, "Celular", "Telefone", "Whatsapp")); if (k) (idx[k] = idx[k] || []).push(c); });
  const vistos = new Set<string>();
  return ex.map(t => {
    const tels = telefonesDe(t);
    const achados: Linha[] = []; tels.forEach(x => (idx[chave(x)] || []).forEach(c => { if (!achados.includes(c)) achados.push(c); }));
    // mais recente primeiro (último check / atualização)
    achados.sort((a, b) => (col(b, "Data de atualização") || "").localeCompare(col(a, "Data de atualização") || ""));
    const c = achados[0];
    const uc = c ? col(c, "Último Check") : "";
    return {
      venda: vendaDe(t), comprador: col(t, "Contato"), telefone: fmtTel(tels.find(x => so(x).length >= 8) || ""),
      visitado: c ? col(c, "Nome") : "", consultor: c ? col(c, "Contato de") || uc.split("|")[0].trim() : "",
      statusMv: c ? col(c, "Status") : "", visitaEm: c ? (uc.split("|")[2] || col(c, "Data de cadastro")).trim() : "",
      medidor: col(t, "Medidor"), situacao: col(t, "Situação"), resultado: c ? "ok" : "sem", outros: Math.max(0, achados.length - 1),
    } as Res;
  }).filter(r => { const k = r.venda || r.comprador; if (vistos.has(k)) return false; vistos.add(k); return true; });
}

const TRATATIVAS = ["", "Medidas oficiais conferidas", "Agendar medição", "Pedir medidas ao consultor", "Conferir com o vendedor", "Medida feita pelo medidor", "Outro"];

/** conferido = já recebeu tratativa */
const conferido = (m: any) => !!(m && m.tratativa);
type Conf = "nao" | "sim" | "todos";
function ChipsConf({ v, set, nNao, nSim }: { v: Conf; set: (x: Conf) => void; nNao: number; nSim: number }) {
  return (
    <div className="chips">
      <button className={"chip" + (v === "nao" ? " on" : "")} onClick={() => set("nao")}>🔎 Não conferidos<span className="n">{nNao}</span></button>
      <button className={"chip" + (v === "sim" ? " on" : "")} onClick={() => set("sim")}>✔️ Conferidos<span className="n">{nSim}</span></button>
      <button className={"chip" + (v === "todos" ? " on" : "")} onClick={() => set("todos")}>Todos<span className="n">{nNao + nSim}</span></button>
    </div>
  );
}

export default function Medidas({ aba = "cruzar" }: { aba?: string }) {
  if (aba === "resultados") return <Resultados />;
  if (aba === "cruzar") return <Cruzar />;
  if (aba === "callcenter") return <FilaCallcenter />;
  if (aba === "visitados") return <Visitados360 />;
  return <ListaMedidas aba={aba} />;
}

// ---------- clientes que o consultor visitou no ALIANÇA 360: tem medida no Exact? (cruza telefone, CPF e nome) ----------
/** mesmo cliente? primeiro nome igual e mais um nome em comum (ou um dos lados só tem um nome) */
const SEMN = new Set(["da", "de", "do", "das", "dos", "e"]);
const toksN = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s*[-–(].*$/, "").replace(/[^a-z ]/g, " ").split(/\s+/).filter(t => t.length > 1 && !SEMN.has(t));
export function mesmoNome(a: string, b: string) {
  const x = toksN(a), y = toksN(b); if (!x.length || !y.length) return false;
  if (x[0] !== y[0]) return false;
  if (x.length === 1 || y.length === 1) return true;
  return x.slice(1).some(t => y.slice(1).includes(t));
}
const COMO_MD: Record<string, string> = { venda: "🧾 nº da venda lançado no 360", tel: "📞 telefone", doc: "🪪 CPF", nome: "👤 nome" };

function Visitados360() {
  const { R, st, abrirDetalhe, setModal } = useApp() as any;
  const [q, setQ] = useState(""); const [f, setF] = useState<"todos" | "com" | "sem" | "validar" | "fotos">("todos");
  const nomeK = (s: string) => tira(String(s || "").replace(/\s*[-–(].*$/, ""));
  const idx = useMemo(() => {
    const tel: Record<string, any[]> = {}, nome: Record<string, any[]> = {}, doc: Record<string, any[]> = {}, ped: Record<string, any[]> = {};
    st.chamados.filter((c: any) => c.tipo === "medidas" || c.tipo === "checklist").forEach((c: any) => {
      if (c.pedido) (ped[String(c.pedido)] = ped[String(c.pedido)] || []).push(c);
      String(c.telefone || "").split(/[\/,;]/).forEach((t: string) => { const k = chave(t); if (k) (tel[k] = tel[k] || []).push(c); });
      const n = nomeK(c.cliente); if (n.length >= 8) (nome[n] = nome[n] || []).push(c);
      const d = so(c.clienteDoc || ""); if (d.length >= 11) (doc[d] = doc[d] || []).push(c);
    });
    return { tel, nome, doc, ped };
  }, [st.chamados]);
  const linhas = useMemo(() => visitados360(R, st).map((v: any) => {
    const m = new Map<string, { c: any; como: string }>();
    const add = (x: any, como: string) => { if (!m.has(x.id)) m.set(x.id, { c: x, como }); };
    // primeiro pela venda lançada no 360 (nº igual = mesma compra), depois CPF, telefone e nome
    itensVenda(v.venda).filter((i: any) => i.status !== "cancelada" && i.numero).forEach((i: any) => (idx.ped[String(i.numero)] || []).forEach((x: any) => add(x, "venda")));
    const d = so(v.clienteDoc || ""); if (d.length >= 11) (idx.doc[d] || []).forEach((x: any) => add(x, "doc"));
    String(v.telefone || "").split(/[\/,;]/).forEach((t: string) => (idx.tel[chave(t)] || []).forEach((x: any) => add(x, "tel")));
    (idx.nome[nomeK(v.cliente)] || []).forEach((x: any) => add(x, "nome"));
    const achados = Array.from(m.values()).map(a => ({ ...a, igual: a.como === "venda" || mesmoNome(v.cliente, a.c.cliente) }));
    const med = achados.filter(a => a.c.tipo === "medidas"), ck = achados.filter(a => a.c.tipo === "checklist");
    return { v, med, ck, achados, difere: achados.some(a => !a.igual), nImg: (v.anexos || []).filter((a: any) => a.tipo === "img").length };
  }).sort((a: any, b: any) => String(b.v.dataVisita || b.v.criadoEm).localeCompare(String(a.v.dataVisita || a.v.criadoEm))), [st.chamados, idx]);
  const busca = tira(q), dig = so(q);
  const vis = linhas.filter((l: any) => (f === "todos" || (f === "com" ? l.med.length > 0 : f === "sem" ? !l.achados.length : f === "validar" ? l.difere : l.nImg > 0))
    && (!q || tira(l.v.cliente + " " + l.achados.map((a: any) => a.c.cliente + " " + (a.c.pedido || "")).join(" ") + " " + R.nomeUser(l.v.consultorId)).includes(busca) || (dig.length >= 3 && (so(l.v.telefone).includes(dig) || l.achados.some((a: any) => so(a.c.pedido).includes(dig))))));
  const nCom = linhas.filter((l: any) => l.med.length).length, nSem = linhas.filter((l: any) => !l.achados.length).length, nVal = linhas.filter((l: any) => l.difere).length;
  const th: any = { textAlign: "left", padding: "8px 10px", fontSize: 12, color: "var(--ink-faint)", borderBottom: "1px solid var(--line)", position: "sticky", top: 0, background: "var(--card)" };
  const td: any = { padding: "8px 10px", verticalAlign: "top", borderBottom: "1px solid var(--line-soft)", fontSize: 13 };
  return (
    <section className="view active">
      <div className="view-head"><div><h2>📷 Visitados pelo consultor (360)</h2><p>À esquerda, o cliente que o consultor visitou no ALIANÇA 360; à direita, quem comprou (cliente da medida/checklist importado do Exact), cruzado pelo CPF, telefone ou nome. Quando o nome é diferente (ex.: a visita foi para a Dona Maria e a compra saiu no nome do Seu João), aparece “⚠️ validar”.</p></div></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0", flexWrap: "wrap" }}>
        <div className="chips" style={{ margin: 0 }}>{([["todos", "Todos (" + linhas.length + ")"], ["com", "Com medida no Exact (" + nCom + ")"], ["validar", "⚠️ Nome diferente — validar (" + nVal + ")"], ["sem", "Sem compra encontrada (" + nSem + ")"], ["fotos", "Com fotos"]] as any[]).map(([k, l]) => <button key={k} className={"chip" + (f === k ? " on" : "")} onClick={() => setF(k)}>{l}</button>)}</div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar nome, telefone, venda ou consultor" style={{ marginLeft: "auto", maxWidth: 300 }} />
      </div>
      {!vis.length ? <div className="card" style={{ padding: 20, textAlign: "center", color: "var(--ink-faint)" }}>Nenhum cliente aqui.</div> :
        <div className="card" style={{ padding: 0, overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
          <thead><tr><th style={th}>Visitado pelo consultor (360)</th><th style={th}>Quem comprou (Exact)</th><th style={th}>Validação</th></tr></thead>
          <tbody>{vis.slice(0, 300).map((l: any) => (
            <tr key={l.v.id} style={{ background: l.difere ? "rgba(214,150,40,.08)" : undefined }}>
              <td style={{ ...td, width: "38%" }}>
                <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(l.v.id); }}><b>{l.v.cliente}</b></a> <span className="hint">{l.v.id}</span>
                <div className="hint">{l.v.telefone || "sem telefone"}{l.v.clienteDoc ? " · CPF " + l.v.clienteDoc : ""}</div>
                <div className="hint">consultor {R.nomeUser(l.v.consultorId)}{l.v.dataVisita ? " · visita " + fmtDateTime(l.v.dataVisita) : ""}</div>
                <span className="pill" style={{ marginTop: 4, cursor: "pointer" }} onClick={() => setModal(<Galeria360 lista={[l.v]} titulo={l.v.cliente} />)}>📷 {l.nImg} foto(s) · ver</span>
              </td>
              <td style={{ ...td, width: "40%" }}>
                {!l.achados.length ? <span className="hint">nenhuma medida/checklist do Exact encontrada</span> :
                  l.achados.map((a: any) => <div key={a.c.id} style={{ marginBottom: 6 }}>
                    <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(a.c.id); }}><b>{a.c.cliente}</b></a>
                    <div className="hint">{a.c.tipo === "medidas" ? "📐 medida" : "✓ checklist"} · venda {a.c.pedido || "—"}{a.c.tipo === "medidas" && ETAPA_MEDIDA[R.etapaMedida(a.c)] ? " · " + ETAPA_MEDIDA[R.etapaMedida(a.c)] : ""}{a.c.telefone ? " · " + a.c.telefone : ""}</div>
                    <div className="hint">cruzou pelo {COMO_MD[a.como]}</div>
                    {a.c.tipo === "medidas" && (() => { const w = ondeMedida(R, st, a.c); return w.k ? <span className={"md-onde " + w.k} style={{ marginLeft: 0 }}>{w.txt}</span> : null; })()}
                  </div>)}
              </td>
              <td style={{ ...td, whiteSpace: "nowrap" }}>
                {!l.achados.length ? <span className="pill">sem compra</span> :
                  l.achados.map((a: any) => <div key={a.c.id} style={{ marginBottom: 6 }}>{a.igual ? <span className="pill" style={{ background: "var(--st-concluida)", color: "#fff" }}>✔ mesmo cliente</span> : <span className="pill" style={{ background: "var(--warn)", color: "#fff" }} title="O nome de quem comprou é diferente do cliente visitado — confira se é a mesma família/compra">⚠️ nome diferente · validar</span>}</div>)}
              </td>
            </tr>))}</tbody></table></div>}
      {vis.length > 300 && <div className="hint">Mostrando 300 de {vis.length}. Use a busca.</div>}
    </section>
  );
}

// ---------- solicitações que o call center abriu para o setor de Medidas (não são ordens de medida) ----------
function FilaCallcenter() {
  const { R, st, abrirDetalhe, recarregar, toast, setModal } = useApp() as any;
  const [f, setF] = useState<"abertas" | "finalizadas">("abertas");
  const todas = st.chamados.filter((c: any) => c.tipo === "solicitacao_medida" && R.podeVer(c));
  const abertas = todas.filter((c: any) => c.status !== "concluida"), fin = todas.filter((c: any) => c.status === "concluida");
  const lista = (f === "abertas" ? R.ordenar(abertas) : fin.slice().sort((a: any, b: any) => String(b.criadoEm).localeCompare(String(a.criadoEm))));
  const podeSup = R.ehSupMedidas() || R.ehGestao();
  // encaminhar sem precisar abrir o ticket: é o caminho de todo dia da fila
  const encaminhar = async (c: any) => {
    const obs = prompt("Encaminhar " + c.cliente + " para medir?\n\nVai nascer uma ordem de medida em \"Pendentes para medir\".\nRecado para quem vai medir (opcional):", "");
    if (obs === null) return;
    try { const id = await A.medidaSolicitacaoEncaminhar(c.id, obs.trim()); await recarregar(); toast("📐 Encaminhado para medir — ordem " + id); }
    catch (e: any) { toast(e.message); }
  };
  return (
    <section className="view active">
      <div className="view-head"><div><h2>📞 Fila do call center</h2><p>Solicitações de medida abertas pelo call center e pelos gerentes. Trate cada uma e finalize o ticket com a resposta — o call center vê. Só use “Encaminhar para medir” quando o cliente precisar de medição; se foi só uma tratativa, finalize direto.</p></div></div>
      <div className="subnav" style={{ marginBottom: 12 }}>
        <button className={f === "abertas" ? "on" : ""} onClick={() => setF("abertas")}>Em aberto ({abertas.length})</button>
        <button className={f === "finalizadas" ? "on" : ""} onClick={() => setF("finalizadas")}>Finalizadas ({fin.length})</button>
        {podeSup && <button style={{ marginLeft: "auto" }} onClick={() => setModal(<ModalCriarMedida />)}>➕ Criar medida</button>}
      </div>
      {!lista.length ? <div className="card" style={{ padding: 20, textAlign: "center", color: "var(--ink-faint)" }}>{f === "abertas" ? "Nenhuma solicitação do call center em aberto. 👍" : "Nenhuma finalizada ainda."}</div> :
        <div className="list">{lista.map((c: any) => {
          const ja = (c.tratativa || {}).ordemMedida;
          return <div key={c.id}>
            <Ticket c={c} resposta />
            {podeSup && !ja && c.status !== "concluida" && <div style={{ margin: "-6px 0 10px", paddingLeft: 12 }}>
              <button className="btn sm primary" onClick={() => encaminhar(c)}>📐 Encaminhar para medir</button>
              <span className="hint" style={{ marginLeft: 8 }}>vira uma ordem em “Pendentes para medir”</span>
            </div>}
            {ja && <div style={{ margin: "-6px 0 10px", paddingLeft: 12 }} className="hint">
              📐 já encaminhado — ordem <a href="#" onClick={e => { e.preventDefault(); abrirDetalhe(ja); }}><b>{ja}</b></a>
            </div>}
          </div>;
        })}</div>}
    </section>
  );
}

/**
 * Abrir uma ordem de medida NA MÃO, sem venda.
 *
 * O caso real: o cliente aparece na loja, ainda não comprou, e o gerente pede uma medição
 * especial. Antes isso só virava um chamado do call center que ficava parado na fila, sem
 * virar trabalho para ninguém.
 *
 * A medida nasce em "Pendentes para medir", igual às que vêm do Exact, e segue o caminho
 * normal. Fica marcada como origem "manual" para o relatório não misturar medida pedida na
 * loja com medida que veio de venda. Se o nº da venda informado já tiver ordem, o banco
 * recusa e diz qual é — é a mesma defesa contra duplicidade que usamos no resto.
 */
function ModalCriarMedida() {
  const { R, st, recarregar, toast, abrirDetalhe, setModal } = useApp() as any;
  const fechar = () => setModal(null);
  const [v, setV] = useState({ cliente: "", telefone: "", endereco: "", doc: "", pedido: "", motivo: "", quemPediu: "", urgente: false, medidor: "", data: "" });
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const s = (k: string) => (e: any) => setV(x => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  // quem pode receber: medidores e consultores externos, como no direcionamento normal
  const quemMede = (st.usuarios as any[]).filter(u => u.ativo && ((u.setores || []).includes("medidas") || (u.setores || []).includes("consultor_externo")))
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  const salvar = async () => {
    if (v.cliente.trim().length < 3) { setErro("Escreva o nome do cliente."); return; }
    if (!v.telefone.trim() && !v.endereco.trim()) { setErro("Informe o telefone ou o endereço — sem um dos dois não há como medir."); return; }
    setIndo(true); setErro("");
    try {
      const id = await A.medidaCriar({ ...v, cliente: v.cliente.trim(), medidor: v.medidor || null, data: v.data || null });
      await recarregar();
      toast("📐 Medida aberta — " + id + (v.medidor ? " · direcionada para " + R.nomeUser(v.medidor) : " · em Pendentes para medir"));
      fechar(); abrirDetalhe(id);
    } catch (e: any) { setErro(e.message); } finally { setIndo(false); }
  };

  return <Modal titulo="➕ Criar medida na mão" onFechar={fechar}>
    <div className="hint" style={{ marginBottom: 12 }}>
      Para o cliente que apareceu na loja e ainda não comprou, ou qualquer medição pedida fora da
      planilha do Exact. Cai em <b>Pendentes para medir</b> e segue igual às outras.
    </div>
    {erro && <div className="aviso-anexo" style={{ marginBottom: 10 }}>{erro}</div>}
    <div className="grid">
      <div className="field full"><label>Cliente *</label><input value={v.cliente} onChange={s("cliente")} placeholder="Nome de quem vai ser medido" autoFocus /></div>
      <div className="field"><label>Telefone</label><input value={v.telefone} onChange={s("telefone")} placeholder="(41) 99999-9999" /></div>
      <div className="field"><label>CPF/CNPJ <span className="hint">(opcional)</span></label><input value={v.doc} onChange={s("doc")} /></div>
      <div className="field full"><label>Endereço da medição</label><input value={v.endereco} onChange={s("endereco")} placeholder="Rua, nº, complemento, bairro, cidade" /></div>
      <div className="field"><label>Nº da venda <span className="hint">(se já existir)</span></label><input value={v.pedido} onChange={s("pedido")} placeholder="deixe vazio se ainda não vendeu" /></div>
      <div className="field"><label>Quem pediu</label><input value={v.quemPediu} onChange={s("quemPediu")} placeholder="Ex.: Adriel — gerente de loja" /></div>
      <div className="field full"><label>O que precisa ser medido</label><textarea value={v.motivo} onChange={s("motivo")} placeholder="Ex.: cozinha e dormitório do casal; cliente trouxe medidas da loja mas precisa conferir no local" /></div>
      <div className="field"><label>Direcionar já para <span className="hint">(opcional)</span></label>
        <select value={v.medidor} onChange={s("medidor")}><option value="">Deixar em Pendentes para medir</option>{quemMede.map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></div>
      <div className="field"><label>Data da medição <span className="hint">(se já for direcionar)</span></label><input type="date" value={v.data} onChange={s("data")} min={hojeISO()} disabled={!v.medidor} /></div>
      <div className="field full"><label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={v.urgente} onChange={s("urgente")} style={{ width: "auto" }} /> Marcar como urgente</label></div>
    </div>
    <div style={{ display: "flex", gap: 9, marginTop: 12 }}>
      <button className="btn primary" onClick={salvar} disabled={indo}>{indo ? "Abrindo…" : "Abrir a medida"}</button>
      <button className="btn" onClick={fechar} disabled={indo}>Cancelar</button>
    </div>
  </Modal>;
}

/**
 * Pedir nova medição de uma medida que JÁ FOI APROVADA.
 *
 * Quem usa: a Supervisão de Medidas. O projetista do checklist é quem costuma descobrir que
 * falta alguma coisa, mas não é ele que reabre — reabrir muda a agenda de um medidor, e isso
 * é de quem responde pela agenda.
 *
 * O que muda de fato: a medida sai de "aprovada" e volta para "aguardando medição" marcada
 * como urgente, e o checklist daquela venda PERDE o selo de medida aprovada — porque, de
 * fato, não há mais medida oficial de pé até alguém medir de novo.
 */
function ModalReabrir({ c, fechar }: { c: any; fechar: () => void }) {
  const { R, recarregar } = useApp() as any;
  const [motivo, setMotivo] = useState("");
  const [medidor, setMedidor] = useState<string>(c.medidorId || "");
  const [data, setData] = useState("");
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const atual = R.nomeUser(c.medidorId || "") || "sem medidor";

  const confirmar = async () => {
    if (motivo.trim().length < 10) { setErro("Explique o que falta — quem for medir precisa saber o que conferir."); return; }
    if (!medidor) { setErro("Escolha quem vai medir."); return; }
    setIndo(true); setErro("");
    try {
      const r = await A.medidaReabrir(c.id, motivo.trim(), medidor, data || null);
      await recarregar?.();
      alert("Nova medição solicitada para " + (r?.medidor || "o medidor") + "."
        + (r?.checklist ? "\n\nO checklist " + r.checklist + " ficou SEM medida aprovada até a nova medição." : ""));
      fechar();
    } catch (e: any) { setErro(e.message || "Não consegui reabrir"); }
    finally { setIndo(false); }
  };

  return <Modal titulo="🔁 Pedir nova medição" onFechar={fechar}>
    <div className="alerta" style={{ margin: "0 0 12px", background: "var(--warn-bg)", borderColor: "var(--warn)" }}>
      <b>O que isso faz:</b> tira esta medida de <b>aprovada</b> e manda de volta para <b>aguardando medição</b>, marcada como
      <b> urgente</b>. O medidor recebe aviso no celular com o que falta. E o checklist desta venda <b>deixa de ter medida
      aprovada</b> até a nova medição ser aprovada — o projetista vai ver isso na ficha dele.
      <div style={{ marginTop: 6 }}>Use quando o checklist achou que falta medida. Não serve para corrigir observação: para isso, edite a medida.</div>
    </div>

    <div className="field"><label>Cliente</label><div><b>{c.cliente}</b> · venda {c.pedido || "—"} · medida {c.id}</div></div>

    <div className="field"><label>O que falta medir? <span className="req-star">*</span></label>
      <textarea rows={3} value={motivo} onChange={e => setMotivo(e.target.value)}
        placeholder="Ex.: falta a medida do nicho do micro-ondas e a altura do forro na cozinha" />
      <div className="hint">É este texto que aparece para o medidor no aplicativo. Seja específico: ele vai medir só o que estiver escrito aqui.</div>
    </div>

    <div className="field"><label>Quem vai medir</label>
      {/* Consultor externo também mede, e a remedição é trabalho de medida como qualquer outro.
          Só os três do setor apareciam aqui, então remedição de cliente que um consultor mediu
          não tinha para quem voltar. Mesma lista de quem direciona a medição na ficha. */}
      {(() => { const { medidores, consultores } = R.quemMede();
        const fora = (u: any) => u.id !== c.medidorId;
        return (
          <select value={medidor} onChange={e => setMedidor(e.target.value)}>
            {c.medidorId && <option value={c.medidorId}>{atual} (quem mediu antes)</option>}
            <optgroup label="Medidores">{medidores.filter(fora).map((u: any) => <option key={u.id} value={u.id}>{u.nome}</option>)}</optgroup>
            <optgroup label="Consultores externos">{consultores.filter(fora).map((u: any) =>
              <option key={u.id} value={u.id}>{u.nome}{u.id === (c.tratativa?.medida?.consultorVisita) ? " (fez a visita)" : ""}</option>)}</optgroup>
          </select>
        ); })()}
      <div className="hint">Por padrão volta para quem mediu — ele conhece a casa. Troque se fizer sentido.</div>
    </div>

    <div className="field"><label>Data da nova medição (se já combinou)</label>
      <input type="datetime-local" value={data} onChange={e => setData(e.target.value)} />
      <div className="hint">Pode deixar em branco e combinar depois.</div>
    </div>

    {erro && <div className="alerta" style={{ background: "var(--danger-bg)", borderColor: "var(--danger)" }}>⚠️ {erro}</div>}

    <div className="row" style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
      <button className="btn primary" disabled={indo} onClick={confirmar}>{indo ? "Enviando…" : "🔁 Pedir nova medição"}</button>
      <button className="btn ghost" disabled={indo} onClick={fechar}>Cancelar</button>
    </div>
  </Modal>;
}

// ---------- listas da Supervisão de Medidas e "Medidas para fazer" (consultor / medidor) ----------
const ABAS_MD: Record<string, [string, string]> = {
  pendentes: ["Pendentes para medir", "Medidas a programar: direcione para um medidor (Cesar, Gilberto) ou para um consultor externo, com data e endereço."],
  agendadas: ["Aguardando medição", "Medições direcionadas, aguardando quem mede anexar as fotos/planta e finalizar."],
  analise: ["Aguardando análise", "Medidas feitas (medidores / consultores) e as que vieram do cruzamento com o Minha Visita. Aprove como medida oficial ou peça para refazer."],
  aprovados: ["Aprovados — medida oficial", "Medidas aprovadas: o checklist da venda mostra “medida oficial” e as fotos ficam disponíveis para o projetista."],
  obra: ["Em obra", "Clientes em obra: não permite a medida oficial. Volte para pendente quando a obra terminar."],
  cancelados: ["Cancelados", "Medições canceladas no quadro de Medição do Exact."],
  no360: ["Medidas do 360 para validar", "Medidas feitas no 360 (consultor antes da venda ou medição pós-venda no 360) que ainda não estão na Análise do Exact. Confira as fotos e aprove ou peça para refazer."],
  fora: ["Fora do Exact", "Medidas antigas do 360 que não têm mais cartão no quadro de Medição do Exact. Ficam só para consulta."],
  minhasfeitas: ["Medidas finalizadas", "Medidas que você já fez: aguardando análise da supervisão ou aprovadas. Cada medida paga R$ 40, sem comissão."],
  minhas: ["Medidas para fazer", "Solicitações de MEDIDA — não é visita de venda: paga R$ 40 por cliente, sem comissão. Depois de medir, anexe as fotos/planta e finalize."],
  busca: ["Buscar cliente", "Procura em TODAS as medidas, em qualquer etapa — por nome, CPF, nº da venda, telefone ou nº do chamado. A coluna Situação mostra em que etapa cada uma está."],
};
function ListaMedidas({ aba }: { aba: string }) {
  const { R, st, abrirDetalhe, executar: ex, recarregar, toast, setModal, irPara } = useApp() as any;
  // solicitações do call center ainda não encaminhadas: a fila que ficava esquecida
  const nSolic = st.chamados.filter((c: any) => c.tipo === "solicitacao_medida" && c.status !== "concluida"
    && !(c.tratativa || {}).ordemMedida && R.podeVer(c)).length;
  // aprovar direto da lista (quando a análise foi feita em outro sistema)
  const aprovar = (c: any) => { if (!confirm("Aprovar a medida de " + c.cliente + " (venda " + (c.pedido || "—") + ") como medida oficial?")) return; ex(() => A.medidaLiberar(c.id, "Aprovada pela lista"), "Medida aprovada — medida oficial"); };
  const [q0, setQ] = useState("");
  const q = useDeferredValue(q0);   // digita sem travar: a lista filtra logo depois
  const [mostrar, setMostrar] = useState(150);
  useEffect(() => { setMostrar(150); }, [aba, q]);
  // filtros da Supervisão: quem mede, data da medição e data do checklist
  const [fQuem, setFQuem] = useState(""); const [dDe, setDDe] = useState(""); const [dAte, setDAte] = useState(""); const [cDe, setCDe] = useState(""); const [cAte, setCAte] = useState("");
  // medida antes da venda (Pendentes / Medidas do 360), tipo e atraso (Aguardando medição), e as repetidas do 360
  const [antes, setAntes] = useState<"" | "comfoto" | "semfoto" | "sem">("");
  const [fSit, setFSit] = useState<"" | "confirmacao" | "pos" | "atrasadas" | "semlimite">("");
  // só as que têm observação esperando a Supervisão de Medidas liberar
  const [soObs, setSoObs] = useState(false);
  const [verRepetidas, setVerRepetidas] = useState(false);
  const [t, d] = ABAS_MD[aba] || ABAS_MD.pendentes;
  const eu = R.currentUserId;
  const ckPorVenda: Record<string, any> = {};
  st.chamados.filter((c: any) => c.tipo === "checklist" && c.status !== "concluida").forEach((c: any) => (ckPorVenda[c.pedido] = c));
  let lista = st.chamados.filter((c: any) => c.tipo === "medidas" && R.podeVer(c));
  lista = aba === "minhas" ? lista.filter((c: any) => c.medidorId === eu && ["agendada"].includes(R.etapaMedida(c)))
    : aba === "minhasfeitas" ? lista.filter((c: any) => c.medidorId === eu && ["realizada", "validar", "liberada"].includes(R.etapaMedida(c)))
    : aba === "busca" ? lista   // a busca varre todas as etapas
    : lista.filter((c: any) => grupoMedida(R.etapaMedida(c)) === aba);
  const [onde, setOnde] = useState<"" | "no360" | "visita" | "exact" | "fora">("");
  const contaOnde = aba === "aprovados" ? lista.reduce((acc: any, c: any) => { const k = ondeMedida(R, st, c).k; acc[k] = (acc[k] || 0) + 1; return acc; }, {}) : {};
  if (aba === "aprovados" && onde) lista = lista.filter((c: any) => ondeMedida(R, st, c).k === onde);
  // "Medidas do 360 para validar": a venda que já tem medida oficial aprovada não precisa ser validada de novo
  const temAntes = aba === "pendentes" || aba === "no360";
  const repetidas = aba === "no360" ? lista.filter((c: any) => jaAprovadaNaVenda(R, st, c)).length : 0;
  if (aba === "no360" && !verRepetidas) lista = lista.filter((c: any) => !jaAprovadaNaVenda(R, st, c));
  // filtro "medida antes da venda": quem o consultor já visitou antes de vender (com foto dá para aprovar na hora)
  const classeAntes = (c: any) => { const a = antesDaVenda(R, st, c); return a.fotos > 0 ? "comfoto" : a.visitado ? "semfoto" : "sem"; };
  const contaAntes = temAntes ? lista.reduce((acc: any, c: any) => { const k = classeAntes(c); acc[k] = (acc[k] || 0) + 1; return acc; }, {}) : {};
  if (temAntes && antes) lista = lista.filter((c: any) => classeAntes(c) === antes);
  // filtro da aba "Aguardando medição": tipo da medida e atraso
  const classeSit = (c: any) => { const pz = prazoMedida(st, c); return !pz ? "semlimite" : hojeISO() > pz.limite ? "atrasadas" : ""; };
  const contaSit = aba === "agendadas" ? lista.reduce((acc: any, c: any) => { const t2 = c.medidorId ? tipoMedida(c, st) : ""; if (t2) acc[t2] = (acc[t2] || 0) + 1; const s = classeSit(c); if (s) acc[s] = (acc[s] || 0) + 1; return acc; }, {}) : {};
  if (aba === "agendadas" && fSit) lista = lista.filter((c: any) => fSit === "confirmacao" || fSit === "pos" ? (c.medidorId ? tipoMedida(c, st) === fSit : false) : classeSit(c) === fSit);
  // mesmo cliente com mais de uma venda (acontece bastante): avisa na linha para não parecer trabalho repetido
  const porCliente: Record<string, { id: string; pedido: string }[]> = {};
  (st.chamados || []).forEach((x: any) => { if (x.tipo === "medidas" && x.cliente) (porCliente[tira(x.cliente)] = porCliente[tira(x.cliente)] || []).push({ id: x.id, pedido: String(x.pedido || "") }); });
  const irmas = (c: any) => (porCliente[tira(c.cliente)] || []).filter(x => x.id !== c.id && x.pedido && x.pedido !== String(c.pedido || ""));
  const busca = tira(q), dig = so(q);
  if (q) lista = lista.filter((c: any) => tira(c.cliente + " " + R.nomeUser(c.medidorId || "") + " " + (c.id || "")).includes(busca)
    || (dig.length >= 3 && (String(c.pedido).includes(dig) || so(c.telefone).includes(dig) || so(c.telefone2).includes(dig) || so(c.clienteDoc).includes(dig))));
  if (aba === "busca" && busca.length < 2 && dig.length < 3) lista = [];
  const [ckMeu, setCkMeu] = useState<Record<string, string>>({});
  useEffect(() => { if (aba === "minhas" || aba === "minhasfeitas") A.minhasMedidasChecklist().then(setCkMeu).catch(() => setCkMeu({})); }, [aba]);
  const diaCk = (c: any) => { const k = ckPorVenda[c.pedido]; return k && k.tratativa?.checklist?.etapa === "agendado" ? String(k.tratativa.checklist.agendadoPara || "").slice(0, 16) : String(ckMeu[c.pedido] || "").slice(0, 16); };
  // uma pessoa = uma opção: medidor ou consultor, tudo que é dela junto (pelo usuário; o nome em texto é casado com o usuário)
  const nk = (x: string) => tira(String(x || "").trim().split(/\s+/)[0]);
  const quemMede = (c: any) => { const m = c.tratativa?.medida || {};
    const id = c.medidorId || m.consultorVisita || m.realizadaPor;
    if (id && R.nomeUser(id) !== "—") return R.nomeUser(id);
    if (m.consultorNome) { const u = (st.usuarios || []).find((x: any) => x.ativo !== false && nk(x.nome) === nk(m.consultorNome)); return u ? u.nome : m.consultorNome; }
    return "Sem medidor"; };
  // data da medição: agendada → dia marcado; feita → quando foi medida; aprovada → quando foi aprovada; pendente → quando entrou
  const dataMed = (c: any) => { const m = c.tratativa?.medida || {}, e = R.etapaMedida(c);
    return String((e === "agendada" ? c.dataMedida : e === "liberada" ? (m.liberadaEm || m.realizadaEm || c.dataMedida) : ["realizada", "validar"].includes(e) ? (m.realizadaEm || c.dataMedida) : null) || c.criadoEm || "").slice(0, 10); };
  const opQuem = Array.from(new Set(lista.map(quemMede))).sort((a: any, b: any) => (a === "Sem medidor" ? 1 : 0) - (b === "Sem medidor" ? 1 : 0) || String(a).localeCompare(String(b), "pt-BR"));
  if (fQuem) lista = lista.filter((c: any) => quemMede(c) === fQuem);
  if (dDe || dAte) lista = lista.filter((c: any) => { const x = dataMed(c); return !!x && (!dDe || x >= dDe) && (!dAte || x <= dAte); });
  if (cDe || cAte) lista = lista.filter((c: any) => { const x = diaCk(c).slice(0, 10); return !!x && (!cDe || x >= cDe) && (!cAte || x <= cAte); });
  // a fila de observações: a liberar (decisão da Supervisão) e as liberadas que quem mede ainda não leu
  const nObsPend = lista.filter((c: any) => obsMedida(c).pendentes.length > 0).length;
  const nObsNaoLidas = lista.filter((c: any) => obsMedida(c).naoLidas.length > 0).length;
  if (soObs) lista = lista.filter((c: any) => obsMedida(c).pendentes.length > 0);
  const temFiltro = !!(fQuem || dDe || dAte || cDe || cAte || antes || fSit || soObs);
  // a medir: o checklist mais próximo (limite = 5 dias antes) vem primeiro; depois a data marcada da medição
  // sem checklist marcado: a venda mais antiga primeiro
  const ckOuExact = (c: any) => diaCk(c) || String(c.tratativa?.medida?.dataChecklistExact || "").slice(0, 16);
  const ord = (c: any) => { if (aba === "minhasfeitas") return "9"; const pz = prazoMedida(st, c);
    return pz ? "0" + pz.limite + String(c.dataMedida || "9") : ckOuExact(c) ? "0" + ckOuExact(c) + String(c.dataMedida || "9") : "1" + String(c.dataVenda || "9") + String(c.criadoEm || ""); };
  lista = lista.map((c: any) => [ord(c), c] as [string, any]).sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1]);
  const em3 = (iso: string) => { if (!iso) return false; const lim = new Date(); lim.setDate(lim.getDate() + 3); return iso.slice(0, 10) <= lim.toISOString().slice(0, 10); };
  // cobrar a medida: apita no celular de quem vai medir
  const cobrar = (c: any) => {
    const mm = (c.tratativa && c.tratativa.medida) || {};
    const quem = R.nomeUser(c.medidorId);
    const ja = mm.cobradaEm ? "\n\nJá foi cobrada em " + fmtDateTime(mm.cobradaEm) + (mm.cobradaPor ? " por " + mm.cobradaPor : "") + "." : "";
    const obs = prompt("Cobrar a medida de " + c.cliente + " com " + quem + "?" + ja + "\n\nRecado (opcional) — vai junto no aviso do celular:", "");
    if (obs === null) return;
    ex(() => A.medidaCobrar(c.id, obs.trim()), "⏰ Cobrança enviada para o celular de " + quem);
  };
  // colunas da lista: o cabeçalho e as linhas saem desta mesma lista, para nunca desalinhar
  const souEu = aba === "minhas" || aba === "minhasfeitas";
  const podeSup = R.ehSupMedidas();
  const [reabrir, setReabrir] = useState<any>(null);
  const rotData = aba === "agendadas" ? "Data da medição" : aba === "aprovados" ? "Aprovada em" : aba === "analise" || aba === "minhasfeitas" ? "Mediu em" : "Entrada";
  const cols: { k: string; t: string; w: string; dir?: boolean; cel: (c: any) => any }[] = [
    { k: "cli", t: "Cliente", w: "minmax(0,1.6fr)", cel: (c: any) => { const m = (c.tratativa && c.tratativa.medida) || {};
      const amb = [m.qtdAmbientes ? m.qtdAmbientes + (m.qtdAmbientes === 1 ? " ambiente" : " ambientes") : "", m.ambientes].filter(Boolean).join(" · ");
      return <>
        <div className="md-cli">{c.cliente} <Selo360 c={c} /></div>
        <span className="md-end" title={c.endereco || ""}>{c.endereco ? "📍 " + c.endereco : "sem endereço"}</span>
        {/* o que o vendedor escreveu na venda: quantos e quais ambientes serão medidos (vem do cartão do Exact) */}
        {(amb || m.obsVenda) && <span className="md-obs" title={[amb, m.obsVenda].filter(Boolean).join(" — ")}>🧩 {[amb, m.obsVenda].filter(Boolean).join(" — ")}</span>}
        {/* observação para quem vai medir: a liberar (a Supervisão decide) ou liberada e ainda não lida */}
        {(() => { const o = obsMedida(c); return <>
          {o.pendentes.length > 0 && <span className="md-obs" style={{ color: "#2F86CC", fontWeight: 800 }} title={o.pendentes.map((x: any) => x.texto).join(" · ")}>📝 {o.pendentes.length} observação(ões) a liberar</span>}
          {o.naoLidas.length > 0 && <span className="md-obs" style={{ color: "#b45309", fontWeight: 800 }} title={o.naoLidas.map((x: any) => x.texto).join(" · ")}>⚠️ observação não lida por quem mede</span>}</>; })()}</>; } },
    { k: "venda", t: "Venda", w: "84px", cel: (c: any) => { const out = irmas(c);
      return <>{c.pedido || <span className="md-vazio">—</span>}
        {out.length > 0 && <span className="md-obs" style={{ color: "#6a2f9e" }} title={"Este cliente tem outra(s) venda(s) com medida: " + out.map(x => x.pedido).join(", ") + " — são medidas diferentes, não é repetição"}>+{out.length} venda{out.length > 1 ? "s" : ""}</span>}</>; } },
    { k: "tipo", t: "Tipo da medida", w: "minmax(0,1.15fr)", cel: (c: any) => { const o = origemMedida(R, c); const m = (c.tratativa && c.tratativa.medida) || {};
      return <>
        {o.txt ? <span className={"md-tipo " + o.cls}>{o.txt}</span> : <span className="md-vazio">—</span>}
        {c.medidorId && <span onClick={e => e.stopPropagation()} style={{ display: "inline-flex", gap: 4, alignItems: "center", marginTop: 3, flexWrap: "wrap" }}>
          <SeloTipo tipo={tipoMedida(c, st)} />
          {(podeSup || R.ehGestao()) && <select value={m.tipoVisita || ""} title="Como aparece para o consultor/medidor (define se é comissão ou medida)" style={{ padding: "0 2px", fontSize: 11, width: "auto" }}
            onChange={async e => { try { await A.medidaTipoVisita(c.id, e.target.value as any); await recarregar(); toast("Tipo da medida atualizado"); } catch (x: any) { toast(x.message); } }}>
            <option value="">{!m.tipoVisita ? "automático" : "voltar ao automático"}</option><option value="confirmacao">🔵 Confirmação</option><option value="pos">🟣 Pós-venda</option></select>}</span>}
        {m.origem === "minha_visita" && <span className="md-end">Minha Visita · sem pagamento</span>}</>; } },
    ...(souEu ? [] : [{ k: "quem", t: "Quem mede", w: "minmax(0,.85fr)", cel: (c: any) => { const n = quemMede(c);
      if (n !== "Sem medidor") return n;
      // ainda sem medidor definido: mostra quem já visitou o cliente antes da venda (é para esse que a medida deve ir)
      const a = antesDaVenda(R, st, c);
      return a.nomes.length ? <>
        <span className="md-vazio">a definir</span>
        <span className="md-end" title={"Consultor que visitou este cliente antes da venda" + (a.em ? " em " + fmtDate(a.em.slice(0, 10)) : "") + " — a medida deve ir para ele"}>
          📷 visitou: <b style={{ color: "#6a2f9e" }}>{a.nomes.slice(0, 2).join(", ")}</b>{a.nomes.length > 2 ? " +" + (a.nomes.length - 2) : ""}</span></>
        : <span className="md-vazio">sem medidor</span>; } }]),
    { k: "data", t: rotData, w: "92px", cel: (c: any) => { const e = R.etapaMedida(c);
      if (e === "agendada") return c.dataMedida ? fmtDateTime(c.dataMedida) : <span className="md-vazio" title="Quem vai medir combina a data com o cliente">a combinar</span>;
      const x = dataMed(c); return x ? fmtDate(x) : <span className="md-vazio">—</span>; } },
    { k: "prazo", t: "Prazo / checklist", w: "minmax(0,1.1fr)", cel: (c: any) => { const e = R.etapaMedida(c); const dck = diaCk(c); const al = aba !== "aprovados" && dck && em3(dck);
      const m = (c.tratativa && c.tratativa.medida) || {};
      return <>
        {["agendada", "pendente"].includes(e) && (() => { const pz = prazoMedida(st, c); const atras = pz && hojeISO() > pz.limite;
          return <span onClick={ev => ev.stopPropagation()} style={{ display: "inline-flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
            <span className="pill" title={pz ? "Data limite: " + rotPrazo(pz) : "Sem data limite — vai pela data da venda"} style={{ fontWeight: 700, background: !pz ? undefined : atras ? "var(--danger)" : "#7c3aed", color: pz ? "#fff" : undefined }}>
              {pz ? (atras ? "⚠️ " : "📅 ") + "até " + fmtDate(pz.limite).slice(0, 5) + (pz.fonte === "360" ? " ✍️" : pz.fonte === "exact" ? " (Exact)" : " (ck)") : "sem limite"}</span>
            {podeSup && <DataLimite c={c} compacto />}</span>; })()}
        {dck ? <span className="md-end" style={al ? { color: "var(--critico)", fontWeight: 700 } : undefined}>{(al ? "⚠️ " : "") + "checklist " + fmtDateTime(dck)}</span> : null}
        {e === "em_obra" && m.previsaoObra ? <span className="md-end">previsão {String(m.previsaoObra).split("-").reverse().join("/")}</span> : null}</>; } },
    ...(souEu ? [] : [{ k: "onde", t: "Medidas", w: "minmax(0,1fr)", cel: (c: any) => { const w = ondeMedida(R, st, c); return w.k ? <span className={"md-onde " + w.k}>{w.txt}</span> : <span className="md-vazio">—</span>; } }]),
    { k: "sit", t: "Situação", w: "146px", dir: true, cel: (c: any) => <>
      <span className="pill">{ETAPA_MEDIDA[R.etapaMedida(c)] || ""}</span>
      {aba === "minhas" && <span className="pill" style={{ background: "var(--st-concluida)", color: "#fff" }}>R$ 40</span>}
      {(aba === "analise" || aba === "no360") && podeSup && <button className="btn primary sm" onClick={e => { e.stopPropagation(); aprovar(c); }}>✅ Aprovar</button>}
      {(aba === "pendentes" || aba === "agendadas") && podeSup && c.medidorId &&
        <button className="btn sm" title="Avisa no celular de quem vai medir que a medida está atrasada" onClick={e => { e.stopPropagation(); cobrar(c); }}>⏰ Cobrar</button>}
      {/* o checklist percebe que falta medida, mas quem reabre é quem responde pela agenda do medidor */}
      {aba === "aprovados" && podeSup &&
        <button className="btn sm" title="Pedir nova medição desta mesma venda: volta para aguardando medição, urgente" onClick={e => { e.stopPropagation(); setReabrir(c); }}>🔁 Nova medição</button>}
      {/* saiu das filas na limpeza da sincronização (sem cartão no Exact): volta para a etapa em que estava */}
      {R.etapaMedida(c) === "fora" && (podeSup || R.eGestao?.()) &&
        <button className="btn sm primary" title="Volta para a etapa em que estava (ex.: Pendentes para medir) e não sai mais sozinha" onClick={async e => {
          e.stopPropagation();
          if (!confirm("Reativar a medida " + c.id + " (" + c.cliente + ")? Ela volta para a fila em que estava.")) return;
          try { const et = await A.medidaReativar(c.id); toast("♻️ Medida reativada — " + (ETAPA_MEDIDA[et] || et)); recarregar(); } catch (x: any) { toast(x.message); }
        }}>♻️ Reativar</button>}
      {(() => { const j = jaMedidoAntes(R, st, c); return j ? <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 800, whiteSpace: "normal", lineHeight: 1.25 }}
        title={"Confira antes de mandar alguem medir: " + j.txt + (j.quem ? " (" + j.quem + ")" : "") + " — " + j.id}
        onClick={e => { e.stopPropagation(); abrirDetalhe(j.id); }}>⚠️ JÁ MEDIDO — confira</span> : null; })()}
      {R.etapaMedida(c) === "agendada" && (c.tratativa?.medida?.reabertura || c.urgente) &&
        <span className="pill" style={{ background: "var(--danger)", color: "#fff", fontWeight: 700 }} title={c.tratativa?.medida?.refazer || ""}>⚠️ MEDIR URGENTE</span>}</> },
  ];
  const gt = cols.map(x => x.w).join(" ");

  return (
    <section className="view active">
      <div className="view-head"><div><h2>📐 {t}</h2><p>{d}</p></div></div>
      {reabrir && <ModalReabrir c={reabrir} fechar={() => setReabrir(null)} />}
      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0", flexWrap: "wrap" }}>
        <span className="pill">{lista.length} cliente(s)</span>
        {aba === "aprovados" && <div className="chips" style={{ margin: 0 }}>{([["", "Todas"], ["no360", "📎 Medidas no 360"], ["visita", "📷 Visita do consultor"], ["exact", "📷 Fotos no Exact"], ["fora", "🗂 Sem foto em lugar nenhum"]] as [any, string][]).map(([k, l]) =>
          <button key={k} className={"chip" + (onde === k ? " on" : "")} onClick={() => setOnde(k)}>{l}{k ? " (" + (contaOnde[k] || 0) + ")" : ""}</button>)}</div>}
        {aba === "pendentes" && podeSup && <button className="btn sm primary" onClick={() => setModal(<ModalCriarMedida />)}>➕ Criar medida</button>}
        {aba === "pendentes" && podeSup && nSolic > 0 && <button className="btn sm" onClick={() => irPara("md_callcenter")}>📞 {nSolic} solicitação(ões) do call center a encaminhar</button>}
        {aba !== "minhas" && aba !== "minhasfeitas" && R.ehSupMedidas() && <ImportarExact />}
        <input value={q0} onChange={e => setQ(e.target.value)} placeholder="Buscar nome, venda, telefone ou quem mede" style={{ marginLeft: "auto", maxWidth: 320 }} />
      </div>
      {aba !== "minhas" && aba !== "minhasfeitas" && <div className="md-filtros" style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", margin: "0 0 12px" }}>
        <div className="field" style={{ margin: 0 }}><label>Quem mede</label><select value={fQuem} onChange={e => setFQuem(e.target.value)} style={{ minWidth: 190 }}><option value="">Todos</option>{opQuem.map((x: any) => <option key={x} value={x}>{x}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label>{aba === "agendadas" ? "Data da medição" : aba === "aprovados" ? "Data da aprovação" : aba === "analise" ? "Data em que mediu" : "Data de entrada"} — de</label><input type="date" value={dDe} onChange={e => setDDe(e.target.value)} /></div>
        <div className="field" style={{ margin: 0 }}><label>até</label><input type="date" value={dAte} onChange={e => setDAte(e.target.value)} /></div>
        <div className="field" style={{ margin: 0 }}><label>Data do checklist — de</label><input type="date" value={cDe} onChange={e => setCDe(e.target.value)} /></div>
        <div className="field" style={{ margin: 0 }}><label>até</label><input type="date" value={cAte} onChange={e => setCAte(e.target.value)} /></div>
        {temFiltro && <button className="btn sm" onClick={() => { setFQuem(""); setDDe(""); setDAte(""); setCDe(""); setCAte(""); setAntes(""); setFSit(""); setSoObs(false); }}>Limpar filtros</button>}
      </div>}
      {temAntes && <div className="md-chips">
        <span className="lbl">Medida antes da venda:</span>
        {([["", "Todas", (contaAntes.comfoto || 0) + (contaAntes.semfoto || 0) + (contaAntes.sem || 0)],
           ["comfoto", "📷 Visitado antes da venda · com foto", contaAntes.comfoto || 0],
           ["semfoto", "🔎 Visitado, sem foto", contaAntes.semfoto || 0],
           ["sem", "— Sem visita antes da venda", contaAntes.sem || 0]] as [any, string, number][]).map(([k, l, n]) =>
          <button key={k} className={"chip" + (antes === k ? " on" : "")} onClick={() => setAntes(k)}>{l} ({n})</button>)}
        <span className="hint">quem tem foto da visita dá para aprovar sem mandar medir de novo</span>
      </div>}
      {aba === "agendadas" && <div className="md-chips">
        <span className="lbl">Situação:</span>
        {([["", "Todas", lista.length], ["atrasadas", "⚠️ Passou do limite", contaSit.atrasadas || 0], ["semlimite", "📅 Sem data limite", contaSit.semlimite || 0],
           ["confirmacao", "🔵 Confirmação", contaSit.confirmacao || 0], ["pos", "🟣 Pós-venda", contaSit.pos || 0]] as [any, string, number][]).map(([k, l, n]) =>
          <button key={k} className={"chip" + (fSit === k ? " on" : "")} onClick={() => setFSit(k)}>{l}{k ? " (" + n + ")" : ""}</button>)}
      </div>}
      {aba === "no360" && repetidas > 0 && <div className="md-chips">
        <span className="hint">{repetidas} desta fila já {repetidas === 1 ? "tem" : "têm"} medida oficial aprovada na mesma venda{verRepetidas ? "" : " — escondidas"}.</span>
        <button className="chip" onClick={() => setVerRepetidas(!verRepetidas)}>{verRepetidas ? "Esconder as já aprovadas" : "Mostrar as já aprovadas"}</button>
      </div>}
      {(nObsPend > 0 || nObsNaoLidas > 0) && <div className="md-chips">
        <span className="lbl">Observação da medição:</span>
        {nObsPend > 0 && <button className={"chip" + (soObs ? " on" : "")} onClick={() => setSoObs(!soObs)}>📝 {nObsPend} a liberar para quem mede</button>}
        {nObsNaoLidas > 0 && <span className="hint">⚠️ {nObsNaoLidas} já liberada(s) e ainda não lida(s) por quem vai medir.</span>}
        <span className="hint">o recado escrito na venda (Exact) ou aqui dentro só chega a quem mede depois que a Supervisão de Medidas libera.</span>
      </div>}
      {!lista.length ? <div className="card" style={{ padding: 20, textAlign: "center", color: "var(--ink-faint)" }}>Nenhum cliente aqui.</div> :
        <div className="card md-tab" style={{ padding: 0 }}>
          <div className="md-h" style={{ gridTemplateColumns: gt }}>{cols.map(k => <div key={k.k} className={"md-cel" + (k.dir ? " dir" : "")}>{k.t}</div>)}</div>
          {lista.slice(0, mostrar).map((c: any) => {
            const dck = diaCk(c), alerta = aba !== "aprovados" && dck && em3(dck);
            // tem foto para conferir: da própria medida ou da visita do consultor antes da venda
            const temFoto = (aba === "analise" || aba === "no360") && ((c.anexos || []).some((x: any) => x.tipo === "img") || antesDaVenda(R, st, c).fotos > 0);
            return <div key={c.id} className={"md-r" + (alerta ? " alerta" : "") + (temFoto ? " comfoto" : "")} style={{ gridTemplateColumns: gt }}
              title={temFoto ? "Tem foto para conferir" : undefined} onClick={() => abrirDetalhe(c.id)}>
              {cols.map(k => <div key={k.k} className={"md-cel" + (k.dir ? " dir" : "")}><i className="md-lb">{k.t}</i>{k.cel(c)}</div>)}
            </div>;
          })}
          {lista.length > mostrar && <div style={{ padding: 12, textAlign: "center" }}><button className="btn ghost" onClick={e => { e.stopPropagation(); setMostrar(n => n + 300); }}>Mostrar mais ({lista.length - mostrar} restantes)</button></div>}
        </div>}
    </section>
  );
}

function Cruzar() {
  const { st, toast, recarregar } = useApp() as any;
  const [mvs, setMvs] = useState<Arq[]>([]);
  const [ex, setEx] = useState<Arq | null>(null);
  const [res, setRes] = useState<Res[] | null>(null);
  const [f, setF] = useState<"todos" | "ok" | "sem">("todos");
  const [fc, setFc] = useState<Conf>("nao");
  const [salvando, setSalvando] = useState(false);
  const inMv = useRef<HTMLInputElement>(null), inEx = useRef<HTMLInputElement>(null);
  const totalMv = mvs.reduce((a, b) => a + b.linhas.length, 0);

  async function addMv(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files)) {
      try {
        const l = await lerArquivo(file);
        if (!l.length || !Object.keys(l[0]).some(k => /celular|telefone/i.test(k))) { toast(file.name + ": não achei a coluna de celular — é a planilha do Minha Visita (customers)?"); continue; }
        setMvs(x => [...x, { nome: file.name, linhas: l }]); setRes(null);
      } catch (e: any) { toast(file.name + ": " + (e.message || "não consegui ler")); }
    }
    if (inMv.current) inMv.current.value = "";
  }
  async function addEx(file: File | undefined) {
    if (!file) return;
    try {
      const l = await lerArquivo(file);
      if (tipoPlanilha(l) === "exact") throw new Error("este é o relatório de vendas do Exact — para cruzar vendas use o menu 🔎 Encontrar vendas");
      if (!l.length || !("Título" in l[0] || "Contato" in l[0])) throw new Error("não reconheci — preciso das colunas Título e Contato (planilha Tickets do Exact)");
      setEx({ nome: file.name, linhas: l }); setRes(null);
    } catch (e: any) { toast(file.name + ": " + (e.message || "não consegui ler")); }
    if (inEx.current) inEx.current.value = "";
  }
  async function gravar() {
    if (!res) return;
    const l = res.filter(r => r.venda);
    if (!l.length) { toast("Nenhuma linha com nº de venda para gravar"); return; }
    setSalvando(true);
    try { const r = await A.medidasCruzSalvar(l); await recarregar(); toast(`Gravado: ${r.novos} nova(s) venda(s) · ${r.atualizados} atualizada(s) — já aparece no Checklist`); }
    catch (e: any) { toast(e.message); } finally { setSalvando(false); }
  }
  const salvoDe = (r: any) => (st.medidasCruz || {})[r.venda];
  const nConf = (res || []).filter(r => conferido(salvoDe(r))).length;
  const daSit = (res || []).filter(r => fc === "todos" || (fc === "sim") === conferido(salvoDe(r)));
  const lista = daSit.filter(r => f === "todos" || r.resultado === f);
  const nOk = daSit.filter(r => r.resultado === "ok").length, nSem = daSit.length - nOk;
  const caixa: React.CSSProperties = { flex: 1, minWidth: 280, border: "2px dashed var(--line)", borderRadius: 12, padding: 14, background: "var(--surface-2)" };

  return (
    <section className="view active">
      <div className="view-head"><div><h2>Cruzar Minha Visita × Exact</h2>
        <p>Anexe as planilhas do Minha Visita (customers — quantas precisar) e a do Exact (Tickets aguardando medição). O cruzamento é pelo telefone: comprador que foi visitado por consultor = <b>medidas oficiais ok</b>; sem visita = <b>sem medidas</b>.</p></div></div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", margin: "10px 0" }}>
        <div style={caixa}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>🏠 Minha Visita (customers) <span className="pill">{totalMv} clientes</span></div>
          {mvs.map((a, i) => <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, padding: "4px 0" }}>📄 <span style={{ flex: 1 }}>{a.nome}</span><span className="pill">{a.linhas.length}</span>
            <button className="btn ghost sm" style={{ color: "var(--danger)" }} onClick={() => { setMvs(x => x.filter((_, j) => j !== i)); setRes(null); }}>✕</button></div>)}
          <input ref={inMv} type="file" accept=".csv,.xlsx" multiple style={{ display: "none" }} onChange={e => addMv(e.target.files)} />
          <button className="btn sm" style={{ marginTop: 6 }} onClick={() => inMv.current?.click()}>＋ {mvs.length ? "Adicionar outra planilha" : "Adicionar planilha"}</button>
        </div>
        <div style={caixa}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>🧾 Exact (Tickets) {ex && <span className="pill">{ex.linhas.length} compradores</span>}</div>
          {ex ? <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>📄 <span style={{ flex: 1 }}>{ex.nome}</span>
            <button className="btn ghost sm" style={{ color: "var(--danger)" }} onClick={() => { setEx(null); setRes(null); }}>✕</button></div> : <div className="hint">Nenhuma planilha ainda.</div>}
          <input ref={inEx} type="file" accept=".xlsx,.csv" style={{ display: "none" }} onChange={e => addEx(e.target.files?.[0])} />
          <button className="btn sm" style={{ marginTop: 6 }} onClick={() => inEx.current?.click()}>{ex ? "Trocar planilha" : "＋ Adicionar planilha"}</button>
        </div>
        <div style={{ display: "flex", alignItems: "center" }}>
          <button className="btn primary" disabled={!mvs.length || !ex} onClick={() => { setRes(cruzar(mvs.flatMap(a => a.linhas), ex!.linhas)); setF("todos"); }}>🔀 Cruzar</button>
        </div>
      </div>

      {res && <>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "14px 0 8px" }}>
          <ChipsConf v={fc} set={setFc} nNao={res.length - nConf} nSim={nConf} />
          <div className="chips">
            <button className={"chip" + (f === "todos" ? " on" : "")} onClick={() => setF("todos")}>Todos<span className="n">{daSit.length}</span></button>
            <button className={"chip" + (f === "ok" ? " on" : "")} onClick={() => setF("ok")}>✅ Medidas oficiais ok<span className="n">{nOk}</span></button>
            <button className={"chip" + (f === "sem" ? " on" : "")} onClick={() => setF("sem")}>⚠️ Sem medidas<span className="n">{nSem}</span></button>
          </div>
          <button className="btn primary" style={{ marginLeft: "auto" }} disabled={salvando} onClick={gravar}>{salvando ? "Gravando…" : "💾 Gravar resultado (vai para o Checklist)"}</button>
        </div>
        <Tabela linhas={lista.map(r => ({ ...r, salvo: salvoDe(r) }))} />
      </>}
    </section>
  );
}

function Tabela({ linhas }: { linhas: any[] }) {
  const th: React.CSSProperties = { textAlign: "left", padding: "8px 8px", fontSize: 12, color: "var(--ink-soft)", borderBottom: "2px solid var(--line)", whiteSpace: "nowrap", position: "sticky", top: 0, background: "var(--surface)" };
  const td: React.CSSProperties = { padding: "7px 8px", fontSize: 13, borderBottom: "1px solid var(--line-soft)", verticalAlign: "top" };
  if (!linhas.length) return <div className="card" style={{ padding: 20, textAlign: "center", color: "var(--ink-faint)" }}>Nenhum cliente neste filtro.</div>;
  return (
    <div className="card" style={{ padding: 0, overflow: "auto", maxHeight: "70vh" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={th}>Cliente comprador (Exact)</th><th style={th}>Venda</th><th style={th}>Telefone</th><th style={th}>Cliente visitado (Minha Visita)</th><th style={th}>Consultor</th><th style={th}>Medidas</th><th style={th}>Tratativa</th></tr></thead>
        <tbody>{linhas.map((r, i) => (
          <tr key={r.venda || r.comprador + i}>
            <td style={td}><b>{r.comprador}</b>{r.medidor ? <div className="hint">medidor: {r.medidor}</div> : null}</td>
            <td style={td}>{r.venda || <span className="hint">sem nº</span>}</td>
            <td style={{ ...td, whiteSpace: "nowrap" }}>{r.telefone}</td>
            <td style={td}>{r.visitado || <span className="hint">—</span>}{r.statusMv ? <div className="hint">{r.statusMv}{r.visitaEm ? " · " + r.visitaEm : ""}</div> : null}{r.outros ? <div className="hint">+{r.outros} cadastro(s) com o mesmo telefone</div> : null}</td>
            <td style={td}>{r.consultor || <span className="hint">—</span>}</td>
            <td style={td}><SeloMedidas resultado={(r.salvo?.resultado) || r.resultado} /></td>
            <td style={{ ...td, minWidth: 230 }}>{r.venda ? (r.salvo ? <Tratar m={r.salvo} /> : <span className="hint">grave o resultado para registrar a tratativa</span>) : <span className="hint">sem nº de venda</span>}</td>
          </tr>))}</tbody>
      </table>
    </div>
  );
}

export function SeloMedidas({ resultado, peq }: { resultado?: string; peq?: boolean }) {
  if (!resultado) return null;
  const ok = resultado === "ok";
  return <span className="pill" style={{ background: ok ? "var(--st-concluida, #0f8a5f)" : "var(--danger)", color: "#fff", fontWeight: 700, fontSize: peq ? 11.5 : 12.5, whiteSpace: "nowrap" }}>{ok ? "📐 Medidas oficiais ok" : "📐 Sem medidas"}</span>;
}

function Tratar({ m }: { m: any }) {
  const { toast, recarregar } = useApp() as any;
  const [t, setT] = useState(m.tratativa || ""); const [o, setO] = useState(m.obs || ""); const [sal, setSal] = useState(false);
  const mudou = t !== (m.tratativa || "") || o !== (m.obs || "");
  async function salvar(res?: string) {
    setSal(true);
    try { await A.medidasCruzTratar(m.venda, t, o, res); await recarregar(); toast("Tratativa salva"); } catch (e: any) { toast(e.message); } finally { setSal(false); }
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <select value={t} onChange={e => setT(e.target.value)} style={{ padding: "4px 6px", fontSize: 12.5 }}>{TRATATIVAS.map(x => <option key={x} value={x}>{x || "— escolha —"}</option>)}</select>
      <input value={o} onChange={e => setO(e.target.value)} placeholder="observação" style={{ padding: "4px 6px", fontSize: 12.5 }} />
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {mudou && <button className="btn primary sm" disabled={sal} onClick={() => salvar()}>Salvar</button>}
        <button className="btn ghost sm" disabled={sal} title="Corrigir o resultado manualmente" onClick={() => salvar(m.resultado === "ok" ? "sem" : "ok")}>{m.resultado === "ok" ? "marcar sem medidas" : "marcar medidas ok"}</button>
      </div>
      {conferido(m) && <span className="pill" style={{ alignSelf: "flex-start", fontSize: 11 }}>✔️ Conferido</span>}
      {m.atualizadoPor && <span className="hint" style={{ fontSize: 11 }}>{m.atualizadoPor} · {fmtDateTime(m.atualizadoEm)}</span>}
    </div>
  );
}

function Resultados() {
  const { R, st } = useApp() as any;
  // abre no que BATEU (é o que importa). O "sem par" fica guardado, mas escondido — e o que tem visita no 360 vira uma fila à parte:
  // "sem par" só quer dizer que o comprador não estava na planilha do Minha Visita que foi subida, não que ele nunca foi visitado.
  const [f, setF] = useState<"todos" | "ok" | "sem" | "recup">("ok"); const [q, setQ] = useState(""); const [fc, setFc] = useState<Conf>("nao");
  const todos: any[] = useMemo(() => Object.values(st.medidasCruz || {}).sort((a: any, b: any) => String(b.cruzadoEm).localeCompare(String(a.cruzadoEm))), [st.medidasCruz]);
  const ck = new Set(st.chamados.filter((c: any) => c.tipo === "checklist").map((c: any) => c.pedido));
  const busca = tira(q), dig = so(q);
  const nConf = todos.filter(conferido).length;
  const daSit = todos.filter(m => fc === "todos" || (fc === "sim") === conferido(m));
  // "sem par" que na verdade TEM visita do consultor registrada no 360 (a planilha subida não cobria esse cliente)
  const visita360De = (m: any) => achar360(R, st, { id: "", telefone: m.telefone, cliente: m.comprador });
  const recuperavel = (m: any) => m.resultado === "sem" && visita360De(m).some((v: any) => (v.anexos || []).some((x: any) => x.tipo === "img"));
  const nRecup = daSit.filter(recuperavel).length;
  const lista = daSit.filter(m => (f === "todos" || (f === "recup" ? recuperavel(m) : m.resultado === f))
    && (!q || tira(m.comprador + m.visitado + m.consultor).includes(busca) || (dig.length >= 3 && (m.venda.includes(dig) || so(m.telefone).includes(dig)))));
  return (
    <section className="view active">
      <div className="view-head"><div><h2>Medidas oficiais</h2>
        <p>Resultado gravado dos cruzamentos, por nº de venda. É isso que aparece nos clientes do Checklist (📐 Medidas oficiais ok / 📐 Sem medidas).</p></div></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "10px 0" }}>
        <ChipsConf v={fc} set={setFc} nNao={todos.length - nConf} nSim={nConf} />
        <div className="chips">
          {([["ok", "✅ Medidas oficiais ok", daSit.filter(m => m.resultado === "ok").length], ["recup", "📷 Sem par, mas visitado no 360", nRecup], ["sem", "⚠️ Sem medidas", daSit.filter(m => m.resultado === "sem").length], ["todos", "Todos", daSit.length]] as [any, string, number][])
            .map(([k, l, n]) => <button key={k} className={"chip" + (f === k ? " on" : "")} onClick={() => setF(k)}>{l}<span className="n">{n}</span></button>)}
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar nome, venda, telefone ou consultor" style={{ marginLeft: "auto", maxWidth: 320 }} />
      </div>
      <div className="hint" style={{ marginBottom: 6 }}>{todos.filter(m => ck.has(m.venda)).length} dessas vendas estão no Checklist.
        {f === "sem" && <> · <b>Atenção:</b> “sem medidas” aqui só quer dizer que o comprador não estava na planilha do Minha Visita que foi subida — não que ele nunca foi visitado. Veja a fila <b>“sem par, mas visitado no 360”</b>.</>}</div>
      <Tabela linhas={lista.map(m => ({ ...m, salvo: m }))} />
    </section>
  );
}

/** situação da medida de uma venda (para o checklist): medida oficial aprovada, em análise, agendada, pendente ou em obra */
/** onde estão as medidas: anexadas no 360, nas fotos da visita do consultor, ou (aprovada sem anexo) no outro sistema */
const cachePorId = new WeakMap<any[], Map<string, any>>();
const porId = (ch: any[]) => { let m = cachePorId.get(ch); if (!m) { m = new Map(ch.map((x: any) => [x.id, x])); cachePorId.set(ch, m); } return m; };
export function ondeMedida(R: any, st: any, c: any): { k: "no360" | "visita" | "exact" | "fora" | ""; txt: string; n: number } {
  if (!c) return { k: "", txt: "", n: 0 };
  const n = (c.anexos || []).length;
  if (n) return { k: "no360", txt: "📎 Medidas no 360 (" + n + " anexo" + (n > 1 ? "s" : "") + ")", n };
  const m = c.tratativa?.medida || {};
  const vis = [m.visita360 && porId(st.chamados).get(m.visita360), ...achar360(R, st, c)].filter(Boolean);
  const nv = vis.reduce((s: number, v: any) => s + (v.anexos || []).length, 0);
  if (nv) return { k: "visita", txt: "📷 Fotos da visita do consultor (" + nv + ")", n: nv };
  // com a integração do Exact, a medição de lá traz as fotos: o sincronismo marca exactAnexos e as fotos
  // aparecem ao abrir a medida (não são copiadas para o 360 — vêm do Exact na hora)
  if (m.exactAnexos) return { k: "exact", txt: "📷 Fotos no Exact", n: 0 };
  if (R.etapaMedida(c) === "liberada") return { k: "fora", txt: "🗂 Sem foto no 360 nem no Exact", n: 0 };
  return { k: "", txt: "", n: 0 };
}
/** medida feita ANTES da venda: o consultor visitou o cliente antes de vender (as fotos ficam na visita, não na medida) */
export function antesDaVenda(R: any, st: any, c: any): { visitado: boolean; fotos: number; nomes: string[]; em: string } {
  const vis = achar360(R, st, c);
  // quem visitou: o consultor da visita (serve para mandar a medida para ele, que já conhece o cliente)
  const nomes: string[] = [];
  vis.forEach((v: any) => { const n = v.consultorId ? R.nomeUser(v.consultorId) : ""; if (n && n !== "—" && !nomes.includes(n)) nomes.push(n); });
  const em = vis.map((v: any) => String(v.dataVisita || v.criadoEm || "")).filter(Boolean).sort().reverse()[0] || "";
  return { visitado: vis.length > 0, fotos: vis.reduce((s: number, v: any) => s + (v.anexos || []).filter((x: any) => x.tipo === "img").length, 0), nomes, em };
}
/** ⚠️ Esta medição já foi feita antes — não mande ninguém de novo.
 *  Três redes, da mais forte para a mais fraca:
 *   1. a integração do Exact marcou que existe medida do 360 na MESMA venda (tratativa.medida.ja360)
 *   2. existe outra medida da mesma venda com origem do 360 (consultor, Minha Visita, pós-venda)
 *   3. o mesmo cliente já foi visitado por um consultor (telefone, CPF ou nome)
 *  As duas primeiras são pelo nº da VENDA — não erram. Endereço fica de fora de propósito. */
const cacheMedPed = new WeakMap<any[], Map<string, any[]>>();
const medidasPorPedido = (ch: any[]) => { let m = cacheMedPed.get(ch); if (!m) { m = new Map(); for (const x of ch) if (x.tipo === "medidas" && x.pedido) { const l = m.get(x.pedido); if (l) l.push(x); else m.set(x.pedido, [x]); } cacheMedPed.set(ch, m); } return m; };
export function jaMedidoAntes(R: any, st: any, c: any): { id: string; txt: string; quem: string } | null {
  if (!c || c.tipo !== "medidas") return null;
  if (!["pendente", "agendada"].includes(R.etapaMedida(c))) return null;
  const acha = (id: string) => porId(st.chamados).get(id);
  const m = c.tratativa?.medida || {};
  if (m.ja360 && acha(m.ja360)) return { id: m.ja360, txt: "já existe medida do 360 nesta venda", quem: "" };
  const irma = (c.pedido ? medidasPorPedido(st.chamados).get(c.pedido) || [] : []).find((o: any) => o.id !== c.id
    && ["consultor_360", "minha_visita", "360"].includes(String(o.tratativa?.medida?.origem || ""))
    && String(o.tratativa?.medida?.etapa || "") !== "cancelada");
  if (irma) return { id: irma.id, txt: "já existe medida do 360 nesta venda", quem: irma.medidorId ? R.nomeUser(irma.medidorId) : irma.tratativa?.medida?.consultorNome || "" };
  // NÃO cruza por endereço: em condomínio a mesma rua e o mesmo nº são casas/apartamentos
  // diferentes, e um aviso errado aqui faz a medida ser cancelada sem motivo. Só telefone,
  // CPF e nome (achar360), que é o mesmo cruzamento que o resto do sistema já usa.
  const vis = achar360(R, st, c).filter((v: any) => (v.anexos || []).some((a: any) => a.tipo === "img"));
  if (vis.length) { const v = vis[0]; return { id: v.id, txt: "o consultor já visitou e fotografou esta casa", quem: v.consultorId ? R.nomeUser(v.consultorId) : "" }; }
  return null;
}
/** a mesma venda já tem outra medida aprovada (medida oficial) — esta aqui virou trabalho repetido */
const cacheLib = new WeakMap<any[], Map<string, string[]>>();
export function jaAprovadaNaVenda(R: any, st: any, c: any): boolean {
  if (!c.pedido) return false;
  let m = cacheLib.get(st.chamados);
  if (!m) { m = new Map(); for (const o of st.chamados) if (o.tipo === "medidas" && o.pedido && R.etapaMedida(o) === "liberada") { const l = m.get(o.pedido); if (l) l.push(o.id); else m.set(o.pedido, [o.id]); } cacheLib.set(st.chamados, m); }
  return (m.get(c.pedido) || []).some(id => id !== c.id);
}
/** quem mediu: consultor (antes da venda), medidor (depois da venda), pós-venda ou aprovada fora do 360 */
export function origemMedida(R: any, c: any): { cls: string; txt: string; quem: string } {
  const m = c?.tratativa?.medida || {};
  if (/p[óo]s-?venda/i.test(c?.setor || "")) return { cls: "pv", txt: "🛠 PÓS-VENDA", quem: c.medidorId ? R.nomeUser(c.medidorId) : "" };
  if (c?.medidorId) return { cls: "med", txt: "📐 MEDIDOR · depois da venda", quem: R.nomeUser(c.medidorId) };
  if (m.etapa === "validar" || m.origem === "consultor_360" || m.origem === "minha_visita") return { cls: "cons", txt: "📷 CONSULTOR · antes da venda", quem: m.consultorNome || "" };
  if (m.origem === "outro_sistema") return { cls: "fora", txt: "🗂 OUTRO SISTEMA", quem: "" };
  return { cls: "", txt: "", quem: m.consultorNome || "" };
}
export function medidaDaVenda(st: any, pedido: string) {
  if (!pedido) return null;
  const l = medidasPorPedido(st.chamados).get(pedido) || [];
  return l.find((c: any) => c.tratativa?.medida?.etapa === "liberada") || l.find((c: any) => c.status !== "concluida") || l[0] || null;
}
export function SeloMedidaVenda({ pedido, peq, comLink }: { pedido: string; peq?: boolean; comLink?: boolean }) {
  const { st, R, abrirDetalhe } = useApp() as any;
  const m = medidaDaVenda(st, pedido);
  if (!m) { const x = (st.medidasCruz || {})[pedido]; return x ? <SeloMedidas peq={peq} resultado={x.resultado} /> : null; }
  const e = R.etapaMedida(m), md = m.tratativa?.medida || {};
  const [txt, cor] = e === "liberada" ? ["📐 Medida oficial aprovada", "var(--st-concluida, #0f8a5f)"] : e === "realizada" || e === "validar" ? ["📐 Medida em análise", "var(--primary)"]
    : e === "agendada" ? ["📐 Medição " + (m.dataMedida ? fmtDateTime(m.dataMedida) : "agendada") + (m.medidorId ? " · " + R.nomeUser(m.medidorId) : ""), "var(--warn)"]
    : e === "em_obra" ? ["🚧 Em obra — sem medida oficial", "var(--ink-soft)"] : ["📐 Medida pendente", "var(--danger)"];
  const quem = m.medidorId ? R.nomeUser(m.medidorId) : md.consultorNome || "";
  return <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
    <span className="pill" style={{ background: cor, color: "#fff", fontWeight: 700, fontSize: peq ? 11.5 : 12.5, whiteSpace: "nowrap" }}>{txt}</span>
    {!peq && ["liberada", "realizada", "validar"].includes(e) && quem ? <span className="hint">medido por {quem}</span> : null}
    {(() => { const o = origemMedida(R, m); return ["liberada", "realizada", "validar"].includes(e) && o.txt ? <span className={"md-tipo " + o.cls} style={{ marginLeft: 0 }}>{o.txt}{peq && o.quem ? " · " + o.quem : ""}</span> : null; })()}
    {(() => { const w = ondeMedida(R, st, m); return e === "liberada" && w.k ? <span className={"md-onde " + w.k}>{w.txt}</span> : null; })()}
    {comLink && <a href="#" onClick={ev => { ev.preventDefault(); ev.stopPropagation(); abrirDetalhe(m.id); }} style={{ fontSize: 12.5 }}>ver medida e fotos ({(m.anexos || []).length})</a>}
  </span>;
}

// ---------- importar as planilhas de tickets do Exact (Situação: PENDENTES · AGUARDANDO MEDIÇÃO · ANÁLISE · APROVADOS) ----------
const ROT_ETAPA: Record<string, string> = { pendente: "Pendentes para medir", agendada: "Aguardando medição", realizada: "Aguardando análise", liberada: "Aprovados" };
function ImportarExact() {
  const { setModal, toast } = useApp() as any;
  const ref = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  async function ler(files: FileList | null) {
    if (!files || !files.length) return;
    setLendo(true);
    try {
      let dados: any[] = [];
      for (const f of Array.from(files)) {
        const l = await lerXlsx(f);
        if (!l.length || !("Situação" in l[0]) || !("Título" in l[0])) throw new Error(f.name + ": não reconheci — preciso da planilha de tickets do Exact (colunas Título e Situação)");
        dados = dados.concat(l.map(linhaMedida));
      }
      const semEtapa = dados.filter(d => !d.etapa).length;
      const ok = dados.filter(d => d.etapa);
      if (!ok.length) throw new Error("Nenhuma linha com Situação PENDENTES, AGUARDANDO MEDIÇÃO, ANÁLISE ou APROVADOS");
      const prev = await A.medidasImportar(ok, false);
      setModal(<ModalImportarMedidas dados={ok} prev={prev} semEtapa={semEtapa} />);
    } catch (e: any) { toast(e.message || "Não foi possível ler a planilha"); }
    finally { setLendo(false); if (ref.current) ref.current.value = ""; }
  }
  return <>
    <input ref={ref} type="file" accept=".xlsx" multiple style={{ display: "none" }} onChange={e => ler(e.target.files)} />
    <button className="btn primary sm" disabled={lendo} onClick={() => ref.current?.click()}>{lendo ? "Lendo…" : "📥 Importar planilha do Exact"}</button>
  </>;
}
function ModalImportarMedidas({ dados, prev, semEtapa }: { dados: any[]; prev: any; semEtapa: number }) {
  const { setModal, toast, recarregar, R, st } = useApp() as any;
  // clientes da planilha que já tiveram visita de consultor no 360 (fotos prontas para o Exact)
  const com360 = dados.map(d => ({ d, v: achar360(R, st, { id: "", telefone: d.telefone, cliente: d.cliente }) })).filter(x => x.v.length);
  const nFotos360 = (x: any) => x.v.reduce((s: number, v: any) => s + (v.anexos || []).length, 0);
  const [sal, setSal] = useState(false); const [ver, setVer] = useState("");
  const fechar = () => setModal(null);
  const porEtapa: Record<string, number> = {}; dados.forEach(d => (porEtapa[d.etapa] = (porEtapa[d.etapa] || 0) + 1));
  async function ok() {
    setSal(true);
    try { const r = await A.medidasImportar(dados, true); await recarregar(); fechar(); toast(`${r.novos} medida(s) nova(s) · ${r.avancam} avançaram de etapa`); }
    catch (x: any) { toast(x.message); setSal(false); }
  }
  const L = ({ n, t, lista, id, cor }: any) => <>
    <div style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "6px 0", borderBottom: "1px solid var(--line-soft)" }}>
      <b style={{ fontSize: 20, minWidth: 48, textAlign: "right", color: cor }}>{n}</b><span style={{ flex: 1 }}>{t}</span>
      {n > 0 && lista && <button className="btn ghost sm" onClick={() => setVer(ver === id ? "" : id)}>{ver === id ? "esconder" : "ver"}</button>}
    </div>
    {ver === id && <ul style={{ maxHeight: 200, overflow: "auto", fontSize: 12.5, margin: "4px 0 8px", padding: "6px 8px 6px 26px", background: "var(--surface-2)", borderRadius: 8 }}>{lista.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
  </>;
  return (
    <Modal titulo="Importar medidas do Exact" onFechar={fechar}>
      <div className="hint" style={{ marginBottom: 6 }}>Na planilha: {Object.entries(porEtapa).map(([e, n]) => `${ROT_ETAPA[e]} ${n}`).join(" · ")}</div>
      {Object.entries(prev.listaNovos || {}).map(([e, l]: any) => <L key={e} id={"n" + e} n={l.length} t={<>novas em <b>{ROT_ETAPA[e]}</b></>} lista={l} cor="var(--st-concluida)" />)}
      {!prev.novos && <L n={0} t="medidas novas" />}
      <L id="a" n={prev.avancam} t="já estão no 360 e avançam de etapa" lista={prev.listaAvancam} cor="var(--primary)" />
      <L n={prev.iguais} t="já estão no 360 na mesma etapa (ou mais adiante, em obra ou aprovadas) — não mudam" />
      <L id="v360" n={com360.length} t={<>tiveram <b>visita do consultor no 360</b> (antes da venda) — as fotos aparecem na ficha para baixar e salvar no Exact</>} cor="#7a3fb0"
        lista={com360.map(x => `${x.d.cliente} · venda ${x.d.venda} — consultor ${x.v.map((v: any) => R.nomeUser(v.consultorId)).join(", ")} · ${nFotos360(x)} arquivo(s)`)} />
      {prev.semVenda > 0 && <div className="hint" style={{ marginTop: 6, color: "var(--warn)" }}>{prev.semVenda} linha(s) sem nº de venda (no Título nem na Descrição) — ignoradas.</div>}
      {semEtapa > 0 && <div className="hint" style={{ marginTop: 4 }}>{semEtapa} linha(s) com outra Situação — ignoradas.</div>}
      {(prev.medidorDesconhecido || []).length > 0 && <div className="hint" style={{ marginTop: 4, color: "var(--warn)" }}>Medidor não encontrado no 360 (fica só o nome do Exact): <b>{prev.medidorDesconhecido.join(", ")}</b></div>}
      <div className="hint" style={{ marginTop: 8 }}>Medidas já feitas fora do 360 (análise / aprovados) entram sem o pagamento de R$ 40 no 360. Aprovados ficam como medida oficial no checklist da venda.</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn primary" disabled={sal || (!prev.novos && !prev.avancam)} onClick={ok}>{sal ? "Importando…" : "OK, importar"}</button>
      </div>
    </Modal>
  );
}
