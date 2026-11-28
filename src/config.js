// Configuração central. Nenhum valor aqui é segredo de pagamento: o gateway padrão é simulado.
export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? 3000),
    databasePath: env.DATABASE_PATH ?? './data/catraca.db',
    partnerApiKey: env.PARTNER_API_KEY ?? 'catraca-partner-dev-key',
    gatewayDelayScale: Number(env.GATEWAY_DELAY_SCALE ?? 1),
  };
}
