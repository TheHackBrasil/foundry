// Skeletons minerais acessíveis: substituem spinners estáticos com texto solto,
// preservando status em leitor de tela e respeitando prefers-reduced-motion.

export function SkeletonLinhas({
  linhas = 3,
  rotulo = 'Carregando…',
  className = '',
}: {
  linhas?: number;
  rotulo?: string;
  className?: string;
}) {
  return (
    <div className={className ? `skel-bloco-linhas ${className}` : 'skel-bloco-linhas'} role="status" aria-busy="true">
      <span className="so-leitor">{rotulo}</span>
      {Array.from({ length: linhas }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`skel skel-linha${i === linhas - 1 ? ' curta' : i % 2 === 1 ? ' media' : ''}`}
        />
      ))}
    </div>
  );
}

export function SkeletonFila({
  itens = 4,
  rotulo = 'Carregando…',
  className = '',
}: {
  itens?: number;
  rotulo?: string;
  className?: string;
}) {
  return (
    <div className={className ? `skel-lista ${className}` : 'skel-lista'} role="status" aria-busy="true">
      <span className="so-leitor">{rotulo}</span>
      {Array.from({ length: itens }, (_, i) => (
        <div key={i} className="skel-lista-item" aria-hidden="true">
          <div className="skel-lista-corpo">
            <span className="skel skel-titulo" />
            <span className="skel skel-linha media" />
          </div>
          <span className="skel skel-pill" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonListaPedidos({
  itens = 5,
  rotulo = 'Carregando pedidos…',
  className = '',
}: {
  itens?: number;
  rotulo?: string;
  className?: string;
}) {
  return (
    <div className={className ? `skel-lista ${className}` : 'skel-lista'} role="status" aria-busy="true">
      <span className="so-leitor">{rotulo}</span>
      {Array.from({ length: itens }, (_, i) => (
        <div key={i} className="skel-lista-item" aria-hidden="true">
          <div className="skel-lista-corpo">
            <span className="skel skel-titulo" />
            <span className="skel skel-linha curta" />
          </div>
          <span className="skel skel-pill" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonCard({
  linhas = 3,
  rotulo = 'Carregando…',
  className = '',
}: {
  linhas?: number;
  rotulo?: string;
  className?: string;
}) {
  return (
    <div className={className ? `skel-card ${className}` : 'skel-card'} role="status" aria-busy="true">
      <span className="so-leitor">{rotulo}</span>
      <span className="skel skel-titulo" aria-hidden="true" />
      {Array.from({ length: linhas }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`skel skel-linha${i === linhas - 1 ? ' curta' : ''}`}
        />
      ))}
    </div>
  );
}

export function SkeletonPedido({
  rotulo = 'Carregando pedido…',
  className = '',
}: {
  rotulo?: string;
  className?: string;
}) {
  return (
    <div
      className={className ? `skel-pedido ${className}` : 'skel-pedido'}
      role="status"
      aria-busy="true"
    >
      <span className="so-leitor">{rotulo}</span>
      <div className="skel-pedido-cab" aria-hidden="true">
        <span className="skel skel-titulo" />
        <span className="skel skel-linha media" />
      </div>
      <div className="skel-pedido-kpis" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skel-pedido-kpi">
            <span className="skel skel-linha curta" />
            <span className="skel skel-linha media" />
          </div>
        ))}
      </div>
      <div className="skel-pedido-abas" aria-hidden="true">
        <span className="skel skel-pill" />
        <span className="skel skel-pill" />
        <span className="skel skel-pill" />
      </div>
      <SkeletonCard linhas={4} rotulo="" className="skel-pedido-matriz" />
    </div>
  );
}
