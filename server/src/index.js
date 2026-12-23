require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const { bootstrapAdminFromEnv, purgeExpiredSessions, DB_PATH } = require('./db');
const { attachCsrfToken, loadSession } = require('./middleware');
const authRoutes = require('./routes/auth');
const adminActivationRoutes = require('./routes/admin-activation');
const itemRoutes = require('./routes/items');
const claimRoutes = require('./routes/claims');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());
app.use(attachCsrfToken);
app.use(loadSession);

// API routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'CampFound CD01 API' });
});
app.use('/api/auth', authRoutes);
app.use('/api/admin-activation', adminActivationRoutes);
app.use('/api', itemRoutes);
app.use('/api', claimRoutes);
app.use('/api/admin', adminRoutes);

// Serve built React frontend in production / single-port mode
const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

async function start() {
  purgeExpiredSessions();
  setInterval(purgeExpiredSessions, 1000 * 60 * 30).unref();
  await bootstrapAdminFromEnv();

  app.listen(PORT, () => {
    console.log(`CampFound CD01 API listening on http://localhost:${PORT}`);
    console.log(`SQLite database: ${DB_PATH}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
