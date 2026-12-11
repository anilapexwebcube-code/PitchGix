// Cookie names, shared by the proxy (edge) and the server. No server-only imports here.
// "__Host-" makes the browser refuse the cookie unless it is Secure, host-only and Path=/,
// so another subdomain or a plain-http page can never set or overwrite it.
const prod = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = prod ? "__Host-pgx_session" : "pgx_session";
/** Short-lived proof that the password was right, while the two-step code is asked. */
export const MFA_COOKIE = prod ? "__Host-pgx_mfa" : "pgx_mfa";
