# Rahoot as a web server. Build: docker build -t rahoot .   Run: see README.md
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY public ./public
COPY samples ./samples
ENV PORT=3456 RAHOOT_DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3456
USER node
CMD ["node", "server/cli.js"]
