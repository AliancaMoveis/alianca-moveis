// Campanhas e verbas: o que está rodando no Meta (orçamento por dia, gasto, conversas, custo) + os testes com verba liberada
// pelo Lucas (piloto automático: pausa variação cara e para quando a verba acaba). Usado no Orquestrador e na Sala de operação.
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useApp } from "../estado";

async function plat(acao: string, body?: any) {
  const { data } = await sb.auth.getSession();
  const r = await fetch("/api/plataformas" + (body ? "" : "?acao=" + acao), { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token || "") }, ...(body ? { body: JSON.stringify({ acao, ...body }) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || "Falha ao falar com o Meta");
  return j;
}
const R$ = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ST: Record<string, string> = { ACTIVE: "no ar", PAUSED: "pausada", CAMPAIGN_PAUSED: "pausada", ADSET_PAUSED: "conjunto pausado", IN_PROCESS: "processando", WITH_ISSUES: "com problema" };

export function useTestes() {
  const [t, setT] = useState<any[]>([]);
  const ler = () => sb.from("orq_testes").select("*").order("id", { ascending: false }).limit(30).then(({ data }) => setT(data || []));
  useEffect(() => { ler(); const iv = setInterval(ler, 20000); return () => clearInterval(iv); }, []);
  return { testes: t, ler };
}

export default function Campanhas({ escuro }: { escuro?: boolean }) {
  const { toast } = useApp() as any;
  const [cs, setCs] = useState<any[] | null>(null); const [erro, setErro] = useState("");
  const { testes, ler } = useTestes();
  const [abrir, setAbrir] = useState<any>(null);
  const [verba, setVerba] = useState("1000"); const [teto, setTeto] = useState("30"); const [min, setMin] = useState("40"); const [env, setEnv] = useState(false);
  const carregar = () => plat("campanhas").then(setCs).catch(e => setErro(e.message));
  useEffect(() => { carregar(); const iv = setInterval(carregar, 120000); return () => clearInterval(iv); }, []);

  async function iniciar() {
    const v = Number(verba.replace(",", ".")), tt = Number(teto.replace(",", "."));
    if (!confirm(`Ligar a campanha "${abrir.nome}" com verba de teste de ${R$(v)}?\n\nO sistema ativa a campanha, os conjuntos e os anúncios, grava o limite de gasto no Meta e pausa sozinho as variações acima de ${R$(tt)} por conversa. Isso começa a gastar dinheiro de verdade.`)) return;
    setEnv(true);
    try { const r = await plat("teste_iniciar", { campanha_id: abrir.id, verba: v, teto: tt, gasto_min: Number(min), nome: abrir.nome }); toast(`Teste ligado: ${r.anuncios} anúncio(s). ${r.trava}`); setAbrir(null); ler(); carregar(); }
    catch (e: any) { toast(e.message); }
    setEnv(false);
  }
  async function mudarStatus(c: any, st: "ACTIVE" | "PAUSED") {
    if (!confirm(`${st === "PAUSED" ? "Pausar" : "Ligar"} a campanha "${c.nome}" no Meta agora?${st === "ACTIVE" ? "\n\nEla volta a gastar o orçamento por dia." : ""}`)) return;
    try { await plat("campanha_status", { campanha_id: c.id, status: st }); toast(st === "PAUSED" ? "Campanha pausada." : "Campanha ligada."); carregar(); } catch (e: any) { toast(e.message); }
  }
  async function mudarOrc(c: any) {
    const v = prompt(`Novo orçamento por dia para "${c.nome}" (R$). Hoje: ${R$(c.orcamento_dia)}`, String(c.orcamento_dia || "")); if (!v) return;
    try { const r = await plat("campanha_orcamento", { campanha_id: c.id, valor: Number(v.replace(",", ".")) }); toast(`Orçamento: ${R$(r.de)} → ${R$(r.para)}`); carregar(); } catch (e: any) { toast(e.message); }
  }
  async function pausar(t: any) { if (!confirm(`Pausar o teste "${t.nome}" (campanha fica pausada no Meta)?`)) return; try { await plat("teste_pausar", { id: t.id, campanha_id: t.campanha_id }); toast("Teste pausado."); ler(); carregar(); } catch (e: any) { toast(e.message); } }

  const ativas = (cs || []).filter(c => c.status === "ACTIVE");
  const totDia = ativas.reduce((s, c) => s + (c.orcamento_dia || 0), 0), tot7 = (cs || []).reduce((s, c) => s + c.gasto_7d, 0), conv7 = (cs || []).reduce((s, c) => s + c.conversas_7d, 0);
  const rodando = testes.filter(t => t.status === "rodando");
  return <div className={"cp" + (escuro ? " escuro" : "")}>
    <div className="cp-kpis">
      <div><small>Campanhas no ar</small><b>{cs ? ativas.length : "…"}</b></div>
      <div><small>Orçamento por dia (no ar)</small><b>{R$(totDia)}</b></div>
      <div><small>Gasto 7 dias</small><b>{R$(tot7)}</b></div>
      <div><small>Conversas 7 dias</small><b>{Math.round(conv7)}</b></div>
      <div><small>Custo por conversa</small><b>{conv7 ? R$(tot7 / conv7) : "—"}</b></div>
      <div><small>Verba de teste em uso</small><b>{R$(rodando.reduce((s, t) => s + Number(t.gasto), 0))} / {R$(rodando.reduce((s, t) => s + Number(t.verba_total), 0))}</b></div>
    </div>

    {testes.length > 0 && <div className="cp-sec"><h4>Testes com verba liberada</h4>
      {testes.map(t => { const pct = Math.min(100, (Number(t.gasto) / Number(t.verba_total)) * 100); const ads: any[] = t.anuncios || [];
        return <div key={t.id} className={"cp-teste " + t.status}>
          <div className="cp-th"><b>{t.nome}</b><span className={"cp-tst " + t.status}>{t.status === "rodando" ? "rodando" : t.status}</span>
            {t.status === "rodando" && <button className="btn ghost" onClick={() => pausar(t)}>Pausar teste</button>}</div>
          <div className="cp-barra"><i style={{ width: pct + "%" }} /><span>{R$(Number(t.gasto))} de {R$(Number(t.verba_total))} · {Math.round(Number(t.conversas))} conversa(s){Number(t.conversas) ? " · " + R$(Number(t.gasto) / Number(t.conversas)) + "/conversa" : ""}{t.teto_custo_conversa ? " · teto " + R$(Number(t.teto_custo_conversa)) : ""}</span></div>
          {ads.length > 0 && <div className="cp-ads">{ads.map((a: any) => { const parte = Number(t.gasto) ? (a.gasto / Number(t.gasto)) * 100 : 0;
            return <div key={a.id} className={"cp-ad " + (a.status === "ACTIVE" ? "on" : "off")}><span>{a.status === "ACTIVE" ? "Ativo" : "Pausado"} · {a.nome}</span><i style={{ width: Math.max(2, parte) + "%" }} /><small>{R$(a.gasto)} · {a.conversas} conv.{a.custo ? " · " + R$(a.custo) : ""}</small></div>; })}</div>}
          {(t.log || []).length > 0 && <details><summary>Histórico do piloto ({t.log.length})</summary>{t.log.slice().reverse().map((l: any, i: number) => <div key={i} className="cp-log"><small>{new Date(l.em).toLocaleString("pt-BR")}</small> {l.txt}</div>)}</details>}
        </div>; })}
    </div>}

    <div className="cp-sec"><h4>Campanhas do Meta (conta da Aliança)</h4>
      {erro && <div className="oq-obs">{erro}</div>}
      {!cs && !erro && <div className="dn-vazio">Lendo as campanhas no Meta…</div>}
      {cs && <div className="cp-tab"><div className="cp-row cab"><span>Campanha</span><span>Situação</span><span>Orç./dia</span><span>Gasto 7d</span><span>Conv. 7d</span><span>R$/conv.</span><span>Gasto mês</span><span>Ações</span></div>
        {cs.map(c => { const tst = testes.find(t => t.campanha_id === c.id && t.status === "rodando"); const maxG = Math.max(1, ...cs.map(x => x.gasto_7d));
          return <div key={c.id} className={"cp-row" + (c.status === "ACTIVE" ? " on" : "")}>
            <span className="cp-nm"><b>{c.nome}</b><i className="cp-mini" style={{ width: (c.gasto_7d / maxG) * 100 + "%" }} /></span>
            <span>{ST[c.status] || c.status}{tst ? " · " : ""}</span><span>{c.orcamento_dia ? R$(c.orcamento_dia) : "—"}</span><span>{R$(c.gasto_7d)}</span><span>{Math.round(c.conversas_7d)}</span>
            <span className={c.custo_conversa_7d && c.custo_conversa_7d > 30 ? "ruim" : ""}>{R$(c.custo_conversa_7d)}</span><span>{R$(c.gasto_mes)}</span>
            <span className="cp-bt">{c.status === "ACTIVE" ? <button className="btn ghost" title="Pausar no Meta" onClick={() => mudarStatus(c, "PAUSED")}>Pausar</button> : <button className="btn ghost" title="Ligar no Meta" onClick={() => mudarStatus(c, "ACTIVE")}>Ligar</button>}
              {c.cbo && <button className="btn ghost" title="Mudar orçamento por dia" onClick={() => mudarOrc(c)}>Verba</button>}
              {!tst && c.status !== "ACTIVE" && <button className="btn ghost" title="Ligar com verba de teste e piloto automático" onClick={() => setAbrir(c)}>Testar</button>}</span>
          </div>; })}</div>}
    </div>

    {abrir && <div className="oq-modal" onClick={e => { if (e.target === e.currentTarget && !env) setAbrir(null); }}><div className="oq-mc">
      <div className="oq-mh"><b>Verba de teste — {abrir.nome}</b><button onClick={() => setAbrir(null)}>Fechar</button></div>
      <p className="oq-mnota">Só para campanha já criada e revisada (ex.: as que o 360 publicou pausadas). O sistema liga tudo, grava o limite de gasto no próprio Meta e, a cada 10 minutos, pausa a variação que passar do teto por conversa (depois de gastar o mínimo), sempre mantendo uma rodando. Quando a verba acaba, pausa a campanha.</p>
      <div className="oq-m2"><label>Verba do teste (R$)<input inputMode="decimal" value={verba} onChange={e => setVerba(e.target.value)} /></label><label>Teto por conversa (R$)<input inputMode="decimal" value={teto} onChange={e => setTeto(e.target.value)} /></label></div>
      <label>Gasto mínimo antes de julgar uma variação (R$)<input inputMode="decimal" value={min} onChange={e => setMin(e.target.value)} /></label>
      <div className="oq-acoes"><button className="btn primary" disabled={env} onClick={iniciar}>{env ? "Ligando…" : "Ligar teste"}</button></div>
    </div></div>}
  </div>;
}
