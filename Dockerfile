# --- build the 3D site ---------------------------------------------------
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- runtime: one Node process serves site + API + WebSocket ---------------
FROM node:24-slim
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 TRUST_PROXY=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server/index.ts ./server/index.ts
RUN mkdir -p server-data/uploads && chown -R node:node server-data
USER node
EXPOSE 8080
CMD ["node", "server/index.ts"]
