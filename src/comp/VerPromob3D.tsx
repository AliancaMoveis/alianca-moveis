// Carrega o visualizador 3D (three.js, ~600 kB) só quando alguém abre — o resto do 360 não fica mais pesado.
import { lazy, Suspense } from "react";
const VisualizadorPromob = lazy(() => import("./VisualizadorPromob"));
export default function VerPromob3D(p: { id?: string; os?: number; chamado?: string; ck3d?: string; refInicial?: string; onFechar: () => void; escolher?: (p: any) => void }) {
  return <Suspense fallback={<div style={{ position: "fixed", inset: 0, zIndex: 1200, background: "rgba(15,20,30,.8)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700 }}>Abrindo o 3D…</div>}>
    <VisualizadorPromob {...p} />
  </Suspense>;
}
