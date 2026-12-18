const qr = require('qrcode-terminal');
const { linkAccount } = require('../services/portfolio/src/whatsapp');

console.log('Use WhatsApp > Linked devices > Link a device. Keep this QR private.');
linkAccount(code => qr.generate(code, { small: true }))
  .then(() => console.log('WhatsApp linked. New messages will trigger inbox alerts.'))
  .catch(error => {
    console.error('Link failed. Check the connection and linked devices, then run npm run whatsapp:link again.',
      error.output?.statusCode || error.code || error.name);
    process.exitCode = 1;
  });
