export const OPENAPI = {
  openapi: '3.0.3',
  info: {
    title: "Kalpha's API",
    version: '0.4.0',
    description: "Kalpha's API — 실용적인 공개 API 모음. Dead Drop(일회성 비밀 메시지), IP 정보 조회, 인코딩, 해시·TOTP·CSP 분석 등 개발자 유틸리티를 제공합니다.\n\n📋 이용 안내: 본 API를 서비스에 사용하시려면 dev@kalpha.kr로 서비스명과 사용 방식을 알려주세요.",
  },
  servers: [
    { url: 'https://api.kalpha.kr', description: 'Production' },
  ],
  tags: [
    { name: 'Dead Drop', description: '한 번만 읽을 수 있는 임시 비밀 메시지 저장소' },
    { name: 'IP Info', description: '요청자의 IP 주소 및 지리 정보 조회' },
    { name: 'QR Code', description: 'QR 코드 생성 (SVG/JSON, WiFi·vCard·이메일 등 지원)' },
    { name: 'Encode/Decode', description: '다양한 형식의 인코딩/디코딩 (Base64, URL, HTML, Hex 등)' },
    { name: 'Security', description: '보안 관련 유틸리티 (헤더 점검, CSP 분석, TOTP)' },
    { name: 'Dev Tools', description: '개발자 유틸리티 (해시/HMAC, UUID, JWT 디코딩, CIDR, 시간, 헤더 에코)' },
    { name: 'Schedule', description: '크론식 해석·공휴일 조회' },
    { name: 'Text Tools', description: '텍스트 비교·변환 (diff, markdown, csv, regex)' },
    { name: 'Random & IDs', description: '안전한 랜덤 비밀번호·ULID·NanoID 생성' },
    { name: 'Network', description: 'DNS 레코드·MIME 타입 조회' },
    { name: 'Webhook Bin', description: '임시 Webhook 요청 수신함 (1시간 TTL, 최대 200건, 본문 32KB)' },
    { name: 'EdgeForge (BETA)', description: '가짜(Mock) JSON 응답 생성기' },
    { name: 'Tarpit', description: '악성 봇 지연용 허니팟 API' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'opaque' },
    },
    schemas: {
      StoreRequest: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message'],
      },
      StoreResponse: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          expiresAt: { type: 'integer', description: 'Expiry timestamp (epoch ms)' },
        },
        required: ['id'],
      },
      ReadResponse: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message'],
      },
      ErrorResponse: {
        type: 'object',
        properties: { error: { type: 'string' } },
        required: ['error'],
      },
      IpFullResponse: {
        type: 'object',
        properties: {
          ip: { type: 'string', example: '203.0.113.1' },
          country: { type: 'string', example: 'KR', nullable: true },
          city: { type: 'string', example: 'Seoul', nullable: true },
          region: { type: 'string', example: 'Seoul', nullable: true },
          regionCode: { type: 'string', example: '11', nullable: true },
          latitude: { type: 'number', example: 37.566, nullable: true },
          longitude: { type: 'number', example: 126.978, nullable: true },
          timezone: { type: 'string', example: 'Asia/Seoul', nullable: true },
          postalCode: { type: 'string', example: '04524', nullable: true },
          asn: { type: 'integer', example: 4766, nullable: true },
          isp: { type: 'string', example: 'Korea Telecom', nullable: true },
          continent: { type: 'string', example: 'AS', nullable: true },
          httpProtocol: { type: 'string', example: 'HTTP/2', nullable: true },
          tls: { type: 'string', example: 'TLSv1.3', nullable: true },
          userAgent: { type: 'string', nullable: true },
        },
      },
      EncodeResponse: {
        type: 'object',
        properties: {
          input: { type: 'string', example: 'hello' },
          format: { type: 'string', example: 'base64' },
          result: { type: 'string', example: 'aGVsbG8=' },
        },
        required: ['input', 'format', 'result'],
      },
      DecodeResponse: {
        type: 'object',
        properties: {
          input: { type: 'string', example: 'aGVsbG8=' },
          format: { type: 'string', example: 'base64' },
          result: { type: 'string', example: 'hello' },
        },
        required: ['input', 'format', 'result'],
      },
      SecurityHeaderResponse: {
        type: 'object',
        properties: {
          url: { type: 'string', example: 'https://example.com' },
          pageType: { type: 'string', enum: ['normal', 'bot_protection', 'error'], example: 'normal' },
          statusCode: { type: 'integer', example: 200 },
          score: { type: 'string', example: 'A+' },
          grade: { type: 'integer', example: 95 },
          headers: {
            type: 'object',
            properties: {
              'Content-Security-Policy': { type: 'string', nullable: true },
              'Strict-Transport-Security': { type: 'string', nullable: true },
              'X-Frame-Options': { type: 'string', nullable: true },
              'X-Content-Type-Options': { type: 'string', nullable: true },
              'Referrer-Policy': { type: 'string', nullable: true },
              'Permissions-Policy': { type: 'string', nullable: true },
              'Cross-Origin-Embedder-Policy': { type: 'string', nullable: true },
              'Cross-Origin-Opener-Policy': { type: 'string', nullable: true },
              'Cross-Origin-Resource-Policy': { type: 'string', nullable: true },
              'Server': { type: 'string', nullable: true },
              'X-Powered-By': { type: 'string', nullable: true },
            },
          },
          analysis: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                header: { type: 'string' },
                status: { type: 'string', enum: ['excellent', 'good', 'warning', 'danger', 'info'] },
                message: { type: 'string' },
              },
            },
          },
        },
        required: ['url', 'score', 'grade', 'headers', 'analysis'],
      },
      EchCheckResponse: {
        type: 'object',
        properties: {
          echActive: { type: 'boolean', nullable: true, description: 'Whether ECH is active on the connection (null if undetectable)' },
          echCapable: { type: 'boolean', example: true, description: 'Whether the connection supports ECH (requires TLS 1.3)' },
          tlsVersion: { type: 'string', example: 'TLSv1.3', nullable: true },
          tlsCipher: { type: 'string', example: 'TLS_AES_128_GCM_SHA256', nullable: true },
          httpProtocol: { type: 'string', example: 'HTTP/2', nullable: true },
          clientIp: { type: 'string', example: '203.0.113.1', nullable: true },
          colo: { type: 'string', example: 'ICN', nullable: true, description: 'Cloudflare datacenter code' },
          echIndicators: { type: 'array', items: { type: 'string' }, nullable: true, description: 'Raw ECH-related cf properties if found' },
          message: { type: 'string', example: 'TLS 1.3 연결로 ECH 사용이 가능합니다.' },
        },
        required: ['echActive', 'echCapable', 'tlsVersion', 'message'],
      },
      TarpitResponse: {
        type: 'string',
        description: '악성 봇의 연결을 끊지 않고 1초마다 무의미한 JSON 스트림 데이터를 계속 보냅니다.'
      }
    },
    'x-implementation': {
      description: '런타임/구현 관련 메타',
      ttlSeconds: 3600,
      deleteOnRead: true,
      maxMessageLength: 10000,
      responseHeaders: ['Location', 'X-DeadDrop-Id'],
    },
  },
  paths: {
    // ── Dead Drop ──
    '/store': {
      post: {
        tags: ['Dead Drop'],
        summary: 'Store a secret message',
        description: 'Stores a message and returns a single-use id. Accepts JSON `{message}` or plain text body.',
        parameters: [
          { name: 'ttl', in: 'query', description: 'TTL in seconds (60-86400, default 3600). Also accepts X-Dead-Drop-TTL header.', schema: { type: 'integer', default: 3600 } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/StoreRequest' } },
            'text/plain': { schema: { type: 'string' } },
          },
        },
        responses: {
          '201': {
            description: 'Created',
            headers: {
              Location: { description: 'URL to read the message', schema: { type: 'string' } },
              'X-DeadDrop-Id': { description: 'Short id', schema: { type: 'string' } },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/StoreResponse' },
                examples: { id: { value: { id: 'abc-123' } } },
              },
            },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '413': { description: 'Payload Too Large', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
        security: [{ bearerAuth: [] }],
      },
    },
    '/read/{id}': {
      get: {
        tags: ['Dead Drop'],
        summary: 'Read and consume a message',
        description: 'Reads a message by id and immediately deletes it (single-use). Returns 404 if the id does not exist or was already read.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ReadResponse' },
                examples: { msg: { value: { message: 'hello world' } } },
              },
            },
          },
          '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '404': { description: 'Not Found or already read', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
        security: [{ bearerAuth: [] }],
      },
    },
    // ── IP Info ──
    '/ip': {
      get: {
        tags: ['IP Info'],
        summary: 'Get full IP information',
        description: 'Returns the requester\'s IP address along with geolocation, ISP, timezone, and connection details. All data is provided by Cloudflare edge network — no external API calls.',
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/IpFullResponse' },
              },
            },
          },
        },
      },
    },
    '/ip/simple': {
      get: {
        tags: ['IP Info'],
        summary: 'Get IP address only',
        description: 'Returns the requester\'s IP address as plain text. Useful for scripts and CLI tools (e.g. `curl https://api.kalpha.kr/ip/simple`).',
        responses: {
          '200': {
            description: 'OK',
            content: {
              'text/plain': {
                schema: { type: 'string', example: '203.0.113.1' },
              },
            },
          },
        },
      },
    },
    // ── QR Code ──
    '/qr': {
      get: {
        tags: ['QR Code'],
        summary: 'Generate a QR code',
        description: 'Generates a QR code as SVG image or JSON matrix. Supports structured data types: WiFi, vCard, email, phone, SMS, geo coordinates.',
        parameters: [
          { name: 'data', in: 'query', description: 'Text or URL to encode (required unless using a structured type)', schema: { type: 'string' } },
          { name: 'type', in: 'query', description: 'Structured data type', schema: { type: 'string', enum: ['text', 'wifi', 'email', 'phone', 'sms', 'geo', 'vcard'] } },
          { name: 'format', in: 'query', description: 'Output format (default: svg)', schema: { type: 'string', enum: ['svg', 'json'], default: 'svg' } },
          { name: 'size', in: 'query', description: 'Image size in pixels (50-1000, default: 300)', schema: { type: 'integer', default: 300 } },
          { name: 'color', in: 'query', description: 'QR code color (default: #000000)', schema: { type: 'string', default: '#000000' } },
          { name: 'bg', in: 'query', description: 'Background color (default: #ffffff)', schema: { type: 'string', default: '#ffffff' } },
          { name: 'ecl', in: 'query', description: 'Error correction level', schema: { type: 'string', enum: ['L', 'M', 'Q', 'H'], default: 'M' } },
          { name: 'margin', in: 'query', description: 'Quiet zone margin in modules (0-10, default: 2)', schema: { type: 'integer', default: 2 } },
          { name: 'ssid', in: 'query', description: 'WiFi SSID (type=wifi)', schema: { type: 'string' } },
          { name: 'password', in: 'query', description: 'WiFi password (type=wifi)', schema: { type: 'string' } },
          { name: 'name', in: 'query', description: 'Contact name (type=vcard)', schema: { type: 'string' } },
        ],
        responses: {
          '200': {
            description: 'QR code generated',
            content: {
              'image/svg+xml': { schema: { type: 'string' } },
              'application/json': { schema: { type: 'object' } },
            },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    // ── Encode/Decode ──
    '/encode': {
      get: {
        tags: ['Encode/Decode'],
        summary: 'Encode text',
        description: 'Encodes the given text using the specified format. Supported formats: base64, base64url, base32, url, html, hex, unicode, rot13.',
        parameters: [
          { name: 'text', in: 'query', required: true, description: 'Text to encode', schema: { type: 'string' } },
          { name: 'format', in: 'query', required: true, description: 'Encoding format', schema: { type: 'string', enum: ['base64', 'base64url', 'base32', 'url', 'html', 'hex', 'unicode', 'rot13'] } },
        ],
        responses: {
          '200': {
            description: 'Encoded result',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/EncodeResponse' } } },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '413': { description: 'Payload Too Large', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/decode': {
      get: {
        tags: ['Encode/Decode'],
        summary: 'Decode data',
        description: 'Decodes the given data using the specified format. Supported formats: base64, base64url, base32, url, html, hex, unicode, rot13.',
        parameters: [
          { name: 'data', in: 'query', required: true, description: 'Data to decode', schema: { type: 'string' } },
          { name: 'format', in: 'query', required: true, description: 'Decoding format', schema: { type: 'string', enum: ['base64', 'base64url', 'base32', 'url', 'html', 'hex', 'unicode', 'rot13'] } },
        ],
        responses: {
          '200': {
            description: 'Decoded result',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/DecodeResponse' } } },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '413': { description: 'Payload Too Large', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    // ── Security ──
    '/security/headers': {
      get: {
        tags: ['Security'],
        summary: 'Analyze security headers of a URL',
        description: 'Fetches the target URL and analyzes various security-related HTTP headers to calculate a safety score.',
        parameters: [
          { name: 'url', in: 'query', required: true, description: 'Target URL to analyze (must include http/https)', schema: { type: 'string' } },
        ],
        responses: {
          '200': {
            description: 'Security analysis result',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/SecurityHeaderResponse' } } },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/security/ech': {
      get: {
        tags: ['Security'],
        summary: 'Check if your client connection uses ECH',
        description: 'Inspects the TLS connection from the requesting client to determine whether ECH (Encrypted Client Hello) is active, and whether the connection is capable of supporting ECH (requires TLS 1.3). No parameters needed — simply request this endpoint to check your own connection.',
        responses: {
          '200': {
            description: 'ECH check result',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/EchCheckResponse' } } },
          },
        },
      },
    },
    '/security/csp': {
      get: {
        tags: ['Security'],
        summary: 'Analyze a CSP policy string',
        description: 'Parses a Content-Security-Policy header value and reports risky directives (unsafe-inline, unsafe-eval, wildcards, missing directives) with a score. No network requests are made.',
        parameters: [
          { name: 'policy', in: 'query', required: true, description: 'CSP header value', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'CSP analysis', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
      post: {
        tags: ['Security'],
        summary: 'Analyze a CSP policy string (POST)',
        description: 'Same as GET. Send `{"policy":"..."}` (JSON) or the raw CSP string as text/plain.',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { type: 'object', properties: { policy: { type: 'string' } } } },
            'text/plain': { schema: { type: 'string' } },
          },
        },
        responses: {
          '200': { description: 'CSP analysis', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/totp': {
      get: {
        tags: ['Security'],
        summary: 'Generate a TOTP code from a base32 secret',
        description: 'Computes an RFC 6238 TOTP code using WebCrypto HMAC. Supports SHA-1/SHA-256/SHA-512 and custom digits/period/time.',
        parameters: [
          { name: 'secret', in: 'query', required: true, description: 'Base32-encoded TOTP secret', schema: { type: 'string' } },
          { name: 'digits', in: 'query', description: 'Code length (6-8, default 6)', schema: { type: 'integer', enum: [6, 7, 8], default: 6 } },
          { name: 'period', in: 'query', description: 'Time step in seconds (1-300, default 30)', schema: { type: 'integer', default: 30 } },
          { name: 'algorithm', in: 'query', description: 'HMAC hash algorithm', schema: { type: 'string', enum: ['sha1', 'sha256', 'sha512'], default: 'sha1' } },
          { name: 'time', in: 'query', description: 'Optional unix time (seconds or milliseconds) to evaluate', schema: { type: 'number' } },
        ],
        responses: {
          '200': {
            description: 'TOTP code',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    code: { type: 'string', example: '287082' },
                    digits: { type: 'integer' },
                    period: { type: 'integer' },
                    algorithm: { type: 'string' },
                    counter: { type: 'string' },
                    remaining: { type: 'integer' },
                    time: { type: 'number' },
                  },
                },
              },
            },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    // ── Dev Tools ──
    '/hash': {
      get: {
        tags: ['Dev Tools'],
        summary: 'Compute SHA hash or HMAC',
        description: 'Computes SHA-1/SHA-256/SHA-384/SHA-512 digest (or HMAC when `key` is provided) of the text. Output is hex (default) or base64.',
        parameters: [
          { name: 'text', in: 'query', required: true, description: 'Input text', schema: { type: 'string' } },
          { name: 'algo', in: 'query', description: 'Hash algorithm (default: sha256)', schema: { type: 'string', enum: ['sha1', 'sha256', 'sha384', 'sha512'], default: 'sha256' } },
          { name: 'encoding', in: 'query', description: 'Output encoding (default: hex)', schema: { type: 'string', enum: ['hex', 'base64'], default: 'hex' } },
          { name: 'key', in: 'query', description: 'Optional HMAC key', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Digest', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/uuid': {
      get: {
        tags: ['Dev Tools'],
        summary: 'Generate UUID v4 values',
        parameters: [
          { name: 'count', in: 'query', description: 'Number of UUIDs to generate (1-100, default 1)', schema: { type: 'integer', default: 1 } },
        ],
        responses: {
          '200': {
            description: 'UUIDs',
            content: {
              'application/json': {
                schema: { type: 'object', properties: { uuids: { type: 'array', items: { type: 'string', example: '9b2f...' } } } },
              },
            },
          },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/jwt/decode': {
      get: {
        tags: ['Dev Tools'],
        summary: 'Decode a JWT without verifying the signature',
        description: 'Base64url-decodes the JWT header and payload. Does NOT verify the signature (`verified: false`).',
        parameters: [
          { name: 'token', in: 'query', required: true, description: 'JWT string', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Decoded JWT', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/cidr': {
      get: {
        tags: ['Dev Tools'],
        summary: 'Calculate CIDR range (IPv4/IPv6) and test an IP',
        parameters: [
          { name: 'cidr', in: 'query', required: true, description: 'CIDR notation, e.g. 192.168.1.0/24', schema: { type: 'string' } },
          { name: 'ip', in: 'query', description: 'Optional IP address to test for membership', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'CIDR information', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/time': {
      get: {
        tags: ['Dev Tools'],
        summary: 'Server time and timestamp conversion',
        parameters: [
          { name: 'ts', in: 'query', description: 'Unix timestamp (seconds or milliseconds) to convert', schema: { type: 'number' } },
          { name: 'tz', in: 'query', description: 'Optional IANA timezone for local formatting (e.g. Asia/Seoul)', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Current or converted time', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/headers': {
      get: {
        tags: ['Dev Tools'],
        summary: 'Echo request headers as JSON',
        responses: {
          '200': { description: 'Request headers', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/sri': {
      get: {
        tags: ['Security'],
        summary: 'Generate a Subresource Integrity (SRI) string',
        description: 'Computes the base64 digest of `text` and returns an integrity attribute value (e.g. `sha384-...`).',
        parameters: [
          { name: 'text', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'algo', in: 'query', schema: { type: 'string', enum: ['sha256', 'sha384', 'sha512'], default: 'sha384' } },
        ],
        responses: {
          '200': { description: 'SRI string', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/password/strength': {
      get: {
        tags: ['Security'],
        summary: 'Estimate password strength and entropy',
        parameters: [
          { name: 'password', in: 'query', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Strength analysis', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/cron': {
      get: {
        tags: ['Schedule'],
        summary: 'Parse a cron expression and list the next run times',
        parameters: [
          { name: 'expr', in: 'query', required: true, description: '5-field cron expression (minute hour dom month dow)', schema: { type: 'string' } },
          { name: 'n', in: 'query', description: 'Number of next runs to return (1-20, default 5)', schema: { type: 'integer', default: 5 } },
          { name: 'tz', in: 'query', description: 'IANA timezone (default UTC)', schema: { type: 'string', default: 'UTC' } },
        ],
        responses: {
          '200': { description: 'Next run times', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/holidays': {
      get: {
        tags: ['Schedule'],
        summary: 'List public holidays (KR static data)',
        parameters: [
          { name: 'year', in: 'query', description: 'Year (available: 2025, 2026; default current year)', schema: { type: 'integer' } },
          { name: 'country', in: 'query', description: 'Country code (currently KR only)', schema: { type: 'string', default: 'KR' } },
        ],
        responses: {
          '200': { description: 'Holiday list', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request / unsupported country or year', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/diff': {
      get: {
        tags: ['Text Tools'],
        summary: 'Unified diff of two texts',
        parameters: [
          { name: 'a', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'b', in: 'query', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Diff result', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
      post: {
        tags: ['Text Tools'],
        summary: 'Unified diff of two texts (POST)',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } } } } },
        responses: {
          '200': { description: 'Diff result', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/markdown': {
      get: {
        tags: ['Text Tools'],
        summary: 'Convert Markdown to HTML or plain text',
        parameters: [
          { name: 'text', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['html', 'plain'], default: 'html' } },
        ],
        responses: {
          '200': { description: 'Converted text', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
      post: {
        tags: ['Text Tools'],
        summary: 'Convert Markdown to HTML or plain text (POST raw text or JSON)',
        requestBody: { required: true, content: { 'text/plain': { schema: { type: 'string' } }, 'application/json': { schema: { type: 'object', properties: { text: { type: 'string' } } } } } },
        responses: {
          '200': { description: 'Converted text', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/csv': {
      get: {
        tags: ['Text Tools'],
        summary: 'Parse CSV into JSON',
        parameters: [
          { name: 'data', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'header', in: 'query', description: 'Treat first row as header (default true)', schema: { type: 'boolean', default: true } },
        ],
        responses: {
          '200': { description: 'Parsed rows', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
      post: {
        tags: ['Text Tools'],
        summary: 'Convert JSON rows to CSV or parse {"csv":"..."}',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { rows: { type: 'array', items: {} }, csv: { type: 'string' } } } } } },
        responses: {
          '200': { description: 'CSV or parsed rows', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/regex': {
      get: {
        tags: ['Text Tools'],
        summary: 'Test a regular expression against an input',
        parameters: [
          { name: 'pattern', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'input', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'flags', in: 'query', description: 'Regex flags (g i m s u y)', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Matches', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/password': {
      get: {
        tags: ['Random & IDs'],
        summary: 'Generate a secure random password or passphrase',
        parameters: [
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['random', 'passphrase'], default: 'random' } },
          { name: 'length', in: 'query', description: 'Password length (8-128, default 16)', schema: { type: 'integer', default: 16 } },
          { name: 'lower', in: 'query', schema: { type: 'boolean', default: true } },
          { name: 'upper', in: 'query', schema: { type: 'boolean', default: true } },
          { name: 'digits', in: 'query', schema: { type: 'boolean', default: true } },
          { name: 'symbols', in: 'query', schema: { type: 'boolean', default: true } },
          { name: 'words', in: 'query', description: 'Passphrase word count (3-12, default 6)', schema: { type: 'integer', default: 6 } },
          { name: 'sep', in: 'query', description: 'Passphrase separator (default -)', schema: { type: 'string', default: '-' } },
        ],
        responses: {
          '200': { description: 'Generated password/passphrase', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/ulid': {
      get: {
        tags: ['Random & IDs'],
        summary: 'Generate ULIDs',
        parameters: [{ name: 'count', in: 'query', schema: { type: 'integer', default: 1 } }],
        responses: { '200': { description: 'ULIDs', content: { 'application/json': { schema: { type: 'object' } } } } },
      },
    },
    '/nanoid': {
      get: {
        tags: ['Random & IDs'],
        summary: 'Generate NanoIDs',
        parameters: [
          { name: 'size', in: 'query', schema: { type: 'integer', default: 21 } },
          { name: 'count', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'alphabet', in: 'query', description: 'Custom alphabet (2-64 unique chars)', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'NanoIDs', content: { 'application/json': { schema: { type: 'object' } } } } },
      },
    },
    '/dns': {
      get: {
        tags: ['Network'],
        summary: 'Look up DNS records via Cloudflare DoH',
        parameters: [
          { name: 'name', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'PTR', 'SRV'], default: 'A' } },
        ],
        responses: {
          '200': { description: 'DNS records', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '502': { description: 'DNS upstream error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/mime': {
      get: {
        tags: ['Network'],
        summary: 'Look up MIME type by extension or extension by MIME type',
        parameters: [
          { name: 'ext', in: 'query', description: 'File extension (e.g. json)', schema: { type: 'string' } },
          { name: 'mime', in: 'query', description: 'MIME type (e.g. image/png)', schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'MIME lookup result', content: { 'application/json': { schema: { type: 'object' } } } },
          '400': { description: 'Bad Request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '404': { description: 'Not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    // ── Webhook Bin ──
    '/webhook/bin': {
      post: {
        tags: ['Webhook Bin'],
        summary: 'Create a temporary webhook capture bin (1 hour TTL)',
        responses: {
          '201': {
            description: 'Created bin',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    url: { type: 'string', example: 'https://api.kalpha.kr/webhook/abc123' },
                    view: { type: 'string', example: 'https://api.kalpha.kr/webhook/bin/abc123' },
                    createdAt: { type: 'integer' },
                    expiresAt: { type: 'integer' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/webhook/bin/{id}': {
      get: {
        tags: ['Webhook Bin'],
        summary: 'List requests received by a bin',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Bin and captured requests', content: { 'application/json': { schema: { type: 'object' } } } },
          '404': { description: 'Bin not found or expired', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
      delete: {
        tags: ['Webhook Bin'],
        summary: 'Delete a bin and its requests',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Deleted', content: { 'application/json': { schema: { type: 'object' } } } },
          '404': { description: 'Bin not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/webhook/{id}': {
      post: {
        tags: ['Webhook Bin'],
        summary: 'Send a request to a webhook bin (any HTTP method accepted)',
        description: 'Captures the request method, headers, query string and body (truncated at 32KB). Any HTTP method is accepted.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Captured', content: { 'application/json': { schema: { type: 'object' } } } },
          '404': { description: 'Bin not found or expired', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '429': { description: 'Bin is full (200 requests)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    // ── EdgeForge (BETA) ──
    '/edgeforge': {
      get: {
        tags: ['EdgeForge (BETA)'],
        summary: 'Generate a mock JSON response',
        description: 'Returns a customizable JSON response for testing purposes. You can specify the HTTP status, delay, and JSON payload.',
        parameters: [
          { name: 'status', in: 'query', description: 'HTTP status code to return (default: 200)', schema: { type: 'integer', default: 200 } },
          { name: 'delay', in: 'query', description: 'Network delay in milliseconds (max: 10000)', schema: { type: 'integer', default: 0 } },
          { name: 'body', in: 'query', description: 'Custom JSON payload to return', schema: { type: 'string' } },
        ],
        responses: {
          'default': {
            description: 'Mocked response with the requested parameters',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
      post: {
        tags: ['EdgeForge (BETA)'],
        summary: 'Generate a mock JSON response',
        description: 'Alternative method to generate a customizable JSON response (same as GET).',
        parameters: [
          { name: 'status', in: 'query', description: 'HTTP status code to return (default: 200)', schema: { type: 'integer', default: 200 } },
          { name: 'delay', in: 'query', description: 'Network delay in milliseconds (max: 10000)', schema: { type: 'integer', default: 0 } },
        ],
        responses: {
          'default': {
            description: 'Mocked response with the requested parameters',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    // ── Tarpit ──
    '/.env': {
      get: {
        tags: ['Tarpit'],
        summary: 'API Tarpit (Honeypot)',
        description: '악성 봇과 스캐너를 묶어두기 위한 엔드포인트입니다. `/.env` 외에도 `/wp-admin`, `/.git/config` 등 자주 스캔되는 60여 개의 취약점 경로에 접속할 경우 작동하며 30초 동안 1초 간격으로 무의미한 데이터를 흘려보냅니다.',
        responses: {
          '200': {
            description: 'Endless dummy JSON stream',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/TarpitResponse' } } },
          },
        },
      },
    },
  },
  'x-design': {
    ui: { docsPage: '/docs', cssServedInline: true },
    policies: {
      defaultTTLSeconds: 3600,
      maxMessageLength: 10000,
      rateLimit: { requestsPerMinute: 60 },
    },
  },
};

export default OPENAPI;
