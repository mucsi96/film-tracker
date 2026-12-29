# Node runs the TypeScript directly; the mock has no dependencies.
FROM docker.io/library/node:24-slim
WORKDIR /app
COPY package.json server.ts ./
USER node
CMD ["node", "server.ts"]
