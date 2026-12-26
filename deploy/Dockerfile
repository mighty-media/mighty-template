# Every image of the project. Build from the repository root, for example:
#   docker build -f deploy/Dockerfile --target app .
# Keep the Bun version in step with "packageManager" in package.json.

FROM oven/bun:1.4.5 AS source
WORKDIR /repo
COPY . .
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

FROM source AS app-build
RUN cd apps/app && bun run build

FROM source AS website-build
ARG COMMIT_SHA=""
RUN cd apps/website && COMMIT_SHA="$COMMIT_SHA" bun run build
# Compressed once here, so that nginx spends no CPU on it for every request.
RUN find apps/website/dist/client -type f -size +1k \
    \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.json' -o -name '*.svg' -o -name '*.xml' \) \
    -exec gzip -9 -k {} +

# One bundled script, so that the setup image needs no node_modules.
FROM source AS setup-build
RUN bun build --target=bun --outfile=/out/setup.js scripts/appwrite-deploy.ts

# The app: server rendering and the files of the installable web app.
FROM oven/bun:1.4.5-slim AS app
WORKDIR /app
COPY --from=app-build /repo/apps/app/.output ./
ARG COMMIT_SHA=""
ENV NODE_ENV=production PORT=3000 COMMIT_SHA=$COMMIT_SHA
USER bun
EXPOSE 3000
HEALTHCHECK CMD ["bun", "-e", "fetch('http://127.0.0.1:3000/app-config.js').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["bun", "server/index.mjs"]

# The website and docs: static files.
FROM nginxinc/nginx-unprivileged:1.28-alpine AS website
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=website-build /repo/apps/website/dist/client /usr/share/nginx/html
COPY --chmod=755 deploy/website-config.sh /docker-entrypoint.d/40-app-config.sh
EXPOSE 8080

# Runs once: database migrations and the Appwrite function.
FROM oven/bun:1.4.5-slim AS setup
WORKDIR /app
COPY --from=setup-build /out/setup.js scripts/setup.js
COPY appwrite/migrations appwrite/migrations
COPY functions/api functions/api
USER bun
CMD ["bun", "scripts/setup.js"]
