process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';
process.env.STORAGE_LOCAL_DIR = process.env.STORAGE_LOCAL_DIR || 'storage/tmp/test-uploads';
process.env.DEMO_MAX_ACTIVE_SESSIONS = process.env.DEMO_MAX_ACTIVE_SESSIONS || '20';
process.env.DEMO_MAX_CREATIONS = process.env.DEMO_MAX_CREATIONS || '5';
process.env.DEMO_MAX_UPLOADS = process.env.DEMO_MAX_UPLOADS || '2';
