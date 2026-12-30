// Controle dos vendedores (gerentes, Gestão, Supervisão Marketing e Suporte): tipo, escala 5x2 (grupo de domingo, folga fixa
// e 2ª folga da semana sem domingo), horário, trocas de folga por dia, férias e "fora da agenda".
// Sábado e domingo: todos 9:00–18:00 com 1h de almoço livre. O banco confere a permissão (_gere_vendedores).
import { useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { DIAS_SEMANA, GRUPOS_5X2, TURNOS, calcMapaDomingos, domingoDeFolga, fmtDate, folgaEm, hojeISO, nomeGrupos, type EscalaDom } from "../lib/regras";
import { ModalFerias, textoFerias } from "../comp/Ferias";
import Senha from "../comp/Senha";
import { Modal } from "../comp/Modal";
import { SeloFreela } from "../comp/SelVendedor";

// cadastrar / descadastrar vendedor (gera o acesso só com a função de vendedor): gerentes e Gestão — o banco confere (_cadastra_vendedores)
export const podeCadastrarVendedores = (R: any) => R.ehGestao() || R.mySetores().includes("gerente_loja");
export const podeGerirVendedores = (R: any) => R.ehGestao() || R.mySetores().some((x: string) => ["gerente_loja", "marketing_supervisao", "suporte_consultores"].includes(x));

const somaDias = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay();
const proxDomingos = (n: number) => { const h = hojeISO(); const p = somaDias(h, (7 - dow(h)) % 7); return Array.from({ length: n }, (_, i) => somaDias(p, i * 7)); };
const DS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const nomeCurto = (n: string) => (n || "").replace(/^(Consultora?|Vendedora?)\s+—\s+/, "");

export default function ControleVendedores({ movel }: { movel?: boolean }) {
  const { R } = useApp() as any;
  const [q, setQ] = useState(""); const [aberto, setAberto] = useState("");
  const [novo, setNovo] = useState(false); const [verInat, setVerInat] = useState(false);
  // vendedores descadastrados (só com a função de vendedor) — podem ser reativados
  const inativos = (R.state.usuarios || []).filter((u: any) => !u.ativo && (u.setores || []).length === 1 && u.setores[0] === "atendente_cliente");
  const dias = R.state.vendedorDias || {};
  const todos = R.projetistas();
  const lista = todos.filter((u: any) => !q.trim() || u.nome.toLowerCase().includes(q.trim().toLowerCase()));
  const doms = proxDomingos(3);
  const pode = podeGerirVendedores(R);
  return (
    <section className={movel ? "cv mv-cv" : "view active cv"}>
      {!movel && <div className="view-head"><div><h2>Controle dos vendedores</h2><p>Escala 5x2: grupo de domingo, folga fixa, 2ª folga, trocas de folga, horário de almoço e férias.</p></div></div>}
      <div className="cv-info">🗓 <b>Escala 5x2:</b> segunda e sábado todos trabalham. Cada vendedor tem a <b>folga fixa</b> (toda semana) e mais uma folga: o <b>domingo do seu grupo</b> ou, na semana sem domingo de folga, a <b>2ª folga</b>. Mulheres A e B se revezam todo domingo; homens: B → A → domingo sem homem. <b>Horário:</b> manhã entra 9:00 · tarde entra 10:00. Sábado e domingo: 9:00–18:00, 1h de almoço livre.</div>
      <div className="cv-doms">{doms.map(d => { const f = todos.filter((u: any) => u.naAgenda !== false && folgaEm(u, d, dias[u.id])); return (
        <div key={d} className="cv-dom"><b>Domingo {fmtDate(d).slice(0, 5)}</b><span>{f.length ? f.map((u: any) => nomeCurto(u.nome)).join(", ") : "ninguém de folga"}</span><small>{f.length} de folga</small></div>); })}</div>
      <EscalaDomingos todos={todos} pode={pode} />
      {podeCadastrarVendedores(R) && (novo ? <NovoVendedor fechar={() => setNovo(false)} /> : <div className="cv-bts" style={{ margin: "0 0 10px" }}><button className="btn primary" onClick={() => setNovo(true)}>＋ Cadastrar vendedor</button>
        <span className="cv-dica" style={{ margin: 0 }}>Gera o acesso ao 360 só com a função de vendedor.</span></div>)}
      <input className={movel ? "mv-busca" : "cv-busca"} type="search" placeholder="🔎 Buscar vendedor" value={q} onChange={e => setQ(e.target.value)} />
      {lista.map((u: any) => <Linha key={u.id} u={u} dias={dias[u.id] || {}} aberto={aberto === u.id} abrir={() => setAberto(aberto === u.id ? "" : u.id)} pode={pode} doms={doms} />)}
      {!lista.length && <div className="mv-vazio">Nenhum vendedor encontrado.</div>}
      {podeCadastrarVendedores(R) && inativos.length > 0 && <div className="cv-inat"><button className="btn ghost sm" onClick={() => setVerInat(!verInat)}>{verInat ? "▾" : "▸"} Descadastrados ({inativos.length})</button>
        {verInat && inativos.map((u: any) => <ReativarLinha key={u.id} u={u} />)}</div>}
    </section>
  );
}

function Linha({ u, dias, aberto, abrir, pode, doms }: any) {
  const { R, executar: ex, setModal, toast } = useApp() as any;
  const fer = textoFerias(u);
  const tu = TURNOS[u.turno || ""];
  const domFolga = doms.find((d: string) => domingoDeFolga(u, d, dias));
  const resumo = [u.fazProjeto !== false ? "📐 projetista" : "só vendedor", u.escalaDom ? (GRUPOS_5X2[u.escalaDom] || "escala " + u.escalaDom) : "",
    u.folga != null ? "folga " + DIAS_SEMANA[u.folga] : "sem folga na semana", u.folga2 === 0 ? "+ todo domingo" : u.folga2 ? "2ª folga " + DIAS_SEMANA[u.folga2] : "",
    u.folga2 === 0 ? "" : u.escalaDom || u.domingoRef ? "domingo de folga: " + (domFolga ? fmtDate(domFolga).slice(0, 5) : "—") : "sem rodízio de domingo", tu ? (u.turno === "manha" ? "manhã" : "tarde") : ""].filter(Boolean).join(" · ");
  const [fp, setFp] = useState(u.fazProjeto !== false);
  // Tipo: projetista · só vendedor · freelance (freelance não entra na sugestão automática; o gerente escolhe à mão quando precisar)
  const [fr, setFr] = useState(!!u.freelancer);
  const podeCat = podeCadastrarVendedores(R);
  const [fo, setFo] = useState(u.folga == null ? "" : String(u.folga));
  const [f2, setF2] = useState(u.folga2 == null ? "" : String(u.folga2));
  const [t, setT] = useState(u.turno || "");
  const [dm, setDm] = useState(u.domingoRef ? (doms.find((d: string) => domingoDeFolga(u, d, {})) || "") : "");
  const [ag, setAg] = useState(u.naAgenda !== false);
  const [esc, setEsc] = useState<string>(u.escalaDom || "");
  const mapa: Record<string, string> = ((R.state.config || {}).escalaDomingos || {}).mapa || {};
  const domGrupo = (l: string) => proxDoGrupo(mapa, l);
  const opGrupos = ["MA", "MB", "HA", "HB", ...(["A", "B", "C"].includes(u.escalaDom || "") ? [u.escalaDom] : [])];
  const salvar = () => ex(async () => {
    if (esc !== (u.escalaDom || "")) await A.vendedorEscalaAbc(u.id, esc);
    await A.vendedorEscalaV2(u.id, fp, fo === "" ? null : Number(fo), t, (esc && domGrupo(esc)) || dm || null, ag);
    if (f2 !== (u.folga2 == null ? "" : String(u.folga2))) await A.vendedorFolga2(u.id, f2 === "" ? null : Number(f2));
    if (fr !== !!u.freelancer) await A.vendedorFreelancer(u.id, fr);
  }, "Escala de " + nomeCurto(u.nome) + " salva");
  const h = hojeISO(); const cal = Array.from({ length: 21 }, (_, i) => somaDias(h, i));
  const trocar = (d: string) => {
    if (!pode) return;
    const ex0 = dias[d]; const folga = folgaEm(u, d, dias);
    const txt = ex0 ? "Voltar " + fmtDate(d).slice(0, 5) + " para a escala normal?" : folga ? "Trocar: " + nomeCurto(u.nome) + " TRABALHA em " + DS[dow(d)] + " " + fmtDate(d).slice(0, 5) + "?" : "Marcar FOLGA de " + nomeCurto(u.nome) + " em " + DS[dow(d)] + " " + fmtDate(d).slice(0, 5) + "?";
    if (!confirm(txt)) return;
    ex(() => A.vendedorDia(u.id, d, ex0 ? "" : folga ? "trabalha" : "folga"), ex0 ? "Dia voltou para a escala" : folga ? "Marcado: trabalha" : "Folga marcada").catch(() => toast("Não foi possível salvar"));
  };
  return (
    <div className={"cv-v" + (aberto ? " on" : "") + (u.naAgenda === false ? " fora" : "")}>
      <button className="cv-h" onClick={abrir}>
        <b>{nomeCurto(u.nome)}</b><SeloFreela u={u} />{fer && <span className="cv-fer">{fer}</span>}{u.naAgenda === false && <span className="cv-fora">fora da agenda</span>}
        <small>{resumo}</small>
      </button>
      {aberto && <div className="cv-x">
        <div className="cv-cal">{cal.map(d => { const f = folgaEm(u, d, dias), e = !!dias[d], fe = !!(u.feriasAte && d <= u.feriasAte && d >= (u.feriasDe || d)); return (
          <button key={d} className={"cv-dia" + (f ? " folga" : "") + (e ? " troca" : "") + (fe ? " ferias" : "") + (dow(d) === 0 ? " dom" : "")} onClick={() => trocar(d)} disabled={!pode} title={e ? "troca de folga (toque para desfazer)" : ""}>
            <span>{DS[dow(d)]}</span><b>{d.slice(8, 10)}</b><i>{fe ? "férias" : f ? "folga" : "trab."}</i></button>); })}</div>
        {pode && <div className="cv-dica">Toque num dia para trocar a folga (folga ⇄ trabalha). Dias com borda tracejada são trocas.</div>}
        {pode ? <>
          <div className="cv-form">
            <label>Tipo<select value={fp ? "1" : "0"} onChange={e => setFp(e.target.value === "1")}><option value="1">📐 Projetista (faz projeto)</option><option value="0">Só vendedor (não faz projeto)</option></select></label>
            <label>Categoria<select value={fr ? "1" : "0"} disabled={!podeCat} onChange={e => setFr(e.target.value === "1")}><option value="0">Vendedor da loja</option><option value="1">🔵 Freelance (fora da sugestão automática)</option></select>
              {fr && <small className="hint">Não entra na sugestão automática de agendamento. Fica disponível para o gerente escolher à mão quando precisar.</small>}</label>
            <label>Folga fixa (toda semana)<select value={fo} onChange={e => setFo(e.target.value)}><option value="">Sem folga na semana</option>{DIAS_SEMANA.map((d, i) => i > 0 ? <option key={i} value={i}>{d}</option> : null)}</select></label>
            <label>2ª folga (semana sem domingo de folga)<select value={f2} onChange={e => setF2(e.target.value)}><option value="">Sem 2ª folga</option><option value="0">Folga todo domingo</option>{DIAS_SEMANA.map((d, i) => i > 0 ? <option key={i} value={i}>{d}</option> : null)}</select></label>
            <label>Horário (seg–sex)<select value={t} onChange={e => setT(e.target.value)}><option value="">Não informado</option>{Object.entries(TURNOS).map(([k, x]) => <option key={k} value={k}>{x.rot}</option>)}</select></label>
            <label>Grupo de domingo<select value={esc} onChange={e => setEsc(e.target.value)}><option value="">Sem grupo (definir à mão)</option>{opGrupos.map(l => <option key={l} value={l}>{GRUPOS_5X2[l] || "Escala " + l}{domGrupo(l) ? " — próxima folga " + fmtDate(domGrupo(l)).slice(0, 5) : " (sem domingo definido)"}</option>)}</select></label>
            {esc ? <label>Próximo domingo de folga<div className="cv-escfix">{domGrupo(esc) ? fmtDate(domGrupo(esc)) + " · " + (GRUPOS_5X2[esc] || "escala " + esc) : "nenhum domingo do grupo na escala"}</div></label>
              : <label>Próximo domingo de folga<select value={dm} onChange={e => setDm(e.target.value)}><option value="">Sem rodízio de domingo</option>{doms.map((d: string) => <option key={d} value={d}>{fmtDate(d)} (e a cada 3 domingos)</option>)}</select></label>}
            <label>Agenda<select value={ag ? "1" : "0"} onChange={e => setAg(e.target.value === "1")}><option value="1">Entra na agenda (definir vendedor e fila)</option><option value="0">Fora da agenda (ex.: freelance)</option></select></label>
          </div>
          <div className="cv-bts"><button className="btn primary sm" onClick={salvar}>Salvar escala</button><button className="btn sm" onClick={() => setModal(<ModalFerias u={u} />)}>🏖 {fer ? "Alterar férias" : "Marcar férias"}</button>
            {podeCat && (u.setores || []).length === 1 && <button className="btn sm" onClick={() => setModal(<ModalNovaSenha u={u} />)}>🔑 Criar nova senha</button>}
            {podeCadastrarVendedores(R) && (u.setores || []).length === 1 && <button className="btn sm danger" onClick={async () => {
              if (!confirm("Descadastrar " + nomeCurto(u.nome) + "?\n\nO acesso ao 360 é bloqueado e os clientes agendados de hoje em diante (sem venda) voltam para a fila sem vendedor.")) return;
              await ex(() => A.vendedorDescadastrar(u.id), nomeCurto(u.nome) + " descadastrado(a)"); }}>🚫 Descadastrar</button>}</div>
        </> : <div className="cv-dica">Só gerentes, Gestão, Supervisão Marketing e Suporte alteram a escala.</div>}
      </div>}
    </div>
  );
}

/** gerente/Gestão cria uma senha nova para o vendedor (o banco confere em vendedor_nova_senha) */
function ModalNovaSenha({ u }: { u: any }) {
  const { executar: ex, setModal, toast } = useApp() as any;
  const [s, setS] = useState(""); const [sal, setSal] = useState(false);
  const salvar = async () => {
    if (s.length < 8) { toast("A senha precisa ter pelo menos 8 caracteres"); return; }
    setSal(true);
    try { if (await ex(() => A.vendedorNovaSenha(u.id, s), "Senha nova de " + nomeCurto(u.nome) + " criada")) setModal(null); }
    finally { setSal(false); }
  };
  return <Modal titulo={"Nova senha de " + nomeCurto(u.nome)} onFechar={() => setModal(null)}>
    <div className="field" style={{ marginBottom: 14 }}><label>Nova senha <span className="hint">(mínimo 8 caracteres)</span></label><Senha value={s} onChange={e => setS(e.target.value)} autoComplete="new-password" /></div>
    <div className="hint" style={{ marginBottom: 16 }}>A senha atual deixa de valer e o 360 aberto nos aparelhos do vendedor vai pedir a senha nova. Login: {u.email}</div>
    <button className="btn primary" disabled={sal} onClick={salvar}>{sal ? "Salvando…" : "Salvar senha nova"}</button>
  </Modal>;
}

function NovoVendedor({ fechar }: { fechar: () => void }) {
  const { executar: ex, toast } = useApp() as any;
  const [f, setF] = useState({ nome: "", email: "", senha: "Alianca@2026", freelancer: false, fazProjeto: true });
  const salvar = async () => {
    if (!f.nome.trim()) { toast("Informe o nome"); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) { toast("Informe um e-mail válido"); return; }
    if (f.senha.length < 8) { toast("A senha precisa ter pelo menos 8 caracteres"); return; }
    if (!confirm("Cadastrar " + f.nome.trim() + " como " + (f.freelancer ? "vendedor freelancer" : "vendedor") + "?\nLogin: " + f.email.trim().toLowerCase() + "\nSenha: " + f.senha)) return;
    if (await ex(() => A.vendedorCadastrar(f.nome.trim(), f.email.trim(), f.senha, f.freelancer, f.fazProjeto), "Vendedor cadastrado — já pode entrar no 360")) fechar();
  };
  return <div className="cv-novo"><h4>＋ Novo vendedor</h4>
    <div className="cv-form">
      <label>Nome<input value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Pedro Almeida" autoFocus /></label>
      <label>E-mail (login)<input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="pedro@alianca360.com.br" inputMode="email" /></label>
      <label>Senha inicial<Senha value={f.senha} onChange={e => setF({ ...f, senha: e.target.value })} autoComplete="new-password" /></label>
      <label>Categoria<select value={f.freelancer ? "1" : "0"} onChange={e => setF({ ...f, freelancer: e.target.value === "1" })}><option value="0">Vendedor da loja</option><option value="1">Freelancer</option></select></label>
      <label>Tipo<select value={f.fazProjeto ? "1" : "0"} onChange={e => setF({ ...f, fazProjeto: e.target.value === "1" })}><option value="1">📐 Projetista (faz projeto)</option><option value="0">Só vendedor (não faz projeto)</option></select></label>
    </div>
    <div className="cv-bts"><button className="btn primary sm" onClick={salvar}>Cadastrar e gerar acesso</button><button className="btn ghost sm" onClick={fechar}>Cancelar</button></div>
    <div className="cv-dica">O acesso é só de vendedor (vê os próprios clientes, a agenda da loja e dá parecer). Peça para trocar a senha no primeiro acesso.</div>
  </div>;
}

function ReativarLinha({ u }: any) {
  const { executar: ex } = useApp() as any;
  return <div className="cv-inat-l"><span>{nomeCurto(u.nome)}{u.freelancer ? " · Freelancer" : ""} <small>{u.email}</small></span>
    <button className="btn sm" onClick={() => { if (confirm("Reativar " + nomeCurto(u.nome) + "? O acesso ao 360 volta a funcionar.")) ex(() => A.vendedorReativar(u.id), nomeCurto(u.nome) + " reativado(a)"); }}>Reativar</button></div>;
}

/** próximo domingo (de hoje em diante) em que o grupo folga, pelo mapa da escala ("MA,HB" = dois grupos) */
function proxDoGrupo(mapa: Record<string, string>, l: string) { const h = hojeISO(); return Object.keys(mapa).sort().find(d => d >= h && (mapa[d] || "").split(",").includes(l)) || ""; }
const COMBOS = ["MA", "MB", "MA,HA", "MA,HB", "MB,HA", "MB,HB"];
/** Escala de domingos 5x2: Mulheres A e B se revezam todo domingo; homens no ciclo Homens B → Homens A → domingo sem homem.
 *  O gerente define o primeiro domingo e quem abre cada ciclo, marca os domingos com a LOJA FECHADA e pode trocar os grupos de um domingo. */
function EscalaDomingos({ todos, pode }: { todos: any[]; pode: boolean }) {
  const { R, executar: ex } = useApp() as any;
  const e0: EscalaDom = (R.state.config || {}).escalaDomingos || {};
  const doms0 = proxDomingos(1);
  const ini0 = e0.inicio?.modelo === "5x2" ? e0.inicio : { data: doms0[0], modelo: "5x2", mulheres: "MB", homens: "" };
  const [ini, setIni] = useState<any>(ini0);
  const [fech, setFech] = useState<string[]>(e0.fechados || []);
  const [man, setMan] = useState<Record<string, string>>(e0.inicio?.modelo === "5x2" ? e0.manual || {} : {});
  const [aberto, setAberto] = useState(false); const [semanas, setSemanas] = useState(16);
  const mapaSalvo: Record<string, string> = e0.mapa || {};
  const mapa = calcMapaDomingos({ inicio: ini, fechados: fech, manual: man }, 60, mapaSalvo);
  const h = hojeISO();
  const lista = Object.keys(mapa).sort().filter(d => d >= h).slice(0, semanas);
  const membros = (v: string) => todos.filter((u: any) => u.escalaDom && (v || "").split(",").includes(u.escalaDom));
  const mudou = JSON.stringify(mapa) !== JSON.stringify(mapaSalvo) || JSON.stringify(ini) !== JSON.stringify(e0.inicio || {});
  const marcar = (d: string, v: string) => {
    const f = fech.filter(x => x !== d); const m = { ...man }; delete m[d];
    if (v === "fechada") f.push(d); else if (v) m[d] = v;
    setFech(f.sort()); setMan(m);
  };
  const domsIni = [...new Set([ini.data, ...proxDomingos(6)])].sort();
  return <div className="cv-abc">
    <div className="cv-abc-cab" onClick={() => setAberto(!aberto)}><b>🗓 Escala 5x2 de domingos</b>
      <span>{Object.keys(GRUPOS_5X2).map(l => <i key={l}>{GRUPOS_5X2[l]}: {proxDoGrupo(mapaSalvo, l) ? fmtDate(proxDoGrupo(mapaSalvo, l)).slice(0, 5) : "—"} · {membros(l).length} vend.</i>)}</span><small>{aberto ? "▾" : "▸"}</small></div>
    {aberto && <div className="cv-abc-corpo">
      <p className="cv-dica" style={{ margin: "0 0 8px" }}><b>Mulheres A e B</b> se revezam todo domingo (cada uma folga 1 domingo a cada 2). <b>Homens</b>: Homens B → Homens A → domingo sem homem (cada um folga 1 domingo a cada 3). <b>Loja fechada</b> = folga de todos. Pode trocar os grupos de qualquer domingo. O vendedor entra no grupo pelo campo <b>Grupo de domingo</b> na linha dele.</p>
      <div className="cv-abc-ini">Começa em <select value={ini.data} disabled={!pode} onChange={e => setIni({ ...ini, data: e.target.value })}>{domsIni.map(d => <option key={d} value={d}>{fmtDate(d)}</option>)}</select>
        com <select value={ini.mulheres} disabled={!pode} onChange={e => setIni({ ...ini, mulheres: e.target.value })}><option value="MB">Mulheres B</option><option value="MA">Mulheres A</option></select>
        e <select value={ini.homens} disabled={!pode} onChange={e => setIni({ ...ini, homens: e.target.value })}><option value="">sem homem</option><option value="HB">Homens B</option><option value="HA">Homens A</option></select></div>
      <div className="cv-abc-tira">{lista.map(d => { const v = mapa[d]; const f = v === "fechada"; const manual = !!man[d];
        return <div key={d} className={"cv-abc-dom" + (f ? " fech" : "")}>
          <small>dom</small><b>{fmtDate(d).slice(0, 5)}</b>
          <span className="cv-abc-v">{f ? "🚫 fechada" : "folga " + nomeGrupos(v)}</span>
          <em>{f ? "loja fechada" : membros(v).map((u: any) => nomeCurto(u.nome)).join(", ") || "ninguém no grupo"}</em>
          {pode && <select value={f ? "fechada" : manual ? man[d] : ""} onChange={e => marcar(d, e.target.value)} title="Mudar este domingo">
            <option value="">automático ({f ? "—" : nomeGrupos(v)})</option>{COMBOS.map(c => <option key={c} value={c}>{nomeGrupos(c)}</option>)}<option value="fechada">🚫 loja fechada</option></select>}
        </div>; })}</div>
      <div className="cv-bts" style={{ marginTop: 8 }}>
        <button className="btn ghost sm" onClick={() => setSemanas(semanas + 12)}>Mostrar mais domingos ›</button>
        {pode && <button className="btn primary sm" disabled={!mudou} onClick={() => ex(() => A.escalaDomingosSalvar({ inicio: ini, fechados: fech, manual: man, mapa }), "Escala de domingos salva")}>{mudou ? "Salvar escala de domingos" : "Escala salva"}</button>}
      </div>
    </div>}
  </div>;
}
