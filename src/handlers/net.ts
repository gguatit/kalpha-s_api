import { jsonResponse } from '../helpers';

const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'PTR', 'SRV'];
const DNS_TYPE_NAMES: Record<number, string> = {
    1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR',
    15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 257: 'CAA',
};

function isValidHostname(name: string): boolean {
    if (!name || name.length > 253) return false;
    return name.split('.').every((label) => /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label));
}

interface DohRecord {
    name?: string;
    type?: number;
    TTL?: number;
    data?: string;
}

/** GET /dns — DNS 레코드 조회 (Cloudflare DoH, A/AAAA/CNAME/MX/NS/TXT/SOA/CAA/PTR/SRV) */
export async function handleDns(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams;
    const rawName = (params.get('name') || '').trim();
    if (!rawName) {
        return jsonResponse({ error: 'missing name parameter', usage: 'GET /dns?name=example.com&type=A' }, 400);
    }
    const name = rawName.endsWith('.') ? rawName.slice(0, -1) : rawName;
    if (!isValidHostname(name)) {
        return jsonResponse({ error: 'invalid hostname' }, 400);
    }
    const type = (params.get('type') || 'A').toUpperCase();
    if (!DNS_TYPES.includes(type)) {
        return jsonResponse({ error: `invalid type: '${type}'`, supported: DNS_TYPES }, 400);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
        const resp = await fetch(
            `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
            { headers: { accept: 'application/dns-json' }, signal: controller.signal },
        );
        if (!resp.ok) {
            return jsonResponse({ error: `dns upstream error (${resp.status})` }, 502);
        }
        const data = await resp.json() as { Status?: number; Answer?: DohRecord[]; Authority?: DohRecord[] };
        const mapRecords = (records: DohRecord[] | undefined) => (records || []).map((r) => ({
            name: r.name ?? null,
            type: r.type !== undefined ? (DNS_TYPE_NAMES[r.type] ?? String(r.type)) : null,
            ttl: r.TTL ?? null,
            data: r.data ?? null,
        }));
        return jsonResponse({
            name,
            type,
            status: data.Status ?? null,
            answers: mapRecords(data.Answer),
            authority: mapRecords(data.Authority),
        });
    } catch (e) {
        console.error('[GET /dns] lookup failed:', e);
        return jsonResponse({ error: 'dns lookup failed' }, 502);
    } finally {
        clearTimeout(timer);
    }
}

// ── MIME lookup ──────────────────────────────

const MIME_BY_EXT: Record<string, string> = {
    html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
    json: 'application/json', xml: 'application/xml', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv',
    yaml: 'text/yaml', yml: 'text/yaml', toml: 'application/toml', ics: 'text/calendar',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif', bmp: 'image/bmp', heic: 'image/heic',
    pdf: 'application/pdf', zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar',
    '7z': 'application/x-7z-compressed', wasm: 'application/wasm',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject',
    rss: 'application/rss+xml', atom: 'application/atom+xml',
};

/** GET /mime — 확장자↔MIME 타입 조회 */
export function handleMime(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const extRaw = params.get('ext');
    if (extRaw !== null) {
        const ext = extRaw.trim().toLowerCase().replace(/^\./, '');
        const mime = MIME_BY_EXT[ext];
        if (!mime) return jsonResponse({ error: `unknown extension: '${extRaw}'` }, 404);
        return jsonResponse({ ext, mime });
    }
    const mimeRaw = params.get('mime');
    if (mimeRaw !== null) {
        const mime = mimeRaw.trim().toLowerCase();
        const extensions = Object.entries(MIME_BY_EXT).filter(([, v]) => v === mime).map(([k]) => k);
        if (extensions.length === 0) return jsonResponse({ error: `unknown mime type: '${mimeRaw}'` }, 404);
        return jsonResponse({ mime, extensions });
    }
    return jsonResponse({ error: 'missing ext or mime parameter', usage: 'GET /mime?ext=json  |  GET /mime?mime=image/png' }, 400);
}
