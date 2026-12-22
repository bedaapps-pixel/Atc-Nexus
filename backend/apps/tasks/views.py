from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts import photos
from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.core.pagination import Pagination

from . import services
from .models import Task

PEOPLE = ("created_by", "assignee", "completed_by")


class CreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=4000, allow_blank=True, default="")
    assignee = serializers.IntegerField()
    material_code = serializers.CharField(max_length=300, allow_blank=True, trim_whitespace=False, default="")
    material_uom = serializers.CharField(max_length=300, allow_blank=True, trim_whitespace=False, default="")
    order_ref = serializers.CharField(max_length=200, allow_blank=True, default="")
    po = serializers.CharField(max_length=200, allow_blank=True, default="")
    action = serializers.CharField(max_length=20, allow_blank=True, default="")
    source_key = serializers.CharField(max_length=1000, allow_blank=True, trim_whitespace=False, default="")


class CommentSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=4000)


class ChangeSerializer(serializers.Serializer):
    holder = serializers.IntegerField()  # who held it on the user's screen
    note = serializers.CharField(max_length=500, allow_blank=True, default="")


class AssignSerializer(ChangeSerializer):
    assignee = serializers.IntegerField()


def person(user) -> dict | None:
    return {"id": user.pk, "full_name": user.full_name, "photo": photos.url(user)} if user else None


def days(since, until) -> int:
    """Whole plant calendar days (Asia/Riyadh); frozen once the task is completed."""
    return (timezone.localdate(until or timezone.now()) - timezone.localdate(since)).days


def payload(task: Task, user) -> dict:
    return {
        "id": task.pk, "title": task.title, "description": task.description, "status": "completed" if task.completed_at
        else "open", "created_by": person(task.created_by), "created_at": task.created_at,
        "assignee": person(task.assignee), "assigned_at": task.assigned_at, "completed_by": person(task.completed_by),
        "completed_at": task.completed_at, "updated_at": task.updated_at, "material_code": task.material_code,
        "material_uom": task.material_uom, "order_ref": task.order_ref, "po": task.po, "action": task.action,
        "pending_days": days(task.assigned_at, task.completed_at),
        "total_age": days(task.created_at, task.completed_at), "can_manage": services.can_manage(user, task),
    }


def detail(task_id: int, user) -> dict:
    task = get_object_or_404(Task.objects.select_related(*PEOPLE), pk=task_id)
    history = [{"kind": "created", "at": task.created_at, "by": person(task.created_by)}]
    history += [{"kind": "assigned", "at": a.at, "by": person(a.assigned_by), "to": person(a.assignee), "text": a.note}
                for a in task.assignments.select_related("assignee", "assigned_by")]
    history += [{"kind": "comment", "at": c.at, "by": person(c.author), "text": c.body}
                for c in task.comments.select_related("author")]
    history.sort(key=lambda h: h["at"])
    if task.completed_at:
        history.append({"kind": "completed", "at": task.completed_at, "by": person(task.completed_by)})
    return {**payload(task, user), "history": history}


class TaskView(APIView):
    permission_classes = [capability_required(Capability.PARTICIPATE_TASKS)]

    def read(self, serializer) -> dict:
        data = serializer(data=self.request.data)
        data.is_valid(raise_exception=True)
        return dict(data.validated_data)


def task_rows(user, params):
    """One view of the task list; the screen and its Excel export both read it."""
    completed = params.get("view") == "completed"
    rows = Task.objects.filter(completed_at__isnull=not completed)
    if params.get("view") == "mine":
        rows = rows.filter(assignee=user)
    if term := params.get("search", "").strip():
        match = Q()
        for field in ("title", "description", "material_code", "order_ref", "po", "assignee__full_name"):
            match |= Q(**{f"{field}__icontains": term})
        rows = rows.filter(match)
    order = ["-completed_at", "-id"] if completed else ["assigned_at", "id"]
    return rows.select_related(*PEOPLE).order_by(*order)


class Tasks(TaskView):
    def get(self, request):
        open_tasks = Task.objects.filter(completed_at__isnull=True)
        mine = open_tasks.filter(assignee=request.user)
        paginator = Pagination()
        page = paginator.paginate_queryset(task_rows(request.user, request.query_params), request, view=self)
        response = paginator.get_paginated_response([payload(t, request.user) for t in page])
        response.data["counts"] = {"mine": mine.count(), "team": open_tasks.count()}
        return response

    def post(self, request):
        v = self.read(CreateSerializer)
        task = services.create(request.user, assignee_id=v.pop("assignee"), request=request, **v)
        return Response(detail(task.pk, request.user), status=status.HTTP_201_CREATED)


class People(TaskView):
    def get(self, request):
        return Response({"results": [person(u) for u in services.people()]})


class TaskDetail(TaskView):
    def get(self, request, pk):
        return Response(detail(pk, request.user))


class Comment(TaskView):
    def post(self, request, pk):
        services.comment(request.user, get_object_or_404(Task, pk=pk), self.read(CommentSerializer)["body"])
        return Response(detail(pk, request.user), status=status.HTTP_201_CREATED)


class Assign(TaskView):
    def post(self, request, pk):
        v = self.read(AssignSerializer)
        services.assign(request.user, pk, holder_id=v["holder"], assignee_id=v["assignee"], note=v["note"],
                        request=request)
        return Response(detail(pk, request.user))


class Complete(TaskView):
    def post(self, request, pk):
        v = self.read(ChangeSerializer)
        services.complete(request.user, pk, holder_id=v["holder"], note=v["note"], request=request)
        return Response(detail(pk, request.user))
