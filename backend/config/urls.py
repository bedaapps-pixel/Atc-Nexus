from django.urls import include, path

from apps.snapshots import urls as snapshot_urls

urlpatterns = [
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls_auth")),
    path("api/v1/users/", include("apps.accounts.urls_users")),
    path("api/v1/audit/", include("apps.audit.urls")),
    path("api/v1/imports/", include(snapshot_urls.imports)),
    path("api/v1/snapshots/", include(snapshot_urls.snapshots)),
    path("api/v1/quality/", include(snapshot_urls.quality)),
]
