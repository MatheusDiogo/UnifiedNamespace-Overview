FROM timescale/timescaledb:latest-pg17

# Banco usado pelo historiador do UNS
ENV POSTGRES_DB=uns \
    PGDATA=/var/lib/postgresql/data/pgdata

COPY init.sql /docker-entrypoint-initdb.d/10-uns.sql

EXPOSE 5432
