import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: 'tests/e2e',
    fullyParallel: true,
    retries: 0,
    reporter: 'list',
    use: {
        baseURL: `http://localhost:${PORT}`,
        timezoneId: 'Europe/Paris',
        locale: 'fr-FR',
        trace: 'retain-on-failure',
        // PW_CHANNEL=chrome pour utiliser le Chrome installé au lieu du Chromium de Playwright
        channel: process.env.PW_CHANNEL || undefined,
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile', use: { ...devices['Pixel 7'] } },
    ],
    webServer: {
        command: `node scripts/serve.mjs ${PORT}`,
        port: PORT,
        reuseExistingServer: true,
    },
});
