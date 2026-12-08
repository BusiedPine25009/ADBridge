FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json vite.config.ts ./
COPY src/ADBridge.Web ./src/ADBridge.Web
ENV VITE_API_BASE_URL=http://localhost:8080
EXPOSE 5173
CMD ["npm", "run", "dev"]
