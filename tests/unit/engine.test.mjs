import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    validateGuess,
    evaluateGuess,
    toEmojiRow,
    fromEmojiRow,
    mergeKeyStates,
    initialKnownLetters,
    rebuildRound,
    currentRowCells,
    isResumableStreak,
    streakAverage,
    describeFilters,
    buildShareText,
    describeRow,
} from '../../src/engine.js';

const dict = new Set(['PIKACHU', 'PICHU', 'PIAFABEC', 'MEW', 'MEWTWO', 'MR.MIME']);

test('validateGuess : longueur, initiale, dictionnaire', () => {
    assert.equal(validateGuess('P', 'PIKACHU', dict), 'Mot trop court !');
    assert.equal(validateGuess('MEW', 'PIKACHU', dict), 'Le mot doit commencer par P');
    assert.equal(validateGuess('PIKAXXX', 'PIKACHU', dict), "Ce Pokémon n'est pas dans le Pokédex !");
    assert.equal(validateGuess('PICHU', 'PIKACHU', dict), null);
});

test('evaluateGuess : bien placées, mal placées, absentes', () => {
    assert.deepEqual(evaluateGuess('PIKACHU', 'PIKACHU'), Array(7).fill('correct'));
    // PICHU vs PIKACHU : P,I bien placés ; C,H,U présents ailleurs
    assert.deepEqual(evaluateGuess('PICHU', 'PIKACHU'), ['correct', 'correct', 'present', 'present', 'present']);
});

test('evaluateGuess : lettres en double comptées une seule fois', () => {
    // cible avec un seul A : le premier A mal placé prend la lettre, le second est absent
    assert.deepEqual(evaluateGuess('AAB', 'BCA'), ['present', 'absent', 'present']);
    // une lettre bien placée est prioritaire sur une mal placée plus tôt
    assert.deepEqual(evaluateGuess('ABA', 'CCA'), ['absent', 'absent', 'correct']);
});

test('evaluateGuess : essai plus court que la cible', () => {
    assert.deepEqual(evaluateGuess('MEW', 'MEWTWO'), ['correct', 'correct', 'correct']);
});

test('emoji : aller-retour', () => {
    const states = ['correct', 'present', 'absent'];
    assert.equal(toEmojiRow(states), '🟥🟨⬛');
    assert.deepEqual(fromEmojiRow('🟥🟨⬛'), states);
    assert.deepEqual(fromEmojiRow(undefined), []);
});

test('mergeKeyStates : correct > present > absent', () => {
    let k = mergeKeyStates({}, 'AB', ['absent', 'present']);
    k = mergeKeyStates(k, 'AB', ['present', 'absent']);
    assert.deepEqual(k, { A: 'present', B: 'present' });
    k = mergeKeyStates(k, 'A', ['correct']);
    assert.equal(k.A, 'correct');
    k = mergeKeyStates(k, 'A', ['absent']);
    assert.equal(k.A, 'correct');
});

test('initialKnownLetters : initiale et séparateurs', () => {
    assert.deepEqual(initialKnownLetters('MR.MIME'), ['M', null, '.', null, null, null, null]);
    assert.deepEqual(initialKnownLetters('HO-OH'), ['H', null, '-', null, null]);
});

test('rebuildRound : reconstruit lettres connues et clavier', () => {
    const { known, keyStates } = rebuildRound('PIKACHU', ['🟥🟥🟨🟨🟨'], ['PICHU']);
    assert.deepEqual(known, ['P', 'I', null, null, null, null, null]);
    assert.equal(keyStates.C, 'present');
    assert.equal(keyStates.P, 'correct');
});

test('currentRowCells : lettres connues visibles seulement avant la 2e lettre', () => {
    const known = ['P', 'I', null, '-'];
    assert.deepEqual(
        currentRowCells('P', known).map((c) => c.char),
        ['P', 'I', '', '-'],
    );
    const typed = currentRowCells('PA', known);
    assert.deepEqual(
        typed.map((c) => c.char),
        ['P', 'A', '', '-'],
    );
    assert.equal(typed[1].hint, false);
});

test('isResumableStreak', () => {
    assert.equal(isResumableStreak(null), false);
    assert.equal(isResumableStreak({ status: 'in-progress', streak: 0, guesses: [], currentGuess: 'P' }), false);
    assert.equal(isResumableStreak({ status: 'in-progress', streak: 0, guesses: ['PICHU'] }), true);
    assert.equal(isResumableStreak({ status: 'round-won', streak: 3 }), true);
    assert.equal(isResumableStreak({ status: 'done', streak: 3 }), false);
});

test('streakAverage', () => {
    assert.equal(streakAverage(7, 2), 3.5);
    assert.equal(streakAverage(0, 0), null);
});

test('describeFilters', () => {
    const all = ['1', '2', '3', '4', '5'];
    assert.equal(describeFilters(all, all), 'Toutes');
    assert.equal(describeFilters(all, ['1', '2', '3']), 'Toutes sauf 4, 5');
    assert.equal(describeFilters(all, ['3', '1']), '1, 3');
});

test('buildShareText', () => {
    const url = 'https://tusmon.vercel.app';
    assert.match(buildShareText({ won: true, attempts: 1, grid: ['🟥🟥'] }, url), /ONE SHOT/);
    const txt = buildShareText({ won: true, attempts: 3, grid: ['⬛', '🟨', '🟥'] }, url);
    assert.match(txt, /en 3 coups/);
    assert.match(txt, /⬛\n🟨\n🟥/);
    assert.match(txt, /tusmon\.vercel\.app$/);
    assert.match(buildShareText({ won: false, grid: [] }, url), /échoué/);
});

test('describeRow', () => {
    assert.equal(describeRow('AB', ['correct', 'absent']), 'A bien placée, B absente');
});
