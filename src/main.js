// firebaseConfig : défini par config.js (script classique généré au build), déclaré dans eslint.config.mjs.
import { CSV_URL } from './constants.js';
import { getDateKey, getWeekKey, formatDayLabel, formatWeekLabel, formatDuration } from './dates.js';
import { parsePokedexCSV } from './pokedex.js';
import { isResumableStreak, streakAverage } from './engine.js';
import * as storage from './storage.js';
import { app, dom, bindDom, showScreen } from './state.js';
import {
    initGame,
    setGameHooks,
    startDaily,
    startStreak,
    startRandom,
    startTest,
    submitDailyScore,
    exitGame,
} from './game.js';
import { h } from './ui/dom.js';
import { toast } from './ui/toast.js';
import { confirmDialog } from './ui/dialog.js';
import { renderLeaderboard, renderLeaderboardLoading, renderLeaderboardMessage } from './ui/leaderboard.js';
import { rain } from './ui/effects.js';
import { sanitizeHandle } from './sanitize.js';

console.log(`
  ________  _______ __  _______  _   __
 /_  __/ / / / ___//  |/  / __ \\/ | / /
  / / / / / /\\__ \\/ /|_/ / / / /  |/ /
 / / / /_/ /___/ / /  / / /_/ / /|  /
/_/  \\____//____/_/  /_/\\____/_/ |_/
`);

const LEADERBOARD_TTL_MS = 30_000;
const lb = { inflight: null, loadedAt: 0, pending: false };
let logoClicks = 0;
let userSeq = 0;

/* -------------------------------------------------------------------------- */
/* Menu                                                                        */
/* -------------------------------------------------------------------------- */

function setButton(btn, disabled, label) {
    btn.disabled = disabled;
    btn.textContent = label;
}

function renderMenu() {
    const ready = app.pokedex.length > 0;
    const today = getDateKey();

    const daily = storage.getDaily(today);
    if (!ready) setButton(dom.btnDailyStart, true, 'Chargement…');
    else if (daily?.status === 'completed') setButton(dom.btnDailyStart, true, "Déjà joué aujourd'hui");
    else if (daily?.status === 'in-progress') setButton(dom.btnDailyStart, false, 'Reprendre la partie');
    else setButton(dom.btnDailyStart, false, 'Jouer au Pokémon du jour');

    const streak = storage.getStreak();
    if (!ready) setButton(dom.btnStreakStart, true, 'Chargement…');
    else if (isResumableStreak(streak))
        setButton(dom.btnStreakStart, false, `Reprendre l'endurance (${streak.streak || 0})`);
    else if (storage.isStreakDone(today)) setButton(dom.btnStreakStart, true, 'Revenez demain');
    else setButton(dom.btnStreakStart, false, "Démarrer l'endurance");

    dom.btnRandomStart.disabled = !ready;
    dom.adminSection.hidden = !app.isAdmin;
    dom.leaderboardDate.textContent = formatDayLabel();
    dom.weeklyDate.textContent = formatWeekLabel(getWeekKey());
}

function showMenu() {
    showScreen('menu');
    logoClicks = 0;
    renderMenu();
    refreshLeaderboards();
    checkRemoteDaily();
}

function renderGenFilters() {
    dom.genFilters.replaceChildren(
        ...app.generations.map((gen) =>
            h(
                'label',
                { class: 'gen-checkbox' },
                h('input', { type: 'checkbox', value: gen, checked: true }),
                `Gen ${gen}`,
            ),
        ),
    );
}

function toggleAllGens() {
    const boxes = [...dom.genFilters.querySelectorAll('input[type="checkbox"]')];
    const allChecked = boxes.every((b) => b.checked);
    boxes.forEach((b) => {
        b.checked = !allChecked;
    });
}

function launchRandom() {
    const selected = [...dom.genFilters.querySelectorAll('input:checked')].map((i) => i.value);
    if (selected.length === 0) {
        toast('Sélectionnez au moins une génération.', { type: 'error' });
        return;
    }
    startRandom(selected);
}

function onLogoClick() {
    if (app.screen === 'game') exitGame();
    else if (app.screen === 'admin') showMenu();
    else if (app.screen === 'menu' && ++logoClicks > 3) {
        logoClicks = 0;
        rain({ imageSrc: './ressources/pokeball.svg', origin: dom.logoBtn, count: 17 });
    }
}

/* -------------------------------------------------------------------------- */
/* Authentification                                                            */
/* -------------------------------------------------------------------------- */

function renderAuth() {
    const online = Boolean(app.fb);
    dom.authOffline.hidden = online;
    dom.btnTwitterLogin.hidden = !online || Boolean(app.user);
    dom.userInfo.hidden = !app.user;
    dom.btnLogout.hidden = !app.user;
    if (app.user) {
        dom.userInfo.replaceChildren('Connecté : ', h('strong', { text: sanitizeHandle(app.user.displayName) }));
    }
    dom.adminSection.hidden = !app.isAdmin;
}

async function handleUser(user) {
    const seq = ++userSeq;
    app.user = user;
    app.isAdmin = false;
    renderAuth();
    if (app.screen === 'menu') renderMenu();

    if (user && app.fb) {
        const admin = await app.fb.isAdmin(user.uid);
        if (seq !== userSeq) return;
        app.isAdmin = admin;
        renderAuth();
        if (app.screen === 'menu') renderMenu();
        submitDailyScore(getDateKey()); // score joué hors connexion ou dont l'envoi a échoué
        checkRemoteDaily();
    }
    refreshLeaderboards({ force: true });
}

async function login() {
    dom.btnTwitterLogin.disabled = true;
    try {
        const user = await app.fb.login();
        if (user) await handleUser(user);
    } catch (err) {
        if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
            console.error(err);
            toast(`Connexion impossible (${err?.code || 'erreur inconnue'}).`, { type: 'error' });
        }
    } finally {
        dom.btnTwitterLogin.disabled = false;
    }
}

async function logout() {
    try {
        await app.fb.logout();
        toast('Vous êtes déconnecté.');
    } catch (err) {
        console.error(err);
        toast('Déconnexion impossible.', { type: 'error' });
    }
}

/** Si un score existe déjà côté serveur (autre appareil), le défi du jour est verrouillé. */
async function checkRemoteDaily() {
    if (!app.fb || !app.user) return;
    const today = getDateKey();
    try {
        if (!(await app.fb.hasDailyScore(today, app.user.uid))) return;
        const local = storage.getDaily(today);
        if (local?.status === 'completed') storage.updateDaily(today, { synced: true });
        else storage.setDaily(today, { status: 'completed', remote: true });
        if (app.screen === 'menu') renderMenu();
    } catch (err) {
        console.warn('Vérification du score distant impossible :', err);
    }
}

/* -------------------------------------------------------------------------- */
/* Classements                                                                 */
/* -------------------------------------------------------------------------- */

function refreshLeaderboards({ force = false } = {}) {
    if (!app.fb) {
        renderLeaderboardMessage(dom.leaderboardContainer, 'Classement indisponible.');
        renderLeaderboardMessage(dom.weeklyLeaderboardContainer, 'Classement indisponible.');
        return Promise.resolve();
    }
    if (lb.inflight) {
        if (force) lb.pending = true;
        return lb.inflight;
    }
    if (!force && Date.now() - lb.loadedAt < LEADERBOARD_TTL_MS) return Promise.resolve();

    lb.inflight = Promise.allSettled([loadDailyLeaderboard(), loadWeeklyLeaderboard()]).finally(() => {
        lb.inflight = null;
        lb.loadedAt = Date.now();
        if (lb.pending) {
            lb.pending = false;
            refreshLeaderboards({ force: true });
        }
    });
    return lb.inflight;
}

const retry = () => refreshLeaderboards({ force: true });

async function loadDailyLeaderboard() {
    const container = dom.leaderboardContainer;
    renderLeaderboardLoading(container);
    try {
        const rows = await app.fb.fetchDailyLeaderboard(getDateKey());
        renderLeaderboard(container, {
            rows,
            caption: 'Classement du jour',
            emptyText: 'Soyez le premier à gagner !',
            rankIcon: '👑',
            currentUid: app.user?.uid,
            isAdmin: app.isAdmin,
            onDelete: (row) => deleteScore('daily', row),
            columns: [
                {
                    label: 'Essais',
                    numeric: true,
                    cell: (r) => (r.won ? String(r.attempts) : 'Perdu'),
                    className: (r) => (r.won ? 'score-won' : 'score-lost'),
                },
                {
                    label: 'Temps',
                    numeric: true,
                    cell: (r) => (r.won ? formatDuration(r.duration) : ''),
                    className: () => 'score-time',
                },
            ],
        });
    } catch (err) {
        console.error('Classement du jour :', err);
        renderLeaderboardMessage(container, 'Impossible de charger le classement.', { onRetry: retry });
    }
}

async function loadWeeklyLeaderboard() {
    const container = dom.weeklyLeaderboardContainer;
    renderLeaderboardLoading(container);
    try {
        const rows = await app.fb.fetchWeeklyLeaderboard(getWeekKey());
        renderLeaderboard(container, {
            rows,
            caption: 'Top Endurance de la semaine',
            emptyText: 'Aucune endurance cette semaine.',
            rankIcon: '🔥',
            currentUid: app.user?.uid,
            isAdmin: app.isAdmin,
            onDelete: (row) => deleteScore('weekly', row),
            columns: [
                {
                    label: 'Score',
                    numeric: true,
                    cell: (r) => String(Number(r.streak) || 0),
                    className: () => 'score-streak',
                },
                {
                    label: 'Essais moy.',
                    title: "Moyenne d'essais par Pokémon",
                    numeric: true,
                    cell: (r) => streakAverage(Number(r.totalAttempts), Number(r.streak))?.toFixed(1) ?? '–',
                },
                {
                    label: 'Temps',
                    numeric: true,
                    cell: (r) => formatDuration(r.duration) || '–',
                    className: () => 'score-time',
                },
            ],
        });
    } catch (err) {
        console.error('Classement hebdo :', err);
        renderLeaderboardMessage(container, 'Impossible de charger le classement.', { onRetry: retry });
    }
}

/* -------------------------------------------------------------------------- */
/* Administration (le contrôle réel est fait par firestore.rules)              */
/* -------------------------------------------------------------------------- */

async function deleteScore(kind, row) {
    if (!app.isAdmin) return;
    const ok = await confirmDialog(`Supprimer définitivement le score de ${sanitizeHandle(row.handle)} ?`, {
        confirmLabel: 'Supprimer',
        danger: true,
    });
    if (!ok) return;
    try {
        if (kind === 'daily') await app.fb.deleteDailyScore(getDateKey(), row.id);
        else await app.fb.deleteWeeklyScore(getWeekKey(), row.id);
        toast('Score supprimé.', { type: 'success' });
        refreshLeaderboards({ force: true });
    } catch (err) {
        console.error(err);
        toast(`Suppression refusée (${err?.code || err?.message}).`, { type: 'error' });
    }
}

function openAdmin() {
    if (!app.isAdmin || !app.user) return;
    dom.adminHandle.textContent = sanitizeHandle(app.user.displayName);
    dom.adminUid.textContent = app.user.uid;
    showScreen('admin');
    dom.adminPokeId.focus();
}

function onAdminTest(e) {
    e.preventDefault();
    const id = dom.adminPokeId.value.trim();
    if (!startTest(id)) toast(`Pokémon introuvable (ID ${id}).`, { type: 'error' });
}

async function onAdminReset(e) {
    e.preventDefault();
    const uid = dom.adminResetUid.value.trim();
    if (!uid || !app.isAdmin) return;
    const ok = await confirmDialog(
        'Supprimer le score du jour de ce joueur ? Il pourra rejouer après avoir rechargé la page.',
        { confirmLabel: 'Réinitialiser', danger: true },
    );
    if (!ok) return;
    const today = getDateKey();
    try {
        await app.fb.deleteDailyScore(today, uid);
        dom.adminResetUid.value = '';
        if (uid === app.user.uid) {
            storage.removeDaily(today);
            window.location.reload();
            return;
        }
        toast('Joueur réinitialisé.', { type: 'success' });
        refreshLeaderboards({ force: true });
    } catch (err) {
        console.error(err);
        toast(`Réinitialisation refusée (${err?.code || err?.message}).`, { type: 'error' });
    }
}

/* -------------------------------------------------------------------------- */
/* Démarrage                                                                   */
/* -------------------------------------------------------------------------- */

async function initFirebase() {
    const config = typeof firebaseConfig !== 'undefined' ? firebaseConfig : null;
    if (!config?.apiKey || config.apiKey === 'undefined') {
        renderAuth();
        refreshLeaderboards();
        return;
    }
    try {
        const { createFirebaseService } = await import('./firebase-service.js');
        app.fb = createFirebaseService(config);
    } catch (err) {
        console.error('Firebase indisponible, mode hors ligne :', err);
        app.fb = null;
        renderAuth();
        refreshLeaderboards();
        return;
    }
    renderAuth();
    app.fb.onUserChanged(handleUser);
    app.fb
        .completeRedirectLogin()
        .then((user) => user && handleUser(user))
        .catch((err) => {
            console.error(err);
            toast(`Connexion impossible (${err?.code || 'erreur inconnue'}).`, { type: 'error' });
        });
}

async function loadPokedex() {
    try {
        const res = await fetch(CSV_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { list, generations, issues } = parsePokedexCSV(await res.text());
        if (issues.length) console.warn('Pokédex : anomalies détectées', issues);
        if (list.length === 0) throw new Error('CSV vide ou invalide');
        app.pokedex = list;
        app.dictionary = new Set(list.map((p) => p.normalized));
        app.generations = generations;
        renderGenFilters();
        showMenu();
    } catch (err) {
        console.error('Chargement du Pokédex :', err);
        dom.statusArea.classList.add('is-error');
        dom.statusArea.replaceChildren(
            'Impossible de charger le Pokédex. Vérifiez votre connexion. ',
            h('button', {
                class: 'mini-btn',
                type: 'button',
                text: 'Réessayer',
                onClick: () => window.location.reload(),
            }),
        );
    }
}

function bindMenu() {
    dom.logoBtn.addEventListener('click', onLogoClick);
    dom.btnTwitterLogin.addEventListener('click', login);
    dom.btnLogout.addEventListener('click', logout);
    dom.btnDailyStart.addEventListener('click', startDaily);
    dom.btnStreakStart.addEventListener('click', startStreak);
    dom.btnRandomStart.addEventListener('click', launchRandom);
    dom.btnToggleGens.addEventListener('click', toggleAllGens);
    dom.btnAdminPanel.addEventListener('click', openAdmin);
    dom.btnAdminClose.addEventListener('click', showMenu);
    dom.adminTestForm.addEventListener('submit', onAdminTest);
    dom.adminResetForm.addEventListener('submit', onAdminReset);
}

function boot() {
    bindDom();
    setGameHooks({ onExit: showMenu, onScoreSaved: () => refreshLeaderboards({ force: true }) });
    initGame();
    bindMenu();
    showScreen('loading');
    initFirebase();
    loadPokedex();
}

boot();
