import { test, expect } from '@playwright/test';

/**
 * Les tests tournent hors ligne : config.js est remplacé par un fichier vide,
 * donc Firebase n'est jamais contacté (aucune écriture en production).
 */
const pageErrors = new WeakMap();

test.beforeEach(async ({ page }) => {
    const errors = [];
    pageErrors.set(page, errors);
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/config.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.route('https://www.gstatic.com/**', (route) => route.abort());
    await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
    await page.goto('/');
    await expect(page.locator('#menu-screen')).toBeVisible();
});

test.afterEach(async ({ page }) => {
    expect(pageErrors.get(page), 'erreurs JavaScript dans la page').toEqual([]);
});

/** Nom normalisé du Pokémon du jour, calculé avec les modules de l'application. */
async function dailyAnswer(page) {
    return page.evaluate(async () => {
        const { parsePokedexCSV, getDailyPokemon } = await import('/src/pokedex.js');
        const { getDateKey } = await import('/src/dates.js');
        const csv = await (await fetch('/ressources/Poke DATA.csv')).text();
        return getDailyPokemon(parsePokedexCSV(csv).list, getDateKey()).normalized;
    });
}

/** Un Pokémon valide de même initiale, différent de la réponse. */
async function wrongGuess(page, answer) {
    return page.evaluate(async (answer) => {
        const { parsePokedexCSV } = await import('/src/pokedex.js');
        const csv = await (await fetch('/ressources/Poke DATA.csv')).text();
        return parsePokedexCSV(csv).list.find(
            (p) => p.normalized[0] === answer[0] && p.normalized !== answer && p.normalized.length <= answer.length,
        )?.normalized;
    }, answer);
}

async function typeWord(page, word) {
    // l'initiale est déjà remplie
    await page.keyboard.type(word.slice(1).toLowerCase());
    await page.keyboard.press('Enter');
}

test('mode hors ligne : le menu est utilisable et les classements le signalent', async ({ page }) => {
    await expect(page.locator('#btn-daily-start')).toBeEnabled();
    await expect(page.locator('#auth-offline')).toBeVisible();
    await expect(page.locator('#leaderboard-container')).toContainText('indisponible');
});

test('Entrée sur le menu ne lance aucune partie', async ({ page }) => {
    await page.keyboard.press('Enter');
    await page.keyboard.press('a');
    await expect(page.locator('#game-area')).toBeHidden();
});

test('défi du jour : victoire, verrouillage et partage', async ({ page }) => {
    const answer = await dailyAnswer(page);
    await page.click('#btn-daily-start');
    await expect(page.locator('#game-area')).toBeVisible();
    await typeWord(page, answer);
    await expect(page.locator('#message')).toContainText(/ONE SHOT|Bravo/);
    await expect(page.locator('#share-btn')).toBeVisible();
    await expect(page.locator('#keyboard-cont')).toBeHidden();

    await page.click('#menu-return-btn');
    await expect(page.locator('#btn-daily-start')).toBeDisabled();
    await page.reload();
    await expect(page.locator('#btn-daily-start')).toBeDisabled();
});

test('défi du jour : un essai faux est sauvegardé et restauré après rechargement', async ({ page }) => {
    const answer = await dailyAnswer(page);
    const guess = await wrongGuess(page, answer);
    test.skip(!guess, "pas d'autre Pokémon avec la même initiale");

    await page.click('#btn-daily-start');
    await typeWord(page, guess);
    await expect(page.locator('.board-row').first()).toHaveAttribute('aria-label', /Essai 1 :/);

    await page.reload();
    await expect(page.locator('#btn-daily-start')).toHaveText(/reprendre/i);
    await page.click('#btn-daily-start');
    await expect(page.locator('.board-row').first().locator('.tile').first()).toHaveText(guess[0]);
    await expect(page.locator('.board-row').first().locator('.tile.correct, .tile.present, .tile.absent')).toHaveCount(
        guess.length,
    );
});

test('saisie invalide : message d’erreur et aucune ligne consommée', async ({ page }) => {
    await page.click('#btn-daily-start');
    await page.keyboard.type('zzz');
    await page.keyboard.press('Enter');
    await expect(page.locator('#message')).toContainText("n'est pas dans le Pokédex");
    await page.keyboard.press('Backspace');
    await expect(page.locator('#message')).toBeEmpty();
});

test('abandon du défi du jour : confirmation requise', async ({ page }) => {
    await page.click('#btn-daily-start');
    await page.click('#giveup-btn');
    await expect(page.locator('#confirm-dialog')).toBeVisible();
    await page.click('#confirm-cancel');
    await expect(page.locator('#keyboard-cont')).toBeVisible();
    await page.click('#giveup-btn');
    await page.click('#confirm-ok');
    await expect(page.locator('#message')).toContainText("C'était");
});

test('endurance : progression conservée après retour menu + fermeture (bug B1)', async ({ page }) => {
    await page.click('#btn-streak-start');
    // premier essai pour rendre la partie sauvegardable, puis on lit la cible
    const target = await page.evaluate(async () => {
        const { parsePokedexCSV } = await import('/src/pokedex.js');
        return { list: parsePokedexCSV(await (await fetch('/ressources/Poke DATA.csv')).text()).list };
    });
    const firstLetter = await page.locator('.board-row').first().locator('.tile').first().textContent();
    const cols = await page.locator('.board-row').first().locator('.tile').count();
    const guess = target.list.find((p) => p.normalized[0] === firstLetter && p.normalized.length <= cols)?.normalized;
    await typeWord(page, guess);

    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tusmon_streak_state')));
    expect(saved).not.toBeNull();
    const answer = target.list.find((p) => p.id === String(saved.targetId)).normalized;
    if (saved.status !== 'round-won') {
        // attendre la fin de l'animation : la ligne 2 devient la ligne en cours
        await expect(page.locator('.board-row').nth(1)).toHaveAttribute('aria-label', /en cours/);
        await typeWord(page, answer);
    }
    await expect(page.locator('#next-streak-btn')).toBeVisible();

    await page.click('#next-streak-btn');
    await page.click('#menu-return-btn');
    // simule la fermeture de l'onglet depuis le menu
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.reload();
    await expect(page.locator('#btn-streak-start')).toHaveText(/reprendre.*\(1\)/i);
});

test('mode aléatoire : aucune génération cochée affiche une erreur non bloquante', async ({ page }) => {
    await page.click('#btn-toggle-gens');
    await page.click('#btn-random-start');
    await expect(page.locator('.toast--error')).toBeVisible();
    await page.click('#btn-toggle-gens');
    await page.click('#btn-random-start');
    await expect(page.locator('#mode-badge')).toHaveText(/aléatoire/i);
    await expect(page.locator('#hint-gen')).toBeVisible();
});

test('le plateau tient dans un écran mobile pour un nom de 12 lettres', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // lance un test admin indirectement : on force un Pokémon long via le mode aléatoire n'est pas déterministe,
    // on vérifie donc la règle CSS sur une grille de 12 colonnes.
    const width = await page.evaluate(() => {
        const board = document.getElementById('board');
        document.getElementById('game-area').hidden = false;
        board.style.setProperty('--cols', '12');
        const row = document.createElement('div');
        row.className = 'board-row';
        for (let i = 0; i < 12; i++) row.append(Object.assign(document.createElement('div'), { className: 'tile' }));
        board.replaceChildren(row);
        return row.getBoundingClientRect().width;
    });
    expect(width).toBeLessThanOrEqual(320 - 16);
});
