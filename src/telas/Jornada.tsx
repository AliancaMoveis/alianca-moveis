// JORNADA DO CLIENTE — a vida do cliente numa linha do tempo, venda por venda.
// Dinheiro: só o que a loja tem de verdade. Quanto a venda valia, quanto virou e o que ela
// consumiu depois. Custo de fábrica não existe em sistema nenhum, então aqui não há lucro
// nem margem — número inventado seria pior que número nenhum.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { fmtMoeda } from "../lib/regras";

const dia = (s: any) => s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "";
const diaH = (s: any) => s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const n = (v: any) => Number(v || 0);
const arr = (v: any) => Array.isArray(v) ? v : [];

type Et = { k: string; ico: string; nome: string; estado: "ok" | "andando" | "alerta" | "vazio"; quando?: any; linhas: [string, any][]; nota?: string; ir?: any };

function etapas(v: any): Et[] {
  const o = v.origem, ck = v.checklist, md = v.medida;
  const mont = arr(v.montagem).filter((x: any) => !x.pai), ass = arr(v.assistencia);
  const ent = arr(v.entrega), pv = arr(v.posvenda), av = arr(v.avaliacao);
  const rec = ck?.recuperacao;
  const E: Et[] = [];

  E.push(o ? {
    k: "origem", ico: "🧲", nome: o.tipo === "visita_consultor" ? "Visita do consultor" : "Veio pelo marketing",
    estado: "ok", quando: o.criado,
    linhas: [["Cadastrado por", o.cadastrou], ["Setor", o.setor], ["Consultor", o.consultor],
      ["Campanha", o.campanha ? "anúncio " + o.campanha : null], ["Visita", dia(o.visita)],
      ["Procura", o.linha_pronta === "sim" ? "🛋 Linha pronta" : o.linha_pronta === "nao" ? "📐 Planejado" : null]].filter(x => x[1]) as [string, any][],
  } : {
    k: "origem", ico: "🧲", nome: "Origem", estado: "vazio", linhas: [],
    nota: "Esta venda não nasceu de um atendimento do 360 — entrou direto pela loja, então não há anúncio, consultor nem visita registrados.",
  });

  E.push(o?.loja ? {
    k: "loja", ico: "🏬", nome: "Veio à loja", estado: "ok", quando: o.loja,
    linhas: [["Atendeu", o.atendente], ["Quer projeto pronto", o.quer_projeto === "sim" ? "sim" : o.quer_projeto === "nao" ? "não" : null]].filter(x => x[1]) as [string, any][],
  } : { k: "loja", ico: "🏬", nome: "Veio à loja", estado: "vazio", linhas: [], nota: "Sem data de vinda à loja registrada." });

  E.push({
    k: "venda", ico: "💰", nome: "Venda " + v.numero, estado: v.situacao === "Efetivada" ? "ok" : "alerta", quando: v.data,
    linhas: [["Vendedor", v.vendedor], ["Situação", v.situacao],
      ["Valor de tabela", fmtMoeda(n(v.valor_tabela))], ["Desconto", n(v.desconto) ? fmtMoeda(n(v.desconto)) : "—"],
      ["Valor recebido", fmtMoeda(n(v.valor_recebido))]] as [string, any][],
  });

  E.push(md ? {
    k: "medida", ico: "📐", nome: "Medida", estado: md.etapa === "liberada" ? "ok" : "andando", quando: md.criado,
    linhas: [["Etapa", md.etapa], ["Medidor", md.medidor], ["Ambientes", md.ambientes]].filter(x => x[1]) as [string, any][],
  } : { k: "medida", ico: "📐", nome: "Medida", estado: "vazio", linhas: [], nota: "Sem ficha de medida." });

  E.push(ck ? {
    k: "checklist", ico: "✏️", nome: "Checklist", estado: ck.etapa === "realizado" ? "ok" : "andando",
    quando: ck.realizado || ck.agendado || ck.criado,
    linhas: ([["Projetista", ck.projetista], ["Etapa", ck.etapa],
      ["Agendado", diaH(ck.agendado)], ["Realizado", diaH(ck.realizado)],
      rec && ["Valor antes", fmtMoeda(n(rec.valor_inicial))],
      rec && ["Valor depois", fmtMoeda(n(rec.valor_final))],
      rec && ["Diferença", (n(rec.diferenca) >= 0 ? "+" : "") + fmtMoeda(n(rec.diferenca))],
      rec && ["Desconto dado", rec.desconto_pct != null ? Number(rec.desconto_pct).toFixed(2) + "%" : null],
      rec && ["Recuperação", rec.recuperado ? "sim · " + (rec.status || "") : "não"],
    ].filter(Boolean) as any[]).filter((x: any) => x[1]) as [string, any][],
  } : { k: "checklist", ico: "✏️", nome: "Checklist", estado: "vazio", linhas: [], nota: "Sem ficha de checklist." });

  E.push(ent.length ? {
    k: "entrega", ico: "🚚", nome: "Entrega", estado: ent.some((x: any) => x.quando) ? "ok" : "andando",
    quando: ent[0]?.quando,
    linhas: ent.map((x: any) => [dia(x.quando) || x.situacao, (x.volumes ?? "?") + " de " + (x.de ?? "?") + " volumes" + (n(x.frete) ? " · frete " + fmtMoeda(n(x.frete)) : "")]) as [string, any][],
  } : { k: "entrega", ico: "🚚", nome: "Entrega", estado: "vazio", linhas: [], nota: "O romaneio do 360 ainda não cobre esta venda — a entrega existe, mas não está registrada aqui." });

  E.push(mont.length ? {
    k: "montagem", ico: "🔧", nome: "Montagem", estado: mont.some((x: any) => x.saiu || /FINALIZED|APPROVED|ANALYSIS/.test(x.status || "")) ? "ok" : "andando",
    quando: mont[0]?.criado,
    linhas: mont.flatMap((x: any) => {
      const d = arr(x.dias)[0];
      return [[("O.S. " + x.os), (x.montador || "sem montador") + (d?.ini ? " · " + dia(d.ini) : "") + (n(x.valor) ? " · " + fmtMoeda(n(x.valor)) : "") + (n(x.adicionais) ? " + adicional " + fmtMoeda(n(x.adicionais)) : "")]] as [string, any][];
    }),
  } : { k: "montagem", ico: "🔧", nome: "Montagem", estado: "vazio", linhas: [], nota: "Nenhuma O.S. de montagem existe — o pedido ainda não chegou à montagem." });

  E.push(ass.length ? {
    k: "assist", ico: "🧩", nome: "Assistência", estado: "alerta", quando: ass[0]?.criado,
    ir: ass[0]?.os,
    linhas: ass.flatMap((a: any) => ([
      [("O.S. " + a.os), (a.montador || "—") + " · " + dia(a.criado) + " · " + arr(a.itens).length + " item(ns)" + (a.fotos ? " · " + a.fotos + " fotos" : "")],
      ...(a.classe ? [["Responsabilidade", a.classe] as [string, any]] : [["Responsabilidade", "ainda não classificada"] as [string, any]]),
      ...arr(a.itens).slice(0, 8).map((i: any) => ["· " + (i.peca || "peça"), i.motivo] as [string, any]),
    ])),
  } : { k: "assist", ico: "✅", nome: "Sem assistência", estado: "ok", linhas: [], nota: "Nenhuma assistência aberta para esta venda." });

  if (pv.length) E.push({
    k: "posvenda", ico: "🛟", nome: "Pós-venda", estado: "alerta", quando: pv[0]?.quando,
    linhas: pv.flatMap((p: any) => ([
      [p.categoria || "Ocorrência", dia(p.quando)],
      ...(p.ocorrido ? [["O que houve", p.ocorrido] as [string, any]] : []),
      ...(p.responsabilidade ? [["Responsável", p.responsabilidade] as [string, any]] : []),
      ...(n(p.custo) ? [["Custo lançado", fmtMoeda(n(p.custo)) + (p.custo_desc ? " · " + p.custo_desc : "")] as [string, any]] : [["Custo lançado", "não lançado"] as [string, any]]),
    ])),
  });

  if (av.length) E.push({
    k: "nps", ico: "⭐", nome: "O cliente respondeu", estado: "ok", quando: av[0]?.quando,
    linhas: av.map((a: any) => [("Nota " + (a.nps ?? "—")), a.comentario || ""]) as [string, any][],
  });

  return E;
}

function Dinheiro({ v }: { v: any }) {
  const rec = v.checklist?.recuperacao, cu = v.custos || {};
  const con = cu.consultor, ck = cu.checklist;
  const custoMont = n(cu.montagem) + n(cu.adicionais);
  const custoAss = n(cu.assistencia) + n(cu.posvenda);
  const comissoes = n(con?.comissao) + n(con?.visita) + n(ck?.comissao);
  const temAss = arr(v.assistencia).length > 0;
  const linhas: [string, string, string][] = [
    ["Montagem", cu.montagem ? fmtMoeda(n(cu.montagem)) : "—", ""],
    ["Adicional de montagem", cu.adicionais ? fmtMoeda(n(cu.adicionais)) : "—", "aprovados"],
    ["Assistência (montador)", cu.assistencia ? fmtMoeda(n(cu.assistencia)) : temAss ? "sem valor na O.S." : "—", ""],
    ["Custo lançado no pós-venda", cu.posvenda ? fmtMoeda(n(cu.posvenda)) : temAss ? "não lançado" : "—", ""],
    ...(con ? [["Comissão do consultor", fmtMoeda(n(con.comissao)), con.nome + " · " + Number(con.comissao_pct).toFixed(1) + "% do revertido"] as [string, string, string],
               ["Visita do consultor", fmtMoeda(n(con.visita)), ""] as [string, string, string]] : []),
    ...(ck ? [["Comissão do checklist", ck.comissao ? fmtMoeda(n(ck.comissao)) : "—",
               (ck.projetista || "") + (ck.faixa != null ? " · faixa " + (Number(ck.faixa) * 100).toFixed(0) + "%" : "")] as [string, string, string]] : []),
    ["Comissão do vendedor", "não existe em sistema", ""],
    ["Custo de fábrica da mercadoria", "não existe em sistema", ""],
  ];
  return <div className="jr-money">
    <div className="jr-din">
      <div className="jr-din-l"><span>Valor bruto</span><b>{fmtMoeda(n(v.valor_tabela))}</b></div>
      <div className="jr-din-s">→</div>
      <div className="jr-din-l"><span>Valor revertido</span><b>{fmtMoeda(n(v.valor_recebido))}</b></div>
      {rec && <><div className="jr-din-s">·</div>
        <div className="jr-din-l"><span>Checklist mexeu</span><b className={n(rec.diferenca) < 0 ? "mal" : "bem"}>{(n(rec.diferenca) >= 0 ? "+" : "") + fmtMoeda(n(rec.diferenca))}</b></div></>}
      <div className="jr-din-s">·</div>
      <div className="jr-din-l"><span>Consumiu</span><b className={custoMont + custoAss + comissoes ? "mal" : ""}>{custoMont + custoAss + comissoes ? fmtMoeda(custoMont + custoAss + comissoes) : "—"}</b></div>
    </div>
    <table className="jr-tab"><tbody>
      {linhas.map(([k, val, obs], i) => <tr key={i} className={val.startsWith("não") || val.startsWith("sem") ? "fraca" : ""}>
        <td>{k}</td><td className="v">{val}</td><td className="o">{obs}</td></tr>)}
    </tbody></table>
  </div>;
}

export function Jornada() {
  const { toast, irPara } = useApp() as any;
  const [q, setQ] = useState("");
  const [d, setD] = useState<any>(null);
  const [indo, setIndo] = useState(false);
  const [aberta, setAberta] = useState<string>("");

  async function buscar(e?: any) {
    e?.preventDefault?.();
    if (!q.trim()) return;
    setIndo(true); setD(null);
    const { data, error } = await sb.rpc("jornada_cliente", { p_busca: q.trim() });
    setIndo(false);
    if (error) return toast(error.message);
    setD(data);
    setAberta(data?.vendas?.[0]?.numero || "");
  }
  useEffect(() => { if (d?.vendas?.length === 1) setAberta(d.vendas[0].numero); }, [d]);

  return <section className="view active">
    <style>{CSS}</style>
    <div className="view-head"><div><h2>🗺 Jornada do cliente</h2>
      <p className="hint">Tudo que aconteceu com um cliente, da primeira visita à última assistência. Busque por nome, CPF, telefone ou nº da venda.</p></div></div>

    <form className="jr-busca" onSubmit={buscar}>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, CPF, telefone ou nº da venda" />
      <button className="btn pri" disabled={indo}>{indo ? "Procurando…" : "Ver a jornada"}</button>
    </form>

    {d && d.achou === false && <p className="hint">Não achei ninguém com “{d.busca || q}”. Tente o CPF ou o nº da venda.</p>}

    {d?.achou && <>
      <div className="jr-cli">
        <div className="jr-av">{(d.cliente.nome || "?").charAt(0)}</div>
        <div><b>{d.cliente.nome}</b>
          <small>{d.cliente.cpf ? "CPF " + d.cliente.cpf + " · " : ""}{[d.cliente.telefone1, d.cliente.telefone2].filter(Boolean).join(" · ")}</small>
          {d.cliente.endereco && <small>{d.cliente.endereco}</small>}
          <small>{d.vendas.length} venda(s) no histórico</small></div>
      </div>

      {d.vendas.map((v: any) => {
        const ab = aberta === v.numero;
        const E = etapas(v);
        return <div key={v.numero} className={"jr-venda" + (ab ? " on" : "")}>
          <button className="jr-cab" onClick={() => setAberta(ab ? "" : v.numero)}>
            <b>Venda {v.numero}</b>
            <small>{dia(v.data)} · {v.vendedor} · {v.situacao} · {fmtMoeda(n(v.valor_recebido))}</small>
            <span className="jr-mini">{E.map(e => <i key={e.k} className={"jr-p " + e.estado} title={e.nome}>{e.ico}</i>)}</span>
            <span className="jr-seta">{ab ? "▴" : "▾"}</span>
          </button>

          {ab && <div className="jr-corpo">
            <Dinheiro v={v} />
            <div className="jr-trilha">
              {E.map((e, i) => <div key={e.k} className={"jr-et " + e.estado}>
                <div className="jr-mk"><span>{e.ico}</span>{i < E.length - 1 && <u />}</div>
                <div className="jr-cd">
                  <div className="jr-tt"><b>{e.nome}</b>{e.quando && <small>{dia(e.quando)}</small>}
                    {e.ir && <button className="jr-link" onClick={() => irPara("mt_motivo", { os: e.ir })}>abrir na análise de assistências →</button>}</div>
                  {e.linhas.map(([k, val], j) => <div key={j} className="jr-ln"><span>{k}</span><em>{String(val)}</em></div>)}
                  {e.nota && <div className="jr-nota">{e.nota}</div>}
                </div>
              </div>)}
            </div>
            <p className="jr-rodape">Os valores são os que a loja tem em sistema: o que a venda valia, o que virou e o que ela consumiu depois.
              O custo de fábrica da mercadoria não existe em nenhum sistema, então esta tela não calcula lucro nem margem.</p>
          </div>}
        </div>;
      })}
    </>}
  </section>;
}

const CSS = `
.jr-busca{display:flex;gap:8px;margin:12px 0 18px;flex-wrap:wrap}
.jr-busca input{flex:1;min-width:240px;padding:11px 14px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:15px}
.jr-cli{display:flex;gap:13px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:16px}
.jr-av{width:52px;height:52px;border-radius:50%;background:var(--primary);color:var(--primary-ink);display:grid;place-items:center;font-size:23px;font-weight:700;flex:none}
.jr-cli b{font-size:17px} .jr-cli small{display:block;color:var(--ink-faint);font-size:12.5px}
.jr-venda{border:1px solid var(--line);border-radius:12px;background:var(--surface);margin-bottom:12px;overflow:hidden}
.jr-venda.on{border-color:var(--primary)}
.jr-cab{width:100%;display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:13px 16px;background:transparent;border:0;cursor:pointer;text-align:left;color:var(--ink)}
.jr-cab b{font-size:15.5px} .jr-cab small{color:var(--ink-faint);font-size:12.5px;flex:1}
.jr-mini{display:flex;gap:3px} .jr-seta{color:var(--ink-faint)}
.jr-p{font-style:normal;width:25px;height:25px;border-radius:50%;display:grid;place-items:center;font-size:13px;border:1px solid var(--line);background:var(--surface-2);opacity:.35}
.jr-p.ok{opacity:1;background:#e3f3e8;border-color:#9fcfae}
.jr-p.andando{opacity:1;background:#E0F5E9;border-color:#BFE0CE}
.jr-p.alerta{opacity:1;background:#fdecea;border-color:#e0a8a0}
.jr-corpo{padding:4px 16px 18px;border-top:1px solid var(--line)}
.jr-din{display:flex;gap:16px;align-items:center;flex-wrap:wrap;background:var(--surface-2);border-radius:10px;padding:12px 15px;margin:14px 0 18px}
.jr-din-l{display:flex;flex-direction:column} .jr-din-l span{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-faint);font-weight:700}
.jr-din-l b{font-size:16px} .jr-din-l b.bem{color:#1f7a4d} .jr-din-l b.mal{color:#b03a2e}
.jr-din-s{color:var(--ink-faint)}
.jr-trilha{display:flex;flex-direction:column}
.jr-et{display:flex;gap:13px}
.jr-mk{display:flex;flex-direction:column;align-items:center;flex:none}
.jr-mk span{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-size:17px;border:2px solid var(--line);background:var(--surface-2)}
.jr-mk u{flex:1;width:2px;background:var(--line);text-decoration:none;min-height:14px}
.jr-et.ok .jr-mk span{border-color:#4ca96b;background:#e3f3e8}
.jr-et.andando .jr-mk span{border-color:#00864E;background:#E0F5E9}
.jr-et.alerta .jr-mk span{border-color:#c75a4a;background:#fdecea}
.jr-et.vazio .jr-mk span{opacity:.45;border-style:dashed}
.jr-cd{flex:1;padding-bottom:16px;min-width:0}
.jr-tt{display:flex;gap:9px;align-items:baseline;margin-bottom:4px}
.jr-tt b{font-size:14.5px} .jr-tt small{color:var(--ink-faint);font-size:12px}
.jr-et.vazio .jr-tt b{color:var(--ink-faint);font-weight:600}
.jr-ln{display:flex;gap:10px;font-size:13.5px;padding:2px 0}
.jr-ln span{color:var(--ink-faint);min-width:128px;flex:none}
.jr-ln em{font-style:normal;word-break:break-word}
.jr-nota{font-size:12.5px;color:var(--ink-faint);background:var(--surface-2);border-radius:7px;padding:6px 10px;margin-top:3px}
.jr-money{margin:14px 0 18px}
.jr-tab{width:100%;border-collapse:collapse;font-size:13px;margin-top:9px}
.jr-tab td{padding:4px 8px;border-bottom:1px solid var(--line-soft)}
.jr-tab td.v{text-align:right;font-weight:600;white-space:nowrap}
.jr-tab td.o{color:var(--ink-faint);font-size:12px}
.jr-tab tr.fraca td{color:var(--ink-faint);font-weight:400}
.jr-link{background:transparent;border:0;color:var(--primary);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;padding:0 0 0 6px}
.jr-rodape{font-size:12px;color:var(--ink-faint);border-top:1px solid var(--line-soft);padding-top:10px;margin-top:4px}
`;
