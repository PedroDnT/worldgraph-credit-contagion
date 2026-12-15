FROM node:24-alpine
WORKDIR /repo
RUN npm install -g pnpm@10.34.10
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/worldgraph-engine/package.json packages/worldgraph-engine/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY packages/worldgraph-engine packages/worldgraph-engine
COPY apps/web apps/web
CMD ["pnpm", "--filter", "@worldgraph/web", "dev", "--host", "0.0.0.0"]
