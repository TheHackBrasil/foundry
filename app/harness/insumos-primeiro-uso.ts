// Insumos XML sinteticos do primeiro uso (spec 0020, T024). Sao gerados em
// memoria, com nomes e identificadores ficticios, para exercitar upload e
// parsers reais sem depender de dados reais nem anexos versionados.

function hashDigitos(texto: string, tamanho: number): string {
  let h = 2166136261;
  let out = '';
  while (out.length < tamanho) {
    for (let i = 0; i < texto.length; i += 1) {
      h ^= texto.charCodeAt(i) + out.length;
      h = Math.imul(h, 16777619);
    }
    out += (h >>> 0).toString().padStart(10, '0');
    texto = `${texto}:${out.length}`;
  }
  return out.slice(0, tamanho).replace(/\D/g, '0');
}

function chave44(seed: string): string {
  return `3526${hashDigitos(seed, 40)}`;
}

export interface DocumentoPrimeiroUso {
  nome: string;
  conteudo: Buffer;
  chave: string;
}

export interface InsumosPrimeiroUso {
  nfe: DocumentoPrimeiroUso;
  cteReferenciado: DocumentoPrimeiroUso;
  cteSemReferencia: DocumentoPrimeiroUso;
  contatoTransportadora: {
    parte: 'transportadora';
    nome: string;
    canal: 'email';
    destino: string;
  };
}

function nfeXml(chave: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe${chave}" versao="4.00">
      <ide><cUF>35</cUF><natOp>VENDA</natOp><serie>1</serie><nNF>101</nNF><dhEmi>2026-01-20T10:00:00-03:00</dhEmi><tpNF>1</tpNF></ide>
      <emit><CNPJ>12345678000123</CNPJ><xNome>Fornecedor Primeiro Uso Ficticio Ltda</xNome></emit>
      <dest><CNPJ>98765432000198</CNPJ><xNome>CD Primeiro Uso Ficticio SA</xNome></dest>
      <det nItem="1"><prod><cProd>PU1</cProd><xProd>Produto sintetico A</xProd><qCom>10</qCom><uCom>CX</uCom><vProd>100.00</vProd></prod></det>
      <det nItem="2"><prod><cProd>PU2</cProd><xProd>Produto sintetico B</xProd><qCom>5</qCom><uCom>UN</uCom><vProd>200.00</vProd></prod></det>
      <total><ICMSTot><vNF>2000.00</vNF></ICMSTot></total>
      <transp><modFrete>0</modFrete><vol><qVol>10</qVol><pesoL>495.000</pesoL><pesoB>510.000</pesoB></vol></transp>
    </infNFe>
  </NFe>
</nfeProc>`;
}

function cteXml(chave: string, nfReferenciada: string | null, volumes: number, peso: number): string {
  const infDoc = nfReferenciada
    ? `<infDoc><infNFe><chave>${nfReferenciada}</chave></infNFe></infDoc>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<cteProc xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00">
  <CTe>
    <infCte Id="CTe${chave}" versao="4.00">
      <ide><cUF>35</cUF><dhEmi>2026-01-20T14:00:00-03:00</dhEmi><modal>01</modal><serie>1</serie><nCT>102</nCT></ide>
      <emit><CNPJ>55566677000188</CNPJ><xNome>Transportadora Primeiro Uso Ficticia Ltda</xNome></emit>
      <rem><CNPJ>12345678000123</CNPJ><xNome>Fornecedor Primeiro Uso Ficticio Ltda</xNome></rem>
      <dest><CNPJ>98765432000198</CNPJ><xNome>CD Primeiro Uso Ficticio SA</xNome></dest>
      <vPrest><vTPrest>1500.00</vTPrest></vPrest>
      <infCTeNorm>
        <infCarga><vCarga>2000.00</vCarga><proPred>Produtos sinteticos</proPred><infQ><cUnid>01</cUnid><tpMed>PESO BRUTO</tpMed><qCarga>${peso.toFixed(3)}</qCarga></infQ><infQ><cUnid>02</cUnid><tpMed>VOLUMES</tpMed><qCarga>${volumes}</qCarga></infQ></infCarga>
        ${infDoc}
      </infCTeNorm>
    </infCte>
  </CTe>
</cteProc>`;
}

/** Monta tres documentos: NF-e valida, CT-e sem referencia e CT-e divergente. */
export function criarInsumosPrimeiroUso(seed = 'primeiro-uso'): InsumosPrimeiroUso {
  const nf = chave44(`${seed}:nfe`);
  const cteRef = chave44(`${seed}:cte-ref`);
  const cteOrfao = chave44(`${seed}:cte-orfao`);
  return {
    nfe: { nome: 'nfe-primeiro-uso.xml', conteudo: Buffer.from(nfeXml(nf), 'utf8'), chave: nf },
    cteReferenciado: {
      nome: 'cte-referenciado-primeiro-uso.xml',
      conteudo: Buffer.from(cteXml(cteRef, nf, 12, 520), 'utf8'),
      chave: cteRef,
    },
    cteSemReferencia: {
      nome: 'cte-sem-referencia-primeiro-uso.xml',
      conteudo: Buffer.from(cteXml(cteOrfao, null, 3, 80), 'utf8'),
      chave: cteOrfao,
    },
    contatoTransportadora: {
      parte: 'transportadora',
      nome: 'Ops Transportadora Primeiro Uso',
      canal: 'email',
      destino: 'ops@transp-sim.dev',
    },
  };
}
