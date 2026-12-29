require('dotenv').config();

const os = require('os');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const { connectDB, getDBStatus } = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const apiRoutes = require('./routes/apiRoutes');
const whatsappRoutes = require('./routes/whatsappRoutes');

const app = express();

// CORS configuration
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim());

function getLocalInterfaceIps() {
  const ips = new Set(['localhost', '127.0.0.1']);
  const nets = os.networkInterfaces();
  for (const addrs of Object.values(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && addr.address) {
        ips.add(addr.address);
      }
    }
  }
  return ips;
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    const localIps = getLocalInterfaceIps();
    if (localIps.has(parsed.hostname)) return true;
  } catch {}
  // Allow private RFC1918 LAN IPv4 addresses so mobile phones on the same Wi-Fi can scan & verify QRs
  return /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/i.test(
    origin
  );
}

app.use(
  cors({
    origin: function (origin, callback) {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS policy'));
    },
    credentials: true,
  })
);

// Capture raw bytes so Meta WhatsApp Cloud API X-Hub-Signature-256 verification uses exact body bytes
app.use(
  express.json({
    limit: '5mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Static serving for uploaded documents/photos/evidence
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check endpoint
app.get('/api/health', (req, res) => {
  const mapsConfigured = Boolean(
    process.env.GOOGLE_MAPS_API_KEY &&
      process.env.GOOGLE_MAPS_API_KEY.trim() !== '' &&
      process.env.GOOGLE_MAPS_API_KEY !== 'your_google_maps_api_key'
  );

  res.status(200).json({
    ok: true,
    service: 'Auto_Booking API',
    database: getDBStatus(),
    mapMode: mapsConfigured ? 'GOOGLE_MAPS' : 'DEMO_MAP_MODE',
    timestamp: new Date().toISOString(),
  });
});

// Mount REST routes
app.use('/api/auth', authRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api', apiRoutes);

// Root route
app.get('/', (req, res) => {
  res.json({
    message: 'Auto_Booking REST API is running.',
    health: '/api/health',
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    ok: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('[API Error]', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ ok: false, message: 'Uploaded file exceeds the 5 MB limit.' });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ ok: false, message: `Invalid identifier format for ${err.path || 'resource'}.` });
  }
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => e.message).join(' ');
    return res.status(400).json({ ok: false, message: details || 'Validation failed.' });
  }
  if (err.code === 11000) {
    return res.status(409).json({ ok: false, message: 'A record with this unique value already exists.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, message: 'Invalid JSON request body.' });
  }
  const status = err.statusCode || 500;
  return res.status(status).json({
    ok: false,
    message: err.message || 'Internal server error',
  });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`[API] Server listening on http://localhost:${PORT}`);
    console.log(`[API] Health check: http://localhost:${PORT}/api/health`);
  });
}

startServer();
