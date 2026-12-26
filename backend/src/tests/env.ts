// Populate dummy test env before dynamically importing modules that transitively load config/env.ts
process.env.NODE_ENV ??= 'test';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/careeros-test';
process.env.JWT_SECRET ??= 'test-jwt-secret-placeholder-32-chars-min';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-placeholder-32-chars';
process.env.GEMINI_API_KEY ??= 'test-gemini-placeholder';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test-cloud';
process.env.CLOUDINARY_API_KEY ??= 'test-key';
process.env.CLOUDINARY_API_SECRET ??= 'test-secret';
