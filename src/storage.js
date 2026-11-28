/** Persistance locale (localStorage). Les clés sont compatibles avec la v1. */

const KEYS = {
    daily: (dateKey) => `tusmon_daily_${dateKey}`,
    streak: 'tusmon_streak_state',
    streakDone: (dateKey) => `tusmon_streak_done_${dateKey}`,
};

function read(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function write(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
        console.warn('Sauvegarde locale impossible :', err);
    }
}

function remove(key) {
    try {
        localStorage.removeItem(key);
    } catch {
        /* stockage indisponible */
    }
}

export const getDaily = (dateKey) => read(KEYS.daily(dateKey));
export const setDaily = (dateKey, state) => write(KEYS.daily(dateKey), state);
export const removeDaily = (dateKey) => remove(KEYS.daily(dateKey));

export function updateDaily(dateKey, patch) {
    const current = getDaily(dateKey);
    if (current) setDaily(dateKey, { ...current, ...patch });
}

export const getStreak = () => read(KEYS.streak);
export const setStreak = (state) => write(KEYS.streak, state);
export const removeStreak = () => remove(KEYS.streak);

export function isStreakDone(dateKey) {
    try {
        return localStorage.getItem(KEYS.streakDone(dateKey)) === 'true';
    } catch {
        return false;
    }
}

export function setStreakDone(dateKey) {
    try {
        localStorage.setItem(KEYS.streakDone(dateKey), 'true');
    } catch {
        /* stockage indisponible */
    }
}
