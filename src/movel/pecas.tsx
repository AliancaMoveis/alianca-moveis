// Peças do desenho do aplicativo (ordem aprovada em 15/12/2026), usadas em todas as telas iniciais e painéis:
// saudação → o que fazer agora (cartão verde com o botão) → números → listas. Só desenho: nenhuma conta é feita aqui.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../estado";
import { DESENHOS } from "./desenhos";

const primeiro = (n: string) => (n || "").replace(/^(Consultora?|Vendedora?|Projetista|Suporte)\s+—\s+/, "").split(" ")[0];
const vazioNum = (v: any) => v === undefined || v === null || isNaN(Number(v)) ? 0 : Number(v);
export const plural = (n: number, um: string, varios: string) => n + " " + (n === 1 ? um : varios);

/** data, "Olá, Nome" e o resumo do dia em uma linha */
export function Saudacao({ resumo }: { resumo?: ReactNode }) {
  const { R } = useApp() as any;
  const u = R.me();
  const nome = primeiro(u?.nome || "");
  const data = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", "").replace(/^./, c => c.toUpperCase());
  return <div className="pc-ola"><div><small>{data}</small><h1>{nome ? "Olá, " + nome : "Olá"}</h1>{resumo ? <p>{resumo}</p> : null}</div>
    <span className="pc-ava" aria-hidden="true">{nome.slice(0, 1)}</span></div>;
}

export type NumeroPc = { n: ReactNode; l: string; ic?: string; tom?: "verde" | "ouro" | "verm" | "roxo" | "azul"; on?: () => void; sel?: boolean };
/** cartões de número com o ícone em cima (2, 3 ou mais por linha) */
export function Numeros({ itens, col }: { itens: (NumeroPc | false | null | undefined)[]; col?: number }) {
  const l = itens.filter(Boolean) as NumeroPc[];
  if (!l.length) return null;
  return <div className="pc-nums" style={{ gridTemplateColumns: "repeat(" + (col || Math.min(3, l.length)) + ",minmax(0,1fr))" }}>
    {l.map((x, i) => { const c = <>{x.ic && <i className={"t-" + (x.tom || "verde")}>{x.ic}</i>}<b className={typeof x.n === "string" && x.n.length > 8 ? "menor" : ""}>{x.n}</b><span>{x.l}</span></>;
      return x.on ? <button type="button" key={i} className={x.sel ? "sel" : ""} onClick={x.on}>{c}</button> : <div key={i}>{c}</div>; })}
  </div>;
}

/** cartão verde: a única coisa para fazer agora, com o botão dela */
export function Heroi({ rot, t, s, children, des, on, tom }: { rot: ReactNode; t: ReactNode; s?: ReactNode; children?: ReactNode; des?: string; on?: () => void; tom?: "verm" }) {
  return <div className={"mv-hero pc-heroi" + (tom ? " " + tom : "")} onClick={on} role={on ? "button" : undefined}>
    {des && DESENHOS[des] && <svg className="pc-des" viewBox="0 0 160 130" aria-hidden="true" dangerouslySetInnerHTML={{ __html: DESENHOS[des] }} />}
    <div className="mv-hero-l">{rot}</div><div className="mv-hero-n">{t}</div>{s ? <div className="mv-hero-s">{s}</div> : null}
    {children ? <div className="pc-bts" onClick={e => e.stopPropagation()}>{children}</div> : null}
  </div>;
}

/** título de seção com a contagem e o "ver todas" */
export const Sec = ({ t, n, ver, on }: { t: ReactNode; n?: ReactNode; ver?: string; on?: () => void }) =>
  <div className="mv-sec pc-sec"><span>{t}</span>{n !== undefined && n !== null && <i>{n}</i>}{on && <button type="button" onClick={on}>{ver || "Ver todas"} ›</button>}</div>;

/** linha com ícone, título, detalhe e etiqueta */
export function Linha({ ic, tom, t, s, sel, selTom, on }: { ic?: string; tom?: string; t: ReactNode; s?: ReactNode; sel?: ReactNode; selTom?: string; on?: () => void }) {
  return <button type="button" className="pc-lin" onClick={on} disabled={!on}>{ic && <i className={"t-" + (tom || "verde")}>{ic}</i>}
    <span><b>{t}</b>{s ? <small>{s}</small> : null}</span>{sel !== undefined && sel !== null && sel !== "" ? <em className={"t-" + (selTom || "verde")}>{sel}</em> : on ? <u aria-hidden="true">›</u> : null}</button>;
}

/** aviso colorido (vermelho: resolver · amarelo: ler antes) */
export const Aviso = ({ ic = "⚠️", tom = "ouro", t, s, on }: { ic?: string; tom?: "verm" | "ouro"; t: ReactNode; s?: ReactNode; on?: () => void }) =>
  <button type="button" className={"pc-aviso " + tom} onClick={on} disabled={!on}><i>{ic}</i><span><b>{t}</b>{s ? <small>{s}</small> : null}</span>{on && <u aria-hidden="true">›</u>}</button>;

export const Quadro = ({ t, s, children }: { t?: ReactNode; s?: ReactNode; children: ReactNode }) =>
  <div className="pc-quadro">{t && <div className="pc-quadro-t"><b>{t}</b>{s ? <small>{s}</small> : null}</div>}{children}</div>;

/** colunas (por dia ou por semana); a última é a atual */
export function Colunas({ d, fmt }: { d: { l: string; n: number }[]; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...d.map(x => vazioNum(x.n)));
  return <div className="pc-cols" role="img" aria-label={d.map(x => x.l + ": " + (fmt ? fmt(x.n) : x.n)).join(", ")}>
    {d.map((x, i) => <div key={i} className={i === d.length - 1 ? "atual" : ""} title={x.l + ": " + (fmt ? fmt(x.n) : x.n)}><b>{fmt ? fmt(x.n) : x.n}</b><i style={{ height: Math.max(x.n ? 8 : 3, x.n / max * 84) }}></i><span>{x.l}</span></div>)}
  </div>;
}

/** barras do caminho: agendados → vieram → compraram */
export function Barras({ d, fmt }: { d: { l: string; n: number; cor?: string }[]; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...d.map(x => vazioNum(x.n)));
  return <div className="pc-barras">{d.map(x => <div key={x.l}><span>{x.l}</span><i><em style={{ width: (x.n ? Math.max(5, x.n / max * 100) : 0) + "%", background: x.cor }}></em></i><b>{fmt ? fmt(x.n) : x.n}</b></div>)}</div>;
}

/** anel de proporção (feito de total) */
export function Anel({ v, max, centro, sub, tam = 104 }: { v: number; max: number; centro: ReactNode; sub?: ReactNode; tam?: number }) {
  const c = 2 * Math.PI * 42, p = max ? Math.min(1, v / max) : 0;
  return <div className="pc-anel" style={{ width: tam, height: tam }}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" className="on" strokeDasharray={c * p + " " + c} style={p ? undefined : { display: "none" }} /></svg><div><b>{centro}</b>{sub && <small>{sub}</small>}</div></div>;
}

/** linha acumulada com área; toque em um ponto mostra o valor */
export function Area({ d, fmt }: { d: { l: string; n: number }[]; fmt: (n: number) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { const el = ref.current; if (!el) return; const f = () => setW(el.clientWidth || 320); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, []);
  if (d.length < 2) return <div className="pc-nada" ref={ref}>O gráfico aparece a partir do segundo dia do período.</div>;
  const H = 118, max = Math.max(1, ...d.map(x => x.n));
  const X = (i: number) => 6 + i / (d.length - 1) * (w - 12), Y = (n: number) => H - 8 - n / max * (H - 44);
  const i = sel ?? d.length - 1;
  const linha = d.map((x, k) => (k ? "L" : "M") + X(k).toFixed(1) + " " + Y(x.n).toFixed(1)).join("");
  const mover = (e: any) => { const r = ref.current!.getBoundingClientRect(); setSel(Math.max(0, Math.min(d.length - 1, Math.round((e.clientX - r.left - 6) / (w - 12) * (d.length - 1))))); };
  return <div className="pc-area" ref={ref} onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setSel(null)}>
    <svg width={w} height={H} role="img" aria-label={"Valor em " + d[d.length - 1].l + ": " + fmt(d[d.length - 1].n)}>
      <path d={linha + `L${X(d.length - 1)} ${H - 8}L${X(0)} ${H - 8}Z`} className="a" /><path d={linha} className="l" />
      <line x1={X(i)} x2={X(i)} y1={Y(d[i].n)} y2={H - 8} /><circle cx={X(i)} cy={Y(d[i].n)} r="5" />
    </svg>
    <b style={{ left: Math.max(44, Math.min(w - 44, X(i))), top: Math.max(0, Y(d[i].n) - 32) }}>{fmt(d[i].n)}</b>
    <div><span>{d[0].l}</span><span>{sel !== null ? d[i].l : ""}</span><span>{d[d.length - 1].l}</span></div>
  </div>;
}
/** taxas em linha, embaixo do caminho */
export const Taxas = ({ d }: { d: [ReactNode, string][] }) => <div className="pc-taxas">{d.map(([n, l]) => <div key={l}><b>{n}</b><span>{l}</span></div>)}</div>;
/** barra dividida (de onde veio) */
export function Divisao({ d, fmt }: { d: { l: string; n: number; cor: string }[]; fmt: (n: number) => string }) {
  const t = d.reduce((s, x) => s + x.n, 0);
  return <div className="pc-div"><div>{d.filter(x => x.n > 0).map(x => <i key={x.l} style={{ flex: x.n / (t || 1), background: x.cor }} title={x.l + ": " + fmt(x.n)}></i>)}</div>
    {d.map(x => <p key={x.l}><i style={{ background: x.cor }}></i><span>{x.l}</span><b>{fmt(x.n)}</b></p>)}</div>;
}

/** os últimos n dias (terminando hoje) com a contagem de cada um */
export function porDia(l: any[], data: (c: any) => any, n = 7, valor: (c: any) => number = () => 1): { l: string; n: number }[] {
  const D = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"], r: { l: string; n: number; k: string }[] = [];
  const iso = (x: Date) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  for (let i = n - 1; i >= 0; i--) { const x = new Date(); x.setDate(x.getDate() - i); r.push({ l: i ? D[x.getDay()] : "hoje", n: 0, k: iso(x) }); }
  l.forEach(c => { const v = data(c); if (!v) return; const s = String(v), k = s.length > 10 && /Z|[+-]\d\d(:?\d\d)?$/.test(s) ? iso(new Date(s)) : s.slice(0, 10); const a = r.find(y => y.k === k); if (a) a.n += valor(c); });
  return r;
}
/** semanas do período (7 em 7 dias a partir do início) */
export function porSemana(l: any[], data: (c: any) => any, de: string, ate: string): { l: string; n: number }[] {
  const ini = +new Date(de + "T00:00"), fim = Math.min(+new Date(ate + "T23:59"), Date.now()), S = 7 * 86400000, r: { l: string; n: number }[] = [];
  const c = (t: number) => { const x = new Date(t); return String(x.getDate()).padStart(2, "0") + "/" + String(x.getMonth() + 1).padStart(2, "0"); };
  for (let t = ini; t <= fim; t += S) r.push({ l: "desde " + c(t), n: 0 });
  l.forEach(x => { const v = data(x); if (!v) return; const i = Math.floor((+new Date(String(v).replace(" ", "T")) - ini) / S); if (r[i]) r[i].n++; });
  return r;
}
