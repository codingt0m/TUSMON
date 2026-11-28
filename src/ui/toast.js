import { h } from './dom.js';

/**
 * Notification non bloquante.
 * @param {string} message
 * @param {{type?: 'info'|'success'|'error', duration?: number, action?: {label: string, onClick: Function}}} [options]
 */
export function toast(message, { type = 'info', duration = 4500, action } = {}) {
    const region = document.getElementById('toast-region');
    if (!region) return;

    const el = h('div', { class: `toast toast--${type}` }, h('span', { class: 'toast__text', text: message }));
    const dismiss = () => el.remove();

    if (action) {
        el.append(
            h('button', {
                class: 'toast__action',
                type: 'button',
                text: action.label,
                onClick: () => {
                    dismiss();
                    action.onClick();
                },
            }),
        );
    }
    el.append(
        h('button', { class: 'toast__close', type: 'button', 'aria-label': 'Fermer', text: '×', onClick: dismiss }),
    );

    region.append(el);
    setTimeout(dismiss, action ? duration * 2 : duration);
}
