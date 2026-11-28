// Registro de features. Cada módulo: { name, setup?, register(router, deps), managementSections?, start?, stop? }.
// A ordem importa: setup roda na ordem da lista e a primeira rota que casa vence.
import accounts from './accounts/index.js';
import events from './events/index.js';
import tickets from './tickets/index.js';
import partnerApi from './partner-api/index.js';
import checkin from './checkin/index.js';
import cancellation from './cancellation/index.js';
import dashboard from './dashboard/index.js';

export const features = [accounts, events, tickets, partnerApi, checkin, cancellation, dashboard];
