// JORNADA DO CLIENTE — por COMPRA: a venda inicial, o checklist e a venda final contados juntos.
// Dinheiro: só o que a loja tem de verdade. Custo de fábrica não existe em sistema nenhum, então
// aqui não há lucro nem margem — número inventado seria pior que número nenhum.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtMoeda as fmtMoedaReal } from "../lib/regras";
// 👁 valores (22/12/2026): só Gestão e gerente de loja recebem os números (o banco corta para os outros), e mesmo
// para eles ficam escondidos até clicar no olhinho. Escondido, todo valor da tela vira "R$ •••".
let OCULTA = true;
const fmtMoeda = (v: number) => OCULTA ? "R$ •••" : fmtMoedaReal(v);
import JornadaProdutos from "../comp/JornadaProdutos";
import { FotoViewer } from "../comp/Fotos";

const dia = (s: any) => s ? new Date(String(s).length === 10 ? s + "T12:00" : s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "";
const diaH = (s: any) => s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const n = (v: any) => Number(v || 0);
const arr = (v: any): any[] => Array.isArray(v) ? v : [];
const ms = (v: any) => new Date(String(v.data || "").length === 10 ? v.data + "T12:00" : v.data || 0).getTime();
const DIA = 864e5;
const pct = (v: number) => OCULTA ? "••%" : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
/** no Tático a venda do checklist às vezes fica com recebido 1, −59 ou vazio: isso não é valor */
const temRevertido = (v: any) => n(v?.valor_recebido) > 1;

/** comissão do vendedor da loja: 2% do revertido da VENDA INICIAL, para quem vendeu (regra do Bruno, 17/12/2026).
 *  A venda final é lançada pelo projetista do checklist: ela não gera comissão de vendedor para ninguém. */
const PCT_VENDEDOR = 2;
const comVend = (v: any) => temRevertido(v) && !/^checklist/i.test(v.x?.incluido_por || "") && !/cancel|devol/i.test(v.situacao || "") ? Math.round(n(v.valor_recebido) * PCT_VENDEDOR) / 100 : 0;
/** o revertido da compra é o da venda inicial; o complemento soma; a final só vale quando a inicial não tem valor */
const queContam = (c: { ini: any; fim: any; compl: boolean }) => (c.fim && c.compl ? [c.ini, c.fim] : [temRevertido(c.ini) ? c.ini : c.fim || c.ini]).filter(temRevertido);

const doCk = (v: any) => /^checklist/i.test(v?.x?.incluido_por || "");
const projetistaDe = (v: any) => { const t = String(v?.x?.incluido_por || "").replace(/^checklist[.\s]*/i, "").toLowerCase(); return t ? t[0].toUpperCase() + t.slice(1) : "checklist"; };
/** comissão do projetista: sobre a economia real, nas faixas do checklist (igual a ck_recup_faixa no banco) */
const faixaCk = (real: number) => real <= 499.99 ? 0 : real < 3000 ? 2 : 5;

/** o relatório do Tático às vezes repete o bruto no revertido (ou vem zerado): aí vale o revertido do Exact */
function acerta(v: any) {
  const ex = n(v.x?.rev_exact), rec = n(v.valor_recebido);
  return { ...v, x: v.x ? { ...v.x, os: v.x.os ? [...v.x.os] : null } : v.x, valor_recebido: ex > 1 && (rec <= 1 || rec > ex * 1.2) ? ex : v.valor_recebido };
}

/** a venda lançada no checklist é bem menor que a inicial: é um acréscimo, não o projeto refeito */
const ehComplemento = (ini: any, fim: any) => !!fim && n(fim.valor_tabela) < n(ini.valor_tabela) * .4 && !ini.x?.checklist?.rec;

export type Compra = { ini: any; fim: any | null; compl: boolean; vendas: any[]; ck: any; eco: any };

/** junta as vendas do cliente em compras: a inicial, a final que o checklist lançou e as do mesmo período */
export function juntarCompras(vendas: any[]): Compra[] {
  const V = [...vendas].sort((a, b) => ms(a) - ms(b)), pai = V.map((_, i) => i);
  const raiz = (i: number): number => pai[i] === i ? i : (pai[i] = raiz(pai[i]));
  const une = (a: number, b: number) => { const x = raiz(a), y = raiz(b); pai[Math.max(x, y)] = Math.min(x, y); };
  const par = new Map<string, any>(), usadas = new Set<string>();
  // 1) o número que o projetista informou
  V.forEach((v, i) => { const t = v.x?.checklist?.rec?.venda_tatico, j = V.findIndex(y => y.numero === t); if (t && j >= 0 && j !== i) { par.set(v.numero, V[j]); usadas.add(t); une(i, j); } });
  // 2) sem número informado: a primeira venda lançada por "Checklist.x" depois do checklist, em até 120 dias
  V.forEach((v, i) => {
    const ck = v.x?.checklist; if (!ck || par.has(v.numero) || /^checklist/i.test(v.x?.incluido_por || "")) return;
    const de = new Date(String(ck.agendado || v.data).slice(0, 10) + "T00:00").getTime();
    const j = V.findIndex((y, k) => k > i && !usadas.has(y.numero) && /^checklist/i.test(y.x?.incluido_por || "") && ms(y) >= de && ms(y) <= de + 120 * DIA);
    if (j >= 0) { par.set(v.numero, V[j]); usadas.add(V[j].numero); une(i, j); }
  });
  // 3) vendas do mesmo período da compra (até 3 dias da inicial, ou entre a inicial e a final)
  V.forEach((v, i) => V.forEach((y, j) => { if (j > i && !usadas.has(v.numero) && !usadas.has(y.numero) && ms(y) - ms(v) <= 3 * DIA) une(i, j); }));
  V.forEach((v, i) => { const f = par.get(v.numero); if (f) V.forEach((y, j) => { if (ms(y) > ms(v) && ms(y) < ms(f)) une(i, j); }); });
  const g = new Map<number, any[]>();
  V.forEach((v, i) => { const r = raiz(i); g.set(r, [...(g.get(r) || []), v]); });
  return [...g.values()].map(vs => {
    // a inicial é a que tem a recuperação; depois a que tem venda final, a que tem checklist, a maior
    const peso = (v: any) => (v.x?.checklist?.rec ? 8 : 0) + (par.has(v.numero) ? 4 : 0) + (v.x?.checklist ? 2 : 0) + (usadas.has(v.numero) ? -9 : 0);
    const ini = [...vs].sort((a, b) => peso(b) - peso(a) || n(b.valor_tabela) - n(a.valor_tabela))[0];
    const fim = par.get(ini.numero) || null, ck = ini.x?.checklist || null;
    return { ini, fim, compl: ehComplemento(ini, fim), vendas: vs, ck, eco: economia(ini, fim, ck) };
  }).sort((a, b) => ms(b.fim || b.ini) - ms(a.fim || a.ini));
}

/** o que o checklist gerou: informado pelo projetista ou, na falta, estimado pelas duas vendas */
function economia(ini: any, fim: any, ck: any) {
  const r = ck?.rec;
  if (r) return { informado: true, antes: n(r.valor_inicial), depois: n(r.valor_final), desc: n(r.desconto_pct) * 100, dif: n(r.valor_inicial) - n(r.valor_final), real: n(r.recuperado), comissao: n(r.comissao), faixa: n(r.faixa) * 100, status: r.status, quem: r.projetista, obs: r.obs, motivo: r.motivo };
  // a conta do checklist é só do planejado: quando a venda tem linha pronta junto, o "antes" é o cupom do projeto
  const bruto = n(ini?.valor_tabela), cup = n(ck?.cupom), a = cup > 1 && cup <= bruto ? cup : bruto, b = n(fim?.valor_tabela);
  if (!fim || !a || ehComplemento(ini, fim) || b > a * 2 || !temRevertido(ini)) return null;
  const desc = (1 - n(ini.valor_recebido) / bruto) * 100, real = Math.max(0, Math.round((a - b) * (100 - desc)) / 100);
  // com linha pronta misturada e sem o cupom separado, não dá para afirmar a comissão
  const misturado = (!!ini.x?.linha_pronta && !(cup > 1 && cup < bruto - 1)) || !!fim.x?.linha_pronta, faixa = misturado ? 0 : faixaCk(real);
  return { informado: false, antes: a, depois: b, desc, dif: a - b, real, comissao: Math.round(real * faixa) / 100, faixa, status: "calculada", quem: ck?.projetista, obs: "", motivo: "", misturado, fora: Math.max(0, bruto - a) };
}

type Custo = { k: string; nome: string; v: number; cor: string; obs?: string };
type Et = { k: string; ico: string; nome: string; estado: "ok" | "andando" | "alerta" | "vazio"; quando?: any; custo?: number | null; rot?: string; resumo: string; corpo?: ReactNode };
const ESTADO: Record<string, string> = { ok: "feito", andando: "em andamento", alerta: "atenção", vazio: "sem registro" };
const ST_REC: Record<string, string> = { calculada: "calculada pela regra, não lançada no 360", pendente: "aguardando o financeiro", aprovado: "aprovada", pago: "paga", recusada: "recusada" };
const ETAPA_MED: Record<string, string> = { pendente: "pendente para medir", agendada: "com quem mede", realizada: "para conferir", validar: "para conferir", liberada: "aprovada", em_obra: "cliente em obra", cancelada: "cancelada", fora: "fora do quadro" };
const OS_FEITA = /FINALIZED|APPROVED|ANALYSIS|SAIU/;

/** o Exact guarda telefone, endereço e recado de agenda no mesmo campo: tira isso e deixa o que interessa */
const limpaTexto = (t: any) => String(t || "").split(/\r?\n/).filter(l => !/^\s*(rua|bairro|cidade|estado|cep|endere[çc]o)\s*:/i.test(l)).join("\n")
  .replace(/PROTOCOLADO NO SISTEMA ALIANÇA 360/gi, "").replace(/PROX\s*>.*$/gim, "").replace(/contatos? e endere[çc]o ok/gi, "")
  .replace(/\(?\b\d{2}\)?\s*\d{4,5}[-\s]?\d{4,5}\b/g, "").replace(/-?\s*ligar\s*(\d+\s*min\w*\s*)?antes\s*-?/gi, "").replace(/[ \t]{2,}/g, " ").replace(/^[\s,.\-–]+|[\s,\-–]+$/g, "").replace(/\n\s*\n+/g, "\n");
const semPonto = (t: any) => { const x = String(t || "").trim().replace(/\s+/g, " "); return /^[.\-\s]*$/.test(x) ? "" : x; };
/** por que a assistência nasceu: o que o montador escreveu; na falta, o que a assistência lançou; na S.A., o recado da agenda */
function motivosDe(x: any): { peca: string; motivo: string; fotos: number }[] {
  const p = arr(x.pedidos).map(i => ({ peca: semPonto(i.peca), motivo: semPonto(i.motivo), fotos: n(i.fotos) })).filter(i => i.peca || i.motivo);
  if (p.length) return p;
  const t = arr(x.tatico).map(i => ({ peca: semPonto(i.nome), motivo: semPonto(limpaTexto(i.texto)), fotos: 0 })).filter(i => i.motivo);
  if (t.length) return t;
  const nota = semPonto(limpaTexto(x.notas));
  return nota.length > 5 ? [{ peca: "", motivo: nota, fotos: 0 }] : [];
}
const PECA = /^item assist[êe]ncia\s*-\s*/i;
const pecasDe = (x: any): string[] => [...new Set(arr(x.produtos).filter(p => PECA.test(p || "")).map(p => semPonto(p.replace(PECA, ""))))] as string[];
const anotacoes = (x: any): string[] => arr(x.comentarios).map(t => semPonto(limpaTexto(String(t || "").replace(/^motivo do reagendamento:\s*/i, "")))).filter(t => t.length > 3);
const motivoCurto = (x: any) => { const m = motivosDe(x), t = m[0]?.motivo || m[0]?.peca || pecasDe(x)[0] || ""; return t.length > 110 ? t.slice(0, 109).trimEnd() + "…" : t; };
/** mão de obra: a O.S. filha tem valor; a S.A. é paga pelo adicional aprovado no Exact */
const pagoAss = (x: any) => { const ad = arr(x.adicionais).reduce((t, a) => t + n(a.v), 0); return n(x.valor) ? n(x.valor) + ad : n(x.pago_exact) || ad; };
/** o que esta O.S. montou, em português ("Promob 2193096" é código interno) */
function oQueMontou(x: any): string {
  const p = arr(x.produtos).map(semPonto).filter(t => t && !PECA.test(t)), proj = p.filter(t => /^promob/i.test(t)).length, lp = p.filter(t => !/^promob/i.test(t));
  return [proj ? "Projeto planejado" + (proj > 1 ? " (" + proj + " projetos)" : "") : "", ...lp].filter(Boolean).join(" · ") || x.titulo;
}

async function exactMotivo(body: any) {
  const { data, error } = await sb.functions.invoke("assist-motivo", { body });
  if (error) { let m = "Não consegui ler o Exact agora"; try { m = (await (error as any).context?.json?.())?.erro || m; } catch { /* sem corpo */ } throw new Error(m); }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

function FotosProblema({ os }: { os: number }) {
  const { toast } = useApp() as any;
  const [l, setL] = useState<{ url: string; nome?: string }[] | null>(null), [ver, setVer] = useState(false), [indo, setIndo] = useState(false);
  async function abrir() {
    if (l?.length) return setVer(true);
    setIndo(true);
    try { const r = await exactMotivo({ fotos: os }); setL(r.fotos || []); if (r.fotos?.length) setVer(true); else toast("O Exact não devolveu as fotos desta assistência"); } catch (e: any) { toast(e.message); }
    setIndo(false);
  }
  return <><button className="btn ghost sm" disabled={indo} onClick={abrir}>{indo ? "Buscando as fotos…" : "📷 Ver as fotos do problema"}</button>
    {ver && l && <FotoViewer fotos={l as any} onFechar={() => setVer(false)} />}</>;
}

const Ln = ({ k, children }: { k: ReactNode; children: ReactNode }) => children == null || children === "" || children === false ? null : <div className="jr-ln"><span>{k}</span><em>{children}</em></div>;

function PecaValor({ o, pode, salvo }: { o: any; pode: boolean; salvo: (os: number, p: any) => void }) {
  const { toast } = useApp() as any;
  const [ed, setEd] = useState(false), [v, setV] = useState(""), [obs, setObs] = useState(""), [indo, setIndo] = useState(false);
  const abrir = () => { setV(o.peca ? String(o.peca.valor).replace(".", ",") : ""); setObs(o.peca?.obs || ""); setEd(true); };
  async function gravar() {
    const t = v.trim().replace(/[R$\s]/g, ""), num = t === "" ? null : Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
    if (num != null && !(num >= 0)) return toast("Escreva o valor, por exemplo 85,50");
    setIndo(true);
    const { error } = await sb.rpc("mt_assist_peca_salvar", { p_os: o.os, p_valor: num, p_obs: obs });
    setIndo(false);
    if (error) return toast(error.message);
    salvo(o.os, num == null ? null : { valor: num, obs }); setEd(false); toast(num == null ? "Valor da peça retirado" : "Valor da peça gravado");
  }
  if (ed) return <div className="jr-peca">
    <input autoFocus inputMode="decimal" aria-label="Valor da peça" placeholder="Valor, ex.: 85,50" value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === "Enter" && gravar()} />
    <input aria-label="Observação da peça" placeholder="Fornecedor ou observação" value={obs} onChange={e => setObs(e.target.value)} onKeyDown={e => e.key === "Enter" && gravar()} />
    <button className="btn primary sm" disabled={indo} onClick={gravar}>{indo ? "Gravando…" : "Gravar"}</button><button className="btn ghost sm" onClick={() => setEd(false)}>Cancelar</button></div>;
  return <>{o.peca ? <b>{fmtMoeda(n(o.peca.valor))}</b> : <span className="jr-falta">não lançado</span>}{o.peca?.obs ? " · " + o.peca.obs : ""}
    {pode && <button className="jr-link" onClick={abrir}>{o.peca ? "alterar" : "lançar valor"}</button>}</>;
}

function montar(c: Compra, d: any, abrirAssist: (os: number) => void, salvo: (os: number, p: any) => void, an: any): { etapas: Et[]; custos: Custo[]; avisos: string[] } {
  const vs = c.vendas, valMed = n(d.valor_medida), avisos: string[] = [];
  const E: Et[] = [], C: Custo[] = [];
  const junta = (f: (v: any) => any) => vs.flatMap(v => arr(f(v)));

  // ---------- origem ----------
  const comO = vs.find(v => v.origem), o = comO?.origem;
  const visita = vs.some(v => v.x?.visita_feita === true);
  const conf = junta(v => v.x?.confirmado).filter((i: any) => i.consultor && i.status === "efetivada" && i.tipo !== "promissoria");
  const base = conf.reduce((s: number, i: any) => s + n(i.valor), 0) || n(comO?.custos?.consultor?.comissao) / (n(d.comissao_pct) / 100 || 1);
  const nomeCons = o?.consultor || conf[0]?.consultor;
  const comis = nomeCons ? Math.round(base * n(d.comissao_pct)) / 100 : 0;
  if (visita) C.push({ k: "visita", nome: "Visita do consultor", v: valMed, cor: "#3A97E0", obs: nomeCons });
  if (comis) C.push({ k: "consultor", nome: "Comissão do consultor", v: comis, cor: "#155C9C", obs: nomeCons + " · " + pct(n(d.comissao_pct)) + " de " + fmtMoeda(base) });
  E.push(o ? { k: "origem", ico: "🧲", nome: o.tipo === "visita_consultor" ? "Consultor" : "Marketing", estado: "ok", quando: o.criado, custo: (visita ? valMed : 0) + comis,
    resumo: nomeCons || o.cadastrou || "", corpo: <>
      <Ln k="Consultor">{nomeCons}</Ln><Ln k="Cadastrado por">{o.cadastrou}</Ln>
      <Ln k="Visita">{visita ? (dia(o.visita) || "feita") + " · " + fmtMoeda(valMed) : nomeCons ? "sem visita registrada no 360" : null}</Ln>
      <Ln k="Comissão">{comis ? fmtMoeda(comis) + " · " + pct(n(d.comissao_pct)) + " de " + fmtMoeda(base) : null}</Ln>
      <Ln k="Veio à loja">{o.loja ? dia(o.loja) + (o.atendente ? " · atendido por " + o.atendente : "") : null}</Ln>
      <Ln k="Campanha">{o.campanha ? "anúncio " + o.campanha : null}</Ln></> }
    : { k: "origem", ico: "🧲", nome: "Origem", estado: "vazio", resumo: "direto na loja", corpo: <p className="jr-nota">Esta compra não nasceu de um atendimento do 360: não há anúncio, consultor nem visita registrados.</p> });

  // ---------- anúncio ----------
  if (an) { const v = n(an.custo);
    if (v) C.push({ k: "anuncio", nome: "Anúncio", v, cor: "#E0671B", obs: "estimado: média por conversa " + (an.da_campanha ? "da campanha" : "da Meta") + " em " + dia(an.em) });
    E.push({ k: "anuncio", ico: "📣", nome: "Anúncio", estado: "ok", quando: an.em, custo: v, resumo: "WhatsApp do marketing", corpo: <>
      <Ln k="Chamou em">{diaH(an.em)}</Ln><Ln k="Campanha">{an.campanha || (an.campanha_id ? "nº " + an.campanha_id + " na Meta" : "não identificada")}</Ln>
      <Ln k="Custo estimado">{v ? <b>{fmtMoeda(v)}</b> : "sem gasto registrado nesse dia"}</Ln>
      <p className="jr-nota">{v ? "É o gasto do dia dividido pelas conversas do dia. A Meta não informa o custo por pessoa." : "O gasto dos anúncios no 360 começa em setembro de 2026."}</p></> }); }

  // ---------- venda inicial ----------
  const vi = c.ini;
  [c.ini].filter(comVend).forEach(v => C.push({ k: "vend" + v.numero, nome: "Comissão do vendedor", v: comVend(v), cor: "#1B7F79", obs: v.vendedor + " · " + pct(PCT_VENDEDOR) + " de " + fmtMoeda(n(v.valor_recebido)) + (c.fim ? " (venda inicial)" : "") }));
  const lnVend = (v: any) => <Ln k="Comissão do vendedor">{comVend(v) ? <><b>{fmtMoeda(comVend(v))}</b>{" · " + pct(PCT_VENDEDOR) + " do revertido"}</> : null}</Ln>;
  const cVend = (v: any) => v === c.ini ? comVend(v) : 0;
  E.push({ k: "venda", ico: "💰", nome: "Venda inicial", estado: vi.situacao === "Efetivada" ? "ok" : "alerta", quando: vi.data, custo: cVend(vi), rot: fmtMoeda(n(vi.valor_tabela)), resumo: "nº " + vi.numero, corpo: <>
    <Ln k="Vendedor">{vi.vendedor}</Ln><Ln k="Situação">{vi.situacao}</Ln><Ln k="Valor bruto">{fmtMoeda(n(vi.valor_tabela))}</Ln>
    <Ln k="Revertido">{temRevertido(vi) ? fmtMoeda(n(vi.valor_recebido)) + (n(vi.valor_tabela) > n(vi.valor_recebido) ? " · desconto de " + pct((1 - n(vi.valor_recebido) / n(vi.valor_tabela)) * 100) : "") : null}</Ln>{lnVend(vi)}</> });

  // ---------- medidas: uma por pessoa em cada venda (a mesma medida pode ter duas fichas) ----------
  const meds = vs.flatMap(v => { const m = arr(v.x?.medidas), vistos = new Set<string>();
    return [...m].sort((a, b) => Number(b.etapa === "liberada") - Number(a.etapa === "liberada")).filter(x => { const k = x.quem || "?"; if (vistos.has(k) || (!x.quem && m.some(y => y.quem))) return false; vistos.add(k); return true; }).map(x => ({ ...x, venda: v.numero })); })
    .filter((x, _, l) => x.quem || !l.some(y => y.quem));
  const pagas = meds.filter(m => m.quem && m.realizada && m.etapa !== "cancelada");
  const cMed = pagas.length * valMed;
  if (cMed) C.push({ k: "medida", nome: "Medida", v: cMed, cor: "#7B35B8", obs: pagas.map(m => m.quem).join(", ") });
  const pelaVisita = !pagas.length && visita && !!nomeCons;   // quem visitou mediu: os R$ 40 já estão em "Visita do consultor"
  E.push(pelaVisita ? { k: "medida", ico: "📐", nome: "Medidas", estado: "ok", quando: o?.visita || meds[0]?.criado, resumo: nomeCons, rot: "na visita", corpo: <>
      <Ln k="Quem mediu"><b>{nomeCons}</b> · consultor externo, na visita</Ln><Ln k="Custo">{fmtMoeda(valMed) + " · já somado em “Visita do consultor”"}</Ln>
      {meds.length > 0 && <Ln k="Ficha de medida">{meds.map(m => ETAPA_MED[m.etapa] || m.etapa).join(", ")}</Ln>}</> }
    : meds.length ? { k: "medida", ico: "📐", nome: "Medidas", estado: meds.some(m => m.etapa === "liberada") ? "ok" : pagas.length ? "andando" : "vazio", quando: (pagas[0] || meds[0]).realizada || meds[0].criado, custo: cMed, resumo: pagas[0]?.quem || "ninguém mediu pelo 360",
    corpo: meds.map(m => <div key={m.chamado} className="jr-bloco">
      <Ln k="Quem mediu">{m.quem ? <><b>{m.quem}</b>{m.papel === "medidor" ? " · medidor" : m.papel === "consultor" ? " · consultor externo" : ""}</> : "não foi medidor nem consultor pelo 360"}</Ln>
      <Ln k="Custo">{pagas.includes(m) ? <><b>{fmtMoeda(valMed)}</b>{m.fora_do_pagamento ? " · medida de antes do 360 pagar, fora do extrato do 360" : ""}</> : "sem custo"}</Ln>
      <Ln k="Medido em">{dia(m.realizada)}</Ln><Ln k="Situação">{ETAPA_MED[m.etapa] || m.etapa}{m.liberada_por ? " por " + m.liberada_por + (m.liberada ? " em " + dia(m.liberada) : "") : ""}</Ln>
      <Ln k="Ambientes">{m.ambientes}</Ln><Ln k="Fotos">{n(m.fotos) || null}</Ln><Ln k="Observação">{m.obs}</Ln></div>) }
    : { k: "medida", ico: "📐", nome: "Medidas", estado: "vazio", resumo: "sem ficha", corpo: <p className="jr-nota">Nenhuma ficha de medida nas vendas desta compra.</p> });

  // ---------- checklist ----------
  const ck = c.ck, e = c.eco;
  if (e?.comissao) C.push({ k: "ckcom", nome: "Comissão do checklist", v: e.comissao, cor: "#00864E", obs: (e.quem || "") + " · " + pct(e.faixa) + " da economia · " + (ST_REC[e.status] || e.status) });
  const feitoCk = ck && (ck.etapa === "realizado" || ck.finalizado || ck.assinado);
  if (ck && !feitoCk && c.fim) avisos.push("O checklist ainda está como “" + ck.etapa + "”, mas o projetista já lançou venda por ele.");
  E.push(ck ? { k: "checklist", ico: "✏️", nome: "Checklist", estado: feitoCk ? "ok" : "andando", quando: ck.realizado || ck.assinado || ck.agendado, custo: e?.comissao || 0, resumo: ck.projetista || ck.etapa, corpo: <>
    <Ln k="Projetista">{ck.projetista ? <b>{ck.projetista}</b> : null}</Ln><Ln k="Situação">{ck.etapa === "realizado" ? "realizado em " + diaH(ck.realizado) : ck.etapa === "agendado" ? "agendado para " + diaH(ck.agendado) : ck.etapa}</Ln>
    <Ln k="Presença">{ck.confirmou ? "cliente confirmou em " + dia(ck.confirmou) : null}</Ln><Ln k="Ambientes">{arr(ck.ambientes).filter(Boolean).join(", ")}</Ln>
    <Ln k="Contrato">{ck.assinado ? "assinado em " + diaH(ck.assinado) : null}</Ln>
    <Ln k="Economia real">{e ? <b>{fmtMoeda(e.real)}{e.informado ? "" : " (estimada)"}</b> : "não informada pelo projetista"}</Ln>
    <Ln k="Comissão">{e && !(e as any).misturado ? (e.comissao ? fmtMoeda(e.comissao) + " · " + pct(e.faixa) + " da economia · " + (ST_REC[e.status] || e.status) : "não gerou: a economia ficou abaixo de R$ 500,00") : null}</Ln><Ln k="Obs. do projetista">{e?.obs}</Ln>
    {arr(ck.historico).length > 0 && <details className="jr-hist"><summary>Histórico do checklist ({arr(ck.historico).length})</summary>{arr(ck.historico).map((h, i) => <div key={i}><small>{diaH(h.em)} · {h.quem}</small><p>{h.texto}</p></div>)}</details>}</> }
    : { k: "checklist", ico: "✏️", nome: "Checklist", estado: "vazio", resumo: "não passou", corpo: <p className="jr-nota">Esta compra não passou pelo checklist do 360.</p> });

  // ---------- venda final ----------
  if (c.fim) E.push({ k: "final", ico: "🏁", nome: c.compl ? "Complemento" : "Venda final", estado: c.fim.situacao === "Efetivada" ? "ok" : "alerta", quando: c.fim.data, custo: cVend(c.fim), rot: fmtMoeda(n(c.fim.valor_tabela)), resumo: "nº " + c.fim.numero, corpo: <>
    <Ln k="Lançada por">{doCk(c.fim) ? projetistaDe(c.fim) + " · projetista do checklist" : c.fim.vendedor}</Ln><Ln k="Situação">{c.fim.situacao}</Ln><Ln k="Valor bruto">{fmtMoeda(n(c.fim.valor_tabela))}</Ln>
    <Ln k="Revertido">{temRevertido(c.fim) ? fmtMoeda(n(c.fim.valor_recebido)) : "sem valor no Tático"}</Ln>
    <Ln k="Comissão">{doCk(c.fim) ? "a venda do checklist não gera comissão de vendedor" : null}</Ln></> });

  // ---------- entrega ----------
  const ent = junta(v => v.entrega), frete = vs.reduce((s, v) => s + n(v.x?.frete_tabela), 0), rom = saidas(vs);
  if (frete) C.push({ k: "frete", nome: "Frete", v: frete, cor: "#8FA398", obs: "pela tabela do romaneio" });
  E.push(rom.length ? { k: "entrega", ico: "🚚", nome: "Entrega", estado: "ok", quando: rom[rom.length - 1].data, custo: frete, resumo: rom.length > 1 ? rom.length + " romaneios" : "saiu em " + dia(rom[0].data),
      corpo: <>{rom.map((x: any) => <Ln key={x.venda + x.romaneio + x.nf} k={dia(x.data)}>{"saiu para entrega no romaneio " + x.romaneio + (x.freteiro ? " com " + x.freteiro : "") + " · venda " + x.venda + (x.nf ? " · nota " + x.nf : "")}</Ln>)}
        <p className="jr-nota">É o dia em que saiu do depósito, pelo romaneio do Tático. Ele não traz a confirmação de recebido.</p></> }
    : ent.length ? { k: "entrega", ico: "🚚", nome: "Entrega", estado: ent.every((x: any) => x.quando) ? "ok" : "andando", quando: ent[0]?.quando, custo: frete, resumo: ent.some((x: any) => x.quando) ? "entregue" : "no romaneio",
      corpo: ent.map((x: any, i: number) => <Ln key={i} k={dia(x.quando) || x.situacao}>{(x.volumes ?? "?") + " de " + (x.de ?? "?") + " volumes" + (x.nf ? " · nota " + x.nf : "")}</Ln>) }
    : { k: "entrega", ico: "🚚", nome: "Entrega", estado: "vazio", resumo: "ainda não saiu", corpo: <p className="jr-nota">Nenhum romaneio do Tático tem esta compra até agora.</p> });

  // ---------- montagem ----------
  const os = junta(v => v.x?.os), mont = os.filter((x: any) => !x.assist), ass = os.filter((x: any) => x.assist).sort((a: any, b: any) => +new Date(a.criado) - +new Date(b.criado));
  const cMont = mont.reduce((s: number, x: any) => s + n(x.valor), 0), cAd = mont.reduce((s: number, x: any) => s + arr(x.adicionais).reduce((t, a) => t + n(a.v), 0), 0);
  const prev = mont.filter((x: any) => !x.saiu && !OS_FEITA.test(x.status || ""));
  if (cMont) C.push({ k: "montagem", nome: "Montagem", v: cMont, cor: "#F0AE2B", obs: prev.length ? prev.length + " ainda não feita" + (prev.length > 1 ? "s" : "") : mont.length + " O.S." });
  if (cAd) C.push({ k: "adic", nome: "Adicionais do montador", v: cAd, cor: "#C9860F", obs: "aprovados" });
  E.push(mont.length ? { k: "montagem", ico: "🔧", nome: "Montagem", estado: prev.length ? "andando" : "ok", quando: mont[0].dia || mont[0].criado, custo: cMont + cAd, resumo: mont.length > 1 ? mont.length + " O.S." : mont[0].montador || "sem montador",
    corpo: mont.map((x: any) => <div key={x.os} className="jr-bloco"><p className="jr-oque">{oQueMontou(x)}</p><Ln k={x.titulo.split(" ").slice(0, 2).join(" ")}><b>{fmtMoeda(n(x.valor))}</b></Ln>
      <Ln k={prev.includes(x) ? "Montador" : "Quem montou"}>{x.montador || "sem montador"}</Ln>
      <Ln k={prev.includes(x) ? "Marcada para" : "Montado em"}>{prev.includes(x) ? (x.dia ? dia(x.dia) : "sem data") : x.finalizada ? <><b>{dia(x.finalizada)}</b>{x.dia && dia(x.dia) !== dia(x.finalizada) ? " · começou em " + dia(x.dia) : ""}</> : x.dia ? dia(x.dia) : "sem data"}</Ln>
      {arr(x.adicionais).map((a, i) => <Ln key={i} k="Adicional">{fmtMoeda(n(a.v)) + " · " + a.o}</Ln>)}
      <ContatosMontagem x={x} /></div>) }
    : { k: "montagem", ico: "🔧", nome: "Montagem", estado: "vazio", resumo: "ainda sem O.S.", corpo: <p className="jr-nota">Nenhuma O.S. de montagem. O pedido ainda não chegou à montagem.</p> });

  // ---------- assistência: mão de obra + peça ----------
  const cAss = ass.reduce((s: number, x: any) => s + pagoAss(x), 0), cPeca = ass.reduce((s: number, x: any) => s + n(x.peca?.valor), 0), semPeca = ass.filter((x: any) => !x.peca && !x.avulsa).length;
  const rel = arr(d.relatos).filter((x: any) => vs.some(v => String(x.pedido || "").includes(v.numero)));
  const relatos = rel.length > 0 && <div className="jr-bloco"><p className="jr-oque">O que o cliente relatou no call center</p>
    {rel.map((x: any) => <div key={x.chamado} className="jr-rel"><small>{dia(x.em)} · {x.tipo === "assistencia" ? "pedido de assistência" : "retorno do montador"} · {x.chamado}</small><p>{limpaTexto(x.texto)}</p></div>)}</div>;
  if (cAss) C.push({ k: "assist", nome: "Assistência (montador)", v: cAss, cor: "#C2473D", obs: ass.length + (ass.length > 1 ? " atendimentos" : " atendimento") });
  if (cPeca) C.push({ k: "peca", nome: "Peças da assistência", v: cPeca, cor: "#8C1F2B", obs: semPeca ? semPeca + " sem valor lançado" : "" });
  E.push(ass.length ? { k: "assist", ico: "🧩", nome: "Assistência", estado: "alerta", quando: ass[0].criado, custo: cAss + cPeca, resumo: ass.length + (ass.length > 1 ? " assistências" : " assistência"),
    corpo: <>{ass.map((x: any) => { const feita = !!x.saiu || OS_FEITA.test(x.status || ""), m = motivosDe(x);
      return <div key={x.os} className="jr-bloco">
      <div className="jr-mot"><small>{x.avulsa ? "O que foi pedido" : "Motivo"}</small>
        {m.length ? m.map((y, i) => <div key={i}>{y.peca && <b>{y.peca}</b>}{y.motivo && <p>{y.motivo}</p>}</div>) : <p className="jr-falta">{x.buscando ? "Buscando no Exact…" : "Ninguém escreveu o motivo no Exact."}</p>}
        {m.some(y => y.fotos) && <FotosProblema os={x.os} />}</div>
      <Ln k={x.avulsa || /^S\.A/.test(x.titulo) ? x.titulo.split(" ").slice(0, 2).join(" ") : "O.S. " + String(x.titulo.split(" ")[1] || x.os)}>{feita ? "resolvida" : /PARTS/.test(x.status || "") ? "esperando a peça" : "em aberto"}{" · aberta em " + dia(x.criado)}</Ln>
      <Ln k="Peça trocada">{pecasDe(x).join(" · ")}</Ln>
      <Ln k={feita ? "Quem resolveu" : "Montador"}>{(x.montador || "sem montador") + (feita && (x.finalizada || x.dia) ? " · " + dia(x.finalizada || x.dia) : !feita && x.dia ? " · marcado para " + dia(x.dia) : "")}</Ln>
      <Ln k="Peça enviada">{arr(x.rom).map(y => dia(y.data) + " · romaneio " + y.romaneio + (y.freteiro ? " com " + y.freteiro : "")).join("; ")}</Ln>
      <Ln k="Anotação">{anotacoes(x).join(" · ")}</Ln>
      <Ln k="Nº no Tático">{x.assist_tec ? "assistência " + x.assist_tec : null}</Ln><Ln k="Paga ao montador"><b>{fmtMoeda(pagoAss(x))}</b></Ln>{!x.avulsa && <Ln k="Valor da peça"><PecaValor o={x} pode={!!d.pode_lancar_peca} salvo={salvo} /></Ln>}
      {!x.avulsa && <Ln k="Responsável">{x.classe || <span className="jr-falta">ainda não classificada</span>}<button className="jr-link" onClick={() => abrirAssist(x.os)}>abrir</button></Ln>}</div>; })}{relatos}</> }
    : { k: "assist", ico: rel.length ? "🧩" : "✅", nome: "Assistência", estado: rel.length ? "andando" : mont.length && !prev.length ? "ok" : "vazio", resumo: rel.length ? "relato sem O.S." : "nenhuma", corpo: relatos || <p className="jr-nota">Nenhuma assistência até agora{mont.length && !prev.length ? "" : ": ainda não foi montado"}.</p> });

  // ---------- pós-venda e avaliação ----------
  const pv = junta(v => v.posvenda), cPv = pv.reduce((s: number, p: any) => s + n(p.custo), 0), av = junta(v => v.avaliacao);
  if (cPv) C.push({ k: "pv", nome: "Pós-venda", v: cPv, cor: "#5A2E1A", obs: "custo lançado no caso" });
  if (pv.length) E.push({ k: "posvenda", ico: "🛟", nome: "Pós-venda", estado: "alerta", quando: pv[0].quando, custo: cPv, resumo: pv[0].categoria || "ocorrência", corpo: pv.map((p: any, i: number) => <div key={i} className="jr-bloco">
    <Ln k={p.categoria || "Ocorrência"}>{dia(p.quando)}</Ln><Ln k="O que houve">{p.ocorrido}</Ln><Ln k="Responsável">{p.responsabilidade}</Ln><Ln k="Custo">{n(p.custo) ? fmtMoeda(n(p.custo)) + (p.custo_desc ? " · " + p.custo_desc : "") : "não lançado"}</Ln></div>) });
  if (av.length) E.push({ k: "nps", ico: "⭐", nome: "Avaliação", estado: "ok", quando: av[0].quando, resumo: "nota " + (av[0].nps ?? "—"), corpo: av.map((a: any, i: number) => <Ln key={i} k={"Nota " + (a.nps ?? "—")}>{a.comentario || "sem comentário"}</Ln>) });
  return { etapas: E, custos: C, avisos };
}

/** em que pé está a compra. A O.S. de montagem nasce junto com a saída para entrega (em geral na véspera).
 *  Compra e fábrica aparecem juntas: nenhum dado que chega ao 360 diz se o pedido já foi comprado. */
/** romaneios do Tático em que as vendas saíram para entrega, do mais antigo ao mais novo */
const saidas = (vs: any[]): any[] => vs.flatMap(v => arr(v?.x?.rom)).sort((a, b) => String(a.data).localeCompare(String(b.data)));
const temProjeto = (o: any) => arr(o.produtos).some(p => /^promob/i.test(p || ""));
type Passo = { k: string; ico: string; nome: string };
function estagio(c: Compra): { passos: Passo[]; atual: string; titulo: string; texto: string; tom: "ok" | "andando" | "alerta" | "vazio"; fim: boolean } {
  const junta = (f: (v: any) => any) => c.vendas.flatMap(v => arr(f(v)));
  const os = junta(v => v.x?.os).filter((x: any) => !/CANCEL/.test(x.status || "")), ent = junta(v => v.entrega), ck = c.ck;
  const mont = os.filter((x: any) => !x.assist), ass = os.filter((x: any) => x.assist).sort((a: any, b: any) => +new Date(a.criado) - +new Date(b.criado));
  const feita = (x: any) => !!x.saiu || OS_FEITA.test(x.status || "");
  const agendar = mont.filter((x: any) => !feita(x) && /PENDING_SCHEDULE/.test(x.status || "")), marcada = mont.filter((x: any) => !feita(x) && /PENDING$/.test(x.status || ""));
  const presa = mont.filter((x: any) => !feita(x) && !agendar.includes(x) && !marcada.includes(x)), assAb = ass.filter((x: any) => !feita(x));
  const porque = (l: any[]) => { const t = l.map(motivoCurto).find(Boolean); return t ? " Motivo: " + (/…$/.test(t) ? t : t.replace(/[.\s]+$/, "") + ".") : ""; };
  const prontas = mont.filter(feita).length, parte = mont.length > 1 ? prontas + " de " + mont.length + " O.S. já montadas. " : "";
  const temAss = ass.length > 0 || presa.length > 0, comCk = !!ck || junta(v => v.x?.medidas).length > 0;
  const passos: Passo[] = [{ k: "venda", ico: "💰", nome: "Venda" }, ...(comCk ? [{ k: "ck", ico: "✏️", nome: "Medida e checklist" }] : []), { k: "fabrica", ico: "🏭", nome: "Compra e fábrica" }, { k: "entrega", ico: "🚚", nome: "Entrega" },
    { k: "agendar", ico: "📅", nome: "Agendar montagem" }, { k: "marcada", ico: "🔧", nome: "Montagem marcada" }, 
    ...(presa.length ? [{ k: "assist", ico: "🧩", nome: "Assistência" }, { k: "fim", ico: "🏁", nome: "Montado" }] : [{ k: "fim", ico: "🏁", nome: "Montado" }, ...(temAss ? [{ k: "assist", ico: "🧩", nome: "Assistência" }] : [])])];
  const R = (atual: string, titulo: string, texto: string, tom: "ok" | "andando" | "alerta" | "vazio" = "andando", fim = false) => ({ passos, atual, titulo, texto, tom, fim });
  // a venda tem linha pronta e projeto: montar a linha pronta não encerra a compra
  const osProj = mont.some(temProjeto) || mont.some((x: any) => arr(c.fim?.x?.os).includes(x)), finalPend = !!c.fim && !c.compl && !osProj, romFim = saidas([c.fim]);
  const ckPend = !!ck && !c.fim && !osProj && ck.etapa !== "desistiu";
  const emFabrica = finalPend && !romFim.length && Date.now() - ms(c.fim) < 120 * DIA ? " O projeto, venda final nº " + c.fim.numero + ", ainda está na compra ou na fábrica." : "";
  const ult = c.fim || c.ini, dias = Math.max(0, Math.floor((Date.now() - ms(ult)) / DIA)), ha = dias === 0 ? "hoje" : dias === 1 ? "há 1 dia" : "há " + dias + " dias";

  if (/cancel|devol/i.test(ult.situacao || "")) return R("venda", "Venda cancelada", "A venda nº " + ult.numero + " está como “" + ult.situacao + "” no Tático.", "alerta");
  if (presa.length) return R("assist", "Montagem parada, com a assistência", parte + (presa.some((x: any) => /PARTS/.test(x.status || "")) ? "Esperando peça para terminar." : presa.some((x: any) => /REJECT/.test(x.status || "")) ? "A montagem foi recusada na conferência e precisa voltar." : "O montador passou para a assistência técnica."), "alerta");
  if (agendar.length) return R("agendar", "Aguardando agendar a montagem", parte + "A O.S. foi aberta em " + dia(agendar[0].criado) + " e ainda não tem dia." + emFabrica);
  if (marcada.length) { const d = marcada.map((x: any) => x.dia).filter(Boolean).sort()[0], passou = d && new Date(d).getTime() < Date.now() - DIA;
    return R("marcada", passou ? "Montagem passou do dia e não foi finalizada" : "Aguardando a montagem marcada", parte + (d ? (passou ? "Estava marcada para " : "Marcada para ") + dia(d) : "Já tem montador, sem dia na agenda") + (marcada[0].montador ? " com " + marcada[0].montador : "") + "." + emFabrica, passou ? "alerta" : "andando"); }
  if (assAb.length) return R("assist", mont.length ? "Finalizado, mas gerou assistência" : "Em assistência", assAb.length + (assAb.length > 1 ? " assistências em aberto" : " assistência em aberto") + (assAb.some((x: any) => /PARTS/.test(x.status || "")) ? ", esperando peça." : ".") + porque(assAb) + emFabrica, "alerta");
  const jaLp = mont.length ? "A linha pronta já foi montada. " : "", rom = finalPend ? romFim : saidas(c.vendas), ulSaida = rom[rom.length - 1];
  if (finalPend && dias > 120) return R("", "Sem registro da montagem do projeto", jaLp + "A venda final nº " + c.fim.numero + " é de " + dias + " dias atrás e não tem romaneio nem O.S. no 360.", "vazio");
  if (finalPend && !ulSaida && !/aprova/i.test(ult.situacao || "")) { const lp = saidas(c.vendas).pop();
    return R("fabrica", "Projeto na compra ou na fábrica", (jaLp || (lp ? "A linha pronta saiu para entrega em " + dia(lp.data) + ". " : "")) + "A venda final nº " + c.fim.numero + " foi lançada " + ha + " e o projeto ainda não saiu para entrega."); }
  if (mont.length && !finalPend && !(ckPend && dias <= 120)) return temAss ? R("assist", "Finalizado. Teve assistência, já resolvida", "Montagem pronta e " + ass.length + (ass.length > 1 ? " assistências resolvidas." : " assistência resolvida.") + porque(ass), "ok", true) : R("fim", "Finalizado", "Montagem pronta, sem assistência.", "ok", true);
  if (ass.length && !mont.length && !c.fim && !ckPend && !rom.length) return R("assist", "Assistência resolvida", "A O.S. da montagem original não está no 360.", "ok", true);
  if (ulSaida && !ckPend) { const hojeOntem = Date.now() - new Date(ulSaida.data + "T00:00").getTime() < 2 * DIA, com = "Romaneio " + ulSaida.romaneio + (ulSaida.freteiro ? " com " + ulSaida.freteiro : "") + ", de " + dia(ulSaida.data) + ". ";
    return hojeOntem ? R("entrega", "Saiu para entrega", com + "Ainda não tem O.S. de montagem.") : R("entrega", "Entregue, sem O.S. de montagem", com + "Ou o produto não leva montagem, ou falta abrir a O.S.", "ok", true); }
  if (!ckPend && !finalPend && ent.some((x: any) => x.quando)) return R("agendar", "Entregue, aguardando a montagem", "Entregue em " + dia(ent.find((x: any) => x.quando).quando) + ". A O.S. de montagem ainda não foi aberta.");
  if (!ckPend && !finalPend && ent.length) return R("entrega", "Na entrega", "Já está em romaneio, ainda sem a confirmação de entregue.");
  const feitoCk = ck && (ck.etapa === "realizado" || ck.finalizado || ck.assinado || c.fim);
  if (ck && !feitoCk && ck.etapa !== "desistiu") return R("ck", ck.etapa === "agendado" ? "Aguardando o checklist" : ck.etapa === "em_obras" ? "Parado: cliente em obra" : "Aguardando marcar o checklist",
    ck.etapa === "agendado" ? jaLp + "Marcado para " + diaH(ck.agendado) + (ck.projetista ? " com " + ck.projetista : "") + "." : jaLp + "Só depois do checklist o projeto vai para a compra.");
  if (ck && feitoCk && !c.fim) return R("ck", "Checklist feito, falta a venda final", jaLp + "O projetista ainda não lançou a venda do projeto final.");
  if (/aprova/i.test(ult.situacao || "")) return R("venda", "Aguardando aprovação da venda", "A venda nº " + ult.numero + " está como “" + ult.situacao + "” no Tático " + ha + ".");
  if (dias > 90) return R("", "Sem registro de entrega", "A venda é de " + dias + " dias atrás e o 360 não tem entrega nem O.S. dela. Pode já ter sido entregue antes de o 360 registrar, ou não levar montagem.", "vazio");
  return R("fabrica", "Na compra ou na fábrica", "A venda nº " + ult.numero + " foi lançada " + ha + " e ainda não tem entrega registrada. O 360 ainda não recebe a informação que separa “aguardando compra” de “fábrica”.");
}

function Estagio({ c }: { c: Compra }) {
  const e = estagio(c), at = e.passos.findIndex(p => p.k === e.atual);
  return <div className={"jr-est t-" + e.tom}>
    <div className="jr-est-t"><small>Onde está agora</small><b>{e.titulo}</b><p>{e.texto}</p></div>
    <ol>{e.passos.map((p, i) => { const st = at < 0 ? "" : i < at || (e.fim && i === at) ? "feito" : i === at ? "atual" : "";
      return <li key={p.k} className={st} aria-current={i === at ? "step" : undefined}><i>{p.ico}</i><span>{p.nome}</span></li>; })}</ol></div>;
}

/** a conversa do WhatsApp do marketing que trouxe esta compra: a última até o dia da venda, em até 180 dias */
function anuncioDa(c: Compra, l: any[]) {
  const ate = Math.min(...c.vendas.map(ms)) + DIA;
  return l.filter(x => { const t = new Date(x.em).getTime(); return t <= ate && t >= ate - 181 * DIA; }).sort((a, b) => Number(!!b.campanha_id) - Number(!!a.campanha_id) || new Date(b.em).getTime() - new Date(a.em).getTime())[0] || null;
}

function Topo({ c }: { c: Compra }) {
  const V = ({ v, t }: { v: any; t: string }) => <div className="jr-vd"><span>{t}</span><b>nº {v.numero}</b><small>{dia(v.data)} · {doCk(v) ? "lançada por " + projetistaDe(v) + ", do checklist" : v.vendedor}</small>
    <div className="jr-vv"><div><i>Valor bruto</i><strong>{fmtMoeda(n(v.valor_tabela))}</strong></div><div><i>Revertido</i><strong>{temRevertido(v) ? fmtMoeda(n(v.valor_recebido)) : "sem valor"}</strong></div>
      {v === c.ini && comVend(v) > 0 && <div><i>Comissão do vendedor ({pct(PCT_VENDEDOR)})</i><strong>{fmtMoeda(comVend(v))}</strong></div>}
      {v === c.fim && c.eco && !(c.eco as any).misturado && <div><i>Comissão do checklist{c.eco.comissao ? " (" + pct(c.eco.faixa) + " da economia)" : ""}</i><strong>{c.eco.comissao ? fmtMoeda(c.eco.comissao) : "não gerou"}</strong></div>}</div></div>;
  return <div className="jr-topo"><V v={c.ini} t={c.fim ? "Venda inicial" : "Venda"} />
    <div className="jr-meio"><em>✏️</em><b>{c.ck ? (c.ck.projetista || "Checklist") : "Sem checklist"}</b><small>{c.ck ? (c.ck.realizado ? "checklist em " + dia(c.ck.realizado) : c.ck.assinado ? "assinado em " + dia(c.ck.assinado) : c.ck.agendado ? "marcado para " + dia(c.ck.agendado) : "a agendar") : ""}</small></div>
    {c.fim ? <V v={c.fim} t={c.compl ? "Complemento lançado no checklist" : "Venda final"} /> : <div className="jr-vd vazio"><span>Venda final</span><b>Ainda não existe</b><small>{c.ck ? "Aparece quando o projetista lançar a venda do projeto final." : "Só existe quando a compra passa pelo checklist."}</small></div>}
  </div>;
}

function Economia({ c }: { c: Compra }) {
  const e = c.eco as any;
  if (!e) return <div className="jr-q"><h3>O que o checklist economizou</h3><p className="jr-nota">{!c.ck ? "Esta compra não passou pelo checklist." : c.compl ? "O projetista não informou a recuperação. O checklist lançou só um complemento de " + fmtMoeda(n(c.fim.valor_tabela)) + ", sem refazer a venda inicial." : c.fim ? "O projetista não informou a recuperação, e os valores das duas vendas são diferentes demais para estimar." : "Ainda sem valor: o projetista informa no fim do checklist."}</p></div>;
  const mx = Math.max(e.antes, e.depois, 1), subiu = e.dif < 0;
  const Barra = ({ t, v, cl }: { t: string; v: number; cl: string }) => <div className="jr-br"><span>{t}</span><div><i className={cl} style={{ width: Math.max(2, v / mx * 100) + "%" }} /></div><b>{fmtMoeda(v)}</b></div>;
  return <div className="jr-q"><h3>O que o checklist economizou{!e.informado && <small>estimado pelas duas vendas</small>}</h3>
    <Barra t="Projeto antes" v={e.antes} cl="antes" /><Barra t="Projeto depois" v={e.depois} cl="depois" />
    <div className="jr-conta">
      <div><span>{subiu ? "Projeto aumentou" : "Diferença no bruto"}</span><b>{fmtMoeda(Math.abs(e.dif))}</b></div><u>−</u>
      <div><span>Desconto da venda</span><b>{pct(e.desc)}</b></div><u>=</u>
      <div className="forte"><span>Economia real, no revertido</span><b>{fmtMoeda(e.real)}</b></div></div>
    {e.fora > 1 && <p className="jr-nota" style={{ marginBottom: 6 }}>Ficam fora da conta {fmtMoeda(e.fora)} de linha pronta: ela não passa pelo projeto.</p>}
    <p className={"jr-com" + (e.comissao ? "" : " nao")}>{e.misturado ? "A venda tem linha pronta junto com o projeto e o 360 não tem o valor do cupom separado, então a comissão não dá para calcular aqui."
      : !e.informado ? (e.comissao ? <>Pela regra, gera comissão de <b>{fmtMoeda(e.comissao)}</b> para {e.quem || "o projetista"} ({pct(e.faixa)} da economia). Ainda não foi lançada no 360.</>
        : subiu ? "O projeto aumentou no checklist: não houve economia nem comissão." : <>Não gera comissão para {e.quem || "o projetista"}: pela regra, a economia precisa chegar a {fmtMoeda(500)}.</>)
      : e.comissao ? <>Gerou comissão de <b>{fmtMoeda(e.comissao)}</b> para {e.quem} ({pct(e.faixa)} da economia) · {ST_REC[e.status] || e.status}</>
      : subiu ? "O projeto aumentou no checklist: não houve economia nem comissão." : "Não gerou comissão: a economia ficou abaixo da faixa mínima."}</p>
    <p className="jr-nota" style={{ marginTop: 6 }}>Regra: até {fmtMoeda(499.99)} não paga, de {fmtMoeda(500)} a {fmtMoeda(2999.99)} paga 2% e a partir de {fmtMoeda(3000)} paga 5%, sobre a economia real.</p>
  </div>;
}

function Custos({ l, c }: { l: Custo[]; c: Compra }) {
  const t = l.reduce((s, x) => s + x.v, 0), contam = queContam(c), base = contam.reduce((s, v) => s + n(v.valor_recebido), 0);
  return <div className="jr-q"><h3>O que esta compra consumiu</h3>
    <div className="jr-tot"><b>{fmtMoeda(t)}</b>{base > 0 && t > 0 && <span>{pct(t / base * 100)} do revertido {contam.length > 1 ? "da venda e do complemento" : "da venda" + (c.fim ? (contam[0] === c.fim ? " final" : " inicial") : "")}</span>}</div>
    {t > 0 ? <><div className="jr-pilha" aria-hidden="true">{l.map(x => <i key={x.k} style={{ flex: x.v, background: x.cor }} />)}</div>
      <ul className="jr-cst">{l.map(x => <li key={x.k}><i style={{ background: x.cor }} /><span>{x.nome}{x.obs && <small>{x.obs}</small>}</span><b>{fmtMoeda(x.v)}</b></li>)}</ul></> : <p className="jr-nota">Nenhum custo registrado até agora.</p>}
  </div>;
}

export function Jornada() {
  const { toast, irPara, preset } = useApp() as any;
  const [leads, setLeads] = useState<any[]>([]);
  const [q, setQ0] = useState(""), qAtual = useRef(""), setQ = (v: string) => { qAtual.current = v; setQ0(v); }, [d, setD] = useState<any>(null), [indo, setIndo] = useState(false), [sel, setSel] = useState(0);
  const [ver, setVer] = useState(false);
  const podeValores = !!d?.ver_valores;
  OCULTA = !(podeValores && ver);
  const compras = useMemo(() => {
    if (!d?.achou) return [];
    const rs = arr(d.roms), comRom = (o: any) => o.assist_tec ? { ...o, rom: rs.filter((x: any) => x.assist === String(o.assist_tec)) } : o;
    const l = juntarCompras(arr(d.vendas).map(acerta).map((v: any) => ({ ...v, x: { ...v.x, os: v.x?.os?.map(comRom) || null, rom: rs.filter((x: any) => !x.assist && x.venda === v.numero) } })));
    // a S.A. não diz de qual venda é: vai para a última compra já montada antes dela
    arr(d.avulsas).filter((o: any) => !/CANCEL/.test(o.status || "")).forEach((o: any) => {
      const t = new Date(o.criado).getTime(), antes = l.filter(c => ms(c.ini) <= t), alvo = antes.find(c => c.vendas.some(v => arr(v.x?.os).some((x: any) => !x.assist))) || antes[0];
      if (alvo) alvo.ini.x = { ...alvo.ini.x, os: [...arr(alvo.ini.x?.os), o] };
    });
    return l;
  }, [d]);

  // vindo da busca única: já abre a jornada do cliente escolhido
  useEffect(() => { if (preset?.busca) { setQ(preset.busca); buscar(undefined, preset.busca); } }, [preset?.busca]);
  async function buscar(e?: any, texto?: string) {
    e?.preventDefault?.();
    const q = (texto ?? qAtual.current).trim();
    if (!q) return;
    setIndo(true); setD(null); setLeads([]); pedidos.current.clear();
    const [{ data, error }, a] = await Promise.all([sb.rpc("jornada_compra", { p_busca: q.trim() }), sb.rpc("jornada_anuncio", { p_busca: q.trim() })]);
    setLeads(arr(a.data));
    if (error) { setIndo(false); return toast(error.message); }
    const nums = arr((data as any)?.vendas).map(v => String(v.numero)), tec = arr((data as any)?.vendas).flatMap(v => arr(v.x?.os)).map(o => o.assist_tec).filter(Boolean).map(String);
    const { data: roms } = nums.length ? await sb.rpc("jornada_romaneios", { p_vendas: nums, p_assist: tec }) : { data: [] };
    setIndo(false); setD({ ...(data as any), roms });
  }
  // abre na compra da venda pesquisada; buscando por nome, CPF ou telefone, na compra mais completa
  useEffect(() => {
    const num = q.replace(/\D/g, ""), i = compras.findIndex(c => c.vendas.some(v => v.numero === num));
    const j = compras.findIndex(c => c.ck || c.vendas.some(v => arr(v.x?.os).length));
    setSel(i >= 0 ? i : Math.max(0, j));
  }, [d?.cliente]);
  // o motivo é lido do Exact uma vez por compra aberta; o que já foi lido vem guardado do banco
  const pedidos = useRef(new Set<number>());
  const muda = (f: (o: any) => any) => setD((x: any) => x && ({ ...x, avulsas: x.avulsas && arr(x.avulsas).map(f), vendas: arr(x.vendas).map((v: any) => ({ ...v, x: v.x && { ...v.x, os: v.x.os?.map(f) || null } })) }));
  useEffect(() => {
    const ids = arr(compras[sel]?.vendas).flatMap(v => arr(v.x?.os)).filter((o: any) => o.assist && !pedidos.current.has(o.os)).map((o: any) => Number(o.os)).slice(0, 12);
    if (!ids.length) return;
    ids.forEach(i => pedidos.current.add(i));
    const meu = (o: any) => ids.includes(Number(o.os));
    muda(o => meu(o) ? { ...o, buscando: true } : o);
    exactMotivo({ os: ids }).then(r => r.os || {}, () => ({})).then((r: any) => muda(o => { if (!meu(o)) return o; const x = r[o.os];
      return { ...o, buscando: false, ...(x ? { pedidos: arr(x.pedidos).length ? x.pedidos : o.pedidos, tatico: arr(x.tatico).length ? x.tatico : o.tatico, finalizada: x.finalizada || o.finalizada } : {}) }; }));
  }, [compras, sel]);
  const salvo = (os: number, p: any) => setD((x: any) => ({ ...x, vendas: x.vendas.map((v: any) => ({ ...v, x: { ...v.x, os: v.x?.os?.map((o: any) => o.os === os ? { ...o, peca: p } : o) || null } })) }));

  const c = compras[sel];
  const M = c ? montar(c, d, os => irPara("mt_motivo", { os }), salvo, anuncioDa(c, leads)) : null;
  const outras = c ? c.vendas.filter(v => v !== c.ini && v !== c.fim) : [];

  return <section className="view active">
    <style>{CSS}</style>
    <div className="view-head"><div><h2>🗺 Jornada do cliente</h2>
      <p className="hint">A compra inteira num lugar só: venda inicial, checklist, venda final, montagem e assistência. Busque por nome, CPF, telefone ou nº da venda.</p></div></div>

    <form className="jr-busca" onSubmit={buscar}>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, CPF, telefone ou nº da venda" />
      <button className="btn primary" disabled={indo}>{indo ? "Procurando…" : "Ver a jornada"}</button>
    </form>

    {d && d.achou === false && <p className="hint">Não achei ninguém com “{d.busca || q}”. Tente o CPF ou o nº da venda.</p>}

    {c && M && <>
      <div className="jr-cli">
        <div className="jr-av">{(d.cliente.nome || "?").charAt(0)}</div>
        <div><b>{d.cliente.nome}</b>
          <small>{d.cliente.cpf ? "CPF " + d.cliente.cpf + " · " : ""}{[...new Set([d.cliente.telefone1, d.cliente.telefone2].filter(Boolean))].join(" · ")}</small>
          {d.cliente.endereco && <small>{d.cliente.endereco}</small>}</div>
      </div>

      {compras.length > 1 && <div className="jr-sel" role="group" aria-label="Compras deste cliente">{compras.map((x, i) => <button key={x.ini.numero} className={i === sel ? "on" : ""} aria-pressed={i === sel} onClick={() => setSel(i)}>
        <b>{x.ini.numero}{x.fim ? " → " + x.fim.numero : ""}</b><small>{dia(x.ini.data)} · {x.ck ? "com checklist" : x.vendas.some(v => arr(v.x?.os).length) ? "com montagem" : "sem checklist"}</small></button>)}</div>}

      {podeValores ? <div style={{ display: "flex", justifyContent: "flex-end", margin: "-4px 0 8px" }}>
        <button className="btn sm" onClick={() => setVer(v => !v)} title="Os valores aparecem só para Gestão e gerentes">{ver ? "🙈 Esconder valores" : "👁 Ver valores"}</button></div>
        : <p className="hint" style={{ margin: "-4px 0 8px" }}>🔒 Valores visíveis só para a Gestão e os gerentes. Aqui aparecem a etapa e o histórico do cliente.</p>}
      <Topo c={c} />
      <JornadaProdutos vendas={[...(c.fim ? [{ numero: String(c.fim.numero), rotulo: c.compl ? "Complemento" : "Venda final" }] : []), { numero: String(c.ini.numero), rotulo: "Venda inicial" }, ...outras.map(v => ({ numero: String(v.numero), rotulo: "Outra venda" }))].slice(0, 8)} />
      <Estagio c={c} />
      {M.avisos.map(a => <p key={a} className="jr-aviso">⚠️ {a}</p>)}
      {!OCULTA && <div className="jr-duas"><Economia c={c} /><Custos l={M.custos} c={c} /></div>}

      <nav className="jr-faixa" aria-label="Etapas da compra">{M.etapas.map(e => <button key={e.k} className={"e-" + e.estado} onClick={() => document.getElementById("jr-" + e.k)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
        <span>{e.ico}</span><b>{e.nome}</b><small>{e.resumo}</small><em>{e.rot || (e.custo ? fmtMoeda(e.custo) : "—")}</em></button>)}</nav>

      <div className="jr-etapas">{M.etapas.map(e => <div key={e.k} id={"jr-" + e.k} className={"jr-et e-" + e.estado}>
        <div className="jr-tt"><span>{e.ico}</span><div><b>{e.nome}</b><small>{[dia(e.quando), ESTADO[e.estado]].filter(Boolean).join(" · ")}</small></div>{e.custo ? <strong>{fmtMoeda(e.custo)}</strong> : null}</div>
        {e.corpo}</div>)}</div>

      {outras.length > 0 && <div className="jr-q jr-out"><h3>Outras vendas desta compra</h3>
        <p className="jr-nota">São do mesmo cliente e do mesmo período. As etapas e os custos delas já estão somados acima, mas o valor não é somado ao da venda inicial: muitas vezes é o mesmo dinheiro lançado de novo.</p>
        {outras.map(v => <div key={v.numero} className="jr-ov"><b>{v.numero}</b><span>{dia(v.data)} · {v.vendedor}</span><span>bruto {fmtMoeda(n(v.valor_tabela))}</span><span>revertido {temRevertido(v) ? fmtMoeda(n(v.valor_recebido)) : "—"}</span></div>)}</div>}

      {!OCULTA && <p className="jr-rodape">Os valores são os que a loja tem em sistema. A comissão do vendedor é {pct(PCT_VENDEDOR)} do revertido da venda inicial, para quem vendeu. A do projetista é sobre a economia real, pela regra do checklist. O custo de fábrica não existe em nenhum sistema, então esta tela não calcula lucro nem margem.</p>}
    </>}
  </section>;
}

const CSS = `
.jr-busca{display:flex;gap:8px;margin:12px 0 18px;flex-wrap:wrap}
.jr-busca input{flex:1;min-width:240px;padding:11px 14px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--ink);font:inherit;font-size:15px}
.jr-est{background:var(--vidro);border:1px solid var(--vidro-b);border-radius:22px;box-shadow:var(--shadow);padding:16px 20px;margin:0 0 14px;--t:var(--primary)}
.jr-est.t-alerta{--t:var(--danger)}.jr-est.t-andando{--t:var(--warn)}.jr-est.t-vazio{--t:var(--ink-soft)}
.jr-est-t small{font-size:13px;color:var(--ink-soft)}.jr-est-t b{display:block;font-size:21px;letter-spacing:-.02em;color:var(--t)}.jr-est-t p{margin:2px 0 0;font-size:14px;line-height:1.45}
.jr-est ol{list-style:none;display:flex;margin:11px 0 0;padding:5px 0 0;overflow-x:auto}
.jr-est li{flex:1 0 92px;display:flex;flex-direction:column;align-items:center;gap:6px;position:relative;text-align:center;font-size:12.5px;color:var(--ink-soft)}
.jr-est li::before{content:"";position:absolute;top:17px;left:-50%;width:100%;height:3px;background:var(--line)}.jr-est li:first-child::before{display:none}
.jr-est li i{font-style:normal;position:relative;z-index:1;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--surface);border:2px solid var(--line);font-size:16px}
.jr-est li.feito::before,.jr-est li.atual::before{background:var(--primary)}.jr-est li.feito i{background:var(--primary);border-color:var(--primary);color:#fff}.jr-est li.feito i *{color:#fff!important}.jr-est li.feito{color:var(--ink)}
.jr-est li.atual i{border:3px solid var(--t);color:var(--t);box-shadow:0 0 0 4px color-mix(in srgb,var(--t) 18%,transparent)}.jr-est li.atual{color:var(--ink);font-weight:800}
.jr-cli{display:flex;gap:13px;align-items:center;margin-bottom:14px}
.jr-av{width:50px;height:50px;border-radius:50%;background:var(--verde);color:#fff;display:grid;place-items:center;font-size:22px;font-weight:800;flex:none}
.jr-cli b{font-size:18px}.jr-cli small{display:block;color:var(--ink-soft);font-size:13px}
.jr-sel{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.jr-sel button{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:15px;padding:9px 14px;text-align:left;font:inherit;cursor:pointer}
.jr-sel button b{display:block;font-size:14px}.jr-sel button small{font-size:12px;color:var(--ink-soft)}
.jr-sel button.on{background:var(--verde);color:#fff;border-color:transparent}.jr-sel button.on small{color:#D8F3E4}
.jr-topo{display:grid;grid-template-columns:1fr auto 1fr;gap:18px;align-items:stretch;background:var(--verde-hero);color:#fff;border-radius:24px;padding:20px 22px;margin-bottom:14px;box-shadow:0 16px 34px rgba(6,64,42,.22)}
.jr-vd span{font-size:13px;color:#CFEBDB;font-weight:600}.jr-vd>b{display:block;font-size:23px;letter-spacing:-.02em;margin:1px 0}.jr-vd>small{font-size:13px;color:#DDF3E7}
.jr-vv{display:flex;gap:24px;flex-wrap:wrap;margin-top:13px}.jr-vv i{display:block;font-style:normal;font-size:12.5px;color:#CFEBDB}.jr-vv strong{font-size:18px;letter-spacing:-.01em}
.jr-vd.vazio{opacity:.85}
.jr-meio{min-width:170px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;position:relative;padding:0 8px}
.jr-meio::before{content:"";position:absolute;left:0;right:0;top:calc(50% - 22px);border-top:2px dashed rgba(255,255,255,.45)}
.jr-meio em{position:relative;font-style:normal;width:46px;height:46px;border-radius:50%;background:#F0AE2B;color:#3B2600;display:grid;place-items:center;font-size:21px;margin-bottom:6px}
.jr-meio small{font-size:12.5px;color:#DDF3E7}
.jr-aviso{background:var(--warn-bg);color:var(--warn);border-radius:14px;padding:11px 15px;font-size:14px;margin:0 0 14px}
.jr-duas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:14px}
.jr-q{background:var(--vidro);border:1px solid var(--vidro-b);border-radius:22px;padding:17px 19px;box-shadow:var(--shadow)}
.jr-q h3{font-size:16px;margin:0 0 12px;display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap}.jr-q h3 small{font-size:12.5px;color:var(--warn);font-weight:600}
.jr-br{display:grid;grid-template-columns:104px 1fr 108px;gap:10px;align-items:center;font-size:13.5px;margin-bottom:8px}
.jr-br span{color:var(--ink-soft)}.jr-br>b{text-align:right;white-space:nowrap}.jr-br div{height:18px;border-radius:99px;background:var(--line-soft);overflow:hidden}.jr-br i{display:block;height:100%;border-radius:99px}
.jr-br i.antes{background:#9FB8AC}.jr-br i.depois{background:#00864E}
.jr-conta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 12px}
.jr-conta>div{flex:1 1 110px}.jr-conta span{display:block;font-size:12.5px;color:var(--ink-soft);line-height:1.3}.jr-conta b{font-size:17px;letter-spacing:-.01em;white-space:nowrap}
.jr-conta u{text-decoration:none;font-size:20px;color:var(--ink-faint)}
.jr-conta .forte{background:var(--primary-soft);border-radius:15px;padding:10px 13px;flex:1 1 150px}.jr-conta .forte b{font-size:21px;color:var(--primary)}
.jr-com{margin:0;font-size:13.5px;line-height:1.45;color:var(--ink)}.jr-com.nao{color:var(--ink-soft)}
.jr-tot{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.jr-tot b{font-size:27px;letter-spacing:-.03em}.jr-tot span{font-size:13px;color:var(--ink-soft)}
.jr-pilha{display:flex;gap:3px;height:14px;border-radius:99px;overflow:hidden;margin:9px 0 12px}.jr-pilha i{min-width:4px}
.jr-cst{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}.jr-cst li{display:flex;gap:10px;align-items:flex-start;font-size:14px}
.jr-cst li>i{width:11px;height:11px;border-radius:50%;margin-top:5px;flex:none}.jr-cst span{flex:1;min-width:0}.jr-cst small{display:block;font-size:12.5px;color:var(--ink-soft)}.jr-cst b{white-space:nowrap}
.jr-faixa{display:flex;gap:8px;overflow-x:auto;padding:4px 2px 12px;margin-bottom:4px}
.jr-faixa button{flex:1 0 112px;border:1px solid var(--vidro-b);background:var(--vidro);color:var(--ink);border-radius:18px;padding:11px 8px;font:inherit;text-align:center;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:0}
.jr-faixa button>span{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-size:19px;margin-bottom:4px}
.jr-faixa b{font-size:13.5px}.jr-faixa small{font-size:12px;color:var(--ink-soft);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.jr-faixa em{font-style:normal;font-size:13px;font-weight:700}
.jr-faixa .e-ok>span,.jr-et.e-ok .jr-tt>span{background:var(--st-concluida-bg);color:var(--st-concluida)}
.jr-faixa .e-andando>span,.jr-et.e-andando .jr-tt>span{background:var(--warn-bg);color:var(--warn)}
.jr-faixa .e-alerta>span,.jr-et.e-alerta .jr-tt>span{background:var(--danger-bg);color:var(--danger)}
.jr-faixa .e-vazio>span,.jr-et.e-vazio .jr-tt>span{background:var(--tn-grey);color:var(--ink-faint)}
.jr-faixa .e-vazio b{color:var(--ink-soft)}
.jr-etapas{columns:2;column-gap:14px}
.jr-et{break-inside:avoid;background:var(--vidro);border:1px solid var(--vidro-b);border-radius:20px;padding:14px 16px;margin-bottom:14px;box-shadow:var(--shadow)}
.jr-tt{display:flex;align-items:center;gap:11px;margin-bottom:8px}.jr-tt>span{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-size:18px;flex:none}
.jr-tt>div{flex:1;min-width:0}.jr-tt b{font-size:15.5px;display:block}.jr-tt small{font-size:12.5px;color:var(--ink-soft)}.jr-tt strong{font-size:17px;white-space:nowrap}
.jr-ln{display:flex;gap:10px;font-size:13.5px;padding:3px 0;line-height:1.4}.jr-ln>span{color:var(--ink-soft);width:126px;flex:none}.jr-ln em{font-style:normal;flex:1;min-width:0;overflow-wrap:anywhere}
.jr-bloco+.jr-bloco{border-top:1px solid var(--line);margin-top:8px;padding-top:8px}
.jr-nota{font-size:13px;color:var(--ink-soft);margin:0;line-height:1.45}
.jr-oque{margin:0 0 4px;font-size:14.5px;font-weight:700;line-height:1.35;color:var(--ink)}
.jr-mot{background:color-mix(in srgb,var(--danger) 8%,transparent);border-left:4px solid var(--danger);border-radius:12px;padding:10px 12px;margin:0 0 9px}.jr-mot small{font-size:12.5px;font-weight:700;color:var(--danger)}.jr-mot b{display:block;font-size:14.5px;line-height:1.35}.jr-mot p{margin:1px 0 0;font-size:14px;line-height:1.45;overflow-wrap:anywhere}.jr-mot>div+div{margin-top:8px}.jr-mot .btn{margin-top:9px}
.jr-rel+.jr-rel{margin-top:8px}.jr-rel small{font-size:12.5px;color:var(--ink-soft)}.jr-rel p{margin:1px 0 0;font-size:13.5px;line-height:1.45;white-space:pre-line}
.jr-falta{color:var(--warn);font-weight:600}
.jr-link{background:transparent;border:0;color:var(--primary);font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:2px 0 2px 9px;text-decoration:underline}
.jr-peca{display:flex;gap:6px;flex-wrap:wrap}.jr-peca input{flex:1 1 110px;min-width:0;padding:7px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);font-size:13.5px}
.jr-hist{margin-top:8px}.jr-hist summary{cursor:pointer;font-size:13.5px;font-weight:700;color:var(--primary);padding:4px 0}
.jr-hist[open]>div{border-top:1px solid var(--line-soft);padding:7px 0}.jr-hist small{font-size:12px;color:var(--ink-soft)}.jr-hist p{margin:1px 0 0;font-size:13.5px;line-height:1.4;white-space:pre-line}
.jr-out{margin:14px 0}.jr-ov{display:flex;gap:6px 18px;flex-wrap:wrap;font-size:13.5px;padding:9px 0 0}.jr-ov span{color:var(--ink-soft)}
.jr-rodape{font-size:12.5px;color:var(--ink-soft);margin:4px 0 0}
@media(max-width:1000px){.jr-duas{grid-template-columns:1fr}.jr-etapas{columns:1}}
@media(max-width:760px){.jr-topo{grid-template-columns:1fr;gap:14px}.jr-meio{flex-direction:row;gap:10px;justify-content:flex-start;padding:0}.jr-meio::before{display:none}.jr-meio em{margin:0}.jr-faixa button{flex:0 0 112px}.jr-br{grid-template-columns:92px 1fr 100px}}
`;


/** 📲 O que a montagem falou com o cliente pelo WhatsApp: data oferecida, resposta, avisos — para o gerente,
 *  quando o cliente vem reclamar que "ninguém agendou", ver que foi mandada mensagem e se ele respondeu. */
const ETAPA_AG: Record<string, string> = { aguardando: "📨 Data enviada — aguardando o cliente responder", agendado: "✅ Agendado", manual: "💬 Cliente respondeu — setor vai confirmar",
  outra_data: "🔁 Cliente pediu outra data", sem_resposta: "📵 Cliente não respondeu — voltou para agendar", ligar: "📞 Cliente não responde — setor vai ligar",
  em_obra: "🏗 Em obra / aguardando o cliente liberar", cancelado: "🚫 Cliente disse que não precisa de montagem", a_agendar: "Na fila para agendar" };
const MODELO: Record<string, string> = { oferta: "Mensagem com a data da montagem", confirmado: "Confirmação da data", sem_resposta: "Aviso: data liberada por falta de resposta",
  texto: "Mensagem escrita", abrir: "Mensagem para abrir a conversa", confirmou: "Cliente confirmou", outra_data: "Cliente pediu outra data", nao_precisa: "Cliente disse que não precisa",
  outro: "Cliente escreveu", ciente: "Cliente ciente", resolvido: "Atendimento finalizado" };
function ContatosMontagem({ x }: { x: any }) {
  const ag = x.agendamento360, l = arr(x.contatos);
  if (!ag && !l.length) return null;
  const dm = (s: string) => s ? String(s).slice(8, 10) + "/" + String(s).slice(5, 7) : "";
  const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 10, background: "#F1F8F4", border: "1px solid #BFE0CE" }}>
    <div style={{ fontWeight: 800, fontSize: 13 }}>📲 Contatos com o cliente (WhatsApp da montagem)</div>
    {ag && <div style={{ fontSize: 13, marginTop: 3 }}><b>{ETAPA_AG[ag.etapa] || ag.etapa}</b>{arr(ag.dias).length ? " · " + dm(ag.dias[0]) + (ag.hora ? " às " + ag.hora : "") + (ag.montador ? " com " + ag.montador : "") : ""}{ag.obra ? " · " + ag.obra : ""}</div>}
    {l.map((c: any, i: number) => <div key={i} style={{ fontSize: 12.5, marginTop: 2, color: c.tipo === "falhou" ? "#b91c1c" : c.tipo === "respondeu" ? "#1F5E3F" : "#374151" }}>
      {quando(c.em)} · {c.tipo === "respondeu" ? "💬 " : c.tipo === "falhou" ? "❌ não saiu: " : "📤 "}{MODELO[c.modelo] || c.modelo}{c.por && c.tipo !== "respondeu" ? " · por " + c.por : ""}{c.texto && c.tipo !== "falhou" ? ": “" + c.texto + "”" : c.tipo === "falhou" && c.texto ? " " + c.texto : ""}</div>)}
  </div>;
}
