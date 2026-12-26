FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ARG BASE_URL
RUN test -n "$BASE_URL" || (echo "Set the BASE_URL build argument to your https:// address" && exit 1)
RUN pnpm test && BASE_URL="$BASE_URL" pnpm run build

FROM nginx:alpine
# Don't add X-Frame-Options here: Word on the web shows the panel in a frame.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
