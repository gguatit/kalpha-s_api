-- Webhook Bin: temporary request-capture bins (TTL 1 hour).
CREATE TABLE IF NOT EXISTS webhook_bins (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_requests (
    id TEXT PRIMARY KEY,
    bin_id TEXT NOT NULL,
    method TEXT NOT NULL,
    headers TEXT NOT NULL,
    body TEXT NOT NULL,
    query TEXT NOT NULL DEFAULT '',
    received_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_bins_expires_at ON webhook_bins(expires_at);
CREATE INDEX IF NOT EXISTS idx_webhook_requests_bin_received ON webhook_requests(bin_id, received_at);
