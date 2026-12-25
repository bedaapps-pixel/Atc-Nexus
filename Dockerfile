# One image: the pages are built first, then served by the same program that answers them.
FROM node:22-alpine AS pages
WORKDIR /pages
COPY frontend/package.json frontend/package-lock.json ./
COPY frontend/vendor vendor
RUN npm ci --no-audit --no-fund
COPY frontend .
RUN npm run build

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 NEXUS_SITE=/app/site
# Pieces of memory over 1 MB, as uploads take them, go back when they are done with. Otherwise each upload leaves some.
ENV MALLOC_MMAP_THRESHOLD_=1048576
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir --disable-pip-version-check -r requirements.txt \
 && useradd --system --no-create-home --shell /usr/sbin/nologin nexus
COPY backend/manage.py .
COPY backend/ahead ahead
COPY backend/ai ai
COPY backend/engine engine
COPY backend/nexus nexus
COPY backend/planning planning
COPY backend/team team
COPY --from=pages /pages/dist site
# Compressed once here, with brotli and gzip, so that a first visit fetches some 210 KB and not 800.
RUN python -m whitenoise.compress --quiet site
USER nexus
EXPOSE 8000
# Threads are many because one that waits for half a request costs little. A database of 100
# connections allows 2 x 42, with the worker, the assistant and a backup beside them.
CMD ["gunicorn", "nexus.wsgi", "--bind", "0.0.0.0:8000", "--workers", "2", "--threads", "42", "--timeout", "60", "--graceful-timeout", "55", "--access-logfile", "-", "--no-control-socket"]
