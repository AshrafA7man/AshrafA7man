# بيتبني من المجلد الرئيسي للمشروع (عشان يضم لوحة الإدارة):
#   docker build -f backend/Dockerfile .
FROM --platform=$BUILDPLATFORM node:22-slim AS admin
WORKDIR /admin
COPY admin-web/package*.json ./
RUN npm ci
COPY admin-web/ ./
RUN npm run build

FROM node:22-slim AS build
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npx prisma generate && npm run build && npm prune --omit=dev

FROM node:22-slim
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
ENV ADMIN_WEB_DIR=/app/admin
ENV WEBAPPS_DIR=/app/webapps
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-seed ./dist-seed
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./
COPY --from=admin /admin/dist ./admin
# نسخة المتصفح من التطبيقات (بتتبني في GitHub Actions قبل Docker)
COPY webapps/ ./webapps
EXPOSE 3000
# تطبيق تحديثات قاعدة البيانات وإنشاء حساب المدير ثم تشغيل السيرفر
CMD ["sh", "-c", "npx prisma migrate deploy && node dist-seed/seed.js && node dist/main.js"]
