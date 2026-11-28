/**
 * Les valeurs issues de Firestore ou du profil utilisateur sont considérées comme non fiables.
 * Ces règles sont alignées sur firestore.rules.
 */

const HANDLE_RE = /^@[A-Za-z0-9_]{1,20}$/;
const PHOTO_RE = /^https:\/\/[a-z0-9]+\.twimg\.com\/[A-Za-z0-9_./%-]+$/;

export const DEFAULT_HANDLE = 'Joueur';

export function sanitizeHandle(value) {
    return typeof value === 'string' && HANDLE_RE.test(value) ? value : DEFAULT_HANDLE;
}

export function sanitizePhotoURL(value) {
    if (typeof value !== 'string' || value.length >= 500) return null;
    const url = value.replace(/^http:\/\//, 'https://');
    return PHOTO_RE.test(url) ? url : null;
}

/** URL du profil Twitter pour un handle valide, sinon null. */
export function twitterProfileUrl(handle) {
    const safe = sanitizeHandle(handle);
    return safe === DEFAULT_HANDLE ? null : `https://twitter.com/${encodeURIComponent(safe.slice(1))}`;
}
