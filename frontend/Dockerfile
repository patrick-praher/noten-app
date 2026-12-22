# Serves the built Angular app and forwards /api to the backend.
# Build the app first: npm ci && npm run build
FROM docker.io/library/nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist/frontend/browser/ /usr/share/nginx/html/
EXPOSE 8080
