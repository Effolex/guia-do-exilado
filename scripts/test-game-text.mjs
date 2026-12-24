// Game names inside guide and campaign sentences when the game is in Portuguese.
// Usage: npm run test:game-text
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';

// The app imports TypeScript files without extension.
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith('.') && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
const { inBothLanguages, namePairs, sentenceAreas, swapGameTerms, textToPt } = await import('../renderer/src/web/background/game-text.ts');

const names = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../renderer/public/data/names-pt.json'), 'utf8'));
const pairs = namePairs([sentenceAreas(names.areas), names.monsters, names.items, names.uniques, names.bases]);
let errors = 0;
let checked = 0;
const same = (got, want) => {
  checked++;
  if (got !== want) {
    errors++;
    console.log(`ERRO: "${got}" != "${want}"`);
  }
};
const pt = (text, want) => same(textToPt(text, pairs, 'pt-BR'), want);
const en = (text, want) => same(textToPt(text, pairs, 'en'), want);

// Official names, whole.
pt('Em **Gold Amulet** e **Gold Ring** vale mais', 'Em **Amuleto de Ouro** e **Anel de Ouro** vale mais');
pt('400 Gold, Uncut Skill Gem Level 3', '400 Ouro, Gema de Habilidade Bruta Level 3');
pt('Escada: Exalted Orb, depois Divine Orb', 'Escada: Orbe Exaltado, depois Orbe Divino');

// No official translation: the whole name stays in English.
for (const name of ['Currency Exchange', 'Opulent Rune', 'Power Rune', 'Blank Tattoo', 'Essence of Water', 'Rune of Alacrity', 'Oriana, the Fractured', 'Waystone Drop Chance', '+1 Charm Slot'])
  for (const text of [name, `**${name}**`, `pegue a ${name} e siga`]) pt(text, text);
pt('A **Precursor Fortress** e o Liquid Verisium', 'A **Precursor Fortress** e o Verísio Líquido');
for (const text of ['30% increased Life Recovery from Flasks', '30% increased Charm Charges gained', '15% increased Quantity of Waystones found in this Area', 'aumento (augment socket)']) {
  pt(text, text);
  en(text, text);
}

// The article and the preposition follow the Portuguese name.
pt('no **Ziggurat Refuge**, a sua base', 'no **Refúgio Zigurate**, a sua base');
pt('ir ao Ziggurat Refuge', 'ir ao Refúgio Zigurate');
pt('campanha: em Ziggurat Refuge começam', 'campanha: no Refúgio Zigurate começam');
pt('entre no Tomb of the Consort', 'entre na Tumba da Consorte');
pt('saindo de The Hallowed Tombs', 'saindo das Tumbas Santificadas');
pt('Shambrin na Ardura Caravan', 'Shambrin na Caravana Ardura');
pt('Atravesse até The Bone Pits', 'Atravesse até Os Fossos de Ossos');
pt('Derrote The Executioner', 'Derrote O Carrasco');
pt('A Orb of Augmentation e uma Regal Orb', 'O Orbe da Ampliação e um Orbe Real');
pt('Coloque o Sun Clan Relic', 'Coloque a Relíquia do Clã do Sol');
pt('Antes dos waystones', 'Antes das pedras-guia');
pt('Use um Waystone **T15', 'Use uma Pedra-guia **T15');
pt('Use Waystones de 6 mods e poucas gems', 'Use Pedras-guia de 6 mods e poucas gemas');
pt('os **Desecrated** não contam', 'os **Profanados** não contam');
pt('um item corrupted, itens corrupted, as corrupted', 'um item corrompido, itens corrompidos, as corrompidas');

for (const text of ['Whirling Slash e Twisters enchendo a tela', 'Spring Port, Forge e Decay']) pt(text, text);
pt('ganha um novo Origin Spark, nem o Origin Spark', `ganha uma nova ${names.items['Origin Spark']}, nem a ${names.items['Origin Spark']}`);

// English interface with the game in Portuguese.
en('go to the **Ziggurat Refuge**, your base', 'go to the **Refúgio Zigurate**, your base');
en('head to Ziggurat Refuge', 'head to O Refúgio Zigurate');
en('Defeat The Executioner and enter the Titan Grotto', 'Defeat O Carrasco and enter the Gruta do Titã');
en('map, the Fortress shows up', 'map, the Fortaleza shows up');
en('Use Waystones with 6 mods', 'Use Pedras-guia with 6 mods');

// The guides search finds a name in either language, with or without accents.
const { plainText } = await import('../renderer/src/web/background/plain-text.ts');
const found = (text, query) => plainText(query).split(/\s+/).every((w) => plainText(inBothLanguages(text, pairs)).includes(w));
for (const q of ['chaos orb', 'orbe do caos', 'pedra-guia', 'waystone', 'essência', 'essencia']) same(found('Chaos Orb\nUse Waystones com uma essence', q), true);
same(found('Escolha pedras-guia', 'waystone'), true);
same(found('Chaos Orb', 'orbe divino'), false);

// Game in English: a text written in Portuguese goes back to the English words.
same(swapGameTerms('Escolha pedras-guia corrompidas', 'en'), 'Escolha waystones corrupted');

console.log(errors ? `${errors} erro(s) em ${checked} conferências` : `nomes do jogo nos textos: ${checked} conferências OK`);
process.exit(errors ? 1 : 0);
