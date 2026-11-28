// IO do laboratório na fronteira (A3): lê o índice estático e os JSONL de
// public/laboratorio, converte toda falha em estado recuperável com mensagem
// pt-BR e nunca escreve nada. Superficie estritamente de leitura (RF14):
// GET de artefato local é a única operação que existe aqui.

import { useEffect, useState } from 'react';
import type { IndiceLaboratorio, ParseRelatorio } from './modelo.ts';
import { parsearIndice, parsearRelatorioJsonl } from './parser.ts';

export type Carga<T> =
  | { estado: 'carregando' }
  | { estado: 'erro'; mensagem: string }
  | { estado: 'ok'; dados: T };

export interface EstadoLaboratorio {
  indice: Carga<IndiceLaboratorio>;
  relatorios: ReadonlyMap<string, Carga<ParseRelatorio>>;
  recarregar: () => void;
}

const mensagemDe = (e: unknown): string => (e instanceof Error ? e.message : 'Erro inesperado ao ler o laboratório.');

async function buscarTexto(caminho: string): Promise<string> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, { cache: 'no-cache' });
  } catch {
    throw new Error('Sem conexão com o servidor que serve os artefatos.');
  }
  if (!resposta.ok) {
    throw new Error(`O artefato respondeu ${resposta.status}.`);
  }
  return resposta.text();
}

export function useLaboratorio(): EstadoLaboratorio {
  const [indice, setIndice] = useState<Carga<IndiceLaboratorio>>({ estado: 'carregando' });
  const [relatorios, setRelatorios] = useState<ReadonlyMap<string, Carga<ParseRelatorio>>>(new Map());
  const [rodada, setRodada] = useState(0);

  useEffect(() => {
    let vivo = true;
    setIndice({ estado: 'carregando' });
    setRelatorios(new Map());

    (async () => {
      let lido;
      try {
        const texto = await buscarTexto('/laboratorio/index.json');
        let json: unknown;
        try {
          json = JSON.parse(texto);
        } catch {
          throw new Error('O índice do laboratório não é JSON válido.');
        }
        lido = parsearIndice(json);
      } catch (e) {
        if (vivo) setIndice({ estado: 'erro', mensagem: mensagemDe(e) });
        return;
      }
      if (!lido.ok) {
        if (vivo) setIndice({ estado: 'erro', mensagem: `Índice inválido: ${lido.motivo}.` });
        return;
      }
      if (!vivo) return;
      setIndice({ estado: 'ok', dados: lido.indice });

      // Cada relatório carrega em paralelo com estado próprio: a falha de um
      // arquivo não derruba os demais nem o índice.
      const inicial = new Map<string, Carga<ParseRelatorio>>();
      for (const entrada of lido.indice.relatorios) {
        inicial.set(entrada.arquivo, { estado: 'carregando' });
      }
      setRelatorios(inicial);
      for (const entrada of lido.indice.relatorios) {
        void (async () => {
          try {
            const texto = await buscarTexto(`/laboratorio/${entrada.arquivo}`);
            const parseado = parsearRelatorioJsonl(texto);
            if (vivo) {
              setRelatorios((atual) => new Map(atual).set(entrada.arquivo, { estado: 'ok', dados: parseado }));
            }
          } catch (e) {
            if (vivo) {
              setRelatorios((atual) =>
                new Map(atual).set(entrada.arquivo, { estado: 'erro', mensagem: mensagemDe(e) }),
              );
            }
          }
        })();
      }
    })();

    return () => {
      vivo = false;
    };
  }, [rodada]);

  return {
    indice,
    relatorios,
    recarregar: () => setRodada((r) => r + 1),
  };
}
