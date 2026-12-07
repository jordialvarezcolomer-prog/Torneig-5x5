// Ús: npm run qr -- https://el-teu-lloc.netlify.app
import QRCode from 'qrcode';
import { mkdirSync } from 'node:fs';

const url = process.argv[2];
if (!url || !/^https?:\/\//.test(url)) {
  console.error('Ús: npm run qr -- https://el-teu-lloc.netlify.app');
  process.exit(1);
}
mkdirSync('qr', { recursive: true });
await QRCode.toFile('qr/qr.png', url, { width: 1200, margin: 2, errorCorrectionLevel: 'M' });
await QRCode.toFile('qr/qr.svg', url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
console.log('Creats qr/qr.png i qr/qr.svg per a', url);
