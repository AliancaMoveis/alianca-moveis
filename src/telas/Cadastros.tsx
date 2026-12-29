import { sb } from "../lib/supabase";
import { fmtTel } from "../lib/baseClientes";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { LIBS, inicial } from "../lib/regras";
import { Modal } from "../comp/Modal";
import Senha from "../comp/Senha";

// ================= Fábricas e representantes =================
export function Cadastros() {
  const { st, executar, setModal } = useApp();
  const [sub, setSub] = useState("fabricas");
  const inicio = useRef<HTMLDivElement>(null);
  // trocou de lista lá embaixo: volta para o começo da outra, senão abriria no meio
  const trocar = (k: string) => {
    setSub(k);
    const y = (inicio.current?.getBoundingClientRect().top ?? 0) + window.scrollY - 64;
    if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y) });
  };
  // sempre em ordem alfabética (ignora acento, maiúscula e espaço no começo); "não informado" vai para o fim
  const alfa = (a: any, b: any) => (/n[aã]o informad/i.test(a.nome) ? 1 : 0) - (/n[aã]o informad/i.test(b.nome) ? 1 : 0) || String(a.nome || "").trim().localeCompare(String(b.nome || "").trim(), "pt-BR", { sensitivity: "base", numeric: true });
  const fabricas = [...st.fabricas].sort(alfa), representantes = [...st.representantes].sort(alfa);
  return (
    <section className="view active" id="view-cadastros">
      <div className="view-head"><div><h2>Fábricas</h2><p>Fábricas e representantes. O representante pode atender várias fábricas e é dele que sai o botão de WhatsApp no chamado. Visível apenas para Supervisão e Gestão.</p></div></div>
      <div ref={inicio} />
      {/* fica presa abaixo da barra de cima: dá para trocar de lista de qualquer ponto da rolagem */}
      <div className="abas-presas">
        <div className="subnav" id="subnav"><button className={sub === "fabricas" ? "on" : ""} onClick={() => trocar("fabricas")}>Fábricas</button><button className={sub === "reps" ? "on" : ""} onClick={() => trocar("reps")}>Representantes</button></div>
        {sub === "fabricas" ? <button className="btn primary" onClick={() => setModal(<EditFab id={null} />)}>Adicionar fábrica</button>
          : <button className="btn primary" onClick={() => setModal(<EditRep id={null} />)}>Adicionar representante</button>}
      </div>
      {sub === "fabricas" && <div id="subFabricas">
        <div id="listaFab">{fabricas.length ? fabricas.map(f => { const r = st.representantes.find(x => x.id === f.repId); return (
          <div className="fab" key={f.id}><div className="fi">{inicial(f.nome)}</div><div><div className="fn">{f.nome}</div><div className="fc">{f.emails || "sem e-mail"} · Rep.: {r ? r.nome : "—"} · <b>IPI {String(f.ipi ?? 5).replace(".", ",")}% · Frete {String(f.frete ?? 8).replace(".", ",")}%</b></div></div>
            <div className="sp"><button className="btn ghost sm" onClick={() => setModal(<EditFab id={f.id} />)}>Editar</button><button className="btn danger sm" onClick={() => executar(() => A.removerFabrica(f.id), "Fábrica removida")}>Remover</button></div></div>); })
          : <div className="empty">Nenhuma fábrica.</div>}</div></div>}
      {sub === "reps" && <div id="subReps">
        <div id="listaRep">{representantes.length ? representantes.map(r => { const nf = st.fabricas.filter(f => f.repId === r.id).length; return (
          <div className="fab" key={r.id}><div className="fi">{inicial(r.nome)}</div><div><div className="fn">{r.nome}</div><div className="fc">{r.whats ? "WhatsApp " + r.whats : "sem WhatsApp"}{r.email ? " · " + r.email : ""} · {nf} fábrica(s)</div></div>
            <div className="sp"><button className="btn ghost sm" onClick={() => setModal(<EditRep id={r.id} />)}>Editar</button><button className="btn danger sm" onClick={() => executar(() => A.removerRepresentante(r.id), "Representante removido")}>Remover</button></div></div>); })
          : <div className="empty">Nenhum representante.</div>}</div></div>}
    </section>
  );
}

export function EditFab({ id }: { id: string | null }) {
  const { st, executar, setModal, toast } = useApp();
  const f = id ? st.fabricas.find(x => x.id === id) : { nome: "", emails: "", repId: "", ipi: 5, frete: 8, apelidos: "" };
  const [nome, setNome] = useState(f.nome); const [emails, setEmails] = useState(f.emails || ""); const [rep, setRep] = useState(f.repId || "");
  const pct = (v: any) => v == null ? "" : String(v).replace(".", ",");
  const [ipi, setIpi] = useState(pct(f.ipi ?? 5)); const [frete, setFrete] = useState(pct(f.frete ?? 8)); const [apelidos, setApelidos] = useState(f.apelidos || "");
  const num = (s: string) => { const n = Number(String(s).replace("%", "").replace(",", ".").trim()); return isNaN(n) ? null : n; };
  const vIpi = num(ipi), vFrete = num(frete);
  const fator = vIpi != null && vFrete != null ? (1 + vIpi / 100) * (1 + vFrete / 100) * 3.3 : null;
  const fechar = () => setModal(null);
  return (
    <Modal titulo={id ? "Editar fábrica" : "Nova fábrica"} onFechar={fechar}>
      <div className="field" style={{ marginBottom: 14 }}><label>Nome <span className="req-star">*</span></label><input value={nome} onChange={e => setNome(e.target.value)} /></div>
      <div className="field" style={{ marginBottom: 14 }}><label>E-mails <span className="hint">(vírgula)</span></label><input value={emails} onChange={e => setEmails(e.target.value)} /></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 6 }}>
        <div className="field"><label>IPI (%)</label><input inputMode="decimal" value={ipi} onChange={e => setIpi(e.target.value)} placeholder="5" /></div>
        <div className="field"><label>Frete (%)</label><input inputMode="decimal" value={frete} onChange={e => setFrete(e.target.value)} placeholder="8" /></div>
      </div>
      <div className="hint" style={{ marginBottom: 14 }}>Base do <b>preço sugerido</b> dos produtos desta fábrica: custo + IPI → + frete (sobre o valor com IPI) → × 3,3.{fator ? <> Hoje: custo × <b>{fator.toFixed(4).replace(".", ",")}</b> (ex.: custo R$ 100,00 → R$ {(100 * fator).toFixed(2).replace(".", ",")}).</> : null} Vale na próxima importação da planilha de produtos.</div>
      <div className="field" style={{ marginBottom: 14 }}><label>Outros nomes no produto <span className="hint">(vírgula — como a fábrica aparece no nome do produto, se for diferente)</span></label><input value={apelidos} onChange={e => setApelidos(e.target.value)} placeholder="ex.: EDN, MOVEIS EDN" /></div>
      <div className="field" style={{ marginBottom: 20 }}><label>Representante</label><select value={rep} onChange={e => setRep(e.target.value)}><option value="">Sem representante</option>{[...st.representantes].sort((a, b) => String(a.nome || "").trim().localeCompare(String(b.nome || "").trim(), "pt-BR", { sensitivity: "base" })).map(r => <option key={r.id} value={r.id}>{r.nome}</option>)}</select></div>
      <button className="btn primary" onClick={async () => { if (!nome.trim()) { toast("Informe o nome"); return; } if (vIpi == null || vFrete == null || vIpi < 0 || vFrete < 0 || vIpi > 100 || vFrete > 100) { toast("Informe IPI e frete em % (ex.: 5 e 8)"); return; } if (await executar(() => A.salvarFabrica(id, nome, emails, rep, vIpi, vFrete, apelidos), "Fábrica salva")) fechar(); }}>Salvar</button>
    </Modal>
  );
}
function EditRep({ id }: { id: string | null }) {
  const { st, executar, setModal, toast } = useApp();
  const r = id ? st.representantes.find(x => x.id === id) : { nome: "", whats: "", email: "" };
  const [nome, setNome] = useState(r.nome); const [whats, setWhats] = useState(r.whats || ""); const [email, setEmail] = useState(r.email || "");
  const fechar = () => setModal(null);
  return (
    <Modal titulo={id ? "Editar representante" : "Novo representante"} onFechar={fechar}>
      <div className="field" style={{ marginBottom: 14 }}><label>Nome <span className="req-star">*</span></label><input value={nome} onChange={e => setNome(e.target.value)} /></div>
      <div className="field" style={{ marginBottom: 14 }}><label>WhatsApp <span className="hint">(com DDD)</span></label><input value={whats} onChange={e => setWhats(e.target.value)} /></div>
      <div className="field" style={{ marginBottom: 20 }}><label>E-mail</label><input value={email} onChange={e => setEmail(e.target.value)} /></div>
      <button className="btn primary" onClick={async () => { if (!nome.trim()) { toast("Informe o nome"); return; } if (await executar(() => A.salvarRepresentante(id, nome, whats, email), "Representante salvo")) fechar(); }}>Salvar</button>
    </Modal>
  );
}

// ================= Administração =================
export function Admin({ soUsuarios = false }: { soUsuarios?: boolean }) {
  const { R, st, executar, setModal, toast } = useApp();
  const [sub0, setSub] = useState("usuarios"); const sub = soUsuarios ? "usuarios" : sub0;
  const [pct, setPct] = useState(String(st.config.comissaoPct)); const [pag, setPag] = useState(String(st.config.pagamentoVisita)); const [vmk, setVmk] = useState(String((st.config as any).valorVendaMkt ?? 10));
  const ativos = st.usuarios.filter(u => u.ativo), inativos = st.usuarios.filter(u => !u.ativo);
  const [buscaU, setBuscaU] = useState("");
  const semAc = (t: string) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const casaU = (u: any) => { const q = semAc(buscaU.trim()); if (!q) return true; return semAc([u.nome, u.email, ...(u.setores || []).map((id: string) => R.setorNome(id))].join(" ")).includes(q); };
  const ativosF = ativos.filter(casaU), inativosF = inativos.filter(casaU);
  const linhaUser = (u: any) => (
    <div className="fab" key={u.id} style={u.ativo ? undefined : { opacity: .6 }}><div className="fi">{inicial(u.nome)}</div>
      <div><div className="fn">{u.nome} {u.id === R.currentUserId && <span style={{ color: "var(--ink-faint)", fontWeight: 400 }}>(logado)</span>}{!u.ativo && <span className="pill" style={{ marginLeft: 6 }}>desativado</span>}</div>
        <div className="fc">{(u.setores || []).length ? u.setores.map((id: string) => <span key={id} className="perfil-tag" style={{ marginRight: 4 }}>{R.setorNome(id)}</span>) : "sem setor"}{u.somenteAtribuidos && <span className="pill" style={{ marginLeft: 4 }}>consultor externo</span>}{u.email ? <span style={{ marginLeft: 6 }}>{u.email}</span> : null}{u.nomeCompleto || u.telefone ? <span style={{ marginLeft: 6 }}>· {[u.nomeCompleto, u.telefone ? fmtTel(u.telefone) : ""].filter(Boolean).join(" · ")}</span> : null}</div></div>
      <div className="sp">
        {!R.podeMexerUsuario(u) ? <span className="hint" title="Só a Gestão altera usuários com Gestão, Supervisão, Jurídico, Gerente de loja ou Proprietário">🔒 só a Gestão</span> : u.ativo ? <>
          <button className="btn ghost sm" onClick={() => setModal(<EditUser id={u.id} />)}>Editar</button>
          <button className="btn danger sm" onClick={() => { if (confirm("Remover o acesso de " + u.nome + "? O histórico dele continua no sistema.")) executar(() => A.desativarUsuario(u.id), "Usuário removido"); }}>Remover</button>
        </> : <button className="btn sm" onClick={() => executar(() => A.reativarUsuario(u.id), "Usuário reativado")}>Reativar</button>}
      </div></div>
  );
  return (
    <section className="view active" id="view-admin">
      <div className="view-head"><div><h2>{soUsuarios ? "Usuários" : "Administração"}</h2><p>{soUsuarios ? "Cadastre e edite usuários, troque e-mail e senha. Usuários com Gestão, Supervisão, Jurídico, Gerente de loja ou Proprietário só a Gestão altera." : "Usuários, setores e roteamento. Acesso restrito a quem tem a liberação de Administração."}</p></div></div>
      {!soUsuarios && <div className="subnav" id="subnavAdm">{[["usuarios", "Usuários"], ["setores", "Setores e liberações"], ["rotas", "Roteamento"], ["comissoes", "Comissões e testes"], ["agendaloja", "Agenda da loja (tela aberta)"], ["notif", "🔔 Notificações ativadas"]].map(([k, l]) => <button key={k} className={sub === k ? "on" : ""} onClick={() => setSub(k)}>{l}</button>)}</div>}
      {sub === "notif" && <StatusNotif />}
      {sub === "usuarios" && <div id="subUsuarios"><div style={{ marginBottom: 14 }}><button className="btn primary" onClick={() => setModal(<EditUser id={null} />)}>Adicionar usuário</button></div>
        <div style={{ marginBottom: 14, maxWidth: 420 }}><input type="search" placeholder="🔍 Buscar por nome, e-mail ou setor" value={buscaU} onChange={e => setBuscaU(e.target.value)} /></div>
        <div id="listaUser">{ativosF.length ? ativosF.map(linhaUser) : <div className="empty">{buscaU.trim() ? "Nenhum usuário encontrado." : "Ninguém cadastrado."}</div>}{inativosF.length > 0 && <><div className="sec-label" style={{ marginTop: 18 }}>Desativados</div>{inativosF.map(linhaUser)}</>}</div></div>}
      {sub === "setores" && <div id="subSetores"><div style={{ marginBottom: 14 }}><button className="btn primary" onClick={() => setModal(<EditSetor id={null} />)}>Adicionar setor</button></div>
        <div id="listaSetores">{st.setores.map(s => {
          const n = ativos.filter(u => (u.setores || []).includes(s.id)).length;
          const libs = Object.keys(LIBS).filter(k => s.liberacoes && s.liberacoes[k]).map(k => LIBS[k]);
          return (
            <div className="fab" key={s.id}><div className="fi">{inicial(s.nome)}</div><div><div className="fn">{s.nome} <span style={{ color: "var(--ink-faint)", fontWeight: 400 }}>· {n} usuário(s)</span></div><div className="fc">{libs.length ? libs.join(" · ") : "Sem liberações especiais (fila operacional padrão)"}</div></div>
              <div className="sp"><button className="btn ghost sm" onClick={() => setModal(<EditSetor id={s.id} />)}>Editar</button><button className="btn danger sm" onClick={() => executar(() => A.removerSetor(s.id), "Setor removido")}>Remover</button></div></div>);
        })}</div></div>}
      {sub === "rotas" && <div id="subRotas"><div className="rota-map" id="rotaMap">{Object.entries(R.TIPOS).map(([k, t]: any) => (
        <div className="rota-item" key={k}><span>{t.nome}</span><span className="ar">→</span>
          <select style={{ width: "auto", padding: "6px 9px" }} value={t.destino} onChange={e => { const v = e.target.value; executar(() => A.salvarRoteamento(k, v), "Roteamento de \"" + t.nome + "\" atualizado para " + R.setorNome(v)); }}>
            {R.operacionais().map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>{t.anexos && <span className="pill" style={{ marginLeft: "auto" }}>com anexos</span>}</div>))}</div></div>}
      {sub === "agendaloja" && <LinkAgendaLoja />}
      {sub === "comissoes" && <div id="subComissoes"><div className="card" style={{ padding: "18px 20px", maxWidth: 480 }}><div className="grid">
        <div className="field"><label>Comissão do consultor sobre a venda</label><div className="inline-2"><input type="number" step="0.1" style={{ maxWidth: 100 }} value={pct} onChange={e => setPct(e.target.value)} /><span>%</span></div></div>
        <div className="field"><label>Pagamento fixo por visita realizada + agendada</label><div className="inline-2"><span>R$</span><input type="number" step="1" style={{ maxWidth: 120 }} value={pag} onChange={e => setPag(e.target.value)} /></div></div>
        <div className="field"><label>Marketing: valor por venda fechada de cliente agendado</label><div className="inline-2"><span>R$</span><input type="number" step="1" style={{ maxWidth: 120 }} value={vmk} onChange={e => setVmk(e.target.value)} /></div></div>
      </div><div style={{ marginTop: 14 }}><button className="btn primary sm" onClick={() => { const a = parseFloat(pct), b = parseFloat(pag), c = parseFloat(vmk); if (isNaN(a) || isNaN(b) || isNaN(c)) { toast("Informe valores válidos"); return; } executar(() => A.salvarConfig(a, b, c), "Configuração salva"); }}>Salvar</button></div></div>
        <div className="card" style={{ padding: "18px 20px", maxWidth: 480, marginTop: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Modo de teste</div>
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12 }}>Com o modo de teste ligado, a Gestão pode usar “Entrar como… (teste)” no menu lateral para ver o sistema exatamente como cada usuário vê. Desligue quando o sistema entrar em uso real.</div>
          <label style={{ display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" style={{ width: "auto" }} checked={st.config.modoTeste !== false} onChange={e => { const v = e.target.checked; executar(() => A.salvarModoTeste(v), v ? "Modo de teste ligado" : "Modo de teste desligado"); }} /> Modo de teste ligado</label>
        </div></div>}
    </section>
  );
}

function EditUser({ id }: { id: string | null }) {
  const { R, st, executar, setModal, toast } = useApp();
  const u: any = id ? st.usuarios.find(x => x.id === id) : { nome: "", setores: [], somenteAtribuidos: false, email: "" };
  const [nome, setNome] = useState(u.nome); const [setores, setSetores] = useState<string[]>(u.setores || []); const [ext, setExt] = useState(!!u.somenteAtribuidos);
  const [email, setEmail] = useState(u.email || ""); const [senha, setSenha] = useState("");
  const [acessos, setAcessos] = useState<string[]>(u.acessosPessoa || u.acessos || []);
  const fechar = () => setModal(null);
  const toggle = (s: string) => setSetores(x => x.includes(s) ? x.filter(y => y !== s) : [...x, s]);
  async function salvar() {
    if (!nome.trim()) { toast("Informe o nome"); return; }
    if (!setores.length) { toast("Marque ao menos um setor"); return; }
    const ordenados = st.setores.map(s => s.id).filter(s => setores.includes(s));
    if (!id) {
      if (!email.includes("@")) { toast("Informe o e-mail de acesso"); return; }
      if (senha.length < 8) { toast("A senha inicial precisa ter pelo menos 8 caracteres"); return; }
      if (await executar(async () => { const r: any = await A.adminUsuarios({ acao: "criar", nome, email, senha, setores: ordenados, somenteAtribuidos: ext }); const novo = r?.id || r?.usuario?.id; if (novo && acessos.length) await A.salvarAcessos(novo, acessos); }, "Usuário salvo")) fechar();
      return;
    }
    const ok = await executar(async () => {
      await A.salvarUsuario(id, nome, ordenados, ext);
      if (email.trim() && email.trim().toLowerCase() !== (u.email || "").toLowerCase()) await A.adminUsuarios({ acao: "email", id, email });
      if (senha) await A.adminUsuarios({ acao: "senha", id, senha });
      if (JSON.stringify([...acessos].sort()) !== JSON.stringify([...(u.acessosPessoa || u.acessos || [])].sort())) await A.salvarAcessos(id, acessos);
    }, "Usuário salvo");
    if (ok) fechar();
  }
  return (
    <Modal titulo={id ? "Editar usuário" : "Novo usuário"} onFechar={fechar}>
      <div className="field" style={{ marginBottom: 14 }}><label>Nome <span className="req-star">*</span></label><input value={nome} onChange={e => setNome(e.target.value)} /></div>
      <div className="field" style={{ marginBottom: 14 }}><label>E-mail de acesso {!id && <span className="req-star">*</span>}</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@aliancamoveis.com.br" /></div>
      <div className="field" style={{ marginBottom: 14 }}><label>{id ? <>Nova senha <span className="hint">(deixe vazio para não mudar)</span></> : <>Senha inicial <span className="req-star">*</span> <span className="hint">(mín. 8 caracteres — a pessoa pode trocar depois)</span></>}</label><Senha value={senha} onChange={e => setSenha(e.target.value)} autoComplete="new-password" /></div>
      <div className="field" style={{ marginBottom: 14 }}><label>Setores <span className="req-star">*</span> <span className="hint">(pode marcar mais de um)</span></label>
        <div id="uSetores">{st.setores.filter(s => R.ehGestao() || !R.setorRestrito(s.id)).map(s => <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--line-soft)" }}><input type="checkbox" checked={setores.includes(s.id)} onChange={() => toggle(s.id)} style={{ width: "auto" }} /> {s.nome}</label>)}</div></div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}><input type="checkbox" checked={ext} onChange={e => setExt(e.target.checked)} style={{ width: "auto" }} /> É consultor externo <span className="hint">(vê e trata apenas o que for atribuído a ele mesmo, mesmo dentro do setor)</span></label>
      {R.ehGestao() && <div className="field" style={{ marginBottom: 20 }}><label>Exceções desta pessoa <span className="hint">(o normal é o acesso vir do setor; marque aqui só quando for caso único)</span></label>
        {ACESSOS_EXTRAS.map(([k, l, h]) => <label key={k} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--line-soft)" }}><input type="checkbox" checked={acessos.includes(k)} onChange={() => setAcessos(x => x.includes(k) ? x.filter(y => y !== k) : [...x, k])} style={{ width: "auto", marginTop: 3 }} /> <span><b>{l}</b><div className="hint">{h}</div></span></label>)}</div>}
      <button className="btn primary" onClick={salvar}>Salvar</button>
    </Modal>
  );
}
const ACESSOS_EXTRAS: [string, string, string][] = [
  ["painel_geral", "📊 Painel controle geral", "Números da loja inteira: atendimentos, vendas, montagem, fretes e anúncios"],
  ["encontrar_vendas", "🔎 Encontrar e confirmar vendas", "Vendas do Exact e do Tático para validar"],
  ["montagem", "🔧 Montagem — efetivadas e pagamento", "Aprovar o pagamento dos montadores, descontos, notas fiscais e fechamento"],
  ["montagem_360", "🔧 Montagem — gestão completa", "Agendamento em massa, adicionais a aprovar, montadores e capacidade"],
  ["montagem_analise", "🔍 Montagem — só análise das montagens", "Aprova e devolve as fotos das montagens finalizadas, sem agendar"], ["assistente_montagem", "🤖 Assistente da montagem, frete e financeiro", "Pergunta ao assistente onde está um processo, romaneio, O.S., quinzena — consulta o 360 e o Exact"],
  ["montagem_equipe", "🔧 Montagem — agendar e analisar", "Fila a agendar, agenda, análise das montagens finalizadas. Quem é do setor Montagem já tem"],
  ["fretes", "🚚 Fretes — fechar e aprovar", "Fechamento de fretes do Tático, aprovação dos lançamentos e relatório para o financeiro"],
  ["fretes_lancar", "🚚 Fretes — lançar", "Lançar romaneios e totais do freteiro e enviar para aprovação"],
  ["rh", "🕐 RH", "Funcionários, admissão, folha ponto, férias e valores da folha"],
  ["posvenda_rapido", "⚡ Pós-venda rápido", "Ligar para o cliente que comprou linha pronta e confirmar produto e prazo"],
  ["projetista_checklist", "📋 Projetista do checklist", "A agenda de checklist dele (o nome do usuário precisa ser o mesmo da lista de projetistas), a listagem do Promob e o termo de ciência"],
  ["projeto_3d", "🧊 Projeto 3D (estagiários)", "Tela Adicionar projeto 3D: os checklists já realizados, os .promob de cada cliente e o botão para anexar o projeto 3D (DXF do Promob) que vai para o montador"],
  ["assist_motivo_alterar", "🔐 Mudar motivo da assistência", "O motivo é escolhido pela assistência ao colocar o número. Depois de escolhido, só a Gestão ou quem tem este acesso muda (fica no histórico)"],
  ["montagem_massa", "📦 Agendamento em massa da montagem", "Distribui várias O.S. entre os montadores e manda as datas pelo WhatsApp da montagem, um cliente por vez. Valores do montador continuam só com o gestor"],
  ["jornada_cliente", "🗺 Jornada do cliente (sem valores)", "Busca o cliente e vê a etapa em que ele está e o histórico da compra. Os valores ficam só para Gestão e gerentes"],
  ["consulta_produto", "🏷 Consulta de produto", "Busca pelo nome, leitura do código de barras, imagens e fichas. Só consulta"],
  ["so_comissao_ck", "💵 Financeiro só da comissão do checklist", "Restringe: quem é do Financeiro e tem esta marca vê só a comissão do checklist"],
  ["crediario", "💳 Crediário", "Consulta e simulação do crediário"],
];

function EditSetor({ id }: { id: string | null }) {
  const { st, executar, setModal, toast } = useApp();
  const s: any = id ? st.setores.find(x => x.id === id) : { nome: "", liberacoes: {} };
  const [nome, setNome] = useState(s.nome); const [libs, setLibs] = useState<Record<string, boolean>>({ ...(s.liberacoes || {}) });
  const fechar = () => setModal(null);
  const [antes, setAntes] = useState<string[] | null>(id ? null : []); const [abre, setAbre] = useState<string[]>([]);
  useEffect(() => { if (id) A.acessosDoSetor(id).then(x => { setAntes(x); setAbre(x); }).catch((e: any) => toast(e.message)); }, [id]);
  return (
    <Modal titulo={id ? "Editar setor" : "Novo setor"} onFechar={fechar}>
      <div className="field" style={{ marginBottom: 14 }}><label>Nome do setor <span className="req-star">*</span></label><input value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Trocas e devoluções" /></div>
      <div className="field" style={{ marginBottom: 20 }}><label>Liberações deste setor <span className="hint">(valem para todos os usuários dele)</span></label><div>
        {Object.entries(LIBS).map(([k, l]) => <label key={k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--line-soft)" }}><input type="checkbox" checked={!!libs[k]} onChange={e => setLibs(x => ({ ...x, [k]: e.target.checked }))} style={{ width: "auto" }} /> {l}</label>)}
      </div></div>
      {id && <div className="field" style={{ marginBottom: 20 }}><label>O que este setor abre <span className="hint">(vale na hora para todos dele; quem sai do setor perde)</span></label>
        {antes === null ? <div className="hint">Carregando…</div> : ACESSOS_EXTRAS.filter(([k]) => k !== "so_comissao_ck").map(([k, l, h]) => <label key={k} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--line-soft)" }}><input type="checkbox" checked={abre.includes(k)} onChange={() => setAbre(x => x.includes(k) ? x.filter(y => y !== k) : [...x, k])} style={{ width: "auto", marginTop: 3 }} /> <span><b>{l}</b><div className="hint">{h}</div></span></label>)}</div>}
      <button className="btn primary" onClick={async () => { if (!nome.trim()) { toast("Informe o nome"); return; } if (await executar(async () => { await A.salvarSetor(id, nome, libs); if (id && antes) await A.salvarAcessosSetor(id, antes, abre); }, "Setor salvo")) fechar(); }}>Salvar</button>
    </Modal>
  );
}

// link da agenda da loja em tela aberta (sem login) — só a Gestão gera, troca ou desliga
function LinkAgendaLoja() {
  const { executar, toast } = useApp() as any;
  const [info, setInfo] = useState<any>(null);
  const carregar = () => A.linkAgendaPublica().then(setInfo).catch((e: any) => { setInfo({ ativo: false }); toast(e.message); });
  useEffect(() => { carregar(); }, []);
  const url = info && info.token ? location.origin + "/loja?k=" + info.token : "";
  return (
    <div className="card" style={{ padding: "18px 20px", maxWidth: 720 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Agenda da loja em tela aberta</div>
      <div style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 12 }}>Link para deixar aberto nos computadores da loja, <b>sem login</b>. Mostra só a agenda: horário, nome do cliente, vendedor, consultor, origem e situação. <b>Não mostra</b> telefone, endereço, valores, observações nem anexos, e não dá acesso a nenhuma outra tela. Atualiza sozinho a cada minuto.</div>
      {info === null ? <div className="empty">Carregando…</div> : url ? <>
        <div className="field"><label>Link da agenda</label><input readOnly value={url} onFocus={e => e.target.select()} /></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button className="btn primary sm" onClick={() => { navigator.clipboard?.writeText(url).then(() => toast("Link copiado"), () => toast("Selecione e copie o link")); }}>Copiar link</button>
          <a className="btn sm" href={url} target="_blank" rel="noopener">Abrir</a>
          <button className="btn ghost sm" onClick={() => { if (confirm("Gerar um link novo? O link atual para de funcionar em todos os computadores.")) executar(() => A.gerarLinkAgendaPublica(true), "Novo link gerado").then(() => carregar()); }}>Gerar novo link</button>
          <button className="btn danger sm" onClick={() => { if (confirm("Desligar a agenda aberta? Os computadores da loja deixam de ver a agenda.")) executar(() => A.gerarLinkAgendaPublica(false), "Agenda aberta desligada").then(() => carregar()); }}>Desligar</button>
        </div>
        <div style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 10 }}>Quem tiver este link vê a agenda. Se o link sair da loja, gere um novo.</div>
      </> : <>
        <div className="empty" style={{ padding: "10px 0", textAlign: "left" }}>A agenda aberta está desligada.</div>
        <button className="btn primary sm" onClick={() => executar(() => A.gerarLinkAgendaPublica(true), "Link da agenda criado").then(() => carregar())}>Criar link da agenda</button>
      </>}
    </div>
  );
}

// quem já ativou as notificações no computador e no celular (Gestão)
function StatusNotif() {
  const [l, setL] = useState<any[] | null>(null); const [erro, setErro] = useState(""); const [f, setF] = useState<"todos" | "sempc" | "nada">("sempc");
  useEffect(() => { sb.rpc("push_status_equipe").then(({ data, error }: any) => { if (error) setErro(error.message); else setL(data || []); }); }, []);
  if (erro) return <div className="empty">{erro}</div>;
  if (!l) return <div className="empty">Carregando…</div>;
  const vis = l.filter(u => f === "todos" || (f === "sempc" ? !u.computadores : !u.computadores && !u.celulares));
  return <div className="card" style={{ padding: 16 }}>
    <p className="hint" style={{ marginTop: 0 }}>Cada pessoa precisa clicar em <b>“Ativar agora”</b> na faixa amarela do 360, uma vez em cada computador e no celular. Assim recebe as mensagens do chat e os direcionamentos.</p>
    <div className="kpis" style={{ marginBottom: 12 }}>
      <div className="kpi"><div className="n">{l.filter(u => u.computadores).length}/{l.length}</div><div className="l">com computador ativado</div></div>
      <div className="kpi"><div className="n">{l.filter(u => u.celulares).length}/{l.length}</div><div className="l">com celular ativado</div></div>
    </div>
    <div className="subnav" style={{ marginBottom: 10 }}>{([["sempc", "Falta no computador (" + l.filter(u => !u.computadores).length + ")"], ["nada", "Sem nenhum aparelho (" + l.filter(u => !u.computadores && !u.celulares).length + ")"], ["todos", "Todos"]] as [any, string][]).map(([k, t]) => <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k)}>{t}</button>)}</div>
    {vis.map(u => <div key={u.usuario_id} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line-soft)", fontSize: 13 }}>
      <b style={{ flex: 1 }}>{u.nome}</b>
      <span>{u.computadores ? "💻 " + u.computadores + " ✔" : <span style={{ color: "var(--warn)" }}>💻 falta</span>}</span>
      <span style={{ width: 90 }}>{u.celulares ? "📱 " + u.celulares + " ✔" : <span style={{ color: "var(--ink-faint)" }}>📱 —</span>}</span>
    </div>)}
  </div>;
}
