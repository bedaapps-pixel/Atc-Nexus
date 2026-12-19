"""Uniform error body: {"code": ..., "message": ..., "detail": ...}."""

from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler


class Conflict(exceptions.APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "The record changed. Refresh and try again."


class BusinessRuleError(exceptions.APIException):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
    default_code = "rule_violation"
    default_detail = "The request breaks a business rule."

    def __init__(self, message, code=None, detail=None):
        super().__init__(message, code)
        self.extra = detail or {}


def _first_message(data):
    if isinstance(data, list) and data:
        return _first_message(data[0])
    if isinstance(data, dict) and data:
        key, value = next(iter(data.items()))
        msg = _first_message(value)
        return msg if key in ("non_field_errors", "detail") else f"{key}: {msg}"
    return str(data)


def handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, exceptions.ValidationError):
        body = {"code": "invalid", "message": _first_message(exc.detail), "detail": response.data}
    else:
        detail = response.data.get("detail") if isinstance(response.data, dict) else response.data
        code = exc.get_codes() if hasattr(exc, "get_codes") else "error"
        if isinstance(code, dict):
            code = code.get("detail", "error")
        body = {"code": code if isinstance(code, str) else "error", "message": str(detail),
                "detail": getattr(exc, "extra", {})}
    return Response(body, status=response.status_code, headers=_headers(response))


def _headers(response):
    return {k: v for k, v in response.items() if k.lower() in {"retry-after", "www-authenticate"}}
