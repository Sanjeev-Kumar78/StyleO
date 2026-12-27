"""
Compare wardrobe embeddings in Python.

A personal wardrobe holds a few hundred items at most, so this needs no
vector index and works the same on any MongoDB deployment.
"""
import math

from models.Model import User, WardrobeItem

# Measured on real uploads: re-uploads scored 0.88-0.95, while different
# garments reached at most 0.82.
DUPLICATE_THRESHOLD = 0.86


def cosine_similarity(a: list[float], b: list[float]) -> float:
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    if not norm:
        return 0.0
    return sum(x * y for x, y in zip(a, b)) / norm


async def rank_by_similarity(
    user: User, vector: list[float]
) -> list[tuple[float, WardrobeItem]]:
    """The user's embedded items, most similar first."""
    items = await WardrobeItem.find(WardrobeItem.user_id == user.id).to_list()
    scored = [
        (cosine_similarity(vector, item.embedding), item)
        for item in items
        if item.embedding
    ]
    return sorted(scored, key=lambda pair: pair[0], reverse=True)


def matches_text(item: WardrobeItem, query: str) -> bool:
    """Plain keyword fallback for when embeddings are unavailable."""
    haystack = " ".join(
        str(value)
        for value in (
            item.item_type, item.color, item.pattern, item.material,
            item.season, item.category.value if item.category else "",
            item.ai_description,
        )
        if value
    ).lower()
    return all(word in haystack for word in query.lower().split())
