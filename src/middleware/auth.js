const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config');
const AuthManager = require('../managers/AuthManager');

const sendResponse = (res, status, data) => {
    res.status(status).json({ success: status < 400, ...data, timestamp: new Date().toISOString() });
};

const authenticateToken = (req, res, next) => {
    // 1. Check API Key
    const apiKey = (req.query.key || '').trim();
    if (apiKey) {
        const DataManager = require('../managers/DataManager');
        const users = DataManager.read('users.json');
        const user = users.find(u => u.apiKey === apiKey);
        if (user) {
            req.user = user;
            req.isApi = true;
            return next();
        }
        return sendResponse(res, 401, { message: 'Invalid API Key' });
    }

    // 2. JWT Auth
    const authHeader = req.headers['authorization'];
    const token = (authHeader && authHeader.startsWith('Bearer ')) ? authHeader.split(' ')[1] : null;

    if (token) {
        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            const dbUser = AuthManager.getUser(decoded.username);
            if (dbUser) {
                req.user = dbUser;
                return next();
            }
        } catch (e) { }
    }

    // 3. Guest Free Access Fallback (no login required)
    req.user = {
        username: 'Guest',
        plan: 'Free',
        slots: 2,
        concurrents: 2,
        expiration: 'Lifetime',
        apiKey: 'guest-free',
        telegramId: ''
    };
    return next();
};

module.exports = { authenticateToken, sendResponse };
