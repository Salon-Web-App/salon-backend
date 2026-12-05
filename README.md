# salon-backend

API, admin backoffice and background worker for a makeup studio booking
platform. Customers book a service or package, verify by OTP, and can later
reschedule or cancel with their application ID. Staff manage everything from
the backoffice.

Related repos: [salon-frontend](https://github.com/Salon-Web-App/salon-frontend)
(customer site) and [salon-infra](https://github.com/Salon-Web-App/salon-infra)
(infrastructure).

## Stack

Node.js 22, Express 4, Prisma 5 with PostgreSQL 16, Redis 7, BullMQ, AdminJS 7,
pino. Tests use Jest and supertest against real Postgres and Redis containers.

## How it runs

One Docker image, three roles:

| Role    | Command                   | Notes                                                |
| ------- | ------------------------- | ---------------------------------------------------- |
| api     | `node src/server.js`      | port 3000, stateless, run 2+ replicas behind a proxy |
| worker  | `node src/jobs/worker.js` | BullMQ queues and cron schedules                     |
| migrate | `prisma migrate deploy`   | one-off, runs before api and worker start            |

```
proxy ─┬─ /api/*, /backoffice* ─► api (×N) ─┬─► PostgreSQL
       └─ /* ─► frontend                    ├─► Redis (sessions, rate limits, OTPs, queues)
                worker ──────────────────────┤
                                             └─► SMTP / Twilio / Cloudinary
```

- `GET /health` is liveness (no dependencies). `GET /ready` checks Postgres and
  Redis and returns 503 while the process is draining, so point load balancer
  health checks at `/ready`.
- On SIGTERM the API stops accepting traffic, finishes in-flight requests and
  exits within 25 seconds. Give it a stop timeout of at least 30 seconds.
- Logs are JSON on stdout with a request ID taken from `X-Request-Id` when the
  proxy sends one. Secrets, cookies and OTP codes are redacted.
- Sessions and rate limit counters live in Redis, so replicas need no sticky
  sessions.

## Running locally

Requires Docker with Compose v2 and `make`.

```bash
cp .env.example .env     # then fill in the values
make up                  # postgres, redis, migrations, api on :3000, worker (hot reload)
make seed                # sample data and the admin login from ADMIN_EMAIL / ADMIN_PASSWORD
make logs
```

The backoffice is at http://localhost:3000/backoffice. Email and SMS are
logged instead of sent unless `EMAIL_MODE=send` / `SMS_MODE=send` is set; in
development the OTP code appears in the API log.

To run the production images behind nginx the way they'd run behind a load
balancer (2 API replicas, worker, frontend), see [stack/README.md](stack/README.md).

## Configuration

The app exits at startup if any required variable is missing.

| Variable                                                               | Required       | Notes                                                   |
| ---------------------------------------------------------------------- | -------------- | ------------------------------------------------------- |
| `DATABASE_URL`                                                         | yes            | built by Compose from `POSTGRES_*` in dev               |
| `REDIS_URL`                                                            | yes            |                                                         |
| `ADMIN_SESSION_SECRET`, `JWT_SECRET`                                   | yes            | long random strings                                     |
| `FRONTEND_ORIGIN`                                                      | yes            | must be a full URL, used for CORS                       |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | yes            | image uploads                                           |
| `TRUST_PROXY`                                                          | behind a proxy | `1` for one hop, otherwise rate limits share one bucket |
| `COOKIE_SECURE`                                                        | behind HTTPS   | `true`                                                  |
| `EMAIL_MODE`, `SMS_MODE`                                               | no             | `log` (default) or `send`                               |
| `SMTP_*`, `EMAIL_FROM`, `TWILIO_*`                                     | when sending   | delivery credentials                                    |
| `BUSINESS_TZ`, `TZ`                                                    | no             | default `Asia/Kathmandu`                                |
| `LOG_LEVEL`, `SERVICE_NAME`                                            | no             |                                                         |

`.env.example` lists them all.

## Tests and checks

```bash
make test               # Jest against throwaway Postgres and Redis containers
npm run lint
npm run format:check
```

The test setup refuses to run unless the database name contains `test`,
because the tests truncate every table.

## Database changes

Schema changes go through Prisma migrations (`npx prisma migrate dev --name
<change>`). Migrations run as a separate step before a deploy and must stay
compatible with the previous image, because old and new replicas run side by
side during a rolling update.

## License

[MIT](LICENSE)
