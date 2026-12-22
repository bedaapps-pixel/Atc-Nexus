from django.urls import path

from . import views as v

imports = [
    path("", v.ImportList.as_view(), name="import-list"),
    path("<int:pk>", v.ImportDetail.as_view(), name="import-detail"),
    path("<int:pk>/issues", v.ImportIssues.as_view(), name="import-issues"),
    path("<int:pk>/publish", v.ImportPublish.as_view(), name="import-publish"),
    path("<int:pk>/discard", v.ImportDiscard.as_view(), name="import-discard"),
]

snapshots = [
    path("", v.SnapshotHistory.as_view(), name="snapshot-history"),
    path("active", v.ActiveSnapshot.as_view(), name="snapshot-active"),
    path("<int:pk>/restore", v.SnapshotRestore.as_view(), name="snapshot-restore"),
]

quality = [
    path("", v.QualityIssues.as_view(), name="quality-issues"),
    path("summary", v.QualitySummary.as_view(), name="quality-summary"),
]
