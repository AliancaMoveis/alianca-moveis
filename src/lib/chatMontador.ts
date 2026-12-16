// Conversa do montador: só com os setores que resolvem a vida dele na obra (sem lista de pessoas e sem canal geral)
export const SETORES_MONTADOR: { id: string; nome: string; ic: string; para: string }[] = [
  { id: "montagem", nome: "Agendamento da montagem", ic: "🔧", para: "Data, horário, endereço e cliente" },
  { id: "assistencia", nome: "Assistência", ic: "🧩", para: "Peça pedida, retorno e reincidência" },
  { id: "checklist", nome: "Suporte do checklist", ic: "📐", para: "Dúvida do projeto e do que foi combinado" },
  { id: "controle", nome: "Pagamento", ic: "💰", para: "Valor da montagem, adicional e quinzena" },
  { id: "posvenda", nome: "Pós-venda projetados", ic: "🛟", para: "Reclamação do cliente depois da montagem" },
  { id: "gestao", nome: "Gestão", ic: "📋", para: "Quando nenhum setor resolver" },
];
export const soSetores = (R: any) => R.mySetores().includes("montador") && !R.ehGestao();
