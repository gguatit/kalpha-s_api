export interface Env {
    DEAD_DROP: KVNamespace;
    DEAD_DROP_DB: D1Database;
    API_KEY?: string;
    CORS_ALLOWED_ORIGINS?: string;
}
