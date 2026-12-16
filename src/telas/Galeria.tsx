// GALERIA dos anúncios: Logos · Arquivos (fotos reais, materiais) · Gerados (IA) · Pessoas e vozes.
// Tudo no bucket privado "anuncios" (só quem vê anúncios). Gerar imagem/vídeo/narração pelo Runway (/api/midia).
import { IcA } from "../comp/IcA";
import { useEffect, useRef, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";
import { quando } from "./Orquestrador";
import Renderizador from "../comp/Renderizador";

export type Arq = { id: number; pasta: string; nome: string; tipo: string; path: string | null; mime: string | null; status: string; prompt: string | null; obs: string | null; erro: string | null; tarefa_id: number | null; pessoa_id: number | null; origem: string; modelo: string | null; agente_id: string | null; criado_por_nome: string | null; criado_em: string };
type Pessoa = { id: number; nome: string; cargo: string | null; foto_path: string | null; voz_path: string | null; voz_status: string; consentimento: any };

export async function midia(body: any) {
  const { data } = await sb.auth.getSession();
  const r = await fetch("/api/midia", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token || "") }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || "Falha na geração");
  return j;
}
const tipoDe = (mime: string) => mime.startsWith("image/") ? "imagem" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "outro";
const limpa = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.]+/g, "-").slice(-60);

// links temporários das peças (bucket privado)
export function useUrls(paths: (string | null)[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const chave = paths.filter(Boolean).join("|");
  useEffect(() => { const ps = paths.filter((p): p is string => !!p && !urls[p]); if (!ps.length) return;
    sb.storage.from("anuncios").createSignedUrls(ps, 3600).then(({ data }) => { if (data) setUrls(u => { const n = { ...u }; data.forEach((d: any) => { if (d.signedUrl && d.path) n[d.path] = d.signedUrl; }); return n; }); });
  }, [chave]);
  return urls;
}

export function Midia({ a, url, grande }: { a: Arq; url?: string; grande?: boolean }) {
  if (a.status === "gerando") return <div className="gl-ger"><span className="gl-spin" />gerando…</div>;
  if (a.status === "erro") return <div className="gl-ger err">erro{a.erro ? ": " + a.erro.slice(0, 80) : ""}</div>;
  if (!url) return <div className="gl-ger">…</div>;
  if (a.tipo === "imagem") return <img src={url} alt={a.nome} loading="lazy" />;
  if (a.tipo === "video") return <video src={url} controls={!!grande} muted loop playsInline autoPlay={!grande} />;
  if (a.tipo === "audio") return <audio src={url} controls />;
  return <a href={url} target="_blank" rel="noreferrer" className="gl-doc">{a.nome}</a>;
}

export function CartaoArquivo({ a, url, aoMudar, compacto }: { a: Arq; url?: string; aoMudar: () => void; compacto?: boolean }) {
  const { toast } = useApp() as any;
  const [ver, setVer] = useState(false); const [obs, setObs] = useState("");
  async function decidir(st: string) { const { error } = await sb.rpc("orq_arquivo_decidir", { p_id: a.id, p_status: st, p_obs: obs || null }); if (error) toast(error.message); else { toast(st === "aprovado" ? "Peça aprovada." : "Peça reprovada."); setVer(false); aoMudar(); } }
  async function apagar() { if (!confirm("Apagar este arquivo da galeria?")) return; const { data, error } = await sb.rpc("orq_arquivo_apagar", { p_id: a.id }); if (error) return toast(error.message); if (data) await sb.storage.from("anuncios").remove([data]); setVer(false); aoMudar(); }
  return <>
    <button className={"gl-card " + a.status + (compacto ? " cp" : "")} onClick={() => setVer(true)}>
      <div className="gl-mid"><Midia a={a} url={url} /></div>
      <div className="gl-inf"><b>{a.nome}</b><small>{a.origem === "ia" ? "" + (a.modelo || "IA") : "⬆ " + (a.criado_por_nome || "")} · {quando(a.criado_em)}</small>
        <span className={"gl-st " + a.status}>{a.status === "aprovado" ? "Aprovado" : a.status === "reprovado" ? "Reprovado" : a.status === "gerando" ? "Gerando" : a.status === "erro" ? "erro" : "para revisar"}</span></div>
    </button>
    {ver && <div className="oq-modal" onClick={e => { if (e.target === e.currentTarget) setVer(false); }}><div className="oq-mc gl-ver">
      <div className="oq-mh"><b>#{a.id} · {a.nome}</b><button onClick={() => setVer(false)}>Fechar</button></div>
      <div className="gl-grande"><Midia a={a} url={url} grande /></div>
      {a.prompt && <details><summary>Como foi criado</summary><pre className="gl-pre">{a.prompt}</pre></details>}
      {a.tarefa_id && <small>Da tarefa #{a.tarefa_id}{a.agente_id ? " · agente " + a.agente_id : ""}</small>}
      {a.obs && <div className="oq-obs">Obs.: {a.obs}</div>}
      <div className="oq-acoes">
        {url && <a className="btn ghost" href={url} target="_blank" rel="noreferrer" download>⬇ Baixar</a>}
        {a.status !== "gerando" && a.status !== "erro" && <>
          <input placeholder="Observação (o que mudar)" value={obs} onChange={e => setObs(e.target.value)} />
          <button className="btn primary" onClick={() => decidir("aprovado")}>Aprovar</button>
          <button className="btn ghost" onClick={() => decidir("reprovado")}>Reprovar</button>
        </>}
        <button className="btn danger" onClick={apagar}>Apagar</button>
      </div>
    </div></div>}
  </>;
}

export default function Galeria() {
  const { toast } = useApp() as any;
  const [aba, setAba] = useState<"gerados" | "arquivos" | "logos" | "pessoas">("gerados");
  const [arqs, setArqs] = useState<Arq[]>([]); const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [runway, setRunway] = useState<boolean | null>(null);
  const [subindo, setSubindo] = useState(false); const [gerar, setGerar] = useState<"" | "imagem" | "video" | "narracao">("");
  const inp = useRef<HTMLInputElement>(null);
  async function carregar() {
    const [a, p] = await Promise.all([sb.from("orq_arquivos").select("*").order("id", { ascending: false }).limit(300), sb.from("orq_pessoas").select("*").order("nome")]);
    if (a.error) toast(a.error.message); setArqs((a.data || []) as any); setPessoas((p.data || []) as any);
  }
  useEffect(() => { carregar(); fetch("/api/midia?acao=status").then(r => r.json()).then(j => setRunway(!!j.runway)).catch(() => setRunway(false)); }, []);
  // enquanto houver criação em andamento: atualiza a cada 10 s (o Renderizador transforma as artes em imagem)
  const gerando = arqs.some(a => a.status === "gerando");
  useEffect(() => { if (!gerando) return; const iv = setInterval(async () => { if (runway) { try { await midia({ acao: "verificar" }); } catch { /* */ } } carregar(); }, 10000); return () => clearInterval(iv); }, [gerando, runway]);
  const lista = arqs.filter(a => a.pasta === aba);
  const urls = useUrls([...lista.map(a => a.path), ...pessoas.map(p => p.voz_path), ...pessoas.map(p => p.foto_path)]);

  async function subir(files: FileList | null) {
    if (!files || !files.length || aba === "pessoas") return; setSubindo(true);
    for (const f of Array.from(files).slice(0, 20)) {
      if (f.size > 100 * 1024 * 1024) { toast(f.name + ": maior que 100 MB"); continue; }
      const path = `${aba}/${new Date().toISOString().slice(0, 7)}/${Date.now()}-${limpa(f.name)}`;
      const up = await sb.storage.from("anuncios").upload(path, f, { contentType: f.type || undefined });
      if (up.error) { toast(f.name + ": " + up.error.message); continue; }
      const { error } = await sb.rpc("orq_arquivo_salvar", { p_seg: null, p: { pasta: aba, nome: f.name, tipo: tipoDe(f.type || ""), path, mime: f.type, tamanho: f.size, origem: "upload", status: aba === "gerados" ? "pronto" : "aprovado" } });
      if (error) toast(error.message);
    }
    setSubindo(false); carregar();
  }

  const n = (p: string) => arqs.filter(a => a.pasta === p).length;
  return <div className="gl">
    <Renderizador aoTerminar={carregar} />
    <div className="gl-top">
      <div className="an-per">{([["gerados", "Gerados"], ["arquivos", "Arquivos"], ["logos", "Logos"], ["pessoas", "Pessoas e vozes"]] as const).map(([k, l]) => <button key={k} className={"chip" + (aba === k ? " on" : "")} onClick={() => setAba(k)}>{l} {k !== "pessoas" ? <small>({n(k)})</small> : <small>({pessoas.length})</small>}</button>)}</div>
      {aba !== "pessoas" && <div className="oq-botoes">
        <button className="btn" disabled={subindo} onClick={() => inp.current?.click()}>{subindo ? "Enviando…" : "⬆ Enviar arquivos"}</button>
        <input ref={inp} type="file" multiple hidden accept={aba === "logos" ? "image/*" : "image/*,video/*,audio/*,application/pdf"} onChange={e => { subir(e.target.files); e.target.value = ""; }} />
        <button className="btn primary" onClick={() => setGerar("imagem")}>Criar arte (Claude)</button>
        {runway && <button className="btn" onClick={() => setGerar("video")}>Gerar vídeo</button>}
        {runway && <button className="btn" onClick={() => setGerar("narracao")}>Gerar narração</button>}
      </div>}
    </div>
    {aba === "logos" && <p className="gl-dica">Suba o logo da Aliança (PNG com fundo transparente, de preferência). O Designer usa o logo mais recente como referência quando a peça pede marca.</p>}
    {aba === "arquivos" && <p className="gl-dica">Fotos reais dos produtos e ambientes, vídeos da loja, materiais. O Designer usa essas fotos como referência para não inventar móvel que a loja não vende.</p>}
    {aba === "pessoas" ? <Pessoas pessoas={pessoas} urls={urls} aoMudar={carregar} runway={!!runway} /> :
      <div className="gl-grid">{lista.map(a => <CartaoArquivo key={a.id} a={a} url={a.path ? urls[a.path] : undefined} aoMudar={carregar} />)}
        {!lista.length && <div className="dn-vazio">Nada aqui ainda.</div>}</div>}
    {gerar && <Gerar tipo={gerar} arqs={arqs} pessoas={pessoas} urls={urls} fechar={() => setGerar("")} aoFim={() => { setGerar(""); setAba("gerados"); carregar(); }} />}
  </div>;
}

function Gerar({ tipo, arqs, pessoas, urls, fechar, aoFim }: { tipo: "imagem" | "video" | "narracao"; arqs: Arq[]; pessoas: Pessoa[]; urls: Record<string, string>; fechar: () => void; aoFim: () => void }) {
  const { toast } = useApp() as any;
  const [anexos, setAnexos] = useState<{ id: number; url: string }[]>([]); const [anexando, setAnexando] = useState(false);
  async function anexar(files: FileList | null) {
    if (!files) return; setAnexando(true);
    for (const f of Array.from(files).slice(0, 4)) {
      if (!f.type.startsWith("image/")) { toast(f.name + ": envie imagem (JPG/PNG)"); continue; }
      const path = `arquivos/${new Date().toISOString().slice(0, 7)}/${Date.now()}-${limpa(f.name)}`;
      const up = await sb.storage.from("anuncios").upload(path, f, { contentType: f.type });
      if (up.error) { toast(up.error.message); continue; }
      const { data: id, error } = await sb.rpc("orq_arquivo_salvar", { p_seg: null, p: { pasta: "arquivos", nome: f.name, tipo: "imagem", path, mime: f.type, tamanho: f.size, origem: "upload", status: "aprovado" } });
      if (error) { toast(error.message); continue; }
      setAnexos(v => [...v, { id: Number(id), url: URL.createObjectURL(f) }]); setRefs(v => [...v, Number(id)].slice(-4));
    }
    setAnexando(false);
  }
  const [prompt, setPrompt] = useState(""); const [formato, setFormato] = useState(tipo === "video" ? "stories" : "feed");
  const [logo, setLogo] = useState(true); const [refs, setRefs] = useState<number[]>([]); const [img, setImg] = useState<number | null>(null);
  const [dur, setDur] = useState(5); const [pessoa, setPessoa] = useState<number | "">(""); const [env, setEnv] = useState(false);
  const imagens = arqs.filter(a => a.tipo === "imagem" && a.path && a.status !== "reprovado" && a.status !== "gerando" && a.pasta !== "logos");
  const comVoz = pessoas.filter(p => p.voz_status === "pronta" && p.voz_path);
  async function ir() {
    setEnv(true);
    try {
      const r = tipo === "imagem" ? await midia({ acao: "gerar_imagem", prompt, formato, usar_logo: logo, referencias: refs })
        : tipo === "video" ? await midia({ acao: "gerar_video", imagem_id: img, prompt, formato, duracao: dur })
        : await midia({ acao: "gerar_narracao", texto: prompt, pessoa_id: pessoa || null });
      toast(tipo === "imagem" ? "Arte criada pelo Claude: vira imagem em instantes na aba Gerados." : `Enviado${r.creditos != null ? ` (até ${r.creditos} créditos)` : ""}. Fica pronto em alguns minutos.`); aoFim();
    } catch (e: any) { toast(e.message); }
    setEnv(false);
  }
  return <div className="oq-modal" onClick={e => { if (e.target === e.currentTarget && !env) fechar(); }}><div className="oq-mc">
    <div className="oq-mh"><b>{tipo === "imagem" ? "Criar arte com o Claude" : tipo === "video" ? "Gerar vídeo a partir de uma imagem" : "Gerar narração"}</b><button onClick={fechar}>Fechar</button></div>
    {tipo === "video" && <><small>Escolha a imagem que vai ganhar movimento:</small>
      <div className="gl-esc">{imagens.slice(0, 30).map(a => <button key={a.id} className={"gl-mini" + (img === a.id ? " on" : "")} onClick={() => setImg(a.id)}>{a.path && urls[a.path] ? <img src={urls[a.path]} alt="" /> : "#" + a.id}</button>)}</div></>}
    {tipo === "imagem" && <p className="oq-mnota">O Claude monta a arte com a foto real do produto, o título, a chamada e o logo — como um designer faria no Canva. Ele não inventa foto: anexe ou escolha a foto do produto.</p>}
    <label>{tipo === "narracao" ? "Texto da narração (em português)" : tipo === "imagem" ? "O que a peça deve dizer e como deve ser" : "Descreva o movimento da câmera/cena"}
      <textarea rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder={tipo === "imagem" ? "Ex.: Cozinha planejada para stories. Título: Sua cozinha sob medida. Apoio: Projeto 3D grátis. Selo: Condição de Natal. Botão: Chame no WhatsApp. Fundo escuro elegante, destaque para a foto." : tipo === "video" ? "Ex.: slow dolly-in, soft morning light moving across the kitchen" : "Ex.: Cozinha planejada sob medida com o preço que cabe no seu bolso. Chama a gente no WhatsApp!"} /></label>
    {tipo !== "narracao" && <label>Formato<select value={formato} onChange={e => setFormato(e.target.value)}><option value="feed">Feed 4:5</option><option value="stories">Stories/Reels 9:16</option><option value="quadrado">Quadrado 1:1</option><option value="paisagem">Paisagem 16:9</option></select></label>}
    {tipo === "video" && <label>Duração (s)<input type="number" min={2} max={10} value={dur} onChange={e => setDur(+e.target.value)} /></label>}
    {tipo === "imagem" && <>
      <label className="gl-chk"><input type="checkbox" checked={logo} onChange={e => setLogo(e.target.checked)} /> Colocar o logo da Aliança (o mais recente da pasta Logos)</label>
      <div className="gl-anexo"><label className="btn">{anexando ? "Enviando…" : "Anexar foto"}<input type="file" accept="image/*" multiple hidden onChange={e => { anexar(e.target.files); e.target.value = ""; }} /></label><small>A foto anexada vai para a pasta Arquivos e já entra nesta arte.</small></div>
      <small>Fotos para usar na arte (até 4):</small>
      <div className="gl-esc">{anexos.map(a => <button key={"n" + a.id} className={"gl-mini" + (refs.includes(a.id) ? " on" : "")} onClick={() => setRefs(refs.includes(a.id) ? refs.filter(x => x !== a.id) : [...refs, a.id].slice(-4))}><img src={a.url} alt="" /></button>)}
        {imagens.filter(a => a.pasta === "arquivos" && !anexos.some(n => n.id === a.id)).slice(0, 30).map(a => <button key={a.id} className={"gl-mini" + (refs.includes(a.id) ? " on" : "")} onClick={() => setRefs(refs.includes(a.id) ? refs.filter(x => x !== a.id) : [...refs, a.id].slice(-4))}>{a.path && urls[a.path] ? <img src={urls[a.path]} alt="" /> : "#" + a.id}</button>)}
        {!imagens.some(a => a.pasta === "arquivos") && !anexos.length && <small className="gl-dica">Anexe a foto do produto acima ou suba em "Arquivos".</small>}</div></>}
    {tipo === "narracao" && <label>Voz<select value={pessoa} onChange={e => setPessoa(e.target.value ? +e.target.value : "")}><option value="">Voz padrão</option>{comVoz.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
    <div className="oq-acoes"><button className="btn primary" disabled={env || !prompt.trim() && tipo !== "video" || (tipo === "video" && !img)} onClick={ir}>{env ? "Enviando…" : "Gerar"}</button><span className="oq-mnota">{tipo === "imagem" ? "Usa a API do Claude (a mesma dos agentes)." : "Gasta créditos do Runway."}</span></div>
  </div></div>;
}

const TEXTO_LEITURA = "Eu autorizo a Aliança Móveis a usar a minha voz para criar narrações dos anúncios da loja. Esta gravação é a minha voz verdadeira, falada com calma e clareza, para que a inteligência artificial consiga reproduzir o meu jeito de falar.";
function Pessoas({ pessoas, urls, aoMudar, runway }: { pessoas: Pessoa[]; urls: Record<string, string>; aoMudar: () => void; runway: boolean }) {
  const { toast } = useApp() as any;
  const [nova, setNova] = useState(""); const [cargo, setCargo] = useState(""); const [sel, setSel] = useState<number | null>(null);
  async function criar() { if (!nova.trim()) return; const { error } = await sb.rpc("orq_pessoa_salvar", { p: { nome: nova.trim(), cargo: cargo.trim() || null } }); if (error) return toast(error.message); setNova(""); setCargo(""); aoMudar(); }
  return <div className="gl-pes">
    <div className="gl-nova"><input placeholder="Nome (ex.: Washington)" value={nova} onChange={e => setNova(e.target.value)} /><input placeholder="Cargo (ex.: proprietário)" value={cargo} onChange={e => setCargo(e.target.value)} /><button className="btn primary" onClick={criar} disabled={!nova.trim()}>+ Pessoa</button></div>
    <div className="gl-grid">{pessoas.map(p => <div key={p.id} className={"gl-pcard" + (sel === p.id ? " on" : "")}>
      <div className="gl-pav"><IcA n="mic" s={22} /></div><b>{p.nome}</b><small>{p.cargo || ""}</small>
      <span className={"gl-st " + (p.voz_status === "pronta" ? "aprovado" : p.voz_status === "revogada" ? "reprovado" : "")}>{p.voz_status === "pronta" ? "Voz autorizada" : p.voz_status === "revogada" ? "voz revogada" : "sem voz"}</span>
      {p.voz_path && p.voz_status === "pronta" && urls[p.voz_path] && <audio src={urls[p.voz_path]} controls />}
      {p.consentimento?.nome && p.voz_status === "pronta" && <small className="gl-dica">Autorizado por {p.consentimento.nome} em {new Date(p.consentimento.em).toLocaleDateString("pt-BR")}</small>}
      <button className="btn" onClick={() => setSel(sel === p.id ? null : p.id)}>{p.voz_status === "pronta" ? "Trocar a voz" : "Adicionar voz (gravar ou enviar arquivo)"}</button>
      {p.voz_status === "pronta" && <button className="btn danger" onClick={async () => { if (!confirm(`Revogar a voz de ${p.nome}? O áudio é apagado e a voz deixa de ser usada.`)) return; if (p.voz_path) await sb.storage.from("anuncios").remove([p.voz_path]); const { error } = await sb.rpc("orq_pessoa_salvar", { p: { id: p.id, voz_path: null, voz_status: "revogada" } }); if (error) toast(error.message); aoMudar(); }}>Revogar voz</button>}
      {sel === p.id && <GravarVoz p={p} fim={() => { setSel(null); aoMudar(); }} />}
    </div>)}</div>
    {!runway && <p className="gl-dica">As vozes ficam guardadas e autorizadas aqui. A narração com a voz da pessoa precisa de um serviço de voz (o Claude não gera áudio) — fica pronta para quando ligarem um.</p>}
  </div>;
}

function GravarVoz({ p, fim }: { p: Pessoa; fim: () => void }) {
  const { toast } = useApp() as any;
  const [gravando, setGravando] = useState(false); const [blob, setBlob] = useState<Blob | null>(null); const [seg, setSeg] = useState(0);
  const [nome, setNome] = useState(""); const [aceite, setAceite] = useState(false); const [env, setEnv] = useState(false);
  const rec = useRef<MediaRecorder | null>(null); const tm = useRef<any>(null);
  async function comecar() {
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); const r = new MediaRecorder(st); const ch: BlobPart[] = [];
      r.ondataavailable = e => ch.push(e.data); r.onstop = () => { st.getTracks().forEach(t => t.stop()); setBlob(new Blob(ch, { type: r.mimeType || "audio/webm" })); };
      r.start(); rec.current = r; setGravando(true); setSeg(0); tm.current = setInterval(() => setSeg(s => { if (s >= 29) parar(); return s + 1; }), 1000);
    } catch { toast("Não consegui acessar o microfone."); }
  }
  function parar() { clearInterval(tm.current); try { rec.current?.stop(); } catch { /* */ } setGravando(false); }
  async function salvar() {
    if (!blob || !aceite || !nome.trim()) return; setEnv(true);
    const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("mpeg") ? "mp3" : blob.type.includes("wav") ? "wav" : "webm";
    const path = `vozes/${p.id}-${Date.now()}.${ext}`;
    const up = await sb.storage.from("anuncios").upload(path, blob, { contentType: blob.type });
    if (up.error) { toast(up.error.message); setEnv(false); return; }
    const { error } = await sb.rpc("orq_pessoa_salvar", { p: { id: p.id, voz_path: path, voz_status: "pronta", consentimento: { nome: nome.trim(), em: new Date().toISOString(), texto: TEXTO_LEITURA, uso: "narração de anúncios da Aliança Móveis" } } });
    if (error) toast(error.message); else toast("Voz salva e autorizada.");
    setEnv(false); fim();
  }
  return <div className="gl-grav">
    <p><b>{p.nome}</b>, leia em voz alta, com calma (até 30 s):</p>
    <blockquote>{TEXTO_LEITURA}</blockquote>
    <div className="oq-acoes">{!gravando ? <button className="btn primary" onClick={comecar}>Gravar agora</button> : <button className="btn" onClick={parar}>Parar ({seg}s)</button>}
      <label className="btn">⬆ Enviar arquivo de áudio (MP3, WAV, M4A, OGG — até 30 s)<input type="file" accept="audio/*,.m4a,.ogg,.opus,.wav,.mp3" hidden onChange={e => { const f = e.target.files?.[0]; if (f) { if (f.size > 20 * 1024 * 1024) { toast("Arquivo grande demais (máx. 20 MB)."); return; } setBlob(f); } }} /></label></div>
    <small className="gl-dica">Pode ser um áudio de WhatsApp da própria pessoa, com a voz limpa, sem música nem barulho.</small>
    {blob && <audio src={URL.createObjectURL(blob)} controls />}
    <label>Nome de quem autoriza (a própria pessoa)<input value={nome} onChange={e => setNome(e.target.value)} placeholder={p.nome} /></label>
    <label className="gl-chk"><input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)} /> Eu, dono desta voz, autorizo o uso dela nas narrações dos anúncios da Aliança Móveis e sei que posso revogar a qualquer momento.</label>
    <button className="btn primary" disabled={!blob || !aceite || !nome.trim() || env} onClick={salvar}>{env ? "Salvando…" : "Salvar voz autorizada"}</button>
  </div>;
}
