/* Telas por cima (ficha da O.S., checklist…) no app: o "voltar" do celular fecha a tela de cima
   — arrastar da borda no iPhone e o botão/gesto de voltar no Android — em vez de sair do 360.
   E um cabeçalho que respeita o entalhe do iPhone (safe-area), com o botão de voltar sempre à mão. */
import { useEffect, useRef } from "react";

const pilha: { id: number; fechar: () => void }[] = [];
let seq = 0;
let ouvindo = false;
// ao voltar, fecha só as telas que ficaram "à frente" da entrada atual do histórico
// (a foto em tela cheia cuida do próprio histórico; voltar dela não fecha a ficha)
function ouvir() {
  if (ouvindo) return; ouvindo = true;
  window.addEventListener("popstate", () => {
    const atual = Number(history.state?.tela360 || 0);
    if (history.state?.fv) return;
    while (pilha.length && pilha[pilha.length - 1].id > atual) pilha.pop()!.fechar();
  });
}

/** devolve a função para fechar pelo botão (volta o histórico, que dispara o fechar) */
export function useVoltar(fechar: () => void) {
  const ref = useRef(fechar); ref.current = fechar;
  const id = useRef(0);
  useEffect(() => {
    ouvir();
    id.current = ++seq;
    pilha.push({ id: id.current, fechar: () => ref.current() });
    try { history.pushState({ tela360: id.current }, ""); } catch { /* */ }
    return () => {
      // fechou por outro caminho (sem ser o voltar): tira da pilha e consome a entrada do histórico
      const i = pilha.findIndex(x => x.id === id.current);
      if (i >= 0) { pilha.splice(i, 1); try { if (history.state?.tela360 === id.current) history.back(); } catch { /* */ } }
    };
  }, []);
  return () => {
    const i = pilha.findIndex(x => x.id === id.current);
    if (i >= 0 && history.state?.tela360 === id.current) history.back(); // o popstate fecha
    else { if (i >= 0) pilha.splice(i, 1); ref.current(); }
  };
}

export function TopoTela({ titulo, voltar, extra }: { titulo: any; voltar: () => void; extra?: any }) {
  return <div style={{ position: "sticky", top: 0, background: "#15233f", color: "#fff", zIndex: 2,
    padding: "calc(8px + env(safe-area-inset-top, 0px)) 10px 8px", display: "flex", alignItems: "center", gap: 8 }}>
    <button onClick={voltar} aria-label="Voltar"
      style={{ background: "rgba(255,255,255,.14)", border: 0, color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer",
        minHeight: 44, padding: "0 14px", borderRadius: 12, display: "flex", alignItems: "center", gap: 6 }}>‹ Voltar</button>
    <b style={{ fontSize: 15.5, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</b>
    {extra}
    <button onClick={voltar} aria-label="Fechar"
      style={{ background: "none", border: 0, color: "#fff", fontSize: 26, cursor: "pointer", minWidth: 44, minHeight: 44, lineHeight: 1 }}>✕</button>
  </div>;
}
