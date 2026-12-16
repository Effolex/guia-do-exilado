# Base de conhecimento: PoE 2 (itens e defesas)

Referência interna do **Guia do Exilado** para decisões de produto e de código que envolvem
avaliar itens: prioridade de atributos (mods), Vida vs Escudo de Energia, resistências e como
distribuir resistências entre os slots.

Não é texto para o jogador. Os guias do app (`content/guides/...`) continuam sendo a versão
"amigável"; estes documentos são o raciocínio por trás deles e das regras do código.

## Versão considerada

| Item | Valor |
| --- | --- |
| Jogo | Path of Exile 2 **1.0.0** (lançamento completo, 11/12/2026) |
| Liga | Conquerors of Wraeclast |
| Escrito em | 15/12/2026 |
| Dados de mods | `renderer/public/data/craft/*.json` (poe2db, gerado em 10/12/2026) |

**Revisar a cada patch.** Números de mecânica (recarga do ES, penalidades, caps) mudaram várias
vezes durante o acesso antecipado (0.1 a 0.5). Onde a fonte é fraca ou só uma, o texto marca
com **(conferir)**.

## Documentos

1. [Prioridade de atributos em itens](01-prioridade-de-atributos.md): o conceito geral, prefixo
   vs sufixo, tiers, o que importa por slot e por tipo de build.
2. [Vida vs Escudo de Energia](02-vida-vs-escudo-de-energia.md): mecânicas, recarga, híbridos,
   keystones (Chaos Inoculation, Eldritch Battery, Mind Over Matter, Zealot's Oath, Eternal Youth).
3. [Resistências](03-resistencias.md): cap, max res, penalidade por ato, caos, por que importam,
   matemática do dano.
4. [Distribuição de resistências entre itens](04-distribuicao-de-resistencias.md): onde colocar
   resistência, orçamento por slot, anéis, runas, sobra (overcap).
5. [Uso no app](05-uso-no-app.md): onde estas regras já aparecem no código e ideias de melhoria.

## Resumo em 10 linhas

1. Ordem geral de prioridade: **resistências elementais no cap → Vida/ES → velocidade de
   movimento nas botas → dano da arma → Spirit → atributos e resistência a caos**.
2. Raro = até **3 prefixos + 3 sufixos**. Vida, ES, armadura/evasão e dano "plano" são
   **prefixos**; resistências, atributos, velocidade e crítico são **sufixos**. Os dois grupos
   não competem entre si: competem dentro do mesmo grupo.
3. Arma é dano. Armadura (elmo, peito, luvas, botas, cinto, escudo) é defesa. Joias (anéis,
   amuleto) misturam os dois e são as mais caras de acertar.
4. No endgame cada resistência elemental precisa de **135%** "bruto" para chegar a 75%
   (penalidade de -60%), menos o que a campanha dá de bônus permanente.
5. Cada ponto perto do cap vale muito: de 74% para 75% corta ~4% do dano daquele elemento;
   +1% de **max res** (75→76) corta ~4% também.
6. Resistência a caos não tem penalidade; vira prioridade para builds de ES (caos tira 2x do ES)
   e quase nenhuma para Chaos Inoculation (imune).
7. ES = barra extra que recarrega sozinha (12,5%/s após 4 s sem tomar dano). Vida = barra que
   precisa de fontes de recuperação (regen, leech, recoup, frascos).
8. ES falha contra sangramento, veneno e dano contínuo pequeno; Vida falha contra pancada grande
   se não tiver pool alto.
9. As fatias que mais sobram para resistência são **botas, cinto, peito e elmo** (sufixos com
   pouca concorrência ofensiva). Anéis e amuleto ajudam com all-res e implícitos.
10. Item "bom" = os mods certos para a build **e** o slot, em tier alto, sem desperdiçar afixo.

## Glossário PT ↔ EN (alinhado com `game-terms.ts`)

| PT (app) | EN (jogo/trade) | Observação |
| --- | --- | --- |
| Vida | Life / maximum Life | |
| Escudo de energia (ES) | Energy Shield | |
| Resistência a Fogo/Gelo/Raio/Caos | Fire/Cold/Lightning/Chaos Resistance | chaves `res.fire` etc. |
| Resistência máxima | Maximum (Fire...) Resistance | "max res" |
| Prefixo / Sufixo | Prefix / Suffix | |
| Implícito | Implicit | mod fixo da base |
| Tier (T1 = melhor) | Tier | no poe2db o tier mais alto pede nível de item maior |
| Armadura / Evasão / Deflexão | Armour / Evasion / Deflection | |
| Bloqueio | Block | |
| Limite de atordoamento | Stun Threshold | |
| Recarga do ES | Energy Shield Recharge | |
| Reservar / Spirit | Spirit | |
| Exposição | Exposure | |
| Penetração | Penetration | |

## Fontes principais

- ConquestCapped, *PoE 2 Resistances Explained (1.0)*, atualizado 13/12/2026:
  https://conquestcapped.com/guides/path-of-exile-2/resistances/
- ConquestCapped, *PoE 2 Defences Explained (1.0)*, 13/12/2026:
  https://conquestcapped.com/guides/path-of-exile-2/defences/
- ConquestCapped, *PoE 2 Gearing Guide (1.0)*, 10/12/2026:
  https://conquestcapped.com/guides/path-of-exile-2/poe-2-gearing-guide/
- poe2db, Energy Shield Recharge: https://poe2db.tw/us/Energy_Shield_Recharge
- poe2db, Keystones: https://poe2db.tw/us/Keystone
- pathofexile2wiki.wiki, *PoE2 Energy Shield* (1.0, 14/12/2026):
  https://www.pathofexile2wiki.wiki/guide/poe2-energy-shield
- ARPG Timeline (versão/liga atual): https://www.arpg-timeline.com/game/path-of-exile2
- Dados do próprio repo: `renderer/public/data/craft/*.json` (mods, tiers, bases; poe2db),
  `renderer/public/data/campaign-bonuses.json` (bônus permanentes da campanha).

A poe2wiki.net (wiki oficial da comunidade) bloqueia leitura automática; os números de lá não
foram conferidos diretamente. Vale abrir no navegador na próxima revisão.
