// Anexar o projeto 3D (DXF do Promob, "Exportar → Arquivo 3D") a um checklist.
// O navegador lê e converte o DXF (pode ter centenas de MB por causa das ferragens) e só a cena leve sobe:
// a função promob-ler guarda em checklist/<chamado>/3d/<id>.json e registra em promob_3d — daí aparece no
// visualizador da área do projetista, do app do montador, da montagem e do pós-venda.
import { lerDxf } from "./dxf";
import { sb } from "../supabase";

export type Alvo = { ck3d: string } | { id: string };

async function chamar(body: any) {
  const { data, error } = await sb.functions.invoke("promob-ler", { body });
  if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* */ } throw new Error(m || "Não foi possível falar com o 360"); }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

/** confere se o DXF veio no formato aprovado (peça por peça) e devolve a cena pronta para subir */
export async function converterDxf(arquivo: File, aoProgresso?: (p: number) => void) {
  if (!/\.dxf$/i.test(arquivo.name)) throw new Error(arquivo.name + ": escolha o arquivo .dxf (no Promob: Exportar → Arquivo 3D).");
  const cena: any = await lerDxf(arquivo, { aoProgresso });
  const pecas = cena.ambientes.flatMap((a: any) => a.pecas.filter((p: any) => !p.oculta));
  if (pecas.length < 4) throw new Error(arquivo.name + ": o DXF quase não tem peças. Confira se exportou o projeto certo (Exportar → Arquivo 3D).");
  // exportação simples: cada módulo vem como um bloco inteiro (sem as chapas) — não serve para a montagem
  const menor = (p: any) => Math.min(p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2]);
  const chapas = pecas.filter((p: any) => menor(p) <= 60).length, blocos = pecas.filter((p: any) => menor(p) >= 300).length;
  const info = { pecas: pecas.length, chapas, blocos };
  if (chapas / pecas.length < 0.4 || blocos / pecas.length > 0.25) throw Object.assign(new Error(arquivo.name + ": este DXF veio só com os blocos dos módulos, sem as peças. Exporte de novo do jeito aprovado (peça por peça)."), { info });
  return { cena, pecas: pecas.length };
}

export async function anexar3d(alvo: Alvo, arquivo: File, op: { promobRef?: string; promobNome?: string; titulo?: string; aoProgresso?: (p: number) => void } = {}) {
  let cena: any;
  try { cena = (await converterDxf(arquivo, op.aoProgresso)).cena; }
  catch (e: any) { // registra o motivo no servidor (para ajustar a conferência), sem atrapalhar a mensagem na tela
    sb.functions.invoke("promob-ler", { body: { acao: "3d-falha", ...alvo, nome: arquivo.name, bytes: arquivo.size, erro: e?.message || String(e), info: e?.info } }).catch(() => {});
    throw e;
  }
  return await chamar({ acao: "3d-salvar", ...alvo, cena, nome: arquivo.name, bytes: arquivo.size, promobRef: op.promobRef || null, promobNome: op.promobNome || null, titulo: op.titulo || null }) as { ok: true; id: string; ref: string; pecas: number };
}

export async function apagar3d(alvo: Alvo, d3: string) {
  return await chamar({ acao: "3d-apagar", ...alvo, d3 });
}

export async function listarArquivos(alvo: Alvo) {
  return await chamar({ acao: "lista", ...alvo }) as { pedido: string; vendas: any[]; arquivos: any[] };
}

/** baixa o .promob original (para abrir no programa Promob e exportar o 3D) */
export async function baixarPromob(alvo: Alvo, ref: string, nomeArquivo: string) {
  const { data, error } = await sb.functions.invoke("promob-ler", { body: { acao: "baixar", ...alvo, ref } });
  if (error) { let m = error.message; try { const j = await (error as any).context?.json?.(); if (j?.erro) m = j.erro; } catch { /* */ } throw new Error(m || "Não foi possível baixar o .promob"); }
  const blob = data instanceof Blob ? data : new Blob([data as any]);
  const u = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = u; a.download = nomeArquivo; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}
