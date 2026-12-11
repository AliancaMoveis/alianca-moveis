// Transforma as artes montadas pelo Claude (SVG na galeria) em PNG, no navegador de quem estiver com o 360 aberto.
// Fica montado no Orquestrador, na Sala de operação e na Galeria; confere a cada 10 s.
import { useEffect, useRef } from "react";
import { sb } from "../lib/supabase";

const paraDataUrl = (b: Blob) => new Promise<string>((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = erro; r.readAsDataURL(b); });

async function renderizar(a: { id: number; fonte_path: string; path: string | null }) {
  const { data: u } = await sb.storage.from("anuncios").createSignedUrl(a.fonte_path, 600);
  if (!u?.signedUrl) throw new Error("arte não encontrada");
  let svg = await (await fetch(u.signedUrl)).text();
  // troca ref:ID pela imagem embutida (o navegador não carrega link externo dentro de SVG desenhado no canvas)
  const ids = [...new Set([...svg.matchAll(/ref:(\d+)/g)].map(m => Number(m[1])))];
  if (ids.length) {
    const { data: fs } = await sb.from("orq_arquivos").select("id,path").in("id", ids);
    for (const f of fs || []) {
      if (!f.path) continue;
      const { data: s } = await sb.storage.from("anuncios").createSignedUrl(f.path, 600);
      if (!s?.signedUrl) continue;
      const d = await paraDataUrl(await (await fetch(s.signedUrl)).blob());
      svg = svg.split(`ref:${f.id}"`).join(d + '"').split(`ref:${f.id}'`).join(d + "'");
    }
  }
  const w = Number((svg.match(/<svg[^>]*\swidth="(\d+)/) || [])[1]) || 1080, h = Number((svg.match(/<svg[^>]*\sheight="(\d+)/) || [])[1]) || 1350;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  await new Promise<void>((ok, erro) => { img.onload = () => ok(); img.onerror = () => erro(new Error("SVG inválido")); img.src = url; });
  if (document.fonts?.ready) await document.fonts.ready;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!; g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  URL.revokeObjectURL(url);
  const png: Blob = await new Promise((ok, erro) => c.toBlob(b => (b ? ok(b) : erro(new Error("falha ao gerar PNG"))), "image/png"));
  const path = a.fonte_path.replace(/\.svg$/i, ".png");
  const up = await sb.storage.from("anuncios").upload(path, png, { contentType: "image/png", upsert: true });
  if (up.error) throw up.error;
  const { error } = await sb.rpc("orq_arquivo_salvar", { p_seg: null, p: { id: a.id, status: "pronto", path, mime: "image/png", tamanho: png.size } });
  if (error) throw error;
}

export default function Renderizador({ aoTerminar }: { aoTerminar?: () => void }) {
  const ocupado = useRef(false); const falhas = useRef<Record<number, number>>({});
  useEffect(() => {
    const rodar = async () => {
      if (ocupado.current) return; ocupado.current = true;
      try {
        const { data } = await sb.from("orq_arquivos").select("id,fonte_path,path").eq("status", "gerando").not("fonte_path", "is", null).limit(5);
        let feito = false;
        for (const a of data || []) {
          if ((falhas.current[a.id] || 0) >= 3) continue;
          try { await renderizar(a as any); feito = true; }
          catch (e: any) { falhas.current[a.id] = (falhas.current[a.id] || 0) + 1; if (falhas.current[a.id] >= 3) await sb.rpc("orq_arquivo_salvar", { p_seg: null, p: { id: a.id, status: "erro", erro: "Não consegui transformar a arte em imagem: " + (e?.message || "erro") } }); }
        }
        if (feito) aoTerminar?.();
      } finally { ocupado.current = false; }
    };
    rodar(); const iv = setInterval(rodar, 10000); return () => clearInterval(iv);
  }, []);
  return null;
}
