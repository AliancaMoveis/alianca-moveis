// Fábrica do projetado (Casa Brasileira, Luciane…) nas telas de agendamento da montagem.
// Cada selo pede a fábrica da sua O.S.; os pedidos feitos juntos vão numa consulta só (mt_fabricas) e ficam guardados.
import { useEffect, useState } from "react";
import { A } from "../lib/acoes";

const sabidas = new Map<number, string[]>();
const esperando = new Map<number, Set<(f: string[]) => void>>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function buscar() {
  timer = null;
  const lote = new Map(esperando); esperando.clear();
  const ids = [...lote.keys()];
  for (let i = 0; i < ids.length; i += 300) {
    const parte = ids.slice(i, i + 300);
    try {
      const r = await A.mtFabricas(parte) || {};
      parte.forEach(id => { const f = r[id] || []; sabidas.set(id, f); lote.get(id)?.forEach(cb => cb(f)); });
    } catch { /* sem a fábrica a tela segue igual; tenta de novo quando o selo reaparecer */ }
  }
}

function useFabrica(os: any, classe?: string): string {
  const id = classe === "projetado" || classe === "misto" ? Number(os) || 0 : 0;
  const [f, setF] = useState<{ id: number; l: string[] }>({ id: 0, l: [] });
  useEffect(() => {
    if (!id || sabidas.has(id)) return;
    const cb = (l: string[]) => setF({ id, l });
    if (!esperando.has(id)) esperando.set(id, new Set());
    esperando.get(id)!.add(cb);
    if (!timer) timer = setTimeout(buscar, 30);
    return () => { esperando.get(id)?.delete(cb); };
  }, [id]);
  return id ? (sabidas.get(id) || (f.id === id ? f.l : [])).join(" + ") : "";
}

const COR_FAB: Record<string, string> = { "Casa Brasileira": "#0f766e", Luciane: "#be185d" };

/** selo com o nome da fábrica; não mostra nada em linha pronta ou quando a venda não diz a fábrica */
export function Fabrica({ os, c, mini }: { os: any; c?: string; mini?: boolean }) {
  const f = useFabrica(os, c);
  if (!f) return null;
  return <span title={"Projetado da fábrica " + f} style={{ display: "inline-block", fontSize: mini ? 10.5 : 11.5, fontWeight: 800, lineHeight: 1.35, padding: mini ? "0 5px" : "1px 8px",
    borderRadius: 999, color: "#fff", background: COR_FAB[f] || "#486356", whiteSpace: "nowrap" }}>{f}</span>;
}
