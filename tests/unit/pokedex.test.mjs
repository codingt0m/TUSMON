import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    normalizeName,
    parsePokedexCSV,
    validatePokedex,
    stageLabel,
    dailyIndex,
    getDailyPokemon,
    pickRandom,
} from '../../src/pokedex.js';

const csv = readFileSync(new URL('../../ressources/Poke DATA.csv', import.meta.url), 'utf8');
const { list } = parsePokedexCSV(csv);

test('normalizeName', () => {
    assert.equal(normalizeName('Salamèche'), 'SALAMECHE');
    assert.equal(normalizeName('M. Mime'), 'M.MIME');
    assert.equal(normalizeName('Têtes-de-Fer'), 'TETES-DE-FER');
    assert.equal(normalizeName('Porygon2'), 'PORYGON');
});

test('parsePokedexCSV : CRLF, colonnes manquantes, noms trop courts', () => {
    const r = parsePokedexCSV(
        'id,nom,type,gen,stade\r\n1,Bulbizarre,Plante,1,0\r\n2,Ab,Eau,1,0\r\n3,Nouveau,Feu,10\r\n\r\n',
    );
    assert.equal(r.list.length, 2);
    assert.equal(r.list[1].stage, '?');
    assert.deepEqual(r.generations, ['1', '10']);
    assert.equal(r.issues.length, 2);
});

test('le CSV réel se charge', () => {
    assert.ok(list.length >= 1025);
    assert.equal(list[0].original, 'Bulbizarre');
});

test('validatePokedex : aucune erreur bloquante sur le CSV réel', () => {
    const errors = validatePokedex(list).filter((i) => i.level === 'error');
    assert.deepEqual(errors, []);
});

test('stageLabel', () => {
    assert.equal(stageLabel('0'), 'Base');
    assert.equal(stageLabel('2'), '2e évolution');
    assert.equal(stageLabel('Legendaire'), 'Légendaire');
    assert.equal(stageLabel('?'), 'Inconnu');
});

/** Implémentation de la v1 (script.js) : sert de référence de non-régression. */
function legacyKey(d) {
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

test("tirage du jour identique à la v1 quand la clé de date l'est", () => {
    // La v1 utilisait des mois/jours non complétés par un zéro : identique pour oct.-déc. et jours >= 10.
    for (const iso of ['2026-11-28', '2026-11-29', '2026-12-15', '2026-10-31']) {
        const d = new Date(`${iso}T12:00:00`);
        assert.equal(legacyKey(d), iso);
        const legacy = list[dailyIndex(legacyKey(d), list.length)];
        assert.equal(getDailyPokemon(list, iso).id, legacy.id, iso);
    }
});

test('tirage du jour stable si on ajoute des Pokémon au CSV', () => {
    const extended = [
        ...list,
        { id: '9999', original: 'Test', normalized: 'TEST', gen: '11', stage: '0', type: 'Eau' },
    ];
    for (const day of ['2027-01-01', '2027-03-15', '2027-06-30']) {
        assert.equal(getDailyPokemon(extended, day).id, getDailyPokemon(list, day).id);
    }
});

test('pickRandom : évite les IDs exclus', () => {
    const pool = [{ id: '1' }, { id: '2' }];
    for (let i = 0; i < 20; i++) assert.equal(pickRandom(pool, ['1']).id, '2');
    assert.equal(pickRandom(pool, ['1', '2'], () => 0).id, '1'); // tout exclu -> repli sur le pool
    assert.equal(pickRandom([], []), null);
});
