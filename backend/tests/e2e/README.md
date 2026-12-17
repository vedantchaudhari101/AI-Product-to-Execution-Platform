Test-only helpers for the browser walkthrough in `/e2e`.

`server-with-test-provider.ts` starts the real API (real MongoDB, auth, validation, persistence)
but swaps the LLM for a scripted provider: generation returns the FoodDash demo PRD (`demoPrd.ts`) after 3 seconds, and refinement
requests return a small, deterministic change after 1.5 seconds (applying answers, adding a refund module, or editing the vision).
It exists so the full UI workflow can be exercised without an LLM API key. It is never imported by
the application and is not part of `npm run dev` or `npm start`.

    MONGODB_URI=mongodb://127.0.0.1:27017/ai_platform_e2e \
    JWT_ACCESS_SECRET=<32+ chars> JWT_REFRESH_SECRET=<32+ chars> \
    UPLOAD_DIR=/tmp/e2e-uploads npx tsx tests/e2e/server-with-test-provider.ts
