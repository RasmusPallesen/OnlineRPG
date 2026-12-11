# Bygger klient og server og laver et lille produktionsimage.
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app

# Afhængigheder først (caches så længe lockfilen er uændret).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build \
  && pnpm --filter @onlinerpg/server deploy --prod --legacy /out \
  && cp -r packages/client/dist /out/client-dist

FROM node:22-slim
ENV NODE_ENV=production \
    PORT=2567 \
    CLIENT_DIST=/app/client-dist
WORKDIR /app
# Claude Code CLI til AI-spilmesteren (kaldes med abonnementet; se docs/DEPLOY.md, afsnit "AI-spilmesteren").
RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force
COPY --from=build /out ./
USER node
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
