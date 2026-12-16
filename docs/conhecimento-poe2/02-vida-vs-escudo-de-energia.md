# 02. Vida vs Escudo de Energia (ES)

Versão: PoE 2 1.0. Ver fontes no [README](README.md).

## 1. Como cada um funciona

| | Vida (Life) | Escudo de Energia (ES) |
| --- | --- | --- |
| O que é | A barra que, zerada, mata | Uma barra **por cima** da vida; o dano tira do ES primeiro |
| De onde vem | +12 por nível, +2 por Força (conferir), "+ maximum Life" em quase todo slot, % no amuleto e na árvore | Bases de Inteligência (elmo, peito, luvas, botas, foco) com ES local; joias, cinto, árvore, Discipline |
| Como recupera | Regen, leech, recoup, ganho por acerto/kill/bloqueio, frascos | **Recarga automática** (abaixo); alguns efeitos (Meditate, Convalescence) |
| Fraquezas | Precisa de fontes de recuperação; pool menor por slot | Caos tira **2x**; **sangramento e veneno ignoram o ES** e vão direto na vida; qualquer dano reinicia a recarga |
| Stun | Stun threshold baseado na vida | Precisa de mods tipo "Gain X% of maximum ES as Stun Threshold" |

### Recarga do ES (números do 1.0)

- Começa **4 s** depois do último dano recebido (poe2db; ConquestCapped).
- Recarrega **12,5% do ES máximo por segundo** → ES vazio enche em **8 s**.
- Qualquer perda de ES (ou vida) durante a espera ou durante a recarga **reinicia o timer**.
- "Faster start of ES recharge": atraso = 4 / (1 + bônus). +100% → 2 s.
- "ES recharge rate": acelera a recarga depois que começa (+50% → ~5,3 s para encher).
- Mods de recarga rolam como sufixo em elmo, botas, peito e foco (dados de craft).

Por isso ES é ótimo contra **picos** (toma o golpe, sai, recarrega) e ruim contra **dano
constante** (o timer nunca termina).

## 2. Escala: por que ES tem números tão maiores

Vida rola como **valor plano** em cada slot (peito até +214, elmo/cinto até +174, etc.) e escala
com poucos % (amuleto 7 a 8%, árvore). ES rola **plano + % local** na própria peça (ex.: peito
"+91 a 96 ES" e "101 a 110% increased ES"), e esse % multiplica a base. Um personagem de ES puro
facilmente tem 2 a 3x o número de um personagem de vida. Isso **não** quer dizer 2 a 3x mais
sobrevivência: o ES tem os buracos acima e precisa de recarga e stun threshold para funcionar.

## 3. Híbridos

- **Vida + ES** (o mais comum em casters do começo da liga): o ES absorve os golpes, a vida
  segura sangramento/veneno e serve de stun threshold. Recomendado até ter muito ES, recarga
  rápida e correções de stun (pathofexile2wiki.wiki, 1.0).
- **Evasão + ES** (Dex/Int): a evasão evita golpes, então o timer de recarga termina mais vezes.
- **Armadura + ES** (For/Int): armadura reduz os golpes físicos que chegam ao ES.
- Bases híbridas (ex.: `Body_Armours_str_int`, `Helmets_dex_int`) rolam as duas defesas locais.

## 4. Keystones que mudam a regra (texto atual do poe2db)

| Keystone | Texto | Efeito prático |
| --- | --- | --- |
| **Chaos Inoculation (CI)** | Maximum Life is 1 / Immune to Chaos Damage and Bleeding | ES puro. Resistência a caos vira inútil, sangramento some. Precisa de ES muito alto (~4.500 a 5.000+, conferir) e correção de stun, porque stun/ailment threshold vêm da vida. |
| **Eldritch Battery (EB)** | Convert 100% of maximum ES to maximum Mana / Mana Costs are Doubled | Para mana stackers; geralmente junto com Mind Over Matter. ES deixa de ser defesa direta. |
| **Mind Over Matter (MoM)** | All Damage is taken from Mana before Life / 50% less Mana Recovery Rate | Mana vira uma camada antes da vida (inclui dano contínuo). |
| **Zealot's Oath** | Excess Life Recovery from Regeneration is applied to ES / ES does not Recharge | Para quem tem regen de vida enorme. |
| **Eternal Youth** | Life Recharges instead of ES / 50% less Life Recovery from Flasks | A vida ganha a recarga do ES. |
| **Vaal Pact** | Mais leech, leech mais lento, só recupera vida por leech | Build de leech. |
| **Iron Reflexes** | Converts all Evasion Rating to Armour | |
| **Unwavering Stance** | Não sofre light stun; menos heavy stun ao correr | Ajuda builds com pouca vida. |

Ghost Reaver não apareceu na lista de keystones do poe2db no 1.0 (conferir).

## 5. Quando cada um é melhor

| Situação | Melhor escolha |
| --- | --- |
| Melee Força/Destreza, contato constante | **Vida** (+ armadura/evasão, leech/regen) |
| Caster que fica à distância | **ES** ou **Vida + ES** |
| Início de liga / pouco currency | **Vida** ou híbrido; ES puro exige itens caros |
| Muito dano de caos/veneno no conteúdo | Vida, ou ES com caos alto, ou CI |
| Build de mana (Archmage etc.) | EB + MoM |
| Regen de vida enorme | Zealot's Oath |

## 6. Regras para avaliação de item

- Detectar o tipo de pool da build (vida, ES, híbrido, CI, EB/MoM) antes de pesar mods.
- **ES puro / CI**: vida = 0; ES local %, ES plano e recarga = alto. CI: caos = 0.
- **ES sem CI**: resistência a caos pesa mais (caos tira 2x do ES).
- **Vida**: vida plana alta em todo slot; % vida no amuleto é premium.
- Stun threshold tem valor real para ES puro e builds de pouca vida.
- Comparar via **EHP** (effective hit pool) do PoB, que já combina pool, resistências e mitigação.
