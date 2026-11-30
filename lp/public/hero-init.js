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

  async function loadSceneData() {
    if (!('DecompressionStream' in window) || !window.fetch) return null;
    try {
      const [manifest, gzResponse] = await Promise.all([
        fetch(new URL('assets/hero-logistics-manifest.json', base)).then((r) => {
          if (!r.ok) throw new Error('manifesto da cena');
          return r.json();
        }),
        fetch(new URL('assets/hero-logistics-base.bin.gz', base)),
      ]);
      if (!gzResponse.ok || !gzResponse.body) throw new Error('binário da cena');
      const stream = gzResponse.body.pipeThrough(new DecompressionStream('gzip'));
      const binary = await new Response(stream).arrayBuffer();
      for (const model of Object.values(manifest.models)) {
        model.vertices = { buffer: binary, ...model.vertices };
        // Os splats ficam fora da base: chegam na segunda fase, depois do
        // primeiro paint, e o renderer os acopla sem reiniciar a cena.
      }
      return manifest;
    } catch (error) {
      console.info('Forseti: cena binária indisponível, usando formato legado.', error.message);
      return null;
    }
  }

  async function loadDetailData() {
    try {
      const gzResponse = await fetch(new URL('assets/hero-logistics-splats.bin.gz', base));
      if (!gzResponse.ok || !gzResponse.body) throw new Error('detalhe da cena');
      const stream = gzResponse.body.pipeThrough(new DecompressionStream('gzip'));
      const binary = await new Response(stream).arrayBuffer();
      const data = window.ForsetiLogisticsData;
      if (!data?.models) return null;
      for (const model of Object.values(data.models)) {
        if (model.splats) model.splats = { buffer: binary, ...model.splats };
      }
      return data;
    } catch (error) {
      console.info('Forseti: textura fina da cena indisponível.', error.message);
      return null;
    }
  }

  async function start() {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return;
    context.getExtension('WEBGL_lose_context')?.loseContext();

    try {
      await Promise.all([
        load('assets/three-r187.min.js'),
        loadSceneData().then(async (binary) => {
          if (binary) {
            window.ForsetiLogisticsData = binary;
            return;
          }
          await load('assets/hero-logistics-data.js');
        }),
      ]);
      if (!window.ForsetiLogisticsData) throw new Error('dados da cena indisponíveis');
      // Segunda fase serial: a base já chegou, então o detalhe não disputa
      // banda com o primeiro paint. A promessa fica exposta para a cena
      // acoplar os splats quando terminarem de descarregar.
      const binaryScene = Object.values(window.ForsetiLogisticsData.models ?? {}).some((model) => model.vertices?.buffer);
      if (binaryScene) window.ForsetiLogisticsDetail = loadDetailData();
      await load('logistics-three.js');
      await load('hero-logistica.js');
    } catch (error) {
      console.info('Forseti: exibindo a cena estática.', error.message);
    }
  }

  if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 800 });
  else setTimeout(start, 100);
})();
