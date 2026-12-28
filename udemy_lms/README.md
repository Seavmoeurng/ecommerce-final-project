# udemy_lms

Udemy-class E-Commerce & LMS platform built with a strict Microservices Architecture.

## Architecture

| Service | Stack | Port | Database / Store |
| :--- | :--- | :--- | :--- |
| `gateway` | Nginx Reverse Proxy (`/api/v1`) | `8000` | — |
| `identity-service` | FastAPI, SQLAlchemy (async), Alembic | `8001` | `identity_db` (PostgreSQL), Redis |
| `catalog-service` | FastAPI, SQLAlchemy (async), Alembic | `8002` | `catalog_db` (PostgreSQL), Redis |
| `order-payment-service` | FastAPI, SQLAlchemy (async), Stripe SDK | `8003` | `order_db` (PostgreSQL), Redis |
| `learning-engagement-service` | FastAPI, ReportLab PDF, MinIO | `8004` | `learning_db` (PostgreSQL), Redis |
| `media-worker-service` | Go 1.22 (gRPC & HTTP), FFmpeg HLS | `8005` / `8006` | MinIO, Redis |
| `frontend` | Next.js 15 (App Router), TypeScript, Tailwind | `3000` | — |

Supporting infrastructure: PostgreSQL 16 (4 isolated databases), Redis 7, RabbitMQ 3, and MinIO (`raw-videos`, `hls-streams`, `thumbnails`, `certificates`).

## Requirements

- **Docker Desktop** (Docker Engine + Docker Compose v2)
- **8 GB+ RAM** (16 GB recommended) and **6–10 GB free disk space**

## Quick Start

```bash
cp .env.example .env
docker compose up --build -d --wait
```

- **Web App**: http://localhost:3000
- **API Gateway**: http://localhost:8000/api/v1 (Health: http://localhost:8000/health)
- **MinIO Console**: http://localhost:9001 (`minioadmin` / `minioadmin123`)
- **RabbitMQ Management**: http://localhost:15672 (`udemy_mq` / `udemy_mq_pass`)

### Seeded Accounts & Coupons

| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | `admin@udemy-clone.local` | `Admin123!` |
| Instructor | `instructor1@udemy-clone.local` / `instructor2@udemy-clone.local` | `Teach123!` |
| Student | `student1@udemy-clone.local` / `student2@udemy-clone.local` | `Learn123!` |

- `WELCOME50` — 50% off (organic, 37% instructor share)
- `INSTRUCTOR97` — 30% off (referral, 97% instructor share)

### Demo Videos

The seeded courses are created without video files. With the stack running, give every seeded video lecture a playable demo clip:

```bash
pip install httpx
python scripts/seed_demo_videos.py                    # generates a 30s test clip (needs ffmpeg)
python scripts/seed_demo_videos.py --video lesson.mp4 # or use your own MP4
```

Lectures that already have a video are skipped. Lecture durations are updated to match the clip.

### Course Images & PDF Guides

The seeded courses' images and study guides live in `infra/minio/thumbnails` and are copied into MinIO by the `minio-init` container each time the stack starts. The course images are thumbnails of the YouTube videos used as sample lectures and belong to their creators.

### Payments

`PAYMENT_SANDBOX_MODE=true` (default) enables the no-money Sandbox payment button. Set it to `false`, together with `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, to accept Stripe payments only. Once a webhook secret is set, unsigned webhooks are rejected.

**KHQR** is set with `KHQR_MODE`:

| Mode | What it does |
| :--- | :--- |
| `simulated` (default) | Shows a KHQR code marked DEMO with a "Simulate scan and pay" button. No real money moves. |
| `live` | Shows a real code for `BAKONG_ACCOUNT_ID` and asks the Bakong Open API whether it was paid. Needs `BAKONG_API_TOKEN` too. |
| `off` | Hides KHQR. |

### Production Settings

`APP_ENV=development` (default) accepts the values in `.env.example`. With `APP_ENV=production` a service stops at startup when:

- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` or `INTERNAL_API_TOKEN` contains `dev_` or `placeholder`, or is shorter than 32 bytes
- `PAYMENT_SANDBOX_MODE=true` or `KHQR_MODE=simulated`

Make a strong secret with `openssl rand -hex 32`. These checks do not cover the PostgreSQL, Redis, RabbitMQ and MinIO passwords; change those too.

### Internal Calls Between Services

Services send `INTERNAL_API_TOKEN` when they call each other: as the `X-Internal-Token` header on `/api/v1/internal/*` and as `x-internal-token` gRPC metadata on port `8005`. A missing or wrong token gets `401` (gRPC `Unauthenticated`). The gateway does not route `/api/v1/internal/*`. When you change the token, restart all the services together.

### Events Between Services

`order-payment-service` saves `OrderPaid` and `OrderRefunded` in its `outbox_events` table in the same transaction as the payment or refund, and a relay sends them to RabbitMQ. If RabbitMQ is down they wait and are sent when it returns. An event that RabbitMQ rejects 20 times is logged as an error and kept. After fixing the cause, send it again with `UPDATE outbox_events SET attempts = 0 WHERE published_at IS NULL;` in `order_db`. An event can arrive twice, so consumers must accept repeats.

### Moving JWT to Asymmetric Keys

Access tokens are signed with HS256, so every service that checks a token holds the same secret and could also create one. With EdDSA (or RS256) only `identity-service` can sign. To move without signing anyone out:

1. **Create a key pair.** Give the private key to `identity-service` only. Publish the public key at `/.well-known/jwks.json` in `identity-service`, with a `kid` for each key.
2. **Teach every service to check both.** Pick the key by the token's `alg` and `kid`: HS256 with the old secret, EdDSA with the public key. Bind each algorithm to its own key and never pass one key to a mixed list of algorithms, or an attacker can sign an HS256 token with the public key as the secret. In Python this needs `PyJWT[crypto]` and `PyJWKClient` (it caches the keys); in Go use `jwt.WithValidMethods`.
3. **Switch signing.** `identity-service` signs new access tokens with the private key and sets `kid`.
4. **Remove HS256** after one `JWT_ACCESS_TTL` has passed, and delete `JWT_ACCESS_SECRET` from the other services. `media-worker-service` also signs its HLS links with this secret, so first give it a secret of its own.
5. **Rotate** by publishing the new public key first, then signing with it, then removing the old one after a token lifetime.

Refresh tokens are read only by `identity-service`, so they can stay on HS256.

### Refunds

A student can ask for a refund in **My Learning → Purchase History** within `REFUND_WINDOW_DAYS` (30) of paying. An admin approves or rejects it in **Admin Console → Refunds**. Approving removes access to the courses. The app records the refund; the money itself is returned outside the app.

### Language

English is the main language. The language button in the top bar switches menus, buttons and messages to Khmer, and the choice is kept in a cookie. Course titles and lessons stay in their original language. Translations are in `frontend/src/lib/locales/km.ts`, keyed by the English text; anything missing there is shown in English.

## Unit Tests

The Python tests need no Docker, database or broker. In a service's folder:

```bash
pip install -r requirements.txt pytest
pytest
```

GitHub runs them on every push and pull request, together with the Go tests and the frontend type check and build: see [ci.yml](../.github/workflows/ci.yml).

## End-to-End Integration Test

Run [tests/e2e_microservices_test.py](tests/e2e_microservices_test.py) directly with Python 3.12+, `httpx`, and `ffmpeg`:

```bash
pip install httpx
python tests/e2e_microservices_test.py
python tests/e2e_rules_test.py
python tests/e2e_features_test.py   # KHQR (simulated mode), refunds, recommendations
```
