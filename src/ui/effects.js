import { prefersReducedMotion } from './dom.js';

/**
 * Pluie décorative (emoji ou image). Désactivée si l'utilisateur préfère réduire les animations.
 */
export function rain({ text = null, imageSrc = null, origin = null, count = 50 } = {}) {
    if (prefersReducedMotion()) return;
    const rect = origin?.getBoundingClientRect();

    for (let i = 0; i < count; i++) {
        let el;
        if (imageSrc) {
            el = document.createElement('img');
            el.src = imageSrc;
            el.alt = '';
            el.className = 'falling-item falling-item--image';
        } else {
            el = document.createElement('div');
            el.textContent = text;
            el.className = 'falling-item';
            el.style.fontSize = `${Math.random() * 1.5 + 1}rem`;
        }
        el.setAttribute('aria-hidden', 'true');

        if (rect) {
            el.style.left = `${rect.left + rect.width / 2 + (Math.random() - 0.5) * rect.width}px`;
            el.style.top = `${rect.top + rect.height / 2}px`;
            el.style.setProperty('--fall-x', `${(Math.random() - 0.5) * 300}px`);
        } else {
            el.style.left = `${Math.random() * 100}vw`;
        }
        el.style.animationDuration = `${Math.random() * 2 + 2}s`;
        el.style.opacity = String(Math.random() * 0.7 + 0.3);

        document.body.appendChild(el);
        setTimeout(() => el.remove(), 4500);
    }
}
