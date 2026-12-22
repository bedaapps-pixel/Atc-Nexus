from django.urls import path

from .views import Health, Rules, System
from .views_errors import BrowserError, ErrorDetail, Errors

urlpatterns = [path("health", Health.as_view(), name="health"),
               path("system", System.as_view(), name="system"),
               path("errors/", Errors.as_view(), name="error-list"),
               path("errors/browser", BrowserError.as_view(), name="error-browser"),
               path("errors/<int:pk>", ErrorDetail.as_view(), name="error-detail"),
               path("rules", Rules.as_view(), name="rules")]
