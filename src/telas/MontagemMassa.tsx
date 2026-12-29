// 📦 Agendamento em massa da montagem (por enquanto só a gestão — montagem_cfg.mt_whats_uids)
// 1) escolhe as O.S. da fila (tipo, classe, região) — em cartões, agrupadas por bairro
// 2) escolhe os montadores — em cartões  3) período  4) o 360 distribui respeitando a classe que cada um
// monta, a capacidade do dia, os dias de trabalho e os bloqueios, juntando no mesmo montador/dia quem é do
// mesmo bairro  5) a prévia aparece como um quadro montador × dia  6) agenda e manda o WhatsApp de 10 em 10.
// Cada O.S. entra no mesmo fluxo do agendamento individual: data reservada → cliente confirma → vai para o montador.
// Sem <label>/<input type=checkbox>: o estilo global de formulário esticava os checkboxes e espremia o texto.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../estado";
import { A, agendarComConfirma } from "../lib/acoes";
import { fmtMoeda } from "../lib/regras";
import { FichaOS } from "./MontagemAgendar";
import { Fabrica } from "../comp/Fabrica";
import { useFiltrosOS, FiltrosOS, ListaPorBairro, ConfirmarAgendamentos, horarios, periodo, atendeRegiao, zonasTxt, Nivel, nivelOk, NIVEL, gravarTempos, type AjusteAgenda } from "../comp/OSFiltros";

const hojeIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const soma = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = (s: string) => s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "";
const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const COR: Record<string, string> = { projetado: "#7c3aed", pronta: "#059669", misto: "#2F86CC" };
const CLS: Record<string, string> = { projetado: "Projetado", pronta: "Linha pronta", misto: "Misto" };
const AZUL = "#2F86CC";
const iniciais = (n: string) => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase();
const pn = (n: string) => String(n || "").split(" ")[0];

function Check({ on }: { on: boolean }) {
  return <span style={{ width: 20, height: 20, borderRadius: 999, flex: "0 0 20px", display: "inline-flex", alignItems: "center", justifyContent: "center",
    border: "2px solid " + (on ? AZUL : "#BFE0CE"), background: on ? AZUL : "#fff", color: "#fff", fontSize: 12, fontWeight: 900 }}>{on ? "✓" : ""}</span>;
}
function Chip({ on, onClick, children, cor }: any) {
  return <button type="button" onClick={onClick} style={{ padding: "6px 12px", borderRadius: 999, cursor: "pointer", fontWeight: 700, fontSize: 13,
    border: "1.5px solid " + (on ? (cor || AZUL) : "var(--line)"), background: on ? (cor || AZUL) : "#fff", color: on ? "#fff" : (cor || "var(--ink)") }}>{children}</button>;
}
function Passo({ n, t, sub, ok }: any) {
  return <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
    <span style={{ width: 30, height: 30, borderRadius: 999, background: ok ? "#16a34a" : AZUL, color: "#fff", fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{ok ? "✓" : n}</span>
    <div><div style={{ fontWeight: 900, fontSize: 16 }}>{t}</div>{sub && <div className="hint" style={{ fontSize: 12.5 }}>{sub}</div>}</div>
  </div>;
}

export function MtMassa() {
  const { toast } = useApp() as any;
  const [pode, setPode] = useState<boolean | null>(null);
  // filtros e fila: os mesmos da Agenda dos montadores (tipo, linha, cidade, bairro, duração, ordem, busca)
  const f = useFiltrosOS({ tipoIni: "normal", maxHoras: 10, toast });
  const classe = f.classe;
  const fila = f.fila ? f.fila.filter((x: any) => Number(x.horas) <= 10) : null;
  const [sel, setSel] = useState<number[]>([]);
  const [ficha, setFicha] = useState<number | null>(null);
  const [conferir, setConferir] = useState<null | true>(null);
  const [monts, setMonts] = useState<any[]>([]);
  const [mSel, setMSel] = useState<string[]>([]);
  const [qm, setQm] = useState("");
  const [tipoM, setTipoM] = useState<"" | "pronta" | "projetado" | "ambos">("");   // que tipo de montador mostrar
  const [de, setDe] = useState(soma(hojeIso(), 1));
  const [ate, setAte] = useState(soma(hojeIso(), 6));
  const [hora, setHora] = useState("08:00");
  const [previa, setPrevia] = useState<any[] | null>(null);
  const [indo, setIndo] = useState("");
  const [feitos, setFeitos] = useState<Record<number, string>>({});
  // por O.S. da prévia: dias de espera, outras O.S. da mesma venda e o valor sugerido (regra dos 35%)
  const [info, setInfo] = useState<Record<string, any>>({});
  const [valNovo, setValNovo] = useState<Record<number, number>>({});   // valor já reajustado nesta tela
  const [aprovar, setAprovar] = useState<number[]>([]);                  // linhas marcadas para aplicar o sugerido
  const [soBaixo, setSoBaixo] = useState(false);
  const [fixar, setFixar] = useState<number[]>([]);                     // linhas marcadas para fixar R$ 49 (valor da assistência)
  const [verif, setVerif] = useState<any | null>(null);                 // conferência depois do envio                         // só as que pagam menos de R$ 45
  const [vista, setVista] = useState<"lista" | "quadro">("lista");
  const parar = useRef(false);

  useEffect(() => { A.mtPodeWhats().then(v => setPode(!!v)).catch(() => setPode(false)); }, []);
  useEffect(() => { setPrevia(null); }, [f.tipo, f.classe, f.cidade, f.bairro]);
  useEffect(() => { A.mtMontadores(undefined, undefined, classe).then(l => { setMonts((l || []).filter((m: any) => !/\(assist|estofador/i.test(m.nome))); setMSel([]); }).catch(() => setMonts([])); }, [classe]);

  const horasSel = (fila || []).filter(o => sel.includes(o.id)).reduce((s, o) => s + Number(o.horas || 0), 0);
  // quantas das O.S. marcadas cada montador atende (região dele ou próxima) — quem atende mais vem primeiro
  const [soRegiao, setSoRegiao] = useState(true);
  const osSel = (fila || []).filter(o => sel.includes(o.id));
  const atende = (m: any) => osSel.filter(o => (atendeRegiao(m, { cidade: o.cidade, bairro: o.bairro }) ?? 2) > 0 && (!m.monta || m.monta === "ambos" || !o.classe || o.classe === "misto" || m.monta === o.classe)).length;
  const montsVis = monts.filter(m => (!qm.trim() || m.nome.toLowerCase().includes(qm.trim().toLowerCase())) && (!tipoM || (m.monta || "ambos") === tipoM)
      && (!soRegiao || !osSel.length || atende(m) > 0))
    .sort((a, b) => osSel.length ? atende(b) - atende(a) || a.nome.localeCompare(b.nome) : 0);
  const nTipo = (t: string) => monts.filter(m => (m.monta || "ambos") === t).length;
  const diasPeriodo = Math.max(0, Math.round((+new Date(ate) - +new Date(de)) / 864e5) + 1);
  const capSel = monts.filter(m => mSel.includes(m.id)).reduce((s, m) => s + Number(m.horasDia || 10), 0) * diasPeriodo;

  const toggle = (id: number) => setSel(s => s.includes(id) ? s.filter(y => y !== id) : [...s, id]);
  const toggleBairro = (l: any[]) => { const ids = l.map(o => o.id); const todos = ids.every(i => sel.includes(i));
    setSel(s => todos ? s.filter(i => !ids.includes(i)) : [...new Set([...s, ...ids])]); };

  const distribuir = async () => {
    if (!sel.length) { toast("Selecione as O.S."); return; }
    if (!mSel.length) { toast("Selecione os montadores"); return; }
    setIndo("🧮 Montando a prévia… nada é agendado agora"); setFeitos({});
    const dig = (x: any) => String(x || "").replace(/\D/g, "");
    const docs = new Set((fila || []).filter(o => sel.includes(o.id)).map(o => dig(o.doc)).filter(d => d.length === 11 || d.length === 14));
    const irmas = (fila || []).filter(o => !sel.includes(o.id) && docs.has(dig(o.doc))).map(o => o.id);
    if (irmas.length) toast(`🔗 ${irmas.length} O.S. do mesmo cliente entraram junto (mesmo montador, mesmo dia)`);
    const selT = [...sel, ...irmas];
    try { setPrevia(((await A.mtDistribuir(selT, mSel, de, ate, hora)) || []).map((x: any) => ({ ...x, hora0: x.hora }))); setValNovo({}); setAprovar([]); setFixar([]); setTimeout(() => document.getElementById("mt-massa-previa")?.scrollIntoView({ behavior: "smooth" }), 100); }
    catch (e: any) { toast(e.message); } finally { setIndo(""); }
  };

  // o que os montadores já têm no período (360 + calendário do Exact): os horários novos não podem bater neles
  const [ocup, setOcup] = useState<Record<string, [string, string][]>>({});
  useEffect(() => {
    if (!previa?.length) return;
    const nm = (s: any) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const hm = (iso: any) => { const d = new Date(iso); return isNaN(+d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }); };
    const mais = (h: string, horas: number) => { const [a, b] = h.split(":").map(Number); const t = Math.min(a * 60 + b + Math.round(horas * 60), 23 * 60 + 59); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };
    const minhas = new Set(previa.map(x => x.os));
    Promise.all([A.mtAgenda(de, ate, null).catch(() => []), A.mtCalendario(de, ate, null).catch(() => [])]).then(([ag, cal]: any) => {
      const r: Record<string, [string, string][]> = {}; const vistos = new Set<string>();
      const add = (nome: string, dia: string, a: string, b: string, os: any) => { const k = nm(nome) + "|" + dia; if (os && vistos.has(k + os)) return; vistos.add(k + os); if (a && b) (r[k] = r[k] || []).push([a, b]); };
      (ag || []).forEach((x: any) => { if (minhas.has(x.os)) return; (x.dias || []).forEach((d: string, i: number) => { const h0 = i ? "08:00" : hm(x.inicio); if (h0) add(x.montadorNome, d, h0, mais(h0, Math.min(Math.max(Number(x.horas || 0) - 10 * i, 0.5), 10)), x.os); }); });
      (cal || []).forEach((e: any) => { if (minhas.has(e.os)) return; for (let d = e.de; d && d <= e.ate; d = soma(d, 1)) add(e.montadorNome, d, d === e.de ? hm(e.inicio) : "00:00", d === e.ate ? hm(e.fim) : "23:59", e.os); });
      setOcup(r);
    });
  }, [previa, de, ate]);
  // horários: em cada montador+dia, um cliente depois do outro a partir do 1º horário sugerido (pulando o almoço).
  // Recalcula sozinho quando você troca o montador ou o dia de uma linha.
  const porOS0 = useMemo(() => Object.fromEntries((fila || []).map(o => [o.id, o])), [fila]);
  const ok = useMemo(() => {
    const todas = (previa || []).filter(x => x.ok);
    const pais = new Set(todas.map(x => x.os));
    const l = todas.filter(x => !x.junto || !pais.has(x.junto)).map(x => {
      const j = todas.filter(y => y.junto === x.os);
      return j.length ? { ...x, juntos: j.map(y => y.os), juntosTxt: j.map(y => "O.S. " + (porOS0[y.os]?.externo || y.os)), horas: Number(x.horas || 0) + j.reduce((s, y) => s + Number(y.horas || 0), 0) } : x;
    });
    const g: Record<string, any[]> = {};
    l.forEach(x => { (g[x.montador + "|" + x.dia] = g[x.montador + "|" + x.dia] || []).push(x); });
    const hora: Record<number, string> = {};
    Object.values(g).forEach(grupo => {
      // rota: no mesmo dia, clientes da mesma cidade/bairro um atrás do outro (menos deslocamento)
      grupo.sort((a, b) => String(a.cidade || "").localeCompare(String(b.cidade || "")) || String(a.bairro || "").localeCompare(String(b.bairro || "")) || String(a.hora0 || a.hora).localeCompare(String(b.hora0 || b.hora)));
      const base = grupo.reduce((m, x) => String(x.hora0 || x.hora) < m ? String(x.hora0 || x.hora) : m, "23:59");
      const nomeM = monts.find(m => m.id === grupo[0].montador)?.nome || grupo[0].montador_nome || "";
      const oc = ocup[String(nomeM).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() + "|" + grupo[0].dia] || [];
      horarios(grupo.map(x => Number(x.horas || 0)), oc.length ? "08:00" : base, oc).forEach((h, i) => { hora[grupo[i].os] = h; });
    });
    return l.map(x => ({ ...x, hora: x.horaMan || hora[x.os] || x.hora }));
  }, [previa, ocup, monts, porOS0]);
  const fora = (previa || []).filter(x => !x.ok);
  // dados da fila (valor ao montador, tipo) para a prévia em linha
  const porOS = useMemo(() => Object.fromEntries((fila || []).map(o => [o.id, o])), [fila]);
  const diasPer = useMemo(() => { const l: string[] = []; for (let d = de; d <= ate && l.length < 31; d = soma(d, 1)) l.push(d); return l; }, [de, ate]);
  const montsSel = monts.filter(m => mSel.includes(m.id));
  // pode trocar à mão o montador ou o dia de uma linha antes de executar
  const trocar = (os: number, campo: "montador" | "dia" | "hora", v: string) => setPrevia(p => (p || []).map(x => x.os !== os ? x
    : campo === "hora" ? { ...x, horaMan: v || undefined }
    : campo === "montador" ? { ...x, montador: v, montador_nome: monts.find(m => m.id === v)?.nome || x.montador_nome, hora0: "23:00", horaMan: undefined } : { ...x, dia: v, hora0: "23:00", horaMan: undefined }));
  // tira uma O.S. da prévia (volta para a fila, nada é marcado)
  const tirar = (os: number) => setPrevia(p => (p || []).filter(x => x.os !== os));
  // horas por montador e dia, para avisar quando a troca passa da capacidade
  const carga = useMemo(() => { const c: Record<string, number> = {}; ok.forEach(x => { const k = x.montador + "|" + x.dia; c[k] = (c[k] || 0) + Number(x.horas || 0); }); return c; }, [previa]);
  const capDe = (mid: string) => Number(monts.find(m => m.id === mid)?.horasDia || 10);
  const valorDe = (os: number) => valNovo[os] ?? Number(porOS[os]?.valor || 0);
  const totalPagar = ok.reduce((s, x: any) => s + valorDe(x.os) + (x.juntos || []).reduce((t: number, j: number) => t + valorDe(j), 0), 0);
  const chaveOk = ok.map(x => x.os).sort().join(",");
  useEffect(() => { if (!chaveOk) return; A.mtMassaInfo(chaveOk.split(",").map(Number)).then(r => setInfo(r || {})).catch(() => setInfo({})); }, [chaveOk]);
  const sugDe = (os: number) => { const v = info[os]?.valor; if (!v || v.sugerido == null || valNovo[os] != null) return null;
    return Number(v.sugerido) > Number(v.atual || 0) + 0.5 ? Number(v.sugerido) : null; };
  const comSug = ok.filter(x => sugDe(x.os) != null).map(x => x.os);
  const BAIXO = 45;
  const FIXO = 49;   // valor mínimo combinado (o da assistência)
  // pode fixar R$ 49: está abaixo de 49 e o sugerido não chega a 49 (ou não tem sugerido)
  const podeFixar = (os: number) => { const v = info[os]?.valor; if (!v || !(v.produtos || []).length) return false;
    const s = sugDe(os); return valorDe(os) < FIXO - 0.005 && (s == null || s < FIXO); };
  const comFixar = ok.filter(x => podeFixar(x.os)).map(x => x.os);
  const aplicarFixo = async (lista: number[]) => {
    const l = lista.filter(podeFixar);
    if (!l.length) { toast("Nenhuma linha marcada para fixar R$ " + FIXO); return; }
    if (!confirm(`Fixar R$ ${FIXO},00 para o montador em ${l.length} O.S.?\nO valor é dividido entre os produtos de cada O.S. e vai para o Exact.`)) return;
    let n = 0; const erros: string[] = [];
    for (const os of l) {
      setIndo(`📌 Fixando R$ ${FIXO}… ${n + 1}/${l.length}`);
      const prods = (info[os].valor.produtos || []) as { frp: number; valor: number }[];
      const tot = prods.reduce((s, p) => s + Number(p.valor || 0), 0);
      let resto = FIXO;
      const itens = prods.map((p, i) => { const v = i === prods.length - 1 ? Math.round(resto * 100) / 100
          : Math.round((tot > 0 ? FIXO * Number(p.valor || 0) / tot : FIXO / prods.length) * 100) / 100; resto -= v;
        return { frp: p.frp, valor: v, conta: `valor fixo de R$ ${FIXO} por O.S. (valor da assistência), dividido entre os produtos` }; });
      try { await A.mtValorRecalcular(os, itens, `Valor fixo R$ ${FIXO} na distribuição em massa — O.S. abaixo do mínimo`); setValNovo(v => ({ ...v, [os]: FIXO })); n++; }
      catch (e: any) { erros.push((porOS[os]?.externo || os) + ": " + e.message); }
    }
    setIndo(""); setFixar([]);
    toast(`📌 ${n} O.S. com R$ ${FIXO}` + (erros.length ? ` · ${erros.length} com erro: ${erros[0]}` : ""));
  };
  const nBaixo = ok.filter(x => valorDe(x.os) < BAIXO).length;
  const aplicarSug = async (lista: number[]) => {
    const l = lista.filter(os => sugDe(os) != null);
    if (!l.length) { toast("Nenhuma linha com valor sugerido marcada"); return; }
    const tot = l.reduce((s, os) => s + (sugDe(os) || 0), 0);
    if (!confirm(`Aplicar o valor sugerido em ${l.length} O.S.?\nTotal passa a ${fmtMoeda(tot)} (regra: 35% de desconto aceitável sobre o preço cheio).\nVai para o Exact.`)) return;
    let feitosN = 0; const erros: string[] = [];
    for (const os of l) {
      setIndo(`💰 Reajustando valores… ${feitosN + 1}/${l.length}`);
      try { await A.mtValorRecalcular(os, info[os].valor.itens, "Recálculo na distribuição em massa: venda com desconto fora do padrão — 35% de desconto aceitável");
        setValNovo(v => ({ ...v, [os]: Number(info[os].valor.sugerido) })); feitosN++; }
      catch (e: any) { erros.push((porOS[os]?.externo || os) + ": " + e.message); }
    }
    setIndo(""); setAprovar([]);
    toast(`💰 ${feitosN} valor(es) reajustado(s)` + (erros.length ? ` · ${erros.length} com erro: ${erros[0]}` : ""));
  };
  // quadro: linhas = montador, colunas = dias do período
  const quadro = useMemo(() => {
    const dias: string[] = []; for (let d = de; d <= ate && dias.length < 31; d = soma(d, 1)) dias.push(d);
    const g: Record<string, { nome: string; cap: number; cel: Record<string, any[]> }> = {};
    ok.forEach(x => {
      const m = (g[x.montador] = g[x.montador] || { nome: x.montador_nome, cap: Number(monts.find(y => y.id === x.montador)?.horasDia || 10), cel: {} });
      (m.cel[x.dia] = m.cel[x.dia] || []).push(x);
    });
    const usados = dias.filter(d => Object.values(g).some(m => m.cel[d]));
    return { dias: usados, linhas: Object.entries(g).sort((a, b) => a[1].nome.localeCompare(b[1].nome)) };
  }, [previa, monts, de, ate]);

  const executar = async (whats: boolean, ajuste?: AjusteAgenda) => {
    setConferir(null);
    if (!ok.length) return;
    const res: Record<number, string> = {};
    const errosT: string[] = [];
    setIndo("gravando os tempos ajustados…");
    await gravarTempos(ajuste, errosT);
    if (errosT.length) toast(errosT[0]);
    parar.current = false;
    for (let i = 0; i < ok.length; i++) {
      const x = ok[i];
      if (feitos[x.os] === "ok" || String(feitos[x.os] || "").startsWith("reservado")) { res[x.os] = feitos[x.os]; continue; }
      if (parar.current) { setIndo(""); toast("Envio pausado — " + Object.values(res).filter(v => v === "ok").length + " feitos. Clique em confirmar de novo para continuar de onde parou."); return; }
      setIndo(`${i + 1} de ${ok.length} — ${x.cliente}`);
      try {
        const hr = ajuste?.[x.os]?.hora || x.hora;
        if (whats) {
          // um por vez: reserva a data na agenda, manda a mensagem e ESPERA a Kommo confirmar antes de ir para o próximo
          if (x.juntos?.length) { if (!await agendarComConfirma(() => A.mtAgendarWhatsVarias(x.os, x.juntos, x.montador, [x.dia], hr, "Agendamento em massa (mesmo cliente)"), () => A.mtAgendarWhatsVariasForcar(x.os, x.juntos, x.montador, [x.dia], hr, "Agendamento em massa (mesmo cliente) — confirmado mesmo assim"))) throw new Error("não agendado (você não confirmou)"); }
          else if (x.excecao) await A.mtAgendarWhatsForcar(x.os, x.montador, [x.dia], hr, "Agendamento em massa — linha pronta com o montador do projetado do mesmo cliente");
          else if (!await agendarComConfirma(() => A.mtAgendarWhats(x.os, x.montador, [x.dia], hr, "Agendamento em massa"), () => A.mtAgendarWhatsForcar(x.os, x.montador, [x.dia], hr, "Agendamento em massa — confirmado mesmo assim"))) throw new Error("não agendado (você não confirmou)");
          res[x.os] = "enviando"; setFeitos({ ...res });
          let st = "enviando", erro = "";
          for (let t = 0; t < 20 && st === "enviando"; t++) {
            await new Promise(r => setTimeout(r, 1500));
            const sit: any = await A.mtWhatsSituacao(x.os).catch(() => null);
            st = sit?.kommo || "enviando"; erro = sit?.kommo_erro || "";
          }
          res[x.os] = st === "enviado" ? "ok" : st === "falhou" ? "WhatsApp não saiu: " + (erro || "falhou") : "reservado — a Kommo ainda não confirmou o envio (confira na fila)";
        } else {
          if (x.juntos?.length) { if (!await agendarComConfirma(() => A.mtAgendarVarias(x.os, x.juntos, x.montador, [x.dia], hr, false, "telefone", "Agendamento em massa (mesmo cliente)"), () => A.mtAgendarVariasForcar(x.os, x.juntos, x.montador, [x.dia], hr, false, "telefone", "Agendamento em massa (mesmo cliente) — confirmado mesmo assim"))) throw new Error("não agendado (você não confirmou)"); }
          else if (x.excecao) await A.mtAgendarForcar(x.os, x.montador, [x.dia], hr, false, "telefone", "Agendamento em massa — linha pronta com o montador do projetado do mesmo cliente");
          else if (!await agendarComConfirma(() => A.mtAgendar(x.os, x.montador, [x.dia], hr, false, "telefone", "Agendamento em massa"), () => A.mtAgendarForcar(x.os, x.montador, [x.dia], hr, false, "telefone", "Agendamento em massa — confirmado mesmo assim"))) throw new Error("não agendado (você não confirmou)");
          res[x.os] = "ok";
        }
      } catch (e: any) { res[x.os] = e.message || "erro"; }
      setFeitos({ ...res });
      await new Promise(r => setTimeout(r, whats ? 1200 : 300));   // respiro entre um cliente e outro
    }
    setIndo("");
    const nOk = Object.values(res).filter(v => v === "ok").length;
    toast(`${nOk} de ${ok.length} ${whats ? "reservadas e enviadas pelo WhatsApp" : "agendadas"} — conferindo…`);
    setTimeout(() => verificar(Object.keys(res).map(Number)), 8000);
  };

  // depois do envio: confere cliente por cliente (Kommo e Exact). O que não saiu volta para a fila — a data não fica presa.
  const verificar = async (oss?: number[]) => {
    const l = oss && oss.length ? oss : Object.keys(feitos).map(Number);
    if (!l.length) { toast("Nada enviado ainda nesta tela"); return; }
    try {
      const r = await A.mtMassaVerificar(l);
      const linhas = (r?.linhas || []) as any[];
      const sit: Record<number, string> = {};
      linhas.forEach(x => {
        sit[x.os] = x.etapa === "a_agendar" ? (x.kommo === "falhou" ? "voltou para a fila — WhatsApp não saiu" + (x.kommoErro ? ": " + x.kommoErro : "") : "na fila — não foi reservado")
          : x.kommo === "enviando" ? "reservado — a Kommo ainda não confirmou o envio (confira na fila)"
          : x.etapa === "agendado" && x.exact === "erro" ? "cliente confirmou, mas o Exact recusou: " + String(x.exactErro || "").slice(0, 120)
          : "ok";
      });
      // sem linha na agenda = nem chegou a reservar (ex.: sem telefone válido) — continua na fila
      l.forEach(os => { if (!sit[os]) sit[os] = feitos[os] && feitos[os] !== "ok" ? "na fila — " + feitos[os] : "na fila"; });
      setFeitos(f => ({ ...f, ...sit }));
      const nOk = Object.values(sit).filter(v => v === "ok").length;
      setVerif({ em: new Date(), total: l.length, ok: nOk, voltaram: Number(r?.voltaram || 0),
        problemas: l.filter(os => sit[os] !== "ok").map(os => ({ os, cliente: ok.find(x => x.os === os)?.cliente || "O.S. " + os, msg: sit[os], exact: /Exact recusou/.test(sit[os]) })) });
    } catch (e: any) { toast(e.message); }
  };

  if (pode === null) return <section className="view active"><div className="empty">Carregando…</div></section>;
  if (!pode) return <section className="view active"><div className="empty">O agendamento em massa está liberado só para a gestão por enquanto.</div></section>;

  const card: any = { background: "#fff", border: "1px solid var(--line)", borderRadius: 14, padding: 16, marginBottom: 14 };
  return <section className="view active">
    <div className="view-head"><div><h2>📦 Agendamento em massa</h2>
      <p>Marque as O.S. e os montadores; o 360 distribui respeitando a linha que cada um monta e a capacidade do dia, juntando o mesmo bairro no mesmo montador e dia.
        Com WhatsApp, a data fica <b>reservada</b> e só vai para o montador quando o cliente confirmar.</p></div></div>

    {/* barra de resumo, sempre visível */}
    <div style={{ position: "sticky", top: "var(--topo, 0px)", zIndex: 5, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", background: "#0D2A1D", color: "#fff", borderRadius: 14, padding: "10px 14px", marginBottom: 14 }}>
      <span>🧾 <b>{sel.length}</b> O.S. · <b>{horasSel}</b> h</span>
      <span style={{ opacity: .5 }}>|</span>
      <span>🔧 <b>{mSel.length}</b> montador(es) · capacidade <b>{capSel}</b> h em {diasPeriodo} dia(s)</span>
      {sel.length > 0 && mSel.length > 0 && <span style={{ fontWeight: 800, color: horasSel <= capSel ? "#86efac" : "#fca5a5" }}>{horasSel <= capSel ? "✓ cabe no período" : "⚠️ mais horas que capacidade — algumas ficarão sem lugar"}</span>}
      <span style={{ flex: 1 }} />
      <button className="btn" disabled={!!indo || !sel.length || !mSel.length} onClick={distribuir}
        style={{ background: AZUL, borderColor: AZUL, color: "#fff", fontWeight: 800 }}>{indo && !previa ? indo : "🧮 Sugerir distribuição"}</button>
    </div>

    {/* 1 · O.S. */}
    <div style={card}>
      <Passo n={1} ok={sel.length > 0} t="Escolha as O.S." sub="Só O.S. de até 10 h (mais que isso, agende pela ficha)." />
      <FiltrosOS f={f} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <span className="hint"><b>Bolinha</b> marca · <b>nome do cliente</b> abre a O.S. · bolinha do bairro marca o bairro todo</span>
        <span style={{ flex: 1 }} />
        {f.lista.length > 0 && <button className="btn sm" onClick={() => { const ids = f.lista.map((x: any) => x.id); const todos = ids.every((i: number) => sel.includes(i)); setSel(todos ? sel.filter(i => !ids.includes(i)) : [...new Set([...sel, ...ids])]); }}>
          {f.lista.every((x: any) => sel.includes(x.id)) ? "Desmarcar as da lista" : `Marcar as da lista (${f.lista.length})`}</button>}
      </div>
      {f.carregando ? <div className="hint">Carregando a fila…</div>
        : !f.lista.length ? <div className="empty">Nenhuma O.S. com esse filtro.</div>
        : <ListaPorBairro lista={f.lista} sel={sel} onToggle={(o: any) => toggle(o.id)} onBairro={toggleBairro} onAbrir={(o: any) => setFicha(o.id)} />}
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)", gap: 14 }}>
      {/* 2 · montadores */}
      <div style={card}>
        <Passo n={2} ok={mSel.length > 0} t="Escolha os montadores" sub={classe ? "Só quem monta " + (CLS[classe] || classe).toLowerCase() : "A distribuição respeita o que cada um monta"} />
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <input placeholder="buscar montador" value={qm} onChange={e => setQm(e.target.value)} style={{ maxWidth: 240 }} />
          <button className="btn sm" onClick={() => { const ids = montsVis.map(m => m.id); const todos = ids.every(i => mSel.includes(i)); setMSel(todos ? mSel.filter(i => !ids.includes(i)) : [...new Set([...mSel, ...ids])]); }}>
            {montsVis.length && montsVis.every(m => mSel.includes(m.id)) ? "Desmarcar estes" : `Marcar estes (${montsVis.length})`}</button>
          {mSel.length > 0 && <button className="btn ghost sm" onClick={() => setMSel([])}>limpar ({mSel.length})</button>}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          <Chip on={!tipoM} onClick={() => setTipoM("")}>Todos os tipos</Chip>
          <Chip on={tipoM === "pronta"} cor={COR.pronta} onClick={() => setTipoM("pronta")}>📦 Só linha pronta ({nTipo("pronta")})</Chip>
          <Chip on={tipoM === "projetado"} cor={COR.projetado} onClick={() => setTipoM("projetado")}>🪵 Só projetado ({nTipo("projetado")})</Chip>
          <Chip on={tipoM === "ambos"} cor={COR.misto} onClick={() => setTipoM("ambos")}>🔁 Os dois — coringas ({nTipo("ambos")})</Chip>
          {sel.length > 0 && <Chip on={soRegiao} onClick={() => setSoRegiao(v => !v)}>📍 Só quem faz a região das O.S. marcadas</Chip>}
        </div>
        <div className="hint" style={{ marginBottom: 8 }}>Linha pronta vai primeiro para quem monta <b>só linha pronta</b>; os coringas (os dois) só pegam linha pronta quando não sobra outro — assim ficam livres para projeto.</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8, maxHeight: 360, overflowY: "auto", paddingRight: 4 }}>
          {montsVis.map(m => { const on = mSel.includes(m.id);
            return <button type="button" key={m.id} onClick={() => setMSel(s => on ? s.filter(y => y !== m.id) : [...s, m.id])}
              style={{ display: "flex", gap: 8, alignItems: "center", textAlign: "left", cursor: "pointer", padding: 8, borderRadius: 10, background: on ? "#E4F1FD" : "#fff", border: "1.5px solid " + (on ? AZUL : "var(--line)") }}>
              <span style={{ width: 34, height: 34, flex: "0 0 34px", borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 13,
                background: on ? AZUL : "#DFF1E7", color: on ? "#fff" : "#486356" }}>{on ? "✓" : iniciais(m.nome)}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "flex", gap: 4, alignItems: "center", fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.nome} <Nivel n={m.senioridade} curto /></span>
                <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-faint)" }}>{m.horasDia} h/dia · {m.monta === "projetado" ? "🪵 projetado" : m.monta === "pronta" ? "📦 linha pronta" : "os dois"}</span>
                {osSel.length > 0 && <span style={{ display: "block", fontSize: 11.5, fontWeight: 800, color: atende(m) ? "#1F5E3F" : "#b45309" }}>{atende(m) ? `faz ${atende(m)} de ${osSel.length} marcadas` : "fora da região das marcadas"}</span>}
                <span style={{ display: "block", fontSize: 11, color: (m.zonas || []).length ? "#155C9C" : "var(--ink-faint)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                  title={(m.zonas || []).join("\n")}>📍 {(m.zonas || []).length ? zonasTxt(m) : "sem região no Exact"}</span>
              </span>
            </button>; })}
        </div>
      </div>

      {/* 3 · período */}
      <div style={card}>
        <Passo n={3} ok t="Período" sub="Dias em que o 360 pode marcar. Ele sugere montador, dia e hora de cada cliente; você confere e ajusta antes de gravar." />
        <div style={{ display: "grid", gap: 10 }}>
          <div><div className="hint">de</div><input type="date" value={de} min={hojeIso()} onChange={e => setDe(e.target.value)} /></div>
          <div><div className="hint">até</div><input type="date" value={ate} min={de} onChange={e => setAte(e.target.value)} /></div>
          <div><div className="hint">começa às</div><input type="time" value={hora} onChange={e => setHora(e.target.value)} /></div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          {[[1, 6, "próx. 6 dias"], [1, 13, "2 semanas"], [7, 13, "semana que vem"]].map(([a, b, t]: any) =>
            <Chip key={t} on={de === soma(hojeIso(), a) && ate === soma(hojeIso(), b)} onClick={() => { setDe(soma(hojeIso(), a)); setAte(soma(hojeIso(), b)); }}>{t}</Chip>)}
        </div>
        <button className="btn" style={{ marginTop: 14, width: "100%", background: AZUL, borderColor: AZUL, color: "#fff", fontWeight: 800, padding: "10px" }}
          disabled={!!indo || !sel.length || !mSel.length} onClick={distribuir}>{indo && !previa ? indo : "🧮 Sugerir distribuição de " + sel.length + " O.S."}</button>
      </div>
    </div>

    {/* 4 · prévia em quadro */}
    {previa && <div id="mt-massa-previa" style={card}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <Passo n={4} t={`Prévia — ${ok.length} distribuídas${fora.length ? ` · ${fora.length} sem lugar` : ""}`} sub="Confira o quadro. Nada foi marcado ainda." />
        <span style={{ flex: 1 }} />
        <button className="btn primary" disabled={!!indo || !ok.length} onClick={() => setConferir(true)} style={{ fontWeight: 800 }}>✔ Conferir e confirmar ({ok.length})</button>
      </div>
      {verif && <div style={{ marginBottom: 10, padding: 10, borderRadius: 10, border: "1px solid " + (verif.problemas.length ? "#fecaca" : "#bbf7d0"), background: verif.problemas.length ? "#fef2f2" : "#f0fdf4" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <b>🔎 Conferência do envio</b>
          <span className="hint">{verif.ok} de {verif.total} certinho{verif.voltaram ? ` · ${verif.voltaram} voltaram para a fila (a mensagem não saiu)` : ""} · conferido às {verif.em.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
          <span style={{ flex: 1 }} /><button className="btn sm ghost" onClick={() => verificar()}>🔄 Conferir de novo</button>
          <button className="btn sm ghost" onClick={() => setVerif(null)}>✕</button></div>
        {verif.problemas.map((p: any) => <div key={p.os} style={{ fontSize: 13, marginTop: 4 }}>• <b style={{ cursor: "pointer", textDecoration: "underline dotted" }} onClick={() => setFicha(p.os)}>{p.cliente}</b> — <span style={{ color: "#b91c1c" }}>{p.msg}</span>
          {p.exact && <button className="btn sm ghost" style={{ marginLeft: 6 }} onClick={async () => { try { await A.mtExactEnviar(p.os); toast("Enviando ao Exact de novo…"); setTimeout(() => verificar(), 8000); } catch (e: any) { toast(e.message); } }}>📤 Mandar de novo ao Exact</button>}</div>)}
      </div>}
      {!indo && !verif && Object.keys(feitos).length > 0 && <div style={{ marginBottom: 10 }}><button className="btn sm" onClick={() => verificar()}>🔎 Conferir se tudo foi enviado certinho</button></div>}
      {indo && <div className="aviso-anexo" style={{ marginBottom: 8, display: "flex", gap: 10, alignItems: "center" }}>⏳ {indo}
        <span style={{ flex: 1 }} /><button className="btn sm" onClick={() => { parar.current = true; }}>⏸ Pausar o envio</button></div>}
      {ok.length > 0 && <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <Chip on={vista === "lista"} onClick={() => setVista("lista")}>☰ Lista — cliente → montador</Chip>
        <Chip on={vista === "quadro"} onClick={() => setVista("quadro")}>▦ Quadro por dia</Chip>
        <span className="hint" style={{ marginLeft: 8 }}>Total a pagar aos montadores: <b>{fmtMoeda(totalPagar)}</b></span>
        {nBaixo > 0 && <Chip on={soBaixo} onClick={() => setSoBaixo(v => !v)}>🔴 Abaixo de R$ {BAIXO} ({nBaixo})</Chip>}
        {comSug.length > 0 && <>
          <button className="btn sm ghost" disabled={!!indo} onClick={() => setAprovar(a => a.length === comSug.length ? [] : comSug)}>{aprovar.length === comSug.length ? "Desmarcar" : "Marcar"} todos os sugeridos ({comSug.length})</button>
          <button className="btn sm" disabled={!!indo || !aprovar.length} onClick={() => aplicarSug(aprovar)}>💰 Aplicar valor sugerido {aprovar.length ? "(" + aprovar.length + ")" : ""}</button></>}
        {comFixar.length > 0 && <>
          <button className="btn sm ghost" disabled={!!indo} onClick={() => setFixar(a => a.length === comFixar.length ? [] : comFixar)}>{fixar.length === comFixar.length ? "Desmarcar" : "Marcar"} todos abaixo de R$ {FIXO} ({comFixar.length})</button>
          <button className="btn sm" disabled={!!indo || !fixar.length} onClick={() => aplicarFixo(fixar)}>📌 Fixar R$ {FIXO} {fixar.length ? "(" + fixar.length + ")" : ""}</button></>}
      </div>}
      {ok.length > 0 && vista === "lista" && <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr style={{ textAlign: "left", color: "var(--ink-faint)", fontSize: 12 }}>
            <th style={{ padding: "6px 8px" }}>Cliente</th><th>O.S.</th><th>Tipo</th><th>Bairro</th><th style={{ textAlign: "right" }}>Horas</th>
            <th style={{ textAlign: "right", paddingRight: 12 }}>Pago ao montador</th><th></th><th>Montador</th><th>Dia</th><th>Hora</th><th></th>
          </tr></thead>
          <tbody>{[...ok].filter(x => !soBaixo || valorDe(x.os) < BAIXO).sort((a, b) => (a.montador_nome || "").localeCompare(b.montador_nome || "") || String(a.dia).localeCompare(String(b.dia)) || String(a.hora).localeCompare(String(b.hora))).map(x => {
            const o = porOS[x.os] || {}; const f = feitos[x.os];
            const passou = (carga[x.montador + "|" + x.dia] || 0) > capDe(x.montador);
            const m = monts.find(y => y.id === x.montador);
            const naoMonta = m && m.monta && m.monta !== "ambos" && x.classe && x.classe !== "misto" && m.monta !== x.classe;
            const abaixo = m && !nivelOk(m, o);
            const foraReg = m && atendeRegiao(m, { cidade: o.cidade || x.cidade, bairro: o.bairro || x.bairro }) === 0;
            return <tr key={x.os} style={{ borderTop: "1px solid var(--line)", background: f === "ok" ? "#f0fdf4" : f ? "#fef2f2" : undefined }}>
              <td style={{ padding: "7px 8px", borderLeft: "4px solid " + (COR[x.classe] || "#6B8576"), maxWidth: 320 }}>
                <span style={{ fontWeight: 800, cursor: "pointer", textDecoration: "underline dotted" }} onClick={() => setFicha(x.os)} title="abrir a O.S.">{x.cliente}</span>
                {(o.itens || []).length > 0 && <div style={{ fontSize: 11.5, color: "var(--ink-soft)", fontWeight: 400 }} title={(o.itens || []).join("\n")}>🛋 {(o.itens || []).slice(0, 2).join(" · ")}{o.itens.length > 2 ? ` · +${o.itens.length - 2}` : ""}</div>}
                {o.oque && <div style={{ fontSize: 11.5, color: "#7c3aed" }}>🧩 {o.oque}</div>}
                {x.juntos?.length > 0 && <div style={{ fontSize: 11.5, fontWeight: 800, color: "#b45309" }}>🔗 + {x.juntosTxt.join(", ")} do mesmo cliente — mesmo montador, mesma visita</div>}
                {(() => { const i = info[x.os]; if (!i) return null; const irm = (i.mesmaVenda || []) as any[];
                  const naPrevia = irm.filter(s => ok.some(y => y.os === s.os));
                  return <div style={{ fontSize: 11.5, marginTop: 2 }}>
                    <span style={{ color: i.espera > 30 ? "#dc2626" : i.espera > 15 ? "#b45309" : "var(--ink-soft)", fontWeight: i.espera > 15 ? 800 : 400 }}>⏳ {i.espera} dia{i.espera === 1 ? "" : "s"} esperando</span>
                    {irm.length > 0 && <div style={{ color: "#2F86CC" }} title="outras O.S. da mesma venda">🔗 mesma venda: {irm.map(s => `O.S. ${s.externo || s.os} (${CLS[s.classe] || s.classe || "?"} · ${naPrevia.includes(s) ? "nesta prévia" : s.situacao}${s.dia && s.situacao !== "montada" ? " " + br(s.dia) : ""})`).join(" · ")}</div>}
                  </div>; })()}</td>
              <td className="hint">{o.externo || x.os}</td>
              <td><span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999, color: "#fff", background: COR[x.classe] || "#6B8576" }}>{CLS[x.classe] || x.classe || "—"}</span> <Fabrica os={x.os} c={x.classe} /></td>
              <td className="hint">{x.bairro}{o.cidade ? " · " + o.cidade : ""}</td>
              <td style={{ textAlign: "right" }}>{x.horas} h</td>
              <td style={{ textAlign: "right", fontWeight: 800, paddingRight: 12, whiteSpace: "nowrap" }}>
                <span style={{ color: valorDe(x.os) < BAIXO ? "#dc2626" : undefined }} title={valorDe(x.os) < BAIXO ? "abaixo de R$ " + BAIXO + " — atenção" : ""}>{valorDe(x.os) < BAIXO ? "🔴 " : ""}{fmtMoeda(valorDe(x.os))}</span>
                {valNovo[x.os] != null && <div style={{ fontSize: 11, color: "#16a34a" }}>✓ reajustado</div>}
                {sugDe(x.os) != null && <label style={{ display: "flex", gap: 4, alignItems: "center", justifyContent: "flex-end", fontSize: 12, color: "#16a34a", cursor: "pointer", marginTop: 2 }}
                  title={(info[x.os].valor.itens || []).map((t: any) => t.conta).join("\n")}>
                  <input type="checkbox" disabled={!!indo} checked={aprovar.includes(x.os)} onChange={e => setAprovar(a => e.target.checked ? [...a, x.os] : a.filter(y => y !== x.os))} />
                  sugerido {fmtMoeda(sugDe(x.os)!)}</label>}
                {podeFixar(x.os) && <label style={{ display: "flex", gap: 4, alignItems: "center", justifyContent: "flex-end", fontSize: 12, color: "#7c3aed", cursor: "pointer", marginTop: 2 }}
                  title="o sugerido não chega a R$ 49 — fixa o valor da assistência">
                  <input type="checkbox" disabled={!!indo} checked={fixar.includes(x.os)} onChange={e => setFixar(a => e.target.checked ? [...a, x.os] : a.filter(y => y !== x.os))} />
                  📌 fixar {fmtMoeda(FIXO)}</label>}</td>
              <td style={{ fontSize: 18, color: AZUL, fontWeight: 900 }}>→</td>
              <td><select value={x.montador} disabled={!!indo || !!f} onChange={e => trocar(x.os, "montador", e.target.value)} style={{ maxWidth: 190, fontWeight: 700 }}>
                {!montsSel.some(mm => mm.id === x.montador) && <option value={x.montador}>{x.montador_nome}</option>}
                {montsSel.map(mm => <option key={mm.id} value={mm.id}>{mm.nome}</option>)}</select></td>
              <td><select value={x.dia} disabled={!!indo || !!f} onChange={e => trocar(x.os, "dia", e.target.value)} style={{ maxWidth: 130 }}>
                {diasPer.map(d => <option key={d} value={d}>{DSEM[new Date(d + "T12:00").getDay()]} {br(d)}</option>)}</select></td>
              <td style={{ whiteSpace: "nowrap" }}><input type="time" value={x.hora} disabled={!!indo || !!f} onChange={e => trocar(x.os, "hora", e.target.value)} style={{ width: 96, fontWeight: 800 }} title="mude o horário à mão" />
                {x.horaMan && <span title="horário escolhido à mão" style={{ marginLeft: 3 }}>✋</span>} <span className="hint">{periodo(x.hora)}</span></td>
              <td style={{ fontSize: 12, minWidth: 120 }}>
                {f ? <b style={{ color: f === "ok" ? "#16a34a" : f === "enviando" ? "#2F86CC" : "#dc2626" }}>{f === "ok" ? "✓ reservado e enviado" : f === "enviando" ? "📨 enviando…" : "✗ " + f}</b>
                  : abaixo ? <b style={{ color: "#dc2626" }}>⚠️ pede {NIVEL[Number(o.nivel)]} — ele é {NIVEL[Number(m.senioridade)]}</b>
                  : x.excecao && x.montador === (previa || []).find(p => p.os === x.os)?.montador ? <b style={{ color: "#7c3aed" }} title="O mesmo cliente tem projetado com este montador: a linha pronta vai junto, como exceção">🔗 junto do projetado do cliente (exceção)</b>
                  : naoMonta ? <b style={{ color: "#dc2626" }}>⚠️ não monta {CLS[x.classe]?.toLowerCase()}</b>
                  : passou ? <b style={{ color: "#b45309" }}>⚠️ passa de {capDe(x.montador)} h no dia</b>
                  : String(x.hora) >= "18:00" ? <b style={{ color: "#b45309" }}>⚠️ começa {x.hora} — passa do horário</b>
                  : foraReg ? <b style={{ color: "#b45309" }} title={"Regiões dele: " + (m.zonas || []).join(", ")}>📍 fora da região dele</b> : null}
                {!f && !indo && <button className="btn ghost sm" style={{ marginLeft: 4, padding: "0 6px" }} title="tirar da prévia (não agenda)" onClick={() => tirar(x.os)}>✕</button>}
              </td>
            </tr>; })}</tbody>
        </table>
        <div className="hint" style={{ marginTop: 6 }}>Pode trocar o montador, o dia ou o <b>horário</b> de qualquer linha antes de executar, ou tirar a linha (✕). Ao trocar montador ou dia, os horários daquele montador e dia são refeitos sozinhos (um cliente depois do outro, pulando o almoço); o horário que você digitar à mão (✋) fica.
          No envio pelo WhatsApp vai <b>um cliente por vez</b>: reserva a data na agenda, manda a mensagem e só passa para o próximo depois que a Kommo confirmar. Dá para pausar e continuar de onde parou.</div>
      </div>}
      {!ok.length ? <div className="aviso-anexo">Nenhuma O.S. coube nesses montadores e período.</div>
        : vista === "quadro" && <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 6, minWidth: "100%" }}>
            <thead><tr>
              <th style={{ textAlign: "left", fontSize: 12, color: "var(--ink-faint)" }}>Montador</th>
              {quadro.dias.map(d => <th key={d} style={{ fontSize: 12, padding: "4px 6px", background: "#F1F8F4", borderRadius: 8, minWidth: 170 }}>{DSEM[new Date(d + "T12:00").getDay()]} <b>{br(d)}</b></th>)}
            </tr></thead>
            <tbody>{quadro.linhas.map(([mid, m]) => <tr key={mid}>
              <td style={{ verticalAlign: "top", fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", paddingTop: 6 }}>
                <span style={{ display: "inline-flex", width: 28, height: 28, borderRadius: 999, background: "#DFF1E7", alignItems: "center", justifyContent: "center", fontSize: 11, marginRight: 6 }}>{iniciais(m.nome)}</span>{pn(m.nome)}</td>
              {quadro.dias.map(d => { const l = m.cel[d] || []; const h = l.reduce((s, x) => s + Number(x.horas || 0), 0); const pct = Math.min(100, Math.round(h / (m.cap || 8) * 100));
                return <td key={d} style={{ verticalAlign: "top", background: l.length ? "#fff" : "#F1F8F4", border: "1px solid var(--line)", borderRadius: 10, padding: 6 }}>
                  {l.length > 0 && <div style={{ height: 6, background: "#DFF1E7", borderRadius: 999, marginBottom: 6 }} title={h + " h de " + m.cap + " h"}>
                    <div style={{ width: pct + "%", height: "100%", borderRadius: 999, background: pct >= 100 ? "#f59e0b" : "#16a34a" }} /></div>}
                  {l.map(x => { const f = feitos[x.os];
                    return <div key={x.os} title={x.cliente + " · " + x.bairro + " · " + x.horas + " h"} style={{ fontSize: 12, padding: "4px 6px", marginBottom: 4, borderRadius: 7, background: f === "ok" ? "#dcfce7" : f ? "#fee2e2" : "#F1F8F4", borderLeft: "4px solid " + (COR[x.classe] || "#6B8576") }}>
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}><b>{x.hora}</b> {x.cliente}</div>
                      <div style={{ color: "var(--ink-faint)", fontSize: 11 }}><Fabrica os={x.os} c={x.classe} mini /> 📍 {x.bairro} · {x.horas} h {f ? (f === "ok" ? "· ✓" : "· ✗ " + f) : ""}</div>
                    </div>; })}
                  {l.length > 0 && <div style={{ fontSize: 10.5, color: "var(--ink-faint)", textAlign: "right" }}>{h}/{m.cap} h</div>}
                </td>; })}
            </tr>)}</tbody>
          </table>
        </div>}
      {fora.length > 0 && <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca" }}>
        <b style={{ color: "#b91c1c" }}>Sem lugar no período ({fora.length})</b>
        {fora.map(x => <div key={x.os} style={{ fontSize: 13 }}>• {x.cliente} — <span className="hint">{x.motivo}</span></div>)}
      </div>}
    </div>}
    {conferir && <ConfirmarAgendamentos podeWhats={!!pode} fechar={() => setConferir(null)} confirmar={executar}
      linhas={ok.filter(x => feitos[x.os] !== "ok").map(x => ({ os: x.os, externo: porOS[x.os]?.externo, cliente: x.cliente, montador: x.montador_nome, dia: x.dia, hora: x.hora, horas: Number(x.horas || 0),
        bairro: [x.bairro, porOS[x.os]?.cidade].filter(Boolean).join(", "), valor: valorDe(x.os), oque: porOS[x.os]?.oque, classe: x.classe }))} />}
    {ficha !== null && <FichaOS os={ficha} fechar={() => setFicha(null)} mudou={() => f.recarregar()} />}
  </section>;
}
