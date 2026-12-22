from django.urls import path

from . import views as v

urlpatterns = [
    path("", v.Notifications.as_view(), name="notifications"),
    path("read", v.Read.as_view(), name="notifications-read"),
]
