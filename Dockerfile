# Imagem para qualquer VPS (Oracle Cloud, etc.):
#   docker build -t ebrashot .
#   docker run -d --restart unless-stopped -p 80:3000 -v ebrashot-data:/app/data --name ebrashot ebrashot
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY package.json package-lock.json ./
# só dependências de execução (tsx, ws, three); o build já está pronto em dist/
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/shared ./src/shared
COPY tsconfig.json ./
# contas sem banco (DATABASE_URL vazio) ficam em /app/data: monte um volume aqui para não perder
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "start"]
