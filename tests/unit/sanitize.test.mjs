import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeHandle, sanitizePhotoURL, twitterProfileUrl } from '../../src/sanitize.js';

test('sanitizeHandle : rejette tout ce qui n’est pas un handle Twitter', () => {
    assert.equal(sanitizeHandle('@suedlemot'), '@suedlemot');
    assert.equal(sanitizeHandle('<img src=x onerror=alert(1)>'), 'Joueur');
    assert.equal(sanitizeHandle('@a"><script>'), 'Joueur');
    assert.equal(sanitizeHandle('Jean Dupont'), 'Joueur');
    assert.equal(sanitizeHandle(null), 'Joueur');
});

test('sanitizePhotoURL : uniquement twimg en https, sans caractère dangereux', () => {
    const ok = 'https://pbs.twimg.com/profile_images/123/abc_normal.jpg';
    assert.equal(sanitizePhotoURL(ok), ok);
    assert.equal(
        sanitizePhotoURL('http://pbs.twimg.com/profile_images/1/a.jpg'),
        'https://pbs.twimg.com/profile_images/1/a.jpg',
    );
    assert.equal(sanitizePhotoURL('javascript:alert(1)'), null);
    assert.equal(sanitizePhotoURL('https://evil.com/x.jpg'), null);
    assert.equal(sanitizePhotoURL('https://pbs.twimg.com/a.jpg" onerror="alert(1)'), null);
    assert.equal(sanitizePhotoURL('https://pbs.twimg.com.evil.com/a.jpg'), null);
});

test('twitterProfileUrl', () => {
    assert.equal(twitterProfileUrl('@abc_1'), 'https://twitter.com/abc_1');
    assert.equal(twitterProfileUrl('Joueur'), null);
});
