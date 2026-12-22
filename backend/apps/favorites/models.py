"""Personal bookmarks. Kept by code, order number or report, so they survive every new publication."""

from django.conf import settings
from django.db import models
from django.utils import timezone


class Favorite(models.Model):
    class Kind(models.TextChoices):
        MATERIAL = "material", "Material"
        ORDER = "order", "Manufacturing order"
        REPORT = "report", "Report"
        SAVED_REPORT = "saved_report", "Saved report"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=12, choices=Kind.choices)
    key = models.CharField(max_length=300, help_text="Material code, order number, report id or saved report number")
    uom = models.CharField(max_length=60, blank=True, help_text="Materials only: a code is planned per unit")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]
        constraints = [models.UniqueConstraint(fields=["user", "kind", "key", "uom"], name="favorite_once")]

    def __str__(self):
        return f"{self.kind} {self.key}"
