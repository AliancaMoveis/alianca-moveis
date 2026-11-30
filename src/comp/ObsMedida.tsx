// Observação da medição — o recado que quem vai medir precisa ler antes de sair.
//
// De onde vem: do que o vendedor escreveu na venda (o 360 lê o cartão do Exact) ou de quem
// acompanha a medida aqui dentro (Supervisão de Medidas, Checklist, o próprio medidor).
//
// O caminho é sempre o mesmo: alguém escreve → a Supervisão de Medidas libera → aparece
// em destaque para quem vai medir, que marca que leu. Quem escreve é a Supervisão já sai
// liberada (ela é quem aprova; não faz sentido aprovar a si mesma).
import { useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { fmtDateTime } from "../lib/regras";

export type Obs = {
  texto: string; origem?: string; por?: string; em?: string;
  status?: "pendente" | "aprovada" | "recusada";
  decididoPor?: string; decididoEm?: string; motivo?: string;
  lidoPor?: string; lidoEm?: string;
};

/** as observações da medida já separadas — a mesma conta em toda tela, com o índice que o banco usa */
export function obsMedida(c: any) {
  const lista: Obs[] = ((c?.tratativa?.medida?.observacoes) || []) as Obs[];
  const com = lista.map((o, i) => ({ ...o, i }));
  const aprovadas = com.filter(o => o.status === "aprovada");
  return {
    todas: com,
    aprovadas,
    pendentes: com.filter(o => (o.status || "pendente") === "pendente"),
    recusadas: com.filter(o => o.status === "recusada"),
    naoLidas: aprovadas.filter(o => !o.lidoEm),
  };
}
/** tem observação liberada que quem mede ainda não leu? (para o selo no cartão) */
export const temObsNaoLida = (c: any) => obsMedida(c).naoLidas.length > 0;

const deOnde = (o: Obs) => o.origem === "exact" ? "escrito na venda (Exact)" : o.por || "360";

function Cartao({ o, cor, fundo, children, titulo }: { o: Obs; cor: string; fundo: string; titulo?: string; children?: any }) {
  return <div style={{ border: "1.5px solid " + cor, background: fundo, borderRadius: 10, padding: "8px 10px", marginTop: 6 }}>
    {titulo && <div style={{ fontSize: 11, fontWeight: 900, color: cor, letterSpacing: ".02em" }}>{titulo}</div>}
    <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.3, margin: "2px 0 3px", whiteSpace: "pre-wrap" }}>{o.texto}</div>
    <div style={{ fontSize: 11.5, opacity: .8 }}>{deOnde(o)}{o.em ? " · " + fmtDateTime(o.em) : ""}</div>
    {children}
  </div>;
}

/** O bloco das observações. Aparece na ficha do computador e na do celular — é a mesma regra nos dois. */
export function ObsMedida({ c, compacto }: { c: any; compacto?: boolean }) {
  const { R, executar: ex, toast } = useApp() as any;
  const [txt, setTxt] = useState("");
  const [abrir, setAbrir] = useState(false);
  const o = obsMedida(c);
  const sup = R.ehSupMedidas();
  const souMedidor = c.medidorId === R.currentUserId;
  const podeEscrever = sup || R.mySetores().includes("checklist") || R.ehGestao() || souMedidor;
  const etapa = R.etapaMedida(c);
  const encerrada = ["liberada", "cancelada", "fora"].includes(etapa);
  if (!o.todas.length && (!podeEscrever || encerrada)) return null;

  const enviar = async () => {
    const t = txt.trim();
    if (t.length < 4) { toast("Escreva a observação"); return; }
    const ok = await ex(() => A.medidaObsAdd(c.id, t), sup ? "Observação liberada para quem vai medir ✓" : "Observação enviada para a Supervisão de Medidas liberar");
    if (ok) { setTxt(""); setAbrir(false); }
  };

  return <div style={{ margin: compacto ? "8px 0" : "10px 0" }}>
    {/* o que já está valendo para quem mede */}
    {o.aprovadas.length > 0 && <div style={{ border: "2px solid #b45309", background: "rgba(180,83,9,.10)", borderRadius: 12, padding: "10px 12px" }}>
      <div style={{ fontWeight: 900, color: "#b45309", fontSize: 15 }}>⚠️ OBSERVAÇÃO DA MEDIÇÃO
        <span style={{ fontWeight: 700, fontSize: 12.5 }}> · leia antes de ir medir</span></div>
      {o.aprovadas.map(x => <Cartao key={x.i} o={x} cor="#b45309" fundo="rgba(180,83,9,.07)">
        {x.lidoEm
          ? <div style={{ fontSize: 11.5, marginTop: 4, color: "#1f7a3a", fontWeight: 700 }}>👀 lido por {x.lidoPor} em {fmtDateTime(x.lidoEm)}</div>
          : souMedidor
            ? <button type="button" className="btn primary sm" style={{ marginTop: 6 }}
                onClick={() => ex(() => A.medidaObsLida(c.id, x.i), "Marcado como lido ✓")}>👀 Li esta observação</button>
            : <div style={{ fontSize: 11.5, marginTop: 4, opacity: .8 }}>ainda não lida por quem vai medir</div>}
      </Cartao>)}
    </div>}

    {/* esperando a Supervisão de Medidas liberar — quem mede ainda não vê */}
    {o.pendentes.length > 0 && (sup || !souMedidor) && <div style={{ border: "1.5px dashed #1d6fd1", background: "rgba(29,111,209,.08)", borderRadius: 12, padding: "10px 12px", marginTop: 8 }}>
      <div style={{ fontWeight: 900, color: "#1d6fd1", fontSize: 14 }}>📝 {o.pendentes.length === 1 ? "Observação aguardando liberação" : o.pendentes.length + " observações aguardando liberação"}
        <span style={{ fontWeight: 700, fontSize: 12 }}> · quem vai medir ainda não vê</span></div>
      {o.pendentes.map(x => <Cartao key={x.i} o={x} cor="#1d6fd1" fundo="rgba(29,111,209,.07)">
        {sup ? <div style={{ display: "flex", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
          <button type="button" className="btn primary sm" onClick={() => ex(() => A.medidaObsDecidir(c.id, x.i, true), "Liberada — quem vai medir já vê ✓")}>✅ Liberar para quem mede</button>
          <button type="button" className="btn sm" onClick={() => { const m = prompt("Recusar esta observação. Motivo (opcional):", ""); if (m === null) return; ex(() => A.medidaObsDecidir(c.id, x.i, false, m.trim()), "Observação recusada"); }}>🚫 Recusar</button>
        </div> : <div style={{ fontSize: 11.5, marginTop: 4, opacity: .8 }}>a Supervisão de Medidas vai liberar</div>}
      </Cartao>)}
    </div>}

    {/* recusadas: só para quem acompanha, em letra miúda */}
    {sup && o.recusadas.length > 0 && <details style={{ marginTop: 6 }}>
      <summary style={{ cursor: "pointer", fontSize: 12, opacity: .75 }}>{o.recusadas.length} observação(ões) recusada(s)</summary>
      {o.recusadas.map(x => <div key={x.i} style={{ fontSize: 12, opacity: .75, marginTop: 4 }}>
        🚫 {x.texto} — {x.decididoPor}{x.motivo ? " · " + x.motivo : ""}</div>)}
    </details>}

    {/* escrever uma nova */}
    {podeEscrever && !encerrada && (abrir
      ? <div style={{ marginTop: 8 }}>
        <textarea rows={2} value={txt} onChange={e => setTxt(e.target.value)} style={{ width: "100%" }}
          placeholder="Ex.: remedir a cozinha completa — o projeto veio sem as medidas da parede do fogão" />
        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn primary sm" onClick={enviar}>{sup ? "Enviar para quem vai medir" : "Enviar para liberação"}</button>
          <button type="button" className="btn sm ghost" onClick={() => { setAbrir(false); setTxt(""); }}>cancelar</button>
        </div>
        <div style={{ fontSize: 11.5, opacity: .75, marginTop: 4 }}>
          {sup ? "Vai direto para quem está medindo, com aviso no celular." : "A Supervisão de Medidas libera e aí aparece para quem vai medir."}</div>
      </div>
      : <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => setAbrir(true)}>📝 Escrever observação para quem vai medir</button>)}
  </div>;
}
