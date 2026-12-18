// Read-only deployment checks. Report setting names only, never secret values.
require('../server/src/config/loadEnv');
const fs = require('node:fs');
const path = require('node:path');
const { homedir } = require('node:os');
const env = process.env;
function check(name, value) {
  console.log(value ? 'PASS' : 'CHECK', name);
  if (!value) process.exitCode = 1;
}

check('Node 24 or later for the WhatsApp session store', Number(process.versions.node.split('.')[0]) >= 24);
check('NODE_ENV=production', env.NODE_ENV === 'production');
check('CLIENT_URL contains only HTTPS origins', !!env.CLIENT_URL && env.CLIENT_URL.split(',').every(value => {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && url.origin === value.trim();
  } catch { return false; }
}));
check('ADMIN_API_KEY has at least 32 characters and is not the sample', (env.ADMIN_API_KEY?.trim().length || 0) >= 32 &&
  env.ADMIN_API_KEY !== 'replace_with_a_long_random_value');
const uri = env.MONGO_URI || env.MONGODB_URI || '';
check('MongoDB URI configured', /^mongodb(?:\+srv)?:\/\//.test(uri) && !/[<>]/.test(uri));
check('Cloudinary settings present', !!require('../services/media/src/cloudinary')());
check('WhatsApp destination format', !env.WHATSAPP_TO || /^\+?[1-9]\d{7,14}$/.test(env.WHATSAPP_TO.trim()));
check('WhatsApp session file present', fs.existsSync(path.join(homedir(), '.av-portfolio', 'whatsapp', 'session.db')));
check('Frontend built', fs.existsSync(path.resolve(__dirname, '../frontend/dist/index.html')));
