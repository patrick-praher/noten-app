// Fails when a text of the app has no English translation, or a translation is no longer used.
// The German texts come from `ng extract-i18n` (run by `npm run i18n:check`); English lives in
// src/locale/messages.en.json. A changed German text gets a new id, so it shows up here.
import { readFileSync } from 'node:fs';

const [sourceFile, englishFile] = process.argv.slice(2);
const source = JSON.parse(readFileSync(sourceFile, 'utf8')).translations;
const english = JSON.parse(readFileSync(englishFile, 'utf8')).translations;

const placeholders = (text) => [...text.matchAll(/\{\$[A-Z_0-9a-z]+\}|\{(?:VAR_[A-Z]+|INTERPOLATION(?:_\d+)?)[,}]/g)].map((m) => m[0]).sort();
const missing = Object.keys(source).filter((id) => !(id in english));
const unused = Object.keys(english).filter((id) => !(id in source));
const broken = Object.keys(source).filter((id) => id in english
  && placeholders(source[id]).join() !== placeholders(english[id]).join());

for (const id of missing) console.error(`missing  ${id}  ${JSON.stringify(source[id])}`);
for (const id of unused) console.error(`unused   ${id}  ${JSON.stringify(english[id])}`);
for (const id of broken) console.error(`placeholders differ  ${id}  ${JSON.stringify(source[id])} → ${JSON.stringify(english[id])}`);
if (missing.length || unused.length || broken.length) {
  console.error(`\n${englishFile}: ${missing.length} missing, ${unused.length} unused, ${broken.length} with other placeholders`);
  process.exit(1);
}
console.log(`${Object.keys(source).length} texts, all translated`);
