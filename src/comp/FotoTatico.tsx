// 📷 Foto do produto que está no cadastro do Tático. O Tático não abre para o 360, mas o relatório "Venda" do
// Exact traz, para cada item vendido, a foto do cadastro. O 360 guarda os itens (exact_venda_item) e, pelo código
// do produto, acha um item vendido com foto; a função exact-vendas (ação "foto") baixa uma vez e devolve o link.
// Produto que nunca foi vendido desde 2024 não tem foto por esse caminho.
import { useEffect, useState } from "react";
import { A } from "../lib/acoes";

const cache = new Map<string, string | null>(); // código → link (vale enquanto a tela está aberta)

export function useFotoTatico(codigo?: string | null) {
  const [url, setUrl] = useState<string | null | undefined>(codigo && cache.has(codigo) ? cache.get(codigo) : undefined);
  useEffect(() => {
    if (!codigo) { setUrl(null); return; }
    if (cache.has(codigo)) { setUrl(cache.get(codigo)); return; }
    let vivo = true; setUrl(undefined);
    (async () => {
      try {
        const m = await A.produtoFotoTatico([codigo]);
        const item = m?.[codigo];
        const u = item ? await A.exactFotoItem(Number(item)) : null;
        cache.set(codigo, u); if (vivo) setUrl(u);
      } catch { cache.set(codigo, null); if (vivo) setUrl(null); }
    })();
    return () => { vivo = false; };
  }, [codigo]);
  return url; // undefined = carregando · null = sem foto
}

export default function FotoTatico({ codigo, alt, className, style, legenda = true }: { codigo?: string | null; alt?: string; className?: string; style?: React.CSSProperties; legenda?: boolean }) {
  const url = useFotoTatico(codigo);
  if (url === undefined) return <div className={className} style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#999", fontSize: 12, minHeight: 80, ...style }}>carregando foto…</div>;
  if (!url) return null;
  return <div style={{ textAlign: "center" }}>
    <a href={url} target="_blank" rel="noreferrer" title="Abrir a foto em tamanho grande"><img className={className} src={url} alt={alt || ""} style={style} /></a>
    {legenda && <div style={{ fontSize: 11, color: "#1f9c7a", fontWeight: 700, marginTop: 2 }}>📷 foto do cadastro (Tático)</div>}
  </div>;
}
