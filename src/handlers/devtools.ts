import { jsonResponse } from '../helpers';

const MAX_INPUT_LENGTH = 10_000;

const HASH_ALGORITHMS = {
    sha1: 'SHA-1',
    sha256: 'SHA-256',
    sha384: 'SHA-384',
    sha512: 'SHA-512',
} as const;
type HashAlgorithmKey = keyof typeof HASH_ALGORITHMS;

function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
}

function decodeBase64UrlToString(part: string): string {
    let b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

/** GET /hash — SHA-1/256/384/512 (hex/base64) 및 HMAC(key 지정 시) */
export async function handleHash(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams;
    const text = params.get('text');
    if (text === null) {
        return jsonResponse({
            error: 'missing text parameter',
            usage: 'GET /hash?text=hello&algo=sha256&encoding=hex (add &key=secret for HMAC)',
            algorithms: Object.keys(HASH_ALGORITHMS),
            encodings: ['hex', 'base64'],
        }, 400);
    }
    if (text.length > MAX_INPUT_LENGTH) {
        return jsonResponse({ error: `text too long (max ${MAX_INPUT_LENGTH} characters)` }, 413);
    }
    const algoKey = (params.get('algo') || 'sha256').toLowerCase() as HashAlgorithmKey;
    const hashName = HASH_ALGORITHMS[algoKey];
    if (!hashName) {
        return jsonResponse({
            error: `invalid algo: '${params.get('algo') ?? ''}'`,
            algorithms: Object.keys(HASH_ALGORITHMS),
        }, 400);
    }
    const encoding = (params.get('encoding') || 'hex').toLowerCase();
    if (encoding !== 'hex' && encoding !== 'base64') {
        return jsonResponse({ error: `invalid encoding: '${encoding}'`, encodings: ['hex', 'base64'] }, 400);
    }
    const key = params.get('key');
    if (key !== null && key.length > 1000) {
        return jsonResponse({ error: 'key too long (max 1000 characters)' }, 413);
    }

    const data = new TextEncoder().encode(text);
    let digest: Uint8Array;
    if (key !== null) {
        const cryptoKey = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(key),
            { name: 'HMAC', hash: hashName },
            false,
            ['sign'],
        );
        digest = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, data));
    } else {
        digest = new Uint8Array(await crypto.subtle.digest(hashName, data));
    }

    return jsonResponse({
        algo: key !== null ? `hmac-${algoKey}` : algoKey,
        encoding,
        result: encoding === 'hex' ? bytesToHex(digest) : bytesToBase64(digest),
    });
}

/** GET /uuid — UUID v4 생성 (count=1..100) */
export function handleUuid(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const countRaw = params.get('count');
    let count = 1;
    if (countRaw !== null) {
        if (!/^\d+$/.test(countRaw)) return jsonResponse({ error: 'invalid count parameter' }, 400);
        count = parseInt(countRaw, 10);
        if (count < 1 || count > 100) {
            return jsonResponse({ error: 'count must be between 1 and 100' }, 400);
        }
    }
    const uuids = Array.from({ length: count }, () => crypto.randomUUID());
    return jsonResponse({ uuids });
}

/** GET /jwt/decode — JWT 헤더/페이로드 디코딩 (서명 검증 없음) */
export function handleJwtDecode(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const token = params.get('token') ?? params.get('jwt');
    if (!token) {
        return jsonResponse({
            error: 'missing token parameter',
            usage: 'GET /jwt/decode?token=eyJhbGciOi...',
        }, 400);
    }
    if (token.length > MAX_INPUT_LENGTH) {
        return jsonResponse({ error: `token too long (max ${MAX_INPUT_LENGTH} characters)` }, 413);
    }
    const parts = token.trim().split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1]) {
        return jsonResponse({ error: 'invalid JWT format (expected 3 dot-separated parts)' }, 400);
    }
    try {
        const header: unknown = JSON.parse(decodeBase64UrlToString(parts[0]));
        const payload: unknown = JSON.parse(decodeBase64UrlToString(parts[1]));
        return jsonResponse({ header, payload, signature: parts[2], verified: false });
    } catch {
        return jsonResponse({ error: 'invalid base64url or JSON in JWT' }, 400);
    }
}

// ── CIDR helpers ───────────────────────────────

function parseIPv4(input: string): bigint | null {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(input)) return null;
    const parts = input.split('.').map(Number);
    if (parts.some((p) => p > 255)) return null;
    return (BigInt(parts[0]) << 24n) | (BigInt(parts[1]) << 16n) | (BigInt(parts[2]) << 8n) | BigInt(parts[3]);
}

function formatIPv4(value: bigint): string {
    return [value >> 24n, value >> 16n, value >> 8n, value]
        .map((v) => Number(v & 0xffn))
        .join('.');
}

function parseIPv6(input: string): bigint | null {
    const s = input.trim();
    if (!s || !/^[0-9a-fA-F:.]+$/.test(s)) return null;
    const halves = s.split('::');
    if (halves.length > 2) return null;
    const parseSection = (section: string): number[] | null => {
        if (section === '') return [];
        const groups: number[] = [];
        for (const part of section.split(':')) {
            if (part === '') return null;
            if (part.includes('.')) {
                const v4 = parseIPv4(part);
                if (v4 === null) return null;
                groups.push(Number((v4 >> 16n) & 0xffffn));
                groups.push(Number(v4 & 0xffffn));
            } else {
                if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return null;
                groups.push(parseInt(part, 16));
            }
        }
        return groups;
    };
    let groups: number[];
    if (halves.length === 2) {
        const left = parseSection(halves[0]);
        const right = parseSection(halves[1]);
        if (!left || !right) return null;
        const missing = 8 - left.length - right.length;
        if (missing < 1) return null;
        groups = [...left, ...Array.from({ length: missing }, () => 0), ...right];
    } else {
        const all = parseSection(s);
        if (!all || all.length !== 8) return null;
        groups = all;
    }
    let value = 0n;
    for (const g of groups) value = (value << 16n) | BigInt(g & 0xffff);
    return value;
}

function formatIPv6(value: bigint): string {
    const groups: number[] = [];
    for (let i = 7; i >= 0; i--) {
        groups.push(Number((value >> BigInt(i * 16)) & 0xffffn));
    }
    let bestStart = -1;
    let bestLen = 1;
    for (let i = 0; i < 8; ) {
        if (groups[i] !== 0) {
            i++;
            continue;
        }
        let j = i;
        while (j < 8 && groups[j] === 0) j++;
        if (j - i > bestLen) {
            bestStart = i;
            bestLen = j - i;
        }
        i = j;
    }
    const hex = groups.map((g) => g.toString(16));
    if (bestStart === -1) return hex.join(':');
    const left = hex.slice(0, bestStart).join(':');
    const right = hex.slice(bestStart + bestLen).join(':');
    return `${left}::${right}`;
}

/** GET /cidr — IPv4/IPv6 CIDR 정보 및 선택적 IP 포함 여부 확인 */
export function handleCidr(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const cidrInput = params.get('cidr');
    if (!cidrInput) {
        return jsonResponse({
            error: 'missing cidr parameter',
            usage: 'GET /cidr?cidr=192.168.1.0/24 (optional: &ip=192.168.1.10)',
        }, 400);
    }
    if (cidrInput.length > 200) return jsonResponse({ error: 'cidr parameter too long' }, 400);
    const slash = cidrInput.lastIndexOf('/');
    if (slash === -1) return jsonResponse({ error: 'missing prefix length (expected x.x.x.x/nn)' }, 400);
    const addrStr = cidrInput.slice(0, slash).trim();
    const prefixStr = cidrInput.slice(slash + 1).trim();
    if (!/^\d{1,3}$/.test(prefixStr)) return jsonResponse({ error: 'invalid prefix length' }, 400);
    const prefix = parseInt(prefixStr, 10);

    const isV6 = addrStr.includes(':');
    const bits = isV6 ? 128 : 32;
    const addr = isV6 ? parseIPv6(addrStr) : parseIPv4(addrStr);
    if (addr === null) return jsonResponse({ error: `invalid IPv${isV6 ? 6 : 4} address` }, 400);
    if (prefix < 0 || prefix > bits) {
        return jsonResponse({ error: `prefix length must be between 0 and ${bits}` }, 400);
    }

    const hostBits = BigInt(bits - prefix);
    const mask = prefix === 0 ? 0n : ((1n << BigInt(prefix)) - 1n) << hostBits;
    const first = addr & mask;
    const total = 1n << hostBits;
    const last = first | (total - 1n);
    const format = isV6 ? formatIPv6 : formatIPv4;

    const result: Record<string, unknown> = {
        input: cidrInput,
        version: isV6 ? 6 : 4,
        prefix,
        network: `${format(first)}/${prefix}`,
        first: format(first),
        last: format(last),
        totalAddresses: total.toString(),
    };

    const ipParam = params.get('ip');
    if (ipParam !== null) {
        if (ipParam.length > 100) return jsonResponse({ error: 'ip parameter too long' }, 400);
        const ipNum = isV6 ? parseIPv6(ipParam) : parseIPv4(ipParam);
        if (ipNum === null) return jsonResponse({ error: `invalid IPv${isV6 ? 6 : 4} address in ip parameter` }, 400);
        result.ip = ipParam;
        result.inRange = (ipNum & mask) === first;
    }

    return jsonResponse(result);
}

/** GET /time — 서버 시간 (unix/ms/ISO/KST), ?ts= 로 타임스탬프 변환, ?tz= 로 로컬 표기 */
export function handleTime(request: Request): Response {
    const params = new URL(request.url).searchParams;
    let target = new Date();
    const tsParam = params.get('ts');
    if (tsParam !== null) {
        const trimmed = tsParam.trim();
        if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
            return jsonResponse({ error: 'invalid ts parameter (expected unix seconds or milliseconds)' }, 400);
        }
        const n = Number(trimmed);
        if (!Number.isFinite(n)) return jsonResponse({ error: 'invalid ts parameter' }, 400);
        const ms = Math.abs(n) < 1e12 ? n * 1000 : n;
        target = new Date(ms);
        if (Number.isNaN(target.getTime())) return jsonResponse({ error: 'ts out of range' }, 400);
    }
    const unixMs = target.getTime();
    const payload: Record<string, unknown> = {
        unix: Math.floor(unixMs / 1000),
        unixMs,
        iso: target.toISOString(),
        utc: target.toUTCString(),
        kst: new Date(unixMs + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' KST',
    };
    const tz = params.get('tz');
    if (tz) {
        try {
            payload.tz = tz;
            payload.local = new Intl.DateTimeFormat('en-CA', {
                timeZone: tz,
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
            }).format(target);
        } catch {
            return jsonResponse({ error: `invalid tz parameter: '${tz}'` }, 400);
        }
    }
    return jsonResponse(payload);
}

/** GET /headers — 요청에 담긴 헤더를 그대로 JSON 으로 반환 */
export function handleHeaders(request: Request): Response {
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
    });
    return jsonResponse({ headers });
}
