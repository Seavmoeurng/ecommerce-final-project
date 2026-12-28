"""gRPC client for media-worker-service.

The caller must check enrollment first: this internal API signs any stream it is asked for.
"""

import logging

import grpc
import media_service_pb2
import media_service_pb2_grpc

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_channel: grpc.aio.Channel | None = None


def _get_stub() -> media_service_pb2_grpc.MediaServiceStub:
    global _channel
    if _channel is None:
        _channel = grpc.aio.insecure_channel(get_settings().media_grpc_addr)
    return media_service_pb2_grpc.MediaServiceStub(_channel)


async def fetch_signed_stream_url(
    media_id: str, *, user_id: str, course_id: str, lecture_id: str
) -> str | None:
    request = media_service_pb2.StreamUrlRequest(
        user_id=user_id,
        course_id=course_id,
        lecture_id=lecture_id,
        media_asset_id=media_id,
    )
    metadata = (("x-internal-token", get_settings().internal_api_token),)
    try:
        response = await _get_stub().GetSignedStreamUrl(request, timeout=3.0, metadata=metadata)
    except grpc.aio.AioRpcError as exc:
        # NOT_FOUND simply means the video is still being transcoded.
        if exc.code() != grpc.StatusCode.NOT_FOUND:
            logger.warning("GetSignedStreamUrl failed for %s: %s", media_id, exc.details())
        return None
    return response.signed_stream_url or None


async def close_media_channel() -> None:
    global _channel
    if _channel is not None:
        await _channel.close()
        _channel = None
