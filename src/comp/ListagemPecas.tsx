// 📋 Listagem de peças para o montador — tirada do próprio projeto do Promob (o mesmo arquivo do visualizador 3D,
// função promob-ler). Sem valor nenhum: só ambiente, módulo, medidas, acabamento e as peças/ferragens de cada módulo.
import { useEffect, useMemo, useState } from "react";
import { sb } from "../lib/supabase";

const NAO_MOVEL = /^(default|geometria|prateleiras|acess[oó]rios|decore|pontos|portas de passagem|rodap|ilumina|luz|catalog|teto|piso|parede|janela|porta|cotas?|vista|simbologia|el[eé]tric|hidr)/i;
const FERRAGEM = /(kit|ferragem|corredi|dobradi|puxador|suporte|trilho|fechadura|tranqueta|parafuso|sapata|pist[aã]o|cabideiro|ponteira|perfil)/i;
const n = (v: number) => Math.round(Number(v) || 0).toLocaleString("pt-BR");

async function chamar(body: any) {
  const { data, error } = await sb.functions.invoke("promob-ler", { body });
  if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* */ } throw new Error(m || "Não foi possível abrir o projeto"); }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

type Linha = { nome: string; medida: string; acab: string; qtd: number };
type Modulo = { nome: string; medida: string; acab: string; pecas: Linha[]; ferragens: Linha[] };

function montar(cena: any) {
  return (cena?.ambientes || []).map((a: any, ia: number) => {
    const pecas: any[] = a.pecas || [];
    const filhos = new Map<number, any[]>();
    for (const p of pecas) if (p.pai != null) { const l = filhos.get(p.pai) || []; l.push(p); filhos.set(p.pai, l); }
    const desc = (i: number): any[] => (filhos.get(i) || []).flatMap(c => [c, ...desc(c.i)]);
    const mods: Modulo[] = [];
    for (const p of pecas) {
      if (p.nivel !== 0 || p.oculta || NAO_MOVEL.test(String(p.camada || ""))) continue;
      const agr = (lista: any[]) => { const m = new Map<string, Linha>();
        for (const c of lista) { const nome = String(c.desc || c.nome || "peça").trim(); const med = c.dim ? `${n(c.dim[0])} × ${n(c.dim[1])} × ${n(c.dim[2])}` : "";
          const k = nome + "|" + med + "|" + (c.acab || ""); const x = m.get(k); if (x) x.qtd++; else m.set(k, { nome, medida: med, acab: c.acab || "", qtd: 1 }); }
        return [...m.values()].sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR")); };
      const todos = desc(p.i).filter(c => !c.oculta && !/vista|simbologia|cota/i.test(String(c.camada || "")));
      const ferr = todos.filter(c => FERRAGEM.test(String(c.desc || c.nome || "")) || /acess/i.test(String(c.camada || "")));
      const resto = todos.filter(c => !ferr.includes(c) && !(filhos.get(c.i) || []).length);   // só as peças "de verdade" (folhas)
      mods.push({ nome: String(p.desc || p.nome || "Módulo"), medida: p.dim ? `${n(p.dim[0])} × ${n(p.dim[1])} × ${n(p.dim[2])} mm` : "", acab: p.acab || "",
        pecas: agr(resto), ferragens: agr(ferr) });
    }
    return { nome: a.nome || "Ambiente " + (ia + 1), mods };
  }).filter((a: any) => a.mods.length);
}

export function ListagemPecas({ os }: { os: number }) {
  const [abrir, setAbrir] = useState(false);
  const [cena, setCena] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<string>("");
  useEffect(() => {
    if (!abrir || cena) return;
    let vivo = true; setErro("");
    (async () => {
      try {
        const l = await chamar({ acao: "lista", os });
        const arqs = (l.arquivos || []).filter((x: any) => !x.vazio);
        const f = arqs.find((x: any) => x.final) || arqs[0];
        if (!f) throw new Error("Esta venda não tem o arquivo do projeto (.promob) — a listagem sai dele.");
        const c = await chamar({ acao: "abrir", os, ref: f.ref });
        if (vivo) setCena(c);
      } catch (e: any) { if (vivo) setErro(e.message); }
    })();
    return () => { vivo = false; };
  }, [abrir]);
  const ambs = useMemo(() => montar(cena), [cena]);
  const total = ambs.reduce((s: number, a: any) => s + a.mods.length, 0);
  const caixa: any = { background: "var(--surface-2)", borderRadius: 8, padding: "6px 10px", marginTop: 6 };
  return <div>
    <button onClick={() => setAbrir(!abrir)} style={{ width: "100%", padding: "11px 14px", borderRadius: 10, border: "1px solid var(--line)", background: "#fff", fontWeight: 800, fontSize: 14.5, cursor: "pointer", marginTop: 8 }}>
      📋 {abrir ? "Esconder a listagem de peças" : "Ver a listagem de peças"}</button>
    {abrir && (erro ? <div style={{ fontSize: 13, marginTop: 6 }}>{erro}</div>
      : !cena ? <div style={{ fontSize: 13, marginTop: 6, color: "var(--ink-faint)" }}>⏳ Lendo o projeto… na primeira vez demora um pouco.</div>
      : !total ? <div style={{ fontSize: 13, marginTop: 6 }}>O projeto não trouxe módulos para listar.</div>
      : ambs.map((a: any, ia: number) => <div key={ia} style={{ marginTop: 10 }}>
        <div style={{ fontWeight: 900, fontSize: 15 }}>🏠 {a.nome} <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--ink-faint)" }}>· {a.mods.length} módulo(s)</span></div>
        {a.mods.map((m: Modulo, im: number) => { const k = ia + "-" + im; const ab = aberto === k;
          return <div key={k} style={caixa}>
            <div onClick={() => setAberto(ab ? "" : k)} style={{ cursor: "pointer" }}>
              <b>{m.nome}</b> <span style={{ fontSize: 12.5, color: "var(--ink-faint)" }}>{m.medida}{m.acab ? " · " + m.acab : ""} · {m.pecas.reduce((s, x) => s + x.qtd, 0)} peças{m.ferragens.length ? " · " + m.ferragens.reduce((s, x) => s + x.qtd, 0) + " ferragens" : ""} {ab ? "▲" : "▼"}</span>
            </div>
            {ab && <div style={{ marginTop: 6, fontSize: 13 }}>
              {m.pecas.map((x, i) => <div key={i} style={{ display: "flex", gap: 6, borderTop: "1px solid var(--line)", padding: "3px 0" }}><b style={{ minWidth: 28 }}>{x.qtd}×</b><span style={{ flex: 1 }}>{x.nome}{x.acab ? " · " + x.acab : ""}</span><span style={{ color: "var(--ink-faint)", whiteSpace: "nowrap" }}>{x.medida}</span></div>)}
              {m.ferragens.length > 0 && <div style={{ marginTop: 6, fontWeight: 800 }}>🔩 Ferragens</div>}
              {m.ferragens.map((x, i) => <div key={"f" + i} style={{ display: "flex", gap: 6, borderTop: "1px solid var(--line)", padding: "3px 0" }}><b style={{ minWidth: 28 }}>{x.qtd}×</b><span style={{ flex: 1 }}>{x.nome}</span></div>)}
            </div>}
          </div>; })}
      </div>))}
  </div>;
}
