import asyncio
import uuid

import pytest

from app.models.catalog import Category, Course
from app.routers import recommendations
from app.routers.recommendations import rank

MAIN_A, MAIN_B = uuid.uuid4(), uuid.uuid4()
SUB_A1 = Category(id=uuid.uuid4(), parent_id=MAIN_A)
SUB_A2 = Category(id=uuid.uuid4(), parent_id=MAIN_A)
SUB_B = Category(id=uuid.uuid4(), parent_id=MAIN_B)
SUB_C = Category(id=uuid.uuid4(), parent_id=uuid.uuid4())


def course(title, category, *, level="BEG", rating=4.0, students=100, instructor=None) -> Course:
    return Course(
        id=uuid.uuid4(),
        title=title,
        category=category,
        category_id=category.id,
        instructor_id=instructor or uuid.uuid4(),
        level=level,
        avg_rating=rating,
        total_students=students,
    )


def titles(ranked) -> list[str]:
    return [c.title for c, _, _ in ranked]


def test_closer_topics_come_first():
    owned = course("Owned", SUB_A1)
    candidates = [
        course("Unrelated", SUB_B, level="ADV"),
        course("Same main category", SUB_A2, level="ADV"),
        course("Same subcategory", SUB_A1, level="ADV"),
    ]
    ranked = rank(candidates, [owned], [])
    assert titles(ranked) == ["Same subcategory", "Same main category", "Unrelated"]
    assert ranked[0][1:] == ("PURCHASE", owned)


def test_a_purchase_counts_more_than_a_wishlist_course():
    owned, wished = course("Owned", SUB_A1), course("Wished", SUB_B)
    ranked = rank([course("Like wished", SUB_B), course("Like owned", SUB_A1)], [owned], [wished])
    assert [(c.title, reason, source) for c, reason, source in ranked] == [
        ("Like owned", "PURCHASE", owned),
        ("Like wished", "WISHLIST", wished),
    ]


def test_sharing_only_a_level_is_not_a_reason():
    ranked = rank([course("Other", SUB_B)], [course("Owned", SUB_A1)], [])
    assert ranked[0][1:] == ("POPULAR", None)


def test_same_instructor_is_a_reason():
    teacher = uuid.uuid4()
    owned = course("Owned", SUB_A1, instructor=teacher)
    ranked = rank([course("Other topic", SUB_B, level="ADV", instructor=teacher)], [owned], [])
    assert ranked[0][1:] == ("PURCHASE", owned)


@pytest.mark.parametrize(
    ("better", "worse"),
    [({"rating": 4.9}, {"rating": 3.0}), ({"students": 1000}, {"students": 1})],
)
def test_without_signals_rating_and_popularity_decide(better, worse):
    candidates = [course("A worse", SUB_A1, **worse), course("Better", SUB_B, **better)]
    ranked = rank(candidates, [], [])
    assert titles(ranked) == ["Better", "A worse"]
    assert [(reason, source) for _, reason, source in ranked] == [("POPULAR", None)] * 2


def test_ties_are_sorted_by_title():
    assert titles(rank([course("B", SUB_A1), course("A", SUB_B)], [], [])) == ["A", "B"]


def test_a_course_is_not_its_own_reason():
    wished = course("Wished", SUB_A1)
    assert rank([wished], [], [wished])[0][1:] == ("POPULAR", None)


@pytest.mark.parametrize("students", [0, 5])
def test_no_candidates_and_no_students(students):
    assert rank([], [], []) == []
    assert len(rank([course("New", SUB_A1, students=students, rating=0.0)], [], [])) == 1


def test_each_instructor_is_fetched_once_and_together(monkeypatch):
    teachers = [uuid.uuid4(), uuid.uuid4()]
    calls, running, most_running = [], 0, 0

    async def fake_info(instructor_id):
        nonlocal running, most_running
        calls.append(instructor_id)
        running += 1
        most_running = max(most_running, running)
        await asyncio.sleep(0)
        running -= 1
        return {"full_name": f"T{teachers.index(instructor_id)}"}

    class Item:
        def __init__(self, **values):
            self.__dict__.update(values)

        @classmethod
        def model_validate(cls, c):
            return cls(title=c.title)

    monkeypatch.setattr(recommendations, "get_instructor_info", fake_info)
    monkeypatch.setattr(recommendations, "CourseListItem", Item)
    monkeypatch.setattr(recommendations, "RecommendationItem", Item)
    ranked = [(course(str(i), SUB_A1, instructor=teachers[i % 2]), "POPULAR", None) for i in range(6)]

    items = asyncio.run(recommendations._to_items(ranked, 5))

    assert [(i.course.title, i.course.instructor_name) for i in items] == [
        (str(n), f"T{n % 2}") for n in range(5)
    ]
    assert sorted(calls) == sorted(teachers)
    assert most_running == 2
