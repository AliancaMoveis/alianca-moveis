// Checklist · ÁREA DO PROJETISTA (layout dos mockups: claude/mockups/mockup_tela1_venda_medicao, tela2_finalizacao, tela3_ambientes)
// Esquerda: "Meu dia" (cartões por dia, reservas em amarelo). Direita: ficha do cliente com as abas Venda · Medição · Checklist · Histórico.
// Checklist em 5 etapas: 1 ambientes da venda · 2 conferência por ambiente (listagem do Promob → termo) · 3 gerar impressão (PDF único)
// · 4 subir o digitalizado assinado (vai para o Exact como "Outros") · 5 marcar realizado (travado até o assinado).
// Nenhum valor aparece aqui: a listagem do Promob é lida no navegador e só material, espessura, cor, módulos e medidas são guardados.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useApp } from "../estado";
import { A } from "../lib/acoes";
import { ehCupomPlanejado, tetoVenda } from "../lib/tetoVenda";
import { sb } from "../lib/supabase";
import { abrirWhats, fmtDate, fmtDateTime, hojeISO, parseData, primeiroNome, sanitizeWhats, telefonesDe } from "../lib/regras";
import { lerListagemArquivo, type LinhaListagem, type Listagem } from "../lib/listagemPromob";
import { ambienteDaListagem, financeiroHtml, impressaoHtml, termoHtml, FICHA_AMBIENTE, type AmbTermo, type DadosFinanceiro, type DadosTermo, type Eletro, type Mat } from "../lib/termoChecklist";
import { FotoViewer } from "../comp/Fotos";
import { Modal } from "../comp/Modal";
import { BotaoConversa360 } from "../comp/Conversa";
import { blobParaJpeg, pdfParaImagens, qrDataUrl } from "../lib/contratoUtil";
import { contratoHtml, faltaNoTermo, termoVazio, type ContratoDados, type TermoAmb } from "../lib/contratoDoc";
import TermoMaterial from "../comp/TermoMaterial";
import VisualizadorPromob from "../comp/VerPromob3D";
import { Arquivos as Arquivos3D } from "./Projeto3D";

// Projeto 3D (DXF do Promob) obrigatório para finalizar o atendimento — a aba existe desde 21/12/2026
export const PROJETO3D_DESDE = "2026-12-21";
// trava do "Marcar realizado" sem 3D: LIGADA a partir de 22/12/2026 (pedido do Bruno). Assinar o contrato continua livre;
// finalizar só com o DXF anexado.
export const PROJETO3D_OBRIGATORIO = true;

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const NAO_INCLUSOS_PADRAO = ["Granito / pedra", "Eletrodomésticos", "Cuba", "Iluminação"];
const NAO_INCLUSOS_OPCOES = [...NAO_INCLUSOS_PADRAO, "Torneiras e metais", "Vidros e espelhos", "Instalação elétrica e hidráulica", "Rodapé e acabamentos de obra"];
const SUGESTOES_AMB = ["Cozinha", "Banheiro", "Lavanderia", "Lavabo", "Dormitório casal", "Dormitório solteiro", "Closet", "Sala / Home", "Escritório", "Área gourmet", "Churrasqueira", "Garagem", "Área de serviço"];
const MEDIDA_CURTA: Record<string, string> = { liberada: "Aprovada", realizada: "Em análise", validar: "Em análise", agendada: "Aguardando medição", pendente: "Pendente", em_obra: "Em obra" };
const ICONE_AMB = (n: string) => { const s = semAcento(n); return /cozinh|gourmet/.test(s) ? "🍳" : /lavand|servic/.test(s) ? "🧺" : /banh|lavabo/.test(s) ? "🚿" : /dormit|quarto|closet/.test(s) ? "🛏" : /sala|home|tv|painel/.test(s) ? "🛋" : /escrit/.test(s) ? "💼" : /churras|adega/.test(s) ? "🔥" : /garag/.test(s) ? "🚗" : "📦"; };
const COR_AMB = [["#E0F5E9", "#006A3E"], ["#fde9ef", "#a3214f"], ["#e6f4e9", "#2f6f3c"], ["#fff1dc", "#8a5d00"], ["#efe9fb", "#5b3c99"], ["#F1F8F4", "#486356"]];

const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const somaDias = (iso: string, n: number) => { const d = parseData(iso + "T12:00"); d.setDate(d.getDate() + n); return isoDe(d); };
const cap = (s: string) => String(s || "").toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase());
const semAcento = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const hm = (iso: string) => String(iso || "").slice(11, 16);
const ddmm = (iso: string) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? d[2] + "/" + d[1] : ""; };
const fimDe = (slot: string, dur: number) => { const d = parseData(slot); d.setMinutes(d.getMinutes() + dur); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const fmtDur = (m: number) => m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) : "") : m + " min";
const fmtTel = (t: string) => { const d = String(t || "").replace(/\D/g, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d[2]}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : t; };
const tam = (b: number | null) => !b ? "" : b > 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.round(b / 1024) + " KB";
const novaChave = () => Math.random().toString(36).slice(2, 9);

/** dias em que ESTE projetista atende o cliente (principal + adicionais que são dele) */
function diasDoProj(c: any, proj: string): { slot: string; dur: number; n: number; total: number; reserva?: boolean }[] {
  if (c.etapa === "aguardando") {
    const l = [{ data: c.proposta, duracaoMin: c.duracaoMin }, ...(Array.isArray(c.propostaDiasExtras) ? c.propostaDiasExtras : [])].filter(x => x.data);
    return l.map((x, i) => ({ slot: String(x.data).slice(0, 16), dur: Number(x.duracaoMin) || Number(c.duracaoMin) || 120, n: i + 1, total: l.length, reserva: true }));
  }
  const ex: any[] = Array.isArray(c.diasExtras) ? c.diasExtras : [];
  const todos = [{ slot: String(c.agendadoPara || "").slice(0, 16), dur: Number(c.duracaoMin) || 120, proj: c.projetista || "" },
    ...ex.map(e => ({ slot: String(e.data || "").slice(0, 16), dur: Number(e.duracaoMin) || Number(c.duracaoMin) || 120, proj: e.projetista || c.projetista || "" }))]
    .filter(d => d.slot).sort((a, b) => a.slot.localeCompare(b.slot));
  return todos.map((d, i) => ({ ...d, n: i + 1, total: todos.length })).filter(d => proj === "*" || d.proj === proj);
}
const bairroCidade = (c: any) => { const l = c.local || {}; return [cap(l.bairro), cap(l.cidade)].filter(Boolean).join(", "); };
const endereco = (c: any) => { const l = c.local || {}; return [l.endereco || l.rua, l.numero, l.complemento, cap(l.bairro), cap(l.cidade)].filter(Boolean).join(" · "); };
const termoFinal = (c: any) => !!(c.termo && c.termo.finalizadoEm);
const feito = (c: any) => c.etapa === "realizado" || c.status === "concluida";

/** o que ainda falta conferir num ambiente (fica em amarelo; a impressão só libera sem nada em amarelo) */
export function conferirAmb(a: AmbTermo): string[] {
  const out: string[] = [];
  if (!a.caixa?.mat) out.push("material das caixas");
  if (!a.caixa?.esp) out.push("espessura das caixas");
  if (!a.porta?.naoSeAplica) { if (!a.porta?.mat && !a.porta?.vidro) out.push("material das portas"); if (!a.porta?.esp && !a.porta?.vidro) out.push("espessura das portas"); }
  const cor = String(a.cor || "").trim();
  if (!cor) out.push("nome da cor / padrão");
  else if (/^(c[óo]d\.?\s*\d+\s*(·\s*)?)+$/i.test(cor) || /^\d{2,4}$/.test(cor)) out.push("nome da cor (não o código)");
  return out;
}
const fichaDe = (a: any) => FICHA_AMBIENTE.map(k => [k, (a.ficha || {})[k]] as [string, boolean | null | undefined]);
/** termo de ciência do material do ambiente: o que o projetista ajustou, ou o que dá para tirar da conferência e da listagem */
export function termoDoAmb(a: any, ferragens: string[] = []): TermoAmb {
  if (a?.termo && typeof a.termo === "object") return { ...termoVazio(), ...a.termo };
  const t = termoVazio();
  const cor = String(a?.cor || "").trim();
  t.estrutura = { mat: a?.caixa?.mat || null, cor };
  t.portas = a?.porta?.naoSeAplica ? { mat: "NAO", cor: "" } : { mat: a?.porta?.mat || null, cor };
  const itens: any[] = Array.isArray(a?.itens) ? a.itens : [];
  const matDe = (f: (l: any) => boolean) => { const l = itens.find(x => f(x) && x.material); return l ? l.material : null; };
  const pn = matDe(l => l.tipo === "painel" || /painel/i.test(l.descricao || ""));
  if (pn) t.paineis = { mat: pn, cor };
  const ev = matDe(l => /envolt/i.test(l.descricao || ""));
  if (ev) t.envoltorio = { mat: ev, cor };
  const txt = [...ferragens, ...itens.map(x => x.descricao || "")].join(" | ");
  const amort = (re: RegExp) => { const m = txt.split(" | ").filter(x => re.test(x)); return !m.length ? null : m.some(x => /amortec|soft|slow|silent/i.test(x)) ? "com" : "sem"; };
  t.corredicas = amort(/corredi/i) as any; t.dobradicas = amort(/dobradi/i) as any;
  return t;
}
const fichaOk = (a: any) => fichaDe(a).every(([, v]) => v === true || (v === false && String(a.fichaObs || "").trim().length > 2));

/** termo de ciência sozinho (botão "📄 Termo" no cartão do setor Checklist) */
export function abrirTermo(c: any, termo: any, projetista: string, toast?: (m: string) => void) {
  const dataRef = termo.finalizadoEm || c.agendadoPara || new Date().toISOString();
  const d: DadosTermo = {
    venda: String(c.pedido || ""), cliente: String(c.cliente || ""), endereco: endereco(c) || "—", vendedor: cap(c.vendedor || "") || "—",
    projetista: projetista || "—", data: fmtDate(String(dataRef).slice(0, 10)),
    ambientes: (termo.ambientes || []).map((a: AmbTermo) => ({ ...a, conferir: conferirAmb(a) })),
    naoInclusos: termo.naoInclusos || [], obs: termo.obs || "", ferragens: termo.ferragens || [], arquivoListagem: (termo.arquivos || []).join(", "),
  };
  const w = window.open("", "_blank");
  if (!w) { toast?.("Libere as janelas (pop-up) do navegador para abrir o termo"); return; }
  w.document.write(termoHtml(d)); w.document.close(); setTimeout(() => w.print(), 400);
}

/** 💵 Folha de uma página com a recuperação do projeto, para o projetista levar ao financeiro.
 *  Os números vêm do que foi informado e aprovado no 360 (tabela ck_recuperacao) — não se recalcula aqui. */
export function abrirFinanceiro(c: any, r: any, ambientes: string[], projetista: string, extra: any = {}, toast?: (m: string) => void) {
  const n = (x: any) => x == null || x === "" ? null : Number(x);
  const d: DadosFinanceiro = {
    venda: String(c.pedido || ""), cliente: String(c.cliente || ""), cpf: c.clienteDoc || "", telefone: c.telefone || "",
    endereco: endereco(c) || "—", vendedor: cap(c.vendedor || "") || "—", projetista: projetista || "—",
    dataVenda: extra.dataVenda || (c.dataVenda ? fmtDate(String(c.dataVenda).slice(0, 10)) : ""),
    dataChecklist: c.agendadoPara ? fmtDate(String(c.agendadoPara).slice(0, 10)) : fmtDate(hojeISO()),
    situacao: extra.situacao || "",
    cupom: n(r?.valorInicial), descontoPct: n(r?.descontoPct), projetoFinal: n(r?.valorFinal),
    diferenca: n(r?.diferenca), recuperado: n(r?.recuperado), faixa: n(r?.faixa), comissao: n(r?.comissao),
    status: r?.status === "pendente" ? "aguardando o financeiro" : r?.status, decididoPor: r?.decididoPor || "",
    ambientes, obs: r?.obs || "",
  };
  const w = window.open("", "_blank");
  if (!w) { toast?.("Libere as janelas (pop-up) do navegador para abrir a folha"); return; }
  w.document.write(financeiroHtml(d)); w.document.close(); setTimeout(() => w.print(), 400);
}

// ---------------- estilos (mesmo desenho dos mockups, com as cores do 360) ----------------
export const CSS = `
.pj .pjbusca{width:100%;padding:11px 14px;border:1px solid var(--pj-l);border-radius:12px;font:inherit;background:var(--pj-bg,#fff);color:inherit;margin-bottom:14px}
.pj .pjkpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:16px}@media (max-width:800px){.pj .pjkpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pj .pjkpi{background:var(--pj-bg,#fff);border:1px solid var(--pj-l);border-radius:14px;padding:16px 18px;cursor:pointer;box-shadow:0 1px 2px rgba(20,28,45,.05)}.pj .pjkpi b{display:block;font-size:28px;line-height:1.1}.pj .pjkpi span{color:var(--pj-s);font-size:13px}.pj .pjkpi.alerta b{color:#b42318}
.pj .pjtabs{display:flex;align-items:center;flex-wrap:wrap;gap:4px;background:var(--pj-l2);border-radius:12px;padding:4px;margin-bottom:12px;width:fit-content;max-width:100%}.pj .pjtabs>button{border:0;background:none;padding:8px 14px;border-radius:9px;font-weight:600;color:var(--pj-s);cursor:pointer}.pj .pjtabs>button.on{background:var(--pj-bg,#fff);color:inherit;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.pj .pjrows{display:flex;flex-direction:column;gap:10px}
.pj .pjrow{display:flex;gap:14px;align-items:flex-start;background:var(--pj-bg,#fff);border:1px solid var(--pj-l);border-left:5px solid var(--cor);border-radius:14px;padding:12px 14px;box-shadow:0 1px 2px rgba(20,28,45,.05)}.pj .pjrow.res{background:rgba(201,138,18,.10)}
.pj .pjdata{color:#fff;border-radius:10px;min-width:86px;text-align:center;padding:7px 8px;line-height:1.15}.pj .pjdata small{display:block;font-size:10.5px;font-weight:800;letter-spacing:.8px;opacity:.9}.pj .pjdata b{display:block;font-size:21px}.pj .pjdata span{font-weight:800;font-size:15px}
.pj .pjinfo{flex:1;min-width:0}.pj .pjl1{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.pj .pjl1>b{font-size:15.5px;margin-right:2px}.pj .pjtag{border:1px solid var(--pj-l);border-radius:6px;padding:1px 7px;font-size:12px;font-weight:700}.pj .pjtag.loc{background:#1f5f8b;color:#fff;border-color:transparent}
.pj .pjl2{display:flex;flex-wrap:wrap;gap:4px 14px;color:var(--pj-f);font-size:12.5px;margin:5px 0}.pj .pjl2 b{color:var(--pj-s);font-weight:600}.pj .pjl3{display:flex;flex-wrap:wrap;gap:4px}
.pj .pjacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}@media (max-width:700px){.pj .pjrow{flex-wrap:wrap}.pj .pjacts{width:100%;justify-content:flex-start}}
.pj{--pj-pri:var(--primary,#006A3E);--pj-soft:var(--primary-soft,#E0F5E9);--pj-ok:#3f8f4f;--pj-okbg:#e6f4e9;--pj-w:#8a5d00;--pj-wbg:#faf1df;--pj-l:var(--line,#D5EADD);--pj-l2:var(--line-soft,#D5EADD);--pj-s:var(--ink-soft,#486356);--pj-f:var(--ink-faint,#6B8576);--pj-bg:var(--surface,#fff);--pj-bg2:var(--surface-2,#f7f8f9)}
.pj .pjtop{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}.pj .pjtop h2{font-size:20px;margin:0}.pj .pjtop .sub{color:var(--pj-s)}
.pj .pjchip{background:var(--pj-bg);border:1px solid var(--pj-l);border-radius:999px;padding:5px 12px;font-weight:600;font-size:12.5px;white-space:nowrap}
.pj .pjchip.b{background:var(--pj-soft);color:var(--pj-pri);border-color:transparent}.pj .pjchip.g{background:var(--pj-okbg);color:var(--pj-ok);border-color:transparent}.pj .pjchip.w{background:var(--pj-wbg);color:var(--pj-w);border-color:transparent}
.pj .nav{display:inline-flex;align-items:center;border:1px solid var(--pj-l);border-radius:999px;background:var(--pj-bg);overflow:hidden}.pj .nav button{border:0;background:none;padding:5px 10px;font-weight:700;cursor:pointer;color:inherit}.pj .nav button:hover{background:var(--pj-bg2)}
.pj .nav .pjdata{border:0;border-left:1px solid var(--pj-l);border-right:1px solid var(--pj-l);background:none;font:inherit;font-weight:700;color:inherit;padding:4px 8px;cursor:pointer;width:auto;min-width:0;border-radius:0}
.pj .nav .pjdata:hover{background:var(--pj-bg2)}
.pj .nav .pjdata::-webkit-calendar-picker-indicator{cursor:pointer;opacity:.75}
.pj .pjgrid{display:grid;grid-template-columns:330px 1fr;gap:16px;align-items:start}
@media (max-width:1100px){.pj .pjgrid{grid-template-columns:1fr}.pj .body{grid-template-columns:1fr!important}}
.pj .cardx{background:var(--pj-bg);border:1px solid var(--pj-l);border-radius:12px;box-shadow:0 1px 2px rgba(20,28,45,.05),0 4px 16px rgba(20,28,45,.06)}
.pj .lista{padding:12px;position:sticky;top:8px;max-height:calc(100vh - 120px);overflow:auto}
.pj .dia{font-size:11px;text-transform:uppercase;letter-spacing:.7px;color:var(--pj-f);font-weight:800;margin:6px 4px 8px}
.pj .pjit{border:1px solid var(--pj-l2);border-left:4px solid var(--cor,#d6336c);border-radius:10px;padding:10px 12px;margin-bottom:8px;background:var(--pj-bg);cursor:pointer}
.pj .pjit:hover{border-color:var(--pj-pri)}.pj .pjit.on{border-color:var(--pj-pri);border-left-color:var(--pj-pri);background:var(--pj-soft)}
.pj .pjit.res{border-left-color:#c98a12;background:rgba(201,138,18,.10)}.pj .pjit.pjok{border-left-color:var(--pj-ok)}
.pj .pjit .pjh{display:flex;justify-content:space-between;font-weight:800}.pj .pjit .pjh span{color:var(--pj-pri)}.pj .pjit.res .pjh span{color:var(--pj-w)}
.pj .pjit .pjn{font-weight:700;margin:2px 0}.pj .pjit .m{color:var(--pj-s);font-size:12px}
.pj .pjpill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;margin-top:5px;margin-right:4px}
.pj .p-ok{background:var(--pj-okbg);color:var(--pj-ok)}.pj .p-w{background:var(--pj-wbg);color:var(--pj-w)}.pj .p-b{background:var(--pj-soft);color:var(--pj-pri)}.pj .p-g{background:#F1F8F4;color:#486356}.pj .p-r{background:#fdecec;color:#b42318}
.pj .ficha{display:flex;flex-direction:column;overflow:hidden;min-width:0}
.pj .fh{padding:16px 20px;border-bottom:1px solid var(--pj-l2);display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap}
.pj .fh h3{margin:0 0 4px;font-size:19px}.pj .fh .pjmeta{color:var(--pj-s);font-size:12.5px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px 18px}
@media (max-width:700px){.pj .fh .pjmeta{grid-template-columns:1fr}}
.pj .fh .pjmeta b{color:var(--ink,#0D2A1D)}
.pj .acts{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;max-width:300px;margin-left:auto}.pj .acts .selo{white-space:normal;text-align:center}
.pj .selo{background:var(--pj-soft);color:var(--pj-pri);border-radius:8px;padding:7px 12px;font-weight:700;font-size:12.5px;white-space:nowrap}
.pj .tabs{display:flex;gap:4px;padding:10px 20px 0;border-bottom:1px solid var(--pj-l2);overflow-x:auto}
.pj .tab{padding:9px 14px;border-radius:8px 8px 0 0;font-weight:700;color:var(--pj-s);cursor:pointer;border:0;background:none;white-space:nowrap;border-bottom:3px solid transparent}.pj .tab.on{color:var(--pj-pri);border-bottom-color:var(--pj-pri)}
.pj .tab .c{background:#F1F8F4;color:#486356;border-radius:999px;padding:0 7px;font-size:11px;margin-left:5px}
.pj .body{padding:16px 20px;display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px}
.pj .sec{font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:var(--pj-s);margin:2px 0 10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pj .sec .src{font-weight:700;text-transform:none;letter-spacing:0;font-size:11px;padding:1px 8px;border-radius:999px}
.pj .files{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:18px}
.pj .pjf{border:1px solid var(--pj-l);border-radius:10px;overflow:hidden;background:var(--pj-bg);cursor:pointer}.pj .pjf:hover{border-color:var(--pj-pri)}
.pj .th{height:104px;display:flex;align-items:center;justify-content:center;font-size:30px;color:#fff;position:relative;background:linear-gradient(135deg,#c9b79c,#8d7a5f);overflow:hidden}
.pj .th img{width:100%;height:100%;object-fit:cover}.pj .th.pdf{background:#fff3f2;color:#c23b3b}.pj .th.promob{background:#E0F5E9;color:#006A3E}.pj .th.outro{background:#F1F8F4;color:#486356}
.pj .th .pjtag{position:absolute;top:6px;left:6px;background:rgba(0,0,0,.55);color:#fff;font-size:10px;font-weight:800;border-radius:5px;padding:1px 6px}
.pj .pjf .pjfi{padding:7px 9px;font-size:12px}.pj .pjf .pjfi b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pj .pjf .pjfi span{color:var(--pj-f);font-size:11px}.pj .pjf .pjfi .a{float:right;color:var(--pj-pri);font-weight:800;font-size:11px}
.pj .pjmini{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;margin-bottom:8px}.pj .pjmini .th{height:68px;border-radius:8px;font-size:18px;cursor:pointer}
.pj .note{background:var(--pj-bg2);border:1px dashed var(--pj-l);border-radius:10px;padding:10px 12px;color:var(--pj-s);font-size:12.5px}
.pj .box{border:1px solid var(--pj-l);border-radius:12px;padding:12px 14px;margin-bottom:12px;background:var(--pj-bg)}.pj .box h4{margin:0 0 8px;font-size:13px}
.pj .ck label{display:flex;gap:8px;align-items:center;padding:4px 0;font-size:12.5px}
.pj .ck i{width:16px;height:16px;border-radius:4px;border:2px solid var(--pj-ok);display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:11px;color:#fff;background:var(--pj-ok);flex:none}.pj .ck i.no{background:var(--pj-bg);border-color:var(--pj-l)}
.pj .drop{border:2px dashed #BFE0CE;border-radius:12px;padding:14px;text-align:center;color:var(--pj-pri);font-weight:700;background:var(--pj-soft);font-size:12.5px;cursor:pointer}.pj .drop.over{border-color:var(--pj-pri);background:#E0F5E9}
.pj .pjhist{font-size:12px;color:var(--pj-s)}.pj .pjhist div{padding:4px 0;border-bottom:1px solid var(--pj-l2)}.pj .pjhist b{color:var(--ink,#0D2A1D)}
.pj .steps5{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-bottom:14px}.pj .body>div{min-width:0}
@media (max-width:800px){.pj .steps5{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pj .stp{border:1px solid var(--pj-l);border-radius:10px;padding:7px 6px;font-weight:700;font-size:11.5px;line-height:1.25;min-width:0;flex-direction:column;justify-content:center;text-align:center!important;gap:4px!important;color:var(--pj-s);background:var(--pj-bg);display:flex;gap:8px;align-items:center;cursor:pointer;text-align:left}
.pj .stp span{width:22px;height:22px;border-radius:50%;background:#F1F8F4;color:#486356;display:inline-flex;align-items:center;justify-content:center;font-weight:900;flex:none}
.pj .stp.done{background:var(--pj-okbg);color:var(--pj-ok);border-color:transparent}.pj .stp.done span{background:var(--pj-ok);color:#fff}
.pj .stp.on{background:var(--pj-soft);color:var(--pj-pri);border-color:var(--pj-pri)}.pj .stp.on span{background:var(--pj-pri);color:#fff}
.pj .alert{background:var(--pj-wbg);border:1px solid #f0d9a6;color:#6b4a00;border-radius:10px;padding:9px 12px;font-size:12.5px;margin-bottom:12px}
.pj .inp{display:flex;align-items:center;gap:10px;border:2px solid var(--pj-pri);border-radius:10px;padding:5px 6px 5px 12px;background:var(--pj-bg);margin-bottom:8px}.pj .inp input{flex:1;border:0;outline:0;background:none;padding:4px 0;font-size:13.5px;min-width:0}
.pj .pjchips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}.pj .pjchips .lbl{font-size:11.5px;color:var(--pj-s);margin-right:2px}
.pj .cp{border:1px solid var(--pj-l);border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;background:var(--pj-bg);color:#486356;cursor:pointer}.pj .cp.used{background:var(--pj-okbg);color:var(--pj-ok);border-color:transparent}
.pj .amblist{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media (max-width:800px){.pj .amblist{grid-template-columns:1fr}}
.pj .am{border:1px solid var(--pj-l);border-radius:10px;padding:9px 11px;background:var(--pj-bg)}.pj .am.drag{opacity:.4}.pj .am.alvo{border-color:var(--pj-pri);box-shadow:0 0 0 2px var(--pj-soft)}
.pj .am .pjh{display:flex;align-items:center;gap:8px;font-weight:800}.pj .am .pjh .pjx{margin-left:auto;color:var(--pj-f);font-weight:600;font-size:13px;cursor:pointer;border:0;background:none}
.pj .am .in{border:1px solid #BFE0CE;border-radius:6px;padding:3px 8px;font-weight:700;flex:1;background:transparent;color:inherit;min-width:0}
.pj .am .m2{color:var(--pj-s);font-size:11.5px;margin-top:5px}.pj .lk{color:var(--pj-pri);font-weight:700;cursor:pointer;border:0;background:none;padding:0;font-size:inherit}
.pj .orig{font-size:10.5px;font-weight:800;border-radius:999px;padding:1px 7px;font-style:normal;cursor:grab}
.pj .pjab{border:1px solid var(--pj-l);border-radius:10px;padding:10px 12px;margin-bottom:12px;background:var(--pj-bg)}.pj .pjab.am-w{border-left:4px solid #c98a12}.pj .pjab.am-ok{border-left:4px solid var(--pj-ok)}
.pj .pjab h5{margin:0 0 8px;font-size:14px;display:flex;gap:8px;align-items:center}.pj .pjab h5 .pjpill{margin:0 0 0 auto}
.pj .seg{display:inline-flex;border:1px solid var(--pj-l);border-radius:7px;overflow:hidden;vertical-align:middle}.pj .seg button{border:0;background:var(--pj-bg);font-size:12px;font-weight:800;padding:4px 10px;color:var(--pj-s);cursor:pointer}.pj .seg button+button{border-left:1px solid var(--pj-l)}.pj .seg button.on{background:var(--pj-pri);color:#fff}
.pj .lbl2{font-size:11px;color:var(--pj-f);text-transform:uppercase;letter-spacing:.4px;font-weight:800;margin-bottom:4px}
.pj .mat{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:10px}
.pj .pjrow{display:flex;align-items:center;gap:8px;border:1px solid var(--pj-l);border-radius:9px;padding:5px 10px;background:var(--pj-bg);font-size:12.5px;margin-bottom:5px}.pj .pjrow b{flex:1;font-weight:600}.pj .pjrow.on{border-color:#5fa070;background:rgba(47,122,63,.14)}.pj .pjrow.no{border-color:#c98a12;background:rgba(201,138,18,.14)}
.pj .yn{display:flex;border:1px solid var(--pj-l);border-radius:7px;overflow:hidden}.pj .yn button{border:0;font-size:11px;font-weight:800;padding:3px 9px;color:var(--pj-f);background:var(--pj-bg);cursor:pointer}.pj .yn button.y{background:var(--pj-ok);color:#fff}.pj .yn button.pjn{background:#D5EADD;color:#486356}
.pj .obsw{background:var(--pj-wbg);color:#6b4a00;border-radius:8px;padding:6px 8px;font-size:12px;margin-top:6px}
.pj .imp{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border:1px solid var(--pj-l);border-radius:10px;padding:10px 12px;flex-wrap:wrap}.pj .imp b{display:block}.pj .imp>div>span{color:var(--pj-f);font-size:11.5px}
.pj .inc{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px;font-size:12px;color:var(--pj-ok);font-weight:600}
.pj .pjthumbs{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.pj .pjthumbs .th{width:70px;height:52px;border-radius:6px;font-size:16px}
.pj .barra{position:sticky;bottom:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;margin-top:12px;border:1px solid var(--pj-l);border-radius:10px;background:var(--pj-bg);box-shadow:0 4px 18px rgba(0,0,0,.12)}
`;

type Arqs = { venda: any[]; medicao: any[]; m360: any[]; ck: any[]; outrosTicket: any[]; avisos: string[]; ticketId: number | null; dados?: any; espelhoEm?: string | null; irmas?: any[] };

export default function ProjetistaChecklist() {
  const { toast, st, preset } = useApp() as any;
  // vindo da agenda / ficha do cliente: abre direto a tela de trabalho daquele checklist
  const abrirId = useRef<string | null>(preset?.abrirCk || null);
  const [eu, setEu] = useState<{ projetista: string | null; podeTodos: boolean; projetistas: string[] } | null>(null);
  const [proj, setProj] = useState("");
  const [lista, setLista] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");
  const hj = hojeISO();
  const [dia, setDia] = useState(hj);
  const [sel, setSel] = useState<string | null>(null);
  const sujo = useRef(false);
  const ultimoAberto = useRef<any>(null);   // último cliente aberto, para a ficha não sumir se a lista recarregar
  const segura = Number(st?.config?.checklistAgenda?.seguraDias ?? 2);

  useEffect(() => {
    A.ckProjetistaEu().then(r => {
      setEu(r);
      let salvo = ""; try { salvo = localStorage.getItem("a360-ck-proj") || ""; } catch { /* */ }
      setProj(r.podeTodos ? (abrirId.current ? "*" : salvo === "*" || r.projetistas.includes(salvo) ? salvo : "*") : r.projetista || "");
    }).catch((e: any) => setErro(e.message));
  }, []);
  const carregar = () => {
    if (!proj) return;
    setErro("");
    // mesma janela da Agenda geral, senão o cliente clicado lá pode não ser achado aqui
    return A.ckProjetistaAgenda(proj, somaDias(hj, -45), somaDias(hj, 90))
      .then(l => setLista(l || [])).catch((e: any) => { setErro(e.message); setLista([]); });
  };
  useEffect(() => { setLista(null); carregar(); }, [proj]);
  useEffect(() => {
    if (!abrirId.current || !lista) return;
    const id = abrirId.current; abrirId.current = null;
    if (lista.some(c => c.id === id)) setSel(id); else toast("Este cliente não está na agenda de checklist" + (eu?.podeTodos ? "" : " deste projetista"));
  }, [lista]);

  // listas da tela inicial: dia escolhido, próximos, a finalizar (data passou sem termo) e realizados com termo
  const { doDia, proximos, pendentes, realizados } = useMemo(() => {
    const ent: { c: any; slot: string; dur: number; n: number; total: number; reserva?: boolean }[] = [];
    (lista || []).forEach(c => diasDoProj(c, proj).forEach(d => ent.push({ c, ...d })));
    ent.sort((a, b) => a.slot.localeCompare(b.slot));
    const doDia = ent.filter(e => e.slot.slice(0, 10) === dia);
    const vistos = new Set<string>();
    const proximos = ent.filter(e => { const d = e.slot.slice(0, 10); if (d <= hj || vistos.has(e.c.id) || feito(e.c)) return false; vistos.add(e.c.id); return true; });
    const pendentes = (lista || []).filter(c => c.etapa !== "aguardando" && !termoFinal(c)
        && (feito(c) ? !!c.termo?.iniciadoEm : diasDoProj(c, proj).every(d => d.slot.slice(0, 10) < hj)))
      .map(c => { const ds = diasDoProj(c, proj); const u = ds[ds.length - 1]; return u ? { c, ...u } : null; }).filter(Boolean) as typeof ent;
    const realizados = (lista || []).filter(c => termoFinal(c))
      .map(c => { const ds = diasDoProj(c, proj); const u = ds[ds.length - 1]; return u ? { c, ...u } : null; }).filter(Boolean)
      .sort((x: any, y: any) => String(y.c.termo?.finalizadoEm || "").localeCompare(String(x.c.termo?.finalizadoEm || ""))) as typeof ent;
    return { doDia, proximos, pendentes, realizados };
  }, [lista, proj, dia, hj]);
  const [aba, setAba] = useState<"dia" | "prox" | "fin" | "real">("dia");
  const [q, setQ] = useState("");
  const [verAgenda, setVerAgenda] = useState(false);
  const [fechDia, setFechDia] = useState(false);
  // A lista vem leve: sem o termo inteiro e sem o histórico (eram 92% de uma resposta de 4 MB,
  // que o gateway cortava no meio e derrubava a tela). Ao abrir o cliente, busca os dois.
  // ATENÇÃO: estes dois hooks têm que ficar AQUI, acima dos "return" antecipados lá embaixo.
  // Embaixo deles o render de "Carregando…" registrava menos hooks que o render seguinte e o
  // React derrubava a tela inteira (erro #310).
  const [ficha, setFicha] = useState<any>(null);
  // qual cliente está aberto AGORA — a resposta que chega atrasada só vale se ainda for ele
  const selRef = useRef<string | null>(null);
  selRef.current = sel;
  useEffect(() => {
    setFicha(null);
    if (!sel) return;
    let vivo = true;
    A.ckProjetistaFicha(sel)
      .then((f: any) => { if (vivo) setFicha(f && f.id === sel ? f : { id: sel, falhou: true }); })
      .catch(() => { if (vivo) setFicha({ id: sel, falhou: true }); });
    return () => { vivo = false; };
  }, [sel]);
  /**
   * Recarregar DE VERDADE: a lista E o termo do cliente aberto.
   *
   * Desde 25/11 a lista vem leve, sem o termo — ele é buscado uma vez só, ao abrir o cliente
   * (`ficha`). Como `recarregar` só recarregava a lista, nada do que a ficha grava no termo
   * voltava para a tela: gerar o "Contrato assinado em PDF" guardava o documento no banco,
   * mas o botão verde "💬 Enviar ao cliente" não aparecia — ele depende de termo.docsCliente.
   * Só reaparecia saindo do cliente e entrando de novo (aí a busca da ficha rodava).
   *
   * Isto não mexe nos campos que a pessoa está preenchendo: os estados da ficha são semeados
   * uma vez no mount (key = id do cliente) e não são remontados quando o termo chega.
   */
  const recarregarFicha = async () => {
    const id = sel; if (!id) return;
    // Aplica também quando ainda não há ficha nenhuma — antes só substituía uma ficha existente,
    // e por isso o "Tentar de novo" de uma tela travada em "Carregando…" não surtia efeito.
    // A trava contra resposta atrasada passou a ser o cliente aberto no momento, não o estado.
    try { const f = await A.ckProjetistaFicha(id); if (selRef.current === id) setFicha(f && f.id === id ? f : { id, falhou: true }); }
    catch { if (selRef.current === id) setFicha((x: any) => x || { id, falhou: true }); }
  };
  const recarregarTudo = async () => { await Promise.all([carregar(), recarregarFicha()]); };
  const abrir = (id: string) => { sujo.current = false; setSel(id); window.scrollTo({ top: 0 }); };
  const voltar = () => { if (sujo.current && !confirm("Há alterações no checklist que não foram salvas. Voltar para a lista mesmo assim?")) return; sujo.current = false; ultimoAberto.current = null; setSel(null); carregar(); };

  if (erro && !eu) return <section className="view active"><div className="empty">{erro}</div></section>;
  if (!eu) return <section className="view active"><div className="empty">Carregando…</div></section>;
  if (!eu.projetista && !eu.podeTodos) return <section className="view active"><div className="view-head"><div><h2>Área do projetista</h2></div></div>
    <div className="card" style={{ padding: 18 }}>Seu usuário tem o acesso de projetista do checklist, mas o nome dele não bate com nenhum projetista da agenda do checklist. Peça para a Gestão conferir o nome no cadastro (tem que ser igual ao da lista de projetistas da agenda).</div></section>;

  // o cliente aberto NÃO some do meio do trabalho: se a lista recarregar (ou o filtro de projetista mudar) e
  // ele não vier, a ficha continua na tela com o que já estava carregado, avisando o motivo.
  const achado = sel ? (lista || []).find(c => c.id === sel) : null;
  if (achado) ultimoAberto.current = achado;
  // O guardado só serve se for O MESMO cliente que está aberto. Antes servia qualquer um, e
  // isso travava a tela: ao abrir um cliente que não estava na lista carregada (lista ainda
  // chegando, ou fora do filtro do projetista), a base virava o cliente ANTERIOR. Aí a ficha
  // voltava com o id do cliente novo, nunca batia com a base, e ficava em "Carregando a ficha
  // de <cliente anterior>…" para sempre — com o nome errado na tela.
  const guardado = sel && ultimoAberto.current?.id === sel ? ultimoAberto.current : null;
  const base = achado || guardado;
  // A lista vem sem o termo. Os estados da ficha (ambientes, conferência, ferragens...) são
  // semeados UMA vez, no mount. Se ela montasse antes do termo chegar, abriria com tudo vazio:
  // "Ambientes não escritos", conferência desmarcada, e um Salvar por cima apagaria o trabalho.
  // Por isso a ficha só monta depois que a busca termina — deu certo ou deu erro.
  const fichaPronta = !!(base && ficha && ficha.id === base.id);
  const termoCarregado = fichaPronta && !ficha.falhou;
  const atual = fichaPronta
    ? { ...base, termo: ficha.termo ?? base.termo, historico: ficha.historico ?? base.historico, telefones: ficha.telefones ?? base.telefones }
    : base;
  const foraDoFiltro = !!(sel && !achado && lista);
  // Cliente aberto que não está na lista carregada: antes caía num "Carregando…" eterno com o
  // nome de outro cliente. Agora diz o que houve e dá saída.
  if (sel && !base) return (
    <section className="view active pj" id="view-projetista-ck">
      <style>{CSS}</style>
      <div className="pjtop"><button className="btn sm" onClick={voltar}>← Voltar para a lista</button></div>
      <div className="card" style={{ padding: 24, textAlign: "center" }}>
        {!lista ? "Carregando a agenda…" : <>
          Este checklist não está na agenda carregada{eu.podeTodos && proj !== "*" ? " do projetista " + proj : ""}.
          <div style={{ marginTop: 10, display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            {eu.podeTodos && proj !== "*" && <button className="btn sm" onClick={() => { try { localStorage.setItem("a360-ck-proj", "*"); } catch { /* */ } setProj("*"); }}>Ver todos os projetistas</button>}
            <button className="btn sm" onClick={() => carregar()}>Recarregar a agenda</button>
          </div>
        </>}
      </div>
    </section>
  );
  // ---------- cliente aberto: ficha em tela cheia ----------
  if (atual) return (
    <section className="view active pj" id="view-projetista-ck">
      <style>{CSS}</style>
      <div className="pjtop">
        <button className="btn sm" onClick={voltar}>← Voltar para a lista</button>
        <span className="sub">{eu.podeTodos ? "Projetista: " + proj : "Minha agenda de checklist"}</span>
      </div>
      {foraDoFiltro && <div className="alert" style={{ marginBottom: 10 }}>⚠️ Este cliente não aparece no filtro atual{eu.podeTodos && proj !== "*" ? " (projetista " + proj + ")" : ""} — o checklist dele continua aberto aqui e pode ser preenchido normalmente.{eu.podeTodos && proj !== "*" && <> <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => { try { localStorage.setItem("a360-ck-proj", "*"); } catch { /* */ } setProj("*"); }}>Ver todos os projetistas</button></>}</div>}
      {fichaPronta
        ? <Ficha key={atual.id} c={atual} proj={proj} recarregar={recarregarTudo} setSujo={(v: boolean) => (sujo.current = v)} toast={toast} termoCarregado={termoCarregado} />
        : <div className="card" style={{ padding: 24, textAlign: "center" }}>
            Carregando a ficha de {atual.cliente}…
            {/* saída para quando a busca não volta: sem isto a tela ficava presa aqui */}
            <div style={{ marginTop: 10 }}>
              <button className="btn sm" onClick={() => { setFicha(null); recarregarFicha(); }}>Tentar de novo</button>
            </div>
          </div>}
    </section>
  );

  if (verAgenda) return <section className="view active pj" id="view-projetista-ck"><style>{CSS}</style>
    <div className="pjtop"><button className="btn sm" onClick={() => setVerAgenda(false)}>← Voltar para a lista</button><h2 style={{ marginLeft: 6 }}>Agenda geral do checklist</h2><span className="sub">todos os projetistas · só visualização</span></div>
    <AgendaGeral eu={eu.projetista} /></section>;

  // ---------- tela inicial: visão geral ----------
  const naoRes = doDia.filter(e => !e.reserva);
  const dLonga = dia === hj ? "Hoje" : (() => { const d = parseData(dia + "T12:00"); return cap(DIAS[d.getDay()]) + ", " + d.toLocaleDateString("pt-BR"); })();
  const qn = semAcento(q.trim()), qd = q.replace(/\D/g, "");
  const achados = !qn ? [] : (lista || []).filter(c => semAcento(c.cliente).includes(qn) || (qd.length >= 3 && (String(c.pedido || "").includes(qd) || String(c.telefone || "").replace(/\D/g, "").includes(qd) || String(c.telefone2 || "").replace(/\D/g, "").includes(qd))))
    .map(c => { const ds = diasDoProj(c, proj); const u = ds.find(d => d.slot.slice(0, 10) >= hj) || ds[ds.length - 1]; return u ? { c, ...u } : null; }).filter(Boolean) as typeof doDia;
  const itens = qn ? achados : aba === "dia" ? doDia : aba === "prox" ? proximos : aba === "fin" ? pendentes : realizados;
  const vazio = qn ? "Nenhum cliente encontrado para “" + q + "” (busca nos últimos 45 dias e próximos 60)." : aba === "dia" ? "Nenhum checklist neste dia." : aba === "prox" ? "Nenhum checklist nos próximos dias." : aba === "fin" ? "Nada para finalizar. 👏" : "Nenhum checklist realizado com termo ainda.";
  return (
    <section className="view active pj" id="view-projetista-ck">
      <style>{CSS}</style>
      <div className="pjtop" style={{ alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h2>Área do projetista</h2>
          <div className="sub" style={{ marginTop: 4, maxWidth: 620 }}>Os clientes do checklist {eu.podeTodos ? (proj === "*" ? "de todos os projetistas" : "de " + proj) : "da sua agenda"}. Clique em <b>Fazer checklist</b> para abrir o cliente: arquivos da venda, medição e as etapas do checklist (sem valores).</div>
        </div>
        {eu.podeTodos && <select value={proj} onChange={e => { setSel(null); setProj(e.target.value); try { localStorage.setItem("a360-ck-proj", e.target.value); } catch { /* */ } }} style={{ width: "auto", minWidth: 200 }} title="Projetista (Gestão / setor Checklist)">
          <option value="*">👥 Todos os projetistas</option>
          {eu.projetistas.map(n => <option key={n} value={n}>{n}{n === eu.projetista ? " (eu)" : ""}</option>)}</select>}
        <button className="btn sm" onClick={() => setVerAgenda(true)} title="Agenda de todos os projetistas (só visualização)">📅 Agenda geral</button>
        <button className="btn sm" onClick={() => setFechDia(d => !d)} title="O resumo do dia para levar ao financeiro">🧾 Fechamento do dia</button>
        <button className="btn ghost sm" onClick={() => carregar()} title="Atualizar">↻ Atualizar</button>
      </div>
      {fechDia && <FechamentoDoDia dia={hj} proj={proj === "*" ? "" : proj} toast={toast} fechar={() => setFechDia(false)} />}
      <input className="pjbusca" value={q} onChange={e => setQ(e.target.value)} placeholder="🔎 Buscar cliente por nome, nº da venda ou telefone" />
      {qn ? <div className="sub" style={{ margin: "-4px 0 10px" }}>{achados.length} cliente{achados.length === 1 ? "" : "s"} encontrado{achados.length === 1 ? "" : "s"} · <button className="lk" onClick={() => setQ("")}>limpar busca</button></div> : <>
      <div className="pjkpis">
        <div className="pjkpi" onClick={() => { setDia(hj); setAba("dia"); }}><b>{doDia.filter(e => !e.reserva).length}</b><span>{dia === hj ? "hoje" : "no dia " + ddmm(dia)}</span></div>
        <div className="pjkpi" onClick={() => setAba("prox")}><b>{proximos.filter(e => !e.reserva).length}</b><span>próximos</span></div>
        <div className={"pjkpi" + (pendentes.length ? " alerta" : "")} onClick={() => setAba("fin")}><b>{pendentes.length}</b><span>a finalizar</span></div>
        <div className="pjkpi" onClick={() => setAba("real")}><b>{realizados.length}</b><span>realizados com termo</span></div>
      </div>
      <div className="pjtabs">
        <button className={aba === "dia" ? "on" : ""} onClick={() => setAba("dia")}>{dLonga} ({doDia.length})</button>
        <button className={aba === "prox" ? "on" : ""} onClick={() => setAba("prox")}>Próximos ({proximos.length})</button>
        <button className={aba === "fin" ? "on" : ""} onClick={() => setAba("fin")}>A finalizar ({pendentes.length})</button>
        <button className={aba === "real" ? "on" : ""} onClick={() => setAba("real")}>Realizados ({realizados.length})</button>
        {aba === "dia" && <span className="nav" style={{ marginLeft: 8 }}>
          <button onClick={() => setDia(somaDias(dia, -1))} title="Dia anterior">◀</button>
          {/* calendário: para alcançar um dia distante sem clicar dia a dia na seta */}
          <input type="date" className="pjdata" value={dia} max="2099-12-31"
            title="Escolher a data no calendário"
            onChange={e => { if (e.target.value) setDia(e.target.value); }} />
          <button onClick={() => setDia(hj)} title="Voltar para hoje">Hoje</button>
          <button onClick={() => setDia(somaDias(dia, 1))} title="Próximo dia">▶</button></span>}
        {aba === "dia" && naoRes.length > 0 && <span className="sub" style={{ marginLeft: 8 }}>{naoRes.filter(e => e.c.confirmacao === "confirmada").length} de {naoRes.length} com presença confirmada</span>}
      </div>
      </>}
      {lista === null ? <div className="empty">Carregando…</div>
        : itens.length ? <div className="pjrows">{itens.map(e => <LinhaCliente key={e.c.id + e.slot} e={e} hj={hj} segura={segura} todos={proj === "*"} onAbrir={() => abrir(e.c.id)} />)}</div>
        : <div className="cardx" style={{ padding: 26, textAlign: "center", color: "var(--ink-faint)" }}>{vazio}</div>}
      {erro && <div className="empty">{erro}</div>}
    </section>
  );
}

/** 🧾 Fechamento do dia: o resumo que o projetista leva ao financeiro no fim do expediente.
 *  São duas aprovações lá: liberar a venda do cliente e pagar a comissão da recuperação.
 *  Fica aqui, na agenda dele, porque é aqui que ele termina o dia. */
function FechamentoDoDia({ dia, proj, toast, fechar }: { dia: string; proj: string; toast: (m: string) => void; fechar: () => void }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { A.ckRecupLista(dia, dia, proj || undefined).then(setD).catch((e: any) => { toast(e.message); setD({ linhas: [] }); }); }, [dia, proj]);
  const l: any[] = d?.linhas || [];
  const brl = (v: any) => v == null ? "—" : "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const soma = (k: string) => l.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const imprimir = () => {
    const w = window.open("", "_blank");
    if (!w) { toast("Libere as janelas (pop-up) do navegador para imprimir"); return; }
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Fechamento ${fmtDate(dia)}</title><style>
@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{margin:0;font:9pt/1.3 Arial,Helvetica,sans-serif;color:#111}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:5px;margin-bottom:6px}header b{font-size:13pt}header span{font-size:9pt;color:#444}
.sub{font-size:8.6pt;color:#444;margin-bottom:8px}
table{width:100%;border-collapse:collapse;font-size:8.4pt}th,td{border:1px solid #888;padding:3px 5px}th{background:#f3f3f3;text-align:left;font-size:7.8pt}
td.n{text-align:right;white-space:nowrap}tfoot td{font-weight:700;background:#f3f3f3}
.ass{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:16mm;font-size:8.6pt;text-align:center}.ass div{border-top:1px solid #111;padding-top:3px}
</style></head><body>
<header><b>ALIANÇA MÓVEIS</b><span>Fechamento do dia · checklist · ${fmtDate(dia)}${proj ? " · " + proj : ""}</span></header>
<div class="sub">O financeiro confere duas coisas nesta folha: <b>liberar a venda de cada cliente</b> e <b>aprovar a comissão da recuperação</b> do projetista.</div>
<table><thead><tr><th>Cliente</th><th>CPF</th><th>Venda</th><th>Projetista</th><th>Cupom</th><th>Projeto final</th><th>Diferença</th><th>Recuperado</th><th>Comissão</th><th>Venda liberada</th></tr></thead>
<tbody>${l.map(x => `<tr><td>${x.cliente}</td><td>${String(x.cpf || "").replace(/\D/g, "") || "—"}</td><td>${x.venda || "—"}</td><td>${x.projetista}</td>
<td class="n">${brl(x.valorInicial)}</td><td class="n">${brl(x.valorFinal)}</td><td class="n">${brl(x.diferenca)}</td><td class="n">${brl(x.recuperado)}</td><td class="n">${brl(x.comissao)}</td><td></td></tr>`).join("")}</tbody>
<tfoot><tr><td colspan="6">Total · ${l.length} cliente(s)</td><td class="n">${brl(soma("diferenca"))}</td><td class="n">${brl(soma("recuperado"))}</td><td class="n">${brl(soma("comissao"))}</td><td></td></tr></tfoot></table>
<div class="ass"><div>Checklist${proj ? " · " + proj : ""}</div><div>Financeiro — conferido e aprovado</div></div>
</body></html>`);
    w.document.close(); setTimeout(() => w.print(), 400);
  };
  return <div className="box" style={{ margin: "0 0 12px" }}>
    <h4 style={{ display: "flex", alignItems: "center", gap: 8 }}>🧾 Fechamento do dia · {fmtDate(dia)}
      <button type="button" className="lk" style={{ marginLeft: "auto" }} onClick={fechar}>fechar ✕</button></h4>
    {d === null ? <div className="hint">Carregando…</div> : !l.length
      ? <div className="hint">Nenhuma recuperação informada hoje. Ela é informada na etapa 5 de cada checklist, ao finalizar o atendimento.</div>
      : <>
        <div style={{ overflowX: "auto" }}><table className="pjv-tab">
          <thead><tr><th>Cliente</th><th>Venda</th><th className="n">Cupom</th><th className="n">Projeto final</th><th className="n">Recuperado</th><th className="n">Comissão</th></tr></thead>
          <tbody>{l.map((x: any) => <tr key={x.chamado}><td>{x.cliente}</td><td>{x.venda || "—"}</td>
            <td className="n">{brl(x.valorInicial)}</td><td className="n">{brl(x.valorFinal)}</td><td className="n">{brl(x.recuperado)}</td>
            <td className="n"><b>{brl(x.comissao)}</b></td></tr>)}</tbody>
          <tfoot><tr><td colSpan={4}>{l.length} cliente(s)</td><td className="n">{brl(soma("recuperado"))}</td><td className="n">{brl(soma("comissao"))}</td></tr></tfoot>
        </table></div>
        <button type="button" className="btn primary sm" style={{ marginTop: 10 }} onClick={imprimir}>🖨 Imprimir para levar ao financeiro</button>
        <div className="hint" style={{ marginTop: 6 }}>Na folha o financeiro confere as duas coisas: liberar a venda de cada cliente e aprovar a comissão.</div>
      </>}
  </div>;
}

/** linha da tela inicial (cartão largo: data · cliente · selos · botões) */
function LinhaCliente({ e, hj, segura, todos, onAbrir }: { e: any; hj: string; segura: number; todos?: boolean; onAbrir: () => void }) {
  const c = e.c, t = c.termo || {}, d = e.slot.slice(0, 10);
  const ambs = (t.ambientes || []).map((a: any) => a.nome).filter(Boolean);
  const tel = sanitizeWhats(c.telefone || c.telefone2 || "");
  const rot = d === hj ? "HOJE" : d === somaDias(hj, 1) ? "AMANHÃ" : d === somaDias(hj, -1) ? "ONTEM" : DIAS[parseData(d + "T12:00").getDay()].slice(0, 3).toUpperCase();
  const cor = e.reserva ? "#c98a12" : feito(c) ? "#3f8f4f" : d < hj ? "#b42318" : d === hj ? "#3f8f4f" : "var(--primary,#006A3E)";
  const lib = e.reserva && c.ultimoContato ? (() => { const x = new Date(c.ultimoContato); x.setDate(x.getDate() + segura); return x; })() : null;
  return <div className={"pjrow" + (e.reserva ? " res" : "")} style={{ ["--cor" as any]: cor }}>
    <div className="pjdata" style={{ background: cor }}><small>{rot}</small><b>{ddmm(d)}</b><span>{hm(e.slot)}</span></div>
    <div className="pjinfo">
      <div className="pjl1"><b>{c.cliente}</b><span className="pjtag">Venda {c.pedido}</span>{bairroCidade(c) && <span className="pjtag loc">📍 {bairroCidade(c)}</span>}{e.total > 1 && <span className="pjtag">dia {e.n}/{e.total}</span>}{todos && <span className="pjtag" style={{ background: "#efe9fb", color: "#5b3c99", borderColor: "transparent" }}>👷 {e.reserva ? c.propostaProjetista || c.projetista : c.projetista}</span>}</div>
      <div className="pjl2">{c.vendedor && <span>Vendedor <b>{cap(c.vendedor)}</b></span>}{(c.telefone || c.telefone2) && <span>Tel. <b>{fmtTel(c.telefone || c.telefone2)}</b></span>}<span>Duração <b>{fmtDur(e.dur)}</b></span>{ambs.length > 0 && <span>Ambientes <b>{ambs.join(", ")}</b></span>}</div>
      <div className="pjl3">
        {e.reserva ? <span className="pjpill p-w">⏳ Reserva · aguardando resposta{lib ? " · libera sozinha em " + fmtDateTime(lib.toISOString()) : ""}</span>
          : feito(c) ? <span className="pjpill p-ok">✅ Realizado{termoFinal(c) ? " · termo assinado" : " · falta o termo"}</span>
          : c.confirmacao === "confirmada" ? <span className="pjpill p-ok">✅ Presença confirmada</span> : <span className="pjpill p-w">⏳ Presença a confirmar</span>}
        {t.iniciadoEm && !feito(c) && <span className="pjpill p-b">⏱ em andamento</span>}
        {!e.reserva && (!c.medida ? <span className="pjpill p-g">⚠️ sem medição no 360</span> : c.medida.etapa !== "liberada" ? <span className="pjpill p-w">📐 {MEDIDA_CURTA[c.medida.etapa] || c.medida.etapa}</span> : null)}
        {c.encaixe && <span className="pjpill p-r">⚠️ encaixe</span>}
      </div>
    </div>
    <div className="pjacts">
      <button className="btn sm" style={{ background: "var(--primary,#006A3E)", color: "#fff", borderColor: "var(--primary,#006A3E)" }} onClick={onAbrir}>{e.reserva ? "👁 Ver" : feito(c) ? "📂 Abrir" : "📋 Fazer checklist"}</button>
      {/* o projetista não tem o WhatsApp do checklist no aparelho dele: abrir wa.me mandaria
          do número pessoal. Aqui ele conversa pelo número da loja, com a janela de 24h à vista. */}
      {tel && <BotaoConversa360 c={c} rotulo="💬 WhatsApp" />}
    </div>
  </div>;
}


// ---------------- cliente e venda (dados do Exact; valores só para o projetista — nunca saem na impressão do cliente) ----------------
const brl = (n: number | null | undefined) => n == null || isNaN(Number(n)) ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** CPF/CNPJ formatado (o Exact manda só os dígitos, às vezes com espaços) */
function fmtDoc(x: any) {
  const d = String(x || "").replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return d || "—";
}
/** Dados da venda vindos do Exact (cliente, venda, produtos, teto do projeto).
 *  Exportado porque quem AGENDA o checklist precisa ver o mesmo que o projetista vê, antes
 *  de marcar o horário — sem isso marca no escuro, sem saber o tamanho do projeto. */
export function DadosVenda({ d, carregando, erro, c }: { d: any; carregando: boolean; erro: string; c: any }) {
  const [verNeg, setVerNeg] = useState(false);
  const [verTeto, setVerTeto] = useState(false);
  if (carregando) return <div className="body" style={{ gridTemplateColumns: "1fr" }}><div className="empty">Buscando os dados da venda no Exact…</div></div>;
  if (!d) return <div className="body" style={{ gridTemplateColumns: "1fr" }}><div className="note">Não foi possível trazer os dados da venda do Exact{erro ? " (" + erro + ")" : ""}. Confira se a venda {c.pedido} já tem ticket de checklist no Exact.</div></div>;
  const v = d.venda || {}, cl = d.cliente || {}, ps: any[] = d.produtos || [];
  const cupom = ehCupomPlanejado;
  const { teto, nCupom, nPronta } = tetoVenda(d);
  // o Exact não mandou o desconto: o negociado é desconhecido, e o teto mostrado é só o bruto
  const semDesconto = v.descontoPct == null;
  const soma = (k: string, f?: (p: any) => boolean) => ps.filter(f || (() => true)).reduce((t, p) => t + (Number(p[k]) || 0), 0);
  const tetoCupons = soma("negociado", p => cupom(p.nome));
  const linha = (r: string, val: ReactNode) => <div className="pjv-l"><span>{r}</span><b>{val}</b></div>;
  // o valor negociado fica oculto: aparece só quando o projetista clica no olho (o bruto e os percentuais continuam à vista)
  const oculto = "•••••••";
  // negociado nulo = o Exact não deu o desconto. Diz isso, em vez de repetir o bruto.
  const neg = (n: number | null | undefined) => n == null ? "não informado pelo Exact" : verNeg ? brl(n) : oculto;
  const Olho = () => <button type="button" onClick={() => setVerNeg(v => !v)} title={verNeg ? "Ocultar os valores negociados" : "Mostrar os valores negociados"}
    style={{ background: "none", border: 0, cursor: "pointer", fontSize: 13, padding: "0 4px", opacity: .85 }}>{verNeg ? "🙈" : "👁"}</button>;
  // O teto também nasce oculto. A tela fica virada para o cliente durante o checklist, e um
  // número grande em destaque é lido como "o valor que eu tenho para gastar" — não é: é o
  // limite interno de conferência. O projetista abre quando precisa e fecha depois.
  const OlhoTeto = () => <button type="button" onClick={() => setVerTeto(x => !x)}
    title={verTeto ? "Ocultar o teto" : "Mostrar o teto (valor de conferência interna)"}
    style={{ background: "none", border: 0, cursor: "pointer", fontSize: 15, padding: "0 6px", opacity: .9, color: "#fff", verticalAlign: "middle" }}>{verTeto ? "🙈" : "👁"}</button>;
  return <div className="body" style={{ gridTemplateColumns: "minmax(0,1fr) 320px" }}>
    <style>{`.pj .pjv-card{display:block;border:1px solid var(--pj-l);border-radius:12px;padding:12px 14px;margin-bottom:14px;background:var(--pj-bg,#fff)}.pj .pjv-card h4{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.5px;color:var(--pj-s)}
.pj .pjv-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 18px}@media (max-width:900px){.pj .pjv-grid{grid-template-columns:1fr}}
.pj .pjv-l{display:flex;flex-direction:column;font-size:12.5px}.pj .pjv-l span{color:var(--pj-f);font-size:11.5px}.pj .pjv-l b{font-weight:600}
.pj .pjv-teto{border-radius:12px;padding:14px 16px;background:linear-gradient(135deg,#06402A,#006A3E);color:#fff;margin-bottom:14px}.pj .pjv-teto small{opacity:.85;font-weight:700;letter-spacing:.5px;text-transform:uppercase;font-size:11px}.pj .pjv-teto b{display:block;font-size:28px;margin:2px 0}.pj .pjv-teto div{font-size:12.5px;opacity:.92}.pj .pjv-teto .pjv-neg{margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,.25);font-size:13.5px;opacity:1}.pj .pjv-teto .pjv-neg b{display:inline;font-size:15px;margin:0}
.pj .pjv-tab{width:100%;border-collapse:collapse;font-size:13px}.pj .pjv-tab th{text-align:left;font-size:11.5px;color:var(--pj-s);background:var(--pj-l2);padding:7px 8px}.pj .pjv-tab td{padding:7px 8px;border-top:1px solid var(--pj-l2)}.pj .pjv-tab .n{text-align:right;white-space:nowrap}.pj .pjv-tab tfoot td{font-weight:800;border-top:2px solid var(--pj-l)}
.pj .pjv-tag{font-size:10.5px;font-weight:800;border-radius:999px;padding:1px 7px;margin-left:6px}.pj .pjv-tag.cp{background:#E0F5E9;color:#006A3E}.pj .pjv-tag.lp{background:#fff1dc;color:#8a5d00}`}</style>
    <div>
      <div className="pjv-card"><h4>👤 Cliente</h4><div className="pjv-grid">
        {linha("Nome", cl.nome || c.cliente)}{linha("CPF / CNPJ", fmtDoc(cl.cpf || c.clienteDoc))}{linha("Telefone", [cl.telefone, cl.telefone2].filter(Boolean).map(fmtTel).join(" / ") || "—")}
        {linha("E-mail", cl.email || "—")}
        <div style={{ gridColumn: "1/-1" }}>{linha("Endereço (Exact)", (cl.endereco || "—") + (cl.cep ? " · CEP " + String(cl.cep).replace(/^(\d{5})(\d{3})$/, "$1-$2") : ""))}</div>
      </div></div>
      <div className="pjv-card"><h4>🧾 Venda</h4><div className="pjv-grid">
        {linha("Código da venda", v.codigo || c.pedido)}{linha("Código do ticket", v.ticket ?? "—")}{linha("Vendedor", cap(v.vendedor || c.vendedor || "") || "—")}
        {linha("Situação no Exact", v.situacao || "—")}{linha("Situação da venda", v.situacaoVenda || "—")}{linha("100% promissória", v.promissoria100 ? "Sim" : "Não")}
        {linha("Valor total bruto", brl(v.bruto))}{linha(<>Valor total negociado <Olho /></> as any, neg(v.negociado))}{linha("Percentual de desconto", v.descontoPct == null ? "—" : String(v.descontoPct).replace(".", ",") + " %")}
        {v.obraEmAndamento && <div style={{ gridColumn: "1/-1", color: "#8a5d00", fontWeight: 700 }}>⚠️ Cliente com obra em andamento</div>}
      </div></div>
      <div className="pjv-card"><h4>📦 Produtos da venda <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 600 }}>· {nCupom} cupo{nCupom === 1 ? "m" : "ns"} de planejado{nPronta ? " · " + nPronta + " de linha pronta" : ""}</span></h4>
        {ps.length ? <div style={{ overflowX: "auto" }}><table className="pjv-tab"><thead><tr><th>Nome</th><th className="n">Qtd</th><th className="n">Vlr unit.</th><th className="n">Vlr total</th><th className="n">Vlr negociado <Olho /></th></tr></thead>
          <tbody>{ps.map((p, i) => <tr key={i}><td>{p.nome}<span className={"pjv-tag " + (cupom(p.nome) ? "cp" : "lp")}>{cupom(p.nome) ? "planejado" : "linha pronta"}</span></td><td className="n">{p.qtd}</td><td className="n">{brl(p.unitario)}</td><td className="n">{brl(p.total)}</td><td className="n"><b>{neg(p.negociado)}</b></td></tr>)}</tbody>
          <tfoot><tr><td>Total</td><td className="n">{ps.reduce((t, p) => t + (Number(p.qtd) || 0), 0)}</td><td /><td className="n">{brl(soma("total"))}</td><td className="n">{neg(soma("negociado"))}</td></tr></tfoot></table></div>
          : <div className="note">O Exact não trouxe produtos para esta venda.</div>}
      </div>
    </div>
    <div>
      <div className="pjv-teto" style={semDesconto ? { borderColor: "var(--warn)" } : undefined}><small>Teto para o projeto final (valor bruto)</small>
        <b>{verTeto ? brl(teto) : oculto}<OlhoTeto /></b>
        {/* Sem o desconto não há teto confiável: o bruto é o valor de tabela, não o que o cliente pagou. */}
        {semDesconto && <div style={{ background: "var(--warn)", color: "#fff", borderRadius: 6, padding: "6px 8px", margin: "6px 0", fontWeight: 700, fontSize: 12.5 }}>
          ⚠️ Teto NÃO confirmado — o Exact não informou o desconto desta venda. Este valor é o bruto (tabela), não o que o cliente pagou.
          Confira o valor negociado no Exact antes de liberar o projeto.</div>}
        <div>{nCupom ? "Valor bruto dos cupons de planejado" + (nPronta ? " (sem a linha pronta)" : "") : "Valor bruto da venda"} — é o valor que se compara com o orçamento do Promob. O projeto final do checklist não pode passar disso; se o cliente pedir mudanças que aumentem o valor, a diferença precisa ser cobrada.</div>
        <div className="pjv-neg">Valor negociado: <b>{neg(semDesconto ? null : nCupom ? tetoCupons : v.negociado)}</b> <Olho />{v.descontoPct != null ? " · desconto " + String(v.descontoPct).replace(".", ",") + " %" : ""}</div></div>
      <div className="box"><h4>Resumo</h4><div className="hist">
        <div>Bruto <b>{brl(v.bruto)}</b></div><div>Desconto <b>{v.descontoPct == null ? "—" : String(v.descontoPct).replace(".", ",") + " %"}</b></div><div>Negociado <b>{neg(v.negociado)}</b> <Olho /></div>
        {nPronta > 0 && <div>Linha pronta (negociado) <b>{neg(semDesconto ? null : soma("negociado", p => !cupom(p.nome)))}</b></div>}</div></div>
      <div className="hint">🔒 Valores só para conferência interna do checklist. Não aparecem na impressão nem em nada que vai para o cliente.</div>
    </div>
  </div>;
}


// ---------------- agenda geral (todos os projetistas) — SÓ LEITURA: o projetista vê, não edita ----------------
function AgendaGeral({ eu }: { eu: string | null }) {
  const hj = hojeISO();
  const [dia, setDia] = useState(hj);
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { setD(null); setErro("");
    sb.rpc("ck_agenda_geral", { p_de: dia, p_ate: dia }).then(({ data, error }: any) => { if (error) setErro(error.message); else setD(data); }); }, [dia]);
  const H0 = 8, H1 = 20, PX = 54;
  const min = (iso: string) => { const [h, m] = iso.slice(11, 16).split(":").map(Number); return h * 60 + m; };
  const top = (m: number) => (Math.max(H0 * 60, Math.min(H1 * 60, m)) - H0 * 60) / 60 * PX;
  const projs: string[] = d ? [...(d.projetistas || [])].sort((a: string, b: string) => (a === eu ? -1 : b === eu ? 1 : 0)) : [];
  const evs: any[] = d?.eventos || [], bls: any[] = d?.bloqueios || [];
  const dl = (() => { const x = parseData(dia + "T12:00"); return cap(DIAS[x.getDay()]) + ", " + x.toLocaleDateString("pt-BR"); })();
  const cor = (t: string) => t === "res" ? { background: "#ffe8a3", color: "#6b4a00", border: "1.5px dashed #c98a12" } : t === "feito" ? { background: "#e6f4e9", color: "#2f6f3c", border: "1px solid #9fc5a8" } : { background: "var(--primary,#006A3E)", color: "#fff", border: "0" };
  return <div>
    <div className="pjtop">
      <span className="nav"><button onClick={() => setDia(somaDias(dia, -1))} title="Dia anterior">◀</button>
        <input type="date" className="pjdata" value={dia} max="2099-12-31" title="Escolher a data no calendário"
          onChange={e => { if (e.target.value) setDia(e.target.value); }} />
        <button onClick={() => setDia(hj)} title="Voltar para hoje">Hoje</button>
        <button onClick={() => setDia(somaDias(dia, 1))} title="Próximo dia">▶</button></span>
      <b>{dl}</b>
      <span className="pjchip b">{evs.filter(e => e.tipo !== "res").length} atendimento{evs.filter(e => e.tipo !== "res").length === 1 ? "" : "s"}</span>
      {evs.some(e => e.tipo === "res") && <span className="pjchip w">{evs.filter(e => e.tipo === "res").length} reserva(s)</span>}
      <span className="sub">🔒 Só visualização — para mudar a agenda, fale com o suporte do checklist.</span>
    </div>
    {erro ? <div className="empty">{erro}</div> : !d ? <div className="empty">Carregando…</div> :
    <div className="cardx" style={{ overflowX: "auto", padding: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: `52px repeat(${projs.length}, minmax(130px, 1fr))`, minWidth: 52 + projs.length * 130 }}>
        <div />
        {projs.map(p => <div key={p} style={{ textAlign: "center", fontWeight: 800, padding: "6px 4px", borderBottom: "2px solid var(--pj-l)", color: p === eu ? "var(--primary,#006A3E)" : undefined }}>{p}{p === eu ? " (eu)" : ""}</div>)}
        <div style={{ position: "relative", height: (H1 - H0) * PX }}>
          {Array.from({ length: H1 - H0 + 1 }, (_, i) => <div key={i} style={{ position: "absolute", top: i * PX - 7, right: 6, fontSize: 11, color: "var(--pj-f)" }}>{String(H0 + i).padStart(2, "0")}:00</div>)}
        </div>
        {projs.map(p => <div key={p} style={{ position: "relative", height: (H1 - H0) * PX, borderLeft: "1px solid var(--pj-l2)", background: `repeating-linear-gradient(to bottom, transparent 0, transparent ${PX - 1}px, var(--pj-l2) ${PX - 1}px, var(--pj-l2) ${PX}px)` }}>
          {bls.filter(b => b.proj === p || !b.proj).map((b, i) => { const ini = b.inicio.slice(0, 10) < dia ? H0 * 60 : min(b.inicio), fim = b.fim.slice(0, 10) > dia ? H1 * 60 : min(b.fim);
            return <div key={"b" + i} title={b.motivo} style={{ position: "absolute", left: 2, right: 2, top: top(ini), height: Math.max(18, top(fim) - top(ini)), borderRadius: 6, background: "repeating-linear-gradient(45deg,#D5EADD,#D5EADD 6px,#D5EADD 6px,#D5EADD 12px)", color: "#486356", fontSize: 11.5, fontWeight: 700, padding: "3px 6px", overflow: "hidden" }}>🔒 {b.motivo || "Bloqueado"}</div>; })}
          {evs.filter(e => e.proj === p).map((e, i) => { const ini = min(e.inicio), fim = ini + (Number(e.dur) || 120);
            return <div key={i} title={e.cliente + " · venda " + e.pedido} style={{ position: "absolute", left: 3, right: 3, top: top(ini) + 1, height: Math.max(22, top(fim) - top(ini) - 2), borderRadius: 7, padding: "4px 7px", fontSize: 11.5, lineHeight: 1.25, overflow: "hidden", ...cor(e.tipo) }}>
              <b>{e.inicio.slice(11, 16)}</b> {e.tipo === "res" ? "⏳ reserva" : e.tipo === "feito" ? "✅" : ""}{e.encaixe ? " ⚠️ encaixe" : ""}<br /><b>{e.cliente}</b><br />Venda {e.pedido}{e.total > 1 ? " · dia " + e.n + "/" + e.total : ""}{[e.bairro, e.cidade].filter(Boolean).length ? <><br />{[cap(e.bairro), cap(e.cidade)].filter(Boolean).join(", ")}</> : null}
            </div>; })}
        </div>)}
      </div>
    </div>}
    <div className="hint" style={{ marginTop: 8 }}>Azul: agendado · verde: realizado · amarelo tracejado: reserva (horário oferecido, aguardando o cliente) · cinza listrado: bloqueio.</div>
  </div>;
}

// ---------------- ficha do cliente ----------------
type Img = { fonte: string; id?: string; url?: string; path?: string; nome: string };
type Amb = AmbTermo & { _k: string; origem?: string; escritoPor?: string; codigos?: string[]; ficha?: Record<string, boolean | null>; fichaObs?: string; obs?: string; imagens?: Img[]; listagens?: string[]; itensDe?: string | null; termo?: TermoAmb | null };

/** Botão de falta do cliente, no rodapé da ficha do projetista. */
function NaoCompareceu({ c, recarregar, toast, ocupado }: any) {
  const [indo, setIndo] = useState(false);
  const faltas = Number(c.naoCompareceuVezes || 0);
  const marcar = async () => {
    const quando = c.agendadoPara ? fmtDateTime(c.agendadoPara) : "a visita de hoje";
    if (!confirm(`O cliente ${c.cliente} NÃO COMPARECEU em ${quando}?\n\n`
      + "O atendimento volta para a fila de agendar, marcado como falta, e o horário deixa de ficar reservado.\n\n"
      + "Confirma que o cliente realmente não apareceu?")) return;
    const obs = prompt("Quer registrar alguma observação? (opcional)\n\nEx.: liguei duas vezes, não atendeu.", "") ?? "";
    setIndo(true);
    try {
      const r: any = await A.ckNaoCompareceu(c.id, obs);
      toast("🚫 Falta registrada — " + c.cliente + " voltou para a fila de agendar"
        + (r?.vezes > 1 ? " (" + r.vezes + "ª falta)" : ""));
      await recarregar();
    } catch (e: any) { toast(e.message); } finally { setIndo(false); }
  };
  return (
    <div style={{ margin: "10px 0 0", padding: "9px 12px", borderRadius: 8, border: "1px solid var(--danger)",
      background: "rgba(200,40,40,.05)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <button className="btn sm" style={{ background: "var(--danger)", color: "#fff", borderColor: "var(--danger)", fontWeight: 700 }}
        disabled={indo || ocupado} onClick={marcar}>🚫 Cliente não compareceu</button>
      <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
        Volta para a fila de agendar e libera o horário.
        {faltas > 0 && <b style={{ color: "var(--danger)" }}> Este cliente já faltou {faltas} {faltas === 1 ? "vez" : "vezes"}.</b>}
      </span>
    </div>
  );
}

function Ficha({ c, proj, recarregar, setSujo, toast, termoCarregado = true }: { c: any; proj: string; recarregar: () => any; setSujo: (v: boolean) => void; toast: (m: string) => void; termoCarregado?: boolean }) {
  const { R, setModal } = useApp() as any;
  const me = R?.me?.()?.nome ? primeiroNome(R.me().nome) : proj;
  const t0 = c.termo || {};
  const [aba, setAba] = useState<"dados" | "venda" | "medicao" | "checklist" | "historico" | "p3d">(t0.iniciadoEm && !termoFinal(c) ? "checklist" : "dados");
  const [arqs, setArqs] = useState<Arqs | null>(null);
  const [arqErro, setArqErro] = useState("");
  const setVer = (a: any, lista?: any[]) => setModal(<Visualizar a={a} c={c} lista={lista} onFechar={() => setModal(null)} />);
  // estado do checklist (só os ambientes e a conferência ficam aqui; impressão/assinado/realizado vêm do banco)
  const [ambs, setAmbs] = useState<Amb[]>(() => (t0.ambientes || []).map((a: any) => ({ ...a, cor: /^(cód\.)/i.test(a.cor || "") ? "" : a.cor, _k: novaChave() })));
  const [confirmados, setConfirmados] = useState<boolean>(!!t0.ambientesConfirmados);
  const [naoInc, setNaoInc] = useState<string[]>(t0.naoInclusos || NAO_INCLUSOS_PADRAO);
  const [obs, setObs] = useState<string>(t0.obs || "");
  const [ferragens, setFerragens] = useState<string[]>(t0.ferragens || []);
  const [arquivos, setArquivos] = useState<string[]>(t0.arquivos || []);
  const [meta, setMeta] = useState<any>(t0.listagem || {});
  const [imgsProj, setImgsProj] = useState<Img[]>(t0.imagensProjeto || []);
  // contrato com assinatura online (link + QR Code)
  const [ct, setCt] = useState<any>(null);
  // ambientes que já saíram em contrato ASSINADO deste cliente (vem da função "contrato")
  const [ambFechados, setAmbFechados] = useState<string[]>([]);
  const verContrato = () => A.ckContrato("status", c.id).then(r => {
    setCt(r.contrato); setAmbFechados(Array.isArray(r.ambientesFechados) ? r.ambientesFechados : []);
    return r.contrato; }).catch(() => null);
  useEffect(() => { verContrato(); }, [c.id]);
  const [mudou, _setMudou] = useState(false);
  const setMudou = (v: boolean) => { _setMudou(v); setSujo(v); };
  const [ocupado, setOcupado] = useState("");

  const carregarArqs = (irmas = false) => { setArqErro(""); return A.ckArquivos(c.id, irmas).then(setArqs).catch((e: any) => { setArqErro(e.message); setArqs({ venda: [], medicao: [], m360: [], ck: [], outrosTicket: [], avisos: [], ticketId: null, irmas: [] }); }); };
  useEffect(() => { carregarArqs(); }, [c.id]);
  useEffect(() => () => setSujo(false), []);

  const dados = (extra: any = {}) => ({
    ambientes: ambs.map(({ _k, ...a }) => ({ ...a, nome: a.nome.trim(), conferir: conferirAmb(a) })),
    ambientesConfirmados: confirmados, naoInclusos: naoInc, obs, ferragens, arquivos, listagem: meta, imagensProjeto: imgsProj.map(({ url, ...x }: any) => x), ...extra,
  });
  async function salvar(acao: "salvar" | "iniciar" | "impressao" | "assinado" | "realizado" | "reabrir" = "salvar", extra: any = {}, ok = "Checklist salvo") {
    // sem o termo carregado os estados abaixo estao vazios e este salvar apagaria o que ja existe
    if (!termoCarregado) { toast("A ficha deste cliente não carregou por completo. Atualize a tela antes de salvar — assim nada do que já foi preenchido se perde."); return false; }
    setOcupado(acao);
    try { await A.ckProjetistaSalvar(c.id, dados(extra), acao); setMudou(false); if (ok) toast(ok); await recarregar(); return true; }
    catch (e: any) { toast(e.message || "Não foi possível salvar"); return false; }
    finally { setOcupado(""); }
  }

  // etapas
  const e1 = ambs.length > 0 && ambs.every(a => a.nome.trim()) && confirmados;
  const e2 = e1 && ambs.every(a => !conferirAmb(a).length && fichaOk(a));
  const e3 = !!t0.impressao || (!!ct && ct.status !== "expirado");
  const e4 = (t0.assinados || []).length > 0;
  const e5 = termoFinal(c);
  const etapaAtual = !e1 ? 1 : !e2 ? 2 : !e3 ? 3 : !e4 ? 4 : 5;
  const [etapa, setEtapa] = useState<number>(etapaAtual);
  // enquanto o link está com o cliente — e depois enquanto falta a assinatura do titular — confere a cada 4 s
  useEffect(() => {
    if (ct?.status !== "pendente" && ct?.status !== "aguardando_titular") return;
    const t = setInterval(async () => {
      const n = await verContrato();
      if (n?.status === "assinado") { toast("✍️ Contrato assinado pelo cliente!"); await recarregar(); setAba("checklist"); setEtapa(5); }
      else if (n?.status === "aguardando_titular" && ct?.status === "pendente") toast(`✍️ ${n.nome} assinou como representante — falta ${n.titular}`);
    }, 4000);
    return () => clearInterval(t);
  }, [ct?.status, ct?.token]);

  const ds = diasDoProj(c, proj);
  const ref = ds.find(d => d.slot.slice(0, 10) >= hojeISO()) || ds[ds.length - 1];
  const tels = [c.telefone, c.telefone2].filter(Boolean);
  const nArqVenda = arqs ? arqs.venda.length : null, nMed = arqs ? arqs.medicao.length + arqs.m360.length : null;
  const reserva = c.etapa === "aguardando";
  // projeto 3D: a partir de PROJETO3D_DESDE, sem o DXF anexado não finaliza
  const exige3d = hojeISO() >= PROJETO3D_DESDE;
  const [n3d, setN3d] = useState<number | null>(null);
  useEffect(() => { if (!exige3d) return; setN3d(null); A.promob3dContar(c.id).then(setN3d).catch(() => setN3d(0)); }, [c.id, exige3d]);
  const tem3d = !exige3d || (n3d || 0) > 0;
  const trava3d = PROJETO3D_OBRIGATORIO && exige3d;
  const podeRealizar = e3 && e4 && !e5 && (tem3d || !trava3d);

  async function marcarRealizado() {
    if (e3 && e4 && !tem3d && trava3d) { setAba("p3d"); toast("Anexe o projeto 3D (DXF do Promob) antes de finalizar"); return; }
    if (!podeRealizar) { setAba("checklist"); setEtapa(3); toast(!e3 ? "Gere o contrato para o cliente assinar" : "Falta o cliente assinar o contrato"); return; }
    if (!confirm(`Finalizar o atendimento de ${c.cliente} (checklist REALIZADO)?\n\nO checklist fica realizado no 360 e o contrato assinado fica guardado na ficha.`)) return;
    await salvar("realizado", {}, "Checklist realizado ✅");
  }

  return (
    <section className="cardx ficha">
      <div className="fh">
        <div style={{ flex: 1, minWidth: 260 }}><h3>{c.cliente}</h3>
          <div className="pjmeta">
            <div>Venda <b>{c.pedido}</b></div>
            <div>Horário <b>{ref ? ddmm(ref.slot) + " · " + hm(ref.slot) + "–" + fimDe(ref.slot, ref.dur) : "—"}</b>{ref && ref.total > 1 ? " (dia " + ref.n + "/" + ref.total + ")" : ""}</div>
            <div>Ambientes {ambs.length ? <b style={t0.ambientes?.length ? undefined : { color: "#8a5d00" }}>{ambs.length > 3 ? ambs.length + " · escritos pelo checklist" : ambs.map(a => a.nome || "—").join(", ")}</b> : <b style={{ color: "#8a5d00" }}>não escritos</b>}</div>
            <div>Tel <b>{tels.length ? tels.map(fmtTel).join(" / ") : "—"}</b></div>
            <div>Vendedor <b>{cap(c.vendedor || "") || "—"}</b></div>
            <div>Medição <b>{c.medida ? (MEDIDA_CURTA[c.medida.etapa] || c.medida.etapa) + (c.medida.medidor && c.medida.medidor !== "—" ? " · " + primeiroNome(c.medida.medidor) : "") : c.minhaVisita ? "Minha Visita" : "—"}</b></div>
            <div style={{ gridColumn: "1/-1" }}>📍 <b>{endereco(c) || arqs?.dados?.cliente?.endereco || (arqs === null ? "…" : "endereço não encontrado")}</b></div>
          </div></div>
        <div className="acts">
          {/* conversa pelo número da loja, não pelo celular do projetista */}
          {tels[0] && <BotaoConversa360 c={c} rotulo="💬 WhatsApp" />}
          {reserva ? <span className="selo" style={{ background: "#faf1df", color: "#8a5d00" }}>⏳ Reserva · aguardando o cliente</span>
            : e5 ? <><span className="selo" style={{ background: "#e6f4e9", color: "#3f8f4f" }}>✅ Realizado · {fmtDateTime(t0.finalizadoEm)}</span>
              <button className="btn sm" disabled={!!ocupado} title="Volta o checklist para ajustes (gerar contrato de novo, corrigir ambientes). O contrato assinado continua guardado."
                onClick={async () => { if (!confirm(`Reabrir o checklist de ${c.cliente}?\n\nEle volta para ajustes (dá para gerar o contrato de novo). O contrato já assinado continua guardado no histórico.`)) return; if (await salvar("reabrir", {}, "Checklist reaberto")) { setAba("checklist"); setEtapa(3); } }}>↺ Reabrir checklist</button></>
            : t0.iniciadoEm ? <span className="selo">⏱ Checklist em andamento · desde {hm(new Date(new Date(t0.iniciadoEm).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString())}</span>
            : <button className="btn primary sm" disabled={!!ocupado} onClick={async () => { if (await salvar("iniciar", {}, "Checklist iniciado")) { setAba("checklist"); setEtapa(1); } }}>▶ Iniciar checklist</button>}
          {!reserva && !e5 && <button className="btn sm" style={podeRealizar ? { background: "#3f8f4f", color: "#fff", borderColor: "#3f8f4f" } : { opacity: .55 }} title={podeRealizar ? "" : "Libera quando o cliente assinar o contrato"} disabled={!!ocupado} onClick={marcarRealizado}>✅ Marcar realizado</button>}
        </div>
      </div>
      {/* O projetista chega e não tem ninguém. Antes só havia finalizar um checklist que não
          aconteceu ou deixar agendado numa data vencida — nos dois casos o cliente sumia da
          fila sem ter sido atendido. Fica embaixo e em vermelho de propósito: é saída de
          exceção, não deve competir com "Iniciar checklist". */}
      {!reserva && !e5 && <NaoCompareceu c={c} recarregar={recarregar} toast={toast} ocupado={!!ocupado} />}
      <div className="tabs">
        <button className={"tab" + (aba === "dados" ? " on" : "")} onClick={() => setAba("dados")}>👤 Cliente e venda</button>
        <button className={"tab" + (aba === "venda" ? " on" : "")} onClick={() => setAba("venda")}>📁 Arquivos da venda{nArqVenda !== null && <span className="c">{nArqVenda}</span>}</button>
        <button className={"tab" + (aba === "medicao" ? " on" : "")} onClick={() => setAba("medicao")}>📐 Medição{nMed !== null && <span className="c">{nMed}</span>}</button>
        {!reserva && <button className={"tab" + (aba === "checklist" ? " on" : "")} onClick={() => setAba("checklist")}>✏️ Checklist<span className="c">{e5 ? "realizado" : "etapa " + etapaAtual + " de 5"}</span></button>}
        {exige3d && !reserva && <button className={"tab" + (aba === "p3d" ? " on" : "")} onClick={() => setAba("p3d")}>🧊 Projeto 3D<span className="c" style={n3d === 0 ? { background: "#e4002b", color: "#fff" } : undefined}>{n3d === null ? "…" : n3d ? "✓ " + n3d : "falta"}</span></button>}
        <button className={"tab" + (aba === "historico" ? " on" : "")} onClick={() => setAba("historico")}>🕘 Histórico</button>
      </div>

      {/* Exact fora do ar: a tela trabalha com a última cópia guardada no 360, com a data à vista */}
      {arqs?.espelhoEm && <div className="alerta" style={{ margin: "10px 14px 0", background: "var(--warn-bg)", borderColor: "var(--warn)" }}>
        ⚠️ <b>O Exact não está respondendo.</b> Estes dados são a <b>última cópia guardada no 360</b>, de {fmtDateTime(arqs.espelhoEm)}.
        Dá para trabalhar normal — só os arquivos que ficam no Exact não abrem até ele voltar, e o que você fizer agora sobe para lá depois.
        {!(arqs?.dados?.produtos || []).length && <> <b>Esta cópia é parcial:</b> tem o cliente e os valores da venda, mas não a lista de produtos/cupons.</>}
      </div>}
      {aba === "dados" && <DadosVenda d={arqs?.dados} carregando={arqs === null} erro={arqErro} c={c} />}

      {aba === "venda" && <div className="body">
        <div>
          <div className="sec">Arquivos da venda <span className="src p-b">vindos do Exact</span>
            {R?.ehGestao?.() && <button className="btn sm" style={{ marginLeft: "auto", textTransform: "none", letterSpacing: 0 }}
              onClick={() => setModal(<VisualizadorPromob id={c.id} onFechar={() => setModal(null)} />)}>🧊 Ver projeto em 3D</button>}</div>
          {arqs === null ? <div className="empty">Buscando os arquivos no Exact…</div> : <>
            {arqs.venda.length ? <div className="files">{arqs.venda.map((a, i) => <Arquivo key={a.fonte + a.id + i} a={a} c={c} onVer={() => setVer(a, arqs.venda)} />)}</div>
              : <div className="note" style={{ marginBottom: 18 }}>Nenhum arquivo da venda no Exact{arqs.avisos.length ? "" : " ainda"}.</div>}
            {arqs.ck.length > 0 && <><div className="sec">Anexados pelo checklist <span className="src p-g">no 360</span></div>
              <div className="files">{arqs.ck.map((a, i) => <Arquivo key={"ck" + i} a={a} c={c} onVer={() => setVer(a, arqs.ck)} />)}</div></>}
            <div className="sec">Medição {c.medida && <span className={"src " + (c.medida.etapa === "liberada" ? "p-ok" : "p-w")}>{MEDIDA_CURTA[c.medida.etapa] || c.medida.etapa}</span>}<span className="src p-g">Exact + medidas do 360</span>
              {(arqs.medicao.length + arqs.m360.length) > 0 && <button className="lk" style={{ marginLeft: "auto", textTransform: "none", letterSpacing: 0 }} onClick={() => setAba("medicao")}>ver todas ({arqs.medicao.length + arqs.m360.length}) →</button>}</div>
            {(() => { const fotos = [...arqs.medicao, ...arqs.m360].filter(a => a.tipo === "img"); return fotos.length ? <div className="pjmini">{fotos.slice(0, 6).map((a, i) => <Miniatura key={i} a={a} c={c} onClick={() => setVer(a, fotos)} />)}{fotos.length > 6 && <div className="th outro" style={{ fontSize: 13, fontWeight: 800 }} onClick={() => setAba("medicao")}>+{fotos.length - 6}</div>}</div> : <div className="note" style={{ marginBottom: 8 }}>⚠️ Sem fotos da medição.
              {(arqs.irmas || []).length > 0 && <> Este cliente tem outra venda no sistema — <button className="lk" style={{ textTransform: "none", letterSpacing: 0 }} onClick={() => setAba("medicao")}>veja a medição dela na aba Medição →</button></>}
            </div>; })()}
            <NotaMedida c={c} />
            {(arqs.avisos.length > 0 || arqErro) && <div className="hint" style={{ marginTop: 10 }}>{[arqErro, ...arqs.avisos].filter(Boolean).map((x, i) => <div key={i}>⚠️ {x}</div>)}</div>}
          </>}
        </div>
        <div>
          <div className="box"><h4>Ambiente pronto para montagem?</h4><div className="ck">
            {["Sem obra ou reforma em andamento", "Piso finalizado", "Pintura finalizada", "Gesso / elétrica finalizados"].map(x => <label key={x}><i className={c.ambiente === "pronto" ? "" : "no"}>{c.ambiente === "pronto" ? "✓" : ""}</i> {x}</label>)}</div>
            <div className="hint" style={{ marginTop: 4 }}>{c.ambiente === "pronto" ? "Confirmado pelo cliente no agendamento." : "Não confirmado no agendamento — pergunte ao cliente."}</div></div>
          <div className="box"><h4>Anexar do checklist</h4><Soltar multiplo texto={<>⬆ Arraste fotos, PDF ou .promob<br /><span style={{ fontWeight: 500, color: "var(--pj-s)" }}>fica no 360 e vai para o ticket no Exact</span></>}
            ocupado={ocupado === "subir"} onArquivos={async fs => { setOcupado("subir"); let ok = 0; for (const f of fs) { try {
              // .promob da Luciane (Promob Connect) exportado sem "Criar cópia do projeto" sai com ~1 KB: só a chave, sem o desenho
              if (/\.promob/i.test(f.name) && f.size < 8 * 1024) { toast(f.name + ": este .promob está vazio (" + Math.max(1, Math.round(f.size / 1024)) + " KB, só a chave do Promob Connect). Ele não abre no 3D nem serve para a montagem."); continue; }
              const r = await A.ckSubir(c.id, /\.promob/i.test(f.name) ? "promob" : "arquivo", f); ok++; if (!r.exact && r.exactErro && !/\.promob/i.test(f.name)) toast(f.name + ": guardado no 360, mas não foi para o Exact (" + r.exactErro.slice(0, 80) + ")"); } catch (e: any) { toast(e.message); } } setOcupado(""); if (ok) { toast(ok + " arquivo(s) anexado(s)"); carregarArqs(); } }} /></div>
          <CaixaHistorico c={c} n={4} />
        </div>
      </div>}

      {aba === "medicao" && <div className="body">
        <div>
          <div className="sec">Fotos da medição <span className="src p-ok">Exact</span></div>
          {arqs === null ? <div className="empty">Buscando no Exact…</div> : arqs.medicao.length ? <div className="files">{arqs.medicao.map((a, i) => <Arquivo key={i} a={a} c={c} onVer={() => setVer(a, [...arqs.medicao, ...arqs.m360])} />)}</div> : <div className="note" style={{ marginBottom: 18 }}>Nenhuma foto de medição no ticket do Exact.</div>}
          <div className="sec">Medidas do 360 <span className="src p-g">setor de medidas / Minha Visita</span></div>
          {arqs && arqs.m360.length > 0 && <div className="files">{arqs.m360.map((a, i) => <Arquivo key={i} a={a} c={c} onVer={() => setVer(a, [...arqs.medicao, ...arqs.m360])} />)}</div>}
          {arqs && <OutrasVendas c={c} arqs={arqs} recarregar={carregarArqs} setVer={setVer} />}
          <NotaMedida c={c} />
        </div>
        <div>
          <div className="box"><h4>Medição</h4><div className="pjhist">
            <div>Situação: <b>{c.medida ? (MEDIDA_CURTA[c.medida.etapa] || c.medida.etapa) : "sem medição no 360"}</b></div>
            {c.medida?.medidor && c.medida.medidor !== "—" && <div>Medidor: <b>{c.medida.medidor}</b></div>}
            {c.medidor && <div>Medidor (planilha): <b>{cap(c.medidor)}</b></div>}
            {c.minhaVisita && <div>🏠 Cliente Minha Visita: o consultor já esteve no local</div>}
          </div></div>
          <CaixaHistorico c={c} n={4} />
        </div>
      </div>}

      {aba === "checklist" && !reserva && <div className="body">
        <div>
          <div className="steps5">{[["Ambientes", "da venda", e1], ["Conferência", "e imagens", e2], ["Contrato", "link + QR Code", e3], ["Assinado", "pelo cliente", e4], ["Finalizar", "atendimento", e5]].map(([a, b, ok], i) =>
            <button key={i} className={"stp" + (etapa === i + 1 ? " on" : ok ? " done" : "")} onClick={() => setEtapa(i + 1)}><span>{ok && etapa !== i + 1 ? "✓" : i + 1}</span>{a}<br />{b}</button>)}</div>
          {etapa === 1 && <Etapa1 ambs={ambs} setAmbs={(f: any) => { setAmbs(f); setMudou(true); }} me={me} arqs={arqs} c={c} confirmados={confirmados} setConfirmados={(v: boolean) => { setConfirmados(v); setMudou(true); }} />}
          {etapa === 2 && <Etapa2 c={c} ambs={ambs} setAmbs={(f: any) => { setAmbs(f); setMudou(true); }} arqs={arqs} toast={toast}
            naoInc={naoInc} setNaoInc={(f: any) => { setNaoInc(f); setMudou(true); }} obs={obs} setObs={(v: string) => { setObs(v); setMudou(true); }}
            ferragens={ferragens} setFerragens={(f: any) => { setFerragens(f); setMudou(true); }}
            imgsProj={imgsProj} setImgsProj={(f: any) => { setImgsProj(f); setMudou(true); }}
            aoLer={(nome: string, l: Listagem) => { setArquivos(xs => [...new Set([...xs, nome])]); setMeta((m: any) => ({ cliente: m.cliente || l.cliente, projeto: [m.projeto, l.projeto].filter(Boolean).join(" · "), data: m.data || l.data })); setMudou(true); }} />}
          {etapa === 3 && <Etapa3 c={c} t0={t0} ambs={ambs} proj={proj} imgsProj={imgsProj} naoInc={naoInc} obs={obs} ferragens={ferragens} arqs={arqs} liberado={e2} ocupado={ocupado} toast={toast}
            ambFechados={ambFechados} ct={ct} setCt={setCt} assinado={e4} seguir={() => setEtapa(5)} antes={async () => (mudou ? await salvar("salvar", {}, "") : true)}
            gerar={async (paginas: number) => salvar("impressao", { impressao: { paginas } }, "Impressão registrada")} />}
          {etapa === 4 && <Etapa4 c={c} t0={t0} ct={ct} arqs={arqs} ocupado={ocupado} setOcupado={setOcupado} toast={toast} liberado={e3} recarregar={recarregar}
            registrar={(assinado: any) => salvar("assinado", { assinado }, assinado.exact ? "Digitalizado anexado e enviado ao Exact" : "Digitalizado anexado no 360")} />}
          {etapa === 5 && <div>
            <div className="sec">5 · Marcar realizado</div>
            {ct?.status === "assinado" && <ContratoAssinado ct={ct} toast={toast} />}
            {e5 ? <div className="note">✅ Checklist realizado em <b>{fmtDateTime(t0.finalizadoEm)}</b>{t0.finalizadoPor ? " por " + t0.finalizadoPor : ""}. O contrato assinado está guardado na ficha.</div>
              : <div className="imp"><div><b>{podeRealizar ? "Tudo pronto para finalizar" : "Ainda não dá para marcar realizado"}</b>
                <div className="ck" style={{ marginTop: 6 }}>{[["Ambientes escritos e confirmados", e1], ["Conferência por ambiente preenchida", e2], ["Contrato gerado", e3], ["Contrato assinado pelo cliente", e4], ...(trava3d ? [["Projeto 3D (DXF) anexado", tem3d]] : [])].map(([t, ok]: any) => <label key={t}><i className={ok ? "" : "no"}>{ok ? "✓" : ""}</i> {t}</label>)}</div></div>
                <button className="btn sm" style={podeRealizar ? { background: "#3f8f4f", color: "#fff", borderColor: "#3f8f4f" } : { opacity: .5 }} disabled={!podeRealizar || !!ocupado} onClick={marcarRealizado}>✅ Finalizar atendimento</button></div>}
            {/* os PDFs do cliente também aqui: é na finalização que se lembra de mandar, e continua valendo depois de finalizado */}
            {(t0.assinados || []).some((a: any) => a.online && a.path) && <DocsDoCliente c={c} t0={t0} ass={t0.assinados || []} arqs={arqs} toast={toast} recarregar={recarregar} />}
            {/* a folha de valores fica aqui: é o fim do atendimento, quando o projetista leva os números ao financeiro */}
            <RecuperacaoEtapa5 c={c} projetista={proj} toast={toast} dados={arqs?.dados} ambientes={ambs.map(a => a.nome).filter(Boolean)} />
          </div>}
          {(etapa === 1 || etapa === 2) && <div className="barra">
            <button className="btn sm" disabled={!!ocupado || !mudou} onClick={() => salvar()}>{ocupado === "salvar" ? "Salvando…" : "💾 Salvar"}</button>
            <span className="hint" style={{ marginLeft: "auto" }}>{mudou ? "Alterações não salvas" : t0.salvoEm ? "Salvo em " + fmtDateTime(t0.salvoEm) + (t0.salvoPor ? " · " + t0.salvoPor : "") : ""}</span>
          </div>}
        </div>
        <div>
          {etapa === 1 && <>
            <div className="box"><h4>Para seguir para a conferência</h4><div className="ck">
              <label><i className={ambs.length ? "" : "no"}>{ambs.length ? "✓" : ""}</i> Pelo menos 1 ambiente criado</label>
              <label><i className={ambs.length && ambs.every(a => a.nome.trim()) ? "" : "no"}>{ambs.length && ambs.every(a => a.nome.trim()) ? "✓" : ""}</i> Todo ambiente com nome</label>
              <label style={{ cursor: "pointer" }} onClick={() => { setConfirmados(!confirmados); setMudou(true); }}><i className={confirmados ? "" : "no"}>{confirmados ? "✓" : ""}</i> Cliente confirmou os ambientes</label></div>
              <button className="btn primary sm" style={{ marginTop: 10, width: "100%", ...(e1 ? {} : { opacity: .45 }) }} disabled={!e1 || !!ocupado} onClick={async () => { if (mudou && !(await salvar("salvar", {}, ""))) return; setEtapa(2); }}>Seguir → Conferência por ambiente</button></div>
            <div className="box"><h4>Como fica depois</h4><div className="pjhist">
              <div>• <b>1 checklist por ambiente</b>, cada um com seus checks e observações</div>
              <div>• Impressão: <b>uma folha por ambiente</b> com as imagens dele + termo final</div>
              <div>• Cliente assina <b>cada ambiente</b> e o termo</div>
              <div>• O ambiente que faltar no checklist trava o “Marcar realizado”</div>
              <div>• Fica registrado que os ambientes foram separados <b>pelo checklist</b> e por quem</div></div></div>
            <div className="box"><h4>Se alguém já informou</h4><div className="pjhist"><div>• Se o vendedor ou o projetista final já tiver escrito os ambientes, a lista vem preenchida</div><div>• O checklist sempre confere e pode mudar</div></div></div>
          </>}
          {etapa === 2 && <div className="box"><h4>Para gerar o contrato</h4><div className="ck">
            {ambs.map(a => { const ok = !conferirAmb(a).length && fichaOk(a); return <label key={a._k}><i className={ok ? "" : "no"}>{ok ? "✓" : ""}</i> {a.nome || "—"}{ok ? "" : <span style={{ color: "#8a5d00", fontWeight: 600 }}>&nbsp;· {conferirAmb(a).length ? "material / cor" : "ficha"}</span>}</label>; })}</div>
            <button className="btn primary sm" style={{ marginTop: 10, width: "100%", ...(e2 ? {} : { opacity: .45 }) }} disabled={!e2 || !!ocupado} onClick={async () => { if (mudou && !(await salvar("salvar", {}, ""))) return; setEtapa(3); }}>Seguir → Contrato para assinatura</button>
            <div className="hint" style={{ marginTop: 6 }}>Libera sem nada em amarelo: material, espessura e o <b>nome</b> da cor de cada ambiente, e a ficha respondida (o “Não” precisa de observação).</div></div>}
          {(etapa === 3 || etapa === 4 || etapa === 5) && <>
            <div className="box"><h4>Antes de finalizar</h4><div className="ck">
              <label><i className={e2 ? "" : "no"}>{e2 ? "✓" : ""}</i> Conferência preenchida</label><label><i className={e3 ? "" : "no"}>{e3 ? "✓" : ""}</i> Contrato gerado</label><label><i className={e4 ? "" : "no"}>{e4 ? "✓" : ""}</i> Contrato assinado pelo cliente</label>{trava3d && <label style={{ cursor: "pointer" }} onClick={() => setAba("p3d")}><i className={tem3d ? "" : "no"}>{tem3d ? "✓" : ""}</i> Projeto 3D anexado</label>}</div>
              {!e5 && <button className="btn sm" style={{ marginTop: 10, width: "100%", ...(podeRealizar ? { background: "#3f8f4f", color: "#fff", borderColor: "#3f8f4f" } : { opacity: .45 }) }} disabled={!podeRealizar || !!ocupado} onClick={marcarRealizado}>✅ Finalizar atendimento</button>}
              {!e5 && <div style={{ fontSize: 11.5, color: "var(--pj-s)", marginTop: 6 }}>Libera quando o cliente assinar o contrato{trava3d ? " e o projeto 3D estiver anexado" : ""}.</div>}</div>
            <div className="box"><h4>Ao marcar realizado</h4><div className="pjhist">
              <div>• Checklist fica <b>realizado</b> no 360</div><div>• Contrato assinado (com selfie) guardado na ficha</div><div>• Ticket vai para <b>“Checklist concluído”</b> no Exact <span style={{ color: "#5b3c99", fontWeight: 700 }}>(rota a testar)</span></div><div>• Agendamento do Exact continua como histórico</div></div></div>
          </>}
          <CaixaHistorico c={c} n={4} />
        </div>
      </div>}

      {aba === "p3d" && <div className="body" style={{ gridTemplateColumns: "1fr" }}>
        <div className="note">🧊 <b>Anexe o projeto 3D de cada .promob.</b> No Promob: <b>Arquivo → Exportar → Arquivo 3D</b> (peça por peça) e escolha o .dxf aqui. É o 3D que o montador vê no celular.</div>
        <Arquivos3D alvo={{ id: c.id }} cliente={c.cliente} toast={toast} aoContar={setN3d} />
      </div>}
      {aba === "historico" && <div className="body" style={{ gridTemplateColumns: "1fr" }}>
        <div><div className="sec">Histórico do checklist</div>
          <div className="pjhist" style={{ fontSize: 13 }}>{(c.historico || []).length ? (c.historico || []).map((h: any, i: number) => <div key={i}><b>{fmtDateTime(h.quando)}</b> · {h.texto}{h.quem && h.quem !== "—" ? <span style={{ color: "var(--pj-f)" }}> — {h.quem}</span> : ""}</div>) : <div>Sem registros.</div>}</div></div>
      </div>}
    </section>
  );
}

/** Medição que está em OUTRA venda do mesmo cliente.
 *  O cliente volta para medir e o Exact abre uma venda nova. A medição fica no ticket da venda
 *  antiga e aqui aparecia só "medição duplicada", sem foto nenhuma — o projetista ficava sem ver
 *  o que já foi medido. As vendas irmãs saem do cruzamento na nossa base (CPF quando existe,
 *  telefone e nome), e deixamos bem claro que a foto é de outra venda. */
function OutrasVendas({ c, arqs, recarregar, setVer }: { c: any; arqs: Arqs; recarregar: (irmas?: boolean) => any; setVer: (a: any, l: any[]) => void }) {
  const [buscando, setBuscando] = useState(false);
  const irmas = arqs.irmas || [];
  if (!irmas.length) return null;
  const COMO: Record<string, string> = { cpf: "mesmo CPF", telefone: "mesmo telefone", nome: "mesmo nome" };
  const naoBuscou = irmas.some(v => v.fotos === null);
  const todas = irmas.flatMap((v: any) => (v.fotos || []).map((a: any) => ({ ...a, _venda: v.pedido })));
  return <>
    <div className="sec">Outras vendas deste cliente <span className="src p-w">conferir</span></div>
    <div className="note" style={{ marginBottom: 10 }}>
      Este cliente tem {irmas.length === 1 ? "outra venda" : irmas.length + " outras vendas"} no sistema.
      Quando o Exact diz <b>“medição duplicada”</b>, a medição costuma estar numa delas.
      {naoBuscou && <> <button className="lk" style={{ textTransform: "none", letterSpacing: 0 }} disabled={buscando}
        onClick={async () => { setBuscando(true); try { await recarregar(true); } finally { setBuscando(false); } }}>
        {buscando ? "Buscando no Exact…" : "buscar a medição dessas vendas →"}</button></>}
    </div>
    {irmas.map((v: any) => <div key={v.pedido} style={{ border: "1.5px solid var(--pj-l, rgba(128,140,160,.35))", borderRadius: 10, padding: "8px 10px", marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
        <b>venda {v.pedido}</b>
        <span className="pjpill p-g">{COMO[v.como] || v.como}</span>
        {v.quando && <span style={{ opacity: .75 }}>{v.quando.split("-").reverse().join("/")}</span>}
        {v.projetista && <span style={{ opacity: .75 }}>· projetista {v.projetista}</span>}
        {!v.ticket && <span className="pjpill p-w">sem ticket no Exact</span>}
      </div>
      {v.erro && <div className="hint" style={{ marginTop: 4 }}>⚠️ {v.erro}</div>}
      {v.fotos === null ? null
        : v.fotos.length ? <div className="pjmini" style={{ marginTop: 6 }}>{v.fotos.map((a: any, i: number) =>
            <Miniatura key={i} a={a} c={c} onClick={() => setVer({ ...a, _venda: v.pedido }, todas)} />)}</div>
        : <div className="hint" style={{ marginTop: 4 }}>Sem foto de medição nesta venda.</div>}
    </div>)}
    <div className="hint" style={{ marginBottom: 14 }}>
      ⚠️ Estas fotos <b>são de outra venda</b> do mesmo cliente — confira se o ambiente é o mesmo antes de usar no checklist.
      {irmas.some(v => v.como !== "cpf") && <> O vínculo foi por {irmas.some(v => v.como === "telefone") ? "telefone" : "nome"}, não por CPF: confirme que é a mesma pessoa.</>}
    </div>
  </>;
}

function NotaMedida({ c }: { c: any }) {
  const m = c.medida;
  if (!m && !c.minhaVisita) return <div className="note">📐 Sem medição registrada no 360 para esta venda.</div>;
  return <div className="note">📐 <b>Medidas do 360{c.minhaVisita ? " (Minha Visita)" : ""}:</b> {m ? (MEDIDA_CURTA[m.etapa] || m.etapa) + (m.medidor && m.medidor !== "—" ? " · " + m.medidor : "") + (m.obs ? " — " + m.obs : "") : "o consultor já esteve no local (medidas feitas na visita)"}.</div>;
}
function CaixaHistorico({ c, n }: { c: any; n: number }) {
  const h = (c.historico || []).slice(0, n);
  return <div className="box"><h4>Histórico</h4><div className="pjhist">{h.length ? h.map((x: any, i: number) => <div key={i}><b>{fmtDateTime(x.quando).replace(/\/\d{4}/, "")}</b> · {x.texto}</div>) : <div>Sem registros.</div>}</div></div>;
}

// ---------------- arquivos: miniatura, cartão e visualização ----------------
const cacheBlob = new Map<string, Promise<string>>();
/** link para mostrar o arquivo: os do Exact antigos (legacy) passam pela função; os outros já vêm com link */
function urlDe(a: any, c: any): Promise<string> {
  if (a.url) return Promise.resolve(a.url);
  if (a.fonte !== "legacy" || !a.id) return Promise.resolve("");
  const k = c.id + ":" + a.id;
  if (!cacheBlob.has(k)) cacheBlob.set(k, A.ckBaixar(c.id, a.id).then(b => URL.createObjectURL(b)).catch(e => { cacheBlob.delete(k); throw e; }));
  return cacheBlob.get(k)!;
}
function Miniatura({ a, c, onClick, style }: { a: any; c: any; onClick?: () => void; style?: CSSProperties }) {
  const [src, setSrc] = useState("");
  useEffect(() => { let vivo = true; if (a.tipo === "img") urlDe(a, c).then(u => vivo && setSrc(u)).catch(() => null); return () => { vivo = false; }; }, [a.id, a.url]);
  const tag = a.tipo === "img" ? (a.nome.split(".").pop() || "IMG").toUpperCase().slice(0, 4) : a.tipo === "pdf" ? "PDF" : a.tipo === "promob" ? "PROMOB" : (a.nome.split(".").pop() || "").toUpperCase().slice(0, 6);
  return <div className={"th " + (a.tipo === "img" ? "" : a.tipo)} onClick={onClick} style={style}>
    {a.tipo === "img" && src ? <img src={src} alt="" loading="lazy" /> : <>{a.tipo === "img" ? "🖼️" : a.tipo === "pdf" ? (/or[cç]amento/i.test(a.nome) ? "💲" : "📄") : a.tipo === "promob" ? "📦" : "📎"}</>}
    {tag && <span className="pjtag" style={a.tipo === "pdf" ? { background: "#c23b3b" } : a.tipo === "promob" ? { background: "#006A3E" } : undefined}>{tag}</span>}
  </div>;
}
/** .promob, .promobplus ou .promobsnap (cópia do projeto do Promob Connect) */
export const ehPromob = (a: any) => a?.tipo === "promob" || /\.promob$/i.test(String(a?.nome || ""));
/** referência do .promob para o visualizador 3D (função promob-ler) */
export const refPromob = (a: any) => a?.fonte === "legacy" && a.id ? "legacy:" + a.id : a?.fonte === "checklist" && a.path ? "ck:" + a.path : "";
export function Arquivo({ a, c, onVer }: { a: any; c: any; onVer: () => void }) {
  const { setModal, R } = useApp() as any;
  // 3D liberado por enquanto só para a Gestão (e no app do montador)
  const em3d = !!R?.ehGestao?.() && ehPromob(a) && !!c?.id && !!refPromob(a);
  const acao = a.tipo === "img" ? "ampliar" : a.tipo === "pdf" ? "abrir" : em3d ? "🧊 ver em 3D" : "⬇ baixar";
  const baixar = async () => { try { const u = await urlDe(a, c); const l = document.createElement("a"); l.href = u; l.download = a.nome; l.target = "_blank"; l.click(); } catch (e: any) { alert(e.message); } };
  const ver3d = () => setModal(<VisualizadorPromob id={c.id} refInicial={refPromob(a)} onFechar={() => setModal(null)} />);
  return <div className="pjf" onClick={() => (a.tipo === "img" || a.tipo === "pdf" ? onVer() : em3d ? ver3d() : baixar())} title={a.nome}>
    <Miniatura a={a} c={c} />
    <div className="pjfi"><span className="a">{acao}{em3d && <> · <span style={{ textDecoration: "underline" }} onClick={e => { e.stopPropagation(); baixar(); }}>baixar</span></>}</span><b>{a.nome}</b><span>{[a.em ? ddmm(String(a.em)) : "", tam(a.tamanho), a.categoria && a.categoria !== "MEASURING" ? a.categoria.toLowerCase().replace("_", " ") : ""].filter(Boolean).join(" · ") || " "}</span></div>
  </div>;
}
export function Visualizar({ a, c, lista, onFechar }: { a: any; c: any; lista?: any[]; onFechar: () => void }) {
  const [u, setU] = useState(""); const [erro, setErro] = useState("");
  // imagem: abre no visualizador de tela cheia, passando para o lado entre as fotos do mesmo grupo
  const fotos = (lista && lista.length ? lista : [a]).filter((x: any) => x.tipo === "img");
  const galeria = a.tipo === "img" && fotos.length > 0;
  const [urls, setUrls] = useState<string[] | null>(null);
  useEffect(() => { if (!galeria) return; let vivo = true;
    Promise.all(fotos.map((x: any) => urlDe(x, c).catch(() => ""))).then(us => { if (vivo) setUrls(us); });
    return () => { vivo = false; }; }, [galeria, a]);
  useEffect(() => { urlDe(a, c).then(setU).catch((e: any) => setErro(e.message)); }, [a]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  // tela quase cheia: o PDF abre ajustado à largura e a imagem inteira na tela
  const src = u && a.tipo === "pdf" ? u + (u.includes("#") ? "" : "#view=FitH&zoom=page-width") : u;
  if (galeria) {
    if (!urls) return <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,20,30,.8)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700 }}>Abrindo…</div>;
    const ini = Math.max(0, fotos.findIndex((x: any) => x === a || (x.id && x.id === a.id)));
    return <FotoViewer fotos={fotos.map((x: any, i: number) => ({ url: urls[i] || "", nome: x.nome }))} inicio={ini} onFechar={onFechar} />;
  }
  return <div onMouseDown={e => { if (e.target === e.currentTarget) onFechar(); }}
    style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,20,30,.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: "2vh 2vw" }}>
    <div style={{ background: "var(--card,#fff)", borderRadius: 14, width: "96vw", height: "94vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 10px 40px rgba(0,0,0,.35)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderBottom: "1px solid var(--line,#D5EADD)" }}>
        <b style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nome}</b>
        {u && <a className="btn sm" href={u} target="_blank" rel="noopener" download={a.nome}>⬇ Baixar / abrir em outra aba</a>}
        <button className="btn sm" onClick={onFechar}>✕ Fechar</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, background: a.tipo === "img" ? "#1b1f27" : "#525659", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {erro ? <div className="empty" style={{ color: "#fff" }}>{erro}</div> : !u ? <div className="empty" style={{ color: "#fff" }}>Abrindo…</div>
          : a.tipo === "img" ? <img src={u} alt="" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
          : <iframe src={src} title={a.nome} style={{ width: "100%", height: "100%", border: 0, background: "#fff" }} />}
      </div>
    </div>
  </div>;
}
function Soltar({ texto, onArquivos, aceita, multiplo, ocupado, estilo }: { texto: ReactNode; onArquivos: (f: File[]) => void; aceita?: string; multiplo?: boolean; ocupado?: boolean; estilo?: CSSProperties }) {
  const ref = useRef<HTMLInputElement>(null); const [over, setOver] = useState(false);
  return <div className={"drop" + (over ? " over" : "")} style={estilo} onClick={() => !ocupado && ref.current?.click()}
    onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={e => { e.preventDefault(); setOver(false); if (!ocupado) onArquivos(Array.from(e.dataTransfer.files || [])); }}>
    <input ref={ref} type="file" accept={aceita} multiple={multiplo} style={{ display: "none" }} onChange={e => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) onArquivos(fs); }} />
    {ocupado ? "Enviando…" : texto}
  </div>;
}

// ---------------- etapa 1: ambientes da venda ----------------
function Etapa1({ ambs, setAmbs, me, arqs, c, confirmados, setConfirmados }: any) {
  const [txt, setTxt] = useState(""); const [arr, setArr] = useState<string | null>(null); const [alvo, setAlvo] = useState<string | null>(null);
  const { setModal } = useApp() as any;
  const setImgDe = (a: Amb) => setModal(<EscolherImagens a={a} arqs={arqs} c={c} onFechar={() => setModal(null)} onSalvar={(imgs: Img[]) => { setAmbs((xs: Amb[]) => xs.map(x => x._k === a._k ? { ...x, imagens: imgs } : x)); setModal(null); }} />);
  const nomeUnico = (n: string) => { const base = n.trim(); const usados = new Set(ambs.map((a: Amb) => semAcento(a.nome.trim()))); if (!usados.has(semAcento(base))) return base; let i = 2; while (usados.has(semAcento(base + " " + i))) i++; return base + " " + i; };
  const add = (n: string, origem: "sugestao" | "escrito") => { if (!n.trim()) return; setAmbs((xs: Amb[]) => [...xs, { nome: nomeUnico(n), origem, escritoPor: me, caixa: { mat: null, esp: null }, porta: { mat: null, esp: null, vidro: false }, cor: "", itens: [], conferir: [], ficha: {}, imagens: [], _k: novaChave() }]); };
  const usados = new Set(ambs.map((a: Amb) => semAcento(a.nome.replace(/\s+\d+$/, ""))));
  const mover = (de: string, para: string) => setAmbs((xs: Amb[]) => { const a = xs.findIndex(x => x._k === de), b = xs.findIndex(x => x._k === para); if (a < 0 || b < 0 || a === b) return xs; const n = xs.slice(); const [it] = n.splice(a, 1); n.splice(b, 0, it); return n; });
  return <div>
    {!ambs.length && <div className="alert">✏️ O projeto não informa os ambientes. <b>A pessoa do checklist escreve aqui</b> tudo o que a venda tem — sem limite de nomes. Cada ambiente da lista vira um checklist.</div>}
    <div className="sec">Quais ambientes essa venda tem? <span className="src p-b">escreva livremente · as sugestões só agilizam</span></div>
    <div className="inp"><span>✏️</span><input value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && txt.trim()) { add(txt, "escrito"); setTxt(""); } }} placeholder="Escreva o ambiente e aperte Enter — ex.: “Bancada do home office”, “Painel da TV”, “Armário da garagem”…" />
      <button className="btn primary sm" disabled={!txt.trim()} onClick={() => { add(txt, "escrito"); setTxt(""); }}>＋ Adicionar</button></div>
    <div className="pjchips"><span className="lbl">Sugestões (clique para adicionar):</span>
      {SUGESTOES_AMB.map(s => { const u = usados.has(semAcento(s)); return <button key={s} type="button" className={"cp" + (u ? " used" : "")} title={u ? "Já está na lista — clique para adicionar outro (" + s + " 2)" : ""} onClick={() => add(s, "sugestao")}>{s}{u ? " ✓" : ""}</button>; })}</div>
    <div className="sec" style={{ marginTop: 14 }}>Ambientes desta venda <span className="src p-w">{ambs.length} ambiente{ambs.length === 1 ? "" : "s"} = {ambs.length} checklist{ambs.length === 1 ? "" : "s"} · arraste para mudar a ordem</span></div>
    {ambs.length ? <div className="amblist">{ambs.map((a: Amb, i: number) => { const [bg, fg] = COR_AMB[i % COR_AMB.length];
      return <div key={a._k} className={"am" + (arr === a._k ? " drag" : "") + (alvo === a._k && arr !== a._k ? " alvo" : "")} draggable
        onDragStart={() => setArr(a._k)} onDragEnd={() => { setArr(null); setAlvo(null); }} onDragOver={e => { e.preventDefault(); setAlvo(a._k); }} onDrop={e => { e.preventDefault(); if (arr) mover(arr, a._k); setArr(null); setAlvo(null); }}>
        <div className="pjh"><em className="orig" style={{ background: bg, color: fg }} title="Arraste para mudar a ordem">{i + 1}</em>
          <input className="in" value={a.nome} onChange={e => setAmbs((xs: Amb[]) => xs.map(x => x._k === a._k ? { ...x, nome: e.target.value } : x))} placeholder="Nome do ambiente" />
          <button className="pjx" title="Excluir ambiente" onClick={() => { if (!a.itens.length || confirm(`Excluir “${a.nome}” e os ${a.itens.length} itens da listagem dele?`)) setAmbs((xs: Amb[]) => xs.filter(x => x._k !== a._k)); }}>✕</button></div>
        <div className="m2">{a.origem === "sugestao" ? "sugestão" : <><b>escrito {a.escritoPor ? "por " + a.escritoPor : "pelo checklist"}</b></>} · imagens: <button className="lk" onClick={() => setImgDe(a)}>{(a.imagens || []).length ? (a.imagens || []).length + " vinculada" + ((a.imagens || []).length > 1 ? "s" : "") : "vincular (opcional)"}</button></div>
      </div>; })}</div> : <div className="note">Nenhum ambiente ainda. Escreva acima ou clique numa sugestão.</div>}
    {ambs.length > 0 && <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, fontWeight: 700, cursor: "pointer" }}><input type="checkbox" style={{ width: "auto" }} checked={confirmados} onChange={e => setConfirmados(e.target.checked)} /> O cliente confirmou que a venda tem exatamente estes ambientes</label>}
  </div>;
}

/** vincular imagens do projeto a um ambiente (elas vão para o cliente, na folha do ambiente) */
function EscolherImagens({ a, arqs, c, onFechar, onSalvar }: { a: Amb; arqs: Arqs | null; c: any; onFechar: () => void; onSalvar: (i: Img[]) => void }) {
  const { toast } = useApp() as any;
  const [extra, setExtra] = useState<any[]>([]);
  const [sel, setSel] = useState<Img[]>(a.imagens || []);
  const [env, setEnv] = useState(false);
  const fontes = [...(arqs?.venda || []), ...(arqs?.ck || []), ...extra].filter(x => x.tipo === "img");
  const chave = (x: any) => x.fonte === "checklist" ? "p:" + (x.path || x.id) : x.fonte === "legacy" ? "l:" + x.id : "u:" + (x.url || x.id);
  const marcado = (x: any) => sel.some(s => chave(s) === chave(x));
  const alternar = (x: any) => setSel(s => marcado(x) ? s.filter(y => chave(y) !== chave(x)) : [...s, { fonte: x.fonte, id: x.id, url: x.fonte === "checklist" ? "" : x.url, path: x.path, nome: x.nome }]);
  return <Modal titulo={"Imagens do projeto · " + (a.nome || "ambiente")} onFechar={onFechar}>
    <div className="pj" style={{ minWidth: "min(760px, 86vw)" }}><style>{CSS}</style>
      <p className="hint" style={{ marginTop: 0 }}>As imagens escolhidas saem na folha deste ambiente na impressão — <b>vão para o cliente</b>. Escolha só as imagens do projeto final.</p>
      {fontes.length ? <div className="files">{fontes.map((x, i) => <div key={i} className="pjf" onClick={() => alternar(x)} style={marcado(x) ? { borderColor: "var(--pj-pri)", boxShadow: "0 0 0 2px var(--pj-soft)" } : undefined}>
        <Miniatura a={x} c={c} /><div className="pjfi"><span className="a">{marcado(x) ? "✓ escolhida" : "escolher"}</span><b>{x.nome}</b></div></div>)}</div>
        : <div className="note" style={{ marginBottom: 12 }}>{arqs ? "Nenhuma imagem nos arquivos da venda." : "Buscando os arquivos…"}</div>}
      <Soltar aceita="image/*" multiplo ocupado={env} texto={<>⬆ Subir imagem do projeto final<br /><span style={{ fontWeight: 500, color: "var(--pj-s)" }}>fica no 360 e vai para o ticket no Exact</span></>}
        onArquivos={async fs => { setEnv(true); for (const f of fs) { try { const r = await A.ckSubir(c.id, "imagem", f); const n = { fonte: "checklist", id: r.path, path: r.path, url: r.url, nome: r.nome, tipo: "img" }; setExtra(x => [...x, n]); setSel(s => [...s, { fonte: "checklist", id: r.path, path: r.path, nome: r.nome }]); } catch (e: any) { toast(e.message); } } setEnv(false); }} />
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="btn primary" onClick={() => onSalvar(sel)}>Usar {sel.length} imagem{sel.length === 1 ? "" : "ns"}</button><button className="btn ghost" onClick={onFechar}>Cancelar</button></div>
    </div>
  </Modal>;
}

// ---------------- etapa 2: conferência por ambiente ----------------
function coresUsadas(): string[] { try { return JSON.parse(localStorage.getItem("a360-ck-cores") || "[]"); } catch { return []; } }
function lembrarCor(n: string) { const v = n.trim(); if (!v || /^\d+$/.test(v)) return; try { const l = [v, ...coresUsadas().filter(x => x !== v)].slice(0, 60); localStorage.setItem("a360-ck-cores", JSON.stringify(l)); } catch { /* */ } }

function Etapa2({ c, ambs, setAmbs, arqs, toast, naoInc, setNaoInc, obs, setObs, ferragens, setFerragens, aoLer, imgsProj, setImgsProj }: any) {
  const [lendo, setLendo] = useState(false);
  const { setModal } = useApp() as any;
  const setPendente = (pd: { nome: string; l: Listagem; file: File } | null) => { if (!pd) { setModal(null); return; }
    setModal(<Modal titulo={"De qual ambiente é esta listagem? · " + pd.nome} onFechar={() => setModal(null)}><QualAmbiente ambs={ambs} l={pd.l} onOk={k => aplicar(pd, k)} onCancelar={() => setModal(null)} /></Modal>); };
  const [avisos, setAvisos] = useState<string[]>([]);
  const [outroNI, setOutroNI] = useState("");
  const set = (k: string, fn: (a: Amb) => Amb) => setAmbs((xs: Amb[]) => xs.map(a => (a._k === k ? fn(a) : a)));
  const sugCores = [...new Set([...ambs.map((a: Amb) => a.cor).filter(Boolean), ...coresUsadas()])] as string[];

  async function ler(fs: File[]) {
    const files = fs.filter(f => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!files.length) { toast("Escolha o PDF da listagem do Promob"); return; }
    if (!ambs.length) { toast("Escreva os ambientes na etapa 1 antes de anexar a listagem"); return; }
    setLendo(true); const av: string[] = [];
    try {
      for (const f of files) {
        let l: Listagem;
        try { l = await lerListagemArquivo(await f.arrayBuffer()); } catch (e: any) { av.push(f.name + ": não consegui abrir o PDF (" + (e?.message || "erro") + ")"); continue; }
        l.avisos.filter(x => !/cores vêm só como código/.test(x)).forEach(a => av.push(f.name + ": " + a));
        if (l.cliente && !semAcento(l.cliente).includes(semAcento(primeiroNome(c.cliente))) && !semAcento(c.cliente).includes(semAcento(primeiroNome(l.cliente))))
          av.push(`${f.name}: a listagem é de “${l.cliente}”, e o checklist é de “${c.cliente}” — confira se é o arquivo certo.`);
        if (!l.linhas.length) continue;
        setPendente({ nome: f.name, l, file: f });
        break; // uma por vez: o projetista diz de quais ambientes ela é
      }
    } finally { setAvisos(av); setLendo(false); }
  }
  function aplicar(pendente: { nome: string; l: Listagem; file: File }, alvos: string[]) {
    if (!alvos.length) return;
    const { l, nome, file } = pendente;
    const ordem = ambs.filter((a: Amb) => alvos.includes(a._k));
    const base = ambienteDaListagem(ordem.map((a: Amb) => a.nome).join(" + "), l.linhas, l);
    const codigos = [...new Set(l.linhas.filter(x => x.cor && x.tipo !== "consumivel").map(x => x.cor + (x.acabamento ? " (" + x.acabamento + ")" : "")))] as string[];
    const primeiro = ordem[0]._k;
    setAmbs((xs: Amb[]) => xs.map(a => !alvos.includes(a._k) ? a : {
      ...a, caixa: { ...base.caixa }, porta: { ...base.porta }, codigos: [...new Set([...(a.codigos || []), ...codigos])],
      itens: a._k === primeiro ? [...a.itens, ...l.linhas] : a.itens, itensDe: a._k === primeiro ? null : ordem[0].nome,
      listagens: [...new Set([...(a.listagens || []), nome])],
    }));
    setFerragens((xs: string[]) => [...new Set([...xs, ...l.resumo.ferragens])]);
    aoLer(nome, l);
    toast(`${nome}: ${l.resumo.modulos} módulos e ${l.resumo.pecas} peças lidos (sem valores)`);
    A.ckSubir(c.id, "listagem", file).catch(() => null); // guardada interna (não vai para o cliente nem para o Exact)
    setPendente(null);
  }

  return <div>
    <div className="sec">Listagens do Promob <span className="src p-b">o 360 lê material, espessura, cores e módulos · sem valores</span></div>
    <Soltar aceita=".pdf,application/pdf" multiplo ocupado={lendo} texto={<>📎 Anexar a listagem do Promob (PDF)<br /><span style={{ fontWeight: 500, color: "var(--pj-s)" }}>1 listagem = 1 ambiente é o ideal · ela <b>não vai para o cliente</b> · ambiente sem listagem é preenchido à mão</span></>} onArquivos={ler} />
    {avisos.length > 0 && <div className="alert" style={{ marginTop: 8 }}>{avisos.map((a, i) => <div key={i}>⚠️ {a}</div>)}</div>}
    <ImagensProjeto c={c} ambs={ambs} setAmbs={setAmbs} imgs={imgsProj || []} setImgs={setImgsProj} arqs={arqs} toast={toast} />
    <div className="sec" style={{ marginTop: 16 }}>2 · Conferência com o cliente, por ambiente</div>
    {ambs.map((a: Amb, i: number) => <ConfAmb key={a._k} a={a} i={i} todos={ambs} set={(fn: any) => set(a._k, fn)} sugCores={sugCores} c={c} arqs={arqs} ferragens={ferragens}
      mover={(item: LinhaListagem, para: string) => setAmbs((xs: Amb[]) => xs.map(x => x._k === a._k ? { ...x, itens: x.itens.filter(y => y !== item) } : x._k === para ? { ...x, itens: [...x.itens, item].sort((p, q) => p.item - q.item), itensDe: null } : x))} />)}
    <div className="pjab"><h5>Não inclusos e observações gerais</h5>
      <div className="lbl2">Não estão inclusos (o cliente risca o que estiver incluso)</div>
      <div className="pjchips">{[...new Set([...NAO_INCLUSOS_OPCOES, ...naoInc])].map((n: string) => { const on = naoInc.includes(n); return <button key={n} type="button" className={"cp" + (on ? " used" : "")} onClick={() => setNaoInc((xs: string[]) => on ? xs.filter(x => x !== n) : [...xs, n])}>{on ? "✓ " : "＋ "}{n}</button>; })}
        <input value={outroNI} onChange={e => setOutroNI(e.target.value)} placeholder="Outro… (Enter)" style={{ width: 150, padding: "3px 8px" }} onKeyDown={e => { if (e.key === "Enter" && outroNI.trim()) { setNaoInc((xs: string[]) => [...new Set([...xs, outroNI.trim()])]); setOutroNI(""); } }} /></div>
      {ferragens.length > 0 && <><div className="lbl2" style={{ marginTop: 8 }}>Ferragens da listagem (vão nas observações do termo · clique para tirar)</div>
        <div className="pjchips">{ferragens.map((f: string) => <button key={f} type="button" className="cp" onClick={() => setFerragens((xs: string[]) => xs.filter(x => x !== f))}>{f} ✕</button>)}</div></>}
      <div className="lbl2" style={{ marginTop: 8 }}>Observações do checklist</div>
      <textarea rows={2} value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: cliente vai mover o ponto de água até 30/11 — ciente que a montagem depende disso." style={{ width: "100%" }} />
    </div>
  </div>;
}

/** imagens do projeto final (PDF de imagens ou fotos): vão para o cliente, no contrato, na folha de cada ambiente marcado */
/** palavras úteis de um nome, sem acento e sem as genéricas ("imagens projeto do da 01.pdf" → []) */
const palavras = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ")
  .filter(w => w.length > 2 && !["imagem","imagens","projeto","projetos","final","render","renders","foto","fotos","pdf","arquivo","novo","nova"].includes(w));

/** O nome do arquivo diz o ambiente? ("imagens qto casal.pdf" → Dormitório casal) */
const casaAmb = (nomeArq: string, nomeAmb: string) => {
  const f = palavras(nomeArq), a = palavras(nomeAmb);
  return a.some(w => f.some(v => v.startsWith(w) || w.startsWith(v)));
};

function ImagensProjeto({ c, ambs, setAmbs, imgs, setImgs, arqs, toast }: any) {
  const [env, setEnv] = useState(false);
  const { setModal } = useApp() as any;
  const chave = (x: Img) => x.path || x.id || x.nome;
  const noAmb = (a: Amb, x: Img) => (a.imagens || []).some(m => chave(m) === chave(x));
  const alternar = (a: Amb, x: Img) => setAmbs((xs: Amb[]) => xs.map(y => y._k !== a._k ? y : { ...y, imagens: noAmb(y, x) ? (y.imagens || []).filter(m => chave(m) !== chave(x)) : [...(y.imagens || []), { fonte: x.fonte, id: x.id, path: x.path, nome: x.nome }] }));
  const comUrl = (x: any) => ({ ...x, tipo: ehPdf(x.nome) ? "pdf" : "img", url: (arqs?.ck || []).find((k: any) => k.path === x.path)?.url || x.url || "" });

  // Fichas de antes da regra ficaram com imagem anexada e sem ambiente — e aí ela não sai
  // em lugar nenhum. Ao abrir, o 360 vincula o que dá para vincular com segurança: um
  // ambiente só, ou o nome do arquivo apontando para um ambiente e só um. O projetista vê
  // o aviso e pode desmarcar; o padrão é vincular, não deixar solto.
  const olhou = useRef("");
  useEffect(() => {
    if (olhou.current === c.id || !imgs.length || !ambs.length) return;
    olhou.current = c.id;
    const soltas = imgs.filter((x: Img) => !ambs.some((a: Amb) => noAmb(a, x)));
    if (!soltas.length) return;
    const auto = new Map<string, Img[]>();
    for (const n of soltas) {
      const cands = ambs.length === 1 ? ambs : ambs.filter((y: Amb) => casaAmb(n.nome, y.nome || ""));
      if (cands.length === 1) auto.set(cands[0]._k, [...(auto.get(cands[0]._k) || []), n]);
    }
    if (!auto.size) return;
    setAmbs((xs: Amb[]) => xs.map(y => auto.has(y._k) ? { ...y, imagens: [...(y.imagens || []), ...(auto.get(y._k) || []).map(({ url, ...n }: any) => n)] } : y));
    const n = Array.from(auto.values()).reduce((t, l) => t + l.length, 0);
    toast(n + " imagem(ns) sem ambiente foi(ram) vinculada(s) pelo nome do arquivo — confira e salve");
  }, [c.id, imgs.length, ambs.length]);

  return <div className="pjab" style={{ marginTop: 14 }}>
    <h5>🖼 Imagens do projeto final <span style={{ fontWeight: 600, color: "var(--pj-s)" }}>· vão para o cliente no contrato</span></h5>
    <Soltar aceita="image/*,.pdf,application/pdf" multiplo ocupado={env} texto={<>⬆ Anexar o PDF das imagens do projeto (ou fotos / renders)<br /><span style={{ fontWeight: 500, color: "var(--pj-s)" }}>cada página do PDF vira uma imagem na folha do ambiente · marque abaixo de qual ambiente é</span></>}
      onArquivos={async fs => {
        setEnv(true); const novos: Img[] = [];
        for (const f of fs) { try { const r = await A.ckSubir(c.id, "imagem", f); novos.push({ fonte: "checklist", id: r.path, path: r.path, nome: r.nome, url: r.url }); } catch (e: any) { toast(e.message); } }
        setEnv(false); if (!novos.length) return;
        setImgs((xs: Img[]) => [...xs, ...novos]);
        if (ambs.length === 1) { setAmbs((xs: Amb[]) => xs.map(y => ({ ...y, imagens: [...(y.imagens || []), ...novos.map(({ url, ...n }) => n)] }))); toast(novos.length + " arquivo(s) de imagem anexado(s)"); }
        else {
          // vincula sozinho quando o nome do arquivo diz o ambiente ("imagens cozinha.pdf" → Cozinha)
          // bate se alguma palavra do nome do arquivo casa com o ambiente, e só com ele ("qto casal" → Dormitório casal)
          const auto = new Map<string, Img[]>();
          for (const n of novos) { const cands = ambs.filter((y: Amb) => casaAmb(n.nome, y.nome || "")); if (cands.length === 1) auto.set(cands[0]._k, [...(auto.get(cands[0]._k) || []), n]); }
          if (auto.size) setAmbs((xs: Amb[]) => xs.map(y => auto.has(y._k) ? { ...y, imagens: [...(y.imagens || []), ...(auto.get(y._k) || []).map(({ url, ...n }: any) => n)] } : y));
          const sobrou = novos.length - Array.from(auto.values()).reduce((t, l) => t + l.length, 0);
          toast(novos.length + " arquivo(s) anexado(s)" + (auto.size ? " · " + (novos.length - sobrou) + " já vinculado(s) pelo nome" : "") + (sobrou ? " — marque o ambiente de " + sobrou : ""));
        }
      }} />
    {imgs.length > 0 && <div style={{ marginTop: 8 }}>{imgs.map((x: Img, i: number) => <div key={chave(x) + i} style={{ display: "flex", gap: 10, alignItems: "center", padding: "6px 0", borderTop: i ? "1px solid #F1F8F4" : 0, flexWrap: "wrap" }}>
      <Miniatura a={comUrl(x)} c={c} style={{ width: 54, height: 54, flex: "none" }} onClick={() => setModal(<Visualizar a={comUrl(x)} c={c} onFechar={() => setModal(null)} />)} />
      <div style={{ flex: 1, minWidth: 180 }}><b style={{ fontSize: 13 }}>{x.nome}</b>
        <div className="pjchips" style={{ marginTop: 3 }}>{ambs.map((a: Amb) => { const on = noAmb(a, x); return <button key={a._k} type="button" className={"cp" + (on ? " used" : "")} onClick={() => alternar(a, x)}>{on ? "✓ " : "＋ "}{a.nome || "—"}</button>; })}</div>
        {!ambs.some((a: Amb) => noAmb(a, x)) && <div className="hint" style={{ color: "#8a5d00" }}>Marque de qual ambiente é — sem ambiente ela não sai no contrato.</div>}</div>
      <button className="pjx" title="Tirar do contrato" onClick={() => { setImgs((xs: Img[]) => xs.filter(y => chave(y) !== chave(x))); setAmbs((xs: Amb[]) => xs.map(y => ({ ...y, imagens: (y.imagens || []).filter(m => chave(m) !== chave(x)) }))); }}>✕</button>
    </div>)}</div>}
  </div>;
}

function QualAmbiente({ ambs, l, onOk, onCancelar }: { ambs: Amb[]; l: Listagem; onOk: (k: string[]) => void; onCancelar: () => void }) {
  const palpite = ambs.find(a => l.projeto && (semAcento(l.projeto).includes(semAcento(a.nome)) || semAcento(a.nome).includes(semAcento(l.projeto)))) || ambs.find(a => !(a.listagens || []).length) || ambs[0];
  const [sel, setSel] = useState<string[]>(palpite ? [palpite._k] : []);
  return <div style={{ minWidth: "min(480px, 86vw)" }}>
    <p className="hint" style={{ marginTop: 0 }}>Projeto na listagem: <b>{l.projeto || "—"}</b> · {l.resumo.modulos} módulos, {l.resumo.pecas} peças. Se ela cobrir mais de um ambiente, o material vai para todos e os itens ficam juntos no primeiro (dá para separar depois).</p>
    {ambs.map(a => <label key={a._k} style={{ display: "flex", gap: 8, alignItems: "center", padding: "7px 0", borderBottom: "1px solid var(--line-soft)", cursor: "pointer" }}>
      <input type="checkbox" style={{ width: "auto" }} checked={sel.includes(a._k)} onChange={() => setSel(s => s.includes(a._k) ? s.filter(x => x !== a._k) : [...s, a._k])} />
      <b>{a.nome || "—"}</b>{(a.listagens || []).length > 0 && <span className="hint">já tem: {(a.listagens || []).join(", ")}</span>}</label>)}
    <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="btn primary" disabled={!sel.length} onClick={() => onOk(ambs.filter(a => sel.includes(a._k)).map(a => a._k))}>Usar nos {sel.length} ambiente{sel.length === 1 ? "" : "s"}</button><button className="btn ghost" onClick={onCancelar}>Cancelar</button></div>
  </div>;
}

function Seg<T extends string | number | null>({ v, ops, on }: { v: T; ops: [T, string][]; on: (x: T) => void }) {
  return <span className="seg">{ops.map(([x, t]) => <button key={String(x)} type="button" className={v === x ? "on" : ""} onClick={() => on(v === x ? (null as T) : x)}>{t}</button>)}</span>;
}
/** Eletros do ambiente: o nicho é feito pela dimensão do aparelho, então ela precisa estar escrita e assinada.
 *  Antes isso era só um "Sim/Não" na ficha ("Eletrodomésticos e nichos conferidos") — não dizia qual nem de que tamanho. */
const ELETROS_SUG = ["Fogão", "Cooktop", "Forno elétrico", "Micro-ondas", "Coifa / depurador", "Geladeira", "Lava-louças", "Lava-roupas", "Secadora", "Adega", "Purificador", "Cuba / tanque", "Torneira", "TV"];
function Eletros({ a, set }: { a: Amb; set: (fn: (a: Amb) => Amb) => void }) {
  const l: Eletro[] = Array.isArray(a.eletros) ? a.eletros : [];
  const troca = (i: number, k: "nome" | "dim", v: string) => set(x => ({ ...x, eletros: (x.eletros || []).map((e, j) => j === i ? { ...e, [k]: v } : e) }));
  return <div style={{ margin: "4px 0 10px", padding: "8px 10px", border: "1px solid var(--pj-l2,#e6e9ee)", borderRadius: 10 }}>
    <div className="lbl2" style={{ display: "flex", gap: 8, alignItems: "center" }}>Eletros do ambiente
      <span className="hint" style={{ fontWeight: 500, textTransform: "none", letterSpacing: 0 }}>· o nicho é feito pela medida do aparelho — escreva qual é e a dimensão</span>
      <button type="button" className="lk" style={{ marginLeft: "auto" }} onClick={() => set(x => ({ ...x, eletros: [...(x.eletros || []), { nome: "", dim: "" }] }))}>＋ eletro</button></div>
    {!l.length ? <div className="hint">Nenhum eletro neste ambiente.</div>
      : l.map((e, i) => <div key={i} style={{ display: "flex", gap: 6, marginTop: 5, alignItems: "center" }}>
        <input list="eletros-sug" value={e.nome} onChange={ev => troca(i, "nome", ev.target.value)} placeholder="Qual (ex.: Fogão)" style={{ flex: "1 1 40%", minWidth: 0 }} />
        <input value={e.dim} onChange={ev => troca(i, "dim", ev.target.value)} placeholder="Dimensão (L × A × P)" style={{ flex: "1 1 50%", minWidth: 0 }} />
        <button type="button" className="pjx" title="Tirar este eletro" onClick={() => set(x => ({ ...x, eletros: (x.eletros || []).filter((_, j) => j !== i) }))}>✕</button>
      </div>)}
    <datalist id="eletros-sug">{ELETROS_SUG.map(x => <option key={x} value={x} />)}</datalist>
    {l.some(e => e.nome.trim() && !e.dim.trim()) && <div className="hint" style={{ color: "#8a5d00", marginTop: 4 }}>Falta a dimensão de: {l.filter(e => e.nome.trim() && !e.dim.trim()).map(e => e.nome).join(", ")}.</div>}
  </div>;
}

function ConfAmb({ a, i, todos, set, sugCores, mover, c, arqs, ferragens }: { a: Amb; i: number; todos: Amb[]; set: (fn: (a: Amb) => Amb) => void; sugCores: string[]; mover: (item: LinhaListagem, para: string) => void; c: any; arqs: Arqs | null; ferragens?: string[] }) {
  const { setModal } = useApp() as any;
  const [verItens, setVerItens] = useState(false);
  const setImgs = (_: boolean) => setModal(<EscolherImagens a={a} arqs={arqs} c={c} onFechar={() => setModal(null)} onSalvar={im => { set(x => ({ ...x, imagens: im })); setModal(null); }} />);
  const falta = conferirAmb(a), fic = fichaDe(a), nOk = fic.filter(([, v]) => v === true).length;
  const ok = !falta.length && fichaOk(a);
  const visiveis = a.itens.filter(l => l.tipo !== "consumivel");
  const espOps: [number | null, string][] = [[15, "15"], [18, "18"], ...((a.caixa.esp && ![15, 18].includes(a.caixa.esp) ? [[a.caixa.esp, String(a.caixa.esp)]] : []) as [number, string][])];
  const espOpsP: [number | null, string][] = [[15, "15"], [18, "18"], ...((a.porta.esp && ![15, 18].includes(a.porta.esp) ? [[a.porta.esp, String(a.porta.esp)]] : []) as [number, string][])];
  return <div className={"pjab " + (ok ? "am-ok" : "am-w")}>
    <h5>{ICONE_AMB(a.nome)} {i + 1} · {a.nome || "—"}{(a.listagens || []).length ? <span className="hint" style={{ fontWeight: 500 }}>· {(a.listagens || []).join(", ")}</span> : <span className="hint" style={{ fontWeight: 500 }}>· sem listagem (preencher à mão)</span>}
      <span className={"pjpill " + (ok ? "p-ok" : "p-w")}>{nOk}/{fic.length}{falta.length ? " · conferir" : " ok"}</span></h5>
    <div className="mat">
      <div><div className="lbl2">Caixas / corpo</div><Seg<Mat> v={a.caixa.mat} ops={[["MDP", "MDP"], ["MDF", "MDF"]]} on={m => set(x => ({ ...x, caixa: { ...x.caixa, mat: m } }))} /> <Seg<number | null> v={a.caixa.esp} ops={espOps} on={n => set(x => ({ ...x, caixa: { ...x.caixa, esp: n } }))} /> <span className="hint">mm</span></div>
      <div><div className="lbl2">Portas / frentes</div>
        {a.porta.naoSeAplica ? <span className="hint">sem portas · </span> : <><Seg<Mat> v={a.porta.mat} ops={[["MDP", "MDP"], ["MDF", "MDF"]]} on={m => set(x => ({ ...x, porta: { ...x.porta, mat: m } }))} /> <Seg<number | null> v={a.porta.esp} ops={espOpsP} on={n => set(x => ({ ...x, porta: { ...x.porta, esp: n } }))} /> </>}
        <label style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 12.5, marginLeft: 4 }}><input type="checkbox" style={{ width: "auto" }} checked={!!a.porta.vidro} onChange={e => set(x => ({ ...x, porta: { ...x.porta, vidro: e.target.checked } }))} /> vidro</label>
        <label style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 12.5, marginLeft: 8 }}><input type="checkbox" style={{ width: "auto" }} checked={!!a.porta.naoSeAplica} onChange={e => set(x => ({ ...x, porta: { ...x.porta, naoSeAplica: e.target.checked } }))} /> sem portas</label></div>
      <div><div className="lbl2">Cor / padrão — nome</div>
        <input list={"cores-" + a._k} value={a.cor} onChange={e => set(x => ({ ...x, cor: e.target.value }))} onBlur={e => lembrarCor(e.target.value)} placeholder="Ex.: Freijó · Legno Crema · portas Jade" style={{ width: "100%" }} />
        <datalist id={"cores-" + a._k}>{sugCores.map(s => <option key={s} value={s} />)}</datalist>
        {(a.codigos || []).length > 0 && <div className="hint" style={{ marginTop: 3 }}>Na listagem: cód. {(a.codigos || []).join(" · ")} — o código não vai para o cliente; escreva o nome da cor.</div>}</div>
      <div><div className="lbl2">Puxador — nome / modelo</div>
        <input value={a.puxador || ""} onChange={e => set(x => ({ ...x, puxador: e.target.value }))} placeholder="Ex.: Perfil alumínio escovado · Cava · Tic-tac" style={{ width: "100%" }} />
        <div className="hint" style={{ marginTop: 3 }}>Escreva o nome que o cliente vai reconhecer na entrega.</div></div>
    </div>
    <Eletros a={a} set={set} />
    {falta.length > 0 && <div className="obsw" style={{ marginBottom: 8 }}>⚠️ Conferir: {falta.join(", ")}</div>}
    {(() => { const tm = termoDoAmb(a, ferragens); const ft = faltaNoTermo(tm); return <div style={{ margin: "4px 0 10px", padding: "8px 10px", border: "1px solid var(--pj-l2,#e6e9ee)", borderRadius: 10 }}>
      <div className="lbl2" style={{ display: "flex", gap: 8, alignItems: "center" }}>Termo de ciência do material <span className="hint" style={{ fontWeight: 500, textTransform: "none", letterSpacing: 0 }}>· vai preenchido para o cliente conferir (ele pode corrigir na assinatura){a.termo ? "" : " · montado da conferência acima"}</span>
        {a.termo && <button type="button" className="lk" style={{ marginLeft: "auto" }} onClick={() => set(x => ({ ...x, termo: null }))}>refazer da conferência</button>}</div>
      <TermoMaterial compacto v={tm} sugCores={sugCores} onChange={t => set(x => ({ ...x, termo: t }))} />
      {ft.length > 0 && <div className="hint" style={{ color: "#8a5d00", marginTop: 4 }}>Em branco: {ft.join(", ")} — o cliente vai ter que preencher na assinatura.</div>}
    </div>; })()}
    <div className="lbl2">Ficha do ambiente</div>
    {fic.map(([k, v]) => <div key={k} className={"pjrow" + (v === true ? " on" : v === false ? " no" : "")}><b>{k}</b>
      <span className="yn"><button type="button" className={v === true ? "y" : ""} onClick={() => set(x => ({ ...x, ficha: { ...(x.ficha || {}), [k]: v === true ? null : true } }))}>Sim</button><button type="button" className={v === false ? "pjn" : ""} onClick={() => set(x => ({ ...x, ficha: { ...(x.ficha || {}), [k]: v === false ? null : false } }))}>Não</button></span></div>)}
    <textarea rows={2} value={a.fichaObs || ""} onChange={e => set(x => ({ ...x, fichaObs: e.target.value }))} placeholder={fic.some(([, v]) => v === false) ? "Explique o “Não” (obrigatório) — ex.: cliente vai mover o ponto de água até 30/11" : "Observação deste ambiente (vai na folha do ambiente)"} style={{ width: "100%", marginTop: 4, ...(fic.some(([, v]) => v === false) && (a.fichaObs || "").trim().length < 3 ? { borderColor: "#c98a12" } : {}) }} />
    <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
      <span className="lbl2" style={{ margin: 0 }}>Imagens:</span>
      {(a.imagens || []).length ? <span className="pjthumbs" style={{ marginTop: 0 }}>{(a.imagens || []).slice(0, 5).map((m, j) => <Miniatura key={j} a={{ ...m, tipo: "img", url: m.url || (arqs?.ck || []).find(x => x.path === m.path)?.url || "" }} c={c} />)}</span> : <span className="hint">nenhuma</span>}
      <button className="lk" onClick={() => setImgs(true)}>{(a.imagens || []).length ? "alterar" : "vincular imagens do projeto"}</button>
      {visiveis.length > 0 && <button className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={() => setVerItens(v => !v)}>{verItens ? "▾ esconder itens" : "▸ " + visiveis.length + " itens da listagem"}</button>}
      {a.itensDe && <span className="hint">itens junto com “{a.itensDe}”</span>}
    </div>
    {verItens && visiveis.length > 0 && <div style={{ overflowX: "auto", marginTop: 6 }}><table style={{ width: "100%", fontSize: 12.5, borderCollapse: "collapse" }}>
      <thead><tr style={{ textAlign: "left", color: "var(--pj-f)" }}><th style={{ padding: "4px 6px" }}>Item</th><th>Qtd</th><th>Descrição</th><th>Medidas</th><th>Mat.</th>{todos.length > 1 && <th>Ambiente (separar)</th>}</tr></thead>
      <tbody>{visiveis.map((l, j) => <tr key={l.item + "-" + j} style={{ borderTop: "1px solid var(--pj-l2)" }}>
        <td style={{ padding: "4px 6px", color: "var(--pj-f)" }}>{l.item}</td><td>{l.qtd}</td><td>{l.descricao}</td><td style={{ whiteSpace: "nowrap" }}>{l.medidas}</td>
        <td>{[l.material, l.espessura ? l.espessura + "mm" : ""].filter(Boolean).join(" ")}</td>
        {todos.length > 1 && <td><select value={a._k} onChange={e => mover(l, e.target.value)} style={{ padding: "2px 4px", fontSize: 12 }}>{todos.map((t, k) => <option key={t._k} value={t._k}>{t.nome || "Ambiente " + (k + 1)}</option>)}</select></td>}
      </tr>)}</tbody></table></div>}
  </div>;
}

/** 💵 Etapa 5 · recuperação: quanto o projeto final ficou abaixo do cupom, e a comissão do projetista.
 *  O projetista informa UMA coisa — quanto ficou o projeto final. O valor do cupom e o % de desconto da venda
 *  vêm do ticket do Exact, e a conta é feita no servidor (comissão é dinheiro, não pode depender da tela).
 *  Faixas sobre o valor recuperado, iguais à planilha: até 499,99 não paga · até 2.999,99 paga 2% · 3.000+ paga 5%. */
function RecuperacaoEtapa5({ c, projetista, toast, dados, ambientes }: { c: any; projetista: string; toast: (m: string) => void; dados?: any; ambientes?: string[] }) {
  const [vf, setVf] = useState("");
  const [vt, setVt] = useState("");   // nº da venda tirada no Tático depois do checklist
  const [obs, setObs] = useState("");
  const [r, setR] = useState<any>(null);
  const [ocupado, setOcupado] = useState(false);
  // valores digitados à mão: usados quando o ticket do Exact não trouxe (venda 100% promissória,
  // venda lançada com erro…) ou quando o que veio do Exact está errado. O projetista lê no Tático.
  const [mao, setMao] = useState(false);
  const [mVi, setMVi] = useState(""); const [mDp, setMDp] = useState("");
  const num = (x: string) => { const t = String(x || "").replace(/[R$\s.]/g, "").replace(",", "."); const q = Number(t); return isFinite(q) && t !== "" ? q : null; };
  const ex = dados?.venda || {};
  // base da comissão = TETO do projeto final (só os cupons de planejado), nunca o bruto da venda,
  // que inclui a linha pronta e não passa pelo projeto
  const { teto, nPronta } = tetoVenda(dados);
  const exVi = teto == null ? null : Number(teto);
  const exDp = ex.descontoPct == null ? null : Number(ex.descontoPct) / 100;
  const semExact = exVi == null || exDp == null;
  // percentual digitado ("79,3611") vira fração; se a pessoa já digitar fração ("0,79"), também vale
  const mDpn = (() => { const n = num(mDp); return n == null ? null : n > 1 ? n / 100 : n; })();
  const vi = mao ? num(mVi) : exVi;
  const dp = mao ? mDpn : exDp;
  const dpPct = dp == null ? null : Math.round(dp * 1e6) / 1e4;   // de volta para % só para mostrar
  const brl = (x: any) => x == null ? "—" : "R$ " + Number(x).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const carregar = () => A.ckRecupLista(undefined, undefined, undefined).then((d: any) => {
    const m = ((d?.linhas || []) as any[]).find(x => x.chamado === c.id);
    if (m) { setR(m); setVf(m.valorFinal == null ? "" : String(m.valorFinal).replace(".", ",")); setObs(m.obs || ""); setVt(m.vendaTatico || "");
      if (m.manual) { setMao(true); setMVi(String(m.valorInicial ?? "").replace(".", ",")); setMDp(String(Math.round(Number(m.descontoPct) * 1e6) / 1e4).replace(".", ",")); } }
  }).catch(() => null);
  useEffect(() => { carregar(); }, [c.id]);
  useEffect(() => { if (semExact) setMao(true); }, [semExact]);
  // o mesmo cálculo do servidor, só para a pessoa ver antes de salvar
  const vfn = num(vf);
  const dif = vi != null && vfn != null ? Math.max(0, Math.round((vi - vfn) * 100) / 100) : null;
  const rec = dif != null && dp != null ? Math.round(dif * (1 - dp) * 100) / 100 : null;
  const faixa = rec == null ? null : rec <= 499.99 ? 0 : rec < 3000 ? 0.02 : 0.05;
  const com = rec != null && faixa != null ? Math.round(rec * faixa * 100) / 100 : null;
  const travado = r && ["aprovado", "pago"].includes(r.status);
  const salvar = async () => {
    if (vi == null || vi <= 0) { toast("Informe o valor do cupom"); return; }
    if (dp == null || dp < 0 || dp >= 1) { toast("Informe o percentual de desconto da venda"); return; }
    setOcupado(true);
    try { await A.ckRecupSalvar(c.id, { valorFinal: vf, valorInicial: String(vi), descontoPct: String(dp), obs, projetista, vendaTatico: vt, manual: mao });
      await carregar(); toast("Recuperação informada — vai para o financeiro aprovar"); }
    catch (e: any) { toast(e.message || "não salvou"); } finally { setOcupado(false); }
  };
  const faltaExact = vi == null || dp == null;
  const campoMao = (rot: string, v: string, set: (x: string) => void, ph: string, dica: string) =>
    <label style={{ display: "block", fontSize: 12.5, maxWidth: 220, flex: "1 1 180px" }}>
      <span style={{ display: "block", fontWeight: 700, marginBottom: 2 }}>{rot}</span>
      <input inputMode="decimal" value={v} disabled={travado} onChange={e => set(e.target.value)} placeholder={ph} style={{ width: "100%" }} />
      <small style={{ color: "var(--pj-s)" }}>{dica}</small></label>;
  return <div className="box" style={{ marginTop: 10 }}>
    <h4>💵 Recuperação do projeto <span className="hint" style={{ fontWeight: 400 }}>· comissão do projetista</span></h4>
    {mao
      ? <div className="hint" style={{ marginBottom: 8 }}>
          {semExact
            ? <>O ticket do Exact não trouxe o cupom e o desconto desta venda (acontece com venda 100% promissória ou lançada com erro). <b>Informe os três valores como estão no Tático</b> — vai para o financeiro conferir do mesmo jeito.</>
            : <>Valores informados à mão — vão para o financeiro conferir. {!travado && <button type="button" className="lk" style={{ textTransform: "none", letterSpacing: 0 }} onClick={() => setMao(false)}>usar o que veio do Exact</button>}</>}
        </div>
      : <div className="hint" style={{ marginBottom: 8 }}>Cupom <b>{brl(vi)}</b>{nPronta > 0 ? <> <span title="A linha pronta não passa pelo projeto, então fica de fora da conta">(só os cupons de planejado — sem a linha pronta)</span></> : ""} · desconto da venda <b>{String(ex.descontoPct).replace(".", ",")}%</b>. Informe quanto ficou o projeto final que você fechou.
          {!travado && <> · <button type="button" className="lk" style={{ textTransform: "none", letterSpacing: 0 }}
            onClick={() => { setMao(true); setMVi(String(exVi).replace(".", ",")); setMDp(String(ex.descontoPct).replace(".", ",")); }}>veio errado? informar à mão</button></>}
        </div>}
    {<>
      {mao && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        {campoMao("Valor do cupom", mVi, setMVi, "0,00", "o valor cheio, antes do desconto")}
        {campoMao("% de desconto da venda", mDp, setMDp, "0,00", "o mesmo percentual do Tático")}
      </div>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <label style={{ display: "block", fontSize: 12.5, maxWidth: 220, flex: "1 1 180px" }}><span style={{ display: "block", fontWeight: 700, marginBottom: 2 }}>Valor do projeto final</span>
          <input inputMode="decimal" value={vf} disabled={travado} onChange={e => setVf(e.target.value)} placeholder="0,00" style={{ width: "100%" }} /></label>
        {/* a venda do checklist é tirada no Tático depois, pelo projetista: é esse número que a Regina valida no caixa */}
        <label style={{ display: "block", fontSize: 12.5, maxWidth: 220, flex: "1 1 180px" }}><span style={{ display: "block", fontWeight: 700, marginBottom: 2 }}>Nº da venda no Tático</span>
          <input inputMode="numeric" value={vt} disabled={travado} onChange={e => setVt(e.target.value)} placeholder="a venda que você tirou" style={{ width: "100%" }} />
          <small style={{ color: "var(--pj-s)" }}>é o que o financeiro valida</small></label>
      </div>
      {dif != null && <div style={{ marginTop: 10, border: "1px solid var(--pj-l2,#e6e9ee)", borderRadius: 10, padding: "8px 10px", fontSize: 13 }}>
        {([["Diferença (cupom − projeto final)", brl(dif)],
           ["Recuperado · " + (100 - Number(dpPct || 0)).toFixed(0) + "% da diferença", brl(rec)],
           ["Faixa", faixa === 0 ? "não paga (até R$ 499,99)" : (faixa! * 100) + "%"],
           ["Comissão", brl(com)]] as [string, string][]).map(([k, val], i) =>
          <div key={k} style={{ display: "flex", gap: 8, padding: "2px 0", borderTop: i ? "1px dotted var(--pj-l2,#e6e9ee)" : 0 }}>
            <span style={{ color: "var(--pj-s)" }}>{k}</span><b style={{ marginLeft: "auto" }}>{val}</b></div>)}
        {vfn != null && vi != null && vfn > vi && <div style={{ fontSize: 11.5, color: "#b42318", marginTop: 4 }}>O projeto final passou do cupom — não gera comissão, e a diferença precisa ser cobrada do cliente.</div>}
      </div>}
      <label style={{ display: "block", fontSize: 12.5, marginTop: 8 }}><span style={{ display: "block", fontWeight: 700, marginBottom: 2 }}>Observação (opcional)</span>
        <input value={obs} disabled={travado} onChange={e => setObs(e.target.value)} placeholder="Ex.: cliente tirou o painel da TV" style={{ width: "100%" }} /></label>
      {/* a base mudou depois que a recuperação foi informada (ex.: antes somava a linha pronta): avisa para refazer */}
      {r && !r.manual && !mao && vi != null && r.valorInicial != null && Math.abs(Number(r.valorInicial) - vi) > 0.01 &&
        <div className="note alert" style={{ marginTop: 8, fontSize: 12.5 }}>
          Esta recuperação foi informada com cupom de {brl(r.valorInicial)} e o teto correto desta venda é <b>{brl(vi)}</b>
          {nPronta > 0 ? " (o valor antigo somava a linha pronta, que não passa pelo projeto)" : ""}. Clique em <b>Atualizar a recuperação</b> para refazer a conta.
        </div>}
      {r && <div className={"note" + (r.status === "recusado" ? " alert" : "")} style={{ marginTop: 8, fontSize: 12.5 }}>
        {r.status === "pendente" ? "⏳ Informado — aguardando o financeiro aprovar."
          : r.status === "aprovado" ? "✅ Aprovado pelo financeiro" + (r.decididoPor ? " (" + r.decididoPor + ")" : "") + " · comissão " + brl(r.comissao)
          : r.status === "pago" ? "💰 Pago" + (r.pagoEm ? " em " + fmtDate(r.pagoEm) : "") + " · " + brl(r.comissao)
          : "❌ Recusado" + (r.motivo ? ": " + r.motivo : "")}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        {!travado && <button type="button" className="btn primary sm" disabled={ocupado || vfn == null} onClick={salvar}>
          {ocupado ? "Salvando…" : r ? "Atualizar a recuperação" : "Informar a recuperação"}</button>}
        {/* a folha que o projetista leva ao financeiro (a Regina, do caixa) */}
        <button type="button" className="btn sm" disabled={!r} title={r ? "Folha de 1 página para o financeiro" : "Informe a recuperação primeiro"}
          onClick={() => abrirFinanceiro(c, r, ambientes || [], projetista, { situacao: ex.situacaoVenda || ex.situacao || "" }, toast)}>🖨 Folha para o financeiro</button>
      </div>
      {travado && <div className="hint" style={{ marginTop: 6 }}>Já aprovado pelo financeiro — só o financeiro altera agora.</div>}
    </>}
  </div>;
}

/** só os dígitos com DDD, sem o 55 do país; "" quando não é um número completo */
const foneBR = (t: string) => { const d = String(t || "").replace(/\D/g, ""); const n = d.length > 11 && d.startsWith("55") ? d.slice(2) : d; return n.length === 10 || n.length === 11 ? n : ""; };
type NumeroWhats = { fone: string; rotulo: string };
/** todos os números para quem o contrato pode ir, sem repetir (compara pelos 8 últimos dígitos, como a Kommo).
 *  O campo telefone às vezes guarda mais de um número ("A / B"): cada um vira uma opção. */
function numerosDe(partes: [string | undefined | null, string][]): NumeroWhats[] {
  const out: NumeroWhats[] = [];
  for (const [t, rotulo] of partes) for (const x of String(t || "").split(/[\/;,|\n]| e /).flatMap(x => foneBR(x) ? [x] : telefonesDe(x))) {
    const fone = foneBR(x);
    if (fone && !out.some(o => o.fone.slice(-8) === fone.slice(-8))) out.push({ fone, rotulo });
  }
  return out;
}

/**
 * Escolha do número de WhatsApp: lista os da ficha e deixa digitar outro — às vezes quem está na
 * loja é um terceiro, ou o cliente pede para mandar no celular da filha. O digitado só entra na
 * ficha se a pessoa clicar em guardar. "antes" são números que vêm na frente da lista.
 */
function useNumeroWhats({ c, antes = [], grupo, travado, toast }: { c: any; antes?: [string | undefined | null, string][]; grupo: string; travado: boolean; toast: (m: string) => void }) {
  const { R, st } = useApp() as any;
  const [novos, setNovos] = useState<string[]>([]);
  // a ficha do projetista traz "telefones"; sem ela, usa o checklist que já está carregado no 360
  const extras: string[] = c.telefones || (st?.chamados || []).find((x: any) => x.id === c.id)?.tratativa?.checklist?.telefones || [];
  const nums = numerosDe([
    ...antes, [c.telefone, "telefone da ficha"], [c.telefone2, "telefone 2"],
    ...[...(Array.isArray(extras) ? extras : []), ...novos].map(t => [t, "incluído na ficha"] as [string, string]),
  ]);
  // null = ninguém mexeu ainda: vale o primeiro da lista
  const [num, setNum] = useState<string | null>(null);
  const [digitando, setOutro] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const outro = digitando || !nums.length;
  const valor = num ?? (nums[0]?.fone || "");
  const fone = foneBR(valor);
  const naLista = !!fone && nums.some(n => n.fone.slice(-8) === fone.slice(-8));
  const guardar = async () => {
    setGuardando(true);
    try {
      const r = await A.ckTelefoneIncluir(c.id, fone, R?.me?.()?.nome || "");
      setNovos(l => [...l, fone]); setOutro(false);
      toast(r.ja ? "Esse telefone já estava na ficha" : "Telefone guardado na ficha do cliente");
    } catch (e: any) { toast(e.message || "Não consegui guardar o telefone"); }
    finally { setGuardando(false); }
  };
  const campo = <>
    <div role="radiogroup" aria-label="Número de WhatsApp" style={{ display: "grid", gap: 4, marginTop: 5 }}>
      {nums.map(n => <label key={n.fone} style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 2px", fontSize: 14, cursor: "pointer" }}>
        <input type="radio" name={"num-" + grupo} checked={!outro && fone.slice(-8) === n.fone.slice(-8)} disabled={travado} onChange={() => { setOutro(false); setNum(n.fone); }} />
        <strong>{fmtTel(n.fone)}</strong> <span className="hint" style={{ margin: 0 }}>{n.rotulo}</span></label>)}
      <label style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 2px", fontSize: 14, cursor: "pointer" }}>
        <input type="radio" name={"num-" + grupo} checked={outro} disabled={travado} onChange={() => { setOutro(true); setNum(""); }} />✏️ Outro número</label>
    </div>
    {outro && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 4 }}>
      <input value={valor} onChange={e => setNum(e.target.value)} disabled={travado} inputMode="tel" autoFocus={nums.length > 0} placeholder="WhatsApp com DDD" aria-label="Outro número de WhatsApp"
        style={{ flex: "1 1 190px", minWidth: 0, padding: "8px 10px", fontSize: 14, borderRadius: 8, border: "1.5px solid var(--line,#D5EADD)" }} />
      {fone && !naLista && <button className="btn sm" disabled={guardando || travado} onClick={guardar}>{guardando ? "Guardando…" : "＋ Guardar na ficha"}</button>}
    </div>}
    {outro && !!valor.trim() && !fone && <div className="hint" style={{ marginTop: 4 }}>Digite um número só, com DDD (10 ou 11 dígitos).</div>}
  </>;
  return { fone, campo };
}

/** Manda o link de assinatura pelo número do checklist (Kommo). O botão mostra para qual número vai sair. */
function EnviarLinkWhats({ c, texto, repr, assunto, toast }: { c: any; texto: string; repr?: { nome: string; telefone: string } | null; assunto: string; toast: (m: string) => void }) {
  const { R } = useApp() as any;
  const [indo, setIndo] = useState(false);
  const [feito, setFeito] = useState<{ em: string; para: string } | null>(null);
  const [falhou, setFalhou] = useState("");
  const { fone, campo } = useNumeroWhats({ c, antes: repr ? [[repr.telefone, primeiroNome(cap(repr.nome)) + " (representante)"]] : [], grupo: assunto, travado: indo, toast });
  const enviar = async () => {
    if (!fone) { toast("Escreva o WhatsApp com DDD"); return; }
    setIndo(true); setFalhou("");
    try {
      await A.kommoMensagem({ chamado: c.id, cliente: c.cliente, telefone: "55" + fone, pedido: c.pedido || null, texto, assunto, por: R?.me?.()?.nome || "" });
      setFeito({ em: new Date().toISOString(), para: fone });
      toast("Link disparado para " + fmtTel(fone));
    } catch (e: any) {
      // não abre o WhatsApp de ninguém: mostra o motivo e deixa a pessoa decidir
      setFalhou(e.message || "a Kommo não confirmou o envio");
      toast("Não enviou — o motivo está abaixo do campo");
    } finally { setIndo(false); }
  };
  return <div style={{ marginTop: 10, padding: "9px 11px", border: "1.5px solid var(--line,#D5EADD)", borderRadius: 10 }}>
    <div className="lbl2">Enviar o link por WhatsApp — para qual número?</div>
    {campo}
    <button className="btn sm" style={{ marginTop: 8, background: "var(--wa,#1fa855)", color: "#fff", borderColor: "var(--wa,#1fa855)", ...(fone ? {} : { opacity: .5 }) }}
      disabled={indo || !fone} onClick={enviar}>{indo ? "Enviando…" : fone ? "💬 Enviar para " + fmtTel(fone) : "💬 Enviar pelo checklist"}</button>
    {falhou && <div className="hint" style={{ marginTop: 5, color: "var(--warn)", fontWeight: 600 }}>⚠️ não enviou: {falhou}</div>}
    {feito && <div className="hint" style={{ marginTop: 5 }}>✓ disparado para <strong>{fmtTel(feito.para)}</strong> em {fmtDateTime(feito.em)}</div>}
    <div className="hint" style={{ marginTop: 5 }}>Sai do número da loja (41 3316-9095), não do seu. O WhatsApp só entrega se <strong>esse número</strong> escreveu para a loja nas últimas 24 h. Se não chegar, peça para a pessoa mandar um “oi” nesse número e envie de novo, ou use o QR Code.</div>
  </div>;
}

// ---------------- etapa 3: contrato para assinatura online (link + QR Code) ----------------
const blobParaDataUrl = (b: Blob) => new Promise<string>((ok, er) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = er; r.readAsDataURL(b); });
const ehPdf = (n: string) => /\.pdf$/i.test(n || "");
/** abre o HTML numa janela e manda imprimir */
function imprimirHtml(html: string, w?: Window | null) {
  const j = w || window.open("", "_blank"); if (!j) return false;
  j.document.open(); j.document.write(html); j.document.close();
  setTimeout(() => { try { j.focus(); j.print(); } catch { /* */ } }, 900);
  return true;
}
function ContratoAssinado({ ct, toast }: { ct: any; toast: (m: string) => void }) {
  const [abrindo, setAbrindo] = useState(false);
  async function imprimir() {
    const w = window.open("", "_blank"); if (!w) { toast("Libere as janelas (pop-up) do navegador"); return; }
    w.document.write("<p style='font:16px system-ui;padding:30px'>Abrindo o contrato assinado…</p>"); setAbrindo(true);
    try { const html = await (await fetch(ct.url)).text(); imprimirHtml(html, w); } catch (e: any) { toast(e.message || "Não foi possível abrir"); w.close(); } finally { setAbrindo(false); }
  }
  return <div className="imp" style={{ background: "#e6f4e9", borderColor: "#9fc5a8", marginBottom: 12 }}>
    {ct.selfie && <img src={ct.selfie} alt="" style={{ width: 64, height: 80, objectFit: "cover", borderRadius: 8, border: "1px solid #9fc5a8" }} />}
    <div><b>✅ Contrato assinado</b><span>por <b>{ct.nome}</b> em {fmtDateTime(ct.assinado_em)} · com selfie{ct.exact ? " · enviado ao Exact" : ""}</span>
      {(ct.alteracoes || []).length > 0 && <div style={{ marginTop: 6, color: "#9b1c1c", fontSize: 12.5 }}><b>O cliente alterou o termo do material:</b>{ct.alteracoes.map((x: string, i: number) => <div key={i}>• {x}</div>)}</div>}</div>
    <button className="btn sm" disabled={abrindo || !ct.url} onClick={imprimir}>{abrindo ? "Abrindo…" : "🖨 Imprimir contrato assinado"}</button>
  </div>;
}
function Etapa3({ c, t0, ambs, proj, imgsProj = [], naoInc, obs, ferragens, arqs, liberado, ocupado, toast, gerar, ct, setCt, ambFechados = [], assinado, seguir, antes }: any) {
  const [montando, setMontando] = useState("");
  const [refazer, setRefazer] = useState(false); // refazer o contrato depois de assinado / aguardando o titular
  // quem está aqui é o titular da compra? Se não, ele assina como representante e o titular assina depois, pelo 2º link.
  const [quem, setQuem] = useState<"" | "titular" | "representante">("");
  // ambientes que entram NESTE contrato (às vezes um ambiente fica para depois e o resto já é fechado)
  const [ambSel, setAmbSel] = useState<string[] | null>(null);   // null = todos
  const nomesAmb = (ambs as Amb[]).map(a => a.nome.trim()).filter(Boolean);
  const ambFaltam = nomesAmb.filter(n => !ambFechados.includes(n));
  const entra = (n: string) => !ambSel || ambSel.includes(n);
  const ambsDoContrato = (ambs as Amb[]).filter(a => entra(a.nome.trim()));
  const [reprNome, setReprNome] = useState("");
  const [reprTel, setReprTel] = useState("");
  // contrato já gerado: a resposta vem dele, senão "Gerar de novo" pediria algo que não está na tela
  useEffect(() => { if (!ct || quem) return; if (ct.representante) { setQuem("representante"); setReprNome(ct.representante); setReprTel(ct.reprTelefone || ""); } else if (ct.token) setQuem("titular"); }, [ct?.token, ct?.representante]);
  const nome = `Checklist_${primeiroNome(cap(c.cliente))}_${c.pedido}.pdf`;
  const link = ct?.token ? location.origin + "/contrato?t=" + ct.token : "";
  const linkTitular = ct?.tokenTitular ? location.origin + "/contrato?t=" + ct.tokenTitular : "";
  /** os dados do contrato, com todas as imagens embutidas (as do Exact, as do checklist e as páginas dos PDFs de imagens) */
  async function montar(): Promise<{ dados: ContratoDados; falhas: string[] }> {
    // links novos dos arquivos do checklist (os que acabaram de subir ainda não estão na lista, e os links vencem em 1 hora)
    let ck: any[] = arqs?.ck || [];
    try { ck = (await A.ckArquivos(c.id)).ck || ck; } catch { /* usa a lista que já tinha */ }
    const falhas: string[] = [];
    const blobDe = async (m: Img): Promise<Blob | null> => {
      if (m.fonte === "legacy" && m.id) return A.ckBaixar(c.id, m.id);
      const u = m.fonte === "checklist" ? ck.find((x: any) => x.path === m.path)?.url || "" : m.url || "";
      if (!u) return null;
      const r = await fetch(u); if (!r.ok) throw new Error("arquivo " + r.status);
      return r.blob();
    };
    const ambientes: ContratoDados["ambientes"] = [];
    for (const a of ambsDoContrato) {
      const imgs: { nome: string; src: string }[] = [];
      for (const m of a.imagens || []) {
        try {
          const b = await blobDe(m); if (!b) { falhas.push(m.nome + " (arquivo não encontrado)"); continue; }
          if (ehPdf(m.nome) || b.type === "application/pdf") {
            const pags = await pdfParaImagens(b);
            if (!pags.length) falhas.push(m.nome + " (PDF sem páginas)");
            pags.forEach((src, i, l) => imgs.push({ nome: m.nome + (l.length > 1 ? " · pág. " + (i + 1) : ""), src }));
          } else imgs.push({ nome: m.nome, src: await blobParaJpeg(b).catch(() => blobParaDataUrl(b)) });
        } catch (e: any) { falhas.push(m.nome + " (" + (e?.message || "não abriu") + ")"); }
      }
      // a listagem de itens não vai mais no contrato (pedido da loja): o documento fica no termo, no checklist e nas imagens
      ambientes.push({ nome: a.nome.trim(), termo: termoDoAmb(a, ferragens), ficha: fichaDe(a).map(([k, v]) => [k, v ?? null]), fichaObs: [a.fichaObs, a.obs].filter(Boolean).join(" — "),
        // os eletros entram no contrato: a dimensão define o nicho, e o cliente tem que assinar sabendo qual é
        eletros: (a.eletros || []).filter((x: any) => (x?.nome || "").trim() || (x?.dim || "").trim()),
        imagens: imgs });
    }
    return { dados: { venda: String(c.pedido || ""), cliente: String(c.cliente), endereco: endereco(c) || "—", vendedor: cap(c.vendedor || "") || "—", projetista: proj,
      data: fmtDate(hojeISO()), ambientes, naoInclusos: naoInc, obs, ferragens,
      representante: quem === "representante" ? { nome: reprNome.trim(), telefone: reprTel.trim() } : null }, falhas };
  }
  async function gerarLink() {
    if (!liberado) { toast("Termine a conferência por ambiente (nada em amarelo) antes de gerar o contrato"); return; }
    if (!ambsDoContrato.length) { toast("Escolha pelo menos um ambiente para este contrato"); return; }
    if (!quem) { toast("Diga se quem vai assinar é o titular da compra"); return; }
    if (quem === "representante" && reprNome.trim().length < 5) { toast("Escreva o nome completo de quem vai assinar"); return; }
    if (quem === "representante" && sanitizeWhats(reprTel).length < 10) { toast("Informe o telefone de quem vai assinar"); return; }
    if (ct?.status === "pendente" && !confirm("Já existe um link aguardando o cliente. Gerar um novo cancela o anterior. Continuar?")) return;
    if (!(await antes())) return;
    setMontando("link");
    try {
      const { dados, falhas } = await montar();
      if (falhas.length && !confirm("Estas imagens NÃO entraram no contrato:\n\n• " + falhas.join("\n• ") + "\n\nGerar o link mesmo assim?")) return;
      const nImg = dados.ambientes.reduce((n, a) => n + a.imagens.length, 0);
      // o cliente assina declarando que viu as imagens do projeto: sem imagem, o contrato não vale a pena
      if (!nImg && !confirm((imgsProj.length
        ? "Você anexou " + imgsProj.length + " arquivo(s) de imagem do projeto, mas NÃO marcou de qual ambiente cada um é.\n\n"
        : "Nenhuma imagem do projeto foi anexada.\n\n")
        + "O contrato vai sair SEM as imagens e o cliente vai assinar declarando que viu um projeto que não está no documento.\n\n"
        + (imgsProj.length ? "Volte em “Conferência e imagens” e marque o ambiente de cada arquivo.\n\n" : "")
        + "Gerar assim mesmo?")) return;
      const r = await A.ckContrato("criar", c.id, { dados });
      setCt({ token: r.token, status: "pendente", expira: r.expira, representante: quem === "representante" ? reprNome.trim() : "", reprTelefone: reprTel.trim() });
      setRefazer(false);
      toast(quem === "representante" ? "Contrato gerado — quem está aqui assina como representante" : "Contrato gerado — mostre o QR Code ao cliente");
    } catch (e: any) { toast(e.message || "Não foi possível gerar o contrato"); }
    finally { setMontando(""); }
  }
  /** imprime o contrato para o cliente ler no papel (online = a mesma versão que ele vai assinar no celular) */
  async function imprimir(online: boolean) {
    if (!liberado) { toast("Termine a conferência por ambiente (nada em amarelo) antes"); return; }
    const w = window.open("", "_blank");
    if (!w) { toast("Libere as janelas (pop-up) do navegador para imprimir"); return; }
    w.document.write("<p style='font:16px system-ui;padding:30px'>Montando o contrato para impressão…</p>");
    setMontando(online ? "ler" : "papel");
    try {
      const { dados, falhas } = await montar();
      if (falhas.length) toast("Imagens que não entraram: " + falhas.join(", "));
      imprimirHtml(contratoHtml(dados, null, null, location.origin + "/logo.png"), w);
      if (!online) await gerar(1 + ambs.length + 2);
    } catch (e: any) { toast(e.message || "Não foi possível montar a impressão"); try { w.close(); } catch { /* */ } }
    finally { setMontando(""); }
  }
  const tel = sanitizeWhats(c.telefone || c.telefone2 || "");
  /** quais ambientes entram neste contrato — dá para fechar um e deixar o resto para depois */
  const escolhaAmbientes = <div style={{ marginTop: 10, padding: "9px 12px", borderRadius: 10, background: "#f6f7f9", border: "1.5px solid var(--line,#D5EADD)" }}>
    <b style={{ fontSize: 13.5 }}>Quais ambientes entram neste contrato?</b>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
      <button className={"btn sm" + (!ambSel ? " primary" : "")} onClick={() => setAmbSel(null)}>Todos ({nomesAmb.length})</button>
      <button className={"btn sm" + (ambSel ? " primary" : "")} onClick={() => setAmbSel(ambSel || nomesAmb.slice())}>Escolher ambientes</button>
    </div>
    {ambSel && <>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>{nomesAmb.map(n =>
        <label key={n} style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "6px 10px", borderRadius: 8, cursor: "pointer", fontSize: 13.5, fontWeight: 700,
          background: entra(n) ? "#e6f4e9" : "#fff", border: "1.5px solid " + (entra(n) ? "#9fc5a8" : "var(--line,#D5EADD)") }}>
          <input type="checkbox" checked={entra(n)} onChange={e => setAmbSel(v => e.target.checked ? [...(v || []), n] : (v || []).filter(x => x !== n))} />{n}</label>)}</div>
      <div className="hint" style={{ marginTop: 6 }}>
        {ambsDoContrato.length ? <>Este contrato vai com <b>{ambsDoContrato.length} de {nomesAmb.length}</b> ambiente(s): {ambsDoContrato.map(a => a.nome.trim()).join(", ")}.
          {ambsDoContrato.length < nomesAmb.length && <> Os outros ({nomesAmb.filter(n => !entra(n)).join(", ")}) ficam para um contrato depois — é só gerar outro link quando estiverem prontos.</>}</>
          : <b style={{ color: "#8a5d00" }}>Escolha pelo menos um ambiente.</b>}</div>
    </>}
  </div>;
  /** quem está no checklist nem sempre é quem comprou: aí ele assina como representante e o titular assina depois */
  const perguntaTitular = <div style={{ marginTop: 10, padding: "9px 12px", borderRadius: 10, background: "#f6f7f9", border: "1.5px solid var(--line,#D5EADD)" }}>
    <b style={{ fontSize: 13.5 }}>Quem está aqui para assinar é o titular da compra ({cap(c.cliente)})?</b>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
      <button className={"btn sm" + (quem === "titular" ? " primary" : "")} onClick={() => { setQuem("titular"); setReprNome(""); setReprTel(""); }}>Sim, é o titular</button>
      <button className={"btn sm" + (quem === "representante" ? " primary" : "")} onClick={() => setQuem("representante")}>Não — é outra pessoa</button>
    </div>
    {quem === "representante" && <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
      <input value={reprNome} onChange={e => setReprNome(e.target.value)} placeholder="Nome completo de quem está aqui para assinar"
        style={{ width: "100%", boxSizing: "border-box", padding: "9px 10px", fontSize: 14, borderRadius: 8, border: "1.5px solid var(--line,#D5EADD)" }} />
      <input value={reprTel} onChange={e => setReprTel(e.target.value)} placeholder="Telefone de quem está aqui (WhatsApp)" inputMode="tel"
        style={{ width: "100%", boxSizing: "border-box", padding: "9px 10px", fontSize: 14, borderRadius: 8, border: "1.5px solid var(--line,#D5EADD)" }} />
      <div className="hint">Essa pessoa assina como <b>representante</b> de {cap(c.cliente)}. No fim da assinatura dela abre um botão de WhatsApp com o link já endereçado ao titular{tel ? " (" + (c.telefone || c.telefone2) + ")" : ""}. O contrato fica pronto com as duas assinaturas.</div>
    </div>}
  </div>;
  const copiar = async () => { try { await navigator.clipboard.writeText(link); toast("Link copiado"); } catch { prompt("Copie o link:", link); } };
  const imp = t0.impressao;
  return <div>
    <div className="sec">3 · Contrato para o cliente assinar <span className="src p-b">termo do material + geral + imagens · sem valores</span></div>
    {!liberado && <div className="alert">O contrato libera quando a conferência de todos os ambientes estiver completa (nada em amarelo). Volte à etapa 2.</div>}
    {ct?.status === "assinado" ? <>
      <ContratoAssinado ct={ct} toast={toast} />
      {/* o contrato assinado não cobriu todos os ambientes: dá para fechar o resto num contrato à parte,
          sem cancelar o que já foi assinado (era o que levava a equipe a cancelar e refazer tudo) */}
      {ambFechados.length > 0 && ambFaltam.length > 0 && <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, background: "#FFF8E8", border: "1.5px solid #F0D9A8" }}>
        <b style={{ fontSize: 14 }}>Faltam {ambFaltam.length} ambiente(s) neste cliente</b>
        <div className="hint" style={{ marginTop: 4 }}>
          Já contratado(s): <b>{ambFechados.join(", ")}</b>.<br />
          Ainda sem contrato: <b style={{ color: "#8a5d00" }}>{ambFaltam.join(", ")}</b>.
        </div>
        <div className="hint" style={{ marginTop: 4 }}>Pode fechar agora ou noutro dia. O contrato assinado continua valendo e não é cancelado.</div>
        <button className="btn primary sm" style={{ marginTop: 8 }}
          onClick={() => { setAmbSel(ambFaltam.slice()); setRefazer(true); }}>➕ Fazer o contrato dos que faltam</button>
      </div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
        <button className="btn sm" style={{ background: "#3f8f4f", color: "#fff", borderColor: "#3f8f4f" }} onClick={seguir}>Seguir → Finalizar atendimento</button>
        <button className="btn sm ghost" onClick={() => setRefazer(v => !v)}>{refazer ? "✕ Deixar como está" : "↻ Fazer um contrato novo"}</button>
      </div>
      {refazer && <div className="imp" style={{ marginTop: 10, alignItems: "flex-start", flexWrap: "wrap", background: "#fff8e8", borderColor: "#f0d9a8" }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <b style={{ fontSize: 14.5 }}>Fazer um contrato novo</b>
          <span>Use quando o contrato assinado saiu errado — sem as imagens do projeto, com o ambiente errado, ou assinado por quem não era o titular.</span>
          <div className="hint" style={{ marginTop: 6 }}>O contrato que já foi assinado <b>continua guardado na etapa 4</b>, com a prova da assinatura. O novo entra ao lado dele; não apaga nada.</div>
          {escolhaAmbientes}
          {perguntaTitular}
          <button className="btn primary sm" style={{ marginTop: 10 }} disabled={!liberado || !!montando || !!ocupado} onClick={gerarLink}>{montando === "link" ? "Montando o contrato…" : "📲 Gerar o link do contrato novo"}</button>
        </div>
      </div>}
    </> : ct?.status === "aguardando_titular" ? <div className="imp" style={{ alignItems: "flex-start", flexWrap: "wrap", background: "#E0F5E9", borderColor: "#BFE0CE" }}>
      {linkTitular && <img src={qrDataUrl(linkTitular, 240)} alt="QR Code para o titular" style={{ width: 200, height: 200, border: "1px solid var(--line,#D5EADD)", borderRadius: 10, background: "#fff" }} />}
      <div style={{ flex: 1, minWidth: 240 }}>
        <b style={{ fontSize: 15 }}>✍️ Conferência assinada por {ct.nome} (representante)</b>
        <span>Falta a assinatura de <b>{cap(c.cliente)}</b>, titular da compra. O contrato só fica pronto com as duas.</span>
        <div className="hint" style={{ margin: "8px 0", wordBreak: "break-all" }}>{linkTitular}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(linkTitular); toast("Link do titular copiado"); } catch { prompt("Copie o link:", linkTitular); } }}>📋 Copiar link do titular</button>
          {/* o documento com a assinatura do representante, marcado INCOMPLETO em todas as páginas:
              a loja precisa ver e guardar o que já foi conferido enquanto a 2ª assinatura não vem */}
          {ct.urlParcial && <button className="btn sm" onClick={async () => {
            const w = window.open("", "_blank"); if (!w) { toast("Libere as janelas (pop-up) do navegador"); return; }
            w.document.write("<p style='font:16px system-ui;padding:30px'>Abrindo…</p>");
            try { const h = await (await fetch(ct.urlParcial)).text(); w.document.open(); w.document.write(h); w.document.close(); }
            catch { w.close(); toast("Não foi possível abrir o documento"); }
          }}>📄 Ver o que já foi assinado (incompleto)</button>}
        </div>
        {ct.urlParcial && <div className="hint" style={{ marginTop: 6 }}>
          Esse documento sai marcado <b>INCOMPLETO</b> em todas as páginas e <b>não vale como contrato assinado</b> — serve para a loja ver e guardar o que {ct.nome} conferiu. O contrato válido só existe com as duas assinaturas.
        </div>}
        <EnviarLinkWhats key="titular" c={c} assunto="contrato-titular" toast={toast}
          texto={`Olá, ${primeiroNome(cap(c.cliente))}! Aqui está o link para você assinar o contrato do checklist do seu projeto da Aliança Móveis.\n\n${linkTitular}`} />
        <div className="hint" style={{ marginTop: 8 }}>⏳ Aguardando a assinatura do titular… · link vale até {fmtDateTime(ct.expira)}</div>
        <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setRefazer(v => !v)}>{refazer ? "✕ Deixar como está" : "↻ Refazer o contrato"}</button>
        {refazer && <div style={{ marginTop: 8 }}>
          <div className="hint">Marcou errado quem assina, ou faltou imagem? Corrija aqui e gere de novo — esta conferência é descartada.</div>
          {escolhaAmbientes}
          {perguntaTitular}
          <button className="btn primary sm" style={{ marginTop: 8 }} disabled={!liberado || !!montando || !!ocupado} onClick={gerarLink}>{montando === "link" ? "Montando…" : "📲 Gerar o contrato de novo"}</button>
        </div>}
      </div>
    </div> : ct?.status === "pendente" && link ? <div className="imp" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
      {ct.representante && <div style={{ flexBasis: "100%", background: "#E0F5E9", border: "1.5px solid #BFE0CE", borderRadius: 10, padding: "8px 12px", marginBottom: 8, fontSize: 13.5 }}>
        👤 <b>{ct.representante}</b> assina como <b>representante</b> de <b>{cap(c.cliente)}</b> (titular da compra). Ao assinar, abre o WhatsApp com o link para o titular.</div>}
      <img src={qrDataUrl(link, 240)} alt="QR Code do contrato" style={{ width: 220, height: 220, border: "1px solid var(--line,#D5EADD)", borderRadius: 10, background: "#fff" }} />
      <div style={{ flex: 1, minWidth: 240 }}>
        <b style={{ fontSize: 15 }}>📲 Peça ao cliente para ler o QR Code com a câmera do celular</b>
        <span>No celular ele lê o contrato, marca a ciência de cada item, assina com o dedo e tira uma selfie. Esta tela muda sozinha quando ele terminar.</span>
        <div className="hint" style={{ margin: "8px 0", wordBreak: "break-all" }}>{link}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="btn sm" onClick={copiar}>📋 Copiar link</button>
          <button className="btn sm" disabled={!!montando} onClick={() => imprimir(true)}>{montando === "ler" ? "Montando…" : "🖨 Imprimir para o cliente ler antes"}</button>
          <button className="btn sm ghost" disabled={!!montando} onClick={gerarLink}>{montando === "link" ? "Gerando…" : "↻ Gerar de novo"}</button>
          <button className="btn sm ghost" onClick={async () => { if (!confirm("Cancelar este link? O cliente não vai mais conseguir assinar por ele.")) return; try { await A.ckContrato("cancelar", c.id); setCt(null); } catch (e: any) { toast(e.message); } }}>✕ Cancelar link</button>
        </div>
        <EnviarLinkWhats key={ct.token} c={c} repr={ct.representante ? { nome: ct.representante, telefone: ct.reprTelefone || "" } : null} assunto="contrato-link" toast={toast}
          texto={`Olá, ${ct.representante ? primeiroNome(cap(ct.representante)) : primeiroNome(cap(c.cliente))}! Aqui está o contrato do checklist do projeto da Aliança Móveis para conferir e assinar${ct.representante ? " (venda de " + cap(c.cliente) + ")" : ""}.\n\n${link}`} />
        <div className="hint" style={{ marginTop: 8 }}>⏳ Aguardando a assinatura… · link vale até {fmtDateTime(ct.expira)}</div>
        {/* dá para corrigir quem assina e gerar o link de novo, sem cancelar antes */}
        {escolhaAmbientes}
        {perguntaTitular}
      </div>
    </div> : <div className="imp">
      <div><b>📲 Contrato com assinatura online</b><span>{ct?.status === "expirado" ? "o link anterior expirou — gere outro" : "gera um link e um QR Code para o cliente assinar no celular"}</span>
        <div className="inc"><span>✓ 1 · Termo de ciência do material (vem preenchido, o cliente confere e pode corrigir)</span><span>✓ 2 · Geral — 29 itens com “Sim”</span><span>✓ 3 · Imagens do projeto de cada ambiente + checklist + o que foi comprado</span><span>✓ 4 · Nome, CPF, assinatura na tela e selfie</span></div>
        <div className="hint" style={{ marginTop: 6 }}>O cliente quer ler no papel antes? Use <b>“Imprimir para ler antes”</b> — é o mesmo documento que ele assina no celular.</div>
        {escolhaAmbientes}
        {perguntaTitular}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <button className="btn primary sm" disabled={!liberado || !!montando || !!ocupado} onClick={gerarLink}>{montando === "link" ? "Montando o contrato…" : "📲 Gerar link e QR Code"}</button>
        <button className="btn sm" disabled={!liberado || !!montando} onClick={() => imprimir(true)}>{montando === "ler" ? "Montando…" : "🖨 Imprimir para ler antes"}</button>
      </div>
    </div>}
    {!assinado && <div className="hint" style={{ marginTop: 14 }}>Sem celular / sem internet? <button className="lk" disabled={!liberado || !!montando} onClick={() => imprimir(false)}>{montando === "papel" ? "montando…" : "🖨 imprimir " + nome.replace(/\.pdf$/, "") + " para assinar no papel"}</button>{imp ? " · impresso em " + fmtDateTime(imp.em) : ""} — depois suba o digitalizado na etapa 4.</div>}
  </div>;
}

// ---------------- etapa 4: contrato assinado (online) ou digitalizado do papel ----------------
/** abre o contrato assinado guardado na ficha (vale para os de rodadas anteriores, não só o último) */
function AbrirAssinado({ id, path, toast }: { id: string; path: string; toast: (m: string) => void }) {
  const [indo, setIndo] = useState(false);
  return <button className="btn sm" disabled={indo} title="Abrir o contrato assinado" onClick={async e => {
    e.stopPropagation(); setIndo(true);
    const w = window.open("", "_blank");
    if (!w) { setIndo(false); toast("Libere as janelas (pop-up) do navegador"); return; }
    w.document.write("<p style='font:16px system-ui;padding:30px'>Abrindo o contrato assinado…</p>");
    try { const r = await A.ckContratoAbrir(id, path); const h = await (await fetch(r.url)).text(); w.document.open(); w.document.write(h); w.document.close(); }
    catch (x: any) { w.close(); toast(x.message || "Não consegui abrir"); }
    finally { setIndo(false); }
  }}>{indo ? "abrindo…" : "📄 abrir"}</button>;
}

/** baixa o contrato assinado como arquivo (o servidor manda como anexo) — para guardar ou mandar para o cliente */
function BaixarAssinado({ id, path, toast }: { id: string; path: string; toast: (m: string) => void }) {
  const [indo, setIndo] = useState(false);
  // abre o contrato numa janela e já chama a impressão, para sair em PDF em vez do .html
  return <button className="btn ghost sm" disabled={indo} title="Baixar o contrato assinado em PDF" onClick={async e => {
    e.stopPropagation(); setIndo(true);
    const w = window.open("", "_blank");
    try {
      const r = await A.ckContratoAbrir(id, path);
      const html = await (await fetch(r.url)).text();
      if (w) { w.document.open(); w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch { /* o navegador recusou */ } }, 500); }
      else { const u = r.urlBaixar || r.url; const a = document.createElement("a"); a.href = u; a.rel = "noopener"; a.download = ""; document.body.appendChild(a); a.click(); a.remove(); toast("Libere as janelas do navegador para salvar em PDF"); }
    }
    catch (x: any) { w?.close(); toast(x.message || "Não consegui baixar"); }
    finally { setIndo(false); }
  }}>{indo ? "abrindo…" : "📥 PDF"}</button>;
}

/** documentos que vão para o cliente: contrato assinado em PDF e o detalhamento das imagens */
function DocsDoCliente({ c, t0, ass, arqs, toast, recarregar }: { c: any; t0: any; ass: any[]; arqs?: any; toast: (m: string) => void; recarregar?: () => any }) {
  const [indo, setIndo] = useState("");
  const [passo, setPasso] = useState("");
  const [erro, setErro] = useState<Record<string, string>>({});
  const ultimo = [...ass].reverse().find((a: any) => a.online && a.path);
  const venda = String(c.pedido || "");
  const docs: any[] = t0?.docsCliente || [];
  const doc = (tipo: string) => docs.find((d: any) => d.tipo === tipo);
  // número para onde a conversa da montagem está indo hoje (pode não ser o da ficha): é o que vem marcado
  const [atual, setAtual] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    A.conversaMtLer(c.id).then((d: any) => { if (vivo) setAtual(d?.telefoneEnvio || ""); }).catch(() => { if (vivo) setAtual(""); });
    return () => { vivo = false; };
  }, [c.id]);
  const { fone, campo } = useNumeroWhats({ c, antes: atual ? [[atual, "número escolhido no último envio"]] : [], grupo: "docs", travado: !!indo || atual === null, toast });
  const baixar = (b: Blob, nome: string) => { const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); };
  const guardar = async (tipo: "contrato" | "imagens", b: Blob, nome: string) => {
    try { await A.ckDocCliente(c.id, tipo, nome, b); await recarregar?.(); } catch (e: any) { toast("Gerado, mas não consegui guardar na ficha: " + e.message); }
  };
  /**
   * Envia contrato + imagens pelo WhatsApp da MONTAGEM (Conversa 360) — nunca pelo número do checklist.
   * Janela aberta (cliente escreveu nas últimas 24h): os links saem na hora.
   * Janela fechada: sai o modelo aprovado "Podemos dar continuidade na conversa?" e, quando o
   * cliente responder qualquer coisa, os documentos saem sozinhos.
   */
  const enviar = async (tipo: "contrato" | "imagens") => {
    const d = doc(tipo); if (!d) { toast("Gere o documento primeiro"); return; }
    if (!fone) { toast("Escolha ou escreva o WhatsApp com DDD"); return; }
    setIndo("e" + tipo);
    try {
      const r = await A.conversaMtContrato(c.id, fone);
      setErro(e => ({ ...e, [tipo]: "" }));
      await recarregar?.();
      toast(r.agora
        ? `Enviado para ${fmtTel(fone)} pelo WhatsApp da montagem (${r.docs} documento${r.docs > 1 ? "s" : ""})`
        : fmtTel(fone) + " não falou com a gente nas últimas 24h — mandei \"Podemos dar continuidade na conversa?\". Assim que ele responder, " + (r.docs > 1 ? "os documentos vão" : "o documento vai") + " sozinho.");
    } catch (e: any) {
      setErro(x => ({ ...x, [tipo]: e.message || "Não consegui enviar" }));
      toast(e.message || "Não consegui enviar");
    }
    finally { setIndo(""); }
  };

  const contrato = async () => {
    setIndo("c"); setPasso("abrindo o contrato…");
    try {
      const r = await A.ckContratoAbrir(c.id, ultimo.path);
      const html = await (await fetch(r.url)).text();
      const { pdfDoContrato, nomePdf } = await import("../lib/contratoPdf");
      const b = await pdfDoContrato(html, (f, t) => setPasso("folha " + Math.min(f + 1, t) + " de " + t + "…"));
      const nome = nomePdf("Contrato", c.cliente, venda);
      baixar(b, nome); setPasso("guardando na ficha…"); await guardar("contrato", b, nome);
      toast("Contrato em PDF pronto");
    } catch (e: any) { toast(e.message || "Não consegui gerar o PDF"); }
    finally { setIndo(""); setPasso(""); }
  };

  /**
   * O detalhamento das imagens é INDEPENDENTE do contrato: ele monta direto com as imagens
   * da aba "Conferência e imagens" da ficha. Antes saía do contrato assinado, e aí o
   * contrato gerado sem imagem vinculada deixava o cliente sem nada. Mandar o contrato é
   * uma coisa, mandar as imagens é outra.
   * O ambiente de cada arquivo vem do que o projetista marcou; se não marcou, o nome do
   * arquivo decide ("imagens cozinha.pdf" → Cozinha). Sem ambiente, a imagem vai mesmo assim.
   */
  const imagens = async () => {
    setIndo("i"); setPasso("juntando as imagens…");
    try {
      const { pdfDasImagens, imagensDoContrato, nomePdf } = await import("../lib/contratoPdf");
      const ck: any[] = arqs?.ck || [];
      const ambsT: any[] = t0.ambientes || [];
      const todas: any[] = t0.imagensProjeto || [];
      const kk = (x: any) => x.path || x.id || x.nome;
      const casa = (nomeArq: string, nomeAmb: string) => { const f = palavras(nomeArq), a = palavras(nomeAmb); return a.some(w => f.some(v => v.startsWith(w) || w.startsWith(v))); };
      const ambDe = (m: any) => {
        const marcado = ambsT.find(a => (a.imagens || []).some((y: any) => kk(y) === kk(m)));
        if (marcado) return String(marcado.nome || "").trim();
        const cands = ambsT.filter(a => casa(m.nome || "", a.nome || ""));
        return cands.length === 1 ? String(cands[0].nome || "").trim() : "";
      };
      const blobDe = async (m: any): Promise<Blob | null> => {
        if (m.fonte === "legacy" && m.id) return A.ckBaixar(c.id, m.id);
        const u = m.fonte === "checklist" ? ck.find((x: any) => x.path === m.path)?.url || "" : m.url || "";
        if (!u) return null;
        const r = await fetch(u); if (!r.ok) throw new Error("arquivo " + r.status);
        return r.blob();
      };
      const imgs: { ambiente: string; nome: string; src: string }[] = [];
      const falhas: string[] = [];
      for (const m of todas) {
        setPasso("lendo " + m.nome + "…");
        try {
          const b = await blobDe(m); if (!b) { falhas.push(m.nome + " (arquivo não encontrado)"); continue; }
          const amb = ambDe(m);
          if (ehPdf(m.nome) || b.type === "application/pdf") {
            const pags = await pdfParaImagens(b);
            if (!pags.length) falhas.push(m.nome + " (PDF sem páginas)");
            pags.forEach((src, i, l) => imgs.push({ ambiente: amb, nome: m.nome + (l.length > 1 ? " · pág. " + (i + 1) : ""), src }));
          } else imgs.push({ ambiente: amb, nome: m.nome, src: await blobParaJpeg(b).catch(() => blobParaDataUrl(b)) });
        } catch (e: any) { falhas.push(m.nome + " (" + (e?.message || "não abriu") + ")"); }
      }
      // ficha sem imagem anexada: ainda tenta o que o cliente assinou, para não ficar sem nada
      if (!imgs.length) {
        const r = await A.ckContratoAbrir(c.id, ultimo.path);
        const html = await (await fetch(r.url)).text();
        imgs.push(...imagensDoContrato(html));
      }
      if (!imgs.length) {
        toast(todas.length
          ? "Não consegui abrir nenhuma das imagens anexadas" + (falhas.length ? ": " + falhas.join(", ") : "")
          : "Esta ficha não tem imagens do projeto — anexe na aba “Conferência e imagens”");
        return;
      }
      setPasso("montando o PDF…");
      const b = await pdfDasImagens({ cliente: c.cliente, venda, data: fmtDateTime(ultimo.em).slice(0, 10), imagens: imgs });
      const nome = nomePdf("Projeto", c.cliente, venda);
      baixar(b, nome); setPasso("guardando na ficha…"); await guardar("imagens", b, nome);
      toast(imgs.length + " imagem(ns) no PDF" + (falhas.length ? " · ficou(aram) de fora: " + falhas.join(", ") : ""));
    } catch (e: any) { toast(e.message || "Não consegui montar o PDF das imagens"); }
    finally { setIndo(""); setPasso(""); }
  };

  return <div className="pjab" style={{ marginBottom: 12 }}>
    <h5>📄 Documentos para o cliente <span style={{ fontWeight: 600, color: "var(--pj-s)" }}>· em PDF, sem valores</span></h5>
    {([["contrato", "📄 Contrato assinado em PDF", contrato, "c"], ["imagens", "🖼 Detalhamento das imagens", imagens, "i"]] as const).map(([tipo, rot, fn, k]) => {
      const d = doc(tipo); const envios: any[] = d?.enviado || [];
      return <div key={tipo} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
        <button className={"btn sm" + (tipo === "contrato" ? " primary" : "")} disabled={!!indo} onClick={fn}>{indo === k ? "Gerando…" : (d ? "↻ " : "") + rot}</button>
        {d && <button className="btn sm" style={{ background: "var(--wa,#1fa855)", color: "#fff", borderColor: "var(--wa,#1fa855)" }}
          disabled={!!indo || !fone || atual === null} onClick={() => enviar(tipo)}>{indo === "e" + tipo ? "Enviando…" : fone ? "💬 Enviar para " + fmtTel(fone) : "💬 Enviar ao cliente"}</button>}
        {d && <span className="hint">gerado {fmtDateTime(d.em)}{d.por ? " · " + d.por : ""}</span>}
        {envios.length > 0 && <span className="pjpill p-ok" style={{ margin: 0 }} title={envios.map((e: any) => fmtDateTime(e.em) + (e.por ? " · " + e.por : "") + (e.via === "montagem" ? " · pelo WhatsApp da montagem" : e.via === "checklist" ? " · pelo número do checklist" : " · pelo WhatsApp de quem enviou")).join("\n")}>
          ✓ enviado {envios[envios.length - 1].via === "checklist" ? "pelo checklist" : "no WhatsApp"} {fmtDateTime(envios[envios.length - 1].em)}{envios[envios.length - 1].por ? " · por " + envios[envios.length - 1].por : ""}{envios.length > 1 ? " (" + envios.length + "x)" : ""}</span>}
        {erro[tipo] && <span className="pjpill p-w" style={{ margin: 0 }}>⚠️ não enviou: {erro[tipo]}</span>}
      </div>;
    })}
    {passo && <div className="hint" style={{ marginTop: 6 }}>⏳ {passo}</div>}
    {docs.length > 0 && <div style={{ marginTop: 10, padding: "9px 11px", border: "1.5px solid var(--line,#D5EADD)", borderRadius: 10 }}>
      <div className="lbl2">Enviar por WhatsApp — para qual número?</div>
      {campo}
      <div className="hint" style={{ marginTop: 5 }}>Ao trocar o número, a conversa deste cliente pelo WhatsApp da montagem passa toda para ele, até alguém escolher outro aqui.</div>
    </div>}

    {/* Fora da janela de 24h da Meta, texto livre não chega. Então o 360 pergunta por modelo
        aprovado; a resposta do cliente abre a janela e o envio sai sozinho — com o que estiver
        na ficha NO MOMENTO DO ENVIO, não com o que havia quando pedimos. Se o projetista
        refizer o contrato enquanto o cliente não responde, vai o refeito. */}
    {docs.length > 0 && (() => {
      const lib = t0?.liberacao;
      const dias = lib?.em ? Math.floor((Date.now() - +new Date(lib.em)) / 864e5) : 0;
      if (lib?.status === "aguardando") return <div className="note" style={{ marginTop: 10, ...(dias >= 3 ? { borderColor: "var(--danger)" } : {}) }}>
        {dias >= 3 ? "📞 " : "⏳ "}<b>{dias >= 3 ? "O cliente não respondeu — ligue para ele." : "Aguardando o cliente responder."}</b> Pedimos a liberação em {fmtDateTime(lib.em)}{lib.por ? " · por " + lib.por : ""}{dias >= 3 ? ", há " + dias + " dias" : ""}.
        Assim que ele responder <b>qualquer coisa</b>, o 360 manda {docs.length === 1 ? "o documento" : "os " + docs.length + " documentos"} sozinho.
      </div>;
      if (lib?.status === "enviado") return <div className="note" style={{ marginTop: 10 }}>✅ O cliente liberou e os documentos já foram enviados pelo WhatsApp do checklist.</div>;
      return null;
    })()}
    <div className="hint" style={{ marginTop: 6 }}>O <b>contrato</b> sai igualzinho ao que o cliente assinou, com a assinatura, a selfie e o hash. O <b>detalhamento</b> traz só as imagens do projeto, uma por página, com o ambiente — sem valor, sem listagem e sem dado interno.<br />Escolha o número, clique uma vez em <b>Enviar</b> e pronto: sai pelo <b>WhatsApp da montagem</b> (41 3316-9063), nunca pelo seu WhatsApp. Se o cliente não falou com a gente nas últimas 24h, o 360 manda “Podemos dar continuidade na conversa?” — e quando ele responder <b>qualquer coisa</b>, o documento vai sozinho, sem você voltar aqui. Acompanhe pelo botão 💬 WhatsApp.</div>
  </div>;
}

function Etapa4({ c, t0, ct, arqs, ocupado, setOcupado, toast, registrar, liberado, recarregar }: any) {
  const ass: any[] = t0.assinados || [];
  return <div>
    <div className="sec">4 · Contrato assinado <span className="src p-b">vai para o Exact como “Outros”</span></div>
    {ct?.status === "assinado" && <ContratoAssinado ct={ct} toast={toast} />}
    {!ass.length && <div className="alert">{liberado ? "Aguardando o cliente assinar pelo QR Code (etapa 3)." : "Gere o contrato na etapa 3."}</div>}
    {ass.length > 0 && <div style={{ marginBottom: 12 }}>{ass.map((a, i) => <div key={i} className="pjrow on"><b>{a.online ? "✍️" : "📎"} {a.nome}</b><span className="hint">{fmtDateTime(a.em)}{a.por ? " · " + a.por : ""}</span>
      <span className={"pjpill " + (a.exact ? "p-ok" : "p-w")} style={{ margin: 0 }}>{a.exact ? "Exact ✓" : "só no 360"}</span>
      {a.path && <AbrirAssinado id={c.id} path={a.path} toast={toast} />}{a.path && <BaixarAssinado id={c.id} path={a.path} toast={toast} />}</div>)}</div>}
    {ass.some((a: any) => a.online && a.path) && <DocsDoCliente c={c} t0={t0} ass={ass} arqs={arqs} toast={toast} recarregar={recarregar} />}
    <div className="sec" style={{ marginTop: 6 }}>Assinou no papel? <span className="src p-g">alternativa</span></div>
    <Soltar aceita="application/pdf,image/*" multiplo ocupado={ocupado === "assinado"} estilo={{ padding: 14 }}
      texto={<>⬆ Suba o PDF escaneado com as assinaturas do cliente<br /><span style={{ fontWeight: 500, color: "var(--pj-s)" }}>ou foto pelo celular · pode subir mais de um arquivo</span></>}
      onArquivos={async fs => {
        setOcupado("assinado");
        try { for (const f of fs) { const r = await A.ckSubir(c.id, "assinado", f); await registrar({ nome: r.nome, path: r.path, exact: r.exact }); if (!r.exact) toast(f.name + ": guardado no 360, mas não foi para o Exact" + (r.exactErro ? " (" + r.exactErro.slice(0, 80) + ")" : "")); } }
        catch (e: any) { toast(e.message); } finally { setOcupado(""); }
      }} />
  </div>;
}
