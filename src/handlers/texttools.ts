import { jsonResponse } from '../helpers';

const MAX_TEXT_LENGTH = 20_000;
const MAX_DIFF_LINES = 1000;

// ── Diff (unified, line-based LCS) ────────────

interface DiffOp {
    type: ' ' | '-' | '+';
    line: string;
}

function computeUnifiedDiff(aText: string, bText: string): { diff: string; additions: number; deletions: number } {
    const a = aText === '' ? [] : aText.replace(/\r\n?/g, '\n').split('\n');
    const b = bText === '' ? [] : bText.replace(/\r\n?/g, '\n').split('\n');
    const n = a.length;
    const m = b.length;

    const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }

    const ops: DiffOp[] = [];
    let i = 0;
    let j = 0;
    let additions = 0;
    let deletions = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) {
            ops.push({ type: ' ', line: a[i] });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ type: '-', line: a[i] });
            deletions++;
            i++;
        } else {
            ops.push({ type: '+', line: b[j] });
            additions++;
            j++;
        }
    }
    while (i < n) {
        ops.push({ type: '-', line: a[i++] });
        deletions++;
    }
    while (j < m) {
        ops.push({ type: '+', line: b[j++] });
        additions++;
    }

    if (additions === 0 && deletions === 0) {
        return { diff: '', additions: 0, deletions: 0 };
    }

    const prefixOld: number[] = [0];
    const prefixNew: number[] = [0];
    for (const op of ops) {
        prefixOld.push(prefixOld[prefixOld.length - 1] + (op.type !== '+' ? 1 : 0));
        prefixNew.push(prefixNew[prefixNew.length - 1] + (op.type !== '-' ? 1 : 0));
    }

    const changes: number[] = [];
    ops.forEach((op, idx) => {
        if (op.type !== ' ') changes.push(idx);
    });
    const CONTEXT = 3;
    const hunks: { start: number; end: number }[] = [];
    let ci = 0;
    while (ci < changes.length) {
        const first = changes[ci];
        let last = first;
        ci++;
        while (ci < changes.length && changes[ci] - last <= CONTEXT * 2) {
            last = changes[ci];
            ci++;
        }
        hunks.push({
            start: Math.max(0, first - CONTEXT),
            end: Math.min(ops.length - 1, last + CONTEXT),
        });
    }

    const out: string[] = ['--- a', '+++ b'];
    for (const hunk of hunks) {
        const oldCount = prefixOld[hunk.end + 1] - prefixOld[hunk.start];
        const newCount = prefixNew[hunk.end + 1] - prefixNew[hunk.start];
        const oldStart = oldCount === 0 ? prefixOld[hunk.start] : prefixOld[hunk.start] + 1;
        const newStart = newCount === 0 ? prefixNew[hunk.start] : prefixNew[hunk.start] + 1;
        out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
        for (let k = hunk.start; k <= hunk.end; k++) {
            out.push(ops[k].type + ops[k].line);
        }
    }
    return { diff: out.join('\n'), additions, deletions };
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
    try {
        const raw = await request.text();
        if (raw.length > MAX_TEXT_LENGTH * 3) return null;
        const parsed: unknown = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

/** GET/POST /diff — 두 텍스트의 unified diff */
export async function handleDiff(request: Request): Promise<Response> {
    let a: string | null = null;
    let b: string | null = null;
    if (request.method === 'POST') {
        const body = await readJsonBody(request);
        if (!body || typeof body.a !== 'string' || typeof body.b !== 'string') {
            return jsonResponse({ error: 'POST body must be JSON {"a":"...","b":"..."}' }, 400);
        }
        a = body.a;
        b = body.b;
    } else {
        const params = new URL(request.url).searchParams;
        a = params.get('a');
        b = params.get('b');
        if (a === null || b === null) {
            return jsonResponse({
                error: 'missing a/b parameters',
                usage: 'GET /diff?a=hello&b=hallo  |  POST /diff {"a":"...","b":"..."}',
            }, 400);
        }
    }
    if (a.length > MAX_TEXT_LENGTH || b.length > MAX_TEXT_LENGTH) {
        return jsonResponse({ error: `input too long (max ${MAX_TEXT_LENGTH} characters each)` }, 413);
    }
    const lineCountA = a === '' ? 0 : a.split('\n').length;
    const lineCountB = b === '' ? 0 : b.split('\n').length;
    if (lineCountA > MAX_DIFF_LINES || lineCountB > MAX_DIFF_LINES) {
        return jsonResponse({ error: `too many lines (max ${MAX_DIFF_LINES} lines each)` }, 413);
    }
    const result = computeUnifiedDiff(a, b);
    return jsonResponse({ changed: result.additions > 0 || result.deletions > 0, ...result });
}

// ── Markdown ─────────────────────────────────

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderInline(raw: string): string {
    const codes: string[] = [];
    let s = escapeHtml(raw);
    s = s.replace(/`([^`]+)`/g, (_m, code: string) => {
        codes.push(code);
        return `\u0000${codes.length - 1}\u0000`;
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, url: string) => {
        if (!/^(https?:\/\/|mailto:)/i.test(url)) return label;
        return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000(\d+)\u0000/g, (_m, idx: string) => `<code>${codes[parseInt(idx, 10)]}</code>`);
    return s;
}

function markdownToHtml(md: string): string {
    const lines = md.replace(/\r\n?/g, '\n').split('\n');
    const out: string[] = [];
    let listType: 'ul' | 'ol' | null = null;
    let inCode = false;
    let codeLang = '';
    let codeLines: string[] = [];
    const closeList = () => {
        if (listType) {
            out.push(`</${listType}>`);
            listType = null;
        }
    };
    const flushCode = () => {
        const langClass = codeLang ? ` class="language-${codeLang}"` : '';
        out.push(`<pre><code${langClass}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLang = '';
        codeLines = [];
    };

    for (const line of lines) {
        if (/^\s*```/.test(line)) {
            if (inCode) {
                flushCode();
                inCode = false;
            } else {
                closeList();
                inCode = true;
                codeLang = line.replace(/^\s*```/, '').trim().replace(/[^\w+-]/g, '');
            }
            continue;
        }
        if (inCode) {
            codeLines.push(line);
            continue;
        }
        if (/^#{1,6}\s+/.test(line)) {
            closeList();
            const level = line.match(/^#+/)![0].length;
            out.push(`<h${level}>${renderInline(line.replace(/^#{1,6}\s+/, ''))}</h${level}>`);
            continue;
        }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
            closeList();
            out.push('<hr>');
            continue;
        }
        if (/^\s*[-*+]\s+/.test(line)) {
            if (listType !== 'ul') {
                closeList();
                out.push('<ul>');
                listType = 'ul';
            }
            out.push(`<li>${renderInline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`);
            continue;
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
            if (listType !== 'ol') {
                closeList();
                out.push('<ol>');
                listType = 'ol';
            }
            out.push(`<li>${renderInline(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
            continue;
        }
        if (/^\s*>\s?/.test(line)) {
            closeList();
            out.push(`<blockquote>${renderInline(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
            continue;
        }
        if (line.trim() === '') {
            closeList();
            continue;
        }
        closeList();
        out.push(`<p>${renderInline(line)}</p>`);
    }
    if (inCode) flushCode();
    closeList();
    return out.join('\n');
}

function markdownToPlain(md: string): string {
    return md
        .replace(/```[^\n]*\n?([\s\S]*?)```/g, (_m, code: string) => code)
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^\s*>\s?/gm, '')
        .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__)(.*?)\1/g, '$2')
        .replace(/(\*|_)(.*?)\1/g, '$2')
        .replace(/~~(.*?)~~/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** GET/POST /markdown — 간단한 마크다운 → HTML/plain 변환 */
export async function handleMarkdown(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams;
    let text: string | null = null;
    if (request.method === 'POST') {
        const raw = await request.text();
        if (raw.length > MAX_TEXT_LENGTH) return jsonResponse({ error: `text too long (max ${MAX_TEXT_LENGTH} characters)` }, 413);
        const trimmed = raw.trim();
        if (trimmed.startsWith('{')) {
            try {
                const parsed = JSON.parse(raw) as Record<string, unknown>;
                const value = parsed.text ?? parsed.markdown;
                if (typeof value === 'string') text = value;
            } catch {
                text = raw;
            }
        }
        if (text === null) text = raw;
    } else {
        text = params.get('text');
        if (text === null) {
            return jsonResponse({
                error: 'missing text parameter',
                usage: 'GET /markdown?text=**hello**&format=html',
            }, 400);
        }
    }
    if (text.length > MAX_TEXT_LENGTH) {
        return jsonResponse({ error: `text too long (max ${MAX_TEXT_LENGTH} characters)` }, 413);
    }
    const format = (params.get('format') || 'html').toLowerCase();
    if (format !== 'html' && format !== 'plain') {
        return jsonResponse({ error: "invalid format (expected 'html' or 'plain')" }, 400);
    }
    const result = format === 'html' ? markdownToHtml(text) : markdownToPlain(text);
    return jsonResponse({ format, result });
}

// ── CSV ──────────────────────────────────────

const MAX_CSV_ROWS = 5000;

function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(field);
            field = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(field);
            field = '';
            rows.push(row);
            row = [];
        } else {
            field += ch;
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

function csvEscape(value: unknown): string {
    const str = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function csvParseResponse(csv: string, header: boolean): Response {
    if (csv.length > 100_000) return jsonResponse({ error: 'csv too long (max 100000 characters)' }, 413);
    const rows = parseCsv(csv);
    if (rows.length > MAX_CSV_ROWS) return jsonResponse({ error: `too many rows (max ${MAX_CSV_ROWS})` }, 413);
    if (header) {
        const head = rows[0] || [];
        const objects = rows.slice(1).map((r) => {
            const obj: Record<string, string> = {};
            head.forEach((col, idx) => {
                obj[col] = r[idx] ?? '';
            });
            return obj;
        });
        return jsonResponse({ header: head, rows: objects });
    }
    return jsonResponse({ rows });
}

/** GET/POST /csv — CSV ↔ JSON 변환 */
export async function handleCsv(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams;
    if (request.method === 'GET') {
        const data = params.get('data');
        if (data === null) {
            return jsonResponse({
                error: 'missing data parameter',
                usage: 'GET /csv?data=a,b%0A1,2&header=true',
            }, 400);
        }
        const headerRaw = (params.get('header') || 'true').toLowerCase();
        if (!['true', 'false', '1', '0', 'yes', 'no'].includes(headerRaw)) {
            return jsonResponse({ error: 'invalid header parameter (use true/false)' }, 400);
        }
        const header = headerRaw === 'true' || headerRaw === '1' || headerRaw === 'yes';
        return csvParseResponse(data, header);
    }

    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: 'invalid JSON body' }, 400);

    if (typeof body.csv === 'string') {
        const header = body.header === undefined ? true : body.header === true;
        return csvParseResponse(body.csv, header);
    }

    if (Array.isArray(body.rows)) {
        const rows = body.rows as unknown[];
        if (rows.length > MAX_CSV_ROWS) return jsonResponse({ error: `too many rows (max ${MAX_CSV_ROWS})` }, 413);
        const lines: string[] = [];
        if (rows.length > 0 && rows[0] && typeof rows[0] === 'object' && !Array.isArray(rows[0])) {
            const headerKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r as Record<string, unknown>))));
            lines.push(headerKeys.map(csvEscape).join(','));
            for (const r of rows) {
                const obj = r as Record<string, unknown>;
                lines.push(headerKeys.map((k) => csvEscape(obj[k])).join(','));
            }
        } else {
            for (const r of rows) {
                lines.push(Array.isArray(r) ? r.map(csvEscape).join(',') : csvEscape(r));
            }
        }
        return jsonResponse({ csv: lines.join('\n') });
    }

    return jsonResponse({ error: 'body must be {"rows": [...]} or {"csv": "..."}' }, 400);
}

// ── Regex ────────────────────────────────────

interface RegexMatch {
    match: string;
    index: number;
    groups: (string | null)[];
    namedGroups?: Record<string, string | undefined>;
}

/** GET /regex — 정규식 매치 테스트 (길이 제한) */
export function handleRegex(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const pattern = params.get('pattern');
    const input = params.get('input') ?? params.get('text');
    const flags = params.get('flags') ?? '';
    if (pattern === null || input === null) {
        return jsonResponse({
            error: 'missing pattern or input parameter',
            usage: 'GET /regex?pattern=\\d+&flags=g&input=a1b22',
        }, 400);
    }
    if (pattern.length > 200) return jsonResponse({ error: 'pattern too long (max 200 characters)' }, 400);
    if (input.length > 5000) return jsonResponse({ error: 'input too long (max 5000 characters)' }, 413);
    if (!/^[gimsuy]*$/.test(flags) || new Set(flags).size !== flags.length) {
        return jsonResponse({ error: "invalid flags (allowed: g i m s u y, no duplicates)" }, 400);
    }
    if (/(\([^)]*[+*][^)]*\)[+*{])/.test(pattern)) {
        return jsonResponse({ error: 'pattern rejected: nested quantifiers may cause catastrophic backtracking' }, 400);
    }
    let re: RegExp;
    try {
        re = new RegExp(pattern, flags);
    } catch (e) {
        return jsonResponse({ error: `invalid regex: ${e instanceof Error ? e.message : 'unknown'}` }, 400);
    }

    const toResult = (m: RegExpExecArray): RegexMatch => ({
        match: m[0],
        index: m.index,
        groups: m.slice(1).map((g) => (g === undefined ? null : g)),
        ...(m.groups ? { namedGroups: m.groups } : {}),
    });
    const matches: RegexMatch[] = [];
    if (flags.includes('g')) {
        let m: RegExpExecArray | null;
        let guard = 0;
        while ((m = re.exec(input)) !== null && matches.length < 100 && guard++ < 10000) {
            matches.push(toResult(m));
            if (m[0] === '') re.lastIndex++;
        }
    } else {
        const m = re.exec(input);
        if (m) matches.push(toResult(m));
    }
    return jsonResponse({ pattern, flags, matched: matches.length > 0, count: matches.length, matches });
}
