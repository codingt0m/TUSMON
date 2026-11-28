import { TIME_ZONE } from './constants.js';

const partsFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

function zonedParts(date) {
    const parts = partsFormatter.formatToParts(date);
    const get = (type) => Number(parts.find((p) => p.type === type).value);
    return { year: get('year'), month: get('month'), day: get('day') };
}

const pad = (n) => String(n).padStart(2, '0');

/** Clé du jour au format YYYY-MM-DD, calculée sur le fuseau Europe/Paris. */
export function getDateKey(date = new Date()) {
    const { year, month, day } = zonedParts(date);
    return `${year}-${pad(month)}-${pad(day)}`;
}

/** Clé de la semaine = date (YYYY-MM-DD) du lundi, fuseau Europe/Paris. */
export function getWeekKey(date = new Date()) {
    const { year, month, day } = zonedParts(date);
    const d = new Date(Date.UTC(year, month - 1, day));
    const dow = d.getUTCDay(); // 0 = dimanche
    d.setUTCDate(d.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
    return d.toISOString().slice(0, 10);
}

const capitalizeWords = (s) =>
    s
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');

/** Ex. « Samedi 28 Novembre » */
export function formatDayLabel(date = new Date()) {
    return capitalizeWords(
        date.toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: TIME_ZONE,
        }),
    );
}

/** Ex. « Semaine du 23 nov. » */
export function formatWeekLabel(weekKey) {
    const [y, m, d] = weekKey.split('-').map(Number);
    const monday = new Date(Date.UTC(y, m - 1, d));
    return `Semaine du ${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
}

/** 75000 -> « 1m15s », 9000 -> « 9s ». Valeur invalide -> chaîne vide. */
export function formatDuration(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return m > 0 ? `${m}m${pad(s)}s` : `${s}s`;
}
