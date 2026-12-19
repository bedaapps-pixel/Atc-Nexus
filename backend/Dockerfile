FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN groupadd --system nexus && useradd --system --gid nexus --home /app --shell /usr/sbin/nologin nexus
WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY --chown=nexus:nexus . .
RUN chmod +x docker/entrypoint.sh && mkdir -p /data/private && chown -R nexus:nexus /data

USER nexus
ENV NEXUS_PRIVATE_STORAGE=/data/private
EXPOSE 8000
ENTRYPOINT ["docker/entrypoint.sh"]
CMD ["gunicorn", "config.wsgi", "--bind", "0.0.0.0:8000", "--workers", "3", "--timeout", "120", "--access-logfile", "-"]
