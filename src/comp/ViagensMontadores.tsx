// 🚗 Auxílio viagem dos montadores (30/12/2026) — rastreio de todos os dias de montagem com a distância da loja.
// Cidade a mais de 80 km → R$ 1,50 por km ida e volta (ou o valor que a loja já paga para a cidade).
// Uma viagem por montador e dia (vale a cidade mais longe). Só o gestor vê e aprova; ao aprovar vira adicional
// aprovado da O.S. e vai para o Exact como os outros. Tabela de distâncias editável.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtDate, fmtMoeda } from "../lib/regras";

const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const menos = (d: string, n: number) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
const cap = (s: string) => String(s || "").toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());

export function ViagensMontadores({ abrirOS }: { abrirOS: (os: number) => void }) {
  const { toast } = useApp() as any;
  const [de, setDe] = useState(menos(hoje(), 30)); const [ate, setAte] = useState(hoje());
  const [l, setL] = useState<any[] | null>(null);
  const [filtro, setFiltro] = useState<"sugerir" | "acima" | "todas">("sugerir");
  const [mont, setMont] = useState("");
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [val, setVal] = useState<Record<string, string>>({});
  const [verKm, setVerKm] = useState(false);
  const chave = (x: any) => x.montadorId + "|" + x.dia;
  const carregar = async () => {
    setL(null); setSel({});
    const { data, error } = await sb.rpc("mt_viagens", { p_de: de, p_ate: ate });
    if (error) { toast(error.message); setL([]); return; }
    setL((data as any[]) || []);
  };
  useEffect(() => { carregar(); }, [de, ate]);
  // dia seguido na mesma O.S. (montagem de vários dias): marca para você decidir se paga de novo
  const seguidos = useMemo(() => {
    const s = new Set<string>(); const por: Record<string, any> = {};
    (l || []).slice().sort((a, b) => a.dia.localeCompare(b.dia)).forEach(x => {
      const ant = por[x.montadorId];
      if (ant && x.acima && (new Date(x.dia + "T12:00").getTime() - new Date(ant.dia + "T12:00").getTime()) <= 86400e3 * 2 && ant.os === x.os) s.add(chave(x));
      por[x.montadorId] = x;
    });
    return s;
  }, [l]);
  const montadores = Array.from(new Set((l || []).map(x => x.montador))).sort();
  const vis = (l || []).filter(x => (!mont || x.montador === mont) && (filtro === "todas" || (x.acima && (filtro === "acima" || !(x.lancado || []).length))));
  const marcados = vis.filter(x => sel[chave(x)] && x.acima && !(x.lancado || []).length);
  const valorDe = (x: any) => val[chave(x)] != null ? Number(String(val[chave(x)]).replace(",", ".")) || 0 : Number(x.valor || 0);
  const total = marcados.reduce((s, x) => s + valorDe(x), 0);
  const aprovar = async (itens: any[]) => {
    if (!itens.length) return;
    if (!confirm(`Aprovar ${itens.length} auxílio(s) viagem · ${fmtMoeda(itens.reduce((s, x) => s + valorDe(x), 0))}?\n\n` + itens.map(x => `• ${x.montador} · ${fmtDate(x.dia)} · ${cap(x.cidade)} · ${fmtMoeda(valorDe(x))}`).join("\n"))) return;
    const { error } = await sb.rpc("mt_viagem_aprovar", { p_itens: itens.map(x => ({ os: x.os, dia: x.dia, cidade: cap(x.cidade), km: x.km, valor: valorDe(x) })) });
    if (error) { toast(error.message); return; }
    toast("✓ " + itens.length + " auxílio(s) viagem aprovado(s) — vão para o pagamento do montador"); carregar();
  };
  const nSug = (l || []).filter(x => x.acima && !(x.lancado || []).length).length;
  return <div className="panel" style={{ marginBottom: 16 }}>
    <h3>🚗 Auxílio viagem — acima de 80 km <span className="badge b-tratativa">{nSug} a aprovar</span>
      <button className="btn sm ghost" style={{ marginLeft: "auto" }} onClick={() => setVerKm(!verKm)}>{verKm ? "Fechar" : "📏 Distâncias das cidades"}</button></h3>
    <div className="hint" style={{ marginBottom: 8 }}>Todos os dias de montagem de cada montador, com a distância da loja. Passou de 80 km: R$ 1,50 por km, ida e volta (ou o valor que a loja já paga para a cidade). Uma viagem por montador e dia, pela cidade mais longe. Montadores da assistência ficam de fora. O montador só vê depois que você aprova.</div>
    {verKm && <TabelaKm />}
    <div className="toolbar" style={{ flexWrap: "wrap", gap: 8 }}>
      <label className="hint">de <input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ width: "auto" }} /></label>
      <label className="hint">até <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ width: "auto" }} /></label>
      <select value={filtro} onChange={e => setFiltro(e.target.value as any)} style={{ width: "auto" }}>
        <option value="sugerir">A aprovar (acima de 80 km, sem auxílio lançado)</option>
        <option value="acima">Todas acima de 80 km</option>
        <option value="todas">Rastreio completo (todos os dias)</option>
      </select>
      <select value={mont} onChange={e => setMont(e.target.value)} style={{ width: "auto" }}><option value="">Todos os montadores</option>{montadores.map(m => <option key={m}>{m}</option>)}</select>
      <span style={{ marginLeft: "auto" }}><b>{marcados.length}</b> marcado(s) · <b>{fmtMoeda(total)}</b></span>
      <button className="btn sm" disabled={!marcados.length} onClick={() => aprovar(marcados)}>✓ Aprovar marcados</button>
    </div>
    {l === null ? <div className="empty">Carregando…</div> : !vis.length ? <div className="empty">Nada neste filtro.</div> :
      <div style={{ overflowX: "auto" }}><table className="dl-tab"><thead><tr><th></th><th>Dia</th><th>Montador</th><th>Cidade mais longe</th><th style={{ textAlign: "right" }}>Km (ida)</th><th>Clientes do dia</th><th style={{ textAlign: "right" }}>Auxílio</th><th></th></tr></thead>
        <tbody>{vis.map(x => { const k = chave(x), feito = (x.lancado || []).length > 0; return <tr key={k} className={sel[k] ? "on" : ""} style={!x.acima ? { opacity: .6 } : undefined}>
          <td>{x.acima && !feito && <input type="checkbox" checked={!!sel[k]} onChange={() => setSel({ ...sel, [k]: !sel[k] })} />}</td>
          <td>{fmtDate(x.dia)}</td><td>{x.montador}</td>
          <td><b>{cap(x.cidade) || "—"}</b>{seguidos.has(k) && <div className="hint" style={{ color: "var(--warn)" }}>dia seguido na mesma O.S. — confira se paga de novo</div>}</td>
          <td style={{ textAlign: "right" }}>{x.km ?? <span className="hint">sem km</span>}</td>
          <td style={{ fontSize: 12.5 }}>{(x.oss || []).map((o: any) => <div key={o.os}><a href="#" onClick={e => { e.preventDefault(); abrirOS(o.os); }}>{o.externo || o.os}</a> · {cap(o.cliente)} · {cap(o.cidade)}</div>)}</td>
          <td style={{ textAlign: "right" }}>{!x.acima ? "—" : feito ? <span title={(x.lancado || []).map((a: any) => a.desc + " " + fmtMoeda(a.valor)).join("\n")} style={{ color: "var(--st-concluida)", fontWeight: 700 }}>✓ já lançado {fmtMoeda((x.lancado || []).reduce((s: number, a: any) => s + Number(a.valor || 0), 0))}</span>
            : <input value={val[k] ?? String(x.valor ?? "")} onChange={e => setVal({ ...val, [k]: e.target.value })} style={{ width: 90, textAlign: "right" }} />}</td>
          <td>{x.acima && !feito && <button className="btn sm ghost" onClick={() => aprovar([x])}>Aprovar</button>}</td>
        </tr>; })}</tbody></table></div>}
  </div>;
}

function TabelaKm() {
  const { toast } = useApp() as any;
  const [l, setL] = useState<any[]>([]); const [ed, setEd] = useState<Record<string, { km: string; fixo: string }>>({});
  const [nova, setNova] = useState({ cidade: "", uf: "PR", km: "", fixo: "" });
  const carregar = async () => { const { data } = await sb.from("mt_cidade_km").select("*").order("km"); setL(data || []); setEd({}); };
  useEffect(() => { carregar(); }, []);
  const salvar = async (cidade: string, uf: string, km: string, fixo: string) => {
    const { error } = await sb.rpc("mt_cidade_km_salvar", { p_cidade: cidade, p_uf: uf, p_km: Number(String(km).replace(",", ".")), p_fixo: fixo ? Number(String(fixo).replace(",", ".")) : null });
    if (error) toast(error.message); else { toast("Distância salva"); carregar(); }
  };
  return <div style={{ margin: "8px 0 14px", padding: 10, border: "1px solid var(--line)", borderRadius: 10 }}>
    <div className="hint" style={{ marginBottom: 6 }}>Km de ida da loja até a cidade. "Valor fixo" é o que a loja já paga para a cidade (ida e volta); sem valor fixo, vale km × 2 × R$ 1,50. As marcadas "estimativa" precisam de conferência.</div>
    <div style={{ maxHeight: 320, overflow: "auto" }}><table className="dl-tab"><thead><tr><th>Cidade</th><th>UF</th><th>Km (ida)</th><th>Valor fixo</th><th>Obs.</th><th></th></tr></thead>
      <tbody>{l.map(c => { const e = ed[c.cidade]; return <tr key={c.cidade}>
        <td>{cap(c.cidade)}</td><td>{c.uf}</td>
        <td><input value={e?.km ?? String(c.km)} onChange={x => setEd({ ...ed, [c.cidade]: { km: x.target.value, fixo: e?.fixo ?? String(c.valor_fixo ?? "") } })} style={{ width: 70 }} /></td>
        <td><input value={e?.fixo ?? String(c.valor_fixo ?? "")} onChange={x => setEd({ ...ed, [c.cidade]: { km: e?.km ?? String(c.km), fixo: x.target.value } })} style={{ width: 80 }} placeholder="—" /></td>
        <td className="hint">{c.obs}</td>
        <td>{e && <button className="btn sm" onClick={() => salvar(c.cidade, c.uf, e.km, e.fixo)}>Salvar</button>}</td></tr>; })}
        <tr><td><input value={nova.cidade} onChange={e => setNova({ ...nova, cidade: e.target.value })} placeholder="nova cidade" /></td>
          <td><input value={nova.uf} onChange={e => setNova({ ...nova, uf: e.target.value })} style={{ width: 44 }} /></td>
          <td><input value={nova.km} onChange={e => setNova({ ...nova, km: e.target.value })} style={{ width: 70 }} /></td>
          <td><input value={nova.fixo} onChange={e => setNova({ ...nova, fixo: e.target.value })} style={{ width: 80 }} /></td><td></td>
          <td><button className="btn sm" disabled={!nova.cidade || !nova.km} onClick={() => { salvar(nova.cidade, nova.uf, nova.km, nova.fixo); setNova({ cidade: "", uf: "PR", km: "", fixo: "" }); }}>Incluir</button></td></tr>
      </tbody></table></div>
  </div>;
}
