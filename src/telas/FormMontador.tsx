// Formulário que o montador responde pelo link do WhatsApp (sem login): regiões de preferência, o que monta, ferramentas e dias.
// A resposta já atualiza a região, a linha e os dias dele no agendamento da montagem.
import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { CAMISETA, DIAS, EQUIPE, FERRAMENTAS, MONTA, PORTE, TIPOS, VEICULO } from "../lib/formMontador";

const troca = <T,>(l: T[], v: T) => l.includes(v) ? l.filter(x => x !== v) : [...l, v];
const VAZIO = { regioes: [] as number[], monta: "", tipos: [] as string[], porte: "", serra: null as boolean | null, ferramentas: [] as string[], equipe: "", veiculo: "", uniforme: null as boolean | null, camiseta: "", dias: [] as number[], dias_pref: [] as number[], horas: 0, obs: "", ciente: false, ciente_app: false };

const Topo = ({ children }: any) => <header className="av-top"><div className="av-marca"><span className="av-logo">ALIANÇA</span><b>Aliança Móveis</b></div>{children}</header>;
const Op = ({ on, t, d, ir }: { on: boolean; t: string; d?: string; ir: () => void }) => <button type="button" className={"fm-op" + (on ? " on" : "")} aria-pressed={on} onClick={ir}><b>{t}</b>{d && <small>{d}</small>}</button>;

export default function FormMontador() {
  const token = new URLSearchParams(location.search).get("t") || "";
  const [info, setInfo] = useState<any>(undefined), [r, setR] = useState(VAZIO), [aviso, setAviso] = useState(""), [indo, setIndo] = useState(false), [fim, setFim] = useState(false);
  const p = (x: Partial<typeof VAZIO>) => { setAviso(""); setR(a => ({ ...a, ...x })); };
  const ler = () => { setInfo(undefined); sb.rpc("montador_form_info", { p_token: token }).then(({ data, error }: any) => {
    if (error) { setInfo("erro"); return; }
    setInfo(data || null);
    if (data?.resposta) setR({ ...VAZIO, ...data.resposta, regioes: data.regioes_marcadas || [], ciente: false, ciente_app: false });
  }); };
  useEffect(() => { document.title = "Formulário do montador · Aliança Móveis"; if (token) ler(); else setInfo(null); }, []);

  if (info === undefined) return <div className="av-pg"><Topo /><main className="av-main"><div className="av-card">Carregando…</div></main></div>;
  if (info === "erro") return <div className="av-pg"><Topo /><main className="av-main"><div className="av-card"><h2>Não consegui abrir agora</h2><p>Confira a sua internet e tente de novo.</p><button className="av-bt" onClick={ler}>Tentar de novo</button></div></main></div>;
  if (!info) return <div className="av-pg"><Topo /><main className="av-main"><div className="av-card"><h2>Este link não vale mais</h2><p>Peça um link novo para a loja pelo WhatsApp.</p></div></main></div>;

  const enviar = async () => {
    const falta = !r.regioes.length ? "Marque pelo menos uma região (parte 1)" : !r.monta ? "Diga o que você monta (parte 2)" : r.serra === null ? "Diga se tem serra de corte (parte 3)"
      : r.uniforme === null ? "Diga se você tem o uniforme (parte 3)" : !r.camiseta ? "Escolha o tamanho da camiseta (parte 3)" : !r.dias.length ? "Marque os dias em que pode montar (parte 4)" : !r.horas ? "Escolha quantas horas por dia (parte 4)" : !r.ciente_app ? "Marque que está ciente do novo aplicativo (parte 5)" : !r.ciente ? "Marque que está ciente das regiões (parte 6)" : "";
    if (falta) { setAviso(falta); return; }
    setIndo(true); setAviso("");
    const { error } = await sb.rpc("montador_form_responder", { p_token: token, p: r });
    setIndo(false);
    if (error) { setAviso(/fetch|network/i.test(error.message) ? "Não enviou. Confira a internet e tente de novo." : error.message); return; }
    setFim(true); window.scrollTo(0, 0);
  };

  if (fim) return <div className="av-pg"><Topo /><main className="av-main"><div className="av-ok"><div className="av-check"><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#1f7a44" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
    <h1>Obrigado, {info.nome}!</h1><p>A loja já recebeu as suas respostas. Se algo mudar, abra este mesmo link e responda de novo.</p></div></main></div>;

  const grupos = [...new Set((info.regioes as any[]).map(x => x.grupo))] as string[];
  const todos = r.dias.length === 7;
  return <div className="av-pg fm">
    <Topo><h1>Olá, {info.nome}!</h1><p>Queremos organizar melhor as suas montagens. Responda como você prefere trabalhar. Leva uns 3 minutos.</p></Topo>
    <main className="av-main">
      {info.respondido_em && <div className="fm-nota">Você já respondeu em {new Date(info.respondido_em).toLocaleDateString("pt-BR")}. Pode mudar o que quiser e enviar de novo.</div>}

      <section className="av-card"><div className="av-sec"><span className="av-sn">1</span><h2>Em quais regiões você prefere montar?</h2></div>
        <div className="fm-nota"><b>É a sua preferência, não um limite.</b> Vamos tentar te escalar nessas regiões. Quando precisar, você também pode ser chamado para outras, porque o atendimento ao cliente vem primeiro.</div>
        {grupos.map(g => { const rs = (info.regioes as any[]).filter(x => x.grupo === g), ids = rs.map(x => x.id), tem = ids.every(i => r.regioes.includes(i));
          return <div key={g} className="fm-g"><div className="fm-gt"><b>{g}</b><button type="button" onClick={() => p({ regioes: tem ? r.regioes.filter(i => !ids.includes(i)) : [...new Set([...r.regioes, ...ids])] })}>{tem ? "Desmarcar todas" : "Marcar todas"}</button></div>
            {rs.map(x => <Op key={x.id} on={r.regioes.includes(x.id)} t={x.nome} d={[...new Set((x.locais as string[]).filter(l => !/^(CIC|Cidade Industrial de Curitiba|Jd\. das Américas|Campo Santana|Alto da Rua XV)$/.test(l)))].join(", ")} ir={() => p({ regioes: troca(r.regioes, x.id) })} />)}</div>; })}
      </section>

      <section className="av-card"><div className="av-sec"><span className="av-sn">2</span><h2>O que você monta?</h2></div>
        {MONTA.map(([k, t, d]) => <Op key={k} on={r.monta === k} t={t} d={d} ir={() => p({ monta: k })} />)}
        {(r.monta === "projetado" || r.monta === "ambos") && <><h3>Quais projetados você monta?</h3><div className="fm-2">{TIPOS.map(t => <Op key={t} on={r.tipos.includes(t)} t={t} ir={() => p({ tipos: troca(r.tipos, t) })} />)}</div></>}
        <h3>Qual o tamanho da montagem que você pega?</h3><div className="fm-3">{PORTE.map(t => <Op key={t} on={r.porte === t} t={t} ir={() => p({ porte: t })} />)}</div>
      </section>

      <section className="av-card"><div className="av-sec"><span className="av-sn">3</span><h2>Ferramentas, equipe e uniforme</h2></div>
        <h3>Você tem serra de corte para fazer recorte na casa do cliente?</h3>
        <div className="fm-2"><Op on={r.serra === true} t="Tenho" ir={() => p({ serra: true })} /><Op on={r.serra === false} t="Não tenho" ir={() => p({ serra: false })} /></div>
        <h3>O que mais você leva?</h3><div className="fm-2">{FERRAMENTAS.map(t => <Op key={t} on={r.ferramentas.includes(t)} t={t} ir={() => p({ ferramentas: troca(r.ferramentas, t) })} />)}</div>
        <h3>Como você trabalha?</h3><div className="fm-3">{EQUIPE.map(t => <Op key={t} on={r.equipe === t} t={t} ir={() => p({ equipe: t })} />)}</div>
        <h3>Com que veículo você vai?</h3><div className="fm-2">{VEICULO.map(t => <Op key={t} on={r.veiculo === t} t={t} ir={() => p({ veiculo: t })} />)}</div>
        <h3>Você tem o uniforme da Aliança?</h3>
        <div className="fm-2"><Op on={r.uniforme === true} t="Tenho" ir={() => p({ uniforme: true })} /><Op on={r.uniforme === false} t="Não tenho" ir={() => p({ uniforme: false })} /></div>
        <h3>Qual o tamanho da sua camiseta?</h3><div className="fm-4">{CAMISETA.map(t => <Op key={t} on={r.camiseta === t} t={t} ir={() => p({ camiseta: t })} />)}</div>
      </section>

      <section className="av-card"><div className="av-sec"><span className="av-sn">4</span><h2>Em quais dias você pode montar?</h2></div>
        <Op on={todos} t="Todos os dias, de domingo a domingo" ir={() => p(todos ? { dias: [], dias_pref: [] } : { dias: [0, 1, 2, 3, 4, 5, 6] })} />
        <div className="fm-2">{[1, 2, 3, 4, 5, 6, 0].map(d => <Op key={d} on={r.dias.includes(d)} t={DIAS[d]} ir={() => { const n = troca(r.dias, d); p({ dias: n, dias_pref: r.dias_pref.filter(x => n.includes(x)) }); }} />)}</div>
        <p>Montagem de mais de um dia só cai nos dias que você marcar. Por exemplo: sem o domingo marcado, você não recebe montagem de sábado e domingo.</p>
        {r.dias.length > 1 && <><h3>Desses, quais você prefere? <small>(opcional)</small></h3><div className="fm-2">{[1, 2, 3, 4, 5, 6, 0].filter(d => r.dias.includes(d)).map(d => <Op key={d} on={r.dias_pref.includes(d)} t={DIAS[d]} ir={() => p({ dias_pref: troca(r.dias_pref, d) })} />)}</div></>}
        <h3>Quantas horas por dia você consegue montar?</h3><div className="fm-4">{[4, 6, 8, 10].map(h => <Op key={h} on={Number(r.horas) === h} t={h + " h"} ir={() => p({ horas: h })} />)}</div>
      </section>

      <section className="av-card"><div className="av-sec"><span className="av-sn">5</span><h2>Novo aplicativo do montador</h2></div>
        <p>Suas montagens, o projeto, as fotos e os pagamentos vão ficar num aplicativo novo. Veja no vídeo como funciona. O link e o seu acesso chegam depois, pelo WhatsApp.</p>
        <video className="fm-video" controls playsInline preload="none" poster="/aplicativo-do-montador.jpg?v=4" src="/aplicativo-do-montador.mp4?v=4" />
        <label className="av-chk"><input type="checkbox" checked={r.ciente_app} onChange={e => p({ ciente_app: e.target.checked })} /> Estou ciente de que vou passar a usar o novo aplicativo</label>
      </section>

      <section className="av-card"><div className="av-sec"><span className="av-sn">6</span><h2>Para terminar</h2></div>
        <label htmlFor="fm-obs" className="av-lbl">Quer avisar mais alguma coisa? <small>(opcional)</small></label>
        <textarea id="fm-obs" rows={3} maxLength={1000} value={r.obs} onChange={e => p({ obs: e.target.value })} placeholder="Ex.: às terças só posso depois das 10h" />
        <label className="av-chk"><input type="checkbox" checked={r.ciente} onChange={e => p({ ciente: e.target.checked })} /> Estou ciente de que as regiões são preferência e que posso ser escalado para outras quando o cliente precisar</label>
      </section>
      {aviso && <div className="av-aviso" role="alert">{aviso}</div>}
      <button type="button" className="av-bt" disabled={indo} onClick={enviar}>{indo ? "Enviando…" : "Enviar respostas"}</button>
    </main></div>;
}
