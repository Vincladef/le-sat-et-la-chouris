import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const js = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'chrome105',
  minify: true,
  legalComments: 'inline',
  write: false,
  define: { __DUEL_SERVER_URL__: JSON.stringify(process.env.DUEL_SERVER_URL??'') },
});
const template = await readFile('src/page.html', 'utf8');
const css = await readFile('src/style.css', 'utf8');
const gameplayCss = await readFile('src/game.css', 'utf8');
const javascript = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const production = process.argv.includes('--vercel');
if (production) await mkdir('public', { recursive: true });
await writeFile(production ? 'public/index.html' : 'carte.html', template
  .replace('/* STYLES */', () => css+'\n'+gameplayCss)
  .replace('/* SCÈNE */', () => javascript));

