from django.urls import path

from .views import Health, Rules, System

urlpatterns = [path("health", Health.as_view(), name="health"),
               path("system", System.as_view(), name="system"),
               path("rules", Rules.as_view(), name="rules")]
