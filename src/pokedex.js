import { DAILY_POOL_MAX_ID } from './constants.js';

export const EXPECTED_COLUMNS = ['id', 'nom', 'type_principal', 'generation', 'stade_evolution'];

const STAGE_LABELS = {
    0: 'Base',
    1: '1re évolution',
    2: '2e évolution',
    Legendaire: 'Légendaire',
    Fabuleux: 'Fabuleux',
    Paradoxe: 'Paradoxe',
    'Ultra-Chimere': 'Ultra-Chimère',
};

/** Retire accents et caractères non jouables, met en majuscules. */
export function normalizeName(name) {
    return name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-zA-Z\-.]/g, '')
        .toUpperCase();
}

export function stageLabel(stage) {
    if (stage == null || stage === '' || stage === '?') return 'Inconnu';
    return STAGE_LABELS[stage] ?? stage;
}

/**
 * Parse le CSV du Pokédex.
 * @returns {{list: Array, generations: string[], issues: Array<{line:number, level:'error'|'warning', message:string}>}}
 */
export function parsePokedexCSV(text) {
    const lines = text.split(/\r?\n/);
    const list = [];
    const issues = [];
    const generations = new Set();

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const lineNo = i + 1;
        const parts = line.split(',').map((s) => s.trim());

        if (parts.length < 2) {
            issues.push({ line: lineNo, level: 'error', message: 'Moins de 2 colonnes' });
            continue;
        }
        if (parts.length !== EXPECTED_COLUMNS.length) {
            issues.push({
                line: lineNo,
                level: 'warning',
                message: `${parts.length} colonnes au lieu de ${EXPECTED_COLUMNS.length}`,
            });
        }

        const [id, name, type, gen, stage] = parts;
        const normalized = normalizeName(name);
        if (normalized.length < 3) {
            issues.push({ line: lineNo, level: 'warning', message: `Nom « ${name} » trop court, ignoré` });
            continue;
        }

        list.push({
            id: id || '0',
            original: name,
            normalized,
            type: type || '?',
            gen: gen || '?',
            stage: stage || '?',
        });
        if (gen) generations.add(gen);
    }

    return {
        list,
        generations: [...generations].sort((a, b) => Number(a) - Number(b)),
        issues,
    };
}

/** Contrôles de cohérence sur une liste déjà parsée (utilisé par scripts/validate-data.mjs). */
export function validatePokedex(list, { availableGenImages = null } = {}) {
    const issues = [];
    const ids = new Map();
    const names = new Map();

    for (const p of list) {
        if (!/^\d+$/.test(p.id)) issues.push({ level: 'error', message: `ID invalide « ${p.id} » (${p.original})` });
        if (ids.has(p.id))
            issues.push({ level: 'error', message: `ID ${p.id} en double (${ids.get(p.id)} / ${p.original})` });
        ids.set(p.id, p.original);

        if (names.has(p.normalized)) {
            issues.push({
                level: 'warning',
                message: `Nom normalisé « ${p.normalized} » partagé par ${names.get(p.normalized)} et ${p.original}`,
            });
        }
        names.set(p.normalized, p.original);

        if (!/^\d+$/.test(p.gen)) issues.push({ level: 'error', message: `Génération invalide pour ${p.original}` });
        else if (availableGenImages && !availableGenImages.has(p.gen)) {
            issues.push({ level: 'warning', message: `Pas d'image pour la génération ${p.gen} (${p.original})` });
        }
        if (p.stage === '?') issues.push({ level: 'warning', message: `Stade manquant pour ${p.original}` });
        else if (!(p.stage in STAGE_LABELS)) {
            issues.push({ level: 'warning', message: `Stade inconnu « ${p.stage} » pour ${p.original}` });
        }
        if (p.type === '?') issues.push({ level: 'warning', message: `Type manquant pour ${p.original}` });
    }
    return issues;
}

/** Hash déterministe de la date (inchangé depuis la v1 pour conserver les tirages). */
export function dailyIndex(dateKey, length) {
    let hash = 0;
    for (let i = 0; i < dateKey.length; i++) {
        hash = (hash << 5) - hash + dateKey.charCodeAt(i);
        hash |= 0;
    }
    let z = (hash + 0x9e3779b9) | 0;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    z = z ^ (z >>> 16);
    return (z >>> 0) % length;
}

/** Pokémon du jour, tiré dans un pool figé (IDs <= DAILY_POOL_MAX_ID, ordre du CSV). */
export function getDailyPokemon(list, dateKey, maxId = DAILY_POOL_MAX_ID) {
    const pool = list.filter((p) => Number(p.id) <= maxId);
    if (pool.length === 0) return null;
    return pool[dailyIndex(dateKey, pool.length)];
}

/** Tire un Pokémon au hasard en évitant les IDs exclus (si possible). */
export function pickRandom(pool, excludeIds = [], rng = Math.random) {
    if (pool.length === 0) return null;
    const excluded = new Set(excludeIds);
    const candidates = pool.filter((p) => !excluded.has(p.id));
    const source = candidates.length > 0 ? candidates : pool;
    return source[Math.floor(rng() * source.length)];
}
