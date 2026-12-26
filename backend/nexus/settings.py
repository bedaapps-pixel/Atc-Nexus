"""Every setting that differs from one place to another comes from the environment (.env.example)."""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if value is None:
        raise ImproperlyConfigured(f"{name} is not set")
    return value


DEBUG = env("NEXUS_DEBUG", "0") == "1"
SECRET_KEY = env("NEXUS_SECRET_KEY", "only-for-development" if DEBUG else None)
if not DEBUG and len(SECRET_KEY) < 50:
    raise ImproperlyConfigured("NEXUS_SECRET_KEY needs at least 50 characters")
VERSION = env("NEXUS_VERSION", "local")
DOMAIN = env("NEXUS_DOMAIN", "localhost" if DEBUG else None)
HTTPS = env("NEXUS_HTTPS", "0" if DEBUG else "1") == "1"
ALLOWED_HOSTS = [DOMAIN, "localhost", "127.0.0.1"]
CSRF_TRUSTED_ORIGINS = [f"https://{DOMAIN}"] if HTTPS else [f"http://{DOMAIN}:8000", "http://localhost:5173"]
# How many proxies stand in front and add the visitor's address: one, the server's Traefik.
PROXIES = int(env("NEXUS_PROXIES", "1"))

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "planning",
    "team",
    "ai",
    "ahead",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "planning.web.Headers",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",  # after them, or its files go out without their protection
    "django.middleware.gzip.GZipMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
]
ROOT_URLCONF = "nexus.urls"
WSGI_APPLICATION = "nexus.wsgi.application"
TEMPLATES: list[dict] = []

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": env("POSTGRES_HOST", "127.0.0.1"),
        "PORT": env("POSTGRES_PORT", "5432"),
        "NAME": env("POSTGRES_DB", "nexus"),
        "USER": env("POSTGRES_USER", "nexus"),
        "PASSWORD": env("POSTGRES_PASSWORD", "nexus" if DEBUG else None),
        # A new one for each request: one that is kept also keeps the room of the largest file it ever sent.
        "CONN_MAX_AGE": 0,
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "planning.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]
SESSION_ENGINE = "planning.sessions"
SESSION_COOKIE_AGE = 8 * 60 * 60
SESSION_COOKIE_NAME = "nexus_session"
SESSION_COOKIE_SECURE = HTTPS
CSRF_COOKIE_SECURE = HTTPS
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_NAME = "nexus_csrf"
CSRF_FAILURE_VIEW = "planning.web.csrf_failed"
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_REFERRER_POLICY = "same-origin"
SECURE_HSTS_SECONDS = 31536000 if HTTPS else 0
X_FRAME_OPTIONS = "DENY"
# Traefik sends http on to https, and the other names of this domain are not ours to decide about. W003: planning/web.py
# asks for the form token, once it is known who sends and how much. A middleware would read everything before that.
SILENCED_SYSTEM_CHECKS = ["security.W003", "security.W005", "security.W008", "security.W021"]

# Five workbooks of at most 32 MB. Larger parts go to a temporary file, not to memory.
FILES_MAX = 5
DATA_UPLOAD_MAX_NUMBER_FILES = 20  # one more than five gets a sentence, a flood gets nothing
DATA_UPLOAD_MAX_MEMORY_SIZE = 512 * 1024  # of everything else. Most calls take less (`web.BODY_MOST`)

LANGUAGE_CODE = "en"
TIME_ZONE = "Asia/Riyadh"
USE_TZ = True
USE_I18N = False

SITE = Path(env("NEXUS_SITE", str(BASE_DIR.parent / "frontend" / "dist")))
STATIC_URL = "/static/"
WHITENOISE_ROOT = SITE if SITE.is_dir() else None
WHITENOISE_INDEX_FILE = False


def WHITENOISE_IMMUTABLE_FILE_TEST(path: str, url: str) -> bool:
    return url.startswith("/assets/")


LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"line": {"format": "{asctime} {levelname} {name} {message}", "style": "{"}},
    "handlers": {"out": {"class": "logging.StreamHandler", "formatter": "line"}},
    "root": {"handlers": ["out"], "level": "INFO"},
}
