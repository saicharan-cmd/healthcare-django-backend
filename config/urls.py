from django.contrib import admin
from django.http import JsonResponse
from django.shortcuts import render
from django.urls import include, path


def frontend(request):
    """Serve the CareBridge single-page frontend (same origin as the API)."""
    return render(request, "frontend/index.html")


def health_check(request):
    return JsonResponse({"status": "ok", "service": "healthcare-backend"})


urlpatterns = [
    path("", frontend, name="frontend"),
    path("health/", health_check, name="health-check"),
    path("admin/", admin.site.urls),
    path("api/", include("api.urls")),
]
