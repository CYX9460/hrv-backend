require('dotenv').config();

module.exports = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-me',
  authOptional: process.env.AUTH_OPTIONAL === 'true',

  // 推荐闭环参数（不改接口，仅影响返回建议的细节）
  fatiguePushThreshold: Number(process.env.FATIGUE_PUSH_THRESHOLD) || 65,
  // 运动后延迟多久开始允许触发（分钟）
  postExerciseDelayMin: Number(process.env.POST_EXERCISE_DELAY_MIN) || 10,
  // 茶氨酸吸收窗口（分钟），用于声光/Binaural 引导与复测时机建议
  theanineAbsorbMin: Number(process.env.THEANINE_ABSORB_MIN) || 30,

  // RR 校验/清洗参数（摄像头 PPG / 穿戴统一）
  rrMinMs: Number(process.env.RR_MIN_MS) || 300,
  rrMaxMs: Number(process.env.RR_MAX_MS) || 2000,
  // PPG RR 建议最小点数（compute / sessions 的计算部分一致）
  rrMinCountCompute: Number(process.env.RR_MIN_COUNT_COMPUTE) || 30,
  rrMinCountSessionCompute: Number(process.env.RR_MIN_COUNT_SESSION_COMPUTE) || 30,

  // 可选：输出 debug 字段（前端不应依赖）
  debugHrv: process.env.DEBUG_HRV === 'true',
};
