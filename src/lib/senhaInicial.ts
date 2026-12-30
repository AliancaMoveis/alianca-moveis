// Quem ainda usa a senha inicial (a padrão do cadastro) precisa criar uma nova antes de entrar. Quem confere é o banco (0403).
import { sb } from "./supabase";

export async function usaSenhaInicial(tentativa = 0): Promise<boolean> {
  const { data, error } = await sb.rpc("minha_senha_inicial");
  if (!error) return data === true;
  if (tentativa >= 3) throw new Error(error.message);
  await new Promise(r => setTimeout(r, 1000 * (tentativa + 1)));
  return usaSenhaInicial(tentativa + 1);
}
