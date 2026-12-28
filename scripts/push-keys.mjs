// Makes the secret PUSH_KEYS of a server that sends notifications (src/worker/push.ts): a VAPID key pair, which browsers
// subscribe with, and the key that seals passes (src/core/webpush.ts). Straight into where it is to be kept:
//   node scripts/push-keys.mjs | gh secret set PUSH_KEYS
// Nothing is shown on a terminal but with --print, for a .dev.vars of one's own (.dev.vars.example).
import { generateKeyPairSync, randomBytes } from 'node:crypto';

if (process.stdout.isTTY && !process.argv.includes('--print')) {
  console.error('This would print a secret. Pipe it: node scripts/push-keys.mjs | gh secret set PUSH_KEYS (or --print)');
  process.exit(1);
}
const { x, y, d } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
process.stdout.write(JSON.stringify({ vapid: { x, y, d }, pass: randomBytes(32).toString('base64url') }));
