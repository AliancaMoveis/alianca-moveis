// 📷 Câmera dentro da própria página (29/12/2026).
// O <input capture> abre o APP de câmera do Android; em alguns celulares (ex.: o do Saymon) o sistema fecha o navegador
// enquanto a câmera está aberta e a foto se perde ("insuficiência de memória…"). Aqui a câmera roda dentro do 360.
// Sem suporte ou sem permissão, cai no app de câmera como antes.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const temCameraNaTela = () => !!(navigator.mediaDevices?.getUserMedia && window.isSecureContext);

/** vira FileList para quem já recebe a lista do <input> */
export function comoLista(fs: File[]): FileList {
  const dt = new DataTransfer(); fs.forEach(f => dt.items.add(f)); return dt.files;
}

export function CameraNaTela({ frente, fechar, pronto, falhou, varias }: { frente?: boolean; fechar: () => void; pronto: (fs: File[]) => void; falhou: () => void; varias?: boolean }) {
  const v = useRef<HTMLVideoElement>(null);
  const fluxo = useRef<MediaStream | null>(null);
  const [ok, setOk] = useState(false);
  const [tiradas, setTiradas] = useState<File[]>([]);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    let vivo = true;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: frente ? "user" : { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false })
      .then(st => { if (!vivo) { st.getTracks().forEach(t => t.stop()); return; } fluxo.current = st; if (v.current) { v.current.srcObject = st; v.current.play().catch(() => {}); } setOk(true); })
      .catch(() => { if (vivo) falhou(); });
    return () => { vivo = false; fluxo.current?.getTracks().forEach(t => t.stop()); };
  }, []);
  const parar = () => fluxo.current?.getTracks().forEach(t => t.stop());
  const bater = () => {
    const el = v.current; if (!el || !el.videoWidth) return;
    const esc = Math.min(1, 1600 / Math.max(el.videoWidth, el.videoHeight));
    const c = document.createElement("canvas"); c.width = Math.round(el.videoWidth * esc); c.height = Math.round(el.videoHeight * esc);
    const g = c.getContext("2d")!;
    if (frente) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(el, 0, 0, c.width, c.height);
    setFlash(true); setTimeout(() => setFlash(false), 120);
    c.toBlob(b => {
      if (!b) return;
      const f = new File([b], "foto-" + Date.now() + ".jpg", { type: "image/jpeg" });
      if (varias) setTiradas(t => [...t, f]); else { parar(); pronto([f]); }
    }, "image/jpeg", 0.85);
  };
  const concluir = () => { parar(); if (tiradas.length) pronto(tiradas); else fechar(); };
  return <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "#000", display: "flex", flexDirection: "column" }}>
    <div style={{ flex: 1, display: "grid", placeItems: "center", overflow: "hidden", position: "relative" }}>
      <video ref={v} playsInline muted style={{ width: "100%", height: "100%", objectFit: "contain", transform: frente ? "scaleX(-1)" : undefined }} />
      {!ok && <div style={{ position: "absolute", color: "#fff", fontSize: 16 }}>Abrindo a câmera…</div>}
      {flash && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: .7 }} />}
      {varias && tiradas.length > 0 && <div style={{ position: "absolute", top: 12, left: 12, background: "#1f9c4d", color: "#fff", fontWeight: 800, borderRadius: 20, padding: "6px 12px" }}>{tiradas.length} foto{tiradas.length > 1 ? "s" : ""}</div>}
    </div>
    <div style={{ display: "flex", gap: 12, padding: 16, justifyContent: "center", alignItems: "center", background: "#000" }}>
      <button type="button" onClick={() => { parar(); fechar(); }} style={{ padding: "14px 18px", fontSize: 16, borderRadius: 12, border: "1px solid #fff", background: "none", color: "#fff" }}>Cancelar</button>
      <button type="button" disabled={!ok} onClick={bater} aria-label="Tirar a foto" style={{ width: 74, height: 74, borderRadius: 37, border: "5px solid #fff", background: ok ? "#1f9c4d" : "#555" }} />
      {varias && <button type="button" onClick={concluir} style={{ padding: "14px 18px", fontSize: 16, fontWeight: 800, borderRadius: 12, border: 0, background: tiradas.length ? "#1f9c4d" : "#333", color: "#fff" }}>{tiradas.length ? "Pronto" : "Fechar"}</button>}
    </div>
  </div>;
}

/** botão "tirar foto": câmera dentro da página; se não der, o app de câmera de sempre */
export function BotaoCamera({ children, className, style, disabled, frente, varias, onFotos }: { children: ReactNode; className?: string; style?: CSSProperties; disabled?: boolean; frente?: boolean; varias?: boolean; onFotos: (fl: FileList) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [aberta, setAberta] = useState(false);
  const app = () => ref.current?.click();
  return <>
    <button type="button" className={className} style={style} disabled={disabled} onClick={() => temCameraNaTela() ? setAberta(true) : app()}>{children}</button>
    <input ref={ref} type="file" accept="image/*" capture={frente ? "user" : "environment"} multiple={varias} style={{ display: "none" }}
      onChange={e => { if (e.target.files?.length) onFotos(e.target.files); e.target.value = ""; }} />
    {aberta && <CameraNaTela frente={frente} varias={varias} fechar={() => setAberta(false)} pronto={fs => { setAberta(false); onFotos(comoLista(fs)); }} falhou={() => { setAberta(false); app(); }} />}
  </>;
}
