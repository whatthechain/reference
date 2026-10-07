import { createHmac } from 'node:crypto';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  sendWebhook,
  verifyWebhook,
  webhookBody,
  webhookSignature,
  type WebhookPayload,
} from './webhook.ts';

const payload: WebhookPayload = {
  tag: 'ratings-2026-10-15',
  bundle_url:
    'https://github.com/type10/whatthechain-reference/releases/download/ratings-2026-10-15/bundle.json',
  sha256: 'a'.repeat(64),
};
const secret = 'test-secret';

describe('webhook signature', () => {
  it('is sha256=<hex HMAC-SHA256> over "<timestamp>.<raw body>"', () => {
    const body = webhookBody(payload);
    expect(body).toBe(
      `{"tag":"ratings-2026-10-15","bundle_url":"${payload.bundle_url}","sha256":"${'a'.repeat(64)}"}`,
    );
    const expected = createHmac('sha256', secret).update(`1760518800.${body}`).digest('hex');
    expect(webhookSignature(secret, '1760518800', body)).toBe(`sha256=${expected}`);
  });

  it('verifies within the tolerance and rejects replays, tampering and other secrets', () => {
    const body = webhookBody(payload);
    const request = {
      timestamp: '1760518800',
      signature: webhookSignature(secret, '1760518800', body),
      body,
    };
    expect(verifyWebhook(secret, request, 1760518800)).toBe(true);
    expect(verifyWebhook(secret, request, 1760518800 + 300)).toBe(true);
    expect(verifyWebhook(secret, request, 1760518800 + 301)).toBe(false);
    expect(verifyWebhook(secret, request, 1760518800 - 301)).toBe(false);
    expect(verifyWebhook('other', request, 1760518800)).toBe(false);
    expect(
      verifyWebhook(secret, { ...request, body: body.replace('10-15', '10-16') }, 1760518800),
    ).toBe(false);
    expect(verifyWebhook(secret, { ...request, timestamp: '1760518801' }, 1760518800)).toBe(false);
    expect(verifyWebhook(secret, { ...request, timestamp: 'soon' }, 1760518800)).toBe(false);
    expect(verifyWebhook(secret, { ...request, signature: 'sha256=00' }, 1760518800)).toBe(false);
  });
});

describe('sendWebhook', () => {
  it('POSTs the signed payload that the receiver can verify', async () => {
    const received: { headers: IncomingHttpHeaders; body: string; method: string }[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        received.push({ headers: req.headers, body, method: req.method ?? '' });
        res.writeHead(204).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const result = await sendWebhook({
        url: `http://127.0.0.1:${String(port)}/hook`,
        secret,
        payload,
        nowSeconds: 1760518800,
      });
      expect(result).toEqual({ status: 204, attempts: 1 });
    } finally {
      server.close();
    }
    const [request] = received;
    expect(request?.method).toBe('POST');
    expect(request?.headers['content-type']).toBe('application/json');
    expect(request?.headers['x-wtc-timestamp']).toBe('1760518800');
    expect(JSON.parse(request?.body ?? '')).toEqual(payload);
    const signature = String(request?.headers['x-wtc-signature']);
    expect(
      verifyWebhook(
        secret,
        { timestamp: '1760518800', signature, body: request?.body ?? '' },
        1760518800,
      ),
    ).toBe(true);
  });

  it('retries network errors and 5xx, then succeeds', async () => {
    const statuses: (number | Error)[] = [new Error('connection reset'), 503, 200];
    const calls: RequestInit[] = [];
    const fake = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls.push(init ?? {});
      const next = statuses.shift();
      if (next instanceof Error) throw next;
      return new Response(null, { status: next ?? 500 });
    }) as typeof fetch;
    const result = await sendWebhook({
      url: 'https://example.test/',
      secret,
      payload,
      fetch: fake,
      backoffMs: () => 0,
    });
    expect(result).toEqual({ status: 200, attempts: 3 });
    expect(calls).toHaveLength(3);
  });

  it('gives up on a 4xx at once, and after the last attempt otherwise', async () => {
    let calls = 0;
    const status = (code: number) =>
      (async () => {
        calls += 1;
        return new Response(null, { status: code });
      }) as typeof fetch;
    await expect(
      sendWebhook({
        url: 'https://example.test/',
        secret,
        payload,
        fetch: status(401),
        backoffMs: () => 0,
      }),
    ).rejects.toThrow('HTTP 401');
    expect(calls).toBe(1);
    calls = 0;
    await expect(
      sendWebhook({
        url: 'https://example.test/',
        secret,
        payload,
        fetch: status(500),
        attempts: 2,
        backoffMs: () => 0,
      }),
    ).rejects.toThrow('HTTP 500');
    expect(calls).toBe(2);
    const throwing = (async () => {
      throw 'plain failure';
    }) as typeof fetch;
    await expect(
      sendWebhook({ url: 'https://example.test/', secret, payload, fetch: throwing, attempts: 1 }),
    ).rejects.toThrow('plain failure');
  });

  it('refuses an empty secret', async () => {
    await expect(
      sendWebhook({ url: 'https://example.test/', secret: '', payload }),
    ).rejects.toThrow('secret is empty');
  });
});
