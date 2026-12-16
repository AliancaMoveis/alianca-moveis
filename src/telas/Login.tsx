import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import Senha from "../comp/Senha";

function Cena({ children }: { children: React.ReactNode }) {
  return <div id="telaLogin"><div className="lg-abre"><img src="/logo.png" alt="Aliança Móveis" />{children}</div></div>;
}

export default function Login({ aviso, carregando, sairAntes }: { aviso?: string; carregando?: boolean; sairAntes?: boolean }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [info, setInfo] = useState("");

  useEffect(() => { if (sairAntes) { /* usuário sem perfil: mantém a mensagem, oferece sair */ } }, [sairAntes]);

  async function entrar(e?: React.FormEvent) {
    e?.preventDefault();
    setErro(""); setInfo("");
    if (!email || !senha) { setErro("Informe e-mail e senha."); return; }
    setOcupado(true);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha });
    setOcupado(false);
    if (error) setErro(error.message.includes("Invalid login") ? "E-mail ou senha incorretos." : error.message);
  }
  async function esqueci() {
    setErro(""); setInfo("");
    if (!email.includes("@")) { setErro("Digite seu e-mail acima para receber o link de nova senha."); return; }
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    if (error) setErro(error.message); else setInfo("Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.");
  }

  if (carregando) return <Cena><h1>Bem-vindo ao<br />ALIANÇA 360</h1><p role="status">Preparando o seu dia</p><div className="lg-prog" aria-hidden="true"><i></i></div></Cena>;
  return (
    <Cena>
      <h1>Bem-vindo</h1>
      {aviso ? (
        <>
          <p>{aviso}</p>
          {sairAntes && <button className="lg-btn" style={{ marginTop: 22 }} onClick={() => sb.auth.signOut()}>Sair</button>}
        </>
      ) : (
        <>
          <p>Entre para ver o seu dia</p>
          <form className="lg-caixa" onSubmit={entrar}>
            <div className="lg-field">
              <label htmlFor="lg-email">E-mail</label>
              <input id="lg-email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com" />
            </div>
            <div className="lg-field">
              <label>Senha</label>
              <Senha autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)} placeholder="Sua senha" />
            </div>
            {erro && <div className="lg-info erro" role="alert">{erro}</div>}
            {info && <div className="lg-info" role="status">{info}</div>}
            <button className="lg-btn" type="submit" disabled={ocupado}>{ocupado ? "Entrando…" : "Entrar"}</button>
            <button type="button" className="lg-link" onClick={esqueci}>Esqueci minha senha</button>
          </form>
        </>
      )}
      <div className="lg-aviso">Acesso restrito. Toda atividade é registrada pelo sistema.</div>
    </Cena>
  );
}

export function NovaSenha({ aoConcluir }: { aoConcluir: () => void }) {
  const [s1, setS1] = useState(""); const [s2, setS2] = useState(""); const [erro, setErro] = useState(""); const [ok, setOk] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    if (s1.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (s1 !== s2) { setErro("As senhas não conferem."); return; }
    const { error } = await sb.auth.updateUser({ password: s1 });
    if (error) setErro(error.message); else { setOk(true); setTimeout(aoConcluir, 1200); }
  }
  return (
    <Cena>
      <h1>Criar nova senha</h1>
      <form className="lg-caixa" onSubmit={salvar}>
        <div className="lg-field"><label>Nova senha</label><Senha value={s1} onChange={e => setS1(e.target.value)} autoComplete="new-password" /></div>
        <div className="lg-field"><label>Repita a nova senha</label><Senha value={s2} onChange={e => setS2(e.target.value)} autoComplete="new-password" /></div>
        {erro && <div className="lg-info erro">{erro}</div>}
        {ok && <div className="lg-info">Senha alterada.</div>}
        <button className="lg-btn" type="submit">Salvar senha</button>
      </form>
    </Cena>
  );
}
