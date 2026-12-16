// Usado pelo executar.bat. O exe do app liga a criptografia de cookies do Electron
// (fuse EnableCookieEncryption, ver "electronFuses" no package.json), mas o electron.exe
// do node_modules vem com ela desligada. Sem ela, a versao do codigo-fonte nao consegue ler
// os cookies que o exe gravou (login do trade, POESESSID) na mesma pasta do AppData.
// Aqui ligamos so essa fuse no electron.exe local; as outras ficam como estao, para o app
// continuar rodando fora do asar.
const path = require('node:path');
const { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options } = require('@electron/fuses');

const exe = path.resolve(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
const LIGADA = 49; // '1'

(async () => {
  const wire = await getCurrentFuseWire(exe);
  if (wire[FuseV1Options.EnableCookieEncryption] === LIGADA) return;
  await flipFuses(exe, { version: FuseVersion.V1, [FuseV1Options.EnableCookieEncryption]: true });
  console.log('Electron local ajustado para ler o login salvo pelo exe (cookies criptografados).');
})().catch((err) => {
  console.error('Falha ao ajustar o Electron local:', err.message);
  process.exit(1);
});
