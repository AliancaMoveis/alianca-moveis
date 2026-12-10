// ⚡ PÓS-VENDA RÁPIDO — Checklist Linha Pronta (novo setor, 07/12/2026).
//
// Todo dia entram sozinhas as vendas da loja do dia anterior que NÃO têm ticket de checklist (= linha pronta).
// O setor fala com o cliente, passa as informações certas (prazo do fornecedor, entrega e montagem separadas,
// entrega sem horário, até 5 dias para agendar o montador, SAC como canal oficial) e confere os dados.
// O que estava errado na venda vira "divergência" com a solução dada na hora — e entra nos números por item e
// por vendedor. A ficha mostra todo o histórico do cliente: chamados do call center, outras vendas, checklist e
// montagem. O resumo do que foi falado aparece também na ficha do chamado do call center (comp/PvrResumo).
//
// Canal WhatsApp: será um número próprio na Kommo (o 4º, só do pós-venda). Enquanto não existir, a tela dá a
// mensagem pronta para copiar e registrar como enviada.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtDate, fmtDateTime, fmtMoeda, hojeISO, isoLocal } from "../lib/regras";
import { BarRow, Kpi } from "./Dashboard";
import SituacaoMontagem from "../comp/SituacaoMontagem";
import FotoTatico from "../comp/FotoTatico";

const ETAPA: Record<string, { l: string; cor: string }> = {
  a_contatar: { l: "a contatar", cor: "#2b5aa8" },
  tentando: { l: "tentando contato", cor: "#b45309" },
  aguardando: { l: "mensagem enviada · aguardando", cor: "#7a5bb5" },
  concluido: { l: "concluído", cor: "#1f9c7a" },
  sem_contato: { l: "sem contato", cor: "#b91c1c" },
  fora: { l: "fora da fila", cor: "#6b7280" },
};
const CK_STATUS: Record<string, string> = { CHECKLIST_CANCELLED: "checklist cancelado", CHECKLIST_NO_SHOW: "não compareceu", CHECKLIST_WAITING_MEASURING: "aguardando medição",
  CHECKLIST_FINISHED: "checklist finalizado", CHECKLIST_WAITING_CHECKLIST: "aguardando checklist", CHECKLIST_WAITING_SCHEDULE: "aguardando agendamento" };
const diasAtras = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return isoLocal(d); };
const ontem = () => diasAtras(1);
const primeiro = (s: string) => { const p = String(s || "").trim().split(/\s+/)[0] || ""; return p.charAt(0) + p.slice(1).toLowerCase(); };
const Etapa = ({ e }: { e: string }) => { const x = ETAPA[e] || { l: e, cor: "#6b7280" }; return <span className="pill" style={{ background: x.cor + "1f", color: x.cor, border: "1px solid " + x.cor + "55", fontWeight: 700 }}>{x.l}</span>; };

export function mensagemPosVenda(v: any, sac: string) {
  const nome = primeiro(v?.cliente);
  return `Olá${nome ? ", " + nome : ""}! Aqui é do Pós-venda da Aliança Móveis. Obrigado pela sua compra (pedido ${v?.numero}).\n\n`
    + `Para você acompanhar tudo sem surpresa:\n`
    + `• Prazo de entrega: os produtos de linha pronta dependem do prazo do fornecedor. Assim que o seu pedido chegar ao nosso depósito, entramos em contato para agendar a entrega.\n`
    + `• A entrega e a montagem são feitas em dias diferentes.\n`
    + `• A entrega não tem horário marcado — é importante ter um maior de idade no endereço no dia.\n`
    + `• Depois da entrega, temos até 5 dias para agendar o montador.\n`
    + `• Se alguma peça vier avariada, a loja precisa de até 45 dias após a montagem para a reposição com a fábrica.\n`
    + `• Nosso canal oficial de atendimento é o SAC: ${sac || "(41) 3316-9080"}.\n\n`
    + `Vamos te mandar a foto, a descrição, as medidas e a cor de cada produto para você confirmar — e conferir se vai caber no seu espaço. Pode ser?`;
}

export default function PosVendaRapido({ aba }: { aba: string }) {
  const [abrir, setAbrir] = useState<string[] | null>(null);
  if (aba === "numeros") return <Numeros />;
  if (aba === "roteiro") return <Roteiro />;
  if (abrir) return <Ficha numeros={abrir} voltar={() => setAbrir(null)} />;
  return <Fila concluidos={aba === "concluidos"} abrir={setAbrir} />;
}

/* ══════════════════════════════════════ FILA */
function Fila({ concluidos, abrir }: { concluidos: boolean; abrir: (n: string[]) => void }) {
  const { toast } = useApp() as any;
  const [de, setDe] = useState(concluidos ? diasAtras(7) : ontem());
  const [ate, setAte] = useState(concluidos ? hojeISO() : ontem());
  const [filtro, setFiltro] = useState(concluidos ? "concluido" : "abertos");
  const [q, setQ] = useState("");
  const [vend, setVend] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);
  const [sinc, setSinc] = useState(false);
  const etapas = filtro === "abertos" ? ["a_contatar", "tentando", "aguardando"] : filtro === "todos" ? null : [filtro];
  async function carregar() {
    setLista(null);
    try { setLista(await A.pvrLista(de, ate, etapas)); } catch (e: any) { toast(e.message); setLista([]); }
  }
  useEffect(() => { carregar(); }, [de, ate, filtro]);
  async function sincronizar() {
    setSinc(true);
    try { const r = await A.pvrSincronizar(); toast(`Fila atualizada: ${r.novos} venda(s) nova(s)${r.fora ? `, ${r.fora} saiu(íram) (projetado/cancelada)` : ""}.`); await carregar(); }
    catch (e: any) { toast(e.message); } finally { setSinc(false); }
  }
  const vendedores = useMemo(() => [...new Set((lista || []).map(x => x.vendedor || "—"))].sort(), [lista]);
  const t = q.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), dig = q.replace(/\D/g, "");
  const vis = (lista || []).filter(x => (!vend || (x.vendedor || "—") === vend) && (!t ||
    String(x.cliente || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(t) || x.numero === q.trim() ||
    (dig.length >= 4 && (String(x.doc || "").includes(dig) || String(x.telefone || "").replace(/\D/g, "").includes(dig)))));
  const per = (a: string, b: string) => { setDe(a); setAte(b); };
  // o mesmo cliente (CPF) com mais de uma venda vira UMA linha e UMA ficha — o contato é um só
  const grupos = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const x of vis) { const k = x.doc || "v" + x.numero; m.set(k, [...(m.get(k) || []), x]); }
    return [...m.values()].map(l => l.sort((a, b) => String(a.incluida_em).localeCompare(String(b.incluida_em))));
  }, [vis]);

  return (
    <section className="view active">
      <div className="view-head"><div><h2>{concluidos ? "✅ Pós-venda rápido · concluídos" : "⚡ Pós-venda rápido · vendas a contatar"}</h2>
        <p>Vendas da loja sem checklist de projetado (linha pronta). O objetivo é corrigir na hora a informação passada na venda — prazo, entrega, montagem e o canal do SAC — antes de o cliente precisar ligar.</p></div>
        <button className="btn ghost sm" disabled={sinc} onClick={sincronizar}>{sinc ? "Buscando…" : "↻ Buscar vendas novas"}</button></div>

      <div className="card" style={{ padding: "10px 14px", marginBottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 12.5 }}>Vendidos em</b>
        <button className={"btn sm" + (de === ontem() && ate === ontem() ? " primary" : "")} onClick={() => per(ontem(), ontem())}>Ontem</button>
        <button className={"btn sm" + (de === hojeISO() && ate === hojeISO() ? " primary" : "")} onClick={() => per(hojeISO(), hojeISO())}>Hoje</button>
        <button className="btn sm" onClick={() => per(diasAtras(7), hojeISO())}>7 dias</button>
        <button className="btn sm" onClick={() => per(diasAtras(30), hojeISO())}>30 dias</button>
        <input type="date" value={de} max={ate} onChange={e => e.target.value && setDe(e.target.value)} style={{ maxWidth: 150 }} />
        <span>até</span>
        <input type="date" value={ate} min={de} onChange={e => e.target.value && setAte(e.target.value)} style={{ maxWidth: 150 }} />
        <div className="chips" style={{ margin: "0 0 0 8px" }}>
          {(concluidos ? [["concluido", "Concluídos"], ["sem_contato", "Sem contato"], ["fora", "Fora da fila"]] : [["abertos", "Em aberto"], ["a_contatar", "A contatar"], ["tentando", "Tentando"], ["aguardando", "Aguardando cliente"], ["todos", "Todos"]])
            .map(([k, l]) => <button key={k} className={"chip" + (filtro === k ? " on" : "")} onClick={() => setFiltro(k)}>{l}</button>)}
        </div>
      </div>
      <div className="card" style={{ padding: "10px 14px", marginBottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input placeholder="🔎 Cliente, nº da venda, CPF ou telefone" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
        <select value={vend} onChange={e => setVend(e.target.value)} style={{ maxWidth: 260 }}><option value="">Todos os vendedores</option>{vendedores.map(v => <option key={v} value={v}>{v}</option>)}</select>
        <span className="hint" style={{ margin: 0 }}>{lista ? `${grupos.length} cliente(s) · ${vis.length} venda(s)` : ""}</span>
      </div>

      {lista === null ? <div className="hint">Carregando…</div> : !vis.length ? <div className="card hint" style={{ padding: 16 }}>
        Nenhuma venda nesse filtro. As vendas entram sozinhas a cada hora (relatório de vendas do Exact); use "Buscar vendas novas" para puxar agora.</div> :
        <div className="card" style={{ padding: "6px 10px", overflowX: "auto" }}>
          <table className="ng-tab"><thead><tr><th>Cliente</th><th>Venda</th><th>Vendido em</th><th>Vendedor</th><th>Situação</th><th>Histórico</th><th>Checklist</th><th>Etapa</th></tr></thead>
            <tbody>{grupos.map(g => { const x = g[0]; return <tr key={x.numero} style={{ cursor: "pointer" }} onClick={() => abrir(g.map(y => y.numero))}>
              <td><b>{x.cliente}</b><div className="hint" style={{ margin: 0 }}>{x.telefone || "sem telefone"}</div></td>
              <td>{g.map(y => y.numero).join(" + ")}{g.length > 1 && <div><span className="pill" style={{ background: "#2b5aa81a", color: "#2b5aa8", fontWeight: 700 }}>{g.length} vendas do mesmo cliente</span></div>}</td>
              <td>{fmtDateTime(x.incluida_em)}</td>
              <td>{[...new Set(g.map(y => y.vendedor || "—"))].join(" · ")}</td>
              <td><span className="hint" style={{ margin: 0 }}>{x.situacao}</span></td>
              <td>{x.chamados > 0 && <span className="pill" style={{ background: "#fde8e8", color: "#b91c1c", fontWeight: 700 }} title="Solicitações no call center (mesma venda ou mesmo CPF)">☎ {x.chamados}</span>}
                {x.outras_vendas > 0 && <span className="pill" style={{ marginLeft: 4 }} title="Outras vendas no mesmo CPF">🛒 +{x.outras_vendas}</span>}</td>
              <td>{x.respondidos > 0 ? `${x.respondidos} itens` : "—"}{x.divergencias > 0 && <b style={{ color: "#b91c1c" }}> · {x.divergencias} erro(s)</b>}</td>
              <td><Etapa e={x.etapa} />{x.tentativas > 0 && <div className="hint" style={{ margin: 0 }}>{x.tentativas} tentativa(s)</div>}
                {x.etapa === "fora" && x.fora_motivo && <div className="hint" style={{ margin: 0 }}>{x.fora_motivo}</div>}</td>
            </tr>; })}</tbody></table></div>}
    </section>
  );
}

/* ══════════════════════════════════════ FICHA (roteiro + histórico do cliente) */
function Ficha({ numeros, voltar }: { numeros: string[]; voltar: () => void }) {
  const numero = numeros[0]; // a primeira venda do cliente guia a ficha; checklist e contato valem para todas
  const { R, toast, abrirDetalhe } = useApp() as any;
  const [f, setF] = useState<any>(null);
  const [resp, setResp] = useState<Record<string, any>>({});
  const [prazo, setPrazo] = useState("");
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgAberta, setMsgAberta] = useState(false);
  const [foraMotivo, setForaMotivo] = useState<string | null>(null);
  const [prods, setProds] = useState<any[]>([]);
  const [fichas, setFichas] = useState<Record<string, any>>({});
  const prodsCarregados = useRef("");
  const [outras, setOutras] = useState<any[]>([]); // as outras vendas do mesmo cliente abertas juntas
  /** grava os produtos de cada venda no lugar certo (cada produto sabe de qual venda veio) */
  const salvarProdutos = (lista: any[]) => Promise.all(numeros.map(n => A.pvrProdutosSalvar(n, lista.filter(p => (p.venda || numero) === n).map(({ venda: _v, ...r }) => r))));
  // produto incluído/removido/validado já fica gravado (não depende de clicar em Salvar)
  useEffect(() => {
    const j = JSON.stringify(prods);
    if (!f || j === prodsCarregados.current) return;
    const h = setTimeout(() => { salvarProdutos(prods).then(() => { prodsCarregados.current = j; }).catch((e: any) => toast("Produtos não salvos: " + e.message)); }, 700);
    return () => clearTimeout(h);
  }, [prods]);
  async function carregar() {
    try {
      const ds = await Promise.all(numeros.map(n => A.pvrFicha(n)));
      const d = ds[0]; const comResp = ds.find(x => Object.keys(x.venda.respostas || {}).length) || d;
      setF(d); setOutras(ds.slice(1).map(x => x.venda));
      setResp(comResp.venda.respostas || {}); setPrazo(comResp.venda.prazo_prometido || ""); setObs(ds.map(x => x.venda.obs).find(Boolean) || "");
      const pl = ds.flatMap(x => (Array.isArray(x.venda.produtos) ? x.venda.produtos : []).map((p: any) => ({ ...p, venda: x.venda.numero })));
      prodsCarregados.current = JSON.stringify(pl); setProds(pl);
      Promise.all(numeros.map(n => A.pvrFichaProdutos(n).catch(() => ({})))).then(ms => setFichas(Object.assign({}, ...ms))).catch(() => null);
    }
    catch (e: any) { toast(e.message); voltar(); }
  }
  useEffect(() => { carregar(); }, [numeros.join(",")]);
  if (!f) return <section className="view active"><div className="hint">Carregando a ficha…</div></section>;
  const v = f.venda; const roteiro: any[] = Array.isArray(f.roteiro) ? f.roteiro : [];
  const fechado = v.etapa === "concluido" || v.etapa === "fora";
  const pend = roteiro.filter(i => !resp[i.id]?.r).length;
  const divs = roteiro.filter(i => resp[i.id]?.r === "div");
  const semSolucao = divs.filter(i => !String(resp[i.id]?.solucao || "").trim()).length
    + prods.filter(p => Object.values(p.v || {}).includes("div") && !String(p.solucao || "").trim()).length;
  const prodPend = prods.filter(p => !ehProjetado(p.nome) && !["foto", "descricao", "medida", "cor"].every(k => (p.v || {})[k])).length;
  const fala = (s: string) => String(s || "").replace("{endereco}", v.endereco || "(sem endereço no relatório)").replace("{telefone}", v.telefone || "(sem telefone)");
  const marcar = (id: string, r: string) => setResp(p => ({ ...p, [id]: { ...(p[id] || {}), r: p[id]?.r === r ? undefined : r } }));
  const campo = (id: string, k: string, val: any) => setResp(p => ({ ...p, [id]: { ...(p[id] || {}), [k]: val } }));
  async function salvar(concluir: boolean) {
    setBusy(true);
    try { await salvarProdutos(prods); for (const n of numeros) await A.pvrSalvar(n, resp, prazo, obs, concluir); toast(concluir ? "Pós-venda concluído." : "Salvo."); if (concluir) voltar(); else carregar(); }
    catch (e: any) { toast(e.message); } finally { setBusy(false); }
  }
  async function etapa(tipo: "sem_resposta" | "whats_manual" | "fora" | "reabrir", o = "") {
    setBusy(true);
    try { if (prods.length) await salvarProdutos(prods);
      for (const n of numeros) { if (Object.keys(resp).length || prazo || obs) await A.pvrSalvar(n, resp, prazo, obs, false); await A.pvrTentativa(n, tipo, o); } toast("Registrado."); if (tipo === "sem_resposta" || tipo === "fora") voltar(); else carregar(); }
    catch (e: any) { toast(e.message); } finally { setBusy(false); }
  }
  const msg = mensagemPosVenda(v, f.sac);
  const copiar = async () => { try { await navigator.clipboard.writeText(msg); toast("Mensagem copiada."); } catch { toast("Não consegui copiar — selecione o texto."); } };
  const chMesma = f.chamados.filter((c: any) => c.mesma_venda), chOutras = f.chamados.filter((c: any) => !c.mesma_venda);

  return (
    <section className="view active">
      <div className="view-head"><div><h2>⚡ {v.cliente}</h2>
        <p>Venda <b>{v.numero}</b> · {fmtDateTime(v.incluida_em)} · vendedor <b>{v.vendedor || "—"}</b> · {v.situacao}{R.ehGestao() && v.valor ? " · " + fmtMoeda(v.valor) : ""}
          {outras.map(o => <span key={o.numero}><br />+ venda <b>{o.numero}</b> · {fmtDateTime(o.incluida_em)} · vendedor <b>{o.vendedor || "—"}</b> · {o.situacao}{R.ehGestao() && o.valor ? " · " + fmtMoeda(o.valor) : ""}</span>)}
          {outras.length > 0 && <><br /><span className="pill" style={{ background: "#2b5aa81a", color: "#2b5aa8", fontWeight: 700 }}>{numeros.length} vendas do mesmo cliente — um contato e um checklist para todas</span></>}</p></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}><Etapa e={v.etapa} /><button className="btn ghost sm" onClick={voltar}>← Voltar para a lista</button></div></div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.35fr) minmax(0,1fr)", gap: 14, alignItems: "start" }} className="pvr-grid">
        <div>
          <div className="card" style={{ padding: "12px 14px", marginBottom: 12 }}>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13.5 }}>
              <div><span className="hint" style={{ margin: 0 }}>Telefone</span><div><b>{v.telefone || "—"}</b></div></div>
              <div><span className="hint" style={{ margin: 0 }}>CPF</span><div><b>{v.doc || "—"}</b></div></div>
              <div style={{ flex: 1, minWidth: 220 }}><span className="hint" style={{ margin: 0 }}>Endereço (do relatório de vendas)</span><div><b>{v.endereco || "—"}</b></div></div>
            </div>
            {v.tentativas > 0 && <div className="hint" style={{ marginTop: 8 }}>📵 {v.tentativas} tentativa(s) sem contato · última {fmtDateTime(v.ultima_tentativa)} (máx. {String(f.max_tentativas ?? 3)})</div>}
            {v.etapa === "fora" && <div className="hint" style={{ marginTop: 8 }}>🚫 Fora da fila: {v.fora_motivo}</div>}
          </div>

          <div className="card" style={{ padding: "12px 14px", marginBottom: 12, borderLeft: "4px solid #25d366" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <b>💬 Mensagem do pós-venda (WhatsApp)</b>
              <button className="btn sm" onClick={() => setMsgAberta(m => !m)}>{msgAberta ? "Esconder" : "Ver mensagem"}</button>
              {!fechado && f.kommo_ativo && <button className="btn primary sm" disabled={busy || v.envio_status === "enviando"} onClick={async () => { setBusy(true); try { await A.pvrWhatsEnviar(numero); toast("Enviando pelo WhatsApp do pós-venda…"); setTimeout(carregar, 6000); } catch (e: any) { toast(e.message); } finally { setBusy(false); } }}>📤 Enviar pelo WhatsApp do pós-venda</button>}
              {!fechado && <button className="btn sm" onClick={copiar}>📋 Copiar</button>}
              {!fechado && <button className="btn sm" disabled={busy} onClick={() => etapa("whats_manual")}>✔ Marcar como enviada</button>}
            </div>
            {v.envio_status && <div className="hint" style={{ marginTop: 6, color: v.envio_status === "erro" ? "#b91c1c" : undefined }}>WhatsApp: {v.envio_status}{v.envio_em ? " · " + fmtDateTime(v.envio_em) : ""}{v.envio_erro ? " · " + v.envio_erro : ""}</div>}
            {!f.kommo_ativo && <div className="hint" style={{ marginTop: 6 }}>O número próprio do pós-venda na Kommo ainda não existe — quando ele for criado, o envio sai direto daqui. Por enquanto, copie a mensagem.</div>}
            {msgAberta && <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 13, background: "var(--bg-soft, #f6f7f9)", padding: 10, borderRadius: 8, marginTop: 8 }}>{msg}</pre>}
          </div>

          <ProdutosVenda prods={prods} setProds={setProds as any} fichas={fichas} setFichas={setFichas as any} fechado={fechado} variasVendas={numeros.length > 1} />

          <div className="sec-label">Checklist linha pronta {pend > 0 ? `· ${pend} item(ns) sem resposta` : "· tudo respondido"}</div>
          {roteiro.map((i, n) => { const r = resp[i.id] || {}; const cor = r.r === "ok" ? "#1f9c7a" : r.r === "div" ? "#b91c1c" : r.r === "na" ? "#6b7280" : "var(--line, #e3e6ea)";
            return <div key={i.id} className="card" style={{ padding: "10px 14px", marginBottom: 8, borderLeft: "4px solid " + cor }}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <b>{n + 1}. {i.titulo}</b> <span className="hint" style={{ margin: 0 }}>{i.tipo === "informar" ? "· informar" : i.tipo === "prazo" ? "· informar e perguntar" : "· conferir"}</span>
                  <div style={{ fontSize: 13.2, marginTop: 4, color: "var(--ink-soft, #374151)" }}>“{fala(i.fala)}”</div>
                </div>
                {!fechado && <div style={{ display: "flex", gap: 6 }}>
                  <button className={"btn sm" + (r.r === "ok" ? " primary" : "")} onClick={() => marcar(i.id, "ok")}>{i.tipo === "conferir" ? "✔ Confere" : "✔ Informado"}</button>
                  <button className={"btn sm" + (r.r === "div" ? " danger" : "")} style={r.r === "div" ? { background: "#fde8e8" } : {}} onClick={() => marcar(i.id, "div")}>✖ Erro na venda</button>
                  <button className={"btn sm" + (r.r === "na" ? " primary" : "")} onClick={() => marcar(i.id, "na")}>— N/A</button>
                </div>}
                {fechado && <b style={{ color: cor }}>{r.r === "ok" ? "✔ ok" : r.r === "div" ? "✖ erro na venda" : r.r === "na" ? "não se aplica" : "sem resposta"}</b>}
              </div>
              {i.tipo === "prazo" && <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: 13 }}>Prazo que o vendedor prometeu:</span>
                <input value={prazo} disabled={fechado} onChange={e => setPrazo(e.target.value)} placeholder="ex.: 7 dias · não falou prazo" style={{ maxWidth: 260 }} />
              </div>}
              {r.r === "div" && <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                <textarea rows={2} disabled={fechado} value={r.oque || ""} onChange={e => campo(i.id, "oque", e.target.value)} placeholder="O que o cliente entendeu / o que estava errado na venda" />
                <textarea rows={2} disabled={fechado} value={r.solucao || ""} onChange={e => campo(i.id, "solucao", e.target.value)} placeholder="Solução dada na hora pelo pós-venda" style={!String(r.solucao || "").trim() ? { borderColor: "var(--warn, #b45309)" } : {}} />
              </div>}
            </div>; })}

          <div className="card" style={{ padding: "10px 14px", marginBottom: 12 }}>
            <b>📝 Observações do contato</b>
            <textarea rows={3} disabled={fechado} value={obs} onChange={e => setObs(e.target.value)} placeholder="Algo importante para quem for atender este cliente depois (entrega, montagem, call center)" style={{ width: "100%", marginTop: 6 }} />
          </div>

          {!fechado ? <div className="card" style={{ padding: "12px 14px", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", position: "sticky", bottom: 8, zIndex: 2 }}>
            <button className="btn sm" disabled={busy} onClick={() => salvar(false)}>💾 Salvar</button>
            <button className="btn sm" disabled={busy} onClick={() => etapa("sem_resposta")}>📵 Não atendeu (tentativa {v.tentativas + 1})</button>
            {foraMotivo === null ? <button className="btn sm" disabled={busy} onClick={() => setForaMotivo("")}>🚫 Tirar da fila</button>
              : <span style={{ display: "inline-flex", gap: 6 }}><input autoFocus value={foraMotivo} onChange={e => setForaMotivo(e.target.value)} placeholder="Motivo (ex.: é projetado, já atendido)" style={{ minWidth: 220 }} />
                <button className="btn sm danger" disabled={busy || !foraMotivo.trim()} onClick={() => etapa("fora", foraMotivo)}>Tirar</button><button className="btn sm" onClick={() => setForaMotivo(null)}>Cancelar</button></span>}
            <span style={{ flex: 1 }} />
            {(pend > 0 || semSolucao > 0 || prodPend > 0 || !prods.length) && <span className="hint" style={{ margin: 0, color: "var(--warn, #b45309)" }}>⚠ {[pend > 0 && `${pend} item(ns) sem resposta`, semSolucao > 0 && `${semSolucao} erro(s) sem solução anotada`, !prods.length && "nenhum produto informado", prodPend > 0 && `${prodPend} produto(s) sem validação do cliente`].filter(Boolean).join(" · ")}</span>}
            <button className="btn primary sm" disabled={busy} onClick={() => salvar(true)}>✅ {pend > 0 || semSolucao > 0 || prodPend > 0 || !prods.length ? "Concluir mesmo assim" : "Concluir pós-venda"}</button>
          </div> : <div className="card" style={{ padding: "12px 14px", display: "flex", gap: 8, alignItems: "center" }}>
            <span className="hint" style={{ margin: 0, flex: 1 }}>{v.etapa === "concluido" ? `Concluído por ${v.concluido_por || "—"} em ${fmtDateTime(v.concluido_em)}.` : "Fora da fila."}</span>
            <button className="btn sm" disabled={busy} onClick={() => etapa("reabrir")}>↩ Reabrir</button>
          </div>}
        </div>

        <div>
          <div className="sec-label">☎ Solicitações no call center</div>
          <div className="card" style={{ padding: "10px 14px", marginBottom: 12 }}>
            {!f.chamados.length ? <div className="hint" style={{ margin: 0 }}>Nenhuma solicitação deste cliente.</div> : <>
              {[["Desta venda", chMesma], ["Mesmo cliente (CPF/telefone), outras vendas", chOutras]].map(([t, l]: any) => l.length > 0 && <div key={t} style={{ marginBottom: 8 }}>
                <div className="hint" style={{ margin: "0 0 4px" }}>{t}</div>
                {l.map((c: any) => <div key={c.id} onClick={() => abrirDetalhe(c.id)} style={{ cursor: "pointer", padding: "6px 0", borderTop: "1px solid var(--line, #eee)", fontSize: 13 }}>
                  <b>{R.tipoNome(c.tipo)}</b> <span className="hint" style={{ margin: 0 }}>· {R.setorNome ? R.setorNome(c.setor) : c.setor} · {c.status} · {fmtDate(c.criado_em)}{c.pedido && !c.mesma_venda ? " · pedido " + c.pedido : ""}</span>
                  {c.motivo && <div className="hint" style={{ margin: 0 }}>{c.motivo}</div>}
                </div>)}
              </div>)}
            </>}
          </div>

          <div className="sec-label">🔧 Montagem desta venda</div>
          <div className="card" style={{ padding: "10px 14px", marginBottom: 12 }}>
            <SituacaoMontagem pedido={v.numero} telefone={v.telefone || ""} compacto />
          </div>

          <div className="sec-label">🛒 Outras vendas do cliente</div>
          <div className="card" style={{ padding: "10px 14px", marginBottom: 12 }}>
            {!f.outras_vendas.length ? <div className="hint" style={{ margin: 0 }}>Só esta venda no relatório (desde 01/10/2026).</div> :
              f.outras_vendas.map((o: any) => <div key={o.numero} style={{ fontSize: 13, padding: "4px 0", borderTop: "1px solid var(--line, #eee)" }}>
                <b>{o.numero}</b> · {String(o.incluida || "").slice(0, 10)} · {o.situacao} · {o.vendedor}
                {o.checklist ? <span className="pill" style={{ marginLeft: 6, background: "#7a5bb522", color: "#7a5bb5" }}>🪵 {CK_STATUS[o.checklist] || o.checklist}</span> : o.incluido_por !== "VENDAS01" ? <span className="hint" style={{ margin: 0 }}> · lançada por {o.incluido_por}</span> : null}
              </div>)}
            {f.anteriores.length > 0 && <div className="hint" style={{ marginTop: 6 }}>Já passou pelo pós-venda rápido: {f.anteriores.map((a: any) => `${a.numero} (${ETAPA[a.etapa]?.l || a.etapa})`).join(", ")}</div>}
          </div>

          <div className="sec-label">🕘 Histórico no pós-venda</div>
          <div className="card" style={{ padding: "10px 14px" }}>
            {!f.eventos.length ? <div className="hint" style={{ margin: 0 }}>Nada registrado ainda.</div> :
              f.eventos.map((e: any) => <div key={e.id} style={{ fontSize: 13, padding: "4px 0", borderTop: "1px solid var(--line, #eee)" }}>
                <span className="hint" style={{ margin: 0 }}>{fmtDateTime(e.quando)} · {e.quem_nome || "automático"}</span><div>{e.texto}</div></div>)}
          </div>
        </div>
      </div>
      <style>{`@media (max-width: 980px){ .pvr-grid{ grid-template-columns: 1fr !important; } }`}</style>
    </section>
  );
}

/* ══════════════════════════════════════ NÚMEROS */
function Numeros() {
  const { toast } = useApp() as any;
  const [de, setDe] = useState(diasAtras(7));
  const [ate, setAte] = useState(hojeISO());
  const [d, setD] = useState<any>(null);
  const [titulos, setTitulos] = useState<Record<string, string>>({});
  useEffect(() => { setD(null); A.pvrNumeros(de, ate).then(setD).catch((e: any) => { toast(e.message); setD({}); }); }, [de, ate]);
  // títulos do roteiro (para nomear os itens)
  useEffect(() => { (async () => { try { const { sb } = await import("../lib/supabase"); const { data } = await sb.from("pvr_cfg").select("valor").eq("chave", "roteiro").maybeSingle(); const m: Record<string, string> = {}; (data?.valor || []).forEach((i: any) => { m[i.id] = i.titulo; }); setTitulos(m); } catch { /* */ } })(); }, []);
  const pct = (a: number, b: number) => b ? Math.round(a * 100 / b) : 0;
  const rc = d?.reclam_contatados || {}, rn = d?.reclam_nao_contatados || {};
  return (
    <section className="view active">
      <div className="view-head"><div><h2>📊 Pós-venda rápido · números</h2><p>Pela data da venda. Erro de venda = item que o cliente tinha entendido diferente ou dado errado, corrigido pelo setor na hora.</p></div></div>
      <div className="card" style={{ padding: "10px 14px", marginBottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn sm" onClick={() => { setDe(ontem()); setAte(ontem()); }}>Ontem</button>
        <button className="btn sm" onClick={() => { setDe(diasAtras(7)); setAte(hojeISO()); }}>7 dias</button>
        <button className="btn sm" onClick={() => { const x = new Date(); x.setDate(1); setDe(isoLocal(x)); setAte(hojeISO()); }}>Mês</button>
        <input type="date" value={de} onChange={e => e.target.value && setDe(e.target.value)} style={{ maxWidth: 150 }} /> até
        <input type="date" value={ate} onChange={e => e.target.value && setAte(e.target.value)} style={{ maxWidth: 150 }} />
      </div>
      {!d ? <div className="hint">Carregando…</div> : <>
        <div className="kpis" style={{ marginBottom: 12 }}>
          <Kpi n={d.total || 0} l="Vendas linha pronta" />
          <Kpi n={d.concluidos || 0} l={`Contatadas (${pct(d.concluidos, d.total)}%)`} />
          <Kpi n={d.a_contatar || 0} l="Em aberto" />
          <Kpi n={d.sem_contato || 0} l="Sem contato" cls={d.sem_contato ? "alert" : ""} />
          <Kpi n={d.com_erro || 0} l={`Com erro de venda (${pct(d.com_erro, d.concluidos)}% das contatadas)`} cor={d.com_erro ? "var(--critico)" : undefined} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12 }}>
          <div className="card" style={{ padding: "12px 14px" }}>
            <b>Erros de venda por item</b>
            <div style={{ marginTop: 8 }}>{!(d.por_item || []).length ? <div className="hint">Sem contatos concluídos no período.</div> :
              d.por_item.map((x: any) => <BarRow key={x.item} nm={titulos[x.item] || (x.item.startsWith("produto_") ? "Produto · " + (VALIDA.find(([k]) => "produto_" + k === x.item)?.[1] || x.item.slice(8)) : x.item)} pct={pct(x.div, x.tot)} v={`${x.div}/${x.tot}`} cor="#b91c1c" />)}</div>
          </div>
          <div className="card" style={{ padding: "12px 14px" }}>
            <b>Reclamações no call center depois da venda</b>
            <p className="hint">Solicitações abertas com o número da venda depois do contato (ou depois da venda, para quem não foi contatado).</p>
            <BarRow nm={`Contatados (${rc.vendas || 0})`} pct={pct(rc.com_chamado, rc.vendas)} v={`${rc.com_chamado || 0} · ${pct(rc.com_chamado, rc.vendas)}%`} cor="#1f9c7a" />
            <BarRow nm={`Não contatados (${rn.vendas || 0})`} pct={pct(rn.com_chamado, rn.vendas)} v={`${rn.com_chamado || 0} · ${pct(rn.com_chamado, rn.vendas)}%`} cor="#b45309" />
          </div>
          <div className="card" style={{ padding: "12px 14px" }}>
            <b>Contatos concluídos por pessoa</b>
            <div style={{ marginTop: 8 }}>{!(d.por_pessoa || []).length ? <div className="hint">—</div> : d.por_pessoa.map((x: any) => <BarRow key={x.nome} nm={x.nome || "—"} pct={pct(x.n, d.concluidos)} v={x.n} />)}</div>
          </div>
        </div>
        <div className="sec-label" style={{ marginTop: 14 }}>Por vendedor</div>
        <div className="card" style={{ padding: "6px 10px", overflowX: "auto" }}>
          {!(d.por_vendedor || []).length ? <div className="hint" style={{ padding: 8 }}>Sem contatos concluídos no período.</div> :
            <table className="ng-tab"><thead><tr><th>Vendedor</th><th>Vendas contatadas</th><th>Vendas com erro</th><th>% com erro</th><th>Total de erros</th></tr></thead>
              <tbody>{d.por_vendedor.map((x: any) => <tr key={x.vendedor}><td><b>{x.vendedor}</b></td><td>{x.vendas}</td><td>{x.com_erro || "—"}</td>
                <td>{x.vendas ? <b style={{ color: pct(x.com_erro, x.vendas) >= 30 ? "#b91c1c" : undefined }}>{pct(x.com_erro, x.vendas)}%</b> : "—"}</td><td>{x.erros || "—"}</td></tr>)}</tbody></table>}
        </div>
      </>}
    </section>
  );
}

/* ══════════════════════════════════════ ROTEIRO (Gestão) */
function Roteiro() {
  const { R, toast } = useApp() as any;
  const [itens, setItens] = useState<any[] | null>(null);
  const [cfg, setCfg] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  async function carregar() {
    const { sb } = await import("../lib/supabase");
    const { data, error } = await sb.from("pvr_cfg").select("chave, valor, atualizado_em, atualizado_por");
    if (error) { toast(error.message); return; }
    const m: Record<string, any> = {}; (data || []).forEach((x: any) => { m[x.chave] = x; });
    setCfg(m); setItens(Array.isArray(m.roteiro?.valor) ? m.roteiro.valor : []);
  }
  useEffect(() => { carregar(); }, []);
  if (!R.ehGestao()) return <section className="view active"><div className="empty">Só a Gestão altera o roteiro.</div></section>;
  if (!itens) return <section className="view active"><div className="hint">Carregando…</div></section>;
  const mudar = (n: number, k: string, v: any) => setItens(l => l!.map((x, i) => i === n ? { ...x, [k]: v } : x));
  const mover = (n: number, d: number) => setItens(l => { const a = [...l!]; const m = n + d; if (m < 0 || m >= a.length) return a; [a[n], a[m]] = [a[m], a[n]]; return a; });
  async function salvar() {
    const limpo = itens!.filter(x => String(x.titulo || "").trim()).map((x, i) => ({ id: x.id || "item" + Date.now() + i, tipo: x.tipo || "conferir", titulo: String(x.titulo).trim(), fala: String(x.fala || "").trim() }));
    setBusy(true);
    try {
      await A.pvrCfgSalvar("roteiro", limpo);
      await A.pvrCfgSalvar("sac", String(cfg.sac?.valor || ""));
      await A.pvrCfgSalvar("max_tentativas", Number(cfg.max_tentativas?.valor) || 3);
      await A.pvrCfgSalvar("inicio", String(cfg.inicio?.valor || ""));
      toast("Roteiro salvo."); carregar();
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  }
  const setC = (k: string, v: any) => setCfg(c => ({ ...c, [k]: { ...(c[k] || {}), valor: v } }));
  const kommo = cfg.kommo?.valor || {};
  return (
    <section className="view active">
      <div className="view-head"><div><h2>📝 Pós-venda rápido · roteiro</h2>
        <p>Os itens do checklist linha pronta, na ordem da conversa. "Informar" = passar a informação; "Conferir" = confirmar um dado com o cliente; "Prazo" = informar e anotar o prazo que o vendedor prometeu. Na fala, {"{endereco}"} e {"{telefone}"} viram os dados da venda.
        {cfg.roteiro?.atualizado_por ? ` Última alteração: ${cfg.roteiro.atualizado_por}, ${fmtDateTime(cfg.roteiro.atualizado_em)}.` : ""}</p></div>
        <button className="btn primary sm" disabled={busy} onClick={salvar}>💾 Salvar roteiro</button></div>
      <div className="card" style={{ padding: "10px 14px", marginBottom: 12, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
        <label>SAC (canal oficial) <input value={String(cfg.sac?.valor || "")} onChange={e => setC("sac", e.target.value)} style={{ maxWidth: 170 }} /></label>
        <label>Tentativas até "sem contato" <input type="number" min={1} max={10} value={Number(cfg.max_tentativas?.valor) || 3} onChange={e => setC("max_tentativas", Number(e.target.value))} style={{ maxWidth: 70 }} /></label>
        <label>Vendas a partir de <input type="date" value={String(cfg.inicio?.valor || "")} onChange={e => setC("inicio", e.target.value)} style={{ maxWidth: 150 }} /></label>
        <span className="hint" style={{ margin: 0 }}>Kommo (número do pós-venda): {kommo.ativo ? "ligado" : "ainda não criado — desligado"}</span>
      </div>
      {itens.map((x, n) => <div key={x.id || n} className="card" style={{ padding: "10px 14px", marginBottom: 8, display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 10, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><button className="btn sm" onClick={() => mover(n, -1)}>↑</button><button className="btn sm" onClick={() => mover(n, 1)}>↓</button></div>
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={x.titulo || ""} onChange={e => mudar(n, "titulo", e.target.value)} placeholder="Título do item" style={{ flex: 1, fontWeight: 700 }} />
            <select value={x.tipo || "conferir"} onChange={e => mudar(n, "tipo", e.target.value)} style={{ maxWidth: 170 }}>
              <option value="informar">Informar</option><option value="conferir">Conferir</option><option value="prazo">Prazo (anota o prometido)</option></select>
          </div>
          <textarea rows={2} value={x.fala || ""} onChange={e => mudar(n, "fala", e.target.value)} placeholder="O que falar para o cliente" />
        </div>
        <button className="btn sm danger" onClick={() => setItens(l => l!.filter((_, i) => i !== n))}>Remover</button>
      </div>)}
      <button className="btn sm" onClick={() => setItens(l => [...l!, { id: "item" + Date.now(), tipo: "conferir", titulo: "", fala: "" }])}>＋ Adicionar item</button>
    </section>
  );
}

/* ══════════════════════════════════════ PRODUTOS DA VENDA (ficha técnica + validação com o cliente) */
// Washington: mandar foto, descrição, medida e cor e validar com o cliente — inclusive a altura do guarda-roupa
// e se vai caber no espaço. A ficha técnica vem da IA (busca na internet), uma pessoa valida uma vez e ela fica
// guardada para sempre (produto_ficha), servindo para todas as próximas vendas do mesmo produto.
/** item de projetado vindo do Exact (#Cupom do checklist ou arquivo do Promob): só informativo no pós-venda de linha pronta */
export const ehProjetado = (nome: string) => /^\s*(#cupom|promob)/i.test(nome || "");
/** fotos do cadastro do Tático que vieram com a venda (relatório "Venda" do Exact) */
function FotosExact({ ids, tamanho = 96 }: { ids: number[]; tamanho?: number }) {
  const [urls, setUrls] = useState<Record<number, string | null>>({});
  useEffect(() => {
    let vivo = true;
    (ids || []).slice(0, 4).forEach(id => {
      A.exactFotoItem(id).then(u => { if (vivo) setUrls(m => ({ ...m, [id]: u })); }).catch(() => { if (vivo) setUrls(m => ({ ...m, [id]: null })); });
    });
    return () => { vivo = false; };
  }, [JSON.stringify(ids)]);
  if (!ids?.length) return null;
  return <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
    {ids.slice(0, 4).map(id => urls[id] === undefined
      ? <div key={id} style={{ width: tamanho, height: tamanho, borderRadius: 8, background: "#f1f3f5", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#888" }}>carregando…</div>
      : urls[id] ? <a key={id} href={urls[id]!} target="_blank" rel="noreferrer" title="Foto do cadastro (Tático) — abrir / baixar para mandar ao cliente">
          <img src={urls[id]!} alt="" style={{ width: tamanho, height: tamanho, objectFit: "contain", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }} /></a>
      : <div key={id} style={{ width: tamanho, height: tamanho, borderRadius: 8, border: "1px dashed #ccc", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#999", textAlign: "center" }}>foto indisponível</div>)}
  </div>;
}
const ehRoupeiro = (nome: string) => /ROUPEIRO|GUARDA.?ROUPA|GUARDA-ROUPA/i.test(nome || "");
const VALIDA: [string, string][] = [["foto", "Foto"], ["descricao", "Descrição"], ["medida", "Medidas"], ["cor", "Cor"], ["altura", "Altura"], ["espaco", "Cabe no espaço"]];
const cm = (n: any) => (n === null || n === undefined || n === "" ? "?" : String(n).replace(".", ","));
export function medidasTxt(f: any) { return f && (f.altura || f.largura || f.profundidade) ? `${cm(f.altura)} A × ${cm(f.largura)} L × ${cm(f.profundidade)} P cm` : ""; }
/** guarda-roupa é montado deitado e levantado: o pé-direito precisa passar a diagonal da lateral (√(A²+P²)) */
export function diagonal(f: any) { const a = Number(f?.altura), p = Number(f?.profundidade); return a && p ? Math.ceil(Math.sqrt(a * a + p * p)) : null; }
export function mensagemProduto(pr: any, f: any) {
  return `📦 *${pr.nome}*${pr.qtd > 1 ? ` (${pr.qtd} un.)` : ""}\n`
    + (f?.cor || pr.cor ? `Cor: ${f?.cor || pr.cor}\n` : "")
    + (medidasTxt(f) ? `Medidas: ${medidasTxt(f)}\n` : "")
    + (f?.descricao ? `${f.descricao}\n` : "")
    + (f?.foto_url ? `Foto: ${f.foto_url}\n` : "")
    + `\nPode confirmar se é este o produto e a cor que você escolheu, e se as medidas cabem no espaço onde ele vai ficar?`
    + (ehRoupeiro(pr.nome) && diagonal(f) ? ` No caso do guarda-roupa, o pé-direito precisa ter mais de ${diagonal(f)} cm para ele ser levantado depois de montado.` : "");
}

function ProdutosVenda({ prods, setProds, fichas, setFichas, fechado, variasVendas = false }: { prods: any[]; setProds: (f: (p: any[]) => any[]) => void; fichas: Record<string, any>; setFichas: (f: (p: Record<string, any>) => Record<string, any>) => void; fechado: boolean; variasVendas?: boolean }) {
  const { toast } = useApp() as any;
  const [q, setQ] = useState("");
  const [res, setRes] = useState<any[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [buscou, setBuscou] = useState("");
  useEffect(() => {
    const t = q.trim(); if (t.length < 3) { setRes([]); setBuscou(""); return; }
    const h = setTimeout(async () => { setBuscando(true); try { setRes(await A.pvrProdutoBuscar(t)); setBuscou(t); } catch (e: any) { toast(e.message); } finally { setBuscando(false); } }, 350);
    return () => clearTimeout(h);
  }, [q]);
  /** produto que não está no cadastro: entra pelo nome (a IA pesquisa do mesmo jeito) */
  function incluirPeloNome() {
    const nome = q.trim().toUpperCase(); if (nome.length < 3) return;
    adicionar({ codigo: "nome:" + nome, nome, cor: "", fabricante: "" });
  }
  async function adicionar(p: any) {
    if (prods.some(x => x.codigo === p.codigo)) { toast("Esse produto já está na lista."); return; }
    setProds(l => [...l, { codigo: p.codigo, nome: p.nome, cor: p.cor, fabricante: p.fabricante, qtd: 1, v: {}, espaco: {} }]);
    setQ(""); setRes([]);
    try { const f = await A.produtoFichas([p.codigo]); setFichas(m => ({ ...m, ...f })); } catch { /* */ }
  }
  const mudar = (i: number, fn: (x: any) => any) => setProds(l => l.map((x, n) => n === i ? fn(x) : x));
  return <>
    <div className="sec-label">🛋 Produtos da venda · foto, descrição, medida e cor validadas com o cliente</div>
    {!fechado && <div className="card" style={{ padding: "10px 14px", marginBottom: 8, position: "relative" }}>
      <div style={{ display: "flex", gap: 8 }}>
        <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && res.length === 1) adicionar(res[0]); }}
          placeholder="Digite o código ou parte do nome (ex.: guarda-roupa 4 portas vivacce) e clique no produto da lista" style={{ flex: 1 }} />
        {q.trim().length >= 3 && <button className="btn sm" onClick={incluirPeloNome} title="Incluir com o nome digitado, sem código do cadastro">➕ Incluir assim mesmo</button>}
      </div>
      {buscando && <div className="hint" style={{ margin: "4px 0 0" }}>Buscando no cadastro…</div>}
      {!buscando && buscou && buscou === q.trim() && res.length === 0 && <div className="hint" style={{ margin: "6px 0 0", color: "var(--warn, #b45309)" }}>
        Nenhum produto com "{buscou}" no cadastro. Tente menos palavras (ex.: só o modelo) ou clique em <b>➕ Incluir assim mesmo</b>.</div>}
      {res.length > 0 && <div className="hint" style={{ margin: "6px 0 0" }}>{res.length >= 40 ? "Mais de 40 produtos — digite mais detalhes. " : ""}Clique no produto para incluir:</div>}
      {res.length > 0 && <div style={{ maxHeight: 260, overflowY: "auto", marginTop: 6, border: "1px solid var(--line, #e3e6ea)", borderRadius: 8 }}>
        {res.map((p, i) => <div key={p.codigo + "_" + i} onClick={() => adicionar(p)} style={{ padding: "6px 10px", cursor: "pointer", borderBottom: "1px solid var(--line, #eee)", fontSize: 13 }}>
          <b>{p.nome}</b> <span className="hint" style={{ margin: 0 }}>· {p.codigo}{p.cor ? " · " + p.cor : ""}{p.ficha === "validada" ? " · ✅ ficha validada" : p.ficha ? " · ficha sugerida" : ""}</span></div>)}
      </div>}
      {!prods.length && <div className="hint" style={{ margin: "6px 0 0" }}>O relatório de vendas do Exact não traz os produtos — adicione aqui o que o cliente comprou.</div>}
    </div>}
    {prods.some(p => ehProjetado(p.nome)) && <div className="card hint" style={{ padding: "8px 14px", marginBottom: 8 }}>
      🪵 Também na venda (projetado — vai pelo checklist): {prods.filter(p => ehProjetado(p.nome)).map(p => p.nome).join(" · ")}</div>}
    {prods.map((pr, i) => ehProjetado(pr.nome) ? null : <ProdutoCard key={(pr.venda || "") + "_" + pr.codigo} variasVendas={variasVendas} pr={pr} f={fichas[pr.codigo]} fechado={fechado} mudar={fn => mudar(i, fn)}
      remover={() => setProds(l => l.filter((_, n) => n !== i))} setFicha={(f: any) => setFichas(m => ({ ...m, [pr.codigo]: f }))} />)}
  </>;
}

function ProdutoCard({ pr, f, fechado, mudar, remover, setFicha, variasVendas = false }: { pr: any; f: any; fechado: boolean; mudar: (fn: (x: any) => any) => void; remover: () => void; setFicha: (f: any) => void; variasVendas?: boolean }) {
  const { toast } = useApp() as any;
  const [ia, setIa] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const validada = f?.status === "validada" && !f?.herdada_de;
  const roupeiro = ehRoupeiro(pr.nome);
  const fotosExact: number[] = Array.isArray(pr.exact?.fotos) ? pr.exact.fotos : [];
  const itens = VALIDA.filter(([k]) => k !== "altura" || roupeiro);
  const v = pr.v || {};
  const esp = pr.espaco || {};
  const diag = roupeiro ? diagonal(f) : null;
  const cabeAlt = esp.altura && f?.altura ? Number(esp.altura) >= (diag || Number(f.altura)) : null;
  const cabeLarg = esp.largura && f?.largura ? Number(esp.largura) >= Number(f.largura) : null;
  async function buscarIA() {
    setIa(true);
    try { const s = await A.produtoFichaIA(pr.codigo); if (!s?.encontrado) toast("A IA não achou esse produto com segurança — preencha à mão."); setEdit({ ...(f || {}), ...s }); }
    catch (e: any) { toast(e.message); } finally { setIa(false); }
  }
  async function validar() {
    try { await A.produtoFichaSalvar(pr.codigo, { ...edit, nome: pr.nome }, true); setFicha({ ...edit, status: "validada", herdada_de: undefined, validado_em: new Date().toISOString() }); setEdit(null); toast("Ficha validada — fica guardada para as próximas vendas desse produto."); }
    catch (e: any) { toast(e.message); }
  }
  const copiar = async () => { try { await navigator.clipboard.writeText(mensagemProduto(pr, f)); toast("Mensagem do produto copiada."); } catch { toast("Não consegui copiar."); } };
  const tem = Object.values(v).some(x => x === "div");
  return <div className="card" style={{ padding: "10px 14px", marginBottom: 8, borderLeft: "4px solid " + (tem ? "#b91c1c" : itens.every(([k]) => v[k]) ? "#1f9c7a" : "#2b5aa8") }}>
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      {fotosExact.length > 0 ? <div style={{ display: "grid", gap: 2, justifyItems: "center" }}><FotosExact ids={fotosExact.slice(0, 1)} /><span style={{ fontSize: 10.5, color: "#1f9c7a", fontWeight: 700 }}>📷 foto do Tático</span></div>
        : f?.foto_url ? <a href={f.foto_url} target="_blank" rel="noreferrer"><img src={f.foto_url} alt="" style={{ width: 96, height: 96, objectFit: "contain", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }} /></a>
        : !String(pr.codigo || "").startsWith("nome:") ? <FotoTatico codigo={pr.codigo} style={{ width: 96, height: 96, objectFit: "contain", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }} />
        : <div style={{ width: 96, height: 96, borderRadius: 8, border: "1px dashed #ccc", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#999", textAlign: "center" }}>sem foto</div>}
      <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
        <b>{pr.nome}</b> <span className="hint" style={{ margin: 0 }}>· {String(pr.codigo).startsWith("nome:") ? "fora do cadastro" : pr.codigo}</span>
        {pr.exact && <span className="pill" style={{ marginLeft: 6, background: "#2b5aa81a", color: "#2b5aa8", fontWeight: 700 }}>da venda no Exact</span>}
        {variasVendas && pr.venda && <span className="pill" style={{ marginLeft: 6, fontWeight: 700 }}>venda {pr.venda}</span>}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 3 }}>
          <span>Qtd</span><input type="number" min={1} value={pr.qtd || 1} disabled={fechado} onChange={e => mudar(x => ({ ...x, qtd: Number(e.target.value) || 1 }))} style={{ width: 60 }} />
          <span>Cor: <b>{f?.cor || pr.cor || "—"}</b></span>
          {validada ? <span className="pill" style={{ background: "#1f9c7a22", color: "#1f9c7a", fontWeight: 700 }}>✅ ficha validada{f.validado_por ? " · " + f.validado_por : ""}</span>
            : f ? <span className="pill" style={{ background: "#b4530922", color: "#b45309", fontWeight: 700 }}>⚠ ficha {f.herdada_de ? "de produto igual (" + f.herdada_de + ")" : "sugerida pela IA"} — validar</span>
            : <span className="pill">sem ficha técnica</span>}
        </div>
        {f && <div style={{ marginTop: 4 }}>{medidasTxt(f) ? <b>{medidasTxt(f)}</b> : <span className="hint" style={{ margin: 0 }}>medidas não informadas</span>}
          {diag && <span className="hint" style={{ margin: 0 }}> · para levantar montado: pé-direito acima de {diag} cm</span>}
          {f.descricao && <div style={{ color: "var(--ink-soft, #374151)" }}>{f.descricao}</div>}
          {f.fonte_url && <a href={f.fonte_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>fonte</a>}</div>}
      </div>
      {!fechado && <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <button className="btn sm" disabled={ia} onClick={buscarIA}>{ia ? "🤖 Pesquisando…" : validada ? "🤖 Pesquisar de novo" : "🤖 Buscar ficha na internet"}</button>
        <button className="btn sm" onClick={() => setEdit({ ...(f || {}) })}>{f ? "✏ Conferir / corrigir ficha" : "✏ Preencher ficha"}</button>
        <button className="btn sm" onClick={copiar}>📋 Copiar para o cliente</button>
        <button className="btn sm danger" onClick={remover}>Remover</button>
      </div>}
    </div>

    {edit && <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#f6f7f9", display: "grid", gap: 6 }}>
      <b style={{ fontSize: 13 }}>Ficha técnica — confira com a fonte antes de validar{edit.confianca ? ` · confiança da IA: ${edit.confianca}` : ""}</b>
      {edit.observacao && <div className="hint" style={{ margin: 0, ...(/DIVERG/i.test(edit.observacao) ? { color: "#b91c1c", fontWeight: 700 } : {}) }}>{/DIVERG/i.test(edit.observacao) ? "⚠ " : ""}IA: {edit.observacao}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[["altura", "Altura (cm)"], ["largura", "Largura (cm)"], ["profundidade", "Profundidade (cm)"], ["peso", "Peso (kg)"]].map(([k, l]) =>
          <label key={k} style={{ fontSize: 12 }}>{l}<br /><input value={edit[k] ?? ""} onChange={e => setEdit((x: any) => ({ ...x, [k]: e.target.value }))} style={{ width: 110 }} /></label>)}
        <label style={{ fontSize: 12, flex: 1, minWidth: 180 }}>Cor / acabamento<br /><input value={edit.cor || ""} onChange={e => setEdit((x: any) => ({ ...x, cor: e.target.value }))} style={{ width: "100%" }} /></label>
      </div>
      <textarea rows={2} value={edit.descricao || ""} onChange={e => setEdit((x: any) => ({ ...x, descricao: e.target.value }))} placeholder="Descrição (portas, gavetas, espelho, material)" />
      <input value={edit.foto_url || ""} onChange={e => setEdit((x: any) => ({ ...x, foto_url: e.target.value }))} placeholder="Link da foto" />
      <input value={edit.fonte_url || ""} onChange={e => setEdit((x: any) => ({ ...x, fonte_url: e.target.value }))} placeholder="Link da fonte (site do fabricante/loja)" />
      {edit.foto_url && <img src={edit.foto_url} alt="" style={{ maxWidth: 180, maxHeight: 140, objectFit: "contain", background: "#fff", borderRadius: 6 }} />}
      <div style={{ display: "flex", gap: 6 }}><button className="btn primary sm" onClick={validar}>✅ Validar ficha (fica guardada)</button><button className="btn sm" onClick={() => setEdit(null)}>Cancelar</button></div>
    </div>}

    <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <span style={{ fontSize: 12.5, fontWeight: 700 }}>Cliente confirmou:</span>
      {itens.map(([k, l]) => { const r = v[k]; return <span key={k} style={{ display: "inline-flex", border: "1px solid var(--line, #ddd)", borderRadius: 8, overflow: "hidden", fontSize: 12 }}>
        <span style={{ padding: "3px 6px", background: r === "ok" ? "#1f9c7a22" : r === "div" ? "#fde8e8" : r === "na" ? "#eee" : "#fff" }}>{l}</span>
        {!fechado && [["ok", "✔"], ["div", "✖"], ["na", "—"]].map(([x, s]) => <button key={x} onClick={() => mudar(p => ({ ...p, v: { ...(p.v || {}), [k]: p.v?.[k] === x ? undefined : x } }))}
          style={{ border: "none", borderLeft: "1px solid #ddd", background: r === x ? (x === "ok" ? "#1f9c7a" : x === "div" ? "#b91c1c" : "#6b7280") : "#fff", color: r === x ? "#fff" : "#333", cursor: "pointer", padding: "3px 7px" }}>{s}</button>)}
        {fechado && <span style={{ padding: "3px 6px" }}>{r === "ok" ? "✔" : r === "div" ? "✖" : r === "na" ? "—" : "?"}</span>}
      </span>; })}
    </div>
    <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12.5 }}>
      <span>Espaço do cliente:</span>
      <label>altura <input type="number" disabled={fechado} value={esp.altura ?? ""} onChange={e => mudar(p => ({ ...p, espaco: { ...(p.espaco || {}), altura: e.target.value } }))} style={{ width: 80 }} /> cm</label>
      <label>largura <input type="number" disabled={fechado} value={esp.largura ?? ""} onChange={e => mudar(p => ({ ...p, espaco: { ...(p.espaco || {}), largura: e.target.value } }))} style={{ width: 80 }} /> cm</label>
      {cabeAlt !== null && <b style={{ color: cabeAlt ? "#1f9c7a" : "#b91c1c" }}>{cabeAlt ? "✔ altura cabe" : `⚠ altura não cabe${diag ? ` (precisa de mais de ${diag} cm para levantar)` : ""}`}</b>}
      {cabeLarg !== null && <b style={{ color: cabeLarg ? "#1f9c7a" : "#b91c1c" }}>{cabeLarg ? "✔ largura cabe" : "⚠ largura não cabe"}</b>}
      {(cabeAlt === null && cabeLarg === null) && !f?.altura && <span className="hint" style={{ margin: 0 }}>sem as medidas do produto não dá para comparar</span>}
    </div>
    {tem && <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
      <textarea rows={2} disabled={fechado} value={pr.oque || ""} onChange={e => mudar(p => ({ ...p, oque: e.target.value }))} placeholder="O que o cliente esperava / o que está diferente" />
      <textarea rows={2} disabled={fechado} value={pr.solucao || ""} onChange={e => mudar(p => ({ ...p, solucao: e.target.value }))} placeholder="Solução dada na hora (troca, ajuste no pedido, aviso ao depósito…)" style={!String(pr.solucao || "").trim() ? { borderColor: "var(--warn, #b45309)" } : {}} />
    </div>}
  </div>;
}
