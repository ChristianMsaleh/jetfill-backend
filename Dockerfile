# JetFill backend — production container
FROM node:20-slim

WORKDIR /app

# Install deps first for better layer caching
COPY package.json ./
RUN npm install --omit=dev

# App source
COPY . .

# Hosts set PORT; default to 8787 for local runs
ENV PORT=8787
EXPOSE 8787

CMD ["node", "server.js"]
