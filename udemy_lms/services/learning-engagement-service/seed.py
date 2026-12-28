import asyncio
import uuid

import httpx
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.internal_auth import internal_headers
from app.db.session import AsyncSessionLocal, engine
from app.models.learning import Quiz

QUIZ_BANK: dict[str, list[dict]] = {
    "nextjs-14-app-router-fullstack": [
        {
            "id": "q1",
            "question": "In the Next.js App Router, what is the default rendering model for components inside src/app/?",
            "options": [
                "React Server Components (RSC) rendered on the server with zero client JS bundle overhead",
                "Client-only SPA components mounted via ReactDOM.render",
                "WebAssembly worker threads",
                "Static iframe sandboxes",
            ],
            "correct_index": 0,
        },
        {
            "id": "q2",
            "question": "When must you add the 'use client' directive at the top of a Next.js file?",
            "options": [
                "Whenever the component renders HTML headings",
                "When using React state/effect hooks (useState, useEffect) or browser event listeners",
                "Whenever fetching JSON from an internal microservice on the server",
                "In every layout.tsx file",
            ],
            "correct_index": 1,
        },
        {
            "id": "q3",
            "question": "Which next.config.mjs option produces a minimal self-contained production folder for Docker deployments?",
            "options": [
                "bundleAll: true",
                "runtime: 'browser-only'",
                "output: 'standalone'",
                "dockerMode: 'slim'",
            ],
            "correct_index": 2,
        },
        {
            "id": "q4",
            "question": "How do you safely expose runtime environment IDs (without leaking secrets) to client components without rebuilding the image?",
            "options": [
                "Commit .env directly to public/env.js",
                "Serve only non-secret public fields from a dynamic App Router Route Handler (force-dynamic)",
                "Hardcode secrets in localStorage",
                "Disable server rendering globally",
            ],
            "correct_index": 1,
        },
    ],
    "microservices-with-go-grpc": [
        {
            "id": "q1",
            "question": "Which transport protocol and serialization format does gRPC use by default?",
            "options": [
                "HTTP/1.1 with XML SOAP envelopes",
                "HTTP/2 with Protocol Buffers (Protobuf)",
                "FTP with CSV payloads",
                "UDP broadcast with plain text",
            ],
            "correct_index": 1,
        },
        {
            "id": "q2",
            "question": "Why must RabbitMQ event consumers in a microservices system be designed to be idempotent?",
            "options": [
                "Because at-least-once delivery can redeliver a message if a worker crashes before sending Ack",
                "Because RabbitMQ encrypts JSON keys randomly",
                "Because PostgreSQL cannot index UUID columns",
                "To avoid declaring durable queues",
            ],
            "correct_index": 0,
        },
        {
            "id": "q3",
            "question": "How should cross-service entity references (such as user_id or course_id) be stored in database-per-service architectures?",
            "options": [
                "Cross-database SQL FOREIGN KEY constraints across schemas",
                "Shared global SQLite file mounted into every container",
                "Indexed UUID columns synchronized via REST/gRPC or domain events",
                "Browser cookies only",
            ],
            "correct_index": 2,
        },
        {
            "id": "q4",
            "question": "What does ch.Qos(1, 0, false) accomplish on a CPU-intensive Go FFmpeg RabbitMQ consumer?",
            "options": [
                "Deletes the queue after one message",
                "Limits unacknowledged prefetch to 1 job at a time so a single worker is not overwhelmed",
                "Disables message persistence on disk",
                "Converts AMQP frames into gRPC calls",
            ],
            "correct_index": 1,
        },
    ],
    "aws-cloud-solutions-architect": [
        {
            "id": "q1",
            "question": "What is a key difference between AWS Security Groups and Network ACLs (NACLs)?",
            "options": [
                "Security Groups are stateful (return traffic allowed automatically), whereas NACLs are stateless",
                "Security Groups apply at the AWS Organization billing level only",
                "NACLs only work with S3 buckets",
                "Security Groups support explicit Deny rules while NACLs only support Allow rules",
            ],
            "correct_index": 0,
        },
        {
            "id": "q2",
            "question": "Which VPC component lets containers in a private subnet initiate outbound internet requests without accepting inbound connections?",
            "options": [
                "Route 53 Hosted Zone",
                "NAT Gateway deployed in a public subnet",
                "AWS Shield Standard",
                "S3 Object Lock",
            ],
            "correct_index": 1,
        },
        {
            "id": "q3",
            "question": "Why use S3 Pre-Signed PUT URLs for large video uploads instead of uploading files through your API server?",
            "options": [
                "Pre-signed URLs compress video automatically without FFmpeg",
                "Clients upload directly to private object storage with temporary credentials, offloading API bandwidth and memory",
                "Pre-signed URLs make the entire S3 bucket permanently public",
                "They bypass TLS encryption",
            ],
            "correct_index": 1,
        },
        {
            "id": "q4",
            "question": "How can private ECS/EC2 workloads access Amazon S3 privately without incurring NAT Gateway data processing charges?",
            "options": [
                "Attach an S3 Gateway VPC Endpoint to the private subnet route tables",
                "Assign public IPv4 addresses to every database instance",
                "Disable IAM policies",
                "Open port 22 to 0.0.0.0/0",
            ],
            "correct_index": 0,
        },
    ],
    "python-ai-llm-engineering": [
        {
            "id": "q1",
            "question": "What are the three core stages of a Retrieval-Augmented Generation (RAG) architecture?",
            "options": [
                "Compilation, Linking, and Disassembly",
                "Indexing (chunk + embed), Retrieval (top-k search), and Generation (grounded LLM prompt)",
                "Map, Shuffle, and Reduce",
                "DNS Lookup, TLS Handshake, and TCP Fin",
            ],
            "correct_index": 1,
        },
        {
            "id": "q2",
            "question": "Why combine dense vector search with BM25 lexical search (Hybrid Search) in production RAG?",
            "options": [
                "To avoid storing document text",
                "Vectors capture semantic meaning while BM25 matches exact identifiers, error codes, and product names",
                "Because vector databases only support 10 documents",
                "To disable chunk overlap",
            ],
            "correct_index": 1,
        },
        {
            "id": "q3",
            "question": "Which RAG evaluation metric measures whether claims in the LLM output are actually supported by the retrieved context?",
            "options": [
                "Faithfulness (Groundedness)",
                "CPU Utilization",
                "BLEU n-gram compression",
                "Disk IOPS",
            ],
            "correct_index": 0,
        },
        {
            "id": "q4",
            "question": "In FastAPI, which response class is used to stream generated LLM tokens incrementally over Server-Sent Events (SSE)?",
            "options": [
                "RedirectResponse",
                "FileResponse",
                "StreamingResponse with media_type='text/event-stream'",
                "HTMLResponse",
            ],
            "correct_index": 2,
        },
    ],
    "docker-kubernetes-production": [
        {
            "id": "q1",
            "question": "Why copy package.json / requirements.txt / go.mod BEFORE copying the rest of the source tree in a Dockerfile?",
            "options": [
                "Docker requires alphabetical COPY instructions",
                "So dependency installation layers stay cached when only application source files change",
                "To run containers as root",
                "To disable multi-stage builds",
            ],
            "correct_index": 1,
        },
        {
            "id": "q2",
            "question": "What is the primary benefit of a multi-stage Dockerfile for Go or Next.js applications?",
            "options": [
                "It bundles compilers, git history, and devDependencies into production",
                "It compiles in a builder stage and copies only runtime artifacts into a small, hardened final image",
                "It bypasses container registries",
                "It exposes all ports automatically",
            ],
            "correct_index": 1,
        },
        {
            "id": "q3",
            "question": "In Kubernetes, what happens when a Pod's Readiness Probe fails?",
            "options": [
                "The entire Kubernetes cluster shuts down",
                "The Pod is removed from Service endpoints so it stops receiving traffic until ready again",
                "PersistentVolumes are formatted",
                "Docker Hub credentials are rotated",
            ],
            "correct_index": 1,
        },
        {
            "id": "q4",
            "question": "Which Kubernetes resource automatically scales the number of Pod replicas based on CPU, memory, or custom metrics?",
            "options": [
                "ConfigMap",
                "HorizontalPodAutoscaler (HPA)",
                "StorageClass",
                "ServiceAccount",
            ],
            "correct_index": 1,
        },
    ],
    "system-design-distributed-caching": [
        {
            "id": "q1",
            "question": "What problem does Consistent Hashing solve in a distributed cache cluster?",
            "options": [
                "Encrypting TLS certificates",
                "Minimizing key remapping (~1/N keys) when cache nodes are added or removed",
                "Replacing SQL transactions with CSS",
                "Compressing PNG thumbnails",
            ],
            "correct_index": 1,
        },
        {
            "id": "q2",
            "question": "How do you prevent a Cache Stampede (Thundering Herd) when a heavily accessed Redis key expires?",
            "options": [
                "Flush the entire Redis cluster every minute",
                "Use jittered TTLs plus request coalescing (singleflight / mutex lock) so only one worker recomputes the value",
                "Disable database indexes",
                "Store cache keys without expiration forever and never invalidate",
            ],
            "correct_index": 1,
        },
        {
            "id": "q3",
            "question": "Why do video platforms like YouTube and Udemy transcode uploads into HLS (.m3u8 playlists + small .ts segments)?",
            "options": [
                "So players can switch bitrates (720p/480p) dynamically based on user network conditions and cache segments on CDNs",
                "Because browsers cannot render HTML5 video elements",
                "To store video inside PostgreSQL bytea columns",
                "To require downloading the entire 2-hour file before playback starts",
            ],
            "correct_index": 0,
        },
        {
            "id": "q4",
            "question": "How should a payment webhook handler ensure idempotency if Stripe delivers the same payment_intent.succeeded event twice?",
            "options": [
                "Create a second duplicate order every time",
                "Verify the webhook signature and check the order state machine transactionally (no-op if already PAID)",
                "Ignore webhook signatures in production",
                "Sleep for 60 seconds before responding",
            ],
            "correct_index": 1,
        },
    ],
}


def build_questions_for_course(slug: str, lecture_title: str) -> list[dict]:
    if slug in QUIZ_BANK:
        return QUIZ_BANK[slug]
    return [
        {
            "id": "q1",
            "question": f"Which practice is recommended in '{lecture_title}'?",
            "options": [
                "Use clear service boundaries, validation, and automated verification",
                "Store secrets directly in source code",
                "Bypass healthchecks and timeouts",
            ],
            "correct_index": 0,
        }
    ]


async def seed() -> None:
    async with AsyncSessionLocal() as session:
        existing_count = await session.scalar(select(func.count()).select_from(Quiz))
        if existing_count and existing_count > 0:
            print(f"[seed] learning_db already contains {existing_count} quizzes; skipping seed.")
            return

        settings = get_settings()
        base = settings.catalog_service_url.rstrip("/")
        seeded = 0

        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{base}/api/v1/courses?limit=100")
                if resp.status_code != 200:
                    print("[seed] Could not fetch courses from catalog-service; skipping quiz seed.")
                    return
                items = resp.json().get("items", [])

                for item in items:
                    cid = item["id"]
                    slug = str(item.get("slug", ""))
                    detail_resp = await client.get(
                        f"{base}/api/v1/internal/courses/{cid}", headers=internal_headers()
                    )
                    if detail_resp.status_code != 200:
                        continue
                    course = detail_resp.json()
                    for sec in course.get("sections", []):
                        for lec in sec.get("lectures", []):
                            if lec.get("content_type") == "QUIZ":
                                lid = uuid.UUID(str(lec["id"]))
                                session.add(
                                    Quiz(
                                        lecture_id=lid,
                                        questions_payload=build_questions_for_course(
                                            slug, str(lec.get("title", "Quiz"))
                                        ),
                                        passing_score=75,
                                    )
                                )
                                seeded += 1
        except Exception as exc:
            print(f"[seed] Quiz seeding deferred ({exc})")
            return

        if seeded > 0:
            await session.commit()
        print(f"[seed] Seeded {seeded} domain quizzes into learning_db.")


async def main() -> None:
    try:
        await seed()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
