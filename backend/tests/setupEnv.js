// backend/tests/setupEnv.js
// Ensures the app has everything config/env.js needs before any test file
// requires app.js, without touching a developer's real .env.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
process.env.GOOGLE_API_KEY = process.env.GOOGLE_API_KEY || 'test-key';
// Usage tracking and the daily AI allowance query the database on every AI
// route; most test files mock db.query call by call, so it is off by default
// and turned on only where tests/account.test.js needs it.
process.env.USAGE_TRACKING = 'off';
