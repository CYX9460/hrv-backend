const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const config = require('./config');
const { authMiddleware } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const feedbackRecordsRoutes = require('./routes/feedbackRecords');
const hrvSessionsRoutes = require('./routes/hrvSessions');
const hrvComputeRoutes = require('./routes/hrvCompute');
const preferencesRoutes = require('./routes/preferences');

const app = express();
app.use(cors());
app.use(express.json({ limit: '512kb' }));

app.get('/', (req, res) => {
  const db =
    mongoose.connection.readyState === 1
      ? 'connected'
      : mongoose.connection.readyState === 2
        ? 'connecting'
        : 'disconnected';
  res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"/><title>HRV API</title></head>
<body style="font-family:sans-serif;max-width:42rem;margin:2rem;line-height:1.6">
  <h1>HRV 小程序后端</h1>
  <p>服务已运行。HTTP 接口在 <code>/api/v1</code> 下。</p>
  <p><strong>MongoDB：</strong> <code>${db}</code>（详见 <a href="/health">/health</a>）</p>
  <ul>
    <li><a href="/health">GET /health</a> — 健康检查与数据库状态</li>
    <li>认证：<code>POST /api/v1/auth/wechat</code></li>
  </ul>
</body></html>`);
});

app.get('/health', (req, res) => {
  const db = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.json({ ok: true, db });
});

app.use('/api/v1/auth', authRoutes);

const apiV1Protected = express.Router();
apiV1Protected.use(authMiddleware);
apiV1Protected.use('/feedback-records', feedbackRecordsRoutes);
apiV1Protected.use('/hrv-sessions', hrvSessionsRoutes);
apiV1Protected.use('/hrv', hrvComputeRoutes);
apiV1Protected.use('/me', preferencesRoutes);
app.use('/api/v1', apiV1Protected);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Internal server error' });
});

async function connectDb() {
  if (!config.mongoUri) {
    console.warn('MONGODB_URI is empty; set it in .env');
    return;
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri);

  // 确保唯一索引/幂等索引生效（例如 feedback-records 的 client_record_id）
  try {
    // eslint-disable-next-line global-require
    const { FeedbackRecord } = require('./models/FeedbackRecord');
    // eslint-disable-next-line global-require
    const HrvSession = require('./models/HrvSession');
    // eslint-disable-next-line global-require
    const UserPreference = require('./models/UserPreference');
    // eslint-disable-next-line global-require
    const User = require('./models/User');

    await Promise.all([
      FeedbackRecord.syncIndexes(),
      HrvSession.syncIndexes(),
      UserPreference.syncIndexes(),
      User.syncIndexes(),
    ]);
  } catch (e) {
    console.warn('Index sync failed (non-fatal):', e.message);
  }
}

module.exports = { app, connectDb };

