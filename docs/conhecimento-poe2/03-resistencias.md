# 03. Resistências

Versão: PoE 2 1.0. Fonte principal: ConquestCapped, *Resistances Explained (1.0)*, 13/12/2026.
Ver todas as fontes no [README](README.md).

## 1. O básico

- Quatro resistências: **Fogo, Gelo, Raio** (elementais) e **Caos**.
- Cada uma reduz o dano daquele tipo na mesma porcentagem: 75% de fogo = você toma 25% do dano de
  fogo.
- Resistência também ajuda contra as ailments do elemento (queimar, congelar/lento, shock),
  porque o acúmulo vem do dano tomado.
- **Cap padrão: 75%** para todas. Pode subir via **resistência máxima** até o limite duro de
  **90%**.
- Resistência pode ser **negativa**, e aí você toma **mais** dano que o normal.

## 2. Penalidade por ato (só elementais)

O jogo aplica uma penalidade permanente às resistências elementais conforme você avança. O valor
mostrado na tela do personagem (tecla C) **já desconta** a penalidade.

| Fase | Nível da área | Penalidade | Total "bruto" para 75% |
| --- | --- | --- | --- |
| Ato 1 | 1 | 0% | 75% |
| Ato 2 | 16 | -10% | 85% |
| Ato 3 | 33 | -20% | 95% |
| Ato 4 | 45 | -30% | 105% |
| Ato 5 | 54 | -40% | 115% |
| Ato 6 | 60 | -50% | 125% |
| Mapas (Waystone T1+) | 65+ | **-60%** | **135%** |

Fonte: ConquestCapped (1.0). A campanha no 1.0 tem 6 atos; este quadro substitui as penalidades
do acesso antecipado. **(conferir no jogo)** se a penalidade é por ato concluído ou por área.

**Bônus permanentes da campanha** abatem isso. O arquivo `campaign-bonuses.json` do app lista
+10% de gelo (Ato 1), +10% de raio (Ato 2) e +10% de fogo (Ato 3), além de escolhas de bônus no
Ato 3/4. A ConquestCapped fala em até 15% por elemento, o que levaria a exigência a 120%.
Os dois precisam ser conciliados no 1.0 **(conferir)**.

**Resistência a caos não tem penalidade** e começa em 0%.

Recomendação de progressão (ConquestCapped + guia do app):

- Campanha: manter cada elemental **acima de ~30%** depois da penalidade.
- Antes do primeiro Waystone: **as três elementais no cap**.
- Caos: bônus, não obrigatório, exceto em ES (ver doc 02).

## 3. Por que importam tanto (a matemática)

Dano tomado = `1 - resistência`. O ganho de cada ponto **cresce** perto do cap:

| Resistência | Dano tomado | Comparado a 0% |
| --- | --- | --- |
| -60% | 160% | 1,6x mais |
| 0% | 100% | 1x |
| 30% | 70% | |
| 50% | 50% | |
| 75% | 25% | **4x menos** que 0% |
| 80% | 20% | 20% menos dano que 75% |

- Ir de **74% para 75%** reduz o dano daquele elemento em ~**3,8%** (26 → 25).
- Ir de 0% para 1% reduz só 1%.
- Cada **+1% de max res** acima de 75% reduz ~**4%** do dano daquele elemento. Por isso max res é
  um dos mods mais valiosos do jogo (rola em escudo, uniques, soul cores, banners, notables).
- Em mapas sem cap você leva, por exemplo, a 40% de fogo, **2,4x** o dano de quem está no cap.

Resumo para pesos: **resistência abaixo do cap tem peso altíssimo e crescente**; acima do cap o
peso cai para perto de zero (mas não zero, ver "sobra").

## 4. Resistência máxima

- Fontes (1.0): escudo (+3% de um elemento ou +2% de todos, sufixo ilvl 81), soul cores (+2% de um
  elemento, conferir), Dread Banner (+4% elementais na aura), notables e uniques (Aegis Aurora,
  Rise of the Phoenix, The Eternal Spark, Loreweave fixa todas em 75 a 80%).
- Waystones podem ter "jogadores têm -3 a -10% de resistência máxima". Isso **baixa o cap**;
  ter resistência sobrando **não** compensa, só max res compensa.

## 5. Sobra (overcap)

- Resistência acima do cap não reduz dano diretamente.
- Ela **absorve reduções**: maldição Elemental Weakness em você, mods de mapa que reduzem
  resistência, efeitos de inimigos. Com 20% de sobra, uma redução de 20% não te tira do cap.
- Meta prática no endgame: **10 a 30% de sobra** nas elementais, conforme o conteúdo
  (opinião comum de guias; não é número oficial).

## 6. Resistência a caos

- Mesma fórmula, cap 75%, **sem penalidade de campanha**.
- Fontes: sufixo de caos (+24 a 27% no tier máximo, ilvl 81, rola em quase toda armadura e joia),
  anel Amethyst (7 a 13%), Soul Core of Tacati (13%), aura Impurity, notables.
- Importância:
  - **Vida**: bônus; vale levar a algo positivo quando possível.
  - **ES sem CI**: **alta**, porque caos tira 2x do ES.
  - **CI**: **zero** (imune).
- O app hoje já trata caos só como "baixo" quando negativo (`isResLow` em `compare-view.ts`).

## 7. O lado ofensivo (para não confundir)

As mesmas regras valem para os **monstros**. Reduzir a resistência deles aumenta o seu dano:

- **Maldições**: Elemental Weakness (elementais, -46 a -59%), Despair (caos). Efeito reduzido em
  mágicos (15%), raros (30%) e únicos (50%).
- **Exposição**: -30% num elemento por 4 s; não usa o slot de maldição.
- **Penetração**: só nos seus acertos (não DoT), para em 0% por padrão, não é reduzida em
  raros/bosses.
- Mods de Waystone dão aos monstros 6 a 16% de penetração elemental contra você.

Isso não entra na avaliação defensiva de itens, mas aparece em mods de arma/joia.
