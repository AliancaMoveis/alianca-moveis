// Montadores e capacidade: WhatsApp do montador, envio do formulário e o que ele respondeu.
import { useEffect, useState } from "react";
import { useApp } from "../estado";
import { sb } from "../lib/supabase";
import { A } from "../lib/acoes";
import { abrirWhats, linkWhats } from "../lib/regras";
import { DIAS_C } from "../lib/formMontador";

export type FormMont = { enviado_em: string; enviado_por: string; aberto_em: string | null; respondido_em: string | null; resposta: any; antes: any; regioes: string[] };
const dia = (s: string) => new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const primeiro = (n: string) => { const p = n.replace(/\s*\(.*\)/g, "").trim().split(/\s+/)[0] || ""; return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); };
const ir = (href: string) => { if (href.startsWith("whatsapp://")) abrirWhats(href); else location.href = href; };
const texto = (nome: string, token: string) => `Olá, ${primeiro(nome)}! Aqui é da Aliança Móveis.\n\nPara organizar melhor as suas montagens, queremos saber as regiões e os dias que você prefere, o que você monta e as ferramentas que tem. Leva uns 3 minutos:\n\n${location.origin}/montador?t=${token}\n\nNo mesmo link tem o vídeo do novo aplicativo do montador. O seu acesso a ele chega depois, por aqui.\n\nEste link é só seu. Qualquer dúvida, responda esta mensagem.`;

export function useFormMont() {
  const [f, setF] = useState<Record<string, FormMont>>({});
  const ler = async () => { const { data } = await sb.rpc("mt_form_lista"); setF((data as any) || {}); };
  useEffect(() => { ler(); }, []);
  return { f, ler };
}
export const sitForm = (x?: FormMont) => !x ? "nao" : x.respondido_em ? "ok" : "espera";

export function AcoesMont({ m, x, ler, recarregar }: { m: any; x?: FormMont; ler: () => void; recarregar: () => void }) {
  const { toast } = useApp() as any;
  const [indo, setIndo] = useState(false), [tel, setTel] = useState<string | null>(null);
  const zap = linkWhats(m.telefone || "", "");
  const enviar = async () => {
    setIndo(true);
    const { data, error } = await sb.rpc("mt_form_enviar", { p_montador: m.id });
    setIndo(false);
    if (error) { toast(error.message); return; }
    ler(); ir(linkWhats(m.telefone, texto(m.nome, (data as any).token)));
  };
  const gravar = async () => {
    if (!linkWhats(tel || "", "")) { toast("Escreva o telefone com DDD"); return; }
    try { await A.salvarMontador(m.id, m.nome, tel!); toast("Telefone salvo"); setTel(null); recarregar(); } catch (e: any) { toast(e.message); }
  };
  if (tel !== null) return <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><input autoFocus inputMode="tel" placeholder="(41) 99999-9999" value={tel} onChange={e => setTel(e.target.value)} style={{ width: 160 }} />
    <button className="btn primary sm" onClick={gravar}>Salvar</button><button className="btn ghost sm" onClick={() => setTel(null)}>Cancelar</button></span>;
  if (!zap) return <button className="btn sm" onClick={() => setTel(m.telefone || "")}>Cadastrar telefone</button>;
  return <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
    <button className="btn sm" onClick={() => ir(zap)} title="Abrir a conversa com ele no WhatsApp">💬 WhatsApp</button>
    <button className={"btn sm" + (x?.respondido_em ? "" : " primary")} disabled={indo} onClick={enviar}>📝 {x ? "Reenviar formulário" : "Enviar formulário"}</button>
    <button className="btn ghost sm" onClick={() => setTel(m.telefone || "")}>Mudar telefone</button>
  </span>;
}

/** o que o montador respondeu, em linhas */
export function RespostaMont({ x }: { x?: FormMont }) {
  if (!x) return null;
  if (!x.respondido_em) return <div className="meta" style={{ color: "var(--warn)" }}>Formulário aberto no WhatsApp em {dia(x.enviado_em)}{x.enviado_por ? " por " + x.enviado_por : ""} · {x.aberto_em ? "ele abriu o link, mas ainda não respondeu" : "ele ainda não abriu o link"}</div>;
  const r = x.resposta || {}, l = (a: any[]) => (a || []).join(", ");
  return <details className="fm-resp"><summary>Formulário respondido em {dia(x.respondido_em)} · {r.serra ? "tem serra de corte" : "sem serra de corte"}{r.dias?.length === 7 ? " · domingo a domingo" : r.dias && !r.dias.includes(0) ? " · não monta domingo" : ""}</summary>
    <dl>
      {r.tipos?.length > 0 && <><dt>Projetados</dt><dd>{l(r.tipos)}</dd></>}
      {r.porte && <><dt>Tamanho</dt><dd>{r.porte}</dd></>}
      <dt>Ferramentas</dt><dd>{l([r.serra ? "Serra de corte" : "Sem serra de corte", ...(r.ferramentas || [])])}</dd>
      {r.equipe && <><dt>Trabalha</dt><dd>{r.equipe}</dd></>}
      {r.veiculo && <><dt>Veículo</dt><dd>{r.veiculo}</dd></>}
      {r.camiseta && <><dt>Uniforme</dt><dd>{r.uniforme ? "Tem" : "Não tem"} · camiseta {r.camiseta}</dd></>}
      {r.dias_pref?.length > 0 && <><dt>Prefere</dt><dd>{l(r.dias_pref.map((d: number) => DIAS_C[d]))}</dd></>}
      {r.obs && <><dt>Recado</dt><dd>{r.obs}</dd></>}
      <dt>Ciente</dt><dd>Região é preferência; vai usar o novo aplicativo</dd>
    </dl></details>;
}
