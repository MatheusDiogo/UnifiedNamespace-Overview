FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY src ./src
COPY public ./public

# 8080: página web (Railway define PORT) · 4840: OPC UA (rede privada)
ENV PORT=8080 OPCUA_PORT=4840
EXPOSE 8080 4840

CMD ["node", "src/server.js"]
