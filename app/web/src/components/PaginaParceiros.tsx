// Página Parceiros (spec 0020, RF18): os contatos das partes que o operador
// aciona — transportadora, embarcador, fornecedor — com cadastro e edição
// pela agenda já existente. Associação de transportadora a casos e
// agrupamento por viagem dependem de contratos de domínio novos (onda 2);
// aqui não há simulação desses dados.

import type { Contato } from '../../../shared/model.ts';
import { rotuloParte } from '../format.ts';

const ROTULO_CANAL: Record<Contato['canal'], string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  ligacao: 'Ligação',
  email: 'E-mail',
  webhook: 'Webhook',
};

const ROTULO_FONTE: Record<Contato['fonte'], string> = {
  manual: 'cadastro manual',
  documento: 'lido de documento',
  seed: 'exemplo da demonstração',
};

export function PaginaParceiros({
  contatos,
  aoAbrirAgenda,
}: {
  contatos: readonly Contato[];
  aoAbrirAgenda: () => void;
}) {
  return (
    <section className="pagina-tarefa" aria-labelledby="parceiros-t">
      <header className="pagina-tarefa-cab">
        <h1 id="parceiros-t">Parceiros</h1>
        <p className="meta">
          Contatos das partes que o operador aciona por caso. O cadastro e a edição acontecem na
          agenda de contatos.
        </p>
        <button type="button" className="botao" onClick={aoAbrirAgenda}>
          Abrir a agenda de contatos
        </button>
      </header>
      {contatos.length === 0 ? (
        <p className="meta">
          Nenhum contato cadastrado nesta instalação. Quando um documento trouxer telefone ou
          e-mail de uma parte, ou você cadastrar na agenda, o contato aparece aqui.
        </p>
      ) : (
        <ul className="fila-itens pagina-parceiros-lista">
          {contatos.map((c) => (
            <li key={`${c.parte}-${c.canal}-${c.destino}`}>
              <div className="parceiro-linha">
                <span className="fila-item-topo">
                  <span className="fila-item-titulo">{c.nome || rotuloParte(c.parte)}</span>
                  {c.fonte === 'seed' && <span className="pilula-sutil">exemplo da demonstração</span>}
                </span>
                <span className="fila-item-fatos">
                  <span className="meta">{rotuloParte(c.parte)}</span>
                  <span className="meta">
                    {ROTULO_CANAL[c.canal]} · {c.destino}
                  </span>
                  <span className="meta">origem: {ROTULO_FONTE[c.fonte]}</span>
                  {c.naoContatarIa === true && <span className="meta">não contatar pela IA</span>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
