(() => {
  const base = new URL('.', document.currentScript.src);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;

  function load(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(path, base);
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Não foi possível carregar ${path}`));
      document.head.append(script);
    });
  }

  async function start() {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return;
    context.getExtension('WEBGL_lose_context')?.loseContext();

    try {
      await Promise.all([load('assets/three-r187.min.js'), load('assets/hero-logistics-data.js')]);
      await load('logistics-three.js');
      await load('hero-logistica.js');
    } catch (error) {
      console.info('Forseti: exibindo a cena estática.', error.message);
    }
  }

  if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 800 });
  else setTimeout(start, 100);
})();
