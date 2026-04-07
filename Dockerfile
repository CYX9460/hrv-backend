FROM node:18-alpine

WORKDIR /app

# 先复制依赖清单以利用缓存
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 再复制源码
COPY src ./src
COPY entrypoint.sh ./entrypoint.sh

RUN chmod +x ./entrypoint.sh

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

# Sealos/容器运行时可通过参数传 production/prod
ENTRYPOINT ["./entrypoint.sh"]
CMD ["production"]

