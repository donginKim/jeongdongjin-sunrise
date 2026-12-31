FROM node:22-alpine
WORKDIR /app
COPY package.json server.js filter.js ./
COPY public ./public
RUN mkdir data && chown node:node data
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
