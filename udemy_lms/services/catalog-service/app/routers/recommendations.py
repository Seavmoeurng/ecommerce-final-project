"""Course recommendations from what the visitor owns, saved and rates highly. No AI service needed."""

import asyncio
import math
import uuid
from collections.abc import Iterable

import httpx
from fastapi import APIRouter, Depends, Query, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import bearer_scheme, get_current_user
from app.core.config import get_settings
from app.core.exceptions import ProblemException
from app.core.http_client import get_http_client
from app.core.identity_client import get_instructor_info
from app.core.internal_auth import internal_headers
from app.db.session import get_db
from app.models.catalog import Course, CourseStatus, WishlistItem
from app.schemas.catalog import CourseListItem, RecommendationItem

router = APIRouter(prefix="/api/v1", tags=["Recommendations"])

# How much each signal adds. A shared topic matters most; rating and popularity break ties.
SAME_SUBCATEGORY = 4.0
SAME_MAIN_CATEGORY = 2.0
SAME_INSTRUCTOR = 1.0
SAME_LEVEL = 0.5
MAX_RATING_POINTS = 1.5
MAX_POPULARITY_POINTS = 1.0
WISHLIST_WEIGHT = 0.6  # saving a course is a weaker sign of interest than buying it


def _quality(course: Course, most_students: int) -> float:
    popularity = math.log1p(course.total_students) / math.log1p(most_students or 1)
    return course.avg_rating / 5 * MAX_RATING_POINTS + popularity * MAX_POPULARITY_POINTS


def _main_category(course: Course) -> uuid.UUID:
    return course.category.parent_id or course.category_id


def _similarity(course: Course, other: Course) -> float:
    if course.category_id == other.category_id:
        topic = SAME_SUBCATEGORY
    elif _main_category(course) == _main_category(other):
        topic = SAME_MAIN_CATEGORY
    else:
        topic = 0.0
    return (
        topic
        + (SAME_INSTRUCTOR if course.instructor_id == other.instructor_id else 0.0)
        + (SAME_LEVEL if course.level == other.level else 0.0)
    )


def rank(
    candidates: Iterable[Course], owned: list[Course], wished: list[Course]
) -> list[tuple[Course, str, Course | None]]:
    """Best first, as (course, reason, the course that caused it)."""
    candidates = list(candidates)
    most_students = max((c.total_students for c in candidates), default=0)
    signals = [(c, 1.0, "PURCHASE") for c in owned] + [
        (c, WISHLIST_WEIGHT, "WISHLIST") for c in wished
    ]
    scored = []
    for course in candidates:
        best, reason, source = 0.0, "POPULAR", None
        for other, weight, kind in signals:
            if other.id == course.id:
                continue
            points = _similarity(course, other) * weight
            # Name a source only for a real link, not for just sharing a level.
            if points > best and points > SAME_LEVEL:
                best, reason, source = points, kind, other
        scored.append((best + _quality(course, most_students), course, reason, source))
    scored.sort(key=lambda row: (-row[0], row[1].title))
    return [(course, reason, source) for _, course, reason, source in scored]


async def _published_courses(db: AsyncSession) -> list[Course]:
    stmt = (
        select(Course)
        .options(selectinload(Course.category))
        .where(Course.status == CourseStatus.PUB)
    )
    return list((await db.execute(stmt)).scalars().all())


async def _owned_course_ids(user_id: uuid.UUID) -> set[uuid.UUID]:
    """Enrolments belong to the learning service. Without it, show general suggestions."""
    url = f"{get_settings().learning_service_url.rstrip('/')}/api/v1/internal/users/{user_id}/courses"
    try:
        resp = await get_http_client().get(url, headers=internal_headers())
        if resp.status_code == 200:
            return {uuid.UUID(cid) for cid in resp.json()}
    except (httpx.HTTPError, ValueError):
        pass
    return set()


async def _to_items(
    ranked: list[tuple[Course, str, Course | None]], limit: int
) -> list[RecommendationItem]:
    shown = ranked[:limit]
    instructor_ids = list({course.instructor_id for course, _, _ in shown})
    infos = await asyncio.gather(*(get_instructor_info(iid) for iid in instructor_ids))
    names = {iid: info.get("full_name") for iid, info in zip(instructor_ids, infos, strict=True)}

    items: list[RecommendationItem] = []
    for course, reason, source in shown:
        item = CourseListItem.model_validate(course)
        item.instructor_name = names[course.instructor_id]
        items.append(
            RecommendationItem(
                course=item, reason=reason, based_on_title=source.title if source else None
            )
        )
    return items


@router.get("/recommendations", response_model=list[RecommendationItem])
async def recommend_for_visitor(
    limit: int = Query(default=4, ge=1, le=12),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> list[RecommendationItem]:
    """Personal for a signed-in user, best rated and most popular for everyone else."""
    courses = await _published_courses(db)
    if credentials is None:
        return await _to_items(rank(courses, [], []), limit)

    user = get_current_user(credentials)
    owned_ids = await _owned_course_ids(user.id)
    wished_ids = set(
        (await db.execute(select(WishlistItem.course_id).where(WishlistItem.user_id == user.id)))
        .scalars()
        .all()
    )
    owned = [c for c in courses if c.id in owned_ids]
    wished = [c for c in courses if c.id in wished_ids - owned_ids]
    candidates = [c for c in courses if c.id not in owned_ids and c.instructor_id != user.id]
    return await _to_items(rank(candidates, owned, wished), limit)


@router.get("/courses/{course_id}/related", response_model=list[RecommendationItem])
async def related_courses(
    course_id: uuid.UUID,
    limit: int = Query(default=4, ge=1, le=12),
    db: AsyncSession = Depends(get_db),
) -> list[RecommendationItem]:
    courses = await _published_courses(db)
    current = next((c for c in courses if c.id == course_id), None)
    if current is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Published course {course_id} was not found.",
        )
    others = [c for c in courses if c.id != course_id]
    ranked = rank(others, [current], [])
    return await _to_items([(c, "RELATED" if s else "POPULAR", s) for c, _, s in ranked], limit)
