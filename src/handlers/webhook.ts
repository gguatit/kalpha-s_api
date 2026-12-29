import type { Env } from '../types';
import { jsonResponse } from '../helpers';

const BIN_TTL_MS = 60 * 60 * 1000;
const MAX_BODY_BYTES = 32 * 1024;
const MAX_REQUESTS_PER_BIN = 200;
const BIN_ID_REGEX = /^[a-f0-9]{16,32}$/i;

async function cleanupExpiredBins(env: Env): Promise<void> {
    try {
        const now = Date.now();
        await env.DEAD_DROP_DB.prepare('DELETE FROM webhook_requests WHERE bin_id IN (SELECT id FROM webhook_bins WHERE expires_at <= ?)')
            .bind(now)
            .run();
        await env.DEAD_DROP_DB.prepare('DELETE FROM webhook_bins WHERE expires_at <= ?').bind(now).run();
    } catch (error) {
        console.error('[webhook] cleanup error:', error);
    }
}

function makeBinId(): string {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** POST /webhook/bin — 새 Webhook Bin 생성 (1시간 유효) */
export async function handleWebhookBinCreate(request: Request, env: Env): Promise<Response> {
    try {
        const id = makeBinId();
        const now = Date.now();
        const expiresAt = now + BIN_TTL_MS;
        await env.DEAD_DROP_DB.prepare(
            'INSERT INTO webhook_bins (id, created_at, expires_at) VALUES (?, ?, ?)',
        ).bind(id, now, expiresAt).run();
        if (Math.random() < 0.1) await cleanupExpiredBins(env);

        const origin = new URL(request.url).origin;
        return jsonResponse({
            id,
            url: `${origin}/webhook/${id}`,
            view: `${origin}/webhook/bin/${id}`,
            createdAt: now,
            expiresAt,
        }, 201);
    } catch (error) {
        console.error('[webhook] create error:', error);
        return jsonResponse({ error: 'internal error' }, 500);
    }
}

/** GET /webhook/bin/:id — Bin 정보 및 수신된 요청 목록 */
export async function handleWebhookBinGet(env: Env, binId: string): Promise<Response> {
    if (!BIN_ID_REGEX.test(binId)) return jsonResponse({ error: 'invalid bin id' }, 400);
    try {
        const now = Date.now();
        const bin = await env.DEAD_DROP_DB.prepare(
            'SELECT id, created_at, expires_at FROM webhook_bins WHERE id = ? AND expires_at > ?',
        ).bind(binId, now).first<{ id: string; created_at: number; expires_at: number }>();
        if (!bin) return jsonResponse({ error: 'bin not found or expired' }, 404);

        const { results } = await env.DEAD_DROP_DB.prepare(
            'SELECT id, method, headers, body, query, received_at FROM webhook_requests WHERE bin_id = ? ORDER BY received_at ASC, id ASC LIMIT ?',
        ).bind(binId, MAX_REQUESTS_PER_BIN).all<{
            id: string;
            method: string;
            headers: string;
            body: string;
            query: string;
            received_at: number;
        }>();

        const requests = (results || []).map((row) => {
            let headers: Record<string, string> = {};
            try {
                headers = JSON.parse(row.headers);
            } catch {
                headers = {};
            }
            return {
                id: row.id,
                method: row.method,
                headers,
                query: row.query || '',
                body: row.body,
                receivedAt: row.received_at,
            };
        });

        return jsonResponse({
            bin: { id: bin.id, createdAt: bin.created_at, expiresAt: bin.expires_at },
            requests,
        });
    } catch (error) {
        console.error('[webhook] get error:', error);
        return jsonResponse({ error: 'internal error' }, 500);
    }
}

/** DELETE /webhook/bin/:id — Bin 및 수신 요청 삭제 */
export async function handleWebhookBinDelete(env: Env, binId: string): Promise<Response> {
    if (!BIN_ID_REGEX.test(binId)) return jsonResponse({ error: 'invalid bin id' }, 400);
    try {
        const deleted = await env.DEAD_DROP_DB.prepare(
            'DELETE FROM webhook_bins WHERE id = ?',
        ).bind(binId).run();
        await env.DEAD_DROP_DB.prepare('DELETE FROM webhook_requests WHERE bin_id = ?').bind(binId).run();
        const changes = deleted?.meta?.changes ?? 0;
        if (changes === 0) return jsonResponse({ error: 'bin not found' }, 404);
        return jsonResponse({ ok: true });
    } catch (error) {
        console.error('[webhook] delete error:', error);
        return jsonResponse({ error: 'internal error' }, 500);
    }
}

/** ANY /webhook/:id — Bin 으로 들어온 요청을 기록 */
export async function handleWebhookCapture(request: Request, env: Env, binId: string): Promise<Response> {
    if (!BIN_ID_REGEX.test(binId)) return jsonResponse({ error: 'invalid bin id' }, 400);
    try {
        const now = Date.now();
        const bin = await env.DEAD_DROP_DB.prepare(
            'SELECT id FROM webhook_bins WHERE id = ? AND expires_at > ?',
        ).bind(binId, now).first();
        if (!bin) return jsonResponse({ error: 'bin not found or expired' }, 404);

        const countRow = await env.DEAD_DROP_DB.prepare(
            'SELECT COUNT(*) AS n FROM webhook_requests WHERE bin_id = ?',
        ).bind(binId).first<{ n: number }>();
        if (countRow && countRow.n >= MAX_REQUESTS_PER_BIN) {
            return jsonResponse({ error: 'bin is full' }, 429);
        }

        let body = '';
        try {
            body = await request.text();
        } catch {
            body = '';
        }
        let truncated = false;
        const encoded = new TextEncoder().encode(body);
        if (encoded.length > MAX_BODY_BYTES) {
            body = new TextDecoder().decode(encoded.slice(0, MAX_BODY_BYTES));
            truncated = true;
        }

        const headers: Record<string, string> = {};
        request.headers.forEach((value, key) => {
            headers[key.toLowerCase()] = value;
        });
        const entryId = crypto.randomUUID();
        const url = new URL(request.url);
        await env.DEAD_DROP_DB.prepare(
            'INSERT INTO webhook_requests (id, bin_id, method, headers, body, query, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).bind(entryId, binId, request.method, JSON.stringify(headers), body, url.search, now).run();

        if (Math.random() < 0.1) await cleanupExpiredBins(env);
        return jsonResponse({ ok: true, id: entryId, truncated }, 200);
    } catch (error) {
        console.error('[webhook] capture error:', error);
        return jsonResponse({ error: 'internal error' }, 500);
    }
}
