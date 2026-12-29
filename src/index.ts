import type { Env } from './types';
import OPENAPI from './openapi';
import { DOCS_HTML } from './docs';
// @ts-ignore
import INDEX_HTML from './ui/index.html';
// @ts-ignore
import STYLE_CSS from './ui/style.css';
import { requireAuth } from './auth';
import { checkRateLimit } from './ratelimit';
import { handleIpFull, handleIpSimple } from './handlers/ip';
import { handleQr } from './handlers/qr';
import { handleEncode, handleDecode } from './handlers/encode';
import { handleSecurityHeaders } from './handlers/security';
import { handleEchCheck } from './handlers/ech';
import { MAX_MESSAGE_LENGTH, UUID_REGEX, getCorsHeaders, isOriginAllowed, jsonResponse, withCors } from './helpers';
import { handleEdgeForge } from './handlers/edgeforge';
import { handleTarpit, tarpitPaths } from './handlers/tarpit';
import { handleCidr, handleHash, handleHeaders, handleJwtDecode, handleTime, handleUuid } from './handlers/devtools';
import { handleCsp } from './handlers/csp';
import { handleTotp } from './handlers/totp';
import { handleCron, handleHolidays } from './handlers/schedule';
import { handleCsv, handleDiff, handleMarkdown, handleRegex } from './handlers/texttools';
import { handleNanoid, handlePassword, handleUlid } from './handlers/idgen';
import { handleDns, handleMime } from './handlers/net';
import { handlePasswordStrength, handleSri } from './handlers/secutils';
import { handleWebhookBinCreate, handleWebhookBinDelete, handleWebhookBinGet, handleWebhookCapture } from './handlers/webhook';

export type { Env };

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const respond = (response: Response): Response => withCors(request, env, response);

    // Preflight
    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('origin');
      if (origin && !isOriginAllowed(origin, env)) {
        return respond(jsonResponse({ error: 'origin not allowed' }, 403));
      }
      return new Response(null, { status: 204, headers: getCorsHeaders(request, env) });
    }

    // Tarpit (Honeypot) - 악성 봇 요청을 먼저 낚아채서 30초 대기시킵니다.
    if (tarpitPaths.includes(pathname)) {
      return respond(handleTarpit(request));
    }

    // Auth
    const authFail = requireAuth(request, env, pathname);
    if (authFail) return respond(authFail);

    // Rate Limiting
    const rateLimited = await checkRateLimit(request, env);
    if (rateLimited) return respond(rateLimited);

    // ─── Dead Drop API ───────────────────────────

    // POST /store — 메시지 저장
    if (request.method === 'POST' && pathname === '/store') {
      const contentType = (request.headers.get('content-type') || '').toLowerCase();

      let message = '';
      try {
        const raw = await request.text();
        const trimmed = raw.trim();

        if (contentType.includes('application/json')) {
          try {
            const parsed: unknown = JSON.parse(raw);
            if (typeof parsed === 'string') {
              message = parsed.trim();
            } else if (
              parsed &&
              typeof parsed === 'object' &&
              'message' in parsed &&
              typeof (parsed as { message?: unknown }).message === 'string'
            ) {
              message = ((parsed as { message: string }).message || '').trim();
            } else {
              return respond(jsonResponse({ error: 'invalid body' }, 400));
            }
          } catch {
            // 일부 클라이언트가 JSON content-type으로 plain text를 보내는 경우를 허용합니다.
            message = trimmed;
          }
        } else if (contentType.includes('application/x-www-form-urlencoded')) {
          const params = new URLSearchParams(raw);
          message = (params.get('message') || '').trim();
          if (!message) {
            message = trimmed;
          }
        } else {
          message = trimmed;
        }
      } catch (e) {
        console.error('[POST /store] body parse error:', e);
        return respond(jsonResponse({ error: 'invalid body' }, 400));
      }

      if (!message) {
        return respond(jsonResponse({ error: 'missing message' }, 400));
      }
      if (message.length > MAX_MESSAGE_LENGTH) {
        return respond(jsonResponse({ error: 'message too long' }, 413));
      }

      let ttlSeconds = 3600;
      const ttlRaw = url.searchParams.get('ttl') ?? request.headers.get('x-dead-drop-ttl');
      if (ttlRaw !== null) {
        if (!/^\d+$/.test(ttlRaw.trim())) {
          return respond(jsonResponse({ error: 'invalid ttl parameter (seconds, 60-86400)' }, 400));
        }
        ttlSeconds = parseInt(ttlRaw.trim(), 10);
        if (ttlSeconds < 60 || ttlSeconds > 86400) {
          return respond(jsonResponse({ error: 'ttl must be between 60 and 86400 seconds' }, 400));
        }
      }

      try {
        const id = crypto.randomUUID();
        const expiresAt = Date.now() + ttlSeconds * 1000;
        await env.DEAD_DROP_DB.prepare(
          'INSERT INTO dead_drops (id, message, expires_at) VALUES (?, ?, ?)'
        ).bind(id, message, expiresAt).run();
        // Best-effort cleanup so expired rows do not accumulate.
        try {
          await env.DEAD_DROP_DB.prepare('DELETE FROM dead_drops WHERE expires_at <= ?').bind(Date.now()).run();
        } catch (cleanupError) {
          console.error('[POST /store] cleanup error:', cleanupError);
        }

        const respHeaders = {
          'content-type': 'application/json',
          'Location': `${url.origin}/read/${id}`,
          'X-DeadDrop-Id': id,
        } as Record<string, string>;

        return respond(new Response(JSON.stringify({ id, expiresAt }), { status: 201, headers: respHeaders }));
      } catch (e) {
        console.error('[POST /store] storage error:', e);
        return respond(jsonResponse({ error: 'internal error' }, 500));
      }
    }

    // GET /read/:id — 메시지 읽기 & 삭제
    if (request.method === 'GET' && pathname.startsWith('/read/')) {
      try {
        const parts = pathname.split('/');
        const id = parts[parts.length - 1];
        if (!id) return respond(jsonResponse({ error: 'missing id' }, 400));
        if (!UUID_REGEX.test(id)) return respond(jsonResponse({ error: 'invalid id format' }, 400));

        const row = await env.DEAD_DROP_DB.prepare(
          'DELETE FROM dead_drops WHERE id = ? AND expires_at > ? RETURNING message'
        ).bind(id, Date.now()).first<{ message: string }>();
        if (!row || typeof row.message !== 'string') {
          return respond(jsonResponse({ error: 'not found or already read' }, 404));
        }

        return respond(jsonResponse({ message: row.message }, 200));
      } catch (e) {
        console.error('[GET /read] error:', e);
        return respond(jsonResponse({ error: 'internal error' }, 500));
      }
    }

    // ─── IP Info API ─────────────────────────────

    // GET /ip — 전체 IP 정보 (JSON)
    if (request.method === 'GET' && pathname === '/ip') {
      return respond(handleIpFull(request));
    }

    // GET /ip/simple — IP 주소만 (텍스트)
    if (request.method === 'GET' && pathname === '/ip/simple') {
      return respond(handleIpSimple(request));
    }

    // ─── QR Code API ─────────────────────────────

    // GET /qr — QR 코드 생성 (SVG 또는 JSON)
    if (request.method === 'GET' && pathname === '/qr') {
      return respond(handleQr(request));
    }

    // ─── Encode/Decode API ─────────────────────────

    // GET /encode — 인코딩
    if (request.method === 'GET' && pathname === '/encode') {
      return respond(handleEncode(request));
    }

    // GET /decode — 디코딩
    if (request.method === 'GET' && pathname === '/decode') {
      return respond(handleDecode(request));
    }

    // ─── Dev Tools API ─────────────────────────────

    // GET /hash — 해시/HMAC
    if (request.method === 'GET' && pathname === '/hash') {
      return respond(await handleHash(request));
    }

    // GET /uuid — UUID v4 생성
    if (request.method === 'GET' && pathname === '/uuid') {
      return respond(handleUuid(request));
    }

    // GET /jwt/decode — JWT 디코딩 (서명 검증 없음)
    if (request.method === 'GET' && pathname === '/jwt/decode') {
      return respond(handleJwtDecode(request));
    }

    // GET /cidr — CIDR 계산/IP 포함 여부
    if (request.method === 'GET' && pathname === '/cidr') {
      return respond(handleCidr(request));
    }

    // GET /time — 서버 시간/타임스탬프 변환
    if (request.method === 'GET' && pathname === '/time') {
      return respond(handleTime(request));
    }

    // GET /headers — 요청 헤더 에코
    if (request.method === 'GET' && pathname === '/headers') {
      return respond(handleHeaders(request));
    }

    // GET /cron — 크론식 다음 실행 시각
    if (request.method === 'GET' && pathname === '/cron') {
      return respond(handleCron(request));
    }

    // GET /holidays — 공휴일 목록 (KR)
    if (request.method === 'GET' && pathname === '/holidays') {
      return respond(handleHolidays(request));
    }

    // GET/POST /diff — 텍스트 diff
    if ((request.method === 'GET' || request.method === 'POST') && pathname === '/diff') {
      return respond(await handleDiff(request));
    }

    // GET/POST /markdown — 마크다운 변환
    if ((request.method === 'GET' || request.method === 'POST') && pathname === '/markdown') {
      return respond(await handleMarkdown(request));
    }

    // GET/POST /csv — CSV ↔ JSON
    if ((request.method === 'GET' || request.method === 'POST') && pathname === '/csv') {
      return respond(await handleCsv(request));
    }

    // GET /regex — 정규식 테스트
    if (request.method === 'GET' && pathname === '/regex') {
      return respond(handleRegex(request));
    }

    // GET /password — 랜덤 비밀번호/패스프레이즈
    if (request.method === 'GET' && pathname === '/password') {
      return respond(handlePassword(request));
    }

    // GET /password/strength — 비밀번호 강도 추정
    if (request.method === 'GET' && pathname === '/password/strength') {
      return respond(handlePasswordStrength(request));
    }

    // GET /ulid — ULID 생성
    if (request.method === 'GET' && pathname === '/ulid') {
      return respond(handleUlid(request));
    }

    // GET /nanoid — NanoID 생성
    if (request.method === 'GET' && pathname === '/nanoid') {
      return respond(handleNanoid(request));
    }

    // GET /dns — DNS 레코드 조회 (DoH)
    if (request.method === 'GET' && pathname === '/dns') {
      return respond(await handleDns(request));
    }

    // GET /mime — 확장자 ↔ MIME 타입
    if (request.method === 'GET' && pathname === '/mime') {
      return respond(handleMime(request));
    }

    // GET /sri — Subresource Integrity 문자열
    if (request.method === 'GET' && pathname === '/sri') {
      return respond(await handleSri(request));
    }

    // ─── Security API ──────────────────────────────

    // GET /security/headers — 보안 헤더 점검
    if (request.method === 'GET' && pathname === '/security/headers') {
      return respond(await handleSecurityHeaders(request));
    }

    // GET /security/ech — ECH 지원 여부 점검
    if (request.method === 'GET' && pathname === '/security/ech') {
      return respond(await handleEchCheck(request));
    }

    // GET/POST /security/csp — CSP 헤더 문자열 정적 분석
    if ((request.method === 'GET' || request.method === 'POST') && pathname === '/security/csp') {
      return respond(await handleCsp(request));
    }

    // GET /totp — base32 시크릿으로 TOTP 코드 계산
    if (request.method === 'GET' && pathname === '/totp') {
      return respond(await handleTotp(request));
    }

    // ─── EdgeForge (BETA) ──────────────────────────

    // GET or POST /edgeforge — 가짜 응답 생성
    if ((request.method === 'GET' || request.method === 'POST') && pathname === '/edgeforge') {
      return respond(await handleEdgeForge(request));
    }

    // ─── Webhook Bin API ───────────────────────────

    // POST /webhook/bin — Webhook Bin 생성 (1시간 유효)
    if (request.method === 'POST' && pathname === '/webhook/bin') {
      return respond(await handleWebhookBinCreate(request, env));
    }

    // GET/DELETE /webhook/bin/:id — 수신 요청 조회 / 삭제
    if (pathname.startsWith('/webhook/bin/')) {
      const binId = pathname.slice('/webhook/bin/'.length);
      if (binId && !binId.includes('/')) {
        if (request.method === 'GET') return respond(await handleWebhookBinGet(env, binId));
        if (request.method === 'DELETE') return respond(await handleWebhookBinDelete(env, binId));
      }
      return respond(jsonResponse({ error: 'not found' }, 404));
    }

    // ANY /webhook/:id — 들어온 요청을 그대로 기록
    if (pathname.startsWith('/webhook/')) {
      const binId = pathname.slice('/webhook/'.length);
      if (binId && !binId.includes('/')) {
        return respond(await handleWebhookCapture(request, env, binId));
      }
    }

    // ─── Docs ────────────────────────────────────

    // GET /openapi.json
    if (request.method === 'GET' && pathname === '/openapi.json') {
      return respond(new Response(JSON.stringify(OPENAPI), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }));
    }

    // GET / or /docs — Swagger UI
    if (request.method === 'GET' && pathname === '/docs') {
      return respond(new Response(DOCS_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }));
    }

    // GET / ??Landing Page
    if (request.method === 'GET' && pathname === '/') {
      return respond(new Response(INDEX_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }));
    }

    // Static Assets for UI
    if (request.method === 'GET' && pathname === '/assets/style.css') {
      return respond(new Response(STYLE_CSS, {
        status: 200,
        headers: { 'content-type': 'text/css; charset=utf-8' },
      }));
    }

    return respond(jsonResponse({ error: 'not found' }, 404));
  },
};
