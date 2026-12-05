export interface Env {
  DB: D1Database;
  REGISTER_LIMITER?: RateLimit;
  ADMIN_GITHUB_LOGINS: string;
  ALLOWED_ORIGINS: string;
  /** Dev only (.dev.vars): lets token "dev" act as this login, and only for localhost requests. */
  DEV_ADMIN_LOGIN?: string;
}
