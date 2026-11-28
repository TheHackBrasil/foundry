// Testes dos canais sinteticos (spec 0021, T011): servidor loopback
// captura POSTs da provedora simulada e de webhook, a validacao recusa URL
// de canal fora de loopback e o controle de env restaura o original.

import { describe, expect, it } from 'vitest';
import { comEnvControlada, ehUrlLoopback, subirServidorCanais } from './canais.js';

describe('ehUrlLoopback', () => {
  it('aceita loopback literal http', () => {
    expect(ehUrlLoopback('http://127.0.0.1:1234/nvoip')).toBe(true);
    expect(ehUrlLoopback('http://localhost:99/x')).toBe(true);
    expect(ehUrlLoopback('http://[::1]:80/y')).toBe(true);
  });

  it('recusa host externo, mesmo publico inofensivo', () => {
    expect(ehUrlLoopback('https://api.nvoip.example.com/envio')).toBe(false);
    expect(ehUrlLoopback('http://192.168.0.1:80/interno')).toBe(false);
    expect(ehUrlLoopback('http://10.0.0.2/x')).toBe(false);
  });

  it('recusa url malformada e protocolo estranho', () => {
    expect(ehUrlLoopback('nao-e-url')).toBe(false);
    expect(ehUrlLoopback('ftp://127.0.0.1/x')).toBe(false);
  });
});

describe('servidor de canais sinteticos', () => {
  it('captura POST na rota nvoip com corpo e autorizacao presente', async () => {
    const srv = await subirServidorCanais();
    try {
      const resp = await fetch(srv.urlNvoip, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer x-sintetico' },
        body: JSON.stringify({ canal: 'whatsapp', destino: '+55 19 90000-0042', mensagem: 'oi sintetico' }),
      });
      expect(resp.ok).toBe(true);
      expect(srv.registros.length).toBe(1);
      const reg = srv.registros[0]!;
      expect(reg.canal).toBe('nvoip');
      expect(reg.corpo['destino']).toBe('+55 19 90000-0042');
      expect(reg.autorizacaoPresente).toBe(true);
    } finally {
      await srv.fechar();
    }
  });

  it('captura POST em outra rota como webhook e limpa a janela', async () => {
    const srv = await subirServidorCanais();
    try {
      await fetch(`${srv.url}/hook/qualquer`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tipo: 'tarefa' }),
      });
      expect(srv.registros[0]?.canal).toBe('webhook');
      srv.limpar();
      expect(srv.registros.length).toBe(0);
    } finally {
      await srv.fechar();
    }
  });

  it('recusa metodo que nao POST', async () => {
    const srv = await subirServidorCanais();
    try {
      const resp = await fetch(srv.urlNvoip, { method: 'GET' });
      expect(resp.status).toBe(405);
    } finally {
      await srv.fechar();
    }
  });
});

describe('comEnvControlada', () => {
  it('substitui chaves durante a execucao e restaura depois', async () => {
    process.env['NVOIP_API_URL'] = 'http://valor-original.local/x';
    try {
      let durante: string | undefined;
      await comEnvControlada({ NVOIP_API_URL: 'http://127.0.0.1:1/nvoip', NVOIP_API_KEY: 'sintetico' }, async () => {
        durante = process.env['NVOIP_API_URL'];
        expect(process.env['NVOIP_API_KEY']).toBe('sintetico');
      });
      expect(durante).toBe('http://127.0.0.1:1/nvoip');
      expect(process.env['NVOIP_API_URL']).toBe('http://valor-original.local/x');
      expect(process.env['NVOIP_API_KEY']).toBeUndefined();
    } finally {
      delete process.env['NVOIP_API_URL'];
    }
  });

  it('restaura mesmo quando a funcao lanca', async () => {
    process.env['NVOIP_CANAL_PADRAO'] = 'sms';
    try {
      await expect(
        comEnvControlada({ NVOIP_CANAL_PADRAO: 'whatsapp' }, async () => {
          throw new Error('falhou no meio');
        }),
      ).rejects.toThrow('falhou no meio');
      expect(process.env['NVOIP_CANAL_PADRAO']).toBe('sms');
    } finally {
      delete process.env['NVOIP_CANAL_PADRAO'];
    }
  });

  it('recusa URL de canal nao loopback antes de executar', async () => {
    let executou = false;
    await expect(
      comEnvControlada({ NVOIP_API_URL: 'https://provedora-externa.example.com/api' }, async () => {
        executou = true;
      }),
    ).rejects.toThrow('loopback');
    expect(executou).toBe(false);
  });
});
