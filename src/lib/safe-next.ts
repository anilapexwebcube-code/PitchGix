/** Only a path on this site: "/x", never "//host", "/\host", "https://host" or a path with spaces / backslashes. */
export const safeNext = (n: string) => (/^\/(?![/\\])[^\s\\]*$/.test(n) ? n : "/");
