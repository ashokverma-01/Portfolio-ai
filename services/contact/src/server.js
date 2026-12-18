require('../../../server/src/config/loadEnv');
const connectDB = require('../../../server/src/config/db');
const { createServiceApp, databaseHealth, attachErrorHandler, startService } = require('../../../server/src/middleware/service');
const app = createServiceApp();
app.get('/health', databaseHealth('contact'));
app.use('/contact', require('./routes/contact'));
attachErrorHandler(app);
connectDB('contact').then(() => startService(app, 'contact', 5002))
  .catch((e) => { console.error(`[contact] startup failed: ${e.message}`); process.exit(1); });
