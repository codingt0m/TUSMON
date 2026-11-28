// Vérifie la cohérence de ressources/Poke DATA.csv. Code de sortie 1 en cas d'erreur bloquante.
// Usage : npm run validate:data
import { readFile, readdir } from 'node:fs/promises';
import { parsePokedexCSV, validatePokedex } from '../src/pokedex.js';

const csv = await readFile(new URL('../ressources/Poke DATA.csv', import.meta.url), 'utf8');
const images = await readdir(new URL('../ressources/img/', import.meta.url));
const availableGenImages = new Set(images.filter((f) => f.endsWith('.webp')).map((f) => f.replace('.webp', '')));

const { list, issues: parseIssues } = parsePokedexCSV(csv);
const issues = [
    ...parseIssues.map((i) => ({ ...i, message: `ligne ${i.line} : ${i.message}` })),
    ...validatePokedex(list, { availableGenImages }),
];

for (const i of issues) console.log(`${i.level === 'error' ? '✖' : '⚠'} ${i.message}`);
const errors = issues.filter((i) => i.level === 'error').length;
console.log(`\n${list.length} Pokémon, ${errors} erreur(s), ${issues.length - errors} avertissement(s).`);
process.exit(errors > 0 ? 1 : 0);
