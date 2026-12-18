const mongoose = require('mongoose');

async function connectDB(serviceName) {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri || uri.includes('<username>') || uri.includes('<password>')) {
    throw new Error('MongoDB URI is missing. Set MONGO_URI or MONGODB_URI in the project .env file.');
  }
  const dbSuffix = `_${serviceName.replace(/[^a-z0-9]+/gi, '_')}`;
  const configuredName = process.env.MONGO_DB_NAME || 'portfolio';
  await mongoose.connect(uri, {
    dbName: `${configuredName}${dbSuffix}`,
    serverSelectionTimeoutMS: 8000,
    autoIndex: process.env.NODE_ENV !== 'production'
  });
  console.log(`[${serviceName}] MongoDB connected`);
}

module.exports = connectDB;
