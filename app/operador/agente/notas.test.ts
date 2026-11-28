// Notas citadas na resposta (spec 0020 RF3; bancada da 0019). Chaves
// sintéticas (A7).
import { describe, expect, it } from 'vitest';
import { citaOutraNota, notasCitadas } from './parser-resposta.js';

const CHAVE = '35261199999999000199550010000048211000004821'; // nota 4821

describe('notas citadas', () => {
  it('lê chave e número de nota, sem a citação e sem confundir a chave com número solto', () => {
    const n = notasCitadas(`Sobre a NF-e ${CHAVE} e a NF nº 000004822.\n> NF 7777 da mensagem original`);
    expect([...n.chaves]).toEqual([CHAVE]);
    expect([...n.numeros]).toEqual(['4822']);
  });

  it('outra nota é detectada; a mesma nota ou nenhuma não', () => {
    expect(citaOutraNota('A NF 4838 esta em transito.', CHAVE)).toBe(true);
    expect(citaOutraNota('A NF 4821 esta em transito.', CHAVE)).toBe(false);
    expect(citaOutraNota(`A NF-e ${CHAVE} segue em transito.`, CHAVE)).toBe(false);
    expect(citaOutraNota('Segue em transito, chega amanha.', CHAVE)).toBe(false);
  });
});
