import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb } from "./lib/supabase";
import { carregarEstado, esquecerCarga, type Estado } from "./lib/dados";
import { AppProvider } from "./estado";
import Login, { NovaSenha } from "./telas/Login";
import { usaSenhaInicial } from "./lib/senhaInicial";
import Raiz from "./movel/Raiz";
import { Overlays } from "./comp/Overlays";
import AgendaPublica from "./telas/AgendaPublica";
import Avaliar from "./telas/Avaliar";
import Admissao from "./telas/Admissao";
import Contrato from "./telas/Contrato";
import FormMontador from "./telas/FormMontador";

// /loja = agenda da loja em tela aberta (sem login, só com o link secreto); nada do sistema é carregado
export default function App() {
  if (location.pathname.replace(/\/+$/, "") === "/loja") return <AgendaPublica />;
  // /avaliar?t=… = pesquisa de satisfação do cliente (sem login, só com o link dele)
  if (location.pathname.replace(/\/+$/, "") === "/avaliar") return <Avaliar />;
  // /admissao?t=… = ficha de admissão que o RH manda para quem vai ser contratado (sem login, só com o link)
  if (location.pathname.replace(/\/+$/, "") === "/admissao") return <Admissao />;
  // /contrato?t=… = contrato do checklist para o cliente ler, dar ciência, assinar e tirar a selfie (sem login, só com o link / QR Code)
  if (location.pathname.replace(/\/+$/, "") === "/contrato") return <Contrato />;
  // /montador?t=… = formulário de regiões, dias e ferramentas que o montador responde (sem login, só com o link dele)
  if (location.pathname.replace(/\/+$/, "") === "/montador") return <FormMontador />;
  return <AppLogado />;
}

function AppLogado() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [carga, setCarga] = useState<{ uid: string; e: Estado } | null>(null);
  const [erro, setErro] = useState("");
  const [recuperando, setRecuperando] = useState(false);
  const [senhaOk, setSenhaOk] = useState<{ uid: string; ok: boolean } | null>(null);   // ok = já trocou a senha inicial

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((ev, s) => {
      if (ev === "PASSWORD_RECOVERY") setRecuperando(true);
      esquecerCarga();   // nunca aproveitar a carga de outra sessão/pessoa
      setSessao(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // antes de carregar qualquer coisa: ainda usa a senha inicial?
  useEffect(() => {
    setSenhaOk(null); setErro("");
    const uid = sessao?.user?.id;
    if (!uid) return;
    let vivo = true;
    usaSenhaInicial()
      .then(inicial => { if (vivo) setSenhaOk({ uid, ok: !inicial }); })
      .catch(e => vivo && setErro(e?.message || "Erro ao carregar"));
    return () => { vivo = false; };
  }, [sessao?.user?.id]);

  const liberado = !!senhaOk?.ok && senhaOk.uid === sessao?.user?.id;
  useEffect(() => {
    setCarga(null);
    if (!sessao || !liberado) return;
    const uid = sessao.user.id;
    let vivo = true;
    setErro("");
    carregarEstado(true)
      .then(e => { if (!vivo) return; setCarga({ uid, e }); })
      .catch(e => vivo && setErro(e?.message || "Erro ao carregar"));
    return () => { vivo = false; };
  }, [sessao?.user?.id, liberado]);

  if (sessao === undefined) return <Login carregando />;
  if (recuperando && sessao) return <NovaSenha aoConcluir={() => { setRecuperando(false); setSenhaOk({ uid: sessao.user.id, ok: true }); }} />;
  if (!sessao) return <Login />;
  if (erro) return <Login aviso={"Não foi possível carregar o sistema: " + erro} />;
  if (senhaOk && !senhaOk.ok && senhaOk.uid === sessao.user.id) return <NovaSenha obrigatoria aoConcluir={() => setSenhaOk({ uid: sessao.user.id, ok: true })} />;
  const estado = carga && carga.uid === sessao.user.id ? carga.e : null;
  if (!estado) return <Login carregando />;

  const eu = estado.usuarios.find(u => u.id === sessao.user.id);
  if (!eu || !eu.ativo) {
    return <Login aviso="Seu usuário ainda não tem acesso ao ALIANÇA 360. Fale com a Gestão." sairAntes />;
  }
  return (
    <AppProvider key={eu.id} uid={eu.id} inicial={estado} overlays={(o) => <Overlays {...o} />}>
      <Raiz />
    </AppProvider>
  );
}
