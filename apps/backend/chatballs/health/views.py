from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.http import JsonResponse
from redis.exceptions import RedisError


def live(request):
    surface = settings.CHATBALLS_RUNTIME_SURFACE
    return JsonResponse(
        {"status": "ok", "service": f"chatballs-{surface}", "surface": surface}
    )


def ready(request):
    checks = {"database": False, "redis": False}

    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            checks["database"] = cursor.fetchone()[0] == 1
    except DatabaseError:
        pass

    try:
        cache.set("healthcheck", "ok", timeout=5)
        checks["redis"] = cache.get("healthcheck") == "ok"
    except (OSError, RedisError):
        pass

    status_code = 200 if all(checks.values()) else 503
    return JsonResponse(
        {"status": "ok" if status_code == 200 else "degraded", "checks": checks},
        status=status_code,
    )
