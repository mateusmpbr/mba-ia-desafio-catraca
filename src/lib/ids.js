import { randomBytes, randomInt } from 'node:crypto';

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
// Código de check-in: sem caracteres ambíguos (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomString(alphabet, length) {
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

export const newId = (prefix) => `${prefix}_${randomString(ID_ALPHABET, 12)}`;
export const newTicketCode = () => randomString(CODE_ALPHABET, 8);
export const newToken = () => randomBytes(32).toString('base64url');
