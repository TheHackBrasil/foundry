// Sinais deterministicos do fim da ligacao (spec 0021). Transcricoes
// sinteticas rotuladas como teste (A7): nenhum audio nem ligacao real.
import { describe, expect, it } from 'vitest';
import { sinaisDaLigacao, LIMIAR_CAIXA_POSTAL_SEM_FALA_MS } from './sinais.js';

const agente = (texto: string) => ({ quem: 'agente' as const, texto });
const humana = (texto: string) => ({ quem: 'transportadora' as const, texto });

describe('caixa postal', () => {
  it('voicemail_reached do fornecedor ja basta', () => {
    const s = sinaisDaLigacao({ disconnection_reason: 'voicemail_reached', duration_ms: 40_000 }, []);
    expect(s.caixaPostal).toBe(true);
    expect(s.codigos).toContain('fim_caixa_postal');
  });

  it('saudacao de correio na transcricao marca caixa postal', () => {
    const falas = [
      agente('Olá, boa tarde.'),
      humana('Você ligou para a Transportadora Teste. Deixe sua mensagem após o sinal.'),
    ];
    const s = sinaisDaLigacao({ disconnection_reason: 'user_hangup', duration_ms: 30_000 }, falas);
    expect(s.caixaPostal).toBe(true);
    expect(s.codigos).toContain('transcricao_caixa_postal');
    expect(s.promessaDeHorario).toBe(false);
  });

  it('ligacao curta sem fala humana conta como caixa postal', () => {
    const s = sinaisDaLigacao({ disconnection_reason: 'agent_hangup', duration_ms: LIMIAR_CAIXA_POSTAL_SEM_FALA_MS - 1 }, [agente('Olá?')]);
    expect(s.caixaPostal).toBe(true);
    expect(s.codigos).toContain('curta_sem_fala');
    // Com gente falando ou duracao maior, o sinal nao dispara.
    expect(sinaisDaLigacao({ duration_ms: 9_000 }, [humana('Alô?')] ).caixaPostal).toBe(false);
    expect(sinaisDaLigacao({ duration_ms: 60_000 }, []).caixaPostal).toBe(false);
  });

  it('call_analysis.in_voicemail mapeia caixa postal', () => {
    const s = sinaisDaLigacao(
      { disconnection_reason: 'agent_hangup', duration_ms: 50_000, call_analysis: { in_voicemail: true } },
      [humana('Oi?')],
    );
    expect(s.caixaPostal).toBe(true);
    expect(s.codigos).toContain('analise_caixa_postal');
  });
});

describe('URA', () => {
  it('menu "disque 2" na transcricao marca URA', () => {
    const s = sinaisDaLigacao(
      { duration_ms: 80_000 },
      [humana('Bem-vindo. Disque 1 para rastreamento, disque 2 para comercial.'), humana('Alô, expedição.')],
    );
    expect(s.uraDetectada).toBe(true);
    expect(s.codigos).toContain('transcricao_ura');
    expect(s.caixaPostal).toBe(false);
  });

  it('ivr_reached do fornecedor marca URA', () => {
    const s = sinaisDaLigacao({ disconnection_reason: 'ivr_reached', duration_ms: 30_000 }, []);
    expect(s.uraDetectada).toBe(true);
    expect(s.codigos).toContain('fim_ura');
  });

  it('tecla press_digit guarda a opcao na ordem', () => {
    const call = {
      duration_ms: 90_000,
      transcript_with_tool_calls: [
        { role: 'agent', content: 'Um momento.' },
        { role: 'tool_call_invocation', tool_call_id: 't1', name: 'pressionar_tecla', arguments: '{"digit":"2"}' },
        { role: 'tool_call_invocation', tool_call_id: 't2', name: 'press_digit', arguments: '{"digit":"4"}' },
        { role: 'tool_call_invocation', tool_call_id: 't3', name: 'encerrar_ligacao', arguments: '{}' },
      ],
    };
    const s = sinaisDaLigacao(call, [humana('Disque 2 para rastreio.')]);
    expect(s.uraDetectada).toBe(true);
    expect(s.uraOpcao).toBe('2>4');
    expect(s.codigos).toContain('tecla_ura');
  });

  it('extracao do agente traz ura_encontrada e ura_opcao', () => {
    const s = sinaisDaLigacao(
      { duration_ms: 70_000, call_analysis: { custom_analysis_data: { ura_encontrada: true, ura_opcao: '1 > 3' } } },
      [humana('Alô?')],
    );
    expect(s.uraDetectada).toBe(true);
    expect(s.uraOpcao).toBe('1>3');
    expect(s.codigos).toContain('analise_ura');
  });

  it('fala comum nao confunde com URA', () => {
    const s = sinaisDaLigacao({ duration_ms: 60_000 }, [humana('Pode me passar o número da nota?')]);
    expect(s.uraDetectada).toBe(false);
  });
});

describe('promessa de horario', () => {
  it('pedido para ligar depois registra o sinal', () => {
    const casos = [
      'Pode ligar depois das 14h que o responsável chega.',
      'Liga amanhã de manhã, por favor.',
      'Retorna segunda-feira que ele te passa o status.',
      'Melhor telefonar às 10 para o expedição.',
    ];
    for (const fala of casos) {
      const s = sinaisDaLigacao({ duration_ms: 90_000 }, [humana(fala)]);
      expect(s.promessaDeHorario).toBe(true);
      expect(s.codigos).toContain('promessa_de_horario');
    }
  });

  it('conversa normal sem pedido de retorno nao marca', () => {
    const s = sinaisDaLigacao({ duration_ms: 90_000 }, [humana('A nota sai amanhã, pode anotar.')]);
    expect(s.promessaDeHorario).toBe(false);
  });

  it('campo promessa_horario da extracao tambem marca', () => {
    const s = sinaisDaLigacao(
      { duration_ms: 90_000, call_analysis: { custom_analysis_data: { promessa_horario: 'amanhã às 14h' } } },
      [humana('Alô?')],
    );
    expect(s.promessaDeHorario).toBe(true);
    expect(s.codigos).toContain('analise_promessa');
  });
});
