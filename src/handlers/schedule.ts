import { jsonResponse } from '../helpers';

// ── Cron ──────────────────────────────────────

const MONTH_NAMES: Record<string, number> = {
    JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
    JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};
const DOW_NAMES: Record<string, number> = {
    SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};

function parseCronValue(token: string, names?: Record<string, number>): number | null {
    if (/^\d+$/.test(token)) return parseInt(token, 10);
    if (names) {
        const named = names[token.toUpperCase()];
        return named === undefined ? null : named;
    }
    return null;
}

function parseCronField(field: string, min: number, max: number, names?: Record<string, number>): Set<number> | null {
    const values = new Set<number>();
    for (const part of field.split(',')) {
        if (!part) return null;
        const [rangePart, stepStr] = part.split('/');
        if (stepStr !== undefined && !/^\d+$/.test(stepStr)) return null;
        const step = stepStr === undefined ? 1 : parseInt(stepStr, 10);
        if (step < 1) return null;
        let start: number;
        let end: number;
        if (rangePart === '*') {
            start = min;
            end = max;
        } else if (rangePart.includes('-')) {
            const [a, b] = rangePart.split('-');
            const left = parseCronValue(a, names);
            const right = parseCronValue(b, names);
            if (left === null || right === null || left > right) return null;
            start = left;
            end = right;
        } else {
            const value = parseCronValue(rangePart, names);
            if (value === null) return null;
            start = value;
            end = stepStr === undefined ? value : max;
        }
        if (start < min || end > max) return null;
        for (let v = start; v <= end; v += step) values.add(v);
    }
    return values.size > 0 ? values : null;
}

interface ZonedParts {
    year: number; month: number; day: number; hour: number; minute: number; second: number;
}

function partsInTimezone(ms: number, fmt: Intl.DateTimeFormat): ZonedParts {
    const parts: Record<string, number> = {};
    for (const p of fmt.formatToParts(new Date(ms))) {
        if (p.type !== 'literal') parts[p.type] = parseInt(p.value, 10);
    }
    return {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour % 24,
        minute: parts.minute,
        second: parts.second || 0,
    };
}

function timezoneOffsetAt(ms: number, fmt: Intl.DateTimeFormat): number {
    const p = partsInTimezone(ms, fmt);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
}

function zonedTimeToUtc(
    year: number, month: number, day: number, hour: number, minute: number, fmt: Intl.DateTimeFormat,
): number | null {
    const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
    let offset = timezoneOffsetAt(guess, fmt);
    let ts = guess - offset;
    const offset2 = timezoneOffsetAt(ts, fmt);
    if (offset2 !== offset) ts = guess - offset2;
    const check = partsInTimezone(ts, fmt);
    if (check.year !== year || check.month !== month || check.day !== day || check.hour !== hour || check.minute !== minute) {
        return null; // non-existent local time (DST gap)
    }
    return ts;
}

function pad2(n: number): string {
    return String(n).padStart(2, '0');
}

/** GET /cron — 5필드 크론식의 다음 n회 실행 시각(타임존 지원) */
export function handleCron(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const expr = params.get('expr');
    if (!expr) {
        return jsonResponse({
            error: 'missing expr parameter',
            usage: 'GET /cron?expr=*/15 * * * *&n=5&tz=UTC',
        }, 400);
    }
    const fields = expr.trim().split(/\s+/);
    if (fields.length !== 5) {
        return jsonResponse({ error: 'invalid cron expression (expected 5 fields: minute hour day-of-month month day-of-week)' }, 400);
    }
    const minutes = parseCronField(fields[0], 0, 59);
    const hours = parseCronField(fields[1], 0, 23);
    const doms = parseCronField(fields[2], 1, 31);
    const months = parseCronField(fields[3], 1, 12, MONTH_NAMES);
    const rawDows = parseCronField(fields[4], 0, 7, DOW_NAMES);
    if (!minutes || !hours || !doms || !months || !rawDows) {
        return jsonResponse({ error: 'invalid value in cron expression', expr: expr.trim() }, 400);
    }
    const dows = new Set<number>([...rawDows].map((v) => (v === 7 ? 0 : v)));

    let count = 5;
    const nRaw = params.get('n');
    if (nRaw !== null) {
        if (!/^\d+$/.test(nRaw)) return jsonResponse({ error: 'n must be an integer (1-20)' }, 400);
        count = parseInt(nRaw, 10);
        if (count < 1 || count > 20) return jsonResponse({ error: 'n must be between 1 and 20' }, 400);
    }
    const tz = params.get('tz') || 'UTC';
    let fmt: Intl.DateTimeFormat;
    try {
        fmt = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hourCycle: 'h23',
        });
    } catch {
        return jsonResponse({ error: `invalid tz parameter: '${tz}'` }, 400);
    }

    const now = Date.now();
    const start = partsInTimezone(now, fmt);
    const domWildcard = fields[2].startsWith('*');
    const dowWildcard = fields[4].startsWith('*');
    const sortedHours = [...hours].sort((a, b) => a - b);
    const sortedMinutes = [...minutes].sort((a, b) => a - b);
    const next: string[] = [];
    const local: string[] = [];

    for (let offset = 0; offset < 800 && next.length < count; offset++) {
        const dayDate = new Date(Date.UTC(start.year, start.month - 1, start.day + offset));
        const year = dayDate.getUTCFullYear();
        const month = dayDate.getUTCMonth() + 1;
        const day = dayDate.getUTCDate();
        const dow = dayDate.getUTCDay();
        if (!months.has(month)) continue;

        const domMatch = doms.has(day);
        const dowMatch = dows.has(dow);
        let dayOk: boolean;
        if (domWildcard && dowWildcard) dayOk = true;
        else if (domWildcard) dayOk = dowMatch;
        else if (dowWildcard) dayOk = domMatch;
        else dayOk = domMatch || dowMatch;
        if (!dayOk) continue;

        for (const hour of sortedHours) {
            for (const minute of sortedMinutes) {
                const ts = zonedTimeToUtc(year, month, day, hour, minute, fmt);
                if (ts === null || ts <= now) continue;
                next.push(new Date(ts).toISOString());
                local.push(`${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}`);
                if (next.length >= count) break;
            }
            if (next.length >= count) break;
        }
    }

    return jsonResponse({ expr: expr.trim(), timezone: tz, next, local });
}

// ── Holidays (KR) ─────────────────────────────

interface Holiday {
    date: string;
    name: string;
    substitute?: boolean;
}

const KR_HOLIDAYS: Record<number, Holiday[]> = {
    2025: [
        { date: '2025-01-01', name: '신정' },
        { date: '2025-01-28', name: '설날 연휴' },
        { date: '2025-01-29', name: '설날' },
        { date: '2025-01-30', name: '설날 연휴' },
        { date: '2025-03-01', name: '삼일절' },
        { date: '2025-03-03', name: '삼일절 대체공휴일', substitute: true },
        { date: '2025-05-05', name: '어린이날' },
        { date: '2025-05-05', name: '부처님오신날' },
        { date: '2025-05-06', name: '어린이날·부처님오신날 대체공휴일', substitute: true },
        { date: '2025-06-06', name: '현충일' },
        { date: '2025-08-15', name: '광복절' },
        { date: '2025-10-03', name: '개천절' },
        { date: '2025-10-05', name: '추석 연휴' },
        { date: '2025-10-06', name: '추석' },
        { date: '2025-10-07', name: '추석 연휴' },
        { date: '2025-10-08', name: '추석 연휴 대체공휴일', substitute: true },
        { date: '2025-10-09', name: '한글날' },
        { date: '2025-12-25', name: '기독탄신일' },
    ],
    2026: [
        { date: '2026-01-01', name: '신정' },
        { date: '2026-02-16', name: '설날 연휴' },
        { date: '2026-02-17', name: '설날' },
        { date: '2026-02-18', name: '설날 연휴' },
        { date: '2026-03-01', name: '삼일절' },
        { date: '2026-03-02', name: '삼일절 대체공휴일', substitute: true },
        { date: '2026-05-05', name: '어린이날' },
        { date: '2026-05-24', name: '부처님오신날' },
        { date: '2026-05-25', name: '부처님오신날 대체공휴일', substitute: true },
        { date: '2026-06-06', name: '현충일' },
        { date: '2026-08-15', name: '광복절' },
        { date: '2026-08-17', name: '광복절 대체공휴일', substitute: true },
        { date: '2026-09-24', name: '추석 연휴' },
        { date: '2026-09-25', name: '추석' },
        { date: '2026-09-26', name: '추석 연휴' },
        { date: '2026-09-28', name: '추석 연휴 대체공휴일', substitute: true },
        { date: '2026-10-03', name: '개천절' },
        { date: '2026-10-05', name: '개천절 대체공휴일', substitute: true },
        { date: '2026-10-09', name: '한글날' },
        { date: '2026-12-25', name: '기독탄신일' },
    ],
};

/** GET /holidays — 공휴일 목록 (KR 정적 데이터, 2025~2026) */
export function handleHolidays(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const yearRaw = params.get('year');
    const year = yearRaw ?? String(new Date().getUTCFullYear());
    if (!/^\d{4}$/.test(year)) return jsonResponse({ error: 'invalid year parameter' }, 400);
    const country = (params.get('country') || 'KR').toUpperCase();
    if (country !== 'KR') {
        return jsonResponse({ error: `unsupported country: '${country}'`, supported: ['KR'] }, 400);
    }
    const availableYears = Object.keys(KR_HOLIDAYS).map(Number).sort((a, b) => a - b);
    const list = KR_HOLIDAYS[parseInt(year, 10)];
    if (!list) {
        return jsonResponse({
            error: `no holiday data for year ${year}`,
            availableYears,
        }, 400);
    }
    return jsonResponse({ year: parseInt(year, 10), country, availableYears, holidays: list });
}
