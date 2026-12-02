# LessonForge web image (Next.js, dev mode).
FROM node:20-slim

WORKDIR /repo/packages/inkroom-web
COPY packages/inkroom-web/package.json packages/inkroom-web/package-lock.json* ./
RUN npm install
COPY packages/inkroom-web/ ./
RUN npm run build

WORKDIR /repo/apps/web

# Install dependencies first for better layer caching.
COPY apps/web/package.json ./
COPY apps/web/package-lock.json* ./
RUN npm install

# Application source (overlaid by a bind-mount in dev compose; node_modules is
# preserved via an anonymous volume declared in docker-compose.yml).
COPY apps/web/ ./

EXPOSE 3000
CMD ["npm", "run", "dev"]
