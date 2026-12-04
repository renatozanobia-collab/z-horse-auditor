# Z-Horse Auditor image for Railway. Same Bun version as CriaCerta, which already runs there.
# HOST=0.0.0.0 makes the server reachable, and then it refuses to start without AUDITOR_PASSWORD.
FROM oven/bun:1.4.2-slim
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile
COPY server.ts ./
COPY src ./src
COPY data ./data
COPY fixtures ./fixtures
COPY public ./public
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["bun", "server.ts"]
