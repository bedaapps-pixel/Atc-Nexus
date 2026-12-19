"""ATC Nexus deterministic planning engine.

Framework-free: receives normalized inputs, returns structured results.
Django, Celery and the UI only call into this package.
"""

from .rules import RULE_VERSION

__all__ = ["RULE_VERSION"]
