import type { Env } from './types';
import { jsonResponse } from './helpers';

const RATE_LIMIT_WINDOW = 60;        // seconds
const RATE_LIMIT_MAX_REQUESTS = 60;  // max requests per window

/**
 * D1 기반 IP Rate Limiter.
 * 윈도우(60초) 내 요청 횟수를 단일 UPSERT 문장으로 원자적으로 증가시키고 초과 시 429 반환.
 * (기존 Workers KV 카운터는 get→put 비원자성으로 동시 요청에서 한도가 뚫렸다.)
 */
export async function checkRateLimit(
    request: Request,
    env: Env,
): Promise<Response | null> {
    const ip = request.headers.get('cf-connecting-ip');
    if (!ip) return null; // cf-connecting-ip 없으면 rate limiting 건너뜀 (Workers 외부 환경 등)
    const key = `ratelimit:${ip}`;
    const now = Date.now();
    const windowMs = RATE_LIMIT_WINDOW * 1000;
    const cutoff = now - windowMs;

    const row = await env.DEAD_DROP_DB.prepare(
        `INSERT INTO rate_limits (key, count, window_start) VALUES (?1, 1, ?2)
         ON CONFLICT(key) DO UPDATE SET
             count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END,
             window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
         RETURNING count`,
    ).bind(key, now, cutoff).first<{ count: number }>();

    // Occasionally prune stale rows so the table does not grow without bound.
    if (Math.random() < 0.01) {
        try {
            await env.DEAD_DROP_DB.prepare('DELETE FROM rate_limits WHERE window_start <= ?')
                .bind(now - windowMs * 10)
                .run();
        } catch (cleanupError) {
            console.error('[ratelimit] cleanup error:', cleanupError);
        }
    }

    if (row && typeof row.count === 'number' && row.count > RATE_LIMIT_MAX_REQUESTS) {
        return jsonResponse(
            { error: 'rate limit exceeded', retryAfter: RATE_LIMIT_WINDOW },
            429,
        );
    }

    return null; // 통과
}
