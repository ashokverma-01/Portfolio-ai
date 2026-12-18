const path = require('node:path');
const dns = require('node:dns');
const dotenv = require('dotenv');

// Prefer the project-level .env. Keep compatibility with the existing server/.env.
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const dnsServers = (process.env.MONGO_DNS_SERVERS || '')
  .split(',')
  .map((server) => server.trim())
  .filter(Boolean);
if (dnsServers.length) dns.setServers(dnsServers);

module.exports = {};
