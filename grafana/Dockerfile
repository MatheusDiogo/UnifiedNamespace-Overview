FROM grafana/grafana:latest

COPY provisioning /etc/grafana/provisioning
COPY dashboards /etc/grafana/dashboards

# Embutível em iframe, com visitantes anônimos como Viewer
ENV GF_SERVER_HTTP_PORT=3000 \
    GF_SECURITY_ALLOW_EMBEDDING=true \
    GF_SECURITY_COOKIE_SAMESITE=none \
    GF_SECURITY_COOKIE_SECURE=true \
    GF_AUTH_ANONYMOUS_ENABLED=true \
    GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer \
    GF_USERS_DEFAULT_THEME=dark \
    GF_ANALYTICS_REPORTING_ENABLED=false \
    GF_ANALYTICS_CHECK_FOR_UPDATES=false \
    GF_NEWS_NEWS_FEED_ENABLED=false \
    GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH=/etc/grafana/dashboards/linha-1.json \
    PGHOST=timescaledb \
    PGPORT=5432 \
    PGDATABASE=uns \
    PGUSER=postgres

EXPOSE 3000
