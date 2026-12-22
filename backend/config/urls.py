from django.urls import include, path

from apps.accounts.views_photos import Photo
from apps.planning import urls as planning_urls
from apps.snapshots import urls as snapshot_urls

urlpatterns = [
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls_auth")),
    path("api/v1/users/", include("apps.accounts.urls_users")),
    path("api/v1/photos/<int:pk>/<slug:key>", Photo.as_view(), name="photo"),
    path("api/v1/audit/", include("apps.audit.urls")),
    path("api/v1/imports/", include(snapshot_urls.imports)),
    path("api/v1/snapshots/", include(snapshot_urls.snapshots)),
    path("api/v1/quality/", include(snapshot_urls.quality)),
    path("api/v1/plan/", include(planning_urls.plan)),
    path("api/v1/procurement/", include(planning_urls.procurement)),
    path("api/v1/tasks/", include("apps.tasks.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/favorites/", include("apps.favorites.urls")),
    path("api/v1/reports/", include("apps.reporting.urls")),
    path("api/v1/exclusions/", include(planning_urls.exclusions)),
]
