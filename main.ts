import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const source = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const screenshots = readdirSync(join(source, 'screenshots'), { withFileTypes: true })
  .filter(file => !file.name.startsWith('.'));
if (screenshots.length < 3 || screenshots.length > caps.screenshots.max ||
    screenshots.some(file => !file.isFile() || !/^[a-z\d][a-z\d._-]{0,122}\.(png|jpe?g)$/i.test(file.name))) {
  throw new Error('Hand-in requires three or four gameplay screenshots: plain PNG or JPEG files with safe names.');
}
if (['game', 'screenshots', 'dossier.json'].some(file => existsSync(join(output, file)))) {
  throw new Error('Choose an empty MAKEFUN_OUTPUT_DIR so an earlier hand-in cannot contaminate the dossier.');
}
mkdirSync(output, { recursive: true });
cpSync(join(source, 'game'), join(output, 'game'), { recursive: true });
mkdirSync(join(output, 'screenshots'));
for (const { name } of screenshots) {
  cpSync(join(source, 'screenshots', name), join(output, 'screenshots', name));
}
writeFileSync(join(output, 'dossier.json'), buildDossier(output, caps));
