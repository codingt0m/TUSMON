import { h } from './dom.js';
import { sanitizeHandle, sanitizePhotoURL, twitterProfileUrl } from '../sanitize.js';

export function renderLeaderboardLoading(container, rows = 4) {
    container.setAttribute('aria-busy', 'true');
    if (container.querySelector('table')) return; // on garde l'ancien contenu pendant un rafraîchissement
    container.replaceChildren(
        h(
            'div',
            { class: 'lb-skeleton', 'aria-hidden': 'true' },
            Array.from({ length: rows }, () => h('div', { class: 'lb-skeleton__row' })),
        ),
        h('span', { class: 'visually-hidden', text: 'Chargement du classement…' }),
    );
}

export function renderLeaderboardMessage(container, text, { onRetry } = {}) {
    container.removeAttribute('aria-busy');
    container.replaceChildren(
        h(
            'div',
            { class: 'lb-message' },
            h('p', { text }),
            onRetry && h('button', { class: 'mini-btn', type: 'button', text: 'Réessayer', onClick: onRetry }),
        ),
    );
}

function playerCell(row, rank, rankIcon) {
    const handle = sanitizeHandle(row.handle);
    const photo = sanitizePhotoURL(row.photoURL);
    const profile = twitterProfileUrl(handle);
    const avatar = photo
        ? h('img', {
              class: 'avatar',
              src: photo,
              alt: '',
              width: 22,
              height: 22,
              loading: 'lazy',
              referrerpolicy: 'no-referrer',
          })
        : h('span', { class: 'avatar avatar--empty', 'aria-hidden': 'true' });
    const name = profile
        ? h('a', { href: profile, target: '_blank', rel: 'noopener noreferrer', text: handle })
        : h('span', { text: handle });

    return h(
        'div',
        { class: 'user-cell' },
        h(
            'span',
            { class: 'avatar-wrapper' },
            avatar,
            rank === 1 && h('span', { class: 'rank-icon', 'aria-hidden': 'true', text: rankIcon }),
        ),
        name,
    );
}

/**
 * @param {HTMLElement} container
 * @param {{rows: Array, columns: Array<{label:string, title?:string, numeric?:boolean, cell:(row)=>string|Node, className?:(row)=>string}>,
 *          currentUid?: string|null, isAdmin?: boolean, onDelete?: (row)=>void, emptyText: string, rankIcon: string, caption: string}} opts
 */
export function renderLeaderboard(
    container,
    { rows, columns, currentUid, isAdmin, onDelete, emptyText, rankIcon, caption },
) {
    container.removeAttribute('aria-busy');
    if (rows.length === 0) {
        container.replaceChildren(h('p', { class: 'lb-empty', text: emptyText }));
        return;
    }

    const head = h(
        'tr',
        {},
        h('th', { scope: 'col', class: 'col-rank', text: '#' }),
        h('th', { scope: 'col', text: 'Joueur' }),
        columns.map((c) => h('th', { scope: 'col', class: c.numeric ? 'num' : null, title: c.title, text: c.label })),
        isAdmin && h('th', { scope: 'col' }, h('span', { class: 'visually-hidden', text: 'Actions' })),
    );

    const body = rows.map((row, i) => {
        const rank = i + 1;
        const handle = sanitizeHandle(row.handle);
        return h(
            'tr',
            { class: currentUid && row.id === currentUid ? 'is-me' : null },
            h('td', { class: 'col-rank', text: String(rank) }),
            h('td', {}, playerCell(row, rank, rankIcon)),
            columns.map((c) => {
                const content = c.cell(row);
                return h(
                    'td',
                    { class: [c.numeric ? 'num' : '', c.className?.(row) || ''].join(' ').trim() || null },
                    content,
                );
            }),
            isAdmin &&
                h(
                    'td',
                    { class: 'col-action' },
                    h('button', {
                        class: 'btn-delete-score',
                        type: 'button',
                        title: `Supprimer (UID : ${row.id})`,
                        'aria-label': `Supprimer le score de ${handle}`,
                        text: '✕',
                        onClick: () => onDelete(row),
                    }),
                ),
        );
    });

    container.replaceChildren(
        h(
            'table',
            {},
            h('caption', { class: 'visually-hidden', text: caption }),
            h('thead', {}, head),
            h('tbody', {}, body),
        ),
    );
}
