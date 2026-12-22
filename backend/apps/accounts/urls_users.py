from django.urls import path

from . import views_users as v
from .views_photos import UserPhoto

urlpatterns = [
    path("", v.UserList.as_view(), name="user-list"),
    path("<int:pk>", v.UserDetail.as_view(), name="user-detail"),
    path("<int:pk>/photo", UserPhoto.as_view(), name="user-photo"),
    path("<int:pk>/reset-password", v.UserResetPassword.as_view(), name="user-reset-password"),
]
