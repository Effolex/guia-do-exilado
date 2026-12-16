# 05. Uso no app (onde isto entra no código)

Levantamento feito em 15/12/2026 no estado atual do repo. Nada aqui foi implementado ainda; são
pontos de encaixe e ideias.

## Onde as regras já aparecem

| Arquivo | O que faz hoje | Relação com os docs |
| --- | --- | --- |
| `renderer/src/web/compare/compare-view.ts` | `SLOT_PRIORITY`: ordem de métricas por slot na comparação compacta (ex.: Belt → life, res, ehp). `isResLow`: cap 75%, caos só conta se negativo. | Docs 01 e 03 |
| `renderer/src/web/compare/*` | Mostra `CAP_LOST` / `CAP_REACHED` vindos do PoB | Doc 04, seção 4 |
| `renderer/src/web/upgrader/pob-upgrade.store.ts` | `DEFAULT_WEIGHTS`: Full DPS 1, Total EHP 0,5 | Doc 01, seção 5 |
| `renderer/src/web/background/game-terms.ts` | Termos PT/EN (`res.fire`, etc.) | Glossário no README |
| `renderer/public/data/craft/*.json` | Mods, tiers e bases por classe de item (poe2db) | Fonte dos números por slot |
| `renderer/public/data/campaign-bonuses.json` | Bônus permanentes (res, vida, Spirit) | Doc 03, seção 2 |
| `content/guides/defesas-resistencias/` | Guia para o jogador | Versão "amigável" dos docs 02 e 03 |

## Ideias de melhoria (por ordem de impacto)

1. **Cap de caos por tipo de build** (`isResLow`): hoje caos só é "baixo" quando negativo. Para
   ES sem CI, faria sentido avisar abaixo de um alvo maior; para CI, nunca avisar.
2. **Detecção de arquétipo de defesa** a partir do PoB (vida, ES, híbrido, CI, EB/MoM) para
   ajustar `SLOT_PRIORITY` e pesos. Ex.: em ES puro, `life` sai da lista e entra `energy_shield`.
3. **Peso de resistência dependente do buraco** (doc 04, seção 5) num avaliador próprio,
   para quando o PoB não estiver disponível (ex.: price check rápido).
4. **Prioridade de luvas**: hoje `primary_offense, speed, ehp, res`. Para casters, luvas são mais
   defesa do que ofensa; pode depender do arquétipo.
5. **Botas**: velocidade de movimento já é a primeira; considerar um aviso quando a bota nova
   perde movimento.
6. **Max res**: destacar no compare quando um item muda resistência máxima (vale ~4% por ponto).
7. **Sobra (overcap)**: mostrar a sobra por elemento; ajuda a saber se pode trocar um item que
   tira resistência.
8. **Revisar `game-terms.ts`** para incluir termos usados aqui (max res, exposição, recarga do ES,
   stun threshold), se ainda não estiverem.
