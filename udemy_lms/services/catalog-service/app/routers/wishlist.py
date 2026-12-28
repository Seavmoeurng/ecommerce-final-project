import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import CurrentUser, get_current_user
from app.core.exceptions import ProblemException
from app.core.identity_client import get_instructor_info
from app.db.session import get_db
from app.models.catalog import Course, CourseStatus, WishlistItem
from app.schemas.catalog import CourseListItem

router = APIRouter(prefix="/api/v1/wishlist", tags=["Wishlist"])


@router.get("", response_model=list[CourseListItem])
async def list_wishlist(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CourseListItem]:
    stmt = (
        select(Course)
        .join(WishlistItem, WishlistItem.course_id == Course.id)
        .options(selectinload(Course.category))
        .where(WishlistItem.user_id == current_user.id, Course.status == CourseStatus.PUB)
        .order_by(WishlistItem.created_at.desc())
    )
    items: list[CourseListItem] = []
    for course in (await db.execute(stmt)).scalars().all():
        item = CourseListItem.model_validate(course)
        item.instructor_name = (await get_instructor_info(course.instructor_id)).get("full_name")
        items.append(item)
    return items


@router.put("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def add_to_wishlist(
    course_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    published = await db.scalar(
        select(Course.id).where(Course.id == course_id, Course.status == CourseStatus.PUB)
    )
    if published is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Course {course_id} was not found.",
        )
    await db.execute(
        insert(WishlistItem)
        .values(user_id=current_user.id, course_id=course_id)
        .on_conflict_do_nothing()
    )
    await db.commit()


@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_from_wishlist(
    course_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.execute(
        delete(WishlistItem).where(
            WishlistItem.user_id == current_user.id, WishlistItem.course_id == course_id
        )
    )
    await db.commit()
