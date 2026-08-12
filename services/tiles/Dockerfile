# Static host for PMTiles (single-file vector tiles served over HTTP range).
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
# The generated sochi.pmtiles is mounted at /usr/share/nginx/html (see compose).
EXPOSE 8080
