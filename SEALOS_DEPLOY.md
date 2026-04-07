# Sealos 部署指南（HRV 后端）

## 1) 端口：Sealos 会不会注入 PORT？

不保证。最稳妥做法：**你在 Sealos 应用配置里显式设置 `PORT=3000`**，并把应用对外暴露端口也设为 **3000**。  
本项目默认 `PORT` 不存在时也会用 **3000**（见 `src/config.js`）。

> 注意：`src/index.js` 目前会在端口占用时自动尝试 3001/3002…，但在容器环境不建议依赖该行为；请固定端口。

## 2) 必填环境变量（在 Sealos 控制台配置）

- `MONGODB_URI`：Mongo 连接串（建议带库名与 authSource）  
  示例：`mongodb://root:***@test-db-mongodb...:27017/hrv?authSource=admin`
- `JWT_SECRET`：**生产必须换成强随机长字符串**（至少 32+ 字符）
- `PORT=3000`

可选（按需）：
- `FATIGUE_PUSH_THRESHOLD=65`
- `POST_EXERCISE_DELAY_MIN=10`
- `THEANINE_ABSORB_MIN=30`
- `RR_MIN_MS=300`、`RR_MAX_MS=2000`
- `RR_MIN_COUNT_COMPUTE=30`、`RR_MIN_COUNT_SESSION_COMPUTE=30`
- `DEBUG_HRV=false`
- `AUTH_OPTIONAL=false`（生产务必 false）

## 3) 镜像/启动方式

仓库已新增 `Dockerfile`，启动命令为：

- EntryPoint：`./entrypoint.sh`
- 默认 CMD：`production`（等价于执行 `node src/index.js`）

### 本地构建镜像（可选）

```bash
docker build -t hrv-api:latest .
docker run --rm -p 3000:3000 \
  -e PORT=3000 \
  -e MONGODB_URI='...' \
  -e JWT_SECRET='...' \
  hrv-api:latest
```

## 4) Sealos 控制台配置建议（关键点）

- **容器端口/服务端口**：3000
- **健康检查**：`GET /health`（返回 `{ ok:true, db:'connected' }`）
- **域名**：配置后访问根路径 `/` 会显示说明页

## 5) 上线安全检查（务必）

- 不要把 `.env` 放进镜像/仓库（已删除，仅保留 `.env.example`）
- `JWT_SECRET` 必须更换
- 如果之前密码在文档/聊天中暴露：建议**立刻轮换 MongoDB 密码**

