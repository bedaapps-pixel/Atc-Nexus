from django.urls import path

from .views import Health, Rules

urlpatterns = [path("health", Health.as_view(), name="health"),
               path("rules", Rules.as_view(), name="rules")]
