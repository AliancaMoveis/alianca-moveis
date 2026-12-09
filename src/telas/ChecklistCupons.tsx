// Checklist · Clientes de cupom a conferir.
//
// O Exact tem, em Checklist › Tickets, o relatório "Exportar Cupons": as vendas que subiram no
// Tático com produto do tipo CUPOM. Quase todas viram ticket de checklist — mas parte NÃO sobe,
// e some. O motivo mais comum é o vendedor subir a venda e esquecer o anexo; também acontece de
// a venda estar duplicada. Ninguém percebe que o cliente ficou de fora.
//
// Esta tela cruza o relatório com o que realmente subiu e mostra quem faltou, com o motivo.
//
// O cruzamento NÃO é pelo número da venda: quando a venda duplica, uma das duas não subiu e o
// número não serve de chave. É por CPF/CNPJ, telefone e nome — nessa ordem de confiança.
//
// "Tirar da lista" é definitivo por venda: aquela venda não volta nem recruzando relatório novo.
// Outra venda futura do mesmo cliente continua aparecendo, que é o certo.
import { useEffect, useMemo, useState } from "react";
import { A } from "../lib/acoes";
import { sanitizeWhats } from "../lib/regras";

type Linha = {
  venda: string; cliente: string; doc: string; tel1: string; tel2: string; vendedor: string;
  valor: number | null; incluido_em: string | null; tem_anexo: boolean | null; tem_medicao: boolean | null;
  sit_tatico: string; produtos: string; subiu: boolean; onde: string; como: string;
  ticket: string | null; chamado_id: string | null; motivo: string; duplicada: boolean;
  dispensado: boolean; dispensa_motivo: string;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const diaBR = (v?: string | null) => v ? String(v).slice(0, 10).split("-").reverse().join("/") : "—";
const fmtBRL = (v: number | null) => v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmtTel = (t?: string | null) => {
  const d = String(t || "").replace(/\D/g, "");
  if (d.length < 10) return t || "";
  const n = d.slice(-9).length === 9 ? d.slice(-9) : d.slice(-8);
  return `(${d.slice(-11, -9) || ""}) ${n.slice(0, n.length - 4)}-${n.slice(-4)}`;
};

/** primeiro dia do mês de uma data */
const ini = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const fim = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);

export default function ChecklistCupons() {
  const hoje = new Date();
  const [de, setDe] = useState(iso(ini(hoje)));
  const [ate, setAte] = useState(iso(hoje));
  const [aba, setAba] = useState<"faltando" | "todos" | "dispensados">("faltando");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState("");
  const [msg, setMsg] = useState("");

  const carregar = async (mostrar = aba) => {
    setErro(""); setLinhas(null);
    try { setLinhas(await A.ckCuponsLista(de, ate, mostrar)); }
    catch (e: any) { setErro(String(e.message || e)); setLinhas([]); }
  };
  useEffect(() => { carregar(aba); /* eslint-disable-next-line */ }, [de, ate, aba]);

  // O relatório é pesado e o período é fatiado no servidor, então isso passa do tempo de uma
  // chamada normal da tela. Mesmo caminho do Exact da montagem: dispara, e pergunta o resultado
  // de tempos em tempos até ficar pronto.
  const atualizar = async () => {
    setIndo("Puxando o relatório do Exact…"); setMsg(""); setErro("");
    try {
      const { req } = await A.ckCuponsAtualizar(de, ate);
      for (let i = 0; i < 100; i++) {
        await new Promise(r => setTimeout(r, 3000));
        setIndo(`Puxando o relatório do Exact… (${(i + 1) * 3}s)`);
        const r = await A.ckCuponsResultado(req);
        if (!r?.pronto) continue;
        if (!r.ok) throw new Error(r.erro || "o Exact não respondeu o relatório");
        const f = Array.isArray(r.falhas) ? r.falhas.length : 0;
        setMsg(`Relatório lido: ${r.lidas} venda${r.lidas === 1 ? "" : "s"} de cupom no período`
          + (r.novos ? `, ${r.novos} nova${r.novos === 1 ? "" : "s"}` : "") + "."
          + (f ? ` ${f} pedaço${f === 1 ? "" : "s"} do período falhou — clique de novo para completar.` : ""));
        await carregar(aba);
        return;
      }
      setErro("O Exact está demorando demais para gerar o relatório. Tente um período menor.");
    } catch (e: any) { setErro(String(e.message || e)); }
    finally { setIndo(""); }
  };

  const importar = async (l: Linha) => {
    if (!confirm(`Mandar ${l.cliente} para a fila "A agendar" do checklist?`)) return;
    setIndo("Importando…");
    try { const r = await A.ckCupomImportar(l.venda); setMsg(`${l.cliente} foi para o agendar (${r.chamado}).`); await carregar(aba); }
    catch (e: any) { setErro(String(e.message || e)); }
    finally { setIndo(""); }
  };

  const dispensar = async (l: Linha) => {
    const m = prompt(`Tirar ${l.cliente} da lista para sempre.\n\nEsta venda não volta nem quando o relatório for cruzado de novo.\nPor quê? (opcional)`, "");
    if (m === null) return;
    setIndo("Tirando da lista…");
    try { await A.ckCupomDispensar(l.venda, m); setMsg(`${l.cliente} saiu da lista.`); await carregar(aba); }
    catch (e: any) { setErro(String(e.message || e)); }
    finally { setIndo(""); }
  };

  const restaurar = async (l: Linha) => {
    setIndo("Devolvendo para a lista…");
    try { await A.ckCupomRestaurar(l.venda); setMsg(`${l.cliente} voltou para a conferência.`); await carregar(aba); }
    catch (e: any) { setErro(String(e.message || e)); }
    finally { setIndo(""); }
  };

  const periodo = (q: "mes" | "anterior" | "30d") => {
    const h = new Date();
    if (q === "mes") { setDe(iso(ini(h))); setAte(iso(h)); }
    else if (q === "anterior") { const a = new Date(h.getFullYear(), h.getMonth() - 1, 1); setDe(iso(ini(a))); setAte(iso(fim(a))); }
    else { const a = new Date(h); a.setDate(a.getDate() - 30); setDe(iso(a)); setAte(iso(h)); }
  };

  const total = linhas?.length ?? 0;
  const semAnexo = useMemo(() => (linhas || []).filter(l => l.tem_anexo === false).length, [linhas]);
  const duplicadas = useMemo(() => (linhas || []).filter(l => l.duplicada).length, [linhas]);

  return (
    <>
      <div className="view-head">
        <div>
          <h2>🎟 Clientes de cupom a conferir</h2>
          <p>
            As vendas de cupom do Exact cruzadas com o que realmente subiu para o checklist. Quem não subiu aparece aqui,
            com o motivo. O cruzamento é por CPF/CNPJ, telefone e nome — nunca pelo número da venda, que não vale quando a venda duplica.
          </p>
        </div>
      </div>

      <div className="card" style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
        <label style={{ fontSize: 13 }}>De<br /><input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
        <label style={{ fontSize: 13 }}>Até<br /><input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn-sec" onClick={() => periodo("mes")}>Este mês</button>
          <button className="btn-sec" onClick={() => periodo("anterior")}>Mês passado</button>
          <button className="btn-sec" onClick={() => periodo("30d")}>Últimos 30 dias</button>
        </div>
        <button className="btn" onClick={atualizar} disabled={!!indo}>
          {indo ? indo : "⬇ Puxar relatório do Exact"}
        </button>
      </div>

      {msg && <div className="card" style={{ background: "#e3f5e9", color: "#14632f", marginBottom: 10 }}>{msg}</div>}
      {erro && <div className="card" style={{ background: "#fde8e8", color: "#9b1c1c", marginBottom: 10 }}>{erro}</div>}

      <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
        {([["faltando", "Faltando subir"], ["todos", "Todas as vendas de cupom"], ["dispensados", "Tirados da lista"]] as const).map(([k, r]) =>
          <button key={k} className={aba === k ? "btn" : "btn-sec"} onClick={() => setAba(k)}>{r}</button>)}
      </div>

      {linhas === null ? <div className="card">Carregando…</div>
        : !linhas.length ? (
          <div className="card">
            {aba === "faltando"
              ? <>Nenhum cliente de cupom ficou de fora neste período. Se você ainda não puxou o relatório, clique em <b>Puxar relatório do Exact</b>.</>
              : aba === "dispensados" ? "Nada foi tirado da lista neste período."
              : <>Sem vendas de cupom no período. Clique em <b>Puxar relatório do Exact</b> para buscar.</>}
          </div>
        ) : (
          <>
            <div style={{ fontSize: 13, color: "var(--txt2)", marginBottom: 8 }}>
              {total} cliente{total === 1 ? "" : "s"}
              {aba === "faltando" && semAnexo > 0 && <> · <b>{semAnexo}</b> sem anexo na venda</>}
              {aba === "faltando" && duplicadas > 0 && <> · <b>{duplicadas}</b> com venda duplicada</>}
            </div>
            <div className="card" style={{ padding: 0, overflowX: "auto" }}>
              <table className="tabela" style={{ width: "100%", fontSize: 13.5 }}>
                <thead><tr>
                  <th style={{ textAlign: "left" }}>Cliente</th>
                  <th style={{ textAlign: "left" }}>Venda</th>
                  <th style={{ textAlign: "left" }}>Incluída</th>
                  <th style={{ textAlign: "left" }}>Vendedor</th>
                  <th style={{ textAlign: "right" }}>Cupons</th>
                  <th style={{ textAlign: "left" }}>Situação</th>
                  <th></th>
                </tr></thead>
                <tbody>
                  {linhas.map(l => (
                    <tr key={l.venda}>
                      <td>
                        <b>{l.cliente || "—"}</b>
                        <div style={{ fontSize: 12, color: "var(--txt2)" }}>
                          {fmtTel(l.tel1) || "sem telefone"}{l.tel2 ? " · " + fmtTel(l.tel2) : ""}
                        </div>
                      </td>
                      <td>{l.venda}</td>
                      <td>{diaBR(l.incluido_em)}</td>
                      <td>{l.vendedor || "—"}</td>
                      <td style={{ textAlign: "right" }}>{fmtBRL(l.valor)}</td>
                      <td>
                        {l.subiu
                          ? <span className="badge" style={{ background: "#e3f5e9", color: "#14632f" }}>subiu · {l.onde} {l.como}</span>
                          : <>
                              <span className="badge" style={{ background: l.tem_anexo === false ? "#fde8e8" : "#fff3dc", color: l.tem_anexo === false ? "#9b1c1c" : "#8a5200" }}>{l.motivo}</span>
                              {l.tem_medicao === false && <span className="badge" style={{ background: "#eef1f6", color: "#3b4a63", marginLeft: 4 }}>sem medição</span>}
                            </>}
                        {l.dispensado && <div style={{ fontSize: 12, color: "var(--txt2)", marginTop: 3 }}>tirado da lista{l.dispensa_motivo ? ` — ${l.dispensa_motivo}` : ""}</div>}
                      </td>
                      <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                        {l.dispensado
                          ? <button className="btn-sec" onClick={() => restaurar(l)} disabled={!!indo}>Devolver para a lista</button>
                          : l.chamado_id
                            ? <span style={{ fontSize: 12, color: "var(--txt2)" }}>já no 360 · {l.chamado_id}</span>
                            : <>
                                <button className="btn" onClick={() => importar(l)} disabled={!!indo}>Mandar para o agendar</button>
                                <button className="btn-sec" style={{ marginLeft: 6 }} onClick={() => dispensar(l)} disabled={!!indo}>Tirar da lista</button>
                                {l.tel1 && <a className="btn-sec" style={{ marginLeft: 6 }} target="_blank" rel="noreferrer"
                                  href={`https://wa.me/${sanitizeWhats(l.tel1)}`}>WhatsApp</a>}
                              </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
    </>
  );
}
