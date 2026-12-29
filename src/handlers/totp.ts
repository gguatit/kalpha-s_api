import { jsonResponse } from '../helpers';
import { base32DecodeBytes } from '../base32';

const ALGORITHMS = {
    sha1: 'SHA-1',
    sha256: 'SHA-256',
    sha512: 'SHA-512',
} as const;
type AlgoKey = keyof typeof ALGORITHMS;

/** GET /totp — base32 시크릿으로 RFC 6238 TOTP 코드를 계산한다. */
export async function handleTotp(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams;
    const secretRaw = params.get('secret');
    if (!secretRaw) {
        return jsonResponse({
            error: 'missing secret parameter (base32)',
            usage: 'GET /totp?secret=JBSWY3DPEHPK3PXP&digits=6&period=30&algorithm=sha1',
        }, 400);
    }
    if (secretRaw.length > 1000) return jsonResponse({ error: 'secret too long' }, 413);

    let secretBytes: Uint8Array;
    try {
        secretBytes = base32DecodeBytes(secretRaw);
    } catch {
        return jsonResponse({ error: 'invalid base32 secret' }, 400);
    }
    if (secretBytes.length === 0) return jsonResponse({ error: 'secret is empty' }, 400);

    const digitsRaw = params.get('digits') ?? '6';
    if (!/^[678]$/.test(digitsRaw)) return jsonResponse({ error: 'digits must be 6, 7, or 8' }, 400);
    const digits = parseInt(digitsRaw, 10);

    const periodRaw = params.get('period') ?? '30';
    if (!/^\d+$/.test(periodRaw)) return jsonResponse({ error: 'period must be an integer (seconds)' }, 400);
    const period = parseInt(periodRaw, 10);
    if (period < 1 || period > 300) return jsonResponse({ error: 'period must be between 1 and 300 seconds' }, 400);

    const algoRaw = (params.get('algorithm') ?? 'sha1').toLowerCase() as AlgoKey;
    const hashName = ALGORITHMS[algoRaw];
    if (!hashName) {
        return jsonResponse({ error: `invalid algorithm: '${algoRaw}'`, algorithms: Object.keys(ALGORITHMS) }, 400);
    }

    let nowMs = Date.now();
    const timeRaw = params.get('time');
    if (timeRaw !== null) {
        const trimmed = timeRaw.trim();
        if (!/^\d+(\.\d+)?$/.test(trimmed)) return jsonResponse({ error: 'invalid time parameter' }, 400);
        const n = Number(trimmed);
        if (!Number.isFinite(n)) return jsonResponse({ error: 'invalid time parameter' }, 400);
        nowMs = Math.abs(n) < 1e12 ? n * 1000 : n;
    }

    const counter = BigInt(Math.floor(nowMs / 1000 / period));
    const msg = new Uint8Array(8);
    let c = counter;
    for (let i = 7; i >= 0; i--) {
        msg[i] = Number(c & 0xffn);
        c >>= 8n;
    }

    const key = await crypto.subtle.importKey(
        'raw',
        secretBytes,
        { name: 'HMAC', hash: hashName },
        false,
        ['sign'],
    );
    const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
    const offset = signature[signature.length - 1] & 0x0f;
    const binary = ((signature[offset] & 0x7f) << 24)
        | (signature[offset + 1] << 16)
        | (signature[offset + 2] << 8)
        | signature[offset + 3];
    const code = String(binary % 10 ** digits).padStart(digits, '0');
    const remaining = period - (Math.floor(nowMs / 1000) % period);

    return jsonResponse({
        code,
        digits,
        period,
        algorithm: algoRaw,
        counter: counter.toString(),
        remaining,
        time: nowMs,
    });
}
