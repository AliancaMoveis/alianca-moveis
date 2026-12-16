// RH · Gestão — valores (VA/VT), prévia da folha (cruza o ponto), descontos do mês e férias/13º. Só Bruno e Patrícia.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../estado";
import { fmtMoeda } from "../lib/regras";
import { baixarXlsx } from "../lib/planilha";
import { hm, listarCartoes, podeRh, type CartaoDb, type DiaPonto } from "../lib/ponto";
import { apagarFerias, apagarLancRh, criarFerias, criarLancRh, lerCfgRh, listarFerias, listarFuncionarios, listarLanc, salvarCfgRh, soDig, CFG_PADRAO, TIPOS_LANC, type Cfg, type Ferias, type Funcionario, type Lanc } from "../lib/rh";

const br = (s?: string | null) => (s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "—");
const hoje = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const num = (v: any) => { const n = Number(String(v ?? "0").replace(/\./g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
const fimMes = (m: string) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7), 0); return m + "-" + String(d.getDate()).padStart(2, "0"); };

export default function RhGestao() {
  const { R, toast } = useApp() as any;
  const [aba, setAba] = useState("folha");
  const [cfg, setCfg] = useState<Cfg>(CFG_PADRAO);
  const [funcs, setFuncs] = useState<Funcionario[] | null>(null);
  const [ponto, setPonto] = useState<{ cartoes: CartaoDb[]; dias: (DiaPonto & { cartao_id: number })[] } | null>(null);
  const [ferias, setFerias] = useState<Ferias[]>([]);
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const [lancs, setLancs] = useState<Lanc[]>([]);
  const [erro, setErro] = useState("");
  useEffect(() => {
    lerCfgRh().then(setCfg).catch(() => null);
    listarFuncionarios().then(setFuncs).catch(e => setErro(e.message));
    listarCartoes().then(setPonto).catch(() => setPonto({ cartoes: [], dias: [] }));
    listarFerias().then(setFerias).catch(() => null);
  }, []);
  useEffect(() => { listarLanc(mes).then(setLancs).catch(() => setLancs([])); }, [mes]);

  const linhas = useMemo(() => {
    if (!funcs || !ponto) return [];
    const de = mes + "-01", ate = fimMes(mes);
    return funcs.filter(f => f.status !== "desligado").map(f => {
      const cpfs = soDig(f.cpf);
      const meus = ponto.cartoes.filter(c => cpfs && soDig(c.cpf) === cpfs).map(c => c.id);
      const ds = ponto.dias.filter(d => meus.includes(d.cartao_id) && d.data >= de && d.data <= ate);
      const pres = ds.filter(d => d.batidas.length);
      const doms = pres.filter(d => new Date(d.data + "T12:00").getDay() === 0);
      const fers = pres.filter(d => d.feriado);
      const e50 = ds.reduce((s, d) => s + d.ex50, 0), e100 = ds.reduce((s, d) => s + d.ex100, 0), falt = ds.reduce((s, d) => s + d.faltas, 0);
      const vaDia = f.va_dia || cfg.va_dia, vtDia = f.vt_dia || cfg.vt_dia;
      const va = pres.length * vaDia;
      const vt = f.recebe_vt ? pres.length * vtDia : 0;
      const hora = f.salario ? f.salario / 220 : null;
      const vE50 = hora != null ? (e50 / 60) * hora * 1.5 : null;
      const vE100 = hora != null ? (e100 / 60) * hora * 2 : null;
      const vFalt = hora != null ? (falt / 60) * hora : null;
      const meusLanc = lancs.filter(l => l.funcionario_id === f.id);
      const lMais = meusLanc.filter(l => (TIPOS_LANC.find(t => t[0] === l.tipo)?.[2] ?? -1) > 0).reduce((s, l) => s + l.valor, 0);
      const lMenos = meusLanc.filter(l => (TIPOS_LANC.find(t => t[0] === l.tipo)?.[2] ?? -1) < 0).reduce((s, l) => s + l.valor, 0);
      return { f, temPonto: meus.length > 0, pres: pres.length, doms: doms.length, fers: fers.length, e50, e100, falt, va, vt, vE50, vE100, vFalt, lMais, lMenos, meusLanc };
    }).sort((a, b) => a.f.nome.localeCompare(b.f.nome));
  }, [funcs, ponto, cfg, mes, lancs]);

  const abas = <div className="subnav" style={{ margin: "0 0 14px" }}>
    <button className={aba === "folha" ? "on" : ""} onClick={() => setAba("folha")}>💰 Prévia da folha</button>
    <button className={aba === "desc" ? "on" : ""} onClick={() => setAba("desc")}>➖ Descontos e bônus do mês</button>
    <button className={aba === "ferias" ? "on" : ""} onClick={() => setAba("ferias")}>🏖 Férias e 13º</button>
    <button className={aba === "aniver" ? "on" : ""} onClick={() => setAba("aniver")}>🎂 Aniversariantes</button>
    <button className={aba === "valores" ? "on" : ""} onClick={() => setAba("valores")}>⚙ Valores e regras</button>
  </div>;
  const mesInput = <div className="field"><label>Mês</label><input type="month" value={mes} onChange={e => setMes(e.target.value)} /></div>;

  // a guarda fica DEPOIS de todos os hooks: acima deles o render bloqueado registraria menos
  // hooks que o liberado e o React derrubaria a tela (erro #310).
  if (!podeRh(R)) return <section className="view active"><div className="empty">Esta tela é da função RH.</div></section>;

  return (
    <section className="view active">
      <div className="view-head"><div><h2>💼 RH · Gestão</h2><p>Valores, prévia da folha cruzando a folha ponto, descontos do mês e controle de férias/13º.</p></div></div>
      {abas}
      {erro && <div className="empty">{erro}</div>}
      {aba === "valores" && <Valores cfg={cfg} setCfg={setCfg} uid={R.currentUserId} toast={toast} />}
      {aba === "folha" && <Folha linhas={linhas} mes={mes} mesInput={mesInput} cfg={cfg} />}
      {aba === "desc" && <Descontos funcs={funcs || []} lancs={lancs} mes={mes} mesInput={mesInput} rec={() => listarLanc(mes).then(setLancs)} uid={R.currentUserId} toast={toast} />}
      {aba === "aniver" && <Aniversariantes funcs={funcs} mes={mes} mesInput={mesInput} />}
      {aba === "ferias" && <FeriasTab funcs={funcs || []} ferias={ferias} rec={() => listarFerias().then(setFerias)} uid={R.currentUserId} toast={toast} />}
    </section>
  );
}

function Valores({ cfg, setCfg, uid, toast }: any) {
  const [va, setVa] = useState(String(cfg.va_dia).replace(".", ",")); const [vt, setVt] = useState(String(cfg.vt_dia).replace(".", ","));
  const [vaAt, setVaAt] = useState(!!cfg.va_atestado); const [jor, setJor] = useState(hm(cfg.jornada_min));
  useEffect(() => { setVa(String(cfg.va_dia).replace(".", ",")); setVt(String(cfg.vt_dia).replace(".", ",")); setVaAt(!!cfg.va_atestado); setJor(hm(cfg.jornada_min)); }, [cfg]);
  const salvar = async () => {
    const m = jor.match(/(\d{1,2}):(\d{2})/); const c = { va_dia: num(va), vt_dia: num(vt), va_atestado: vaAt, jornada_min: m ? +m[1] * 60 + +m[2] : 440 };
    try { await salvarCfgRh(c, uid); setCfg(c); toast("Valores salvos"); } catch (e: any) { toast(e.message); }
  };
  return (
    <div className="card" style={{ padding: 16, maxWidth: 680 }}>
      <b>Valores padrão da empresa</b>
      <p className="hint" style={{ margin: "4px 0 12px" }}>Valem para todos. Para um funcionário com valor diferente, preencha na ficha dele (em Funcionários) — o valor da ficha ganha do padrão.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
        <div className="field"><label>Vale-refeição/alimentação por dia trabalhado (R$)</label><input value={va} onChange={e => setVa(e.target.value)} inputMode="decimal" /></div>
        <div className="field"><label>Vale-transporte por dia trabalhado (R$)</label><input value={vt} onChange={e => setVt(e.target.value)} inputMode="decimal" /></div>
        <div className="field"><label>Jornada diária padrão (h:mm)</label><input value={jor} onChange={e => setJor(e.target.value)} placeholder="7:20" /></div>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0" }}><input type="checkbox" checked={vaAt} onChange={e => setVaAt(e.target.checked)} /> Dia de atestado também ganha o vale (quando as justificativas forem lançadas)</label>
      <button className="btn primary" onClick={salvar}>💾 Salvar</button>
      <p className="hint" style={{ marginTop: 12 }}>Nas contas: valor da hora = salário ÷ 220 · extra 50% = hora × 1,5 · extra 100% = hora × 2 · desconto de falta = horas de falta × valor da hora. DSR, INSS, IRRF e encargos ficam com o contador — aqui é a prévia gerencial.</p>
    </div>
  );
}

function Folha({ linhas, mes, mesInput, cfg }: any) {
  const m = (v: number | null) => v == null ? "—" : fmtMoeda(v);
  const exportar = () => {
    const cab = ["Funcionário", "Cargo", "Dias c/ presença", "Domingos", "Feriados", "Extra 50% (h)", "Extra 100% (h)", "Faltas (h)", "VA (R$)", "VT (R$)", "Extra 50% (R$)", "Extra 100% (R$)", "Desconto faltas (R$)", "Bônus/reembolsos (R$)", "Descontos do mês (R$)"];
    baixarXlsx("previa_folha_" + mes + ".xlsx", cab, linhas.map((x: any) => [x.f.nome, x.f.cargo, x.pres, x.doms, x.fers, hm(x.e50), hm(x.e100), hm(x.falt), x.va, x.vt, x.vE50 ?? "", x.vE100 ?? "", x.vFalt ?? "", x.lMais, x.lMenos]), "Prévia " + mes);
  };
  const tot = (f: (x: any) => number) => linhas.reduce((s: number, x: any) => s + (f(x) || 0), 0);
  return <>
    <div className="card ma-topo"><div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>{mesInput}<button className="btn primary" disabled={!linhas.length} onClick={exportar}>⬇ Excel da prévia</button>
      <span className="hint">Dias e horas vêm da <b>Folha ponto</b> (ligação pelo CPF do cadastro = CPF do cartão). VA padrão {fmtMoeda(cfg.va_dia)} · VT padrão {fmtMoeda(cfg.vt_dia)}.</span></div></div>
    {!linhas.length ? <div className="empty" style={{ padding: 24 }}>Cadastre os funcionários e envie os cartões ponto para a prévia aparecer.</div> :
      <div className="card" style={{ padding: 0, marginTop: 14, overflowX: "auto" }}>
        <table className="ma-tab" style={{ minWidth: 1150 }}>
          <thead><tr><th>Funcionário</th><th className="n">Dias pres.</th><th className="n">Dom</th><th className="n">Fer</th><th className="n">Ex50</th><th className="n">Ex100</th><th className="n">Faltas</th><th className="n">VA</th><th className="n">VT</th><th className="n">Ex50 R$</th><th className="n">Ex100 R$</th><th className="n">Desc. faltas</th><th className="n">Lançamentos</th></tr></thead>
          <tbody>{linhas.map((x: any) => <tr key={x.f.id} style={!x.temPonto ? { opacity: .55 } : undefined}>
            <td><b>{x.f.nome}</b><div className="hint">{x.f.cargo || ""}{!x.temPonto ? " · sem cartão ponto com este CPF" : ""}{x.f.salario == null ? " · sem salário na ficha (R$ das horas não calcula)" : ""}</div></td>
            <td className="n"><b>{x.pres}</b></td><td className="n">{x.doms || "–"}</td><td className="n">{x.fers || "–"}</td>
            <td className="n">{x.e50 ? hm(x.e50) : "–"}</td><td className="n">{x.e100 ? hm(x.e100) : "–"}</td><td className="n">{x.falt ? hm(x.falt) : "–"}</td>
            <td className="n"><b>{m(x.va)}</b></td><td className="n">{x.f.recebe_vt ? <b>{m(x.vt)}</b> : "–"}</td>
            <td className="n">{m(x.vE50)}</td><td className="n">{m(x.vE100)}</td><td className="n">{x.vFalt ? <span style={{ color: "var(--danger)" }}>{m(x.vFalt)}</span> : "—"}</td>
            <td className="n">{x.lMais || x.lMenos ? <>{x.lMais ? "+" + fmtMoeda(x.lMais) : ""} {x.lMenos ? <span style={{ color: "var(--danger)" }}>−{fmtMoeda(x.lMenos)}</span> : ""}</> : "–"}</td>
          </tr>)}</tbody>
          <tfoot><tr><td>Total</td><td className="n">{tot(x => x.pres)}</td><td className="n">{tot(x => x.doms)}</td><td className="n">{tot(x => x.fers)}</td><td className="n">{hm(tot(x => x.e50))}</td><td className="n">{hm(tot(x => x.e100))}</td><td className="n">{hm(tot(x => x.falt))}</td><td className="n">{fmtMoeda(tot(x => x.va))}</td><td className="n">{fmtMoeda(tot(x => x.vt))}</td><td className="n">{fmtMoeda(tot(x => x.vE50 || 0))}</td><td className="n">{fmtMoeda(tot(x => x.vE100 || 0))}</td><td className="n">{fmtMoeda(tot(x => x.vFalt || 0))}</td><td className="n">{fmtMoeda(tot(x => x.lMais) - tot(x => x.lMenos))}</td></tr></tfoot>
        </table>
      </div>}
  </>;
}

function Descontos({ funcs, lancs, mes, mesInput, rec, uid, toast }: any) {
  const [fid, setFid] = useState(""); const [tipo, setTipo] = useState("desconto"); const [descr, setDescr] = useState(""); const [valor, setValor] = useState("");
  const ativos = funcs.filter((f: Funcionario) => f.status !== "desligado");
  const add = async () => {
    if (!fid) { toast("Escolha o funcionário"); return; } if (!num(valor)) { toast("Informe o valor"); return; }
    try { await criarLancRh({ funcionario_id: fid, competencia: mes, tipo, descricao: descr.trim(), valor: num(valor) }, uid); setDescr(""); setValor(""); rec(); toast("Lançado"); } catch (e: any) { toast(e.message); }
  };
  const nome = (id: string) => (funcs.find((f: Funcionario) => f.id === id) || { nome: "?" }).nome;
  return <>
    <div className="card ma-topo"><div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
      {mesInput}
      <div className="field" style={{ flex: "1 1 200px" }}><label>Funcionário</label><select value={fid} onChange={e => setFid(e.target.value)}><option value="">—</option>{ativos.map((f: Funcionario) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>
      <div className="field"><label>Tipo</label><select value={tipo} onChange={e => setTipo(e.target.value)}>{TIPOS_LANC.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
      <div className="field" style={{ flex: "1 1 180px" }}><label>Descrição</label><input value={descr} onChange={e => setDescr(e.target.value)} placeholder="Ex.: adiantamento dia 15" /></div>
      <div className="field"><label>Valor (R$)</label><input style={{ width: 110 }} value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" /></div>
      <button className="btn primary" onClick={add}>＋ Lançar</button>
    </div></div>
    {!lancs.length ? <div className="empty" style={{ padding: 24 }}>Nenhum lançamento em {mes.slice(5, 7)}/{mes.slice(0, 4)}.</div> :
      <div className="card" style={{ padding: 0, marginTop: 14 }}>
        <table className="ma-tab"><thead><tr><th>Funcionário</th><th>Tipo</th><th>Descrição</th><th className="n">Valor</th><th></th></tr></thead>
          <tbody>{lancs.map((l: Lanc) => { const t = TIPOS_LANC.find(x => x[0] === l.tipo); return <tr key={l.id}>
            <td><b>{nome(l.funcionario_id)}</b></td><td>{t?.[1] || l.tipo}</td><td>{l.descricao || "—"}</td>
            <td className="n" style={{ color: (t?.[2] ?? -1) < 0 ? "var(--danger)" : "var(--st-concluida)", fontWeight: 700 }}>{(t?.[2] ?? -1) < 0 ? "−" : "+"}{fmtMoeda(l.valor)}</td>
            <td><button className="btn sm" onClick={async () => { if (confirm("Apagar este lançamento?")) { await apagarLancRh(l.id); rec(); } }}>🗑</button></td>
          </tr>; })}</tbody></table>
      </div>}
  </>;
}

function FeriasTab({ funcs, ferias, rec, uid, toast }: any) {
  const h = hoje();
  const [fid, setFid] = useState(""); const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const addY = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCFullYear(d.getUTCFullYear() + n); return d.toISOString().slice(0, 10); };
  const addM = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
  const linhas = funcs.filter((f: Funcionario) => f.status !== "desligado" && f.admissao).map((f: Funcionario) => {
    const adm = f.admissao as string;
    // último período aquisitivo COMPLETO (12 meses) até hoje
    let ini = adm; let fim = addY(adm, 1); let completos = 0;
    while (fim <= h) { completos++; ini = fim; fim = addY(ini, 1); }
    const aqDe = completos ? addY(adm, completos - 1) : adm, aqAte = completos ? addY(adm, completos) : addY(adm, 1);
    const limite = completos ? addM(aqAte, 11) : ""; // tirar antes disso para não vencer (dobra)
    const tiradas = (ferias as Ferias[]).filter(x => x.funcionario_id === f.id && x.de >= aqAte).reduce((s, x) => s + Math.round((+new Date(x.ate) - +new Date(x.de)) / 86400000) + 1, 0);
    const diasRestam = completos ? Math.max(0, 30 - tiradas) : 0;
    const diasPraVencer = limite ? Math.round((+new Date(limite) - +new Date(h)) / 86400000) : null;
    const bruta = f.salario ? f.salario + f.salario / 3 : null;
    const mesesAno = (() => { const ja = h.slice(0, 4) + "-01-01"; const ini2 = adm > ja ? adm : ja; return Math.max(0, Math.min(12, Math.floor((+new Date(h) - +new Date(ini2)) / (30.44 * 86400000)) + 1)); })();
    const dec = f.salario ? f.salario * mesesAno / 12 : null;
    return { f, completos, aqDe, aqAte, limite, diasRestam, diasPraVencer, bruta, dec, mesesAno, minhas: (ferias as Ferias[]).filter(x => x.funcionario_id === f.id) };
  }).sort((a: any, b: any) => (a.diasPraVencer ?? 9e9) - (b.diasPraVencer ?? 9e9));
  const add = async () => {
    if (!fid || !de || !ate || ate < de) { toast("Escolha o funcionário e o período"); return; }
    try { await criarFerias({ funcionario_id: fid, de, ate }, uid); setDe(""); setAte(""); rec(); toast("Férias registradas"); } catch (e: any) { toast(e.message); }
  };
  return <>
    <div className="card ma-topo"><div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
      <div className="field" style={{ flex: "1 1 200px" }}><label>Registrar férias de</label><select value={fid} onChange={e => setFid(e.target.value)}><option value="">—</option>{funcs.filter((f: Funcionario) => f.status !== "desligado").map((f: Funcionario) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>
      <div className="field"><label>De</label><input type="date" value={de} onChange={e => setDe(e.target.value)} /></div>
      <div className="field"><label>Até</label><input type="date" value={ate} onChange={e => setAte(e.target.value)} /></div>
      <button className="btn primary" onClick={add}>＋ Registrar</button>
    </div></div>
    {!linhas.length ? <div className="empty" style={{ padding: 24 }}>Preencha a data de admissão na ficha dos funcionários para o controle aparecer.</div> :
      <div className="card" style={{ padding: 0, marginTop: 14, overflowX: "auto" }}>
        <table className="ma-tab" style={{ minWidth: 980 }}>
          <thead><tr><th>Funcionário</th><th>Admissão</th><th>Período aquisitivo vencido</th><th className="n">Dias a tirar</th><th>Tirar até (senão dobra)</th><th className="n">Férias + ⅓ (bruto)</th><th className="n">13º proporcional {h.slice(0, 4)}</th><th>Férias registradas</th></tr></thead>
          <tbody>{linhas.map((x: any) => {
            const alerta = x.diasPraVencer != null && x.diasRestam > 0 && x.diasPraVencer <= 90;
            return <tr key={x.f.id} style={alerta ? { background: "rgba(214,60,60,.08)" } : undefined}>
              <td><b>{x.f.nome}</b>{x.f.salario == null ? <div className="hint">sem salário na ficha — valores não calculam</div> : null}</td>
              <td>{br(x.f.admissao)}</td>
              <td>{x.completos ? br(x.aqDe) + " a " + br(x.aqAte) : "ainda no 1º ano"}</td>
              <td className="n">{x.completos ? <b style={alerta ? { color: "var(--danger)" } : undefined}>{x.diasRestam}</b> : "—"}</td>
              <td>{x.completos && x.diasRestam > 0 ? <b style={alerta ? { color: "var(--danger)" } : undefined}>{br(x.limite)}{alerta ? " ⚠ " + x.diasPraVencer + " dias" : ""}</b> : "—"}</td>
              <td className="n">{x.bruta != null ? fmtMoeda(x.bruta) : "—"}</td>
              <td className="n">{x.dec != null ? fmtMoeda(x.dec) + " (" + x.mesesAno + "/12)" : "—"}</td>
              <td>{x.minhas.length ? x.minhas.map((v: Ferias) => <span key={v.id} className="pill" style={{ marginRight: 6 }}>{br(v.de)}–{br(v.ate)} <a style={{ cursor: "pointer" }} onClick={async () => { if (confirm("Apagar este registro de férias?")) { await apagarFerias(v.id); rec(); } }}>✕</a></span>) : "—"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    <p className="hint" style={{ marginTop: 10 }}>Regra simplificada: a cada 12 meses de casa vencem 30 dias de férias, que precisam ser tiradas em até 11 meses (antes de dobrar). Faltas injustificadas em excesso podem reduzir o direito — confirme com o contador. 13º proporcional = salário × meses trabalhados no ano ÷ 12.</p>
  </>;
}

// ── 🎂 Aniversariantes ───────────────────────────────────────────────────────
// Lê rh_funcionarios.nascimento (o mesmo campo da ficha do funcionário). Datas são
// comparadas como texto "AAAA-MM-DD" para não escorregar de dia por fuso horário.
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** data de nascimento que não faz sentido (futuro, ou idade fora do possível para um funcionário) */
function nascimentoSuspeito(nasc: string, hojeIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc)) return "data incompleta";
  if (nasc >= hojeIso) return "está no futuro";
  const anos = +hojeIso.slice(0, 4) - +nasc.slice(0, 4);
  if (anos < 14) return "idade de " + anos + " ano(s)";
  if (anos > 90) return "idade de " + anos + " anos";
  return "";
}
function Aniversariantes({ funcs, mes, mesInput }: { funcs: Funcionario[] | null; mes: string; mesInput: any }) {
  const h = hoje(), mesHoje = h.slice(5, 7), diaHoje = h.slice(8, 10);
  const ativos = (funcs || []).filter(f => f.status !== "desligado");
  const comData = ativos.filter(f => !!f.nascimento);
  const suspeitos = comData.map(f => ({ f, porque: nascimentoSuspeito(String(f.nascimento), h) })).filter(x => !!x.porque);
  const validos = comData.filter(f => !nascimentoSuspeito(String(f.nascimento), h));
  const semData = ativos.length - comData.length;

  const idadeQueFaz = (nasc: string, ano: number) => ano - +nasc.slice(0, 4);
  const doDia = validos.filter(f => String(f.nascimento).slice(5, 7) === mesHoje && String(f.nascimento).slice(8, 10) === diaHoje);
  const mesNum = mes.slice(5, 7), anoMes = +mes.slice(0, 4);
  const doMes = validos.filter(f => String(f.nascimento).slice(5, 7) === mesNum)
    .sort((a, b) => String(a.nascimento).slice(8, 10).localeCompare(String(b.nascimento).slice(8, 10)) || a.nome.localeCompare(b.nome));
  const ehMesDeHoje = mesNum === mesHoje && anoMes === +h.slice(0, 4);

  const linha = (f: Funcionario, destaque: boolean) => {
    const dia = String(f.nascimento).slice(8, 10);
    const passou = ehMesDeHoje && dia < diaHoje;
    const eHoje = ehMesDeHoje && dia === diaHoje;
    return <tr key={f.id} style={eHoje ? { background: "#E0F5E9" } : passou ? { opacity: .55 } : undefined}>
      <td style={{ whiteSpace: "nowrap", fontWeight: 700 }}>{dia}/{mesNum}{eHoje ? " 🎂" : ""}</td>
      <td><b>{f.nome}</b>{destaque && eHoje ? <span style={{ color: "var(--st-concluida)", fontWeight: 700 }}> · é hoje</span> : null}</td>
      <td>{idadeQueFaz(String(f.nascimento), anoMes)} anos</td>
      <td>{f.cargo || "—"}</td>
      <td>{f.setor || "—"}</td>
      <td style={{ whiteSpace: "nowrap" }}>{f.telefone || "—"}</td>
    </tr>;
  };

  return <>
    <div className="sec-label">Hoje · {+diaHoje} de {MESES[+mesHoje - 1]}</div>
    <div className="card" style={{ padding: "12px 14px", marginBottom: 14, background: doDia.length ? "#E0F5E9" : undefined, border: doDia.length ? "1.5px solid var(--st-concluida)" : undefined }}>
      {doDia.length
        ? <><b style={{ fontSize: 15 }}>🎂 {doDia.length === 1 ? "Hoje é aniversário de" : "Hoje são aniversários de"}:</b>
            <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>{doDia.map(f =>
              <div key={f.id}><b style={{ fontSize: 14.5 }}>{f.nome}</b> — {idadeQueFaz(String(f.nascimento), +h.slice(0, 4))} anos
                {f.cargo ? <span className="hint" style={{ margin: 0 }}> · {f.cargo}</span> : null}
                {f.telefone ? <span className="hint" style={{ margin: 0 }}> · {f.telefone}</span> : null}</div>)}</div></>
        : <span>Ninguém faz aniversário hoje.</span>}
    </div>

    <div className="sec-label">Aniversariantes do mês</div>
    <div className="card" style={{ padding: "8px 14px", overflowX: "auto" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", margin: "4px 0 8px" }}>
        {mesInput}
        <b style={{ fontSize: 14.5, paddingBottom: 6 }}>{doMes.length} em {MESES[+mesNum - 1]}</b>
      </div>
      {doMes.length
        ? <table className="ng-tab">
            <thead><tr><th>Dia</th><th>Nome</th><th>Faz</th><th>Cargo</th><th>Setor</th><th>Telefone</th></tr></thead>
            <tbody>{doMes.map(f => linha(f, true))}</tbody>
          </table>
        : <div className="empty" style={{ margin: "6px 0" }}>Ninguém com aniversário em {MESES[+mesNum - 1]}{semData ? " — entre os que têm a data preenchida." : "."}</div>}
    </div>

    {(semData > 0 || suspeitos.length > 0) && <>
      <div className="sec-label">Para a lista ficar completa</div>
      <div className="card" style={{ padding: "12px 14px", background: "#FFF8E8", border: "1.5px solid #F0D9A8" }}>
        {semData > 0 && <div style={{ marginBottom: suspeitos.length ? 10 : 0 }}>
          <b style={{ fontSize: 14.5 }}>{semData} de {ativos.length} funcionário(s) estão sem data de nascimento.</b>
          <div className="hint" style={{ marginTop: 4 }}>A data vem da ficha de cada um, em <b>RH · Funcionários</b> → abrir a ficha → <b>Data de nascimento</b>. Enquanto não for preenchida, a pessoa não aparece nesta lista. Quem entra pelo link de admissão já preenche sozinho.</div>
        </div>}
        {suspeitos.length > 0 && <div>
          <b style={{ fontSize: 14.5, color: "#8a5d00" }}>{suspeitos.length} data(s) que parecem erradas:</b>
          <div className="hint" style={{ marginTop: 4 }}>{suspeitos.map(x => <div key={x.f.id}>• <b>{x.f.nome}</b> — {br(String(x.f.nascimento))} ({x.porque}). Costuma ser a data de admissão digitada no lugar da de nascimento.</div>)}</div>
          <div className="hint" style={{ marginTop: 4 }}>Essas ficam de fora da contagem até serem corrigidas na ficha.</div>
        </div>}
      </div>
    </>}
  </>;
}
