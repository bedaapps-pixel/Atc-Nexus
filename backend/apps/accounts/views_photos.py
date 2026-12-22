from django.http import HttpResponse
from rest_framework import serializers
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from . import photos
from .models import ProfilePhoto, User
from .serializers import MeSerializer, UserSerializer
from .views_users import ManageUsers


class PhotoSerializer(serializers.Serializer):
    photo = serializers.FileField()


class ChangePhoto(APIView):
    parser_classes = [MultiPartParser]
    answer = UserSerializer

    def person(self, pk) -> User:
        return get_object_or_404(User, pk=pk)

    def put(self, request, pk=None):
        data = PhotoSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = self.person(pk)
        photos.change(user, data.validated_data["photo"], actor=request.user, request=request)
        return Response(self.answer(user).data)

    def delete(self, request, pk=None):
        user = self.person(pk)
        photos.remove(user, actor=request.user, request=request)
        return Response(self.answer(user).data)


class UserPhoto(ChangePhoto):
    permission_classes = [ManageUsers]


class MyPhoto(ChangePhoto):
    answer = MeSerializer

    def person(self, pk) -> User:
        return self.request.user


class Photo(APIView):
    """For every signed-in user: the application shows people to each other."""

    def get(self, request, pk, key):
        row = get_object_or_404(ProfilePhoto, pk=pk, user__photo_key=key)
        response = HttpResponse(bytes(row.image), content_type="image/jpeg")
        response["Cache-Control"] = "private, max-age=86400"
        return response
