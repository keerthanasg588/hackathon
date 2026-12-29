const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri || uri.includes('USERNAME:PASSWORD')) {
    console.warn(
      '[DB] MONGODB_URI is not configured yet. Copy backend/.env.example to backend/.env and add your MongoDB Atlas URI.'
    );
    return { connected: false, status: 'NOT_CONFIGURED' };
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log('[DB] Connected to MongoDB Atlas successfully.');
    return { connected: true, status: 'CONNECTED' };
  } catch (error) {
    console.error('[DB] MongoDB Atlas connection failed:', error.message);
    return { connected: false, status: 'CONNECTION_ERROR', error: error.message };
  }
}

function getDBStatus() {
  const stateMap = {
    0: 'DISCONNECTED',
    1: 'CONNECTED',
    2: 'CONNECTING',
    3: 'DISCONNECTING',
  };
  return stateMap[mongoose.connection.readyState] || 'UNKNOWN';
}

module.exports = { connectDB, getDBStatus };
