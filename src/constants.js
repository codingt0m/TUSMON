export const MAX_GUESSES = 6;

/** Fuseau de référence : tout le monde a le même Pokémon du jour au même moment. */
export const TIME_ZONE = 'Europe/Paris';

/**
 * Le Pokémon du jour est tiré parmi les entrées dont l'ID est <= à cette valeur.
 * Ajouter des lignes au CSV ne change donc plus le tirage des jours passés ou à venir.
 * Ne jamais diminuer cette valeur ; l'augmenter change les tirages futurs (à faire à minuit).
 */
export const DAILY_POOL_MAX_ID = 1026;

export const SITE_URL = 'https://tusmon.vercel.app';
export const CSV_URL = './ressources/Poke DATA.csv';

export const KEYBOARD_LAYOUT = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN'];

/** Durée maximale acceptée pour une partie (alignée sur firestore.rules). */
export const MAX_DURATION_MS = 48 * 60 * 60 * 1000;

export function spriteUrl(id, shiny = false) {
    const variant = shiny ? 'shiny' : 'regular';
    return `https://raw.githubusercontent.com/Yarkis01/TyraDex/images/sprites/${encodeURIComponent(id)}/${variant}.png`;
}

export function genImageUrl(gen) {
    return `./ressources/img/${encodeURIComponent(gen)}.webp`;
}
