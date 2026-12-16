// Usado pelo executar.bat: diz se a interface precisa ser compilada de novo.
// Sai com 0 = precisa compilar, 1 = a ultima compilacao ainda vale.
// Compara a data do arquivo mais novo do codigo da interface com a marca gravada
// depois da ultima compilacao bem-sucedida (dist/.compilado-pelo-executar).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const marca = path.join(root, 'dist', '.compilado-pelo-executar');
const index = path.join(root, 'dist', 'guia-do-exilado', 'browser', 'index.html');

if (!fs.existsSync(marca) || !fs.existsSync(index)) process.exit(0);
const compilado = fs.statSync(marca).mtimeMs;

const fontes = ['renderer', 'content', 'angular.json', 'tsconfig.json', 'tsconfig.app.json', 'package-lock.json'];
function maisNovo(p) {
  let st;
  try {
    st = fs.statSync(p);
  } catch {
    return 0;
  }
  if (!st.isDirectory()) return st.mtimeMs;
  let max = st.mtimeMs;
  for (const nome of fs.readdirSync(p)) max = Math.max(max, maisNovo(path.join(p, nome)));
  return max;
}

for (const f of fontes) {
  if (maisNovo(path.join(root, f)) > compilado) {
    console.log(`Codigo mudou desde a ultima compilacao (${f}).`);
    process.exit(0);
  }
}
process.exit(1);
