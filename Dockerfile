FROM node:22-bookworm-slim AS web-build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY app ./app
COPY src ./src
COPY jsconfig.json next.config.mjs postcss.config.mjs ./
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_TILE_URL
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/pothole-env
ENV PYTHON_BIN=/opt/pothole-env/bin/python BIND_HOST=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1 DATA_DIR=/var/potholewatch
COPY backend/requirements.txt backend/requirements-demo.txt ./backend/
RUN /opt/pothole-env/bin/pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu && \
    /opt/pothole-env/bin/pip install --no-cache-dir -r backend/requirements.txt
COPY --from=web-build --chown=node:node /app /app
COPY --chown=node:node backend ./backend
COPY --chown=node:node scripts/serve.mjs ./scripts/serve.mjs
RUN mkdir -p /var/potholewatch && chown node:node /var/potholewatch
USER node
EXPOSE 3000
CMD ["npm", "start"]
