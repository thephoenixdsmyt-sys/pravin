import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/e2e',
 use:{baseURL:process.env.RESCRAP_TEST_URL||'http://127.0.0.1:4173',trace:'retain-on-failure'},
 projects:[{name:'desktop',use:devices['Desktop Chrome']},{name:'mobile',use:devices['Pixel 7']}],
 webServer:process.env.RESCRAP_TEST_URL?undefined:{command:'npm run dev -- --host 127.0.0.1 --port 4173',url:'http://127.0.0.1:4173',reuseExistingServer:true}
});
