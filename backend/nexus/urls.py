from django.urls import path, re_path

from planning import buying, notes, order, orders, overview, views

urlpatterns = [
    path("api/me", views.me),
    path("api/sign-in", views.sign_in),
    path("api/sign-out", views.sign_out),
    path("api/password", views.password),
    path("api/revision", views.revision),
    path("api/data", views.data),
    path("api/uploads", views.upload),
    path("api/uploads/<int:pk>/publish", views.publish),
    path("api/uploads/<int:pk>/withdraw", views.withdraw),
    path("api/plans/<int:pk>/use", views.use_again),
    path("api/findings", views.findings),
    path("api/materials", views.materials),
    path("api/materials.xlsx", views.materials_excel),
    path("api/materials/idle", views.idle_materials),
    path("api/materials/<int:n>", views.material),
    path("api/shortages", views.shortages),
    path("api/shortages.xlsx", views.shortages_excel),
    path("api/orders", orders.orders),
    path("api/orders/<int:n>", order.order),
    path("api/notes/reasons", notes.reasons),
    path("api/notes/messages", notes.messages),
    path("api/buying", buying.buying),
    path("api/buying/supplier", buying.supplier),
    path("api/buying/material/<int:n>", buying.to_buy),
    path("api/overview", overview.overview),
    path("api/health", views.health),
    re_path(r"^api/(?P<rest>.*)$", views.unknown),
    re_path(r"^.*$", views.page),
]
