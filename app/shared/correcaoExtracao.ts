// Correção humana da extração documental (spec 0023, RF15). O arquivo fiscal
// original nunca é alterado: o resultado validado aqui entra como declaração
// corrigida no ledger, com o antes/depois no próprio evento de auditoria.

import { CAMPOS_VIGIADOS, type CamposObservados, type CampoVigiado } from './model.js';

export interface CorrecaoExtracaoValidada {
  campos: CamposObservados;
  originais: CamposObservados;
  alterados: CampoVigiado[];
}

export interface ReferenciaTrechoCorrecao {
  tipo: 'textoPreview' | 'amostraCsv' | 'sem_trecho_enderecavel';
  escopo?: 'preview_completo';
  inicio?: number;
  fim?: number;
  totalCaracteres?: number;
  hash?: string;
}

export interface MetadadosCorrecaoRevisao {
  versaoRevisao: string;
  justificativa?: string;
  trecho: ReferenciaTrechoCorrecao;
}

const CAMPOS_NUMERICOS = new Set<CampoVigiado>(['pesoTotal', 'volumes']);
const CAMPOS_DATA = new Set<CampoVigiado>(['previsaoEntrega']);
const STATUS_PERMITIDOS = new Set(['emitida', 'em_transito', 'atrasada', 'cancelada', 'entregue']);

function dataIsoValida(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

function normalizarData(v: string): string | null {
  const texto = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return dataIsoValida(texto) ? texto : null;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!br) return null;
  const iso = `${br[3]}-${br[2]}-${br[1]}`;
  return dataIsoValida(iso) ? iso : null;
}

export function validarCorrecaoExtracao(
  entrada: unknown,
  extraidos: CamposObservados,
): { ok: true; correcao: CorrecaoExtracaoValidada } | { ok: false; erro: string } {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) {
    return { ok: false, erro: 'camposCorrigidos deve ser um objeto' };
  }
  const campos: CamposObservados = { ...extraidos };
  const originais: CamposObservados = {};
  const alterados: CampoVigiado[] = [];
  for (const [campoBruto, valorBruto] of Object.entries(entrada)) {
    if (!(CAMPOS_VIGIADOS as readonly string[]).includes(campoBruto)) {
      return { ok: false, erro: `campo não suportado para correção: ${campoBruto}` };
    }
    const campo = campoBruto as CampoVigiado;
    if (extraidos[campo] === undefined) {
      return { ok: false, erro: `o campo ${campo} não foi extraído neste item` };
    }
    let valor: unknown = valorBruto;
    if (CAMPOS_NUMERICOS.has(campo)) {
      // Number('') e Number('   ') viram 0 silenciosamente: vazio/blank na
      // correcao nao pode virar zero, porque zero e um valor factual diverso
      // de "sem informacao". Rejeita antes de converter.
      if (typeof valorBruto !== 'number' && String(valorBruto ?? '').trim() === '') {
        return { ok: false, erro: `valor vazio não vira zero na correção de ${campo}` };
      }
      const n = typeof valorBruto === 'number' ? valorBruto : Number(String(valorBruto).replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) return { ok: false, erro: `valor numérico inválido para ${campo}` };
      if (campo === 'volumes' && !Number.isInteger(n)) {
        return { ok: false, erro: 'volumes deve ser inteiro; fração não pode ser arredondada na correção' };
      }
      valor = n;
    } else if (CAMPOS_DATA.has(campo)) {
      if (typeof valorBruto !== 'string') return { ok: false, erro: `data inválida para ${campo}` };
      valor = normalizarData(valorBruto);
      if (valor === null) return { ok: false, erro: `data inválida para ${campo}` };
    } else if (campo === 'status') {
      if (typeof valorBruto !== 'string' || !STATUS_PERMITIDOS.has(valorBruto)) {
        return { ok: false, erro: 'status fora do conjunto suportado' };
      }
      valor = valorBruto;
    } else if (typeof valorBruto !== 'string' || !valorBruto.trim()) {
      return { ok: false, erro: `valor inválido para ${campo}` };
    } else {
      valor = valorBruto.trim();
    }
    if (JSON.stringify(valor) !== JSON.stringify(extraidos[campo])) {
      (originais as Record<string, unknown>)[campo] = extraidos[campo];
      alterados.push(campo);
    }
    (campos as Record<string, unknown>)[campo] = valor;
  }
  if (alterados.length === 0) return { ok: false, erro: 'nenhuma correção alterou os campos extraídos' };
  return { ok: true, correcao: { campos, originais, alterados } };
}
