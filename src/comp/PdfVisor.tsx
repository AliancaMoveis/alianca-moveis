// Mostra um PDF como imagens (pdf.js), em qualquer celular — o navegador do Android não abre PDF dentro de iframe,
// por isso o desenho do projeto às vezes "não aparecia" para o montador. Tem também o botão de baixar para o celular.
import { useEffect, useState } from "react";

async function paginas(b: Blob, largura: number, aoPagina: (url: string) => void, max = 30) {
  const pdfjs: any = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url" as any)).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await b.arrayBuffer()) }).promise;
  for (let p = 1; p <= Math.min(doc.numPages, max); p++) {
    const pg = await doc.getPage(p);
    const v0 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: Math.min(3, largura / v0.width) });
    const cv = document.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    aoPagina(cv.toDataURL("image/jpeg", 0.85));
  }
  return doc.numPages as number;
}

/** baixa o arquivo para o aparelho (link assinado de outro domínio não respeita "download": vai por blob) */
export async function baixarArquivo(url: string, nome: string) {
  const r = await fetch(url); if (!r.ok) throw new Error("Não consegui baixar o arquivo");
  const b = await r.blob();
  const u = URL.createObjectURL(b);
  const a = document.createElement("a"); a.href = u; a.download = /\.pdf$/i.test(nome) ? nome : nome + ".pdf";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}

export function PdfVisor({ url, nome }: { url: string; nome: string }) {
  const [pags, setPags] = useState<string[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [baixando, setBaixando] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true; setPags([]); setTotal(null); setErro("");
    (async () => {
      try {
        const r = await fetch(url); if (!r.ok) throw new Error("o arquivo não abriu (" + r.status + ")");
        const b = await r.blob();
        const n = await paginas(b, Math.min(1800, Math.max(900, window.innerWidth * 2)), u => { if (vivo) setPags(p => [...p, u]); });
        if (vivo) setTotal(n);
      } catch (e: any) { if (vivo) setErro(e?.message || "Não consegui mostrar o PDF"); }
    })();
    return () => { vivo = false; };
  }, [url]);
  const baixar = async () => { setBaixando(true); try { await baixarArquivo(url, nome); } catch (e: any) { setErro(e.message); } finally { setBaixando(false); } };
  const bt: any = { padding: "9px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "#fff", fontWeight: 800, fontSize: 13.5, cursor: "pointer" };
  return <div style={{ marginTop: 8 }}>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
      <button onClick={baixar} disabled={baixando} style={{ ...bt, background: "var(--primary)", color: "#fff", border: "none" }}>{baixando ? "⏳ Baixando…" : "⬇️ Baixar para o celular"}</button>
      <a href={url} target="_blank" rel="noreferrer" style={{ ...bt, textDecoration: "none", color: "inherit" }}>↗ Abrir em outra tela</a>
    </div>
    {erro && <div style={{ fontSize: 13, color: "var(--danger, #dc2626)" }}>{erro} — use "Baixar" ou "Abrir em outra tela".</div>}
    {!erro && !pags.length && <div style={{ fontSize: 13, color: "var(--ink-faint)" }}>⏳ Abrindo o desenho…</div>}
    {pags.map((p, i) => <img key={i} src={p} alt={`${nome} — página ${i + 1}`} onClick={() => setZoom(p)}
      style={{ width: "100%", display: "block", border: "1px solid var(--line)", borderRadius: 10, marginBottom: 8, background: "#fff", cursor: "zoom-in" }} />)}
    {total !== null && total > pags.length && <div style={{ fontSize: 12, color: "var(--ink-faint)" }}>Mostrando {pags.length} de {total} páginas — baixe para ver todas.</div>}
    {zoom && <div onClick={() => setZoom(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.92)", zIndex: 400, overflow: "auto", touchAction: "pinch-zoom" }}>
      <img src={zoom} alt={nome} style={{ width: "200%", maxWidth: "none", display: "block" }} />
      <div style={{ position: "fixed", top: 10, right: 10, color: "#fff", background: "rgba(0,0,0,.6)", borderRadius: 8, padding: "6px 10px", fontWeight: 800 }}>✕ fechar</div>
    </div>}
  </div>;
}
