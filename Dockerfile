FROM node:24-alpine AS build
WORKDIR /game
COPY package*.json ./
COPY packages/engine/package.json packages/engine/package.json
COPY packages/server/package.json packages/server/package.json
COPY packages/client/package.json packages/client/package.json
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /game
COPY --from=build /game/package.json ./
COPY --from=build /game/node_modules ./node_modules
COPY --from=build /game/packages/engine/package.json ./packages/engine/package.json
COPY --from=build /game/packages/engine/dist ./packages/engine/dist
COPY --from=build /game/packages/server/package.json ./packages/server/package.json
COPY --from=build /game/packages/server/dist ./packages/server/dist
COPY --from=build /game/packages/client/dist ./dist/client
ENV PORT=3001 MATCHES_DIR=/data/matches
EXPOSE 3001
CMD ["node", "packages/server/dist/index.js"]
