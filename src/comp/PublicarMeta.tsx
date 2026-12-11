// 📤 Publicar no Meta (Orquestrador): cria a campanha de clique para WhatsApp TODA PAUSADA na conta da Aliança.
// O Lucas confere no Gerenciador de Anúncios e liga. Usa /api/plataformas (credenciais só no servidor).
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";

async function chamar(body: any, metodo: "GET" | "POST" = "POST", qs = "") {
  const { data } = await sb.auth.getSession();
  const r = await fetch("/api/plataformas" + qs, { method: metodo, headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token || "") }, ...(metodo === "POST" ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !j.recibos) throw new Error(j.erro || "Falha ao falar com a plataforma");
  return j;
}
export const statusPlataformas = () => chamar(null, "GET", "?acao=status");

// reduz a imagem para no máximo 1440px (JPEG) antes de enviar
function lerImagem(f: File): Promise<string> {
  return new Promise((ok, erro) => {
    const img = new Image(); const url = URL.createObjectURL(f);
    img.onload = () => { const m = 1440, k = Math.min(1, m / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.9)); };
    img.onerror = () => erro(new Error("Não consegui ler a imagem.")); img.src = url;
  });
}

export function ConexoesPlataformas() {
  const [st, setSt] = useState<any>(null); const [erro, setErro] = useState("");
  useEffect(() => { statusPlataformas().then(setSt).catch(e => setErro(e.message)); }, []);
  if (erro) return <div className="oq-con"><span className="ruim">⚠ Conexões: {erro}</span></div>;
  if (!st) return <div className="oq-con"><span>Conferindo conexões com Meta e Google…</span></div>;
  const m = st.meta || {}, g = st.google || {};
  const dias = m.token?.expira ? Math.round((+new Date(m.token.expira) - Date.now()) / 864e5) : null;
  return <div className="oq-con">
    <span className={m.ok ? "bom" : "ruim"}>Ⓜ Meta: {m.ok ? `${m.conta?.nome || "conta"}${m.conta?.ativa ? "" : " (conta inativa)"} · ${(m.paginas || []).map((p: any) => p.nome).join(", ") || "sem página"}${dias != null ? ` · token vence em ${dias} dia(s)` : m.token ? " · token sem vencimento" : ""}${m.token && !m.token.permissoes?.includes("ads_management") ? " · ⚠ sem permissão ads_management" : ""}` : m.configurado ? "erro — " + m.erro : "não configurado"}</span>
    <span className={g.ok ? "bom" : "ruim"}>Ⓖ Google: {g.ok ? `${g.conta?.nome || g.conta?.id}${g.conta?.gerente ? " (é conta gerente: use o ID da conta de anúncios)" : ""}` : g.configurado ? "erro — " + g.erro : "não configurado"}</span>
    {!g.ok && <button className="btn primary" onClick={async () => { try { const { data } = await sb.auth.getSession(); const r = await fetch("/api/google-oauth", { method: "POST", headers: { Authorization: "Bearer " + (data.session?.access_token || "") } }); const j = await r.json().catch(() => ({})); if (j.url) window.open(j.url, "_blank"); else alert(j.erro || "Não consegui abrir o Google."); } catch (e: any) { alert(e.message); } }}>Ⓖ Conectar Google</button>}
  </div>;
}

export function PublicarMeta({ tarefa, fechar, aoFim, pecas = [], urls = {} }: { tarefa: { id: number; titulo: string }; fechar: () => void; aoFim: () => void; pecas?: any[]; urls?: Record<string, string> }) {
  const [st, setSt] = useState<any>(null);
  const [nome, setNome] = useState(tarefa.titulo.slice(0, 80));
  const [pagina, setPagina] = useState("");
  const [orc, setOrc] = useState("50");
  const [zap, setZap] = useState(() => { try { return localStorage.getItem("a360-zap-anuncios") || ""; } catch { return ""; } });
  const [idade, setIdade] = useState<[number, number]>([22, 60]);
  const [raio, setRaio] = useState(17);
  const [busca, setBusca] = useState(""); const [achadas, setAchadas] = useState<any[]>([]); const [cidades, setCidades] = useState<any[]>([]);
  const [ads, setAds] = useState([{ texto: "", titulo: "", descricao: "" }]);
  const [img, setImg] = useState("");
  const [peca, setPeca] = useState<string>(() => (pecas.find((p: any) => p.status === "aprovado") || pecas[0])?.path || "");
  const [env, setEnv] = useState(false); const [res, setRes] = useState<any>(null); const [erro, setErro] = useState("");
  useEffect(() => { statusPlataformas().then(s => { setSt(s); const ps = s.meta?.paginas || []; const p = ps.find((x: any) => x.whatsapp) || ps[0]; if (p) setPagina(p.id); }).catch(e => setErro(e.message)); }, []);
  useEffect(() => { if (busca.trim().length < 3) { setAchadas([]); return; } const t = setTimeout(() => chamar(null, "GET", "?acao=cidades&q=" + encodeURIComponent(busca.trim())).then(setAchadas).catch(() => setAchadas([])), 400); return () => clearTimeout(t); }, [busca]);
  async function publicar() {
    setErro(""); setEnv(true);
    try { const r = await chamar({ acao: "meta_publicar", tarefa_id: tarefa.id, nome, page_id: pagina, orcamento_dia: Number(orc.replace(",", ".")), idade_min: idade[0], idade_max: idade[1], raio_km: raio, cidades, anuncios: ads, imagem_base64: img, imagem_path: img ? "" : peca, whatsapp: zap }); setRes(r); aoFim(); }
    catch (e: any) { setErro(e.message); }
    setEnv(false);
  }
  const paginas = st?.meta?.paginas || [];
  return <div className="oq-modal" onClick={e => { if (e.target === e.currentTarget && !env) fechar(); }}>
    <div className="oq-mc">
      <div className="oq-mh"><b>📤 Publicar no Meta — #{tarefa.id}</b><button onClick={fechar} disabled={env}>✕</button></div>
      {res ? <div className="oq-mres">
        <p className={res.ok ? "bom" : "ruim"}>{res.ok ? "✔ Campanha criada PAUSADA na conta da Aliança." : `⚠ ${res.status === "parcial" ? "Criada em parte" : "Não criada"}: ${res.erro}`}</p>
        <ul>{(res.recibos || []).map((r: any, i: number) => <li key={i}>{r.tipo}: {r.id}</li>)}</ul>
        {res.gerenciador && <a className="btn primary" href={res.gerenciador} target="_blank" rel="noreferrer">Abrir no Gerenciador de Anúncios</a>}
        <p className="oq-mnota">Confira público, orçamento e as peças no Gerenciador. Para ir ao ar, ative a campanha lá.</p>
      </div> : <>
        {!st && !erro && <div className="dn-vazio">Conectando ao Meta…</div>}
        {st && !st.meta?.ok && <div className="oq-obs">O Meta não está conectado: {st.meta?.erro || "configure as chaves no Vercel."}</div>}
        <label>Nome da campanha<input value={nome} onChange={e => setNome(e.target.value)} /></label>
        <div className="oq-m2">
          <label>Página (WhatsApp)<select value={pagina} onChange={e => setPagina(e.target.value)}><option value="">—</option>{paginas.map((p: any) => <option key={p.id} value={p.id}>{p.nome}{p.whatsapp ? ` · ${p.whatsapp}` : ""}</option>)}</select></label>
          <label>Orçamento por dia (R$)<input inputMode="decimal" value={orc} onChange={e => setOrc(e.target.value)} /></label>
        </div>
        {!paginas.find((p: any) => p.id === pagina)?.whatsapp && <label>WhatsApp dos anúncios (com 55 e DDD — o número da Kommo de anúncios)<input inputMode="tel" placeholder="5541999999999" value={zap} onChange={e => { setZap(e.target.value); try { localStorage.setItem("a360-zap-anuncios", e.target.value); } catch { /* */ } }} /></label>}
        <div className="oq-m2">
          <label>Idade<span className="oq-idade"><input type="number" min={18} max={65} value={idade[0]} onChange={e => setIdade([+e.target.value, idade[1]])} /> a <input type="number" min={18} max={65} value={idade[1]} onChange={e => setIdade([idade[0], +e.target.value])} /></span></label>
          <label>Raio em volta de cada cidade (km)<input type="number" min={10} max={80} value={raio} onChange={e => setRaio(+e.target.value)} /></label>
        </div>
        <label>Cidades<input placeholder="Digite: Curitiba, São José dos Pinhais…" value={busca} onChange={e => setBusca(e.target.value)} /></label>
        {achadas.length > 0 && <div className="oq-chips">{achadas.filter(a => !cidades.some(c => c.key === a.key)).map(a => <button key={a.key} className="chip" onClick={() => { setCidades([...cidades, a]); setBusca(""); }}>+ {a.nome}</button>)}</div>}
        <div className="oq-chips">{cidades.map(c => <button key={c.key} className="chip on" onClick={() => setCidades(cidades.filter(x => x.key !== c.key))}>{c.nome} ✕</button>)}</div>
        {ads.map((a, i) => <div key={i} className="oq-mad"><b>Variação {i + 1}</b>
          <textarea rows={3} placeholder="Texto principal (cole do Copywriter)" value={a.texto} onChange={e => setAds(ads.map((x, k) => k === i ? { ...x, texto: e.target.value } : x))} />
          <div className="oq-m2"><input placeholder="Título (até 40)" value={a.titulo} onChange={e => setAds(ads.map((x, k) => k === i ? { ...x, titulo: e.target.value } : x))} /><input placeholder="Descrição (opcional)" value={a.descricao} onChange={e => setAds(ads.map((x, k) => k === i ? { ...x, descricao: e.target.value } : x))} /></div>
          {ads.length > 1 && <button className="btn ghost" onClick={() => setAds(ads.filter((_, k) => k !== i))}>Remover variação</button>}
        </div>)}
        {ads.length < 5 && <button className="btn ghost" onClick={() => setAds([...ads, { texto: "", titulo: "", descricao: "" }])}>+ Variação</button>}
        {pecas.length > 0 && <><small>Peça da galeria (desta tarefa):</small><div className="gl-esc">{pecas.map((p: any) => <button key={p.id} className={"gl-mini" + (!img && peca === p.path ? " on" : "")} onClick={() => { setImg(""); setPeca(p.path); }}>{urls[p.path] ? <img src={urls[p.path]} alt="" /> : "#" + p.id}{p.status === "aprovado" && <i>✔</i>}</button>)}</div></>}
        <label>{pecas.length ? "Ou envie outra imagem" : "Imagem (foto real do produto/arte final)"}<input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; if (f) try { setImg(await lerImagem(f)); } catch (x: any) { setErro(x.message); } }} /></label>
        {img && <img src={img} alt="" className="oq-mimg" />}
        {erro && <div className="oq-obs">{erro}</div>}
        <div className="oq-acoes"><button className="btn primary" disabled={env || !st?.meta?.ok || (!img && !peca)} onClick={publicar}>{env ? "Criando no Meta…" : "Criar campanha PAUSADA"}</button><span className="oq-mnota">Nada vai ao ar: tudo é criado pausado.</span></div>
      </>}
    </div>
  </div>;
}
