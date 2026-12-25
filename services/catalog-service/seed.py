import asyncio
import uuid
from decimal import Decimal

import httpx
from sqlalchemy import func, select

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal, engine
from app.models.catalog import (
    Category,
    Course,
    CourseLevel,
    CourseStatus,
    Lecture,
    LectureContentType,
    Section,
)

CATEGORY_TREE = [
    {
        "name": "Web Development",
        "slug": "web-development",
        "children": [
            {"name": "Frontend Frameworks", "slug": "frontend-frameworks"},
            {"name": "Full-Stack Engineering", "slug": "full-stack-engineering"},
        ],
    },
    {
        "name": "Backend & Microservices",
        "slug": "backend-microservices",
        "children": [
            {"name": "Go & Distributed Systems", "slug": "go-distributed-systems"},
            {"name": "System Design", "slug": "system-design"},
        ],
    },
    {
        "name": "Cloud Computing",
        "slug": "cloud-computing",
        "children": [
            {"name": "AWS Architecture", "slug": "aws-architecture"},
            {"name": "Serverless & CloudOps", "slug": "serverless-cloudops"},
        ],
    },
    {
        "name": "Data Science & AI",
        "slug": "data-science-ai",
        "children": [
            {"name": "Python AI & LLMs", "slug": "python-ai-llms"},
            {"name": "Machine Learning Ops", "slug": "machine-learning-ops"},
        ],
    },
    {
        "name": "DevOps & Containers",
        "slug": "devops-containers",
        "children": [
            {"name": "Docker & Containers", "slug": "docker-containers"},
            {"name": "Kubernetes Orchestration", "slug": "kubernetes-orchestration"},
        ],
    },
]


async def resolve_instructor_ids() -> tuple[uuid.UUID, uuid.UUID]:
    settings = get_settings()
    base = settings.identity_service_url.rstrip("/")
    fallback_1 = uuid.UUID("11111111-1111-4111-8111-111111111111")
    fallback_2 = uuid.UUID("22222222-2222-4222-8222-222222222222")

    async def login_uid(email: str, password: str, fallback: uuid.UUID) -> uuid.UUID:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                resp = await client.post(
                    f"{base}/api/v1/auth/login",
                    json={"email": email, "password": password},
                )
                if resp.status_code == 200:
                    return uuid.UUID(str(resp.json()["user"]["id"]))
        except Exception:
            pass
        return fallback

    inst1 = await login_uid("instructor1@udemy-clone.local", "Teach123!", fallback_1)
    inst2 = await login_uid("instructor2@udemy-clone.local", "Teach123!", fallback_2)
    return inst1, inst2


async def seed() -> None:
    async with AsyncSessionLocal() as session:
        existing_cats = await session.scalar(select(func.count()).select_from(Category))
        existing_courses = await session.scalar(select(func.count()).select_from(Course))
        if (existing_cats and existing_cats > 0) or (existing_courses and existing_courses > 0):
            print(
                f"[seed] catalog_db already contains {existing_cats} categories and {existing_courses} courses; skipping seed."
            )
            return

        slug_to_cat: dict[str, Category] = {}
        for parent_def in CATEGORY_TREE:
            parent = Category(name=parent_def["name"], slug=parent_def["slug"])
            session.add(parent)
            await session.flush()
            slug_to_cat[parent.slug] = parent

            for child_def in parent_def["children"]:
                child = Category(
                    name=child_def["name"],
                    slug=child_def["slug"],
                    parent_id=parent.id,
                )
                session.add(child)
                await session.flush()
                slug_to_cat[child.slug] = child

        inst1_id, inst2_id = await resolve_instructor_ids()

        courses_data = [
            {
                "instructor_id": inst2_id,
                "category_slug": "full-stack-engineering",
                "title": "Next.js 14 App Router: Full-Stack Production Mastery",
                "slug": "nextjs-14-app-router-fullstack",
                "subtitle": "Build high-performance SSR, Server Actions, and streaming UIs with Next.js & TypeScript.",
                "description": (
                    "Go beyond toy tutorials and master production full-stack engineering with the Next.js App Router, "
                    "React Server Components, and TypeScript.\n\n"
                    "You will learn how Server and Client Component boundaries work under the hood, how to control all four "
                    "Next.js caching layers, how to structure type-safe Server Actions for mutations and authentication, "
                    "and how to ship sub-150MB standalone Docker containers behind an API Gateway."
                ),
                "price": Decimal("69.99"),
                "level": CourseLevel.INT,
                "avg_rating": 4.8,
                "total_students": 1840,
                "thumbnail_url": "http://localhost:9000/thumbnails/nextjs-14-mastery.jpg",
                "sections": [
                    {
                        "title": "Section 1: App Router Architecture & Full-Stack Foundations",
                        "lectures": [
                            ("Full-Stack Next.js App Router Course & Project Setup (freeCodeCamp)", LectureContentType.VID, True, 3420, "https://www.youtube.com/watch?v=ETV17M4SauU", None),
                            ("Next.js Server Components & Server Actions Deep Dive", LectureContentType.VID, False, 1680, "https://www.youtube.com/watch?v=1lINCXdrCTI", None),
                            ("Lab Guide: The 4 Next.js Caching Layers & RSC Boundaries", LectureContentType.ART, True, 600, None, "# Next.js App Router Caching & RSC Boundaries\n\n## 1. Server vs. Client Component Rules\n- Every component inside `src/app/` is a React Server Component (RSC) by default.\n- Add `\"use client\"` only at interactive leaf components.\n\n## 2. Controlling Revalidation\n```ts\nconst res = await fetch(\"http://gateway:8000/api/v1/courses\", {\n  next: { revalidate: 60, tags: [\"catalog-courses\"] },\n});\n```"),
                        ],
                    },
                    {
                        "title": "Section 2: Production Mutations, Modular Actions & Assessment",
                        "lectures": [
                            ("Separating Server Actions & Clean Mutation Architecture (Codevolution)", LectureContentType.VID, False, 920, "https://www.youtube.com/watch?v=UiQpt9b_ei4", None),
                            ("Next.js App Router Architecture Quiz", LectureContentType.QUIZ, False, 300, None, None),
                        ],
                    },
                ],
            },
            {
                "instructor_id": inst1_id,
                "category_slug": "go-distributed-systems",
                "title": "Microservices with Go, gRPC & RabbitMQ",
                "slug": "microservices-with-go-grpc",
                "subtitle": "Design resilient distributed backends using Go, Protocol Buffers, gRPC, and event-driven messaging.",
                "description": (
                    "Design, build, and operate high-throughput distributed backend systems in Go using Protocol Buffers, "
                    "gRPC, RabbitMQ, PostgreSQL, and Docker.\n\n"
                    "This course walks through strict database-per-service isolation, synchronous binary RPCs over HTTP/2, "
                    "durable topic exchanges, idempotent background workers, and transactional outbox reliability patterns."
                ),
                "price": Decimal("89.99"),
                "level": CourseLevel.ADV,
                "avg_rating": 4.9,
                "total_students": 2410,
                "thumbnail_url": "http://localhost:9000/thumbnails/go-microservices.jpg",
                "sections": [
                    {
                        "title": "Section 1: Protocol Buffers & Synchronous gRPC Services in Go",
                        "lectures": [
                            ("Golang gRPC Microservices & Protobuf Contracts Fundamentals", LectureContentType.VID, True, 1950, "https://www.youtube.com/watch?v=auK690xFOzQ", None),
                            ("End-to-End Go Microservices: gRPC, RabbitMQ, PostgreSQL & Docker", LectureContentType.VID, False, 5400, "https://www.youtube.com/watch?v=LHzJyTz4GN8", None),
                        ],
                    },
                    {
                        "title": "Section 2: Asynchronous Event-Driven Workers with RabbitMQ",
                        "lectures": [
                            ("Go RabbitMQ Publishers, Consumers & Durable Queues", LectureContentType.VID, False, 1140, "https://www.youtube.com/watch?v=pAXp6o-zWS4", None),
                            ("Lab Guide: Transactional Outbox & Idempotent Consumers", LectureContentType.ART, False, 600, None, "# Reliable Messaging: Outbox & Idempotent Consumers\n\n## Idempotent PostgreSQL Consumer Pattern\n```sql\nINSERT INTO enrollments (id, user_id, course_id, progress_pct)\nVALUES ($1, $2, $3, 0.0)\nON CONFLICT (user_id, course_id) DO NOTHING;\n```\n\n- Set prefetch QoS (`ch.Qos(1, 0, false)`) on CPU-heavy workers like FFmpeg transcoders."),
                            ("Go gRPC & Event-Driven Microservices Quiz", LectureContentType.QUIZ, False, 300, None, None),
                        ],
                    },
                ],
            },
            {
                "instructor_id": inst1_id,
                "category_slug": "aws-architecture",
                "title": "AWS Cloud Solutions Architect Complete Guide",
                "slug": "aws-cloud-solutions-architect",
                "subtitle": "Architect highly available, fault-tolerant, and cost-optimized workloads on Amazon Web Services.",
                "description": (
                    "Prepare for real-world cloud architecture and the AWS Certified Solutions Architect – Associate (SAA-C03) "
                    "exam with hands-on infrastructure labs.\n\n"
                    "Master IAM least-privilege security, custom multi-AZ VPC design with public/private subnets and NAT Gateways, "
                    "Amazon S3 pre-signed URLs, CloudFront edge delivery, RDS Multi-AZ failover, and cost optimization."
                ),
                "price": Decimal("79.99"),
                "level": CourseLevel.INT,
                "avg_rating": 4.7,
                "total_students": 3120,
                "thumbnail_url": "http://localhost:9000/thumbnails/aws-architect.jpg",
                "sections": [
                    {
                        "title": "Section 1: AWS Core Architecture, IAM & Multi-AZ VPC Networking",
                        "lectures": [
                            ("AWS Certified Solutions Architect Associate (SAA-C03) Full Masterclass (freeCodeCamp)", LectureContentType.VID, True, 7200, "https://www.youtube.com/watch?v=c3Cn4xYfxJY", None),
                            ("Hands-On VPC: Public & Private Subnets, IGW, NAT Gateway & Route Tables", LectureContentType.VID, False, 1860, "https://www.youtube.com/watch?v=pfcHN5sPpCI", None),
                        ],
                    },
                    {
                        "title": "Section 2: Secure Object Storage, Pre-Signed URLs & Assessment",
                        "lectures": [
                            ("Amazon S3 Pre-Signed URLs for Direct Uploads & Downloads", LectureContentType.VID, False, 1080, "https://www.youtube.com/watch?v=V2arOZ72d6M", None),
                            ("Lab Guide: AWS Well-Architected & VPC Security Cheat Sheet", LectureContentType.ART, False, 540, None, "# AWS VPC & S3 Security Reference\n\n## Security Groups vs. Network ACLs\n- Security Groups are instance-level, Allow-only, and stateful.\n- Network ACLs are subnet-level, Allow & Deny, and stateless.\n\n- Attach an S3 Gateway VPC Endpoint to private route tables to avoid NAT data charges."),
                            ("VPC, IAM & S3 Security Quiz", LectureContentType.QUIZ, False, 300, None, None),
                        ],
                    },
                ],
            },
            {
                "instructor_id": inst2_id,
                "category_slug": "python-ai-llms",
                "title": "Python AI & LLM Engineering Bootcamp",
                "slug": "python-ai-llm-engineering",
                "subtitle": "Build production AI agents, RAG pipelines, embeddings, and FastAPI inference backends in Python.",
                "description": (
                    "Build grounded, production-grade AI applications, Retrieval-Augmented Generation (RAG) pipelines, "
                    "and async FastAPI inference services in Python.\n\n"
                    "Learn document chunking, dense embeddings, vector + BM25 hybrid retrieval, query translation (Multi-Query & HyDE), "
                    "hallucination evaluation metrics, and streaming LLM responses."
                ),
                "price": Decimal("59.99"),
                "level": CourseLevel.BEG,
                "avg_rating": 4.8,
                "total_students": 2790,
                "thumbnail_url": "http://localhost:9000/thumbnails/python-ai.jpg",
                "sections": [
                    {
                        "title": "Section 1: Retrieval-Augmented Generation (RAG) From Scratch",
                        "lectures": [
                            ("Learn RAG From Scratch – Indexing, Retrieval & Generation (freeCodeCamp / LangChain)", LectureContentType.VID, True, 5400, "https://www.youtube.com/watch?v=sVcwVQRHIc8", None),
                            ("Advanced RAG: Query Translation, Routing & Hybrid Retrieval (freeCodeCamp)", LectureContentType.VID, False, 4800, "https://www.youtube.com/watch?v=ea2W8IogX80", None),
                        ],
                    },
                    {
                        "title": "Section 2: Serving & Evaluating AI Backends with FastAPI",
                        "lectures": [
                            ("Full Project: Build & Serve a RAG AI Backend with Python & FastAPI", LectureContentType.VID, False, 2400, "https://www.youtube.com/watch?v=Ha7Oqn5yy80", None),
                            ("Lab Guide: RAG Chunking, Hybrid Search & Faithfulness Evaluation", LectureContentType.ART, False, 600, None, "# Production RAG Evaluation & FastAPI Streaming\n\n## Hybrid Retrieval\n- Combine dense vector cosine similarity with BM25 lexical matching via Reciprocal Rank Fusion.\n- Stream LLM responses using FastAPI `StreamingResponse` (`text/event-stream`)."),
                            ("LLM & RAG Architecture Quiz", LectureContentType.QUIZ, False, 300, None, None),
                        ],
                    },
                ],
            },
            {
                "instructor_id": inst1_id,
                "category_slug": "kubernetes-orchestration",
                "title": "Docker & Kubernetes: Production Container Platforms",
                "slug": "docker-kubernetes-production",
                "subtitle": "Containerize microservices with multi-stage Dockerfiles and orchestrate deployments on Kubernetes.",
                "description": (
                    "Package polyglot microservices (Python, Go, Next.js) into hardened multi-stage Docker images and "
                    "orchestrate resilient production deployments on Kubernetes.\n\n"
                    "Covers image layer caching, Docker volumes and networking, Kubernetes Pods, Deployments, Services, "
                    "Ingress controllers, ConfigMaps/Secrets, Liveness/Readiness probes, and Horizontal Pod Autoscaling."
                ),
                "price": Decimal("54.99"),
                "level": CourseLevel.INT,
                "avg_rating": 4.6,
                "total_students": 1950,
                "thumbnail_url": "http://localhost:9000/thumbnails/docker-k8s.jpg",
                "sections": [
                    {
                        "title": "Section 1: Docker Architecture, Multi-Stage Builds & Compose",
                        "lectures": [
                            ("Docker Containers & Kubernetes Fundamentals – Full Hands-On Course (TechWorld with Nana)", LectureContentType.VID, True, 6600, "https://www.youtube.com/watch?v=kTp5xUtcalw", None),
                            ("Docker Images, Layer Caching, Volumes & Container Networking (freeCodeCamp)", LectureContentType.VID, False, 4200, "https://www.youtube.com/watch?v=Wf2eSG3owoA", None),
                        ],
                    },
                    {
                        "title": "Section 2: Kubernetes Workloads, Probes & Production Operations",
                        "lectures": [
                            ("Kubernetes Pods, Deployments, Services & Rolling Updates (Amigoscode)", LectureContentType.VID, False, 3900, "https://www.youtube.com/watch?v=bhBSlnQcq2k", None),
                            ("Lab Guide: Multi-Stage Dockerfile Hardening & K8s Readiness Checklist", LectureContentType.ART, False, 540, None, "# Hardening Dockerfiles & Kubernetes Deployments\n\n- Copy dependency manifests before source code to preserve layer cache.\n- Use Readiness Probes to gate Service traffic and Liveness Probes to restart deadlocked containers."),
                            ("Kubernetes Scheduling & Docker Hardening Quiz", LectureContentType.QUIZ, False, 300, None, None),
                        ],
                    },
                ],
            },
            {
                "instructor_id": inst1_id,
                "category_slug": "system-design",
                "title": "Grokking Large-Scale System Design & Distributed Caching",
                "slug": "system-design-distributed-caching",
                "subtitle": "Architect million-user video streaming, e-commerce checkouts, rate limiters, and sharded databases.",
                "description": (
                    "Master large-scale distributed system design for million-user platforms, from back-of-the-envelope "
                    "capacity planning to distributed caching and adaptive video streaming.\n\n"
                    "Explore load balancers, consistent hashing, Redis cache-aside vs write-through, cache stampede mitigation, "
                    "idempotent e-commerce payment pipelines, and YouTube/Udemy-scale HLS transcoding architectures."
                ),
                "price": Decimal("94.99"),
                "level": CourseLevel.ADV,
                "avg_rating": 4.9,
                "total_students": 2680,
                "thumbnail_url": "http://localhost:9000/thumbnails/system-design.jpg",
                "sections": [
                    {
                        "title": "Section 1: System Design Building Blocks & Distributed Caching",
                        "lectures": [
                            ("System Design Full Course: APIs, Caching, CDNs, Load Balancing & Sharding (freeCodeCamp)", LectureContentType.VID, True, 4500, "https://www.youtube.com/watch?v=C842vFY5kRo", None),
                            ("Distributed Caching Deep Dive: Consistent Hashing, LRU/LFU & Replication", LectureContentType.VID, False, 1320, "https://www.youtube.com/watch?v=C8eIaEBPmw8", None),
                        ],
                    },
                    {
                        "title": "Section 2: Case Study — YouTube & Udemy-Scale Video + Payments",
                        "lectures": [
                            ("System Design Case Study: Designing YouTube Adaptive Video Streaming (ByteByteGo)", LectureContentType.VID, False, 1020, "https://www.youtube.com/watch?v=jWRW2xGMqSw", None),
                            ("Lab Guide: Cache Stampede Prevention & Idempotent Payment Architecture", LectureContentType.ART, False, 600, None, "# Distributed Caching & Idempotent Checkout Patterns\n\n- Mitigate cache stampedes with jittered TTLs and singleflight request coalescing.\n- Verify payment webhook signatures and enforce idempotent `PEND -> PAID` state transitions."),
                            ("System Design & Distributed Caching Quiz", LectureContentType.QUIZ, False, 300, None, None),
                        ],
                    },
                ],
            },
        ]

        for cdef in courses_data:
            course = Course(
                instructor_id=cdef["instructor_id"],
                category_id=slug_to_cat[cdef["category_slug"]].id,
                title=cdef["title"],
                slug=cdef["slug"],
                subtitle=cdef["subtitle"],
                description=cdef["description"],
                language="English",
                price=cdef["price"],
                level=cdef["level"],
                status=CourseStatus.PUB,
                thumbnail_url=cdef["thumbnail_url"],
                avg_rating=cdef["avg_rating"],
                total_students=cdef["total_students"],
            )
            session.add(course)
            await session.flush()

            for sec_idx, sec_def in enumerate(cdef["sections"], start=1):
                section = Section(
                    course_id=course.id,
                    title=sec_def["title"],
                    sort_order=sec_idx,
                )
                session.add(section)
                await session.flush()

                for lec_idx, lec_tuple in enumerate(sec_def["lectures"], start=1):
                    title, ctype, preview, duration, video_url, article = lec_tuple
                    is_youtube = bool(video_url and ("youtube.com" in video_url or "youtu.be" in video_url))
                    lecture = Lecture(
                        section_id=section.id,
                        title=title,
                        content_type=ctype,
                        article_content=article,
                        media_id=(uuid.uuid4() if (ctype == LectureContentType.VID and not is_youtube) else None),
                        video_hls_url=video_url,
                        duration_sec=duration,
                        is_free_preview=preview,
                        sort_order=lec_idx,
                    )
                    session.add(lecture)

        await session.commit()
        print("[seed] Seeded 5 parent categories, 10 subcategories, and 6 published courses into catalog_db.")


async def main() -> None:
    try:
        await seed()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
