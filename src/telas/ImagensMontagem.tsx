// Imagens da montagem — o Suporte Checklist (inclui a Vânia) e a Gestão completam as imagens que o montador vê.
// • Sobe imagens e PDFs extras no ticket de montagem: aparecem no app do montador junto com as da venda e no PDF da ficha.
// • Tira da montagem a imagem (JPEG/PNG) errada. PDF não sai. O original continua no checklist / Exact;
//   a imagem que o próprio suporte subiu é apagada de vez.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { FotoViewer } from "../comp/Fotos";

type Arq = { id: number; nome: string; mime: string; bucket: string; path: string; origem: string; oculto: boolean; por?: string; em?: string };
type Anexo = { nome: string; url: string; mime: string; chave: string; oculto: boolean };
const ehImg = (mime = "", nome = "") => /^image\//i.test(mime) || /\.(jpe?g|png|webp|gif)$/i.test(nome);
const TIPO: Record<string, string> = { assistencia: "Assistência", avulsa: "Avulsa" };
const CLASSE: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Projetado + linha pronta" };
const SIT: Record<string, string> = { ASSEMBLE_PENDING_SCHEDULE: "a agendar", ASSEMBLE_PENDING: "agendada", ASSEMBLE_WAITING_PARTS: "aguardando peça", ASSEMBLE_WAITING_ANALYSIS: "em análise",
  ASSEMBLE_TECHNICAL_ASSISTANCE: "assistência técnica", ASSEMBLE_APPROVED: "aprovada", ASSEMBLE_REJECTED: "devolvida", ASSEMBLE_FINALIZED: "finalizada", ASSEMBLE_CANCELLED: "cancelada", ASSEMBLE_SAIU: "encerrada" };
const sit = (s: string) => SIT[s] || s;
const oQueE = (o: any) => (TIPO[o.tipo] ? TIPO[o.tipo] + " · " : "") + (CLASSE[o.classe] || "");
/** ainda vai (ou pode voltar) para o montador */
const aberta = (s: string) => ["ASSEMBLE_PENDING_SCHEDULE", "ASSEMBLE_PENDING", "ASSEMBLE_WAITING_PARTS", "ASSEMBLE_TECHNICAL_ASSISTANCE", "ASSEMBLE_REJECTED"].includes(s);
const dataBR = (s?: string) => s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

export default function ImagensMontagem() {
  const { toast } = useApp() as any;
  const [q, setQ] = useState(""); const [res, setRes] = useState<any[] | null>(null); const [buscando, setBuscando] = useState(false);
  const [os, setOs] = useState<number | null>(null);
  const buscar = async () => {
    if (q.trim().length < 3) { toast("Digite pelo menos 3 letras ou números"); return; }
    setBuscando(true); try { const r = (await A.mtImgBuscar(q.trim())) || []; setRes(r); setOs(r.length === 1 ? r[0].os : null); } catch (e: any) { toast(e.message); } finally { setBuscando(false); }
  };
  return <div className="page">
    <h2 style={{ marginBottom: 4 }}>🖼 Imagens da montagem</h2>
    <div className="hint" style={{ marginBottom: 12, maxWidth: 760 }}>Vale para qualquer O.S. do cliente: projetado, linha pronta, assistência e avulsa. Suba a imagem ou o PDF que faltou (aparece no app do montador e no PDF da ficha) e tire a imagem errada. PDF não sai.</div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
      <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") buscar(); }} placeholder="Nome do cliente, CPF, telefone, nº da venda ou da O.S." style={{ flex: "1 1 320px", maxWidth: 480 }} />
      <button className="btn primary" disabled={buscando} onClick={buscar}>{buscando ? "Procurando…" : "🔎 Procurar"}</button>
    </div>
    {res && !res.length && <div className="card">Nenhuma O.S. de montagem encontrada.</div>}
    {res && res.length > 0 && !os && <div className="card" style={{ padding: 0 }}>
      {res.map(r => <div key={r.os} onClick={() => setOs(r.os)} style={{ padding: "10px 14px", borderBottom: "1px solid var(--line)", cursor: "pointer", display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <b>O.S. {r.os}</b><span>{r.cliente}</span><span className="hint">{oQueE(r)} · {sit(r.status)} · venda {r.venda || "—"}{r.titulo ? " · " + r.titulo : ""}</span>
        {r.extras > 0 && <span className="pill" style={{ fontSize: 11 }}>+{r.extras} extra{r.extras > 1 ? "s" : ""}</span>}
        {r.ocultas > 0 && <span className="pill" style={{ fontSize: 11 }}>{r.ocultas} tirada{r.ocultas > 1 ? "s" : ""}</span>}
      </div>)}
    </div>}
    {os && <>
      {res && res.length > 1 && <button className="btn ghost sm" style={{ marginBottom: 8 }} onClick={() => setOs(null)}>‹ outras O.S. encontradas ({res.length})</button>}
      <ImagensDaOs os={os} abrir={setOs} />
    </>}
  </div>;
}

/** as imagens de uma O.S.: o que o montador vê, o que foi tirado, e o botão de subir */
export function ImagensDaOs({ os, abrir: abrirOs }: { os: number; abrir?: (os: number) => void }) {
  const { toast } = useApp() as any;
  const [d, setD] = useState<any>(null); const [links, setLinks] = useState<Record<string, string>>({});
  const [trazendo, setTrazendo] = useState(false); const [subindo, setSubindo] = useState(0); const [ocup, setOcup] = useState("");
  const [ver, setVer] = useState<{ fotos: { url: string; nome: string }[]; i: number } | null>(null);
  const inp = useRef<HTMLInputElement>(null);
  // as outras O.S. do mesmo cliente (pelo CPF): o mesmo arquivo pode ir para várias de uma vez
  const [outras, setOutras] = useState<any[]>([]); const [junto, setJunto] = useState<number[]>([]); const [antigas, setAntigas] = useState(false);
  useEffect(() => { setOutras([]); setJunto([]); setAntigas(false); let vivo = true; A.mtImgDoCliente(os).then((l: any[]) => vivo && setOutras(l || [])).catch(() => null); return () => { vivo = false; }; }, [os]);
  const ler = async () => {
    const r = await A.mtImgLista(os); setD(r);
    const paths = (r?.arquivos || []).filter((a: Arq) => ehImg(a.mime, a.nome) || a.origem === "360").map((a: Arq) => a.path);
    setLinks(await A.mtImgLinks(paths));
  };
  // traz do Exact os arquivos da venda que o 360 ainda não guardou (o mesmo que o app do montador faz)
  const trazer = async () => {
    setTrazendo(true);
    try {
      for (let volta = 0; volta < 4; volta++) {
        const req = await A.mtImgCarregar(os); let r: any = null;
        for (let i = 0; i < 80 && !r; i++) { await new Promise(s => setTimeout(s, 2000)); r = await A.mtMeusArquivosResultado(req); }
        await ler();
        if (!r || r.erro || !Number(r.faltam)) { if (r?.erro) toast("Exact: " + r.erro); break; }
      }
    } catch (e: any) { toast(e.message); } finally { setTrazendo(false); }
  };
  useEffect(() => { setD(null); setLinks({}); ler().catch((e: any) => toast(e.message)).then(trazer); }, [os]);

  const subir = async (files: FileList | null) => {
    const l = Array.from(files || []).filter(f => /^image\//i.test(f.type) || f.type === "application/pdf" || /\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(f.name));
    if (!l.length) { toast("Escolha imagens (JPEG/PNG) ou PDF"); return; }
    const alvos = [os, ...junto]; let ok = 0; const faltou: string[] = [];
    setSubindo(l.length * alvos.length);
    for (const alvo of alvos) for (const f of l) { try { await A.mtImgSubir(alvo, f); ok++; } catch (e: any) { faltou.push(`${f.name} na O.S. ${alvo}: ${e.message}`); } finally { setSubindo(n => n - 1); } }
    if (faltou.length) alert("Não entrou:\n" + faltou.join("\n"));
    if (ok) toast(alvos.length > 1 ? `Adicionado em ${alvos.length} O.S. do cliente` : ok + " arquivo(s) adicionado(s) — já aparecem para o montador");
    setJunto([]);
    if (inp.current) inp.current.value = "";
    await ler();
  };
  const tirarArq = async (a: Arq, ocultar: boolean) => {
    const apaga = a.origem === "360" && ocultar;
    if (ocultar && !confirm(apaga ? `Apagar "${a.nome}", que o suporte subiu?` : `Tirar "${a.nome}" da montagem? O montador deixa de ver. O arquivo continua na venda e dá para devolver depois.`)) return;
    setOcup("a" + a.id);
    try { const r = await A.mtImgOcultar(os, a.id, ocultar); if (r === "apagada") await A.mtImgApagarArquivo(a.path); await ler(); }
    catch (e: any) { toast(e.message); } finally { setOcup(""); }
  };
  const tirarAnexo = async (x: Anexo, ocultar: boolean) => {
    if (ocultar && !confirm(`Tirar "${x.nome}" da montagem? O montador deixa de ver.`)) return;
    setOcup("x" + x.chave);
    try { await A.mtAnexoOcultar(os, x.chave, x.nome, ocultar); await ler(); } catch (e: any) { toast(e.message); } finally { setOcup(""); }
  };
  if (!d) return <div className="card">Carregando a O.S. {os}…</div>;
  const arqs: Arq[] = d.arquivos || []; const anexos: Anexo[] = d.anexos || [];
  const ab = outras.filter(o => aberta(o.status)), velhas = outras.filter(o => !aberta(o.status));
  const extras = arqs.filter(a => a.origem === "360");
  const daVenda = arqs.filter(a => a.origem !== "360");
  const visiveis = [...extras.filter(a => !a.oculto), ...daVenda.filter(a => !a.oculto && ehImg(a.mime, a.nome))].filter(a => links[a.path]);
  const abrir = (a: Arq) => { const i = visiveis.findIndex(v => v.path === a.path); if (i >= 0) setVer({ fotos: visiveis.map(v => ({ url: links[v.path], nome: v.nome })), i }); };
  const cartao = (a: Arq) => {
    const img = ehImg(a.mime, a.nome);
    return <div key={a.path} style={{ width: 150, border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden", background: "var(--surface)", opacity: a.oculto ? .5 : 1 }}>
      {img && links[a.path] ? <img src={links[a.path]} alt={a.nome} loading="lazy" onClick={() => !a.oculto && abrir(a)} style={{ width: 150, height: 120, objectFit: "cover", display: "block", cursor: a.oculto ? "default" : "zoom-in", filter: a.oculto ? "grayscale(1)" : undefined }} />
        : <a href={links[a.path] || undefined} target="_blank" rel="noreferrer" style={{ width: 150, height: 120, display: "grid", placeItems: "center", fontSize: 34, background: "var(--surface-2)", textDecoration: "none" }}>{img ? "🖼" : "📄"}</a>}
      <div style={{ padding: 6, fontSize: 11.5 }}>
        <div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={a.nome}>{a.nome}</div>
        <div className="hint" style={{ fontSize: 10.5 }}>{a.origem === "360" ? (img ? "➕ subida no 360" : "📄 PDF subido no 360") + (a.por ? " · " + a.por : "") : a.oculto ? "tirada" + (a.por ? " por " + a.por : "") + " " + dataBR(a.em) : img ? "da venda" : "PDF — não sai"}</div>
        {(img || a.origem === "360") && <button className="btn sm" style={{ marginTop: 4, width: "100%", fontSize: 11.5 }} disabled={ocup === "a" + a.id} onClick={() => tirarArq(a, !a.oculto)}>
          {a.oculto ? "↩ Devolver à montagem" : a.origem === "360" ? "🗑 Apagar" : "🚫 Tirar da montagem"}</button>}
      </div>
    </div>;
  };
  return <div className="card" style={{ padding: 16 }}>
    <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
      <b style={{ fontSize: 17 }}>O.S. {d.os} · {d.cliente}</b><span className="hint">venda {d.venda || "—"} · {sit(d.status)}{d.titulo ? " · " + d.titulo : ""}</span>
      {trazendo && <span className="hint">⏳ trazendo os arquivos da venda do Exact…</span>}
    </div>
    <div style={{ margin: "12px 0", padding: 12, border: "2px dashed var(--primary)", borderRadius: 12, background: "var(--surface-2)" }}>
      <b>➕ Imagens e PDFs extras para o montador</b>
      <div className="hint" style={{ margin: "2px 0 8px" }}>O que falta e ajuda o montador (imagem JPEG/PNG ou PDF, até 20 MB). Aparece no app dele, junto com os arquivos da venda, e no PDF da ficha da montagem.</div>
      {outras.length > 0 && <div className="im-outras">
        <b>Colocar também nas outras O.S. deste cliente? <small>(opcional)</small></b>
        {[...ab, ...(antigas ? velhas : [])].map(o => <div key={o.os}>
          <label><input type="checkbox" checked={junto.includes(o.os)} disabled={subindo > 0} onChange={() => setJunto(j => j.includes(o.os) ? j.filter(x => x !== o.os) : [...j, o.os])} />
            <span><b>O.S. {o.os}</b> {oQueE(o)} · {sit(o.status)} · venda {o.venda || "—"}</span></label>
          {abrirOs && <button className="btn ghost sm" onClick={() => abrirOs(o.os)}>Abrir</button>}</div>)}
        <div className="im-ac">
          {ab.length > 1 && <button className="btn ghost sm" onClick={() => setJunto(junto.length === ab.length ? [] : ab.map(o => o.os))}>{junto.length === ab.length ? "Desmarcar todas" : "Marcar todas em aberto"}</button>}
          {velhas.length > 0 && <button className="btn ghost sm" onClick={() => setAntigas(a => !a)}>{antigas ? "Esconder as encerradas" : `Ver as encerradas (${velhas.length})`}</button>}
        </div></div>}
      <input ref={inp} type="file" accept="image/*,application/pdf,.pdf" multiple style={{ display: "none" }} onChange={e => subir(e.target.files)} />
      <button className="btn primary" disabled={subindo > 0} onClick={() => inp.current?.click()}>{subindo > 0 ? `⏳ Subindo… faltam ${subindo}` : junto.length ? `📎 Escolher e colocar em ${junto.length + 1} O.S.` : "📎 Escolher imagens ou PDF"}</button>
      {extras.length > 0 && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>{extras.map(cartao)}</div>}
    </div>
    <b>🧾 Arquivos da venda</b>
    <div className="hint" style={{ marginBottom: 6 }}>{daVenda.length ? `${daVenda.filter(a => !a.oculto).length} que o montador vê${daVenda.some(a => a.oculto) ? ` · ${daVenda.filter(a => a.oculto).length} tirada(s)` : ""}` : trazendo ? "trazendo…" : "Esta venda não tem arquivo anexado no Exact."}</div>
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{daVenda.map(cartao)}</div>
    {anexos.length > 0 && <>
      <b style={{ display: "block", marginTop: 14 }}>📎 Anexos da O.S. no Exact</b>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
        {anexos.map(x => { const img = ehImg(x.mime, x.nome);
          return <div key={x.chave} style={{ display: "flex", gap: 6, alignItems: "center", border: "1px solid var(--line)", borderRadius: 8, padding: "4px 8px", opacity: x.oculto ? .55 : 1 }}>
            <a href={x.url} target="_blank" rel="noreferrer">{img ? "🖼" : "📄"} {x.nome}</a>
            {img ? <button className="btn ghost sm" disabled={ocup === "x" + x.chave} onClick={() => tirarAnexo(x, !x.oculto)}>{x.oculto ? "↩ devolver" : "🚫 tirar"}</button> : <span className="hint">PDF — não sai</span>}
          </div>; })}
      </div></>}
    <div className="hint" style={{ marginTop: 12 }}>O PDF da ficha é gerado pelo Exact: as imagens e os PDFs extras entram no final dele. Uma imagem tirada aqui some do app do montador, mas se ela já está dentro do PDF do Exact, só sai apagando no Exact.</div>
    {ver && <FotoViewer fotos={ver.fotos} inicio={ver.i} onFechar={() => setVer(null)} />}
  </div>;
}
