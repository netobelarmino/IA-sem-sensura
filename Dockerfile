FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY public ./public
COPY content ./content
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "src/server.js"]
