FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    FAMILYHOOD_HOST=0.0.0.0 \
    PORT=4173 \
    FAMILYHOOD_DATA=/app/data \
    FAMILYHOOD_PREVIEW=0
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir /app/data && chown node:node /app/data
COPY --chown=node:node server.mjs item-rules.mjs ./
COPY --chown=node:node public ./public

USER node
VOLUME ["/app/data"]
EXPOSE 4173
CMD ["node", "server.mjs"]
