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
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (isConnecting) return;

  try {
    isConnecting = true;
    const mongoURI = process.env.MONGO_URI;
    if (!mongoURI) {
      console.warn('[Admin User Service] Warning: MONGO_URI not defined, running without DB connection.');
      isConnecting = false;
      return;
    }

    const conn = await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      maxPoolSize: 10,
      // Opening a connection to the remote cluster takes ~10x longer than a query: keep a few ready
      minPoolSize: 4,
      maxIdleTimeMS: 600000
    });
    isConnecting = false;
    resetBackoff();
    console.log(`[Admin User Service] MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    isConnecting = false;
    scheduleReconnect('error', error.message);
  }
};

const { scheduleReconnect, resetBackoff } = createReconnectController(
  'Admin Service',
  mongoose,
  connectDB
);

mongoose.connection.on('disconnected', () => {
  isConnecting = false;
  scheduleReconnect('disconnected');
});

module.exports = connectDB;
