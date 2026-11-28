/**
 * Accès Firebase (Auth Twitter + Firestore). Chargé dynamiquement par main.js :
 * si le CDN ou la configuration manquent, le jeu reste jouable hors ligne.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
    getAuth,
    TwitterAuthProvider,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    getAdditionalUserInfo,
    onAuthStateChanged,
    signOut,
    updateProfile,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    deleteDoc,
    collection,
    query,
    orderBy,
    limit,
    getDocs,
    runTransaction,
    serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { sanitizeHandle, sanitizePhotoURL } from './sanitize.js';
import { MAX_DURATION_MS, MAX_GUESSES } from './constants.js';

const LEADERBOARD_SIZE = 20;

const toPlainUser = (u) => (u ? { uid: u.uid, displayName: u.displayName, photoURL: u.photoURL } : null);

const clampDuration = (ms) => Math.min(Math.max(0, Math.round(Number(ms) || 0)), MAX_DURATION_MS - 1);

function playerFields(user) {
    return { handle: sanitizeHandle(user.displayName), photoURL: sanitizePhotoURL(user.photoURL) };
}

export function createFirebaseService(config) {
    const app = initializeApp(config);
    const auth = getAuth(app);
    const db = getFirestore(app);

    const dailyRef = (dateKey, uid) => doc(db, 'daily_scores', dateKey, 'players', uid);
    const weeklyRef = (weekKey, uid) => doc(db, 'weekly_streaks', weekKey, 'players', uid);

    async function applyTwitterHandle(result) {
        const username = getAdditionalUserInfo(result)?.username;
        if (username) {
            const handle = `@${username}`;
            if (result.user.displayName !== handle) {
                try {
                    await updateProfile(result.user, { displayName: handle });
                } catch (err) {
                    console.warn('Mise à jour du pseudo impossible :', err);
                }
            }
        }
        return toPlainUser(result.user);
    }

    const docsToRows = (snapshot) => snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

    return {
        onUserChanged(callback) {
            return onAuthStateChanged(auth, (u) => callback(toPlainUser(u)));
        },

        /** Popup, avec repli sur la redirection si la popup est bloquée. Renvoie null en cas de redirection. */
        async login() {
            const provider = new TwitterAuthProvider();
            try {
                return await applyTwitterHandle(await signInWithPopup(auth, provider));
            } catch (err) {
                if (
                    err?.code === 'auth/popup-blocked' ||
                    err?.code === 'auth/operation-not-supported-in-this-environment'
                ) {
                    await signInWithRedirect(auth, provider);
                    return null;
                }
                throw err;
            }
        },

        async completeRedirectLogin() {
            const result = await getRedirectResult(auth);
            return result ? applyTwitterHandle(result) : null;
        },

        logout: () => signOut(auth),

        /** Admin = document admins/{uid} existant (créé à la main dans la console Firebase). */
        async isAdmin(uid) {
            try {
                return (await getDoc(doc(db, 'admins', uid))).exists();
            } catch {
                return false;
            }
        },

        async hasDailyScore(dateKey, uid) {
            return (await getDoc(dailyRef(dateKey, uid))).exists();
        },

        /** Crée le score du jour s'il n'existe pas. Renvoie 'created' ou 'exists'. */
        async saveDailyScore(dateKey, user, { won, attempts, duration }) {
            const ref = dailyRef(dateKey, user.uid);
            if ((await getDoc(ref)).exists()) return 'exists';
            await setDoc(ref, {
                ...playerFields(user),
                won: Boolean(won),
                attempts: Math.min(Math.max(1, Math.round(attempts)), MAX_GUESSES),
                duration: clampDuration(duration),
                timestamp: serverTimestamp(),
            });
            return 'created';
        },

        /** Enregistre l'endurance si c'est le meilleur score de la semaine. Renvoie true si écrit. */
        async saveWeeklyBest(weekKey, user, { streak, duration, totalAttempts }) {
            if (streak <= 0) return false;
            const ref = weeklyRef(weekKey, user.uid);
            return runTransaction(db, async (tx) => {
                const snap = await tx.get(ref);
                if (snap.exists() && streak <= (snap.data().streak || 0)) return false;
                tx.set(ref, {
                    ...playerFields(user),
                    streak,
                    duration: clampDuration(duration),
                    totalAttempts: Math.min(Math.max(streak, totalAttempts), streak * MAX_GUESSES),
                    timestamp: serverTimestamp(),
                });
                return true;
            });
        },

        async fetchDailyLeaderboard(dateKey) {
            const q = query(
                collection(db, 'daily_scores', dateKey, 'players'),
                orderBy('won', 'desc'),
                orderBy('attempts', 'asc'),
                orderBy('timestamp', 'asc'),
                limit(LEADERBOARD_SIZE),
            );
            return docsToRows(await getDocs(q));
        },

        async fetchWeeklyLeaderboard(weekKey) {
            const q = query(
                collection(db, 'weekly_streaks', weekKey, 'players'),
                orderBy('streak', 'desc'),
                orderBy('timestamp', 'asc'),
                limit(LEADERBOARD_SIZE),
            );
            return docsToRows(await getDocs(q));
        },

        deleteDailyScore: (dateKey, uid) => deleteDoc(dailyRef(dateKey, uid)),
        deleteWeeklyScore: (weekKey, uid) => deleteDoc(weeklyRef(weekKey, uid)),
    };
}
