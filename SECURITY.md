# Security and deployment hardening

- Passwords use `scrypt` with random salts. Sessions are signed, HTTP-only, `SameSite=Strict`, and use the `Secure` flag in production.
- Mutating routes require same-origin requests, authenticated server sessions, and specific RBAC permissions.
- Backend-console access can require a separate scrypt-hashed password. Its signed HTTP-only cookie is bound to the user and password version; failed attempts are locked for 15 minutes after five failures. Temporary permission grants are time-bounded, branch-scoped, and audited on issue and revocation.
- Route handlers use parameterized SQL. Business writes are wrapped in PostgreSQL transactions and audit records are written with the action.
- Baseline headers are configured in `next.config.mjs`; middleware supplies a basic per-IP request limiter.
- Set environment variables through a secret store. Never commit `.env.local`, production passwords, session secrets, or database URLs.
- Deploy behind HTTPS, reverse proxy/CDN/WAF, distributed rate limiting, managed PostgreSQL, backups, monitoring, and log retention. The in-process limiter does not provide DDoS protection across application instances.
- Configure a database role with only application database privileges. Use TLS for application-to-database connections in production.
- Dependency audit checked on 2026-10-14: the installed Next.js 15.5.27 dependency tree reports **zero known vulnerabilities** in both `npm audit --json` and `npm audit --omit=dev --json`. This is a current advisory-registry result, not proof of application security. Continue checking the locked dependency tree before deployment; do not apply a forced major upgrade without reviewing compatibility and running the relevant regression checks.
