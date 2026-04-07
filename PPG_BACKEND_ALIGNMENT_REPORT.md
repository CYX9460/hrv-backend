# PPG 采集闭环 · 前后端对齐报告（精简版）

基于：`FRONTEND_CAPTURE_FLOW.md`（前端真实采集/字段） + 当前后端实现（`/api/v1/hrv-sessions`、`/api/v1/hrv/compute`）。

## 1) 前端页面与路由（TabBar）

- 采集：`/pages/capture/index`
- 评估：`/pages/score/index`
- 记录：`/pages/log/index`
- 设置：`/pages/settings/index`

H5（hash）示例：`http://localhost:5173/#/pages/capture/index`

## 2) 端上 PPG 关键参数（前端实现）

- **帧率**：\(15\) fps（`onCameraFrame`）
- **峰值检测**：
  - `minPeakDistanceMs = 320`
  - `minProminence = 0.5`
- **RR 合法范围（端上过滤）**：\[300, 2000\] ms
- **质量评分**：`ppgQuality0To100`（0–100）

## 3) 后端 RR 校验/清洗（两处接口一致）

后端对 `rr_ms` 统一处理（`src/lib/rrQuality.js`）：

- 删除 `NaN/Infinity`
- 删除超范围（默认）：\[300, 2000\] ms（可配：`RR_MIN_MS/RR_MAX_MS`）
- 轻量离群剔除：MAD（默认开启）
- **最小点数（默认）**：
  - `POST /api/v1/hrv/compute`：≥ **30**（`RR_MIN_COUNT_COMPUTE`）
  - `POST /api/v1/hrv-sessions`（用于计算并返回指标）：≥ **30**（`RR_MIN_COUNT_SESSION_COMPUTE`）

不足则返回 **400**，错误体固定为：

```json
{
  "error": "VALIDATION_ERROR",
  "message": "rr_ms 无效或点数不足（至少 30 个）",
  "details": [{ "field": "rr_ms", "code": "TOO_SHORT", "min": 30, "got": 18 }]
}
```

## 4) 采集页 → 上传会话（前端对接要点）

### 请求（最小字段）

`POST /api/v1/hrv-sessions`

- `client_session_id`（uuid）
- `recorded_at`（ISO8601）
- `duration_ms`（默认 30000）
- `device_source`（前端历史字段：`sim|polar|watch`；后端也支持 `camera`）
- `tag/note`（可选）
- `rr_ms:number[]`

### 增量可选字段（已支持）

- `capture_method`: `camera_ppg|ble_hrm|apple_watch|sim`
- `signal_quality`: 0–100（对齐前端 `ppgQuality0To100`）
- `sample_rate_hz`: 15
- `ppg_meta`: object（脱敏元数据；**不要**存帧/图像）

### 响应（前端会消费）

- `hrv_metrics.{hr_bpm,rmssd_ms,sdnn_ms,rr_count}`
- `fatigue_0_100`
- `recommendation.{drink_title,drink_detail,trigger}`

> 备注：后端额外返回 `recommendation.push_plan`（闭环触发/引导/复测），前端可后续接入，不影响现有对接。

## 5) 评估页 → 服务端计算（优先）

`POST /api/v1/hrv/compute`

body：

- `rr_ms`（必填）
- `tag`（可选）
- （可选）`capture_method/signal_quality/sample_rate_hz`

响应中仍保留旧字段：

- `hrv_metrics`
- `fatigue_0_100`
- `drink_title/drink_detail/trigger`

并新增：

- `recommendation.push_plan.{should_push,push_at,binaural_beats,follow_up}`

## 6) 环境变量（关键量）

- `FATIGUE_PUSH_THRESHOLD`：默认 **65**
- `POST_EXERCISE_DELAY_MIN`：默认 **10**
- `THEANINE_ABSORB_MIN`：默认 **30**
- `RR_MIN_MS`/`RR_MAX_MS`：默认 **300/2000**
- `RR_MIN_COUNT_COMPUTE`：默认 **30**
- `RR_MIN_COUNT_SESSION_COMPUTE`：默认 **30**
- `DEBUG_HRV=true`：响应会附带 `debug`（联调用，前端勿依赖）

