// Montagem · POR QUE A ASSISTÊNCIA NASCEU. O motivo quem escreve é o montador, em texto livre,
// dentro do pedido de peça no Exact. Aqui a gestão lê esse texto junto com as fotos do problema
// e carimba de quem foi: projetista, montagem, fábrica ou cliente.
// Sem isso o número de assistências existe, mas ninguém sabe o que corrigir.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";

const CLASSES: [string, string, string][] = [
  ["projetista", "📐 Projetista", "#6a4bb8"],
  ["montagem", "🔧 Montagem", "#b8762b"],
  ["fabrica", "🏭 Fábrica", "#1f7a9c"],
  ["cliente", "🙋 Cliente / mudança", "#5c6370"],
  ["indefinido", "❓ A apurar", "#8a8f98"],
];
const COR: Record<string, string> = Object.fromEntries(CLASSES.map(([k, , c]) => [k, c]));
const ROT: Record<string, string> = Object.fromEntries(CLASSES.map(([k, n]) => [k, n]));

// palpite a partir do que o montador escreveu — é só um atalho, quem decide é a pessoa
function sugestao(itens: any[]): string {
  const t = itens.map(i => (i.motivo || "") + " " + (i.peca || "")).join(" ").toLowerCase();
  if (/projetista|erro de venda|n[ãa]o solicitou|pediram menos|pediu errado|errou na medida/.test(t)) return "projetista";
  if (/mudan[çc]a de projeto|cliente quer|segundo a cliente/.test(t)) return "cliente";
  if (/furac[ãa]o que eu fiz|que eu fiz|recorte/.test(t)) return "montagem";
  if (/faltou|n[ãa]o veio|n[ãa]o foi|danificad|rachad|batid|molhad|estufa|defeito|soltando|menor|cor errada|veio inox/.test(t)) return "fabrica";
  return "";
}

function Foto({ path }: { path: string }) {
  const [u, setU] = useState("");
  const [grande, setGrande] = useState(false);
  useEffect(() => { let vivo = true;
    sb.storage.from("montagem-analise").createSignedUrl(path, 3600).then(({ data }) => { if (vivo) setU(data?.signedUrl || ""); });
    return () => { vivo = false; }; }, [path]);
  if (!u) return <div className="am-f am-f-vazia" />;
  return <>
    <img className="am-f" src={u} alt="foto do problema" loading="lazy" onClick={() => setGrande(true)} />
    {grande && <div className="am-lupa" onClick={() => setGrande(false)}><img src={u} alt="foto do problema" /></div>}
  </>;
}

export function AssistMotivo() {
  const { toast, preset } = useApp() as any;
  const [lista, setLista] = useState<any[] | null>(null);
  const [dias, setDias] = useState(90);
  const [filtro, setFiltro] = useState("");
  const [proj, setProj] = useState(""); const [vend, setVend] = useState(""); const [linha, setLinha] = useState("");
  const [q, setQ] = useState("");
  const [obs, setObs] = useState<Record<number, string>>({});
  const [indo, setIndo] = useState(0);

  const carregar = async () => {
    const { data, error } = await sb.rpc("mt_assist_lista", { p_dias: dias });
    if (error) { toast(error.message); setLista([]); return; }
    setLista(data || []);
  };
  useEffect(() => { setLista(null); carregar(); }, [dias]);
  // veio da jornada do cliente clicando na assistência: já abre procurando aquela O.S.
  useEffect(() => { if (preset?.os) { setQ(String(preset.os)); setFiltro(""); setDias(365); } }, [preset?.os]);

  async function classificar(os: number, classe: string) {
    setIndo(os);
    const { error } = await sb.rpc("mt_assist_classificar", { p_os: os, p_classe: classe, p_obs: obs[os] || null });
    setIndo(0);
    if (error) return toast(error.message);
    toast("Responsabilidade registrada");
    setLista(l => (l || []).map(x => x.os === os ? { ...x, classe, classe_obs: obs[os] || null, classe_em: new Date().toISOString() } : x));
  }

  const vistas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (lista || []).filter(x => {
      if (filtro === "sem" && x.classe) return false;
      if (filtro && filtro !== "sem" && x.classe !== filtro) return false;
      if (proj && (x.projetista || "—") !== proj) return false;
      if (vend && (x.vendedor || "—") !== vend) return false;
      if (linha && (x.linha || "") !== linha) return false;
      if (t && !((x.cliente || "") + " " + (x.venda || "") + " " + String(x.os) + " " + (x.montador || "") + " " +
                 (x.itens || []).map((i: any) => i.motivo + " " + i.peca).join(" ")).toLowerCase().includes(t)) return false;
      return true;
    });
  }, [lista, filtro, q, proj, vend, linha]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { sem: 0 };
    (lista || []).forEach(x => { if (!x.classe) c.sem++; else c[x.classe] = (c[x.classe] || 0) + 1; });
    return c;
  }, [lista]);
  const itensTotal = (lista || []).reduce((s, x) => s + (x.itens || []).length, 0);
  const opcoes = (campo: string) => {
    const m = new Map<string, number>();
    (lista || []).forEach(x => { const v = x[campo] || "—"; m.set(v, (m.get(v) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };

  return <section className="view active">
    <style>{CSS}</style>
    <div className="view-head">
      <div><h2>🧩 Assistências: motivo e responsabilidade <span className="pill">{(lista || []).length} O.S. · {itensTotal} itens de peça</span></h2>
        <p className="hint">O texto do motivo é o que o montador escreveu no pedido de peça, dentro do Exact. As fotos são as que ele anexou ao problema.</p></div>
    </div>
    <div className="am-top">
      <input type="search" placeholder="🔎 Cliente, venda, montador, peça, motivo…" value={q} onChange={e => setQ(e.target.value)} />
      <select value={dias} onChange={e => setDias(Number(e.target.value))}>
        <option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option><option value={365}>Último ano</option>
      </select>
      <select value={proj} onChange={e => setProj(e.target.value)} title="Projetista do checklist">
        <option value="">Todos os projetistas</option>
        {opcoes("projetista").map(([v, n]) => <option key={v} value={v}>{v === "—" ? "sem projetista" : v} ({n})</option>)}
      </select>
      <select value={vend} onChange={e => setVend(e.target.value)} title="Vendedor da venda">
        <option value="">Todos os vendedores</option>
        {opcoes("vendedor").map(([v, n]) => <option key={v} value={v}>{v === "—" ? "sem vendedor" : v} ({n})</option>)}
      </select>
      <select value={linha} onChange={e => setLinha(e.target.value)} title="Linha pronta ou planejado">
        <option value="">Linha pronta e planejado</option>
        <option value="sim">🛋 Só linha pronta</option>
        <option value="nao">📐 Só planejado</option>
      </select>
      <div className="am-fil">
        <button className={filtro === "" ? "on" : ""} onClick={() => setFiltro("")}>Todas</button>
        <button className={filtro === "sem" ? "on" : ""} onClick={() => setFiltro("sem")}>A classificar<i>{contagem.sem || 0}</i></button>
        {CLASSES.map(([k, n]) => <button key={k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{n}<i>{contagem[k] || 0}</i></button>)}
      </div>
    </div>

    {lista === null ? <p className="hint">Carregando…</p> : vistas.length === 0 ? <p className="hint">Nada por aqui.</p> :
      vistas.map(x => {
        const sug = x.classe ? "" : sugestao(x.itens || []);
        return <div key={x.os} className="am-cx">
          <div className="am-cab">
            <div>
              <b>{x.cliente}</b>
              <small> · venda {x.venda} · O.S. {x.os} · montador {x.montador || "—"} · {new Date(x.criado).toLocaleDateString("pt-BR")}</small>
              <div className="am-ids">
                <span>{x.linha === "sim" ? "🛋 Linha pronta" : x.linha === "nao" ? "📐 Planejado" : "— linha não informada"}</span>
                <span title={x.projetista_fonte ? "fonte: " + x.projetista_fonte : ""}>📐 Checklist: <b>{x.projetista || "—"}</b>{x.incluido_por ? " · incluído por " + x.incluido_por : ""}</span>
                <span>💼 Vendedor: <b>{x.vendedor || "—"}</b></span>
              </div>
            </div>
            {x.classe ? <span className="am-sel" style={{ background: COR[x.classe] }}>{ROT[x.classe]}</span>
              : <span className="am-sel am-pend">a classificar</span>}
          </div>
          {x.notas && <div className="am-notas">{x.notas}</div>}

          <table className="am-tab"><thead><tr><th style={{ width: "45%" }}>O que o montador escreveu</th><th>Peça pedida</th></tr></thead>
            <tbody>{(x.itens || []).map((i: any, k: number) => <tr key={k}><td>{i.motivo || "—"}</td><td>{i.peca || "—"}</td></tr>)}</tbody></table>

          {(x.fotos || []).length > 0 && <div className="am-fotos">{(x.fotos || []).map((f: any, k: number) => <Foto key={k} path={f.path} />)}</div>}

          <div className="am-acao">
            <span className="am-lab">De quem foi?</span>
            {CLASSES.map(([k, n, c]) => <button key={k} disabled={indo === x.os}
              className={"am-b" + (x.classe === k ? " on" : "") + (sug === k ? " sug" : "")}
              style={x.classe === k ? { background: c, borderColor: c, color: "#fff" } : undefined}
              onClick={() => classificar(x.os, k)}>{n}</button>)}
            <input className="am-obs" placeholder="Observação (opcional)" value={obs[x.os] ?? x.classe_obs ?? ""}
              onChange={e => setObs(o => ({ ...o, [x.os]: e.target.value }))} />
          </div>
          {sug && <div className="am-sug">Sugestão pelo texto: <b>{ROT[sug]}</b> — confira antes de confirmar.</div>}
          {x.classe && <div className="am-quem">Marcado por {x.classe_quem || "—"} em {new Date(x.classe_em).toLocaleString("pt-BR")}{x.classe_obs ? " · " + x.classe_obs : ""}</div>}
        </div>;
      })}
  </section>;
}

const CSS = `
.am-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0 14px}
.am-top input[type=search]{flex:1;min-width:230px;padding:9px 12px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit}
.am-top select{padding:9px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit}
.am-fil{display:flex;gap:6px;flex-wrap:wrap}
.am-fil button{border:1px solid var(--line);background:var(--surface);color:var(--ink-soft);padding:6px 11px;border-radius:99px;font-size:12.5px;font-weight:600;cursor:pointer}
.am-fil button.on{background:var(--primary);color:var(--primary-ink);border-color:var(--primary)}
.am-fil button i{font-style:normal;opacity:.7;margin-left:5px}
.am-cx{border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:14px 16px;margin-bottom:14px}
.am-cab{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px}
.am-cab b{font-size:15.5px} .am-cab small{color:var(--ink-faint);font-size:12.5px}
.am-ids{display:flex;gap:14px;flex-wrap:wrap;margin-top:4px;font-size:12.5px;color:var(--ink-soft)}
.am-ids b{color:var(--ink)}
.am-sel{color:#fff;border-radius:99px;padding:4px 11px;font-size:12px;font-weight:700;white-space:nowrap}
.am-sel.am-pend{background:var(--surface-2);color:var(--ink-faint);border:1px dashed var(--line)}
.am-notas{background:var(--surface-2);border-radius:8px;padding:8px 11px;font-size:13px;color:var(--ink-soft);white-space:pre-wrap;margin-bottom:9px}
.am-tab{width:100%;border-collapse:collapse;font-size:13.5px;margin-bottom:10px}
.am-tab th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-faint);border-bottom:1px solid var(--line);padding:5px 7px}
.am-tab td{padding:7px;border-bottom:1px solid var(--line-soft);vertical-align:top}
.am-fotos{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:11px}
.am-f{width:116px;height:116px;object-fit:cover;border-radius:9px;border:1px solid var(--line);cursor:zoom-in;background:var(--surface-2)}
.am-f-vazia{cursor:default}
.am-lupa{position:fixed;inset:0;background:#000d;display:grid;place-items:center;z-index:70;cursor:zoom-out;padding:20px}
.am-lupa img{max-width:96vw;max-height:94vh;border-radius:10px}
.am-acao{display:flex;gap:7px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--line-soft);padding-top:11px}
.am-lab{font-size:12px;font-weight:700;color:var(--ink-faint);text-transform:uppercase;letter-spacing:.04em;margin-right:3px}
.am-b{border:1px solid var(--line);background:var(--surface-2);color:var(--ink);padding:7px 12px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer}
.am-b.sug{border-style:dashed;border-color:var(--primary)}
.am-obs{flex:1;min-width:180px;padding:7px 11px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:13px}
.am-sug{font-size:12px;color:var(--ink-faint);margin-top:7px}
.am-quem{font-size:12px;color:var(--ink-faint);margin-top:7px}
`;
