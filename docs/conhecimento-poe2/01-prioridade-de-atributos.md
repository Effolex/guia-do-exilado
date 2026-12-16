# 01. Prioridade de atributos (mods) em itens

Versão: PoE 2 1.0 (Conquerors of Wraeclast). Valores de mods tirados de
`renderer/public/data/craft/*.json` (poe2db, 10/12/2026). Ver fontes no [README](README.md).

## 1. O conceito geral

Um item vale pelo quanto ele **ajuda a build naquele slot** e pelo quanto ele **libera os outros
slots**. Três perguntas resolvem quase todo item:

1. **Os afixos servem para a build?** Dano de fogo numa build de raio é afixo morto.
2. **Estão em tier alto?** Vida T1 vs vida T6 é a diferença entre "bom" e "lixo".
3. **Quantos afixos são úteis?** Um raro com 4 a 6 mods úteis é upgrade; com 2 é base de craft.

O jogo resume isso numa ordem geral de prioridade (ConquestCapped, Gearing Guide 1.0):

1. **Resistências elementais** até o cap de 75%.
2. **Vida ou Escudo de Energia** (híbridos querem os dois).
3. **Velocidade de movimento** nas botas (25 a 30% antes dos primeiros mapas).
4. **Dano da arma** (para spell: dano de feitiço e níveis de gema na arma/foco).
5. **Spirit** (para auras, buffs e minions).
6. **Atributos** para usar gemas e itens; depois **resistência a caos**.

Os pontos 1 e 2 são "piso": sem eles, nada acima importa porque o personagem morre. Depois que o
piso está cumprido, cada ponto extra de dano costuma valer mais do que defesa extra, até o
personagem começar a morrer de novo em conteúdo mais difícil.

## 2. Estrutura de um item

| Raridade | Afixos |
| --- | --- |
| Normal (branco) | só implícito |
| Mágico (azul) | até 1 prefixo + 1 sufixo |
| Raro (amarelo) | até 3 prefixos + 3 sufixos |
| Único (laranja) | mods fixos |

Além dos afixos: **implícito** da base (ex.: anel Ruby = resistência a fogo), **runas / soul
cores** nos sockets, **qualidade**, **corrupção**, **desecrated** (mod escondido revelado no Well
of Souls) e **fractured** (mod travado).

### Prefixo vs sufixo (regra prática)

| Prefixos (geralmente) | Sufixos (geralmente) |
| --- | --- |
| + Vida, + ES, + Mana | Resistências (fogo, gelo, raio, caos, all-res) |
| Armadura / Evasão / ES (plano e %) | Atributos (For, Des, Int, all attributes) |
| Dano plano e % de dano | Velocidade de ataque / conjuração |
| Spirit | Crítico (chance e bônus) |
| Velocidade de movimento (botas) | + Nível de gemas |
| Rarity (um dos dois) | Recarga do ES, regen de vida, stun threshold, leech |

Consequência importante: **vida/ES não competem com resistência** no mesmo item. A briga é
dentro de cada lado: nos sufixos, resistência compete com atributos, crítico, velocidade e níveis
de gema; nos prefixos, vida compete com ES/armadura e com dano.

### Tiers e nível de item

Cada família de mod tem vários tiers. O melhor tier só aparece em item de nível alto (ilvl). Exemplos
do arquivo de craft (tier máximo):

| Mod | Melhor faixa | ilvl mínimo |
| --- | --- | --- |
| + Vida (peito) | +200 a 214 | 80 |
| + Vida (elmo, cinto) | +150 a 174 | 65 |
| + Vida (botas, luvas, amuleto) | +120 a 149 | 60 |
| + Vida (anel) | +100 a 119 | 54 |
| Resistência a um elemento (qualquer slot que rola) | +41 a 45% | 82 |
| All-res (amuleto) | +17 a 18% | 80 |
| All-res (anel) | +15 a 16% | 68 |
| Resistência a caos | +24 a 27% | 81 |
| Velocidade de movimento (botas) | 35% | 82 |

Por isso **ilvl 82+** importa em bases para craft de endgame.

## 3. O que importa em cada slot

Legenda: **P** = prefixo, **S** = sufixo. "Não rola" = o mod não existe naquela classe de item.

### Arma (uma ou duas mãos, arco, cajado, varinha)

- Função: **dano**. Armas **não rolam resistência nem vida**.
- Ataque físico: % dano físico (P), dano físico plano (P), velocidade de ataque (S), crítico (S),
  + nível de gemas (S, ex.: +5 melee em maça 2H, +4 projéteis em arco).
- Ataque elemental: dano elemental plano (P), % dano elemental com ataques (P), velocidade,
  crítico, níveis de gema.
- Varinha/cajado (spell): % dano de feitiço (P), "Gain X% of Damage as Extra (elemento)" (P),
  + nível de feitiços (S), velocidade de conjuração (S), crítico de feitiço (S).
- Regra: a **DPS da base** (dano × velocidade) conta mais do que um afixo isolado. Comparar armas
  sempre pela DPS final, não pela lista de mods.

### Off-hand: escudo, foco, aljava, cetro

- **Escudo (For)**: defesa. Vida (P), armadura (P), chance de bloqueio (P), resistências (S),
  e é o único slot que rola **resistência máxima** (+3% de um elemento ou +2% de todos, S, ilvl 81).
- **Foco (Int)**: ES (P), dano de feitiço (P), + nível de feitiços (S), velocidade de conjuração
  (S), resistências (S), recarga do ES (S).
- **Aljava**: só ofensa (dano a ataques, crítico, velocidade, flechas extras). Não rola resistência.
- **Cetro**: dá Spirit como off-hand.

### Peito (Body Armour)

- O **maior pool de defesa** do personagem: vida até +214, ES plano + % local alto, Spirit (P, até
  +61).
- Sufixos: resistências, regen de vida, stun threshold, recarga do ES, "% da armadura vale contra
  elemental", redução de sangramento.
- Prioridade típica: **vida/ES alto + 2 a 3 resistências**. Spirit é ótimo para quem usa aura.

### Elmo

- Prefixos: vida (até 174), ES/armadura/evasão, mana, precisão.
- Sufixos: resistências, crítico, + nível de minions (elmo Int), recarga do ES, atributo.
- Prioridade típica: **vida/ES + resistências**.

### Luvas

- Prefixos: vida, defesa local, **dano plano a ataques**, precisão.
- Sufixos: resistências, **velocidade de ataque**, bônus crítico, **+2 nível de melee**,
  leech, vida por acerto/kill, atributo, deflexão (luvas Des).
- Slot híbrido: build de ataque briga entre ofensa e resistência aqui.

### Botas

- Prefixos: **velocidade de movimento** (até 35%), vida, defesa local, stun threshold.
- Sufixos: resistências, atributo, redução de shock, stun threshold, recarga do ES.
- Prioridade: **movimento é obrigatório** no endgame; depois vida/ES e resistências. Como os
  sufixos quase não têm ofensa, botas são um dos melhores lugares para resistência.

### Cinto

- Prefixos: **vida (até 174)**, armadura, efeito/duração de charms, recuperação de frasco.
- Sufixos: resistências, Força, charges de frasco/charm, stun threshold, regen.
- Prioridade: **vida + resistências**. Outro "slot de resistência" quase puro.

### Anéis (2 slots)

- Implícito decide muito: Ruby/Sapphire/Topaz (20 a 30% de um elemento), Prismatic (all-res),
  Amethyst (caos), Lazuli (mana), Iron (dano a ataque), Gold (rarity), Golden Hoop (atributos).
- Prefixos: dano plano a ataques, % dano elemental, vida, mana, evasão, precisão.
- Sufixos: resistências, all-res (até 16%), atributos, velocidade de conjuração, leech, rarity.
- Bons para **tapar buraco** de resistência e de atributo.

### Amuleto

- Prefixos: **Spirit (até +50)**, vida plana e **% de vida (7 a 8%)**, % ES/armadura/evasão, % dano
  de feitiço.
- Sufixos: **+3 níveis de feitiços**, crítico, resistências, all-res (até 18%), atributos,
  recoup (vida/mana).
- O slot com mais "poder" ofensivo potencial para spell. Caro.

### Joias (jewels) e runas

- Runas de armadura dão +10/14/18/22% de um elemento por socket (por nível), Rune of the Prism dá
  +20% all-res e -10% máx (ConquestCapped). Soul cores dão +2% de máx res de um elemento
  (conferir). Socket é a forma mais barata de corrigir resistência pontual.

## 4. Por tipo de build

| Arquétipo | Defesa base | O que caçar nos itens |
| --- | --- | --- |
| Força melee (Warrior, Titan, Warbringer) | Vida + Armadura | Arma com DPS alta, vida em todo slot, resistências, "% armadura vs elemental", stun threshold |
| Destreza ataque (Ranger, Huntress, Deadeye) | Vida + Evasão/Deflexão | Arco/lança DPS, velocidade de ataque, crítico, vida, evasão, resistências |
| Caster Int (Sorceress, Witch) | ES (às vezes + vida) | Varinha/cajado/foco com dano de feitiço e +nível, ES alto, recarga do ES, cast speed, resistências, caos se ES puro |
| Dex/Int (Monk, Invoker) | Evasão/ES | Evasão + ES híbrido, velocidade, crítico |
| For/Int (Druid, shapeshift) | Armadura/ES | Bases For/Int, vida/ES, resistências |
| For/Dex (Mercenary, Tactician) | Armadura/Evasão | Bases For/Des, vida, resistências |
| Minions | Vida ou ES | + nível de minion (elmo), Spirit (peito, amuleto, cetro), resistências |
| DoT / ailments | conforme a classe | dano do tipo do DoT, duração/magnitude; penetração não ajuda DoT |

Fonte dos arquétipos: ConquestCapped, Defences Explained (1.0).

## 5. Heurística de avaliação (para usar no código)

Uma forma simples de transformar isso em pontuação, por item:

1. **Filtro de slot**: ignore mods que o slot não pode ter (arma sem res etc.).
2. **Piso de defesa**: se o personagem está abaixo do cap em algum elemento, resistência daquele
   elemento ganha peso alto até fechar o buraco e quase zero depois (ver doc 03 e 04).
3. **Pool**: vida ou ES (conforme a build) com peso alto e contínuo.
4. **Ofensa**: peso conforme o tipo de dano da build; mod de tipo errado vale zero.
5. **Utilidade**: movimento (botas, obrigatório), Spirit (se a build usa), atributos (só até o
   requisito), caos (peso maior em ES, zero em CI).
6. **Tier**: normalizar o valor do mod pela faixa do tier máximo do slot (`valor / máximo`).
7. **Afixo aberto**: raro com prefixo/sufixo livre tem valor extra de craft.

Isto é o que o Path of Building calcula de forma exata (DPS e EHP). A heurística serve quando o
PoB não está disponível ou para explicar o resultado ao jogador.
