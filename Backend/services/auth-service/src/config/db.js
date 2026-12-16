const dns = require('dns');
const path = require('path');
const mongoose = require('mongoose');
global.mongoose = mongoose;
const { createReconnectController } = require('../../../../shared/utils/mongoReconnect');

let rootMongoose = null;
try {
  rootMongoose = require(path.resolve(__dirname, '../../../../node_modules/mongoose'));
} catch (_) {}

// Configure reliable DNS servers for Atlas SRV resolution
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (_) {}

let isConnecting = false;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1 || isConnecting) {
    return mongoose.connection;
  }

  try {
    isConnecting = true;
    const mongoURI = process.env.MONGO_URI;
    if (!mongoURI) {
      console.warn('[Auth Service] Warning: MONGO_URI is not defined in environment variables.');
      return null;
    }

    const conn = await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 15,
      minPoolSize: 2,
      maxIdleTimeMS: 30000,
    });
    const dbTarget = conn.connection.name || conn.connection.host || 'connected';
    resetBackoff();
    console.log(`[Auth Service] MongoDB Connected: ${dbTarget}`);

    // If root Mongoose instance exists and differs from local instance, connect it too
    if (rootMongoose && rootMongoose !== mongoose && rootMongoose.connection.readyState !== 1) {
      try {
        await rootMongoose.connect(mongoURI, {
          serverSelectionTimeoutMS: 10000,
          socketTimeoutMS: 45000,
          maxPoolSize: 5,
          minPoolSize: 1,
          maxIdleTimeMS: 30000,
        });
      } catch (rootErr) {
        console.warn('[Auth Service] Root Mongoose connection warning:', rootErr.message);
      }
    }

    return conn;
  } catch (error) {
    scheduleReconnect('error', error.message);
    return null;
  } finally {
    isConnecting = false;
  }
};

const { scheduleReconnect, resetBackoff } = createReconnectController(
  'Auth Service',
  mongoose,
  connectDB
);

mongoose.connection.on('disconnected', () => {
  scheduleReconnect('disconnected');
});

module.exports = connectDB;

