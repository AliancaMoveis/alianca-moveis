// Checklist de conclusão de montagem — o mesmo formulário em papel da Aliança, no celular do montador.
// 1) o montador confere os 13 itens, registra assistência/observações e assina;
// 2) passa o celular ao cliente: ele confere, marca "satisfeito"/"ciente", assina e tira a selfie.
// Sai um documento (imagem) que entra como foto da montagem: vai para a análise do 360 e para o Exact.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { sb } from "../lib/supabase";
import { Quadro, Selfie } from "../telas/Contrato";
import { useVoltar, TopoTela } from "./voltar";

export const ITENS_CONCLUSAO: { p: string; bom: "sim" | "nao" }[] = [
  { p: "Todos os produtos da O.S. foram montados?", bom: "sim" },
  { p: "O móvel está nivelado?", bom: "sim" },
  { p: "O móvel está devidamente fixado?", bom: "sim" },
  { p: "Portas estão alinhadas e fechando corretamente?", bom: "sim" },
  { p: "Gavetas estão abrindo e fechando corretamente?", bom: "sim" },
  { p: "Puxadores foram instalados e revisados?", bom: "sim" },
  { p: "Dobradiças foram reguladas e revisadas?", bom: "sim" },
  { p: "Corrediças foram reguladas e revisadas?", bom: "sim" },
  { p: "Existem parafusos aparentes indevidamente?", bom: "nao" },
  { p: "Tapa-furos/acabamentos foram colocados corretamente?", bom: "sim" },
  { p: "O móvel apresenta alguma avaria?", bom: "nao" },
  { p: "Foi necessário algum recorte/adaptação no local?", bom: "nao" },
  { p: "O local ficou limpo após a montagem?", bom: "sim" },
];
const DECL_MONT = "Declaro que realizei a conferência final da montagem, revisei os itens aplicáveis ao produto montado e registrei neste documento qualquer avaria, recorte, pendência ou necessidade de assistência identificada no local.";
const DECL_CLI = "Declaro que acompanhei a conferência final da montagem junto ao montador, conferi os itens acima e estou ciente da situação registrada neste checklist.";
const R_TXT: Record<string, string> = { sim: "Sim", nao: "Não", na: "N/A" };

const carregar = (src: string) => new Promise<HTMLImageElement>((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = src; });
function quebrar(g: CanvasRenderingContext2D, t: string, x: number, y: number, larg: number, alt: number) {
  const pal = t.split(" "); let l = "";
  for (const p of pal) { const n = l ? l + " " + p : p; if (g.measureText(n).width > larg && l) { g.fillText(l, x, y); y += alt; l = p; } else l = n; }
  if (l) { g.fillText(l, x, y); y += alt; }
  return y;
}

/** desenha o documento preenchido (A4 em pé, 1240 px) e devolve JPEG */
async function gerarDocumento(info: any, r: any): Promise<Blob> {
  const W = 1240, M = 60; const cv = document.createElement("canvas"); cv.width = W; cv.height = 2000;
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, W, cv.height); g.fillStyle = "#111";
  const faixa = (t: string, y: number) => { g.fillStyle = "#3b3f46"; g.fillRect(M, y, W - 2 * M, 34); g.fillStyle = "#fff"; g.font = "bold 20px Arial"; g.fillText(t, M + 12, y + 24); g.fillStyle = "#111"; return y + 48; };
  let y = 70;
  g.font = "bold 30px Arial"; g.fillText("ALIANÇA MÓVEIS", M, y); g.font = "bold 26px Arial"; g.textAlign = "right"; g.fillText("CHECKLIST DE CONCLUSÃO DE MONTAGEM", W - M, y); g.textAlign = "left";
  y += 26; g.font = "16px Arial"; g.fillStyle = "#555"; g.fillText("Comercial Paranaense de Móveis Ltda · registrado pelo aplicativo do montador (ALIANÇA 360)", M, y); g.fillStyle = "#111";
  y = faixa("IDENTIFICAÇÃO DA MONTAGEM", y + 20);
  g.font = "19px Arial";
  const lin = (a: string, b: string, x: number) => { g.font = "bold 19px Arial"; g.fillText(a, x, y); const w = g.measureText(a).width; g.font = "19px Arial"; g.fillText(b, x + w + 8, y); };
  lin("Cliente:", String(info.cliente || ""), M); lin("O.S.:", String(info.numero || ""), 860); y += 30;
  lin("Data:", r.data, M); lin("Venda:", String(info.venda || "—"), 420); lin("Tipo:", info.classe === "projetado" ? "Linha projetada" : info.classe === "misto" ? "Pronta + projetada" : "Linha pronta", 760); y += 30;
  lin("Montador responsável:", r.montador, M); y += 30;
  g.font = "17px Arial"; y = quebrar(g, "Endereço: " + (info.endereco || "—"), M, y, W - 2 * M, 24);
  y = faixa("CONFERÊNCIA FINAL DA MONTAGEM", y + 12);
  g.font = "17px Arial"; g.fillText("Declaro que revisei os seguintes pontos antes de finalizar a montagem.", M, y); y += 14;
  const cx = [W - M - 330, W - M - 220, W - M - 110];
  g.font = "bold 17px Arial"; g.fillText("Item verificado", M + 10, y + 26); ["Sim", "Não", "N/A"].forEach((t, i) => g.fillText(t, cx[i] + 30, y + 26)); y += 38;
  g.strokeStyle = "#999"; g.lineWidth = 1;
  r.itens.forEach((it: any, i: number) => {
    g.strokeRect(M, y, W - 2 * M, 36);
    const ruim = it.r !== "na" && it.r !== ITENS_CONCLUSAO[i].bom;
    g.font = "17px Arial"; g.fillStyle = ruim ? "#b42318" : "#111"; g.fillText(it.p, M + 10, y + 24); g.fillStyle = "#111";
    ["sim", "nao", "na"].forEach((k, j) => { g.strokeRect(cx[j] + 34, y + 8, 20, 20); if (it.r === k) { g.font = "bold 22px Arial"; g.fillStyle = ruim ? "#b42318" : "#2F86CC"; g.fillText("✕", cx[j] + 36, y + 26); g.fillStyle = "#111"; } });
    y += 36;
  });
  y = faixa("ASSISTÊNCIA / FINALIZAÇÃO", y + 16);
  g.font = "18px Arial"; y = quebrar(g, "Houve solicitação de assistência? " + (r.assistencia ? "SIM" : "Não") + (r.assistencia && r.assistencia_desc ? " — " + r.assistencia_desc : ""), M, y, W - 2 * M, 26);
  g.fillText("Finalização no aplicativo: ☑ Ordem finalizada   ☑ Fotos obrigatórias enviadas", M, y); y += 30;
  y = faixa("OBSERVAÇÕES GERAIS", y + 6);
  g.font = "18px Arial"; y = quebrar(g, r.obs || "—", M, y, W - 2 * M, 26);
  y = faixa("DECLARAÇÕES DE RESPONSABILIDADE", y + 10);
  const col = (W - 2 * M - 20) / 2, x2 = M + col + 20, y0 = y;
  g.font = "bold 19px Arial"; g.fillText("MONTADOR", M, y); g.fillText("CLIENTE", x2, y); y += 26;
  g.font = "15.5px Arial"; let ya = quebrar(g, DECL_MONT, M, y, col, 21); let yb = quebrar(g, DECL_CLI, x2, y, col, 21);
  g.font = "16px Arial";
  yb = quebrar(g, (r.satisfeito ? "☑" : "☐") + " Estou satisfeito(a) com a montagem realizada", x2, yb + 6, col, 22);
  yb = quebrar(g, (r.ciente ? "☑" : "☐") + " Estou ciente da assistência/pendência descrita, caso exista", x2, yb, col, 22);
  const am = await carregar(r.assinMontadorUrl), ac = await carregar(r.assinClienteUrl), se = await carregar(r.selfieUrl);
  const ys = Math.max(ya, yb) + 10, hs = 130;
  const enc = (img: HTMLImageElement, x: number, yy: number, w: number, h: number) => { const k = Math.min(w / img.width, h / img.height); g.drawImage(img, x, yy, img.width * k, img.height * k); };
  enc(am, M, ys, col, hs); enc(ac, x2, ys, col - 170, hs);
  g.beginPath(); g.moveTo(M, ys + hs + 4); g.lineTo(M + col, ys + hs + 4); g.moveTo(x2, ys + hs + 4); g.lineTo(x2 + col - 170, ys + hs + 4); g.stroke();
  g.font = "15px Arial"; g.fillText("Assinatura do montador · " + r.montador, M, ys + hs + 24); g.fillText("Assinatura do cliente · " + r.cliente_nome, x2, ys + hs + 24);
  enc(se, W - M - 150, ys - 6, 150, 190); g.strokeRect(W - M - 150, ys - 6, 150, 190); g.font = "13px Arial"; g.fillText("selfie do cliente", W - M - 140, ys + 200);
  y = ys + hs + 60;
  g.font = "14px Arial"; g.fillStyle = "#555";
  y = quebrar(g, `Registrado em ${r.data} às ${r.hora}${r.gps ? ` · localização ${r.gps.lat.toFixed(5)}, ${r.gps.lng.toFixed(5)} (±${Math.round(r.gps.prec || 0)} m)` : ""} · O.S. ${info.numero}`, M, y, W - 2 * M, 20);
  y = quebrar(g, "Página 1 de 1", W - M - 110, y, 200, 20); g.strokeStyle = "#ccc"; g.strokeRect(20, 20, W - 40, y + 0 - 20);
  const out = document.createElement("canvas"); out.width = W; out.height = y + 30; out.getContext("2d")!.drawImage(cv, 0, 0);
  return await new Promise<Blob>((ok) => out.toBlob(b => ok(b!), "image/jpeg", 0.85));
}

const btn = (cor: string, cheio = true): any => ({ flex: 1, minHeight: 48, borderRadius: 12, fontWeight: 800, fontSize: 16, cursor: "pointer",
  border: "2px solid " + cor, background: cheio ? cor : "transparent", color: cheio ? "#fff" : cor });

// 29/12/2026: celular com pouca memória — o Android fecha o 360 enquanto a câmera está aberta e tudo se perdia.
// Agora o preenchimento fica guardado no aparelho a cada toque e volta sozinho quando o app reabre.
export const RASCUNHO_ABERTO = "a360-conc-aberto";
const chaveRasc = (os: any) => "a360-conc-" + os;
function lerRasc(os: any): any { try { return JSON.parse(localStorage.getItem(chaveRasc(os)) || "null"); } catch { return null; } }
export function limparRascunho(os: any) { try { localStorage.removeItem(chaveRasc(os)); if (localStorage.getItem(RASCUNHO_ABERTO) === String(os)) localStorage.removeItem(RASCUNHO_ABERTO); } catch { /* ok */ } }

export function ChecklistConclusao({ info, montador, gps, fechar, salvo }: { info: any; montador: string; gps: () => Promise<any>; fechar: () => void; salvo: () => void }) {
  const { R, toast } = useApp() as any;
  const voltar = useVoltar(fechar);
  const rs = lerRasc(info.os) || {};
  const [etapa, setEtapa] = useState<1 | 2>(rs.etapa || 1);
  const [resp, setResp] = useState<string[]>(Array.isArray(rs.resp) && rs.resp.length === ITENS_CONCLUSAO.length ? rs.resp : ITENS_CONCLUSAO.map(() => ""));
  const [assist, setAssist] = useState<boolean | null>(rs.assist ?? null);
  const [assistDesc, setAssistDesc] = useState(rs.assistDesc || "");
  const [obs, setObs] = useState(rs.obs || "");
  const [assinM, setAssinM] = useState(rs.assinM || "");
  const [satisfeito, setSatisfeito] = useState(!!rs.satisfeito);
  const [ciente, setCiente] = useState(!!rs.ciente);
  const [nome, setNome] = useState(rs.nome || String(info.cliente || "").toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase()));
  const [assinC, setAssinC] = useState(rs.assinC || "");
  const [selfie, setSelfie] = useState(rs.selfie || "");
  const [voltou] = useState(!!rs.etapa);
  useEffect(() => { if (voltou) toast("Continuando de onde parou — o checklist ficou guardado"); }, []);
  // guarda tudo no aparelho a cada mudança (inclusive as assinaturas e a selfie)
  useEffect(() => {
    const d = { etapa, resp, assist, assistDesc, obs, assinM, satisfeito, ciente, nome, assinC, selfie };
    try { localStorage.setItem(chaveRasc(info.os), JSON.stringify(d)); localStorage.setItem(RASCUNHO_ABERTO, String(info.os)); }
    catch { try { localStorage.setItem(chaveRasc(info.os), JSON.stringify({ ...d, selfie: "" })); localStorage.setItem(RASCUNHO_ABERTO, String(info.os)); } catch { /* sem espaço */ } }
  }, [etapa, resp, assist, assistDesc, obs, assinM, satisfeito, ciente, nome, assinC, selfie]);
  const [indo, setIndo] = useState("");
  const problemas = ITENS_CONCLUSAO.filter((it, i) => resp[i] && resp[i] !== "na" && resp[i] !== it.bom).length;
  const falta1 = resp.some(r => !r) ? "Responda todos os itens" : assist === null ? "Diga se houve solicitação de assistência" : assist && !assistDesc.trim() ? "Descreva a assistência" : !assinM ? "Assine como montador" : "";
  const temPendencia = !!assist || problemas > 0;
  const falta2 = !satisfeito && !ciente ? "O cliente precisa marcar uma das declarações" : temPendencia && !ciente ? "Com pendência, o cliente marca que está ciente" : nome.trim().length < 3 ? "Nome de quem assina" : !assinC ? "Assinatura do cliente" : !selfie ? "Selfie do cliente" : "";
  const sub = async (dataUrl: string, nomeArq: string, tipo: string) => {
    const blob = await (await fetch(dataUrl)).blob();
    const path = `campo/${R.currentUserId}/${info.os}/conclusao/${Date.now()}-${nomeArq}`;
    const { error } = await sb.storage.from("montagem").upload(path, blob, { contentType: tipo, upsert: false });
    if (error) throw new Error("Não subiu: " + error.message); return path;
  };
  const salvar = async () => {
    setIndo("Gerando o documento assinado…");
    try {
      const g: any = (await gps()) || {};
      const agora = new Date();
      const r = { data: agora.toLocaleDateString("pt-BR"), hora: agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), montador,
        itens: ITENS_CONCLUSAO.map((it, i) => ({ p: it.p, r: resp[i] })), assistencia: !!assist, assistencia_desc: assistDesc.trim(), obs: obs.trim(),
        cliente_nome: nome.trim(), satisfeito, ciente, assinMontadorUrl: assinM, assinClienteUrl: assinC, selfieUrl: selfie, gps: g.lat ? g : null };
      const doc = await gerarDocumento(info, r);
      const docUrl = URL.createObjectURL(doc);
      setIndo("Enviando…");
      const [pM, pC, pS, pD] = await Promise.all([sub(assinM, "assinatura-montador.png", "image/png"), sub(assinC, "assinatura-cliente.png", "image/png"),
        sub(selfie, "selfie-cliente.jpg", "image/jpeg"), sub(docUrl, "checklist-assinado.jpg", "image/jpeg")]);
      URL.revokeObjectURL(docUrl);
      await A.mtConclusaoSalvar(info.os, { itens: r.itens, assistencia: r.assistencia, assistencia_desc: r.assistencia_desc, obs: r.obs, cliente_nome: r.cliente_nome,
        satisfeito, ciente, assin_montador: pM, assin_cliente: pC, selfie: pS, documento: pD, lat: g.lat, lng: g.lng, prec: g.prec });
      limparRascunho(info.os); toast("✍️ Checklist assinado pelo cliente"); salvo();
    } catch (e: any) { toast(e.message); setIndo(""); }
  };
  const card: any = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: 12, marginBottom: 10 };
  return <div style={{ position: "fixed", inset: 0, background: "var(--bg)", zIndex: 400, overflow: "auto" }}>
    <TopoTela titulo={"Checklist · " + (etapa === 1 ? "1/2 Montador" : "2/2 Cliente")} voltar={etapa === 2 ? () => setEtapa(1) : voltar} />
    <div style={{ padding: 12, maxWidth: 640, margin: "0 auto" }}>
      {indo ? <div style={{ ...card, textAlign: "center", fontWeight: 800, padding: 30 }}>{indo}</div> : etapa === 1 ? <>
        <div style={card}><b>{info.cliente}</b><div style={{ color: "var(--ink-soft)", fontSize: 13 }}>O.S. {info.numero} · montador {montador}</div></div>
        <div style={card}>
          <b>Conferência final da montagem</b>
          <div style={{ color: "var(--ink-soft)", fontSize: 12.5, marginBottom: 6 }}>Revise cada ponto antes de finalizar.</div>
          {ITENS_CONCLUSAO.map((it, i) => <div key={i} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
            <div style={{ fontWeight: 700, fontSize: 14.5, color: resp[i] && resp[i] !== "na" && resp[i] !== it.bom ? "#c0392b" : "var(--ink)" }}>{i + 1}. {it.p}</div>
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>{(["sim", "nao", "na"] as const).map(k =>
              <button key={k} onClick={() => setResp(r => r.map((v, j) => j === i ? k : v))} style={{ ...btn(k === it.bom ? "#1f9c4d" : k === "na" ? "#6b7280" : "#c0392b", resp[i] === k), minHeight: 40, fontSize: 15 }}>{R_TXT[k]}</button>)}</div>
          </div>)}
        </div>
        <div style={card}>
          <b>Houve solicitação de assistência?</b>
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <button style={btn("#1f9c4d", assist === false)} onClick={() => setAssist(false)}>Não</button>
            <button style={btn("#c0392b", assist === true)} onClick={() => setAssist(true)}>Sim</button></div>
          {assist && <textarea value={assistDesc} onChange={e => setAssistDesc(e.target.value)} rows={2} placeholder="Descrição da assistência / pendência"
            style={{ width: "100%", marginTop: 8, padding: 8, borderRadius: 10, border: "1px solid var(--line)", fontSize: 15, background: "var(--surface)", color: "var(--ink)" }} />}
          <div style={{ marginTop: 10 }}><b>Observações gerais</b></div>
          <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder="Opcional"
            style={{ width: "100%", marginTop: 6, padding: 8, borderRadius: 10, border: "1px solid var(--line)", fontSize: 15, background: "var(--surface)", color: "var(--ink)" }} />
        </div>
        <div style={{ ...card, background: "#fff", color: "#111" }}>
          <b>Montador</b><div style={{ fontSize: 13, margin: "4px 0 8px" }}>{DECL_MONT}</div>
          <Quadro onMudar={setAssinM} />
        </div>
        <button style={{ ...btn("#006A3E"), width: "100%", minHeight: 58, opacity: falta1 ? .5 : 1 }} onClick={() => { if (falta1) { toast(falta1); return; } setEtapa(2); window.scrollTo(0, 0); }}>
          Passar o celular para o cliente →</button>
        {falta1 && <div style={{ textAlign: "center", color: "var(--ink-soft)", fontSize: 13, marginTop: 6 }}>{falta1}</div>}
      </> : <div style={{ color: "#111" }}>
        <div style={{ ...card, background: "#fff" }}>
          <div style={{ fontSize: 17, fontWeight: 900 }}>Olá! Confira a sua montagem</div>
          <div style={{ fontSize: 13.5, color: "#444", marginTop: 4 }}>O montador {montador.split(" ")[0]} registrou a conferência abaixo. Leia, marque a declaração, assine e tire uma selfie.</div>
          {ITENS_CONCLUSAO.map((it, i) => { const ruim = resp[i] !== "na" && resp[i] !== it.bom; return <div key={i} style={{ display: "flex", gap: 8, borderTop: "1px solid #eee", padding: "6px 0", fontSize: 14 }}>
            <span style={{ flex: 1, color: ruim ? "#b42318" : "#111" }}>{it.p}</span><b style={{ color: ruim ? "#b42318" : resp[i] === "na" ? "#6b7280" : "#1f7a3f" }}>{R_TXT[resp[i]]}</b></div>; })}
          {assist && <div style={{ marginTop: 8, color: "#b42318", fontWeight: 700 }}>Assistência / pendência: {assistDesc}</div>}
          {obs && <div style={{ marginTop: 6 }}>Observações: {obs}</div>}
        </div>
        <div style={{ ...card, background: "#fff" }}>
          <b>Cliente</b><div style={{ fontSize: 13, margin: "4px 0 8px" }}>{DECL_CLI}</div>
          <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 15.5, padding: "8px 0" }}><input type="checkbox" checked={satisfeito} onChange={e => setSatisfeito(e.target.checked)} style={{ width: 24, height: 24 }} /> Estou satisfeito(a) com a montagem realizada</label>
          <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 15.5, padding: "8px 0" }}><input type="checkbox" checked={ciente} onChange={e => setCiente(e.target.checked)} style={{ width: 24, height: 24 }} /> Estou ciente da assistência/pendência descrita, caso exista</label>
          <div style={{ marginTop: 8, fontWeight: 700 }}>Nome de quem assina</div>
          <input value={nome} onChange={e => setNome(e.target.value)} style={{ width: "100%", minHeight: 44, fontSize: 16, padding: 8, borderRadius: 10, border: "1px solid #ccc", marginBottom: 10 }} />
          <Quadro onMudar={setAssinC} />
          <div style={{ marginTop: 12, fontWeight: 700 }}>Selfie</div>
          <Selfie valor={selfie} onMudar={setSelfie} />
        </div>
        <button style={{ ...btn("#1f9c4d"), width: "100%", minHeight: 58, opacity: falta2 ? .5 : 1 }} onClick={() => { if (falta2) { toast(falta2); return; } salvar(); }}>✍️ Assinar e concluir</button>
        {falta2 && <div style={{ textAlign: "center", color: "var(--ink-soft)", fontSize: 13, marginTop: 6 }}>{falta2}</div>}
        <div style={{ fontSize: 12, color: "#666", textAlign: "center", marginTop: 8 }}>Ficam registrados o nome, a assinatura, a selfie, a data, a hora e a localização.</div>
      </div>}
    </div>
  </div>;
}
