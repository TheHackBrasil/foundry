// Portal simulado da transportadora em porta fixa, para o teste de mesa do
// canal portal (spec 0021, RF2). Sobe ao lado do servidor e do vite:
//
//   npm run portal-demo            (porta 4040, padrao)
//   PORTAL_DEMO_PORTA=4040 ...     (outra porta)
//
// Depois cadastre na agenda um contato canal 'portal' com destino
// http://127.0.0.1:4040 e credencial via OPERADOR_PORTAL_CREDENCIAIS
// ({"*":{"usuario":"demo","senha":"demo123"}} cobre qualquer transportadora
// da simulacao).
//
// Tudo que este portal responde e SIMULACAO (A7): cada pagina sai rotulada
// e a credencial de teste nunca serve para producao.

import { criarPortalSimulado } from './portal.js';

const porta = Number(process.env['PORTAL_DEMO_PORTA'] ?? '4040') || 4040;

// Status por nota: a chave e a chave de 44 digitos do pedido ou o numero da
// nota que a consulta digitar. O padrao (`status`) cobre qualquer chave nao
// listada, entao toda consulta acha alguma coisa.
const portal = await criarPortalSimulado({
  porta,
  notas: {
    // Carga atrasada com ressalva: o caminho rico para a divergencia.
    '35260211222333000181550010000048211000004821': {
      status: 'atrasada',
      previsaoDias: 3,
      local: 'patio de transferencia de Cajamar',
      ressalva: '2 volumes avariados conferidos no recebimento',
      assinatura: 'M. Souza',
      dataEntregaDias: 0,
      volumes: 12,
    },
    // Entrega conferida: o comprovante bate com a declaracao.
    '35260244555666000192550010000073101000007310': {
      status: 'entregue',
      local: 'doca 4 do CD Anhanguera',
      assinatura: 'R. Lima',
      dataEntregaDias: 0,
      volumes: 8,
    },
  },
  status: { status: 'em_transito', previsaoDias: 2, local: 'rodovia Anhanguera km 28' },
});

console.log(`portal simulado no ar: ${portal.url}`);
console.log('login da simulacao: demo / demo123');

const encerrar = async () => {
  await portal.encerrar();
  process.exit(0);
};
process.on('SIGINT', () => void encerrar());
process.on('SIGTERM', () => void encerrar());
