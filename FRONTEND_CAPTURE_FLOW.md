# 前端对接后端：采集/评估/记录 流程与字段（可直接发后端）

本文基于当前前端工程（uni-app，Vue3，mp-weixin + h5），汇总：

- 页面结构与路由 path（`pages.json`）
- `rr_ms` 生成方式（微信小程序摄像头 PPG 端上算法）
- 本地状态字段与 storage keys（`src/utils/store.ts`）
- 后端接口调用顺序与字段映射（对齐 `BACKEND_API.md`）

---

## 1. 页面路由结构（TabBar）

来自 `src/pages.json`：

| Tab | path |
|-----|------|
| 采集 | `/pages/capture/index` |
| 评估 | `/pages/score/index` |
| 记录 | `/pages/log/index` |
| 设置 | `/pages/settings/index` |

H5 访问示例（hash 路由）：`http://localhost:5173/#/pages/capture/index`

---

## 2. 本地状态（storage keys + 字段）

来自 `src/utils/store.ts`：

- **会话 key**：`hrv_mp_session_v1`
- **记录 key**：`hrv_mp_logs_v1`

`SessionState`（关键字段）：

- `durationMs:number`：采集时长（ms）
- `device:'sim'|'polar'|'watch'`：设备来源（历史字段）
- `captureMethod:'camera_ppg'|'sim'|'ble_hrm'|'apple_watch'`：采集方式（本期默认 `camera_ppg`）
- `tag:string` / `note:string`
- `rrMs:number[]`：最终上传/计算使用的 RR（ms，实际上由 PPG 峰间期 IBI 推断）
- `ppgQuality0To100:number|null`：端上粗略质量评分（0-100），用于提示/门控
- `metrics:{hrBpm,rmssdMs,sdnnMs,rrCount}|null`：当前展示指标（可能来自服务端）
- `fatigue:number|null`、`rec:{title,detail,trigger}|null`

---

## 3. rr_ms 生成方式（摄像头 PPG，端上已实现）

代码位置：`src/pages/capture/index.vue` + `src/utils/ppg/*`

### 3.1 采样（仅 mp-weixin）

- 使用 `camera` 组件预览（后摄 + 闪光灯 on）
- 使用 `wx.createCameraContext().onCameraFrame()` 获取帧数据 `ArrayBuffer`
- 取帧的 **R 通道** 下采样平均（指尖遮挡镜头时红光变化更明显）

得到序列：

- `ppgT[]`：时间戳（ms）
- `ppgX[]`：平均亮度（float）

监听 fps：`15`

### 3.2 预处理与峰值检测（端上简化版）

文件：`src/utils/ppg/ppgSignal.ts`、`src/utils/ppg/peakDetect.ts`

- 去趋势：`detrend(x, 25)`（滑动窗口）
- 平滑：`smooth(dt, 5)`
- 标准化：`zscore(sm)`
- 峰值检测：局部最大 + 最小峰间隔 `minPeakDistanceMs=320`，最小高度 `minProminence=0.5`
- 峰间期转 RR：`RR[i]=t_peak[i]-t_peak[i-1]`，并过滤到 `[300,2000]ms`

### 3.3 质量评分（门控/提示）

文件：`src/utils/ppg/quality.ts`

基于 `rrMs` 做粗略质量打分：

- 有效 RR 比例（过滤非法值后的占比）
- RR 稳定性（cv = sd/mean）

输出：

- `ppgQuality0To100`：0-100
- reason：`信号较差/一般/良好`（用于 UI 提示）

> 备注：这是“能跑通+可解释”的端上实现，后续可由后端 `ppg/analyze` 或更强滤波/门控替换。

---

## 4. 后端接口调用顺序（页面级）

以下接口定义以 `BACKEND_API.md` 为准（base：`{{BASE_URL}}`，统一 Bearer）。

### 4.1 登录（App 启动）

- **mp-weixin**：`wx.login` → `POST /api/v1/auth/wechat`
- 存储：`access_token` 写入 storage（见前端 token utils）

### 4.2 采集页（采集完成/停止后上传会话）

触发：采集自然结束或点击停止后（若有 rrMs）

1) 端上生成 `rr_ms:number[]`
2) **POST** `{{BASE_URL}}/api/v1/hrv-sessions`

请求体（当前前端发送的核心字段）：

```json
{
  "client_session_id": "uuid",
  "recorded_at": "ISO8601",
  "duration_ms": 30000,
  "device_source": "sim|polar|watch",
  "tag": "可选",
  "note": "可选",
  "rr_ms": [820, 835, 828, 841]
}
```

> 后端改造建议（可选增量字段）：`capture_method='camera_ppg'`、`signal_quality`、`sample_rate_hz`。

成功响应（前端会消费并写回 session）：

- `hrv_metrics` → 写入 `session.metrics`
- `fatigue_0_100` → 写入 `session.fatigue`
- `recommendation.{drink_title,drink_detail,trigger}` → 映射为 `session.rec.{title,detail,trigger}`

### 4.3 评估页（优先服务端计算）

触发：进入评估页 `onShow`

1) **POST** `{{BASE_URL}}/api/v1/hrv/compute`

```json
{
  "rr_ms": [820, 835, 828, 841],
  "tag": "可选"
}
```

2) 成功则：

- `hrv_metrics` → 写入 `session.metrics`
- `fatigue_0_100` → 写入 `session.fatigue`
- `drink_title/detail/trigger` → 写入 `session.rec`

3) 失败则：

- 回退端上演示规则（仍允许保存为记录，但会提示“服务端不可用”）

### 4.4 保存记录（评估页点击“保存为记录”）

1) 组装 `POST /api/v1/feedback-records` 请求体（snake_case）
2) 成功返回 `id` → 前端写入本地 log item 的 `id`
3) `409` → 认为已存在，提示即可

### 4.5 记录页

- `GET /api/v1/feedback-records?page=1&page_size=100`
- `GET /api/v1/feedback-records/export`（arraybuffer/csv）

---

## 5. 流程图（端到端）

```mermaid
flowchart TD
  AppLaunch[AppLaunch(mp-weixin)] --> WxLogin[wx.login]
  WxLogin --> AuthWechat["POST /api/v1/auth/wechat"]
  AuthWechat --> TokenStore[storage: access_token]

  TokenStore --> CapturePage[CapturePage /pages/capture/index]
  CapturePage --> PpgStart[StartCameraPPG]
  PpgStart --> PpgFrames[onCameraFrame -> brightness]
  PpgFrames --> SignalProc[Detrend/Smooth/Zscore]
  SignalProc --> Peaks[PeakDetect]
  Peaks --> RrMs[rr_ms (IBI)]
  RrMs --> Quality[qualityFromRr]
  Quality --> SessionStore[storage: hrv_mp_session_v1]
  Quality --> UploadSess["POST /api/v1/hrv-sessions"]
  UploadSess --> SessionUpdate[store: metrics/fatigue/rec]

  SessionUpdate --> ScorePage[ScorePage /pages/score/index]
  ScorePage --> Compute["POST /api/v1/hrv/compute"]
  Compute --> ScoreShow[Show fatigue+recommendation]
  ScoreShow --> SaveRecord["POST /api/v1/feedback-records"]
  SaveRecord --> LogPage[LogPage /pages/log/index]
  LogPage --> List["GET /api/v1/feedback-records"]
  LogPage --> Export["GET /api/v1/feedback-records/export"]
```

---

## 6. 给后端的“必须配合点”（摘要）

- `rr_ms` **校验/清洗**：范围、最小点数、离群、错误体统一（`VALIDATION_ERROR` + `details.field='rr_ms'`）。
- `hrv-sessions` 返回结构按文档：`hrv_metrics/fatigue_0_100/recommendation`。
- 建议增量字段：`capture_method='camera_ppg'`、`signal_quality`、`sample_rate_hz`，用于诊断与算法迭代。

