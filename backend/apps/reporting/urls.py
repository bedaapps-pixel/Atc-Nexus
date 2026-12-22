from django.urls import path

from . import views as v

urlpatterns = [
    path("", v.Catalog.as_view(), name="reports"),
    path("saved", v.Saved.as_view(), name="saved-reports"),
    path("saved/<int:pk>", v.SavedDetail.as_view(), name="saved-report"),
    path("exports", v.Exports.as_view(), name="report-exports"),
    path("exports/<uuid:pk>", v.ExportDetail.as_view(), name="report-export"),
    path("exports/<uuid:pk>/download", v.ExportDownload.as_view(), name="report-export-download"),
    path("<slug:report_id>/preview", v.Preview.as_view(), name="report-preview"),
    path("<slug:report_id>/export", v.Export.as_view(), name="report-export-create"),
]
