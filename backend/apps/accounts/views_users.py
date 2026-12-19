from rest_framework import status
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .capabilities import Capability
from .models import User
from .permissions import capability_required
from .serializers import UserCreateSerializer, UserSerializer, UserUpdateSerializer

ManageUsers = capability_required(Capability.MANAGE_USERS)


class UserList(APIView):
    permission_classes = [ManageUsers]

    def get(self, request):
        users = User.objects.prefetch_related("grants")
        if request.query_params.get("active") in ("true", "false"):
            users = users.filter(is_active=request.query_params["active"] == "true")
        for user in users:
            user._grant_cache = {g.permission for g in user.grants.all()}
        return Response({"results": UserSerializer(users, many=True).data})

    def post(self, request):
        data = UserCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        values = dict(data.validated_data)
        grants = set(values.pop("grants", []))
        user, temp = services.create_user(actor=request.user, request=request, grants=grants, **values)
        body = UserSerializer(user).data
        body["temporary_password"] = temp  # shown once; never stored or logged in clear
        return Response(body, status=status.HTTP_201_CREATED)


class UserDetail(APIView):
    permission_classes = [ManageUsers]

    def get(self, request, pk):
        return Response(UserSerializer(get_object_or_404(User, pk=pk)).data)

    def patch(self, request, pk):
        get_object_or_404(User, pk=pk)
        data = UserUpdateSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        values = dict(data.validated_data)
        grants = values.pop("grants", None)
        expected = values.pop("expected_updated_at", None)
        user = services.update_user(actor=request.user, request=request, user_id=pk, changes=values,
                                    grants=set(grants) if grants is not None else None,
                                    expected_updated_at=expected)
        return Response(UserSerializer(user).data)


class UserResetPassword(APIView):
    permission_classes = [ManageUsers]

    def post(self, request, pk):
        get_object_or_404(User, pk=pk)
        user, temp = services.reset_password(actor=request.user, request=request, user_id=pk)
        body = UserSerializer(user).data
        body["temporary_password"] = temp
        return Response(body)
