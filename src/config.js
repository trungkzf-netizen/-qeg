const crypto = require('crypto');
const path = require('path');
const DataManager = require('./managers/DataManager');

const settings = DataManager.read('settings.json') || {};

// Generate persistent secrets if not configured
if (!settings.jwtSecret) {
    settings.jwtSecret = crypto.randomBytes(64).toString('hex');
    DataManager.write('settings.json', settings);
}

module.exports = {
    PORT: process.env.PORT || 8880,
    JWT_SECRET: settings.jwtSecret,
    DB_DIR: path.join(__dirname, '..', 'database'),
    LOGS_DIR: path.join(__dirname, '..', 'logs'),
    PUBLIC_DIR: path.join(__dirname, '..', 'public'),
    settings
};
