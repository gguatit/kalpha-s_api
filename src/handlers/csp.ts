import { jsonResponse } from '../helpers';

const MAX_POLICY_LENGTH = 4096;

type Severity = 'high' | 'medium' | 'low' | 'info';
const PENALTY: Record<Severity, number> = { high: 25, medium: 12, low: 5, info: 0 };

interface Finding {
    severity: Severity;
    message: string;
    directive?: string;
}

function analyzePolicy(policyInput: string): {
    directives: Record<string, string[]>;
    findings: Finding[];
    score: number;
    grade: string;
} {
    const directives: Record<string, string[]> = {};
    const duplicates: string[] = [];
    for (const raw of policyInput.split(';')) {
        const part = raw.trim();
        if (!part) continue;
        const tokens = part.split(/\s+/);
        const name = tokens[0].toLowerCase();
        if (!/^[a-z][a-z0-9-]*$/.test(name)) continue;
        if (name in directives) {
            duplicates.push(name);
            continue;
        }
        directives[name] = tokens.slice(1);
    }

    const findings: Finding[] = [];
    const add = (severity: Severity, message: string, directive?: string) => {
        findings.push(directive ? { severity, message, directive } : { severity, message });
    };
    const has = (tokens: string[] | undefined, token: string) =>
        Array.isArray(tokens) && tokens.some((t) => t.toLowerCase() === token);

    if (!directives['default-src']) {
        add('medium', "default-src가 없습니다 — 지정하지 않은 리소스 유형은 제한되지 않습니다.", 'default-src');
    }

    const scriptTokens = directives['script-src'] ?? directives['default-src'] ?? [];
    const scriptAllowsNone = has(scriptTokens, "'none'");
    if (!directives['script-src'] && !directives['default-src']) {
        add('high', '스크립트 출처를 제한하는 script-src/default-src가 없습니다.', 'script-src');
    } else if (!scriptAllowsNone) {
        if (has(scriptTokens, "'unsafe-inline'")) add('high', "'unsafe-inline'이 허용되어 인라인 스크립트 실행이 가능합니다.", 'script-src');
        if (has(scriptTokens, "'unsafe-eval'")) add('high', "'unsafe-eval'이 허용되어 문자열 코드 실행이 가능합니다.", 'script-src');
        if (has(scriptTokens, '*')) add('high', '스크립트 출처에 와일드카드(*)가 허용되어 있습니다.', 'script-src');
        if (has(scriptTokens, 'http:')) add('high', '스크립트 출처에 http:가 허용되어 있습니다.', 'script-src');
        if (has(scriptTokens, 'data:')) add('medium', '스크립트 출처에 data:가 허용되어 있습니다.', 'script-src');
        if (has(scriptTokens, 'blob:')) add('low', '스크립트 출처에 blob:이 허용되어 있습니다.', 'script-src');
    }

    const styleTokens = directives['style-src'] ?? directives['default-src'] ?? [];
    if (has(styleTokens, "'unsafe-inline'")) {
        add('low', "style-src에 'unsafe-inline'이 허용되어 있습니다.", 'style-src');
    }

    if (!directives['object-src'] && !has(directives['default-src'], "'none'")) {
        add('low', "object-src 'none'이 없습니다.", 'object-src');
    }
    if (!directives['base-uri']) {
        add('low', "base-uri가 없습니다 — <base> 태그로 상대 URL을 변조할 수 있습니다.", 'base-uri');
    }
    if (!directives['frame-ancestors']) {
        add('low', 'frame-ancestors가 없습니다 — 클릭재킹 완화가 제한됩니다.', 'frame-ancestors');
    }

    for (const [name, tokens] of Object.entries(directives)) {
        if (name === 'script-src' || name === 'default-src') continue;
        if (has(tokens, '*')) add('low', `${name}에 와일드카드(*)가 있습니다.`, name);
        if (has(tokens, 'http:')) add('low', `${name}에 http:가 있습니다.`, name);
    }
    for (const dup of new Set(duplicates)) {
        add('low', `${dup} 지시어가 중복되었습니다 (처음 값만 적용됩니다).`, dup);
    }

    const deduction = findings.reduce((sum, f) => sum + PENALTY[f.severity], 0);
    const score = Math.max(0, Math.min(100, 100 - deduction));
    const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';

    return { directives, findings, score, grade };
}

/** GET/POST /security/csp — CSP 헤더 문자열을 분석 (외부 요청·네트워크 없음) */
export async function handleCsp(request: Request): Promise<Response> {
    let policy: string | null = null;

    if (request.method === 'GET') {
        const params = new URL(request.url).searchParams;
        policy = params.get('policy') ?? params.get('csp');
    } else {
        let raw: string;
        try {
            raw = await request.text();
        } catch {
            return jsonResponse({ error: 'invalid body' }, 400);
        }
        if (raw.length > MAX_POLICY_LENGTH * 2) {
            return jsonResponse({ error: `policy too long (max ${MAX_POLICY_LENGTH} characters)` }, 413);
        }
        const contentType = (request.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('application/json')) {
            try {
                const parsed: unknown = JSON.parse(raw);
                if (typeof parsed === 'string') {
                    policy = parsed;
                } else if (parsed && typeof parsed === 'object') {
                    const obj = parsed as Record<string, unknown>;
                    const value = obj.policy ?? obj.csp ?? obj.header;
                    policy = typeof value === 'string' ? value : null;
                }
            } catch {
                return jsonResponse({ error: 'invalid JSON body' }, 400);
            }
        } else {
            policy = raw.trim();
        }
    }

    if (!policy || !policy.trim()) {
        return jsonResponse({
            error: 'missing CSP policy',
            usage: "GET /security/csp?policy=default-src 'self'&nbsp;또는 POST {policy:\"...\"}",
        }, 400);
    }
    if (policy.length > MAX_POLICY_LENGTH) {
        return jsonResponse({ error: `policy too long (max ${MAX_POLICY_LENGTH} characters)` }, 413);
    }

    const analysis = analyzePolicy(policy);
    if (Object.keys(analysis.directives).length === 0) {
        return jsonResponse({ error: 'no valid CSP directives found' }, 400);
    }
    return jsonResponse({ policy, ...analysis });
}
