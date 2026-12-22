from django.urls import path

from . import views as v

urlpatterns = [path("", v.Favorites.as_view(), name="favorites")]
