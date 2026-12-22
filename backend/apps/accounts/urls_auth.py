from django.urls import path

from . import views_auth as v
from .views_photos import MyPhoto

urlpatterns = [
    path("csrf", v.Csrf.as_view(), name="auth-csrf"),
    path("login", v.Login.as_view(), name="auth-login"),
    path("logout", v.Logout.as_view(), name="auth-logout"),
    path("me", v.Me.as_view(), name="auth-me"),
    path("me/preferences", v.Preferences.as_view(), name="auth-preferences"),
    path("me/photo", MyPhoto.as_view(), name="auth-photo"),
    path("password", v.PasswordChange.as_view(), name="auth-password"),
]
