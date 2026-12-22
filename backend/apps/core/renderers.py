from decimal import Decimal

from rest_framework.renderers import JSONRenderer
from rest_framework.utils.encoders import JSONEncoder


class ExactEncoder(JSONEncoder):
    """Quantities leave the server as plain decimal strings. The default encoder turns them into floats."""

    def default(self, obj):
        if isinstance(obj, Decimal):
            return format(obj.normalize(), "f") if obj else "0"
        return super().default(obj)


class ExactJSONRenderer(JSONRenderer):
    encoder_class = ExactEncoder
