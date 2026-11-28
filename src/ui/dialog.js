/**
 * Confirmation accessible via <dialog> (focus piégé, Échap pour annuler).
 * @returns {Promise<boolean>}
 */
export function confirmDialog(message, { confirmLabel = 'Confirmer', cancelLabel = 'Annuler', danger = false } = {}) {
    const dialog = document.getElementById('confirm-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') return Promise.resolve(window.confirm(message));

    dialog.querySelector('#confirm-message').textContent = message;
    const ok = dialog.querySelector('#confirm-ok');
    ok.textContent = confirmLabel;
    ok.classList.toggle('btn-danger', danger);
    ok.classList.toggle('btn-primary', !danger);
    dialog.querySelector('#confirm-cancel').textContent = cancelLabel;

    return new Promise((resolve) => {
        dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
        dialog.returnValue = '';
        dialog.showModal();
        dialog.querySelector('#confirm-cancel').focus();
    });
}
