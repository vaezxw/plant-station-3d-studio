# 构建阶段
FROM node:20-alpine AS builder
WORKDIR /app
ARG BUILD_ENV=prod
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build:${BUILD_ENV}

# 运行阶段（Nginx 静态托管与反向代理）
FROM nginx:1.27-alpine AS runner
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
