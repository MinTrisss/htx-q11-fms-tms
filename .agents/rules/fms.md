# Basic FMS

- Application-owned implementation: `server/fms/`, `server/routes/fms.ts`, `server/providers/fms.ts`, `client/pages/fms/`; operational notes in `docs/BASIC-FMS.md`.
- Keep the existing SQLite database. Back up using SQLite's backup API before migrations. Never reset the database to install FMS.
- Preserve the shared person, normalized plate uniqueness, half-open driver assignment intervals and transactional badge history. Every public write must pass through authenticated, policy-bound business routes.
- Preserve native Users/Authorization, File Repository, Scheduler and Notification integrations. Do not add a commercial plugin, NocoBase 2 API, or duplicate plugin administration UI.
- Vietnamese is the default application language; date-only values stay `YYYY-MM-DD`, with `Asia/Ho_Chi_Minh` for expiration and scheduling.
- FMS roles are seeded once and remain editable. Assign users explicitly; never widen `member` or assign wildcard recipients.
- Schedule `fms.badge-expiry` ticks every minute and gates on the persisted local daily time because the installed public Scheduler service has no runtime resync API. Retain stable notification payloads and idempotency keys.
- Real-development browser tests create synthetic `E2E…` records. Track and clean only those exact fixture IDs; never remove unrelated user data or native notification history directly.
- ADSUN, fuel, mileage and TMS are outside this implementation.
