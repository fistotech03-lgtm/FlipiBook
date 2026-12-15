const dns = require('dns');
const mongoose = require('mongoose');
global.mongoose = mongoose;
const { createReconnectController } = require('../../../../shared/utils/mongoReconnect');

// Configure reliable public DNS servers for Atlas SRV resolution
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
      console.warn('[Customized Editor Service] Warning: MONGO_URI not defined, running without DB connection.');
      return;
    }

    const conn = await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 15,
      minPoolSize: 2,
      maxIdleTimeMS: 30000,
    });
    const dbTarget = conn.connection.name || conn.connection.host || 'connected';
    resetBackoff();
    console.log(`[Customized Editor Service] MongoDB Connected: ${dbTarget}`);
  } catch (error) {
    scheduleReconnect('error', error.message);
  } finally {
    isConnecting = false;
  }
};

const { scheduleReconnect, resetBackoff } = createReconnectController(
  'Customized Editor Service',
  mongoose,
  connectDB
);

mongoose.connection.on('disconnected', () => {
  scheduleReconnect('disconnected');
});

module.exports = connectDB;

