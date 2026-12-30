//require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);

const pool = require('./db/pool');
const { initDatabase } = require('./db/init');

// MVC Route Modules
const pageRoutes = require('./routes/pageRoutes');
const authRoutes = require('./routes/authRoutes');
const AuthController = require('./controllers/authController');
const settingsRoutes = require('./routes/settingsRoutes');
const materialRoutes = require('./routes/materialRoutes');
const machineRoutes = require('./routes/machineRoutes');
const clientRoutes = require('./routes/clientRoutes');
const quoteRoutes = require('./routes/quoteRoutes');
const publicQuoteRoutes = require('./routes/publicQuoteRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const teamRoutes = require('./routes/teamRoutes');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET environment variable must be set in production.');
}

if (isProduction) {
  app.set('trust proxy', 1);
}

// Configure EJS view engine (Views layer)
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
      },
    },
  })
);

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    name: 'laser_calc.sid',
    store: new pgSession({
      pool,
      tableName: 'user_sessions',
      createTableIfMissing: true,
    }),
    secret: process.env.SESSION_SECRET || 'dev-only-change-me-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);

// Defense-in-depth CSRF protection for state-changing API requests
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
app.use('/api', (req, res, next) => {
  if (!UNSAFE_METHODS.has(req.method)) return next();

  if (req.headers['sec-fetch-site'] === 'cross-site') {
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  }

  const origin = req.headers.origin || req.headers.referer;
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const expectedHost = process.env.APP_BASE_URL
        ? new URL(process.env.APP_BASE_URL).host
        : req.get('host');
      if (originHost && expectedHost && originHost !== expectedHost) {
        return res.status(403).json({ error: 'Cross-origin request blocked.' });
      }
    } catch (_err) {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }

  return next();
});

// Health endpoint
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    return res.status(500).json({ status: 'error', database: 'disconnected', message: err.message });
  }
});

// Public & Authenticated API routes
app.use('/api/auth', authRoutes);
app.post('/logout', AuthController.logout);
app.use('/api/public/quotes', publicQuoteRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/machines', machineRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/quotes', quoteRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/team', teamRoutes);

// Static assets (CSS, client JS)
app.use(express.static(path.join(__dirname, '..', 'public'), { index: false }));

// EJS Page Routes (must be mounted after static assets so CSS/JS resolve directly)
app.use('/', pageRoutes);

// 404 Handler
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  return res.status(404).render('pages/error', {
    title: 'Page Not Found · Laser Job Calculator',
    code: 404,
    message: 'The page you are looking for could not be found.',
    backHref: '/',
    backLabel: 'Back to App',
  });
});

// Global error handler
app.use((err, req, res, _next) => {
  console.error('Server error:', err);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload too large. Please use a smaller file.' });
  }
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ error: 'Internal server error.' });
  }
  return res.status(500).render('pages/error', {
    title: 'Server Error · Laser Job Calculator',
    code: 500,
    message: 'Internal server error.',
    backHref: '/',
    backLabel: 'Back to App',
  });
});

/**
 * Start WebSocket Server in Development Mode; used for live reloading
 */
function startWebSocketServer() {
  if (!String(process.env.NODE_ENV || '').includes('dev')) {
    return;
  }

  try {
    const { WebSocketServer } = require('ws');
    const wsPort = Number(PORT) + 1;
    const wsServer = new WebSocketServer({ port: wsPort });

    wsServer.on('listening', () => {
      console.log(`WebSocket server is running on port ${wsPort}`);
    });

    wsServer.on('error', (error) => {
      console.error('WebSocket server error:', error);
    });
  } catch (error) {
    console.error('Failed to start WebSocket server:', error);
  }
}

async function startServer() {
  if (!process.env.DATABASE_URL) {
    console.warn('Warning: DATABASE_URL is not set. Copy .env.example to .env and configure PostgreSQL.');
  } else {
    try {
      await initDatabase();
      console.log('PostgreSQL connected and schema verified.');
    } catch (err) {
      console.error('PostgreSQL startup warning:', err.message);
    }
  }
  startWebSocketServer();
  app.listen(PORT, () => {
    console.log(`Laser Cut Calculator (MVC + EJS) running at http://localhost:${PORT}`);
  });
}

//if (require.main === module) {
  startServer();
//}

module.exports = { app, startServer };
