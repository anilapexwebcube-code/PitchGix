// Cookie names, shared by the proxy (edge) and the server. No server-only imports here.
// "__Host-" makes the browser refuse the cookie unless it is Secure, host-only and Path=/,
// so another subdomain or a plain-http page can never set or overwrite it.
const prod = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = prod ? "__Host-pgx_session" : "pgx_session";
/** Short-lived proof that the password was right, while the two-step code is asked. */
export const MFA_COOKIE = prod ? "__Host-pgx_mfa" : "pgx_mfa";
/**
 * Options that remove either cookie. A plain `cookies().delete()` sends no "Secure", and browsers ignore
 * any change to a "__Host-" cookie without it: the cookie would stay and the visitor would still look signed in.
 */
export const CLEAR_COOKIE = { httpOnly: true, sameSite: "lax", secure: prod, path: "/", maxAge: 0 } as const;
/** Request header in which the proxy passes the path to the server ("/campaigns?x=1"). */
export const PATH_HEADER = "x-pgx-path";
