"""Permanently remove an account and everything stored for it."""
import logging

from db.setup_db import get_gridfs
from models.Model import Profile, User, WardrobeItem
from services.image_service import delete_image

logger = logging.getLogger(__name__)


async def delete_account(user: User) -> None:
    image_ids: set[str] = set()

    items = await WardrobeItem.find(WardrobeItem.user_id == user.id).to_list()
    for item in items:
        image_ids.update(filter(None, (item.front_image_id, item.back_image_id)))

    profile = await Profile.find_one(Profile.user_id == user.id)
    if profile and profile.profile_picture_url:
        image_ids.add(str(profile.profile_picture_url))

    # Uploads that never became items are only findable by their file name.
    names = [f"{prefix}_{user.id}{suffix}"
             for prefix, suffix in (("front", ".webp"), ("back", ".webp"), ("avatar", ""))]
    async for stored in get_gridfs().find({"filename": {"$in": names}}):
        image_ids.add(str(stored._id))

    for image_id in image_ids:
        await delete_image(image_id)
    await WardrobeItem.find(WardrobeItem.user_id == user.id).delete()
    if profile:
        await profile.delete()
    # Last, so a failure above can simply be retried by the user.
    await user.delete()
    logger.info("Deleted account %s with %d items", user.id, len(items))
