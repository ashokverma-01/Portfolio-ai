require('../../../server/src/config/loadEnv');
const connectDB = require('../../../server/src/config/db');
const { createServiceApp, databaseHealth, attachErrorHandler, startService } = require('../../../server/src/middleware/service');
const app = createServiceApp();
app.get('/health', databaseHealth('portfolio'));
app.use('/chat', require('./routes/chat'));
app.use('/whatsapp', require('./routes/whatsapp'));
app.use('/projects', require('./routes/projects'));
app.use('/blogs', require('./routes/blogs'));
app.use('/stats', require('./routes/stats'));
app.use('/analytics', require('./routes/analytics'));
app.use('/', require('./routes/visitorPhotos'));
attachErrorHandler(app);
connectDB('portfolio').then(async () => {
  // Production disables Mongoose auto-indexing. Build the queue and reply indexes before listening.
  if (process.env.NODE_ENV === 'production') await require('./models/ChatTurn').createIndexes();
  startService(app, 'portfolio', 5001);
  require('./whatsapp').startListening();
  require('./alertDelivery').startRetries();
})
  .catch((e) => { console.error(`[portfolio] startup failed: ${e.message}`); process.exit(1); });
