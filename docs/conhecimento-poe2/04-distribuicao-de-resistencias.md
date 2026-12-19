# 04. Distribuição de resistências entre itens

Versão: PoE 2 1.0. Valores de mods de `renderer/public/data/craft/*.json` (poe2db, 10/12/2026).
Este documento é mais **raciocínio** do que regra oficial: nenhum guia consultado define quanto de
resistência cada slot "deve" ter. Ver [03-resistencias.md](03-resistencias.md) para a mecânica.

## 1. O orçamento

Para fechar as três elementais em 75% nos mapas:

- Necessário: **135% bruto por elemento** (penalidade -60%).
- Menos campanha: ~10% por elemento (dados do app) → **~125% por elemento**.
- Menos árvore/ascendência: varia; muitas builds pegam pouco. Considere **0 a 15%**.
- Resultado: **~110 a 125% por elemento vindo de itens**, ou seja **~330 a 375% somando as três**.
- Mais a sobra desejada (10 a 30% por elemento).

## 2. Quem pode rolar resistência

| Slot | Rola resistência? | Concorrência nos sufixos | Papel na distribuição |
| --- | --- | --- | --- |
| Arma | **Não** | - | Zero |
| Aljava | **Não** | - | Zero |
| Escudo | Sim (+ max res) | Pouca (defesa) | Ótimo; único com max res |
| Foco | Sim | Média (spell lvl, cast speed, crítico) | Bom |
| Peito | Sim | Pouca (regen, stun, recarga) | **Slot de resistência** |
| Elmo | Sim | Média (crítico, +minion, recarga) | **Slot de resistência** |
| Luvas | Sim | **Alta** em ataque (attack speed, crítico, +melee, leech) | Ajuste |
| Botas | Sim | Pouca (atributo, shock, stun) | **Slot de resistência** |
| Cinto | Sim | Pouca (charges, Força, stun) | **Slot de resistência** |
| Anel x2 | Sim + implícito + all-res | Alta (atributos, cast speed) | Tapa-buraco; implícito ajuda |
| Amuleto | Sim + all-res | **Muito alta** (+3 spell, crítico) | Só se sobrar sufixo |

Cada slot de armadura/joia pode ter até **3 sufixos**. Resistência de um elemento no tier máximo
é **+41 a 45%** (ilvl 82); tiers médios ficam em 25 a 35%.

## 3. Estratégia recomendada

1. **Botas, cinto, peito e elmo**: tente **2 resistências** em cada (às vezes 3). Os outros
   sufixos desses slots são fracos para dano, então a resistência "custa" pouco.
   4 slots × 2 res × ~35% ≈ **280%**, quase todo o orçamento.
2. **Anéis**: use o **implícito** (Ruby/Sapphire/Topaz 20 a 30% de um elemento, Prismatic para
   all-res) para fechar o elemento que faltou. All-res num sufixo vale até 16% × 3 = 48% efetivos.
3. **Escudo**: se a build usa, resistências + max res.
4. **Luvas e amuleto**: deixe livres para ofensa quando possível; use resistência ali só para
   fechar o buraco final.
5. **Sockets (runas)**: o ajuste fino mais barato (+10 a 22% de um elemento por runa, conforme o
   nível).
6. **Caos** por último, a não ser em ES (ver doc 02).

### Por que all-res e "duas resistências" valem tanto

- Um sufixo de **all-res** (15 a 18%) entrega 45 a 54% de resistência total por **um** afixo.
- Dois sufixos de um elemento entregam ~80 a 90% total por **dois** afixos. Mesmo valor por
  afixo, mas a all-res distribui sozinha e não desequilibra.
- Item com 3 resistências diferentes é mais "flexível" no trade: troca sem abrir buraco.

## 4. Equilíbrio entre elementos

- Evite concentrar um elemento num único item: ao trocar esse item, o personagem sai do cap e
  morre. Melhor **espalhar** cada elemento por 2 a 3 peças.
- A sobra de um elemento não ajuda os outros. 200% de fogo e 60% de raio = morre para raio.
- Ao avaliar um upgrade, compare **depois da troca**: o item novo precisa cobrir as resistências
  que o item antigo dava, ou outro slot precisa compensar. É exatamente o que o app faz com
  `CAP_LOST` / `CAP_REACHED`.

## 5. Valor de uma resistência num item (para código)

Um modelo simples para pesar resistência na comparação de itens:

```
falta[e]   = max(0, cap[e] - res_atual_sem_o_item[e])          // buraco depois de tirar o item antigo
util[e]    = min(res_do_item[e], falta[e] + sobra_desejada[e])  // só conta até cap + sobra
peso_res   = alto (ex.: 1 ponto de res ≈ 4% menos dano daquele elemento perto do cap)
valor_res  = Σ_e util[e] * peso_res
```

- Abaixo do cap: peso alto e constante (ou crescente) por ponto.
- Entre cap e cap+sobra: peso reduzido.
- Acima de cap+sobra: zero.
- Caos: mesmo modelo, com `cap` de 75% para ES e peso menor (ou "só até 0%") para vida; zero para
  CI.

Esse modelo evita o erro comum de pontuar "+45% fogo" como ótimo quando o personagem já tem 150%
de fogo.

## 6. Exemplo (endgame, build de vida, sem bônus da árvore)

| Slot | Fogo | Gelo | Raio | Caos |
| --- | --- | --- | --- | --- |
| Campanha | 10 | 10 | 10 | 0 |
| Peito | 40 | 35 | | |
| Elmo | | 38 | 36 | |
| Botas | 35 | | 40 | |
| Cinto | 38 | 30 | | 20 |
| Anel 1 (Ruby + all-res) | 25 + 12 | 12 | 12 | |
| Anel 2 (Topaz + sufixo de gelo) | | 25 | 28 | |
| Luvas | | | 24 | |
| **Total bruto** | **160** | **150** | **150** | **20** |
| **Depois de -60%** | 100 → 75 (25 de sobra) | 90 → 75 (15) | 90 → 75 (15) | 20 |

Amuleto e luvas ficam quase livres para ofensa. Valores ilustrativos.
