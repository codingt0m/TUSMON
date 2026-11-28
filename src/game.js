/**
 * Contrôleur de partie : état explicite, persistance, rendu du plateau et du clavier.
 * La logique métier pure vit dans engine.js ; ce module ne fait que l'orchestrer.
 */
import { MAX_GUESSES, KEYBOARD_LAYOUT, SITE_URL, spriteUrl, genImageUrl } from './constants.js';
import { getDateKey, getWeekKey, formatDuration } from './dates.js';
import { getDailyPokemon, pickRandom, stageLabel } from './pokedex.js';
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
    STATE_LABELS,
} from './engine.js';
import * as storage from './storage.js';
import { app, dom, showScreen } from './state.js';
import { h, prefersReducedMotion } from './ui/dom.js';
import { toast } from './ui/toast.js';
import { confirmDialog } from './ui/dialog.js';
import { rain } from './ui/effects.js';

const hooks = { onExit: () => {}, onScoreSaved: () => {} };
export function setGameHooks(newHooks) {
    Object.assign(hooks, newHooks);
}

/** @type {{status: 'idle'|'playing'|'won'|'lost'} & Record<string, any>} */
const game = {
    mode: null, // 'daily' | 'streak' | 'classic' | 'test'
    dateKey: null,
    target: null,
    word: '',
    row: 0,
    guess: '',
    known: [],
    keyStates: {},
    grid: [],
    guesses: [],
    status: 'idle',
    gaveUp: false,
    processing: false,
    // Chrono : temps accumulé + session en cours (runningSince = null quand en pause)
    startTime: 0,
    accumulated: 0,
    runningSince: null,
    // Endurance
    streak: 0,
    streakAttempts: 0,
    seen: [],
    // Aléatoire
    filters: [],
    lastId: null,
};

let tiles = []; // tiles[ligne][colonne]
let rowEls = [];
let timerId = null;
let roundToken = 0; // invalide les animations en cours quand on change de manche
let messageIsTransient = false;

/* -------------------------------------------------------------------------- */
/* Chrono                                                                      */
/* -------------------------------------------------------------------------- */

const elapsed = () => game.accumulated + (game.runningSince ? Date.now() - game.runningSince : 0);

function pauseClock() {
    game.accumulated = Math.max(0, elapsed());
    game.runningSince = null;
}

function startTimer() {
    stopTimer();
    const timed = game.mode === 'daily' || game.mode === 'streak';
    dom.ingameTimerDisplay.hidden = !timed;
    dom.ingameScoreDisplay.hidden = game.mode !== 'streak';
    dom.ingameScoreDisplay.textContent = `Endurance : ${game.streak}`;
    if (!timed) return;
    const tick = () => {
        dom.ingameTimerDisplay.textContent = formatDuration(Math.max(0, elapsed()));
    };
    tick();
    timerId = setInterval(tick, 1000);
}

export function stopTimer() {
    clearInterval(timerId);
    timerId = null;
}

/* -------------------------------------------------------------------------- */
/* État de manche                                                              */
/* -------------------------------------------------------------------------- */

function resetRound(target) {
    roundToken++;
    game.target = target;
    game.word = target.normalized;
    game.row = 0;
    game.guess = game.word[0];
    game.known = initialKnownLetters(game.word);
    game.keyStates = {};
    game.grid = [];
    game.guesses = [];
    game.status = 'playing';
    game.gaveUp = false;
    game.processing = false;
}

function restoreRound(saved) {
    const grid = Array.isArray(saved.grid) ? saved.grid.slice(0, MAX_GUESSES) : [];
    const guesses = Array.isArray(saved.guesses) ? saved.guesses.slice(0, grid.length) : [];
    game.grid = grid;
    game.guesses = guesses;
    game.row = grid.length;
    const { known, keyStates } = rebuildRound(game.word, grid, guesses);
    game.known = known;
    game.keyStates = keyStates;
    const cg = typeof saved.currentGuess === 'string' ? saved.currentGuess : '';
    game.guess = cg.length > 0 && cg[0] === game.word[0] && cg.length <= game.word.length ? cg : game.word[0];
}

/** Sauvegarde restaurée déjà terminée (ancien format) : on la clôt proprement. */
function settleRestored() {
    if (game.status !== 'playing') return false;
    if (game.guesses.at(-1) === game.word) finishRound(true);
    else if (game.grid.length >= MAX_GUESSES) finishRound(false);
    else return false;
    renderEnd({ fresh: false });
    return true;
}

/* -------------------------------------------------------------------------- */
/* Persistance                                                                 */
/* -------------------------------------------------------------------------- */

function persistDaily() {
    const base = {
        targetId: game.target.id,
        currentRow: game.row,
        currentGuess: game.guess,
        grid: game.grid,
        guesses: game.guesses,
        startTime: game.startTime,
    };
    if (game.status === 'playing') {
        storage.setDaily(game.dateKey, { ...base, status: 'in-progress' });
        return;
    }
    const previous = storage.getDaily(game.dateKey);
    storage.setDaily(game.dateKey, {
        ...base,
        status: 'completed',
        won: game.status === 'won',
        attempts: game.grid.length,
        duration: game.accumulated,
        synced: previous?.synced === true,
    });
}

function persistStreak() {
    // Défaite : la sauvegarde disparaît. Rien joué à 0 point : abandon sans pénalité.
    if (game.status === 'lost' || (game.status === 'playing' && game.streak === 0 && game.grid.length === 0)) {
        storage.removeStreak();
        return;
    }
    storage.setStreak({
        streak: game.streak,
        streakAttempts: game.streakAttempts,
        targetId: game.target.id,
        currentRow: game.row,
        currentGuess: game.guess,
        grid: game.grid,
        guesses: game.guesses,
        elapsedTime: Math.max(0, elapsed()),
        status: game.status === 'won' ? 'round-won' : 'in-progress',
        seen: game.seen,
    });
}

function persist() {
    if (game.mode === 'daily') persistDaily();
    else if (game.mode === 'streak') persistStreak();
}

/** Appelé en quittant la page ou l'écran de jeu : ne sauvegarde que ce qui est en cours. */
export function persistIfActive() {
    if (app.screen !== 'game' || !game.target) return;
    if (game.status === 'playing' || (game.mode === 'streak' && game.status === 'won')) persist();
}

/* -------------------------------------------------------------------------- */
/* Démarrage des modes                                                         */
/* -------------------------------------------------------------------------- */

export function startDaily() {
    const dateKey = getDateKey();
    const saved = storage.getDaily(dateKey);
    if (saved?.status === 'completed') {
        toast("Vous avez déjà joué aujourd'hui. Revenez demain !");
        return;
    }
    const target = getDailyPokemon(app.pokedex, dateKey);
    if (!target) return;

    game.mode = 'daily';
    game.dateKey = dateKey;
    game.filters = [];
    resetRound(target);

    if (saved?.status === 'in-progress' && String(saved.targetId) === target.id) {
        restoreRound(saved);
        game.startTime = Number(saved.startTime) || Date.now();
    } else {
        game.startTime = Date.now();
    }
    // Défi du jour : chrono « temps réel » depuis le premier lancement.
    game.accumulated = 0;
    game.runningSince = game.startTime;

    enterGame();
    if (!settleRestored()) persist();
}

export function startStreak() {
    const saved = storage.getStreak();
    game.mode = 'streak';
    game.dateKey = getDateKey();
    game.filters = [];

    if (isResumableStreak(saved)) {
        game.streak = saved.streak || 0;
        game.streakAttempts = saved.streakAttempts || 0;
        game.seen = Array.isArray(saved.seen) ? saved.seen.map(String) : [];
        game.accumulated = Number(saved.elapsedTime) || 0;
        const target = app.pokedex.find((p) => p.id === String(saved.targetId));
        if (target) {
            if (!game.seen.includes(target.id)) game.seen.push(target.id);
            resetRound(target);
            restoreRound(saved);
            if (saved.status === 'round-won') {
                game.status = 'won';
                game.runningSince = null;
                enterGame();
                renderEnd({ fresh: false });
                return;
            }
            game.runningSince = Date.now();
            enterGame();
            settleRestored();
            return;
        }
        // Pokémon introuvable (CSV modifié) : on continue la série avec un nouveau tirage.
    } else {
        storage.removeStreak();
        if (storage.isStreakDone(game.dateKey)) {
            toast("Endurance déjà jouée aujourd'hui. Revenez demain !");
            return;
        }
        game.streak = 0;
        game.streakAttempts = 0;
        game.seen = [];
        game.accumulated = 0;
    }
    playNextStreakTarget();
}

function playNextStreakTarget() {
    const target = pickRandom(app.pokedex, [...game.seen, game.lastId]);
    game.seen.push(target.id);
    game.lastId = target.id;
    resetRound(target);
    game.runningSince = Date.now();
    enterGame();
    persist();
}

export function nextStreakRound() {
    if (game.mode !== 'streak' || game.status !== 'won') return;
    playNextStreakTarget();
}

export function startRandom(selectedGens) {
    const pool = app.pokedex.filter((p) => selectedGens.includes(p.gen));
    if (pool.length === 0) {
        toast('Aucun Pokémon trouvé avec ces filtres.', { type: 'error' });
        return;
    }
    game.mode = 'classic';
    game.filters = [...selectedGens];
    const target = pickRandom(pool, [game.lastId]);
    game.lastId = target.id;
    resetRound(target);
    game.accumulated = 0;
    game.runningSince = null;
    enterGame();
}

export function startTest(id) {
    const target = app.pokedex.find((p) => p.id === String(id).trim());
    if (!target) return false;
    game.mode = 'test';
    game.filters = [];
    resetRound(target);
    game.accumulated = 0;
    game.runningSince = null;
    enterGame();
    return true;
}

function restart() {
    if (game.mode === 'classic') startRandom(game.filters);
    else if (game.mode === 'test') startTest(game.target.id);
}

export function exitGame() {
    persistIfActive();
    stopTimer();
    hideGenPopup();
    roundToken++;
    hooks.onExit();
}

/* -------------------------------------------------------------------------- */
/* Saisie                                                                      */
/* -------------------------------------------------------------------------- */

function addLetter(char) {
    if (game.status !== 'playing' || game.processing) return;
    if (game.guess.length < game.word.length) {
        game.guess += char;
        clearTransientMessage();
        renderCurrentRow();
    }
}

function deleteLetter() {
    if (game.status !== 'playing' || game.processing) return;
    if (game.guess.length > 1) {
        game.guess = game.guess.slice(0, -1);
        clearTransientMessage();
        renderCurrentRow();
    }
}

function submitGuess() {
    if (game.status !== 'playing' || game.processing) return;
    const guess = game.guess;
    const error = validateGuess(guess, game.word, app.dictionary);
    if (error) {
        setMessage(error, { transient: true, error: true });
        shakeRow();
        return;
    }

    game.processing = true;
    const token = roundToken;
    const rowIndex = game.row;
    const states = evaluateGuess(guess, game.word);
    states.forEach((s, i) => {
        if (s === 'correct') game.known[i] = guess[i];
    });
    game.grid.push(toEmojiRow(states));
    game.guesses.push(guess);
    game.keyStates = mergeKeyStates(game.keyStates, guess, states);

    // L'issue est calculée et sauvegardée immédiatement ; l'animation ne fait qu'afficher.
    const won = guess === game.word;
    if (won || game.grid.length >= MAX_GUESSES) {
        finishRound(won);
    } else {
        game.row += 1;
        game.guess = game.word[0];
        persist();
    }

    revealRow(rowIndex, guess, states).then(() => {
        if (token !== roundToken) return;
        const description = `Essai ${rowIndex + 1} : ${describeRow(guess, states)}`;
        rowEls[rowIndex].setAttribute('aria-label', description);
        announce(description);
        renderKeyboard();
        renderHints({ animate: true });
        game.processing = false;
        if (game.status === 'playing') renderCurrentRow();
        else renderEnd({ fresh: true });
    });
}

async function giveUp() {
    if (game.status !== 'playing' || game.processing) return;
    if (game.mode === 'daily' || game.mode === 'streak') {
        const message =
            game.mode === 'daily'
                ? 'Abandonner le défi du jour ? La partie sera comptée comme perdue.'
                : `Abandonner l'endurance ? Votre score de ${game.streak} sera définitif jusqu'à demain.`;
        const ok = await confirmDialog(message, { confirmLabel: 'Abandonner', danger: true });
        if (!ok || game.status !== 'playing') return;
    }
    finishRound(false, { gaveUp: true });
    renderEnd({ fresh: true });
}

function finishRound(won, { gaveUp = false } = {}) {
    game.status = won ? 'won' : 'lost';
    game.gaveUp = gaveUp;
    pauseClock();

    if (game.mode === 'daily') {
        persist();
        submitDailyScore(game.dateKey);
    } else if (game.mode === 'streak') {
        if (won) {
            game.streak += 1;
            game.streakAttempts += game.grid.length;
            persist();
            submitWeeklyStreak();
        } else {
            storage.setStreakDone(getDateKey());
            storage.removeStreak();
        }
    }
}

/* -------------------------------------------------------------------------- */
/* Enregistrement des scores                                                   */
/* -------------------------------------------------------------------------- */

/** Envoie le score du jour s'il est terminé localement et pas encore synchronisé. */
export async function submitDailyScore(dateKey) {
    const saved = storage.getDaily(dateKey);
    if (!app.fb || !app.user || !saved || saved.status !== 'completed') return;
    if (saved.remote || saved.synced || typeof saved.won !== 'boolean') return;
    try {
        const result = await app.fb.saveDailyScore(dateKey, app.user, {
            won: saved.won,
            attempts: saved.won ? saved.attempts : MAX_GUESSES,
            duration: saved.duration ?? 0,
        });
        storage.updateDaily(dateKey, { synced: true });
        if (result === 'created') toast('Score enregistré au classement du jour.', { type: 'success' });
        hooks.onScoreSaved();
    } catch (err) {
        console.error('Enregistrement du score impossible :', err);
        toast("Le score n'a pas pu être enregistré.", {
            type: 'error',
            action: { label: 'Réessayer', onClick: () => submitDailyScore(dateKey) },
        });
    }
}

async function submitWeeklyStreak() {
    if (!app.fb || !app.user) return;
    try {
        const written = await app.fb.saveWeeklyBest(getWeekKey(), app.user, {
            streak: game.streak,
            duration: game.accumulated,
            totalAttempts: game.streakAttempts,
        });
        if (written) hooks.onScoreSaved();
    } catch (err) {
        console.error('Enregistrement de l’endurance impossible :', err);
        toast("Le score d'endurance n'a pas pu être enregistré.", { type: 'error' });
    }
}

function shareDaily() {
    const text = buildShareText(storage.getDaily(game.dateKey || getDateKey()), SITE_URL);
    window.open(
        `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`,
        'ShareOnTwitter',
        'width=550,height=700,noopener',
    );
}

/* -------------------------------------------------------------------------- */
/* Rendu                                                                       */
/* -------------------------------------------------------------------------- */

const BADGES = {
    daily: { label: 'Pokémon du jour', className: 'badge' },
    streak: { label: 'Mode Endurance', className: 'badge badge--streak' },
    classic: { label: 'Mode aléatoire', className: 'badge badge--classic' },
    test: { label: 'Test admin', className: 'badge badge--test' },
};

function enterGame() {
    showScreen('game');
    hideGenPopup();
    if (app.isAdmin) {
        console.log(
            `%c 🎯 RÉPONSE (ADMIN) : ${game.target.original}`,
            'color:#ffd700;font-weight:bold;font-size:16px;background:#333;padding:5px;border-radius:4px;',
        );
    }

    const badge = BADGES[game.mode];
    dom.modeBadge.className = badge.className;
    dom.modeBadge.textContent = game.mode === 'test' ? `${badge.label} (ID : ${game.target.id})` : badge.label;

    buildBoard();
    renderPastRows();
    renderKeyboard();
    renderHints({ animate: false });
    setMessage('');
    dom.pokemonResultImage.hidden = true;
    dom.pokemonResultImage.removeAttribute('src');
    dom.streakSummary.hidden = true;
    renderControls();
    if (game.status === 'playing') renderCurrentRow();
    startTimer();
    dom.modeBadge.focus({ preventScroll: true });
}

function renderControls() {
    const playing = game.status === 'playing';
    dom.keyboardCont.hidden = !playing;
    dom.validateBtn.hidden = !playing;
    dom.giveupBtn.hidden = !playing;
    dom.shareBtn.hidden = playing || game.mode !== 'daily';
    dom.nextStreakBtn.hidden = playing || game.mode !== 'streak' || game.status !== 'won';
    dom.restartBtn.hidden = playing || (game.mode !== 'classic' && game.mode !== 'test');
}

function buildBoard() {
    const len = game.word.length;
    dom.board.style.setProperty('--cols', String(len));
    dom.board.setAttribute('aria-label', `Grille : mot de ${len} lettres, ${MAX_GUESSES} essais`);
    tiles = [];
    rowEls = [];
    for (let r = 0; r < MAX_GUESSES; r++) {
        const rowTiles = Array.from({ length: len }, () => h('div', { class: 'tile', 'aria-hidden': 'true' }));
        tiles.push(rowTiles);
        rowEls.push(h('div', { class: 'board-row', role: 'group', 'aria-label': `Essai ${r + 1} : vide` }, rowTiles));
    }
    dom.board.replaceChildren(...rowEls);
}

function renderPastRows() {
    game.grid.forEach((row, r) => {
        const states = fromEmojiRow(row);
        const guess = game.guesses[r] || '';
        tiles[r].forEach((tile, c) => {
            tile.textContent = guess[c] || (states[c] === 'correct' ? game.word[c] : '');
            tile.className = c < states.length ? `tile ${states[c]}` : 'tile';
        });
        rowEls[r].setAttribute('aria-label', `Essai ${r + 1} : ${describeRow(guess, states)}`);
    });
}

function renderCurrentRow() {
    if (game.row >= MAX_GUESSES) return;
    currentRowCells(game.guess, game.known).forEach((cell, i) => {
        const tile = tiles[game.row][i];
        tile.textContent = cell.char;
        tile.className = `tile${cell.hint ? ' hint' : ''}${i === game.guess.length ? ' active' : ''}`;
    });
    rowEls[game.row].setAttribute('aria-label', `Essai ${game.row + 1} en cours : ${game.guess}`);
}

function revealRow(r, guess, states) {
    const delay = prefersReducedMotion() ? 0 : 200;
    tiles[r].forEach((tile, i) => {
        tile.className = 'tile';
        tile.textContent = i < guess.length ? guess[i] : '';
        if (i < guess.length) setTimeout(() => tile.classList.add('flip', states[i]), i * delay);
    });
    return new Promise((resolve) => setTimeout(resolve, tiles[r].length * delay));
}

function shakeRow() {
    if (game.row >= MAX_GUESSES) return;
    tiles[game.row].forEach((tile) => {
        tile.classList.add('shake');
        setTimeout(() => tile.classList.remove('shake'), 500);
    });
}

function renderKeyboard() {
    dom.keyboardCont.querySelectorAll('.keyboard-button[data-key]').forEach((btn) => {
        const key = btn.dataset.key;
        if (key === '-' || key === '.') return;
        const state = game.keyStates[key];
        btn.classList.remove('correct', 'present', 'absent');
        if (state) {
            btn.classList.add(state);
            btn.setAttribute('aria-label', `${key}, ${STATE_LABELS[state]}`);
        } else {
            btn.removeAttribute('aria-label');
        }
    });
}

function setHint(tag, valueEl, visible, value, animate) {
    tag.hidden = !visible;
    if (!visible) return;
    if (valueEl.textContent !== value) {
        valueEl.textContent = value;
        if (animate) {
            valueEl.classList.remove('revealed');
            void valueEl.offsetWidth; // relance l'animation
            valueEl.classList.add('revealed');
        }
    }
}

function renderHints({ animate }) {
    const n = game.grid.length;
    const t = game.target;
    setHint(dom.hintStage, dom.valStage, n >= 2, stageLabel(t.stage), animate);
    setHint(dom.hintType, dom.valType, n >= 3, t.type, animate);

    let visible = n >= 4;
    let value = t.gen;
    let isFilters = false;
    if (game.mode === 'test') {
        visible = true;
    } else if (game.mode === 'classic') {
        visible = true;
        if (n < 4) {
            value = describeFilters(app.generations, game.filters);
            isFilters = true;
        }
    }
    dom.valGen.classList.toggle('is-filters', isFilters);
    setHint(dom.hintGen, dom.valGen, visible, value, animate);
}

function showResultImage(shiny) {
    const img = dom.pokemonResultImage;
    const id = game.target.id;
    img.onerror = () => {
        if (img.src.includes('/shiny.png')) img.src = spriteUrl(id, false);
        else img.hidden = true;
    };
    img.alt = game.target.original;
    img.src = spriteUrl(id, shiny);
    img.hidden = false;
}

function renderEnd({ fresh }) {
    renderControls();
    const t = game.target;
    const won = game.status === 'won';
    const oneShot = won && game.grid.length === 1;
    showResultImage(oneShot);

    let message;
    if (won) message = oneShot ? `🔥 ONE SHOT ! (${t.original}) 🔥` : `${t.original} ! Bravo !`;
    else message = game.gaveUp ? `Dommage ! C'était ${t.original}` : `Perdu… C'était ${t.original}`;

    if (game.mode === 'streak') {
        dom.ingameScoreDisplay.textContent = `Endurance : ${game.streak}`;
        if (won) {
            message += `\nEndurance : ${game.streak} 🔥`;
        } else {
            const avg = streakAverage(game.streakAttempts, game.streak);
            dom.summaryScore.textContent = String(game.streak);
            dom.summaryAvg.textContent = avg == null ? '–' : avg.toFixed(1);
            dom.summaryTime.textContent = formatDuration(game.accumulated) || '–';
            dom.streakSummary.hidden = false;
        }
    }
    setMessage(message);
    if (fresh && oneShot) rain({ text: '✨' });

    if (fresh) {
        const next = [dom.nextStreakBtn, dom.restartBtn, dom.shareBtn, dom.menuReturnBtn].find((b) => !b.hidden);
        next?.focus({ preventScroll: true });
    }
}

function setMessage(text, { transient = false, error = false } = {}) {
    dom.message.textContent = text;
    dom.message.classList.toggle('is-error', error);
    messageIsTransient = transient;
}

function clearTransientMessage() {
    if (messageIsTransient) setMessage('');
}

function announce(text) {
    dom.srAnnouncer.textContent = '';
    setTimeout(() => {
        dom.srAnnouncer.textContent = text;
    }, 50);
}

/* -------------------------------------------------------------------------- */
/* Popup de génération                                                         */
/* -------------------------------------------------------------------------- */

function positionGenPopup() {
    const anchor = dom.hintGen.getBoundingClientRect();
    const popup = dom.genPopup.getBoundingClientRect();
    const left = Math.min(
        Math.max(10, anchor.left + anchor.width / 2 - popup.width / 2),
        window.innerWidth - popup.width - 10,
    );
    let top = anchor.top - popup.height - 10;
    if (top < 10) top = anchor.bottom + 10;
    dom.genPopup.style.left = `${Math.max(10, left)}px`;
    dom.genPopup.style.top = `${top}px`;
}

function showGenPopup() {
    const gen = dom.valGen.textContent;
    if (!/^\d+$/.test(gen)) return;
    dom.genImg.onerror = hideGenPopup;
    dom.genImg.onload = positionGenPopup;
    dom.genImg.alt = `Illustration de la génération ${gen}`;
    dom.genImg.src = genImageUrl(gen);
    dom.genPopup.hidden = false;
    dom.hintGen.setAttribute('aria-expanded', 'true');
    positionGenPopup();
}

function hideGenPopup() {
    dom.genPopup.hidden = true;
    dom.hintGen.setAttribute('aria-expanded', 'false');
}

/* -------------------------------------------------------------------------- */
/* Initialisation                                                              */
/* -------------------------------------------------------------------------- */

function keyButton(char, { label, className = '', onPress = () => addLetter(char) } = {}) {
    return h('button', {
        type: 'button',
        class: `keyboard-button ${className}`.trim(),
        dataset: { key: char },
        'aria-label': label,
        text: char,
        onClick: (e) => {
            if (e.detail > 0) e.currentTarget.blur(); // clic souris : évite qu'Entrée réactive la touche
            onPress();
        },
    });
}

function initKeyboard() {
    const rows = KEYBOARD_LAYOUT.slice(0, 2).map((letters) =>
        h(
            'div',
            { class: 'keyboard-row' },
            [...letters].map((c) => keyButton(c)),
        ),
    );
    rows.push(
        h(
            'div',
            { class: 'keyboard-row' },
            keyButton('⌫', { label: 'Effacer', className: 'wide btn-back', onPress: deleteLetter }),
            [...KEYBOARD_LAYOUT[2]].map((c) => keyButton(c)),
            keyButton('-', { label: 'Tiret' }),
            keyButton('.', { label: 'Point' }),
            keyButton('ENTRÉE', { label: 'Valider', className: 'wide btn-enter', onPress: submitGuess }),
        ),
    );
    dom.keyboardCont.replaceChildren(...rows);
}

function handleKeydown(e) {
    if (e.key === 'Escape') hideGenPopup();
    if (app.screen !== 'game') return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (document.querySelector('dialog[open]')) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select')) return;
    const onOtherControl = target?.closest('button, a, summary') && !target.closest('.keyboard-button');

    if (e.key === 'Enter') {
        if (onOtherControl) return; // activation native du bouton ciblé
        e.preventDefault();
        if (game.status === 'playing') submitGuess();
        else if (!dom.nextStreakBtn.hidden) nextStreakRound();
        else if (!dom.restartBtn.hidden) restart();
        return;
    }
    if (game.status !== 'playing' || game.processing) return;
    if (e.key === 'Backspace') {
        e.preventDefault();
        deleteLetter();
    } else if (/^[a-zA-Z.-]$/.test(e.key)) {
        addLetter(e.key.toUpperCase());
    }
}

export function initGame() {
    initKeyboard();
    dom.validateBtn.addEventListener('click', submitGuess);
    dom.giveupBtn.addEventListener('click', giveUp);
    dom.restartBtn.addEventListener('click', restart);
    dom.nextStreakBtn.addEventListener('click', nextStreakRound);
    dom.shareBtn.addEventListener('click', shareDaily);
    dom.menuReturnBtn.addEventListener('click', exitGame);

    dom.hintGen.addEventListener('mouseenter', showGenPopup);
    dom.hintGen.addEventListener('mouseleave', hideGenPopup);
    dom.hintGen.addEventListener('focus', showGenPopup);
    dom.hintGen.addEventListener('blur', hideGenPopup);
    dom.hintGen.addEventListener('click', showGenPopup); // tactile : un tap ouvre, un tap ailleurs ferme
    document.addEventListener('pointerdown', (e) => {
        if (!dom.genPopup.hidden && !dom.hintGen.contains(e.target)) hideGenPopup();
    });
    window.addEventListener('resize', hideGenPopup);

    document.addEventListener('keydown', handleKeydown);
    window.addEventListener('pagehide', persistIfActive);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') persistIfActive();
    });
}
