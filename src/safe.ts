// Everything a remote server sends, and every error message, goes through here
// before it reaches a terminal or a report.

/** Strips control characters (terminal escape injection) and caps the length. */
export function clean(value: unknown, max = 300): string {
  const text = String(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** protocol://host:port/path, without userinfo, query or fragment. */
export function safeUrl(value: string): string {
  try {
    const url = new URL(value);
    // An unencoded / ? # in a password makes part of it parse as port and path.
    const web = url.protocol === 'http:' || url.protocol === 'https:';
    if ((!web || url.port) && value.includes('@') && !url.username && !url.password)
      return '(unparseable URL)';
    return clean(`${url.protocol}//${url.host}${url.pathname}`);
  } catch {
    return '(unparseable URL)';
  }
}

/** An error message with the connection string and its password removed. */
export function safeError(error: unknown, connectionString = ''): string {
  const { message, code } = (error ?? {}) as { message?: string; code?: string };
  let text = message || code || String(error);
  for (const secret of secretsIn(connectionString)) text = text.split(secret).join('***');
  return clean(text.replace(/\/\/[^/\s]*@/g, '//***@'));
}

function secretsIn(connectionString: string): string[] {
  if (!connectionString) return [];
  const secrets = [connectionString];
  try {
    const { password } = new URL(connectionString);
    if (password) {
      secrets.push(password);
      secrets.push(decodeURIComponent(password));
    }
  } catch {
    // Not a URL, or a malformed escape: what was collected so far still applies.
  }
  return secrets;
}

/** Rejects after `ms`, for clients whose own timeouts do not cover every step. */
export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export const round = (n: number, digits = 1): number => Number(n.toFixed(digits));
