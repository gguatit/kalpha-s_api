import { jsonResponse } from '../helpers';

// ── SRI (Subresource Integrity) ──────────────

const SRI_ALGORITHMS = {
    sha256: 'SHA-256',
    sha384: 'SHA-384',
    sha512: 'SHA-512',
} as const;
type SriAlgo = keyof typeof SRI_ALGORITHMS;

/** GET /sri — 텍스트의 Subresource Integrity 문자열 생성 */
export async function handleSri(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams;
    const text = params.get('text');
    if (text === null) {
        return jsonResponse({
            error: 'missing text parameter',
            usage: 'GET /sri?text=console.log(1)&algo=sha384',
            algorithms: Object.keys(SRI_ALGORITHMS),
        }, 400);
    }
    if (text.length > 100_000) return jsonResponse({ error: 'text too long (max 100000 characters)' }, 413);
    const algo = (params.get('algo') || 'sha384').toLowerCase() as SriAlgo;
    const hashName = SRI_ALGORITHMS[algo];
    if (!hashName) {
        return jsonResponse({ error: `invalid algo: '${params.get('algo') ?? ''}'`, algorithms: Object.keys(SRI_ALGORITHMS) }, 400);
    }
    const digest = new Uint8Array(await crypto.subtle.digest(hashName, new TextEncoder().encode(text)));
    let binary = '';
    for (const b of digest) binary += String.fromCharCode(b);
    return jsonResponse({ algo, integrity: `${algo}-${btoa(binary)}` });
}

// ── Password strength ────────────────────────

const COMMON_PASSWORDS = new Set([
    'password', 'password1', 'passw0rd', '123456', '1234567', '12345678', '123456789', '1234567890',
    '111111', '000000', 'qwerty', 'qwerty123', 'abc123', 'letmein', 'admin', 'admin123', 'root', 'toor',
    'welcome', 'monkey', 'dragon', 'football', 'iloveyou', 'master', 'sunshine', 'princess', 'test', 'guest',
]);

function hasSequentialRun(lower: string): boolean {
    if (lower.length < 4) return false;
    let runUp = 1;
    let runDown = 1;
    for (let i = 1; i < lower.length; i++) {
        const prev = lower.charCodeAt(i - 1);
        const cur = lower.charCodeAt(i);
        runUp = cur === prev + 1 ? runUp + 1 : 1;
        runDown = cur === prev - 1 ? runDown + 1 : 1;
        if (runUp >= 4 || runDown >= 4) return true;
    }
    return /qwert|asdf|zxcv|qazwsx|1q2w3e/.test(lower);
}

/** GET /password/strength — 비밀번호 강도/엔트로피 추정 */
export function handlePasswordStrength(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const password = params.get('password') ?? params.get('text');
    if (password === null) {
        return jsonResponse({
            error: 'missing password parameter',
            usage: 'GET /password/strength?password=hunter2',
        }, 400);
    }
    if (password.length > 1000) return jsonResponse({ error: 'password too long (max 1000 characters)' }, 413);
    if (password.length === 0) return jsonResponse({ error: 'password is empty' }, 400);

    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasDigits = /\d/.test(password);
    const hasSymbols = /[^A-Za-z0-9]/.test(password);
    const hasNonAscii = /[^\x00-\x7f]/.test(password);

    let poolSize = 0;
    if (hasLower) poolSize += 26;
    if (hasUpper) poolSize += 26;
    if (hasDigits) poolSize += 10;
    if (hasSymbols) poolSize += 33;
    if (hasNonAscii) poolSize += 100;

    const entropyBits = Math.round(password.length * Math.log2(Math.max(poolSize, 1)) * 10) / 10;
    const penalties: string[] = [];
    let penalty = 0;

    const lower = password.toLowerCase();
    if (COMMON_PASSWORDS.has(lower)) {
        penalty += Math.max(0, entropyBits - 10);
        penalties.push('common_password');
    }
    if (/(.)\1{2,}/.test(password)) {
        penalty += 10;
        penalties.push('repeated_characters');
    }
    if (hasSequentialRun(lower)) {
        penalty += 10;
        penalties.push('sequential_pattern');
    }
    if (/^\d+$/.test(password)) {
        penalty += 10;
        penalties.push('digits_only');
    }

    const effectiveBits = Math.max(0, Math.round((entropyBits - penalty) * 10) / 10);
    const rating = effectiveBits < 28 ? 'very weak'
        : effectiveBits < 40 ? 'weak'
            : effectiveBits < 60 ? 'fair'
                : effectiveBits < 80 ? 'strong' : 'very strong';

    const suggestions: string[] = [];
    if (password.length < 12) suggestions.push('use at least 12 characters');
    if (!hasLower || !hasUpper) suggestions.push('mix uppercase and lowercase letters');
    if (!hasDigits) suggestions.push('add digits');
    if (!hasSymbols) suggestions.push('add symbols');
    if (penalties.length > 0) suggestions.push('avoid common passwords, repeats, and sequences');

    return jsonResponse({
        length: password.length,
        charsets: { lower: hasLower, upper: hasUpper, digits: hasDigits, symbols: hasSymbols, nonAscii: hasNonAscii },
        poolSize,
        entropyBits,
        penalties,
        effectiveBits,
        rating,
        suggestions,
    });
}
