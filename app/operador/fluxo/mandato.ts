// Workflow DBOS de uma rodada de mandato autonomo. A unidade duravel e a
// rodada, nao um executor paralelo: dentro do passo o servico EffectExecutor
// relê mandato, replaneja, revalida e reconcilia pelas tabelas de negocio.
// O passo nao tem retry local; se o processo cair, a recuperacao do DBOS o
// reexecuta e o protocolo de intencao/recibo impede reenvio cego.

import { randomUUID } from 'node:crypto';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Db } from '../../server/db.js';
import { EffectExecutorMandato } from '../../server/effectExecutor.js';
import { MandateStore } from '../../server/mandateStore.js';

export interface EntradaFluxoMandato {
  workspace: string;
  mandatoId?: string;
}

export interface FluxoMandatos {
  rodar(entrada: EntradaFluxoMandato): Promise<void>;
}

export const NOME_FLUXO_MANDATO = 'foundry_fluxo_mandato_autonomo';

export function registrarFluxoMandatos(db: Db): FluxoMandatos {
  async function fluxoMandato(entrada: EntradaFluxoMandato): Promise<void> {
    await DBOS.runStep(
      async () => {
        const store = new MandateStore(db, entrada.workspace);
        const executor = new EffectExecutorMandato(store);
        await executor.recuperarPendentes();
        if (entrada.mandatoId) await executor.executarMandato(entrada.mandatoId);
      },
      { name: 'rodadaMandato', retriesAllowed: false },
    );
  }

  const workflow = DBOS.registerWorkflow(fluxoMandato, { name: NOME_FLUXO_MANDATO });
  return {
    async rodar(entrada) {
      const alvo = entrada.mandatoId ?? 'recuperacao';
      const workflowID = `mandato:${entrada.workspace}:${alvo}:${randomUUID()}`;
      const handle = await DBOS.startWorkflow(workflow, { workflowID })(entrada);
      await handle.getResult();
    },
  };
}
