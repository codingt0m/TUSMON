import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDateKey, getWeekKey, formatDuration, formatWeekLabel, formatDayLabel } from '../../src/dates.js';

test('getDateKey : format YYYY-MM-DD sur le fuseau Europe/Paris', () => {
    assert.equal(getDateKey(new Date('2026-01-05T12:00:00Z')), '2026-01-05');
    // 23h30 UTC le 31/12 = déjà le 1er janvier à Paris
    assert.equal(getDateKey(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
    // été (UTC+2) : 22h30 UTC = 00h30 à Paris
    assert.equal(getDateKey(new Date('2026-07-14T22:30:00Z')), '2026-07-15');
});

test('getWeekKey : lundi de la semaine', () => {
    assert.equal(getWeekKey(new Date('2026-11-28T12:00:00Z')), '2026-11-23'); // samedi
    assert.equal(getWeekKey(new Date('2026-11-29T12:00:00Z')), '2026-11-23'); // dimanche
    assert.equal(getWeekKey(new Date('2026-11-30T12:00:00Z')), '2026-11-30'); // lundi
    assert.equal(getWeekKey(new Date('2026-11-29T23:30:00Z')), '2026-11-30'); // lundi 00h30 à Paris
    assert.equal(getWeekKey(new Date('2027-01-01T12:00:00Z')), '2026-12-28'); // changement d'année
});

test('formatDuration', () => {
    assert.equal(formatDuration(9000), '9s');
    assert.equal(formatDuration(75000), '1m15s');
    assert.equal(formatDuration(0), '0s');
    assert.equal(formatDuration(undefined), '');
    assert.equal(formatDuration('abc'), '');
    assert.equal(formatDuration(-5), '');
});

test('libellés', () => {
    assert.equal(formatWeekLabel('2026-11-23'), 'Semaine du 23 nov.');
    assert.equal(formatDayLabel(new Date('2026-11-28T12:00:00Z')), 'Samedi 28 Novembre');
});
