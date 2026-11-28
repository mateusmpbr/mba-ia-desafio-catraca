// Registro de features. Cada módulo: { name, register(router, deps), managementSections? }.
// A ordem importa: a primeira rota que casa vence.
import accounts from './accounts/index.js';
import shell from './shell/index.js';

export const features = [accounts, shell];
