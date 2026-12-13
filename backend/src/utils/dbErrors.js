// Works out whether an error means "the database can't be reached" (503)
// as opposed to a bad query or a constraint problem (4xx/500).

const CONNECTION_CODES = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN']);

// 57P01 admin_shutdown, 57P03 cannot_connect_now (db starting up / shutting down)
const SHUTDOWN_STATES = new Set(['57P01', '57P03']);

// pg's pool throws these without a code when the socket drops or the pool is starved
const CONNECTION_MESSAGES = [
  'connection terminated',
  'timeout exceeded when trying to connect',
  'the database system is starting up',
  'the database system is shutting down',
];

export function isConnectionError(err) {
  if (!err) return false;

  const code = String(err.code ?? '');
  if (CONNECTION_CODES.has(code)) return true;
  if (SHUTDOWN_STATES.has(code)) return true;
  // SQLSTATE class 08 = connection exception (08000, 08003, 08006, ...)
  if (/^08[0-9A-Z]{3}$/.test(code)) return true;

  // Node wraps the failures for localhost (IPv4 + IPv6) in an AggregateError
  if (Array.isArray(err.errors) && err.errors.some(isConnectionError)) return true;

  const msg = String(err.message ?? '').toLowerCase();
  return CONNECTION_MESSAGES.some((m) => msg.includes(m));
}
