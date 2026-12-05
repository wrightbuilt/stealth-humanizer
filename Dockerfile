# syntax=docker/dockerfile:1
# Pin the base by digest (F7). Refresh with:
#   docker buildx imagetools inspect node:22-slim   (use the index "Digest:")
ARG NODE_IMAGE=node:22-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* are inlined at build time; set the client default provider here.
ENV NEXT_PUBLIC_DEFAULT_PROVIDER=openai
RUN npm run build

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# The standalone server runs `node server.js` and needs no package manager.
# Remove the base image's global npm/yarn/corepack: it slims the image and drops
# their bundled-dependency CVEs (picomatch CVE-2026-33671, sigstore CVE-2026-48815)
# which live under /usr/local/lib/node_modules/npm and would otherwise fail the
# Trivy fixable-CRITICAL/HIGH gate even though our app never uses them.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
      /usr/local/lib/node_modules/corepack /usr/local/bin/corepack \
      /opt/yarn-v* /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Apply Debian security fixes newer than the pinned base (Trivy gate).
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*
# Next.js standalone server bundle + static assets + public dir.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# The server-side style-model loader reads data/models/ relative to the cwd.
COPY --from=build /app/data/models/corpus-style-model.json ./data/models/corpus-style-model.json
USER 1000:1000
EXPOSE 3000
CMD ["node", "server.js"]
