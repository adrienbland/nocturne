FROM node:22-alpine
RUN apk add --no-cache docker-cli
WORKDIR /runner
COPY runner.mjs .
USER root
CMD ["node", "runner.mjs"]
