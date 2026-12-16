// Gerente de loja: abrir chamado é o que ele mais faz, então fica em destaque na primeira tela (app e computador).
import { useApp } from "../estado";

/** vale pelo setor, e não pelo perfil: gerente que também tem outro acesso (ex.: Adriel) vê o botão do mesmo jeito */
export const gerenteAbreChamado = (R: any) => R.mySetores().includes("gerente_loja") && !R.ehProprietario() && R.podeCriarCC();

export function BotaoChamado({ abrir, acompanhar }: { abrir: () => void; acompanhar?: () => void }) {
  const { R, st } = useApp() as any;
  const n = st.chamados.filter((c: any) => !R.domMarketing(c) && !R.ehPorta(c) && c.solicitanteId === R.currentUserId && c.status !== "concluida").length;
  return <div className="bt-ch"><button type="button" onClick={abrir}><i>📝</i><span><b>Abrir chamado</b><small>Assistência, vistoria, montagem, pós-venda e medida</small></span><em aria-hidden="true">＋</em></button>
    {acompanhar && n > 0 && <button type="button" className="seg" onClick={acompanhar}>{n === 1 ? "1 chamado seu em andamento" : n + " chamados seus em andamento"}</button>}</div>;
}
