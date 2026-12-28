# Every image of the project. Build from the repository root, for example:
#   docker build -f deploy/Dockerfile --target app .
# Keep the Bun version in step with "packageManager" in package.json. The digests fix the exact
# images; Dependabot raises them together with the tags.

# The build output is the same for every CPU, so it is built once, on the builder's own CPU
# instead of emulating the others. That is what $BUILDPLATFORM is for, which the rule misses.
# nosemgrep: rules.dockerfile.best-practice.avoid-platform-with-from
FROM --platform=$BUILDPLATFORM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS source
WORKDIR /repo
COPY . .
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

FROM source AS app-build
WORKDIR /repo/apps/app
RUN bun run build

FROM source AS website-build
ARG COMMIT_SHA=""
WORKDIR /repo/apps/website
RUN COMMIT_SHA="$COMMIT_SHA" bun run build
# Compressed once here, so that nginx spends no CPU on it for every request.
RUN find dist/client -type f -size +1k \
    \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.json' -o -name '*.svg' -o -name '*.xml' \
      -o -path '*/api/search/*' \) \
    -exec gzip -9 -k {} +

# One bundled script, so that the setup image needs no node_modules.
FROM source AS setup-build
RUN bun build --target=bun --outfile=/out/setup.js scripts/appwrite-deploy.ts

# The app: server rendering and the files of the installable web app.
FROM oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643 AS app
WORKDIR /app
COPY --from=app-build /repo/apps/app/.output ./
ARG COMMIT_SHA=""
ENV NODE_ENV=production PORT=3000 COMMIT_SHA=$COMMIT_SHA
USER bun
EXPOSE 3000
HEALTHCHECK CMD ["bun", "-e", "fetch('http://127.0.0.1:3000/app-config.js').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["bun", "server/index.mjs"]

# The website and docs: static files.
FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS website
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=website-build /repo/apps/website/dist/client /usr/share/nginx/html
COPY --chmod=755 deploy/website-config.sh /docker-entrypoint.d/40-app-config.sh
EXPOSE 8080

# Runs once: database migrations and the Appwrite function.
FROM oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643 AS setup
WORKDIR /app
COPY --from=setup-build /out/setup.js scripts/setup.js
COPY appwrite/migrations appwrite/migrations
COPY functions/api functions/api
USER bun
CMD ["bun", "scripts/setup.js"]
