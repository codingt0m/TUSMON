/** État applicatif partagé entre main.js (menu, auth, classements) et game.js (partie). */
export const app = {
    screen: 'loading', // 'loading' | 'menu' | 'game' | 'admin'
    pokedex: [],
    dictionary: new Set(),
    generations: [],
    user: null, // { uid, displayName, photoURL }
    isAdmin: false,
    fb: null, // service Firebase, ou null hors ligne
};

export const dom = {};

/** Récupère les éléments du DOM une fois la page chargée. */
export function bindDom() {
    const ids = [
        'status-area',
        'menu-screen',
        'game-area',
        'admin-screen',
        'logo-btn',
        'btn-twitter-login',
        'auth-offline',
        'user-info',
        'btn-logout',
        'leaderboard-date',
        'leaderboard-container',
        'weekly-date',
        'weekly-leaderboard-container',
        'btn-daily-start',
        'btn-streak-start',
        'btn-random-start',
        'btn-toggle-gens',
        'gen-filters',
        'admin-section',
        'btn-admin-panel',
        'mode-badge',
        'ingame-timer-display',
        'ingame-score-display',
        'hint-gen',
        'val-gen',
        'hint-stage',
        'val-stage',
        'hint-type',
        'val-type',
        'board',
        'pokemon-result-image',
        'message',
        'streak-summary',
        'summary-score',
        'summary-avg',
        'summary-time',
        'keyboard-cont',
        'menu-return-btn',
        'validate-btn',
        'share-btn',
        'next-streak-btn',
        'restart-btn',
        'giveup-btn',
        'admin-handle',
        'admin-uid',
        'admin-test-form',
        'admin-poke-id',
        'admin-reset-form',
        'admin-reset-uid',
        'btn-admin-close',
        'gen-popup',
        'gen-img',
        'sr-announcer',
    ];
    for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) throw new Error(`Élément #${id} introuvable`);
        dom[id.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = el;
    }
}

/** Affiche un écran et masque les autres. */
export function showScreen(name) {
    app.screen = name;
    dom.statusArea.hidden = name !== 'loading';
    dom.menuScreen.hidden = name !== 'menu';
    dom.gameArea.hidden = name !== 'game';
    dom.adminScreen.hidden = name !== 'admin';
}
