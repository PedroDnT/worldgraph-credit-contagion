import { defineConfig } from "@playwright/test"

const external = Boolean(process.env.WORLDGRAPH_TEST_URL)
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  reporter: "list",
  use: {
    baseURL: process.env.WORLDGRAPH_TEST_URL || "http://127.0.0.1:5193",
    viewport: { width: 1440, height: 900 },
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    screenshot: "only-on-failure",
  },
  webServer: external
    ? undefined
    : [
        {
          command:
            "cd apps/api && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8093 --no-access-log",
          env: {
            DATABASE_URL: "sqlite+aiosqlite:///:memory:",
            SUPABASE_URL: "",
            SUPABASE_SERVICE_ROLE_KEY: "",
            SILO_API_KEY: "",
          },
          url: "http://127.0.0.1:8093/api/health",
          timeout: 60000,
        },
        {
          command: "pnpm --filter @worldgraph/web exec vite --port 5193 --host 127.0.0.1",
          env: { API_PROXY: "http://127.0.0.1:8093" },
          url: "http://127.0.0.1:5193",
          timeout: 60000,
        },
      ],
})
