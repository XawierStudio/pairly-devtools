import http, { type IncomingHttpHeaders } from 'node:http';
import https from 'node:https';
import type { TLSSocket } from 'node:tls';
import { round, safeError, safeUrl } from '../safe.js';
import { fail, ok, warn, type CheckResult, type Finding } from '../types.js';

export interface HttpProbe {
  url: URL;
  status: number;
  headers: IncomingHttpHeaders;
  ttfbMs: number;
  certDaysLeft?: number;
}

export interface HttpOptions {
  timeoutMs: number;
  maxTtfbMs: number;
}

export function evaluateHttp(probe: HttpProbe, maxTtfbMs: number): Finding[] {
  const findings: Finding[] = [];
  const { status, headers, ttfbMs, certDaysLeft } = probe;

  if (status >= 400) findings.push(fail(`HTTP ${status}`));
  else if (status >= 300) {
    // Resolved against the request URL, so relative and protocol-relative values are redacted too.
    const location = headers.location ? ` to ${redirectTarget(headers.location, probe.url)}` : '';
    findings.push(warn(`HTTP ${status} redirect${location} (not followed)`));
  } else findings.push(ok(`HTTP ${status}`));

  if (ttfbMs > maxTtfbMs) findings.push(warn(`Slow response: ${ttfbMs} ms (> ${maxTtfbMs} ms)`));

  if (probe.url.protocol === 'http:') {
    findings.push(warn('Connection is not encrypted'));
    return findings;
  }
  if (certDaysLeft !== undefined) {
    if (certDaysLeft < 0) findings.push(fail(`TLS certificate expired ${-certDaysLeft} days ago`));
    else if (certDaysLeft < 14)
      findings.push(warn(`TLS certificate expires in ${certDaysLeft} days`));
    else findings.push(ok(`TLS certificate valid for ${certDaysLeft} more days`));
  }
  if (!headers['strict-transport-security']) {
    findings.push(warn('Missing Strict-Transport-Security header'));
  }
  // A proxy and the app may both send it, which Node joins with a comma.
  const [sniffing] = String(headers['x-content-type-options'] ?? '').split(',');
  if (sniffing?.trim().toLowerCase() !== 'nosniff') {
    findings.push(warn('Missing X-Content-Type-Options: nosniff header'));
  }
  return findings;
}

function redirectTarget(location: string, base: URL): string {
  try {
    return safeUrl(new URL(location, base).href);
  } catch {
    return '(unparseable URL)';
  }
}

/** One GET request on a fresh connection. Redirects and the body are not read. */
function probe(
  url: URL,
  timeoutMs: number,
): Promise<HttpProbe & { timings: Record<string, number> }> {
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const timings: Record<string, number> = {};
    const mark = (name: string) => (timings[name] = round(performance.now() - started));
    let certDaysLeft: number | undefined;

    const request = transport.request(
      url,
      {
        method: 'GET',
        agent: false,
        // Explicit, so NODE_TLS_REJECT_UNAUTHORIZED=0 cannot make a bad certificate pass.
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': 'pairly-devtools', accept: '*/*' },
      },
      (response) => {
        mark('ttfbMs');
        resolve({
          url,
          status: response.statusCode ?? 0,
          headers: response.headers,
          ttfbMs: timings.ttfbMs!,
          certDaysLeft,
          timings,
        });
        response.destroy();
      },
    );
    request.on('socket', (socket) => {
      socket.once('lookup', () => mark('dnsMs'));
      socket.once('connect', () => mark('tcpMs'));
      socket.once('secureConnect', () => {
        mark('tlsMs');
        const validTo = (socket as TLSSocket).getPeerCertificate().valid_to;
        if (validTo) certDaysLeft = Math.floor((Date.parse(validTo) - Date.now()) / 86_400_000);
      });
    });
    request.on('error', (error) => {
      reject(error.name === 'AbortError' ? new Error(`timed out after ${timeoutMs} ms`) : error);
    });
    request.end();
  });
}

export async function checkHttp(input: string, options: HttpOptions): Promise<CheckResult> {
  const result: CheckResult = { check: 'http', target: safeUrl(input), metrics: {}, findings: [] };
  try {
    const url = new URL(input);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('only http and https URLs are supported');
    }
    const response = await probe(url, options.timeoutMs);
    result.metrics = { status: response.status, ...response.timings };
    result.findings = evaluateHttp(response, options.maxTtfbMs);
  } catch (error) {
    result.findings = [fail(`Request failed: ${safeError(error, input)}`)];
  }
  return result;
}
