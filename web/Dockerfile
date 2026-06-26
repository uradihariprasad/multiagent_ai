# Multi-stage build: web (static) + server (node)
FROM node:20-alpine AS base
WORKDIR /app
COPY package.json package-lock.json* tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm install --workspaces=false || npm install

FROM base AS web-build
COPY shared/ ./shared/
COPY web/ ./web/
RUN npm install --workspace web
RUN npm run build --workspace web

FROM base AS server
COPY shared/ ./shared/
COPY server/ ./server/
RUN npm install --workspace server
RUN npm run build --workspace server || true
ENV PORT=4000
EXPOSE 4000
CMD ["npm", "run", "start", "--workspace", "server"]
