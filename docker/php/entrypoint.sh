#!/bin/sh
# Prepares the application, then runs the container's command (php-fpm or a queue worker).
set -e

cd /var/www/html

if [ -z "$APP_KEY" ]; then
    echo "APP_KEY is not set. Generate one with: docker compose run --rm app php artisan key:generate --show" >&2
    exit 1
fi

mkdir -p storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs storage/app/private

echo "Waiting for the database at ${DB_HOST}:${DB_PORT:-3306}..."
until php -r 'try { new PDO(sprintf("mysql:host=%s;port=%s", getenv("DB_HOST"), getenv("DB_PORT") ?: 3306), getenv("DB_USERNAME"), getenv("DB_PASSWORD")); } catch (Throwable $e) { exit(1); }'; do
    sleep 2
done

# Only the main app container runs migrations and seeding.
if [ "${CONTAINER_ROLE:-app}" = "app" ]; then
    php artisan migrate --force

    companies=$(php -r '$pdo = new PDO(sprintf("mysql:host=%s;port=%s;dbname=%s", getenv("DB_HOST"), getenv("DB_PORT") ?: 3306, getenv("DB_DATABASE")), getenv("DB_USERNAME"), getenv("DB_PASSWORD")); echo $pdo->query("select count(*) from companies")->fetchColumn();')

    if [ "${SEED_ON_FIRST_RUN:-true}" = "true" ] && [ "$companies" = "0" ]; then
        echo "Empty database: loading the synthetic demo data (this takes a minute)..."
        php artisan db:seed --force
    fi

    php artisan config:cache
    php artisan route:cache
    php artisan view:cache
fi

# Files created above (logs, sample imports, caches) belong to root; PHP-FPM and the
# queue worker run as www-data.
chown -R www-data:www-data storage bootstrap/cache

# PHP-FPM drops to www-data for its workers itself; anything else (the queue worker) runs as www-data.
if [ "$1" = "php-fpm" ]; then
    exec "$@"
fi

exec su-exec www-data "$@"
