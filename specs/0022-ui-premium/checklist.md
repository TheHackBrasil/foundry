# Checklist: Spec 0022

Data: 2026-11-28

## Requisitos

- [x] Os nove achados auditados aparecem como requisitos observáveis e não como opinião genérica.
- [x] UI-02 separa propriedade da sessão de origem real ou sintética e prevê contrato aditivo.
- [x] UI-05 exige sincronização de fila, caso, revisão e geração da demo, não apenas mudança de texto.
- [x] Contraste, nomes acessíveis, teclado, mobile e reduced motion têm critérios verificáveis.
- [x] Microinterações têm duração, easing, propriedade animada e alternativa reduzida.
- [x] Laboratório entra na validação visual por ter ficado fora da auditoria original.

## Riscos

- [x] Dados reais e produção ficam fora do escopo.
- [x] Movimento não bloqueia ação crítica nem adiciona dependência desnecessária.
- [x] Bundle precisa de medida antes/depois; separação impossível exige motivo técnico.
- [x] Revisão visual independente é obrigatória antes do aceite.

## Incertezas aceitas

- A forma exata do contrato de proveniência será definida depois da inspeção do código atual, sem inferir `daSessao` como dado real.
- Algumas telas podem exigir compromisso visual diferente do briefing quando o contrato não tiver o dado. Nesses casos a lacuna fica explícita, sem inventar informação.
