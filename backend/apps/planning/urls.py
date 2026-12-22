from django.urls import path

from . import views as v

# Codes and units are free text (slashes, spaces), so records are addressed by query parameters.
plan = [
    path("overview", v.Overview.as_view(), name="plan-overview"),
    path("materials", v.Materials.as_view(), name="plan-materials"),
    path("material", v.Material.as_view(), name="plan-material"),
    path("material/demand", v.MaterialDemand.as_view(), name="plan-material-demand"),
    path("material/period", v.MaterialPeriod.as_view(), name="plan-material-period"),
    path("orders", v.Orders.as_view(), name="plan-orders"),
    path("order", v.OrderDetail.as_view(), name="plan-order"),
    path("shortages", v.Shortages.as_view(), name="plan-shortages"),
    path("receipts", v.Receipts.as_view(), name="plan-receipts"),
    path("overlaps", v.Overlaps.as_view(), name="plan-overlaps"),
    path("overlaps/<int:pk>/remove", v.OverlapRemove.as_view(), name="plan-overlap-remove"),
    path("transfer/options", v.TransferOptions.as_view(), name="plan-transfer-options"),
    path("transfer/compare", v.TransferCompare.as_view(), name="plan-transfer-compare"),
    path("search", v.Search.as_view(), name="plan-search"),
    path("facets", v.Facets.as_view(), name="plan-facets"),
]

procurement = [
    path("actions", v.ProcurementActions.as_view(), name="procurement-actions"),
]

exclusions = [
    path("", v.Exclusions.as_view(), name="exclusions"),
    path("candidates", v.ExclusionCandidates.as_view(), name="exclusion-candidates"),
    path("<int:pk>/remove", v.ExclusionRemove.as_view(), name="exclusion-remove"),
]
