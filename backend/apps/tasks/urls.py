from django.urls import path

from . import views as v

urlpatterns = [
    path("", v.Tasks.as_view(), name="tasks"),
    path("people", v.People.as_view(), name="task-people"),
    path("<int:pk>", v.TaskDetail.as_view(), name="task"),
    path("<int:pk>/comment", v.Comment.as_view(), name="task-comment"),
    path("<int:pk>/assign", v.Assign.as_view(), name="task-assign"),
    path("<int:pk>/complete", v.Complete.as_view(), name="task-complete"),
]
