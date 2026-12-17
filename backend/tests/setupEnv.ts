process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef0123456789';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-0123456789abcdef012345678';
process.env.LLM_PROVIDER = 'none';
// Keep a developer's real backend/.env key out of tests (dotenv never overrides values set here).
process.env.GEMINI_API_KEY = '';
process.env.GOOGLE_CLIENT_ID = '';
// Each test file gets its own database on the test MongoDB instance.
const base = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
process.env.MONGODB_URI = `${base.replace(/\/$/, '')}/ai_platform_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
