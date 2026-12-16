// gravar áudio pelo celular ou computador: toca para gravar, toca de novo para terminar (até 3 min)
import { useEffect, useRef, useState } from "react";
export function useGravador(pronto: (f: File) => void, aviso: (t: string) => void) {
  const rec = useRef<{ mr: MediaRecorder; t: any; fora?: boolean } | null>(null); const [seg, setSeg] = useState(-1);
  const ult = useRef(pronto); ult.current = pronto;
  const parar = (fora = false) => { if (rec.current) { rec.current.fora = fora; clearInterval(rec.current.t); try { rec.current.mr.stop(); } catch { /* */ } } };
  useEffect(() => () => parar(true), []);
  const gravar = async () => {
    if (rec.current) return parar();
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/mp4", "audio/webm;codecs=opus"].find(x => MediaRecorder.isTypeSupported(x)), mr = new MediaRecorder(st, mime ? { mimeType: mime } : undefined), partes: Blob[] = [], ini = Date.now();
      mr.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
      mr.onstop = () => { const fora = rec.current?.fora; rec.current = null; st.getTracks().forEach(x => x.stop()); setSeg(-1);
        if (fora) return; if (Date.now() - ini < 900) { aviso("Áudio muito curto. Toque para gravar e toque de novo para terminar."); return; }
        const t = (mr.mimeType || "audio/webm").split(";")[0]; ult.current(new File(partes, "audio." + (t.includes("mp4") ? "m4a" : t.includes("ogg") ? "ogg" : "weba"), { type: t })); };
      rec.current = { mr, t: setInterval(() => { const s = Math.round((Date.now() - ini) / 1000); setSeg(s); if (s >= 180) parar(); }, 500) }; mr.start(); setSeg(0);
    } catch { aviso("Libere o microfone para este aplicativo nas permissões do celular"); }
  };
  return { gravando: seg >= 0, tempo: Math.floor(Math.max(0, seg) / 60) + ":" + String(Math.max(0, seg) % 60).padStart(2, "0"), gravar };
}
