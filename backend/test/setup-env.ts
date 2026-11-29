// قاعدة بيانات منفصلة للاختبارات - بيتم مسحها قبل كل تشغيل
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/maintenance_test?schema=public';
process.env.JWT_SECRET = 'test-secret';
process.env.UPLOAD_DIR = '/tmp/maintenance-test-uploads';
process.env.FIREBASE_SERVICE_ACCOUNT_PATH = '';
