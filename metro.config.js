const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Permite importar o WASM do sql.js (SQLite no navegador)
config.resolver.assetExts.push('wasm');

module.exports = config;
