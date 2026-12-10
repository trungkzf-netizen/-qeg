const express = require('express');
const fileUpload = require('express-fileupload');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');

// Initialize config (generates JWT secret if needed)
const { PORT, PUBLIC_DIR, LOGS_DIR } = require('./config');

// Ensure logs directory exists
if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });

// Initialize managers
const AuthManager = require('./managers/AuthManager');
const AttackManager = require('./managers/AttackManager');
AuthManager.migrateKeys();

// Initialize state
const state = require('./state');
const DataManager = require('./managers/DataManager');

// Restore running attacks from logs
try {
    const logs = DataManager.read('logs.json') || [];
    const now = Date.now();
    logs.forEach(l => {
        if (l.status === 'running') {
            const startTime = new Date(l.timestamp).getTime();
            const elapsed = Math.floor((now - startTime) / 1000);
            const remaining = (l.time || 0) - elapsed;
            if (remaining > 0) {
                state.addAttack({ ...l, timeLeft: remaining });
            } else {
                l.status = 'expired';
            }
        }
    });
    DataManager.write('logs.json', logs);
} catch (e) { console.error("Failed to initialize state:", e); }

// Create Express app
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Middleware
const securityHeaders = require('./middleware/security');
const { limiter } = require('./middleware/rateLimiter');
const { sendResponse } = require('./middleware/auth');

app.use(bodyParser.json());
app.use(fileUpload());
app.use(express.static(PUBLIC_DIR));
app.use(securityHeaders);
app.use('/api/', limiter);

// Routes
const publicRoutes = require('./routes/public');
const authRoutes = require('./routes/auth');
const attackRoutes = require('./routes/attack');
const adminRoutes = require('./routes/admin');
const userRoutes = require('./routes/user');

app.use('/', publicRoutes);
app.use('/api', authRoutes);
app.use('/api/attack', attackRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);

// Direct route for dashboard — must be /api/attacks/active (not under /api/user)
const { authenticateToken: authToken } = require('./middleware/auth');
const appState = require('./state');
app.get('/api/attacks/active', authToken, (req, res) => {
    const userAttacks = appState.get().Attacks.filter(a => a.user === req.user.username);
    res.json(userAttacks);
});

// 404 Handler
app.use((req, res) => {
    if (req.accepts('html')) {
        return res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
    }
    sendResponse(res, 404, { message: "Endpoint not found" });
});

// Start workers
const attackTimer = require('./workers/attackTimer');
attackTimer.start();
const serverReconciler = require('./workers/serverReconciler');
serverReconciler.start();

// Graceful Shutdown
let isShuttingDown = false;

// Start server monitor
AttackManager.monitorServers();

// --- GLOBAL STABILITY GUARDS ---
process.on('uncaughtException', (err) => {
    console.error('CRITICAL UNCAUGHT EXCEPTION:', err);
    fs.appendFileSync(path.join(LOGS_DIR, 'error.log'), `[${new Date().toISOString()}] UNCAUGHT EXCEPTION: ${err.stack}\n`);
});
process.on('unhandledRejection', (reason) => {
    console.error('UNHANDLED REJECTION:', reason);
    fs.appendFileSync(path.join(LOGS_DIR, 'error.log'), `[${new Date().toISOString()}] UNHANDLED REJECTION: ${reason}\n`);
});

// Graceful shutdown
function shutdown() {
    console.log('[Shutdown] Graceful stop...');
    attackTimer.stop();
    serverReconciler.stop();
    process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Start listening
app.listen(PORT, () => {
    console.log(`[G-STRESSER] Server running on port ${PORT}`);
});

