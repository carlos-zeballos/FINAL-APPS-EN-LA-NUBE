FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json ./
COPY src src
COPY web web
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY db db
USER node

FROM runtime AS anticipos
EXPOSE 8081
CMD ["node","dist/anticipos.js"]

FROM runtime AS reservas
COPY --from=build /app/public public
EXPOSE 8080
CMD ["node","dist/reservas.js"]
