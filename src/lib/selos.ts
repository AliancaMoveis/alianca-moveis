// Selos da lista do call center: ao lado do urgente/crítico, uma linha dizendo o que a ficha tem
// — se existe O.S. e em que pé está, se a montagem já foi feita, se falta criar o ticket, e se o
// cliente já tem ticket em outro setor ou em outra venda (para vincular em vez de duplicar).
//
// Cada linha da lista só diz "preciso do meu selo"; quem busca é este módulo, que junta os pedidos
// de todas as linhas visíveis e faz UMA consulta (cc_selos) para o lote inteiro. Sem isso, uma
// lista de 150 fichas viraria 150 consultas. Medido: 150 fichas em ~30 ms numa chamada só.
import { useEffect, useState } from "react";
import { sb } from "./supabase";

export type Selo = { t: string; tom: "ok" | "warn" | "bad" | "info" };

const VALIDADE = 120_000; // 2 min: a lista recarrega e os selos acompanham, sem repetir consulta a cada rolagem
const LOTE = 200;
const cache = new Map<string, { selos: Selo[]; em: number }>();
const pedidos = new Set<string>();
const ouvintes = new Set<() => void>();
let agendado: any = null;

function avisar() { ouvintes.forEach(f => { try { f(); } catch { /* uma linha com problema não derruba as outras */ } }); }

async function buscar() {
  agendado = null;
  const ids = [...pedidos].slice(0, LOTE);
  if (!ids.length) return;
  ids.forEach(i => pedidos.delete(i));
  try {
    const { data, error } = await sb.rpc("cc_selos", { p_ids: ids });
    if (error) throw error;
    const agora = Date.now(), m = (data || {}) as Record<string, Selo[]>;
    // grava também as fichas sem selo nenhum, senão elas voltam a ser pedidas a cada render
    ids.forEach(id => cache.set(id, { selos: Array.isArray(m[id]) ? m[id] : [], em: agora }));
    avisar();
  } catch {
    // selo é informação extra: se falhar, a lista segue normal. Guarda vazio por pouco tempo
    // para não insistir em loop, e tenta de novo na próxima leva.
    const agora = Date.now() - (VALIDADE - 15_000);
    ids.forEach(id => { if (!cache.has(id)) cache.set(id, { selos: [], em: agora }); });
  }
  if (pedidos.size) agendar();
}

function agendar() { if (!agendado) agendado = setTimeout(buscar, 80); }

/** a linha avisa que quer o selo; a busca sai em lote junto com as outras linhas visíveis */
export function pedirSelo(id: string) {
  const c = cache.get(id);
  if (c && Date.now() - c.em < VALIDADE) return;
  if (!pedidos.has(id)) { pedidos.add(id); agendar(); }
}

export function selosDe(id: string): Selo[] {
  const c = cache.get(id);
  return c ? c.selos : [];
}

/** depois de mexer num ticket, o selo dele precisa ser relido */
export function esquecerSelo(id?: string) { if (id) cache.delete(id); else cache.clear(); }

export function useSelos(id: string): Selo[] {
  const [, redesenhar] = useState(0);
  useEffect(() => {
    if (!id) return;
    const f = () => redesenhar(n => n + 1);
    ouvintes.add(f);
    pedirSelo(id);
    return () => { ouvintes.delete(f); };
  }, [id]);
  return selosDe(id);
}

export const TOM: Record<Selo["tom"], { bg: string; cor: string }> = {
  ok: { bg: "#e3f5e9", cor: "#14632f" },
  warn: { bg: "#fff3dc", cor: "#8a5200" },
  bad: { bg: "#fde8e8", cor: "#9b1c1c" },
  info: { bg: "#eef1f6", cor: "#3b4a63" },
};
