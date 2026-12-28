import re
import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import CurrentUser, require_admin
from app.core.exceptions import ProblemException
from app.core.identity_client import get_instructor_info
from app.core.redis_client import invalidate_catalog_cache
from app.db.session import get_db
from app.models.catalog import (
    Category,
    CategoryRequest,
    CategoryRequestStatus,
    Course,
    CourseStatus,
    Section,
)
from app.schemas.catalog import (
    CategoryCreateRequest,
    CategoryProposalResponse,
    CategoryProposalReviewRequest,
    CategorySummary,
    CategoryUpdateRequest,
    CourseDetailResponse,
    CourseReviewRequest,
    InstructorInfo,
    LectureResponse,
    PendingCourseItem,
    SectionResponse,
)

router = APIRouter(prefix="/api/v1/admin", tags=["Admin Moderation & Taxonomy"])


def _slugify_category(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug[:140] or f"category-{uuid.uuid4().hex[:6]}"


async def _validate_parent_category(
    db: AsyncSession, parent_id: uuid.UUID | None
) -> Category | None:
    if parent_id is None:
        return None
    parent = (
        await db.execute(select(Category).where(Category.id == parent_id))
    ).scalar_one_or_none()
    if parent is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Parent category {parent_id} was not found.",
        )
    if parent.parent_id is not None:
        raise ProblemException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            title="Unprocessable Entity",
            detail="Subcategories can only be nested under a top-level parent category (max 2 levels).",
        )
    return parent


# ---------------------------------------------------------------------------
# Course Moderation Queue
# ---------------------------------------------------------------------------
@router.get("/courses/pending", response_model=list[PendingCourseItem])
async def list_pending_courses(
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[PendingCourseItem]:
    stmt = (
        select(Course)
        .options(
            selectinload(Course.category),
            selectinload(Course.sections).selectinload(Section.lectures),
        )
        .where(Course.status == CourseStatus.REV)
        .order_by(Course.created_at.asc())
    )
    courses = list((await db.execute(stmt)).scalars().all())
    items: list[PendingCourseItem] = []
    for course in courses:
        inst = InstructorInfo.model_validate(await get_instructor_info(course.instructor_id))
        items.append(
            PendingCourseItem(
                id=course.id,
                instructor_id=course.instructor_id,
                instructor=inst,
                category=CategorySummary.model_validate(course.category),
                title=course.title,
                slug=course.slug,
                subtitle=course.subtitle,
                price=course.price,
                level=course.level,
                status=course.status,
                thumbnail_url=course.thumbnail_url,
                total_sections=len(course.sections),
                total_lectures=sum(len(s.lectures) for s in course.sections),
                created_at=course.created_at,
            )
        )
    return items


@router.patch("/courses/{course_id}/review", response_model=CourseDetailResponse)
async def review_course(
    course_id: uuid.UUID,
    payload: CourseReviewRequest,
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> CourseDetailResponse:
    stmt = (
        select(Course)
        .options(
            selectinload(Course.category),
            selectinload(Course.sections).selectinload(Section.lectures),
        )
        .where(Course.id == course_id)
    )
    course = (await db.execute(stmt)).scalar_one_or_none()
    if course is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Course {course_id} was not found.",
        )

    if course.status != CourseStatus.REV:
        raise ProblemException(
            status_code=status.HTTP_409_CONFLICT,
            title="Conflict",
            detail=f"Only courses in REV status can be reviewed (current status: {course.status.value}).",
        )

    course.status = CourseStatus.PUB if payload.action == "APPROVE" else CourseStatus.DRAFT
    course.review_feedback = payload.feedback
    db.add(course)
    await db.commit()
    await db.refresh(course)

    await invalidate_catalog_cache()

    inst = InstructorInfo.model_validate(await get_instructor_info(course.instructor_id))
    sections_out = [
        SectionResponse(
            id=sec.id,
            course_id=sec.course_id,
            title=sec.title,
            sort_order=sec.sort_order,
            lectures=[
                LectureResponse.model_validate(l)
                for l in sorted(sec.lectures, key=lambda lec: lec.sort_order)
            ],
        )
        for sec in sorted(course.sections, key=lambda s: s.sort_order)
    ]

    return CourseDetailResponse(
        id=course.id,
        instructor_id=course.instructor_id,
        instructor=inst,
        category_id=course.category_id,
        category=CategorySummary.model_validate(course.category),
        title=course.title,
        slug=course.slug,
        subtitle=course.subtitle,
        description=course.description,
        language=course.language,
        price=course.price,
        level=course.level,
        status=course.status,
        thumbnail_url=course.thumbnail_url,
        review_feedback=course.review_feedback,
        avg_rating=course.avg_rating,
        total_students=course.total_students,
        total_lectures=sum(len(s.lectures) for s in sections_out),
        total_duration_sec=sum(l.duration_sec for s in sections_out for l in s.lectures),
        created_at=course.created_at,
        sections=sections_out,
    )


# ---------------------------------------------------------------------------
# Admin Category & Subcategory CRUD
# ---------------------------------------------------------------------------
@router.post(
    "/categories",
    response_model=CategorySummary,
    status_code=status.HTTP_201_CREATED,
)
async def admin_create_category(
    payload: CategoryCreateRequest,
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> CategorySummary:
    cleaned_name = payload.name.strip()
    slug = _slugify_category(payload.slug or cleaned_name)

    await _validate_parent_category(db, payload.parent_id)

    existing = (
        await db.execute(select(Category).where(Category.slug == slug))
    ).scalar_one_or_none()
    if existing is not None:
        raise ProblemException(
            status_code=status.HTTP_409_CONFLICT,
            title="Conflict",
            detail=f"A category with slug '{slug}' already exists ('{existing.name}').",
        )

    category = Category(
        name=cleaned_name,
        slug=slug,
        parent_id=payload.parent_id,
    )
    db.add(category)
    await db.commit()
    await db.refresh(category)
    await invalidate_catalog_cache()
    return CategorySummary.model_validate(category)


@router.patch("/categories/{category_id}", response_model=CategorySummary)
async def admin_update_category(
    category_id: uuid.UUID,
    payload: CategoryUpdateRequest,
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> CategorySummary:
    category = (
        await db.execute(select(Category).where(Category.id == category_id))
    ).scalar_one_or_none()
    if category is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Category {category_id} was not found.",
        )

    category.name = payload.name.strip()
    if payload.slug:
        new_slug = _slugify_category(payload.slug)
        dup = (
            await db.execute(
                select(Category).where(
                    Category.slug == new_slug, Category.id != category_id
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ProblemException(
                status_code=status.HTTP_409_CONFLICT,
                title="Conflict",
                detail=f"Slug '{new_slug}' is already used by '{dup.name}'.",
            )
        category.slug = new_slug

    db.add(category)
    await db.commit()
    await db.refresh(category)
    await invalidate_catalog_cache()
    return CategorySummary.model_validate(category)


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def admin_delete_category(
    category_id: uuid.UUID,
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    stmt = (
        select(Category)
        .options(selectinload(Category.children))
        .where(Category.id == category_id)
    )
    category = (await db.execute(stmt)).scalar_one_or_none()
    if category is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Category {category_id} was not found.",
        )

    affected_ids = [category.id, *[child.id for child in category.children]]
    course_count = int(
        (
            await db.scalar(
                select(func.count())
                .select_from(Course)
                .where(Course.category_id.in_(affected_ids))
            )
        )
        or 0
    )
    if course_count > 0:
        raise ProblemException(
            status_code=status.HTTP_409_CONFLICT,
            title="Category In Use",
            detail=(
                f"Cannot delete '{category.name}' because {course_count} course(s) "
                "are assigned to it. Reassign those courses first."
            ),
        )

    await db.delete(category)
    await db.commit()
    await invalidate_catalog_cache()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Admin Review of Instructor Category Requests
# ---------------------------------------------------------------------------
@router.get("/category-requests", response_model=list[CategoryProposalResponse])
async def admin_list_category_requests(
    request_status: CategoryRequestStatus | None = Query(default=None, alias="status"),
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[CategoryProposalResponse]:
    stmt = (
        select(CategoryRequest)
        .options(selectinload(CategoryRequest.parent))
        .order_by(CategoryRequest.created_at.desc())
    )
    if request_status is not None:
        stmt = stmt.where(CategoryRequest.status == request_status)

    rows = list((await db.execute(stmt)).scalars().all())
    out: list[CategoryProposalResponse] = []
    for req in rows:
        inst = InstructorInfo.model_validate(await get_instructor_info(req.instructor_id))
        out.append(
            CategoryProposalResponse(
                id=req.id,
                instructor_id=req.instructor_id,
                instructor=inst,
                name=req.name,
                parent_id=req.parent_id,
                parent_name=req.parent.name if req.parent else None,
                reason=req.reason,
                status=req.status,
                admin_note=req.admin_note,
                created_category_id=req.created_category_id,
                created_at=req.created_at,
            )
        )
    return out


@router.patch(
    "/category-requests/{request_id}",
    response_model=CategoryProposalResponse,
)
async def admin_review_category_request(
    request_id: uuid.UUID,
    payload: CategoryProposalReviewRequest,
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> CategoryProposalResponse:
    stmt = (
        select(CategoryRequest)
        .options(selectinload(CategoryRequest.parent))
        .where(CategoryRequest.id == request_id)
    )
    req = (await db.execute(stmt)).scalar_one_or_none()
    if req is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Category request {request_id} was not found.",
        )

    if req.status != CategoryRequestStatus.PENDING:
        raise ProblemException(
            status_code=status.HTTP_409_CONFLICT,
            title="Conflict",
            detail=f"Category request has already been {req.status.value.lower()}.",
        )

    if payload.action == "REJECT":
        req.status = CategoryRequestStatus.REJECTED
        req.admin_note = (payload.admin_note or "").strip() or "Declined by administrator."
        db.add(req)
        await db.commit()
        await db.refresh(req)
        inst = InstructorInfo.model_validate(await get_instructor_info(req.instructor_id))
        return CategoryProposalResponse(
            id=req.id,
            instructor_id=req.instructor_id,
            instructor=inst,
            name=req.name,
            parent_id=req.parent_id,
            parent_name=req.parent.name if req.parent else None,
            reason=req.reason,
            status=req.status,
            admin_note=req.admin_note,
            created_category_id=req.created_category_id,
            created_at=req.created_at,
        )

    # APPROVE -> create (or link matching slug) Category and invalidate cache
    final_name = (payload.name or req.name).strip()
    final_parent_id = (
        payload.parent_id if "parent_id" in payload.model_fields_set else req.parent_id
    )
    parent_obj = await _validate_parent_category(db, final_parent_id)
    slug = _slugify_category(final_name)

    existing = (
        await db.execute(select(Category).where(Category.slug == slug))
    ).scalar_one_or_none()
    if existing is None:
        created_cat = Category(
            name=final_name,
            slug=slug,
            parent_id=final_parent_id,
        )
        db.add(created_cat)
        await db.flush()
    else:
        created_cat = existing

    req.name = final_name
    req.parent_id = final_parent_id
    req.status = CategoryRequestStatus.APPROVED
    req.admin_note = (payload.admin_note or "").strip() or None
    req.created_category_id = created_cat.id
    db.add(req)
    await db.commit()
    await db.refresh(req)
    await invalidate_catalog_cache()

    inst = InstructorInfo.model_validate(await get_instructor_info(req.instructor_id))
    return CategoryProposalResponse(
        id=req.id,
        instructor_id=req.instructor_id,
        instructor=inst,
        name=req.name,
        parent_id=req.parent_id,
        parent_name=parent_obj.name if parent_obj else None,
        reason=req.reason,
        status=req.status,
        admin_note=req.admin_note,
        created_category_id=req.created_category_id,
        created_at=req.created_at,
    )
