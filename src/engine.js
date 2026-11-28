/**
 * Moteur de jeu : fonctions pures, sans DOM ni stockage.
 */

export const EMOJI = { correct: '🟥', present: '🟨', absent: '⬛' };
const EMOJI_TO_STATE = { '🟥': 'correct', '🟨': 'present', '⬛': 'absent' };
const STATE_PRIORITY = { absent: 1, present: 2, correct: 3 };

export const STATE_LABELS = { correct: 'bien placée', present: 'mal placée', absent: 'absente' };

/** Vérifie qu'un essai est recevable. Renvoie un message d'erreur, ou null. */
export function validateGuess(guess, target, dictionary) {
    if (guess.length < 2) return 'Mot trop court !';
    if (guess[0] !== target[0]) return `Le mot doit commencer par ${target[0]}`;
    if (!dictionary.has(guess)) return "Ce Pokémon n'est pas dans le Pokédex !";
    return null;
}

/**
 * Évalue un essai (longueur <= cible) : lettres bien placées d'abord,
 * puis lettres mal placées sur les lettres restantes de la cible.
 */
export function evaluateGuess(guess, target) {
    const remaining = target.split('');
    const states = new Array(guess.length).fill('absent');

    for (let i = 0; i < guess.length; i++) {
        if (i < remaining.length && guess[i] === remaining[i]) {
            states[i] = 'correct';
            remaining[i] = null;
        }
    }
    for (let i = 0; i < guess.length; i++) {
        if (states[i] === 'correct') continue;
        const idx = remaining.indexOf(guess[i]);
        if (idx > -1) {
            states[i] = 'present';
            remaining[idx] = null;
        }
    }
    return states;
}

export function toEmojiRow(states) {
    return states.map((s) => EMOJI[s]).join('');
}

export function fromEmojiRow(row) {
    return [...(row || '')].map((c) => EMOJI_TO_STATE[c] ?? 'absent');
}

/** Fusionne l'état des touches du clavier : correct > present > absent. */
export function mergeKeyStates(current, guess, states) {
    const next = { ...current };
    for (let i = 0; i < guess.length; i++) {
        const char = guess[i];
        const state = states[i];
        if (!state) continue;
        if (!next[char] || STATE_PRIORITY[state] > STATE_PRIORITY[next[char]]) next[char] = state;
    }
    return next;
}

/** Lettres connues au départ : la première + les séparateurs (« - » et « . »). */
export function initialKnownLetters(word) {
    return [...word].map((c, i) => (i === 0 || c === '-' || c === '.' ? c : null));
}

/**
 * Reconstruit l'état d'une manche à partir d'une sauvegarde (grille d'emojis + essais).
 */
export function rebuildRound(word, grid = [], guesses = []) {
    const known = initialKnownLetters(word);
    let keyStates = {};
    grid.forEach((row, r) => {
        const states = fromEmojiRow(row);
        const guess = guesses[r] || '';
        states.forEach((s, c) => {
            if (s === 'correct') known[c] = guess[c] || word[c];
        });
        if (guess) keyStates = mergeKeyStates(keyStates, guess, states);
    });
    return { known, keyStates };
}

/** Texte de la ligne en cours : lettres connues affichées tant qu'on n'a tapé que l'initiale. */
export function currentRowCells(guess, known) {
    return known.map((k, i) => {
        if (i < guess.length) return { char: guess[i], hint: k !== null && guess[i] === k };
        const showKnown = k !== null && (!/[A-Z]/.test(k) || guess.length <= 1);
        return { char: showKnown ? k : '', hint: showKnown };
    });
}

/** Une sauvegarde d'endurance mérite-t-elle d'être reprise ? */
export function isResumableStreak(s) {
    if (!s || (s.status !== 'in-progress' && s.status !== 'round-won')) return false;
    const empty =
        (s.streak || 0) === 0 && !(s.guesses && s.guesses.length) && !(s.currentGuess && s.currentGuess.length > 1);
    return !empty;
}

export function streakAverage(totalAttempts, streak) {
    if (!totalAttempts || !streak) return null;
    return Math.round((totalAttempts / streak) * 10) / 10;
}

/** Libellé du filtre de générations en mode aléatoire. */
export function describeFilters(allGenerations, active) {
    const unselected = allGenerations.filter((g) => !active.includes(g));
    if (unselected.length === 0) return 'Toutes';
    if (unselected.length <= 2) return `Toutes sauf ${unselected.join(', ')}`;
    return [...active].sort((a, b) => Number(a) - Number(b)).join(', ');
}

/** Texte de partage du défi quotidien. */
export function buildShareText(result, siteUrl) {
    const host = siteUrl.replace(/^https?:\/\//, '');
    if (!result) return `J'ai joué à TUSMON mais je n'ai pas trouvé le Pokémon...\n\n${siteUrl}`;
    let main;
    if (result.won) {
        main =
            result.attempts === 1
                ? "TUSMON - J'ai deviné le Pokémon du jour en ONE SHOT ! 🔥✨"
                : `TUSMON - J'ai deviné le Pokémon du jour en ${result.attempts} coup${result.attempts > 1 ? 's' : ''}`;
    } else {
        main = "TUSMON - J'ai échoué à deviner le Pokémon du jour :(";
    }
    const grid = Array.isArray(result.grid) ? result.grid.join('\n') : '';
    return `${main}\n\n${grid}\n\n${host}`;
}

/** Description textuelle d'un essai, pour les lecteurs d'écran. */
export function describeRow(guess, states) {
    return [...guess].map((c, i) => `${c} ${STATE_LABELS[states[i]]}`).join(', ');
}
