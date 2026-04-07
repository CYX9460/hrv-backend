# 最后一次前后端对齐测试 · Checklist（发后端确认用）

本文用于“最后一次联调确认”，请后端按条目逐项确认/反馈。  
前端仓库基于当前实现：摄像头 PPG（mp-weixin）→ rr_ms → `hrv-sessions` / `hrv/compute` → `feedback-records`。

---

## 0. 固定约定（全局）

- **Base URL（线上）**：`https://ystqkwemjalk.sealosbja.site`（勿末尾加 `/`）
- **基础路径**：`/api/v1`
- **鉴权**：除 `POST /api/v1/auth/wechat` 外均需

```http
Authorization: Bearer <access_token>
```

- **字段命名**：snake_case（后端为准）
- **统一错误体**（400/401/409/500 等）：

```json
{
  "error": "VALIDATION_ERROR",
  "message": "说明文字",
  "details": [{ "field": "rr_ms", "code": "TOO_SHORT", "min": 30, "got": 18 }]
}
```

---

## 1. 前端页面路由（确认无误即可）

来自 `src/pages.json`：

- 采集：`/pages/capture/index`
- 评估：`/pages/score/index`
- 记录：`/pages/log/index`
- 设置：`/pages/settings/index`

---

## 2. 端上 PPG 采集参数（后端用于诊断/门控参考）

前端（mp-weixin）：

- 帧率：**15 fps**
- rr_ms 过滤范围：**[300, 2000] ms**
- 峰值检测（端上简化）：`minPeakDistanceMs=320`、`minProminence=0.5`
- 质量评分：`ppgQuality0To100`（0–100）

> 说明：端上质量评分只用于 UI 门控与提示；最终 rr_ms 合法性仍以**后端校验**为准。

---

## 3. 后端 RR 校验/清洗（必须两处一致）

请后端确认以下逻辑在两处接口一致：

- 删除 NaN/Infinity
- 删除超范围（建议默认）：[300,2000] ms（可 env 配置）
- 轻量离群剔除（如 MAD）
- **最小点数门控**：`>= 30`

当 rr_ms 不足/无效时返回 **400**，错误体符合 §0。

---

## 4. 采集页 → 上传会话（`POST /api/v1/hrv-sessions`）

### 4.1 前端请求（最小字段）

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

### 4.2 前端请求（增量可选字段，若后端已支持请确认）

```json
{
  "capture_method": "camera_ppg|ble_hrm|apple_watch|sim",
  "signal_quality": 0,
  "sample_rate_hz": 15,
  "ppg_meta": {}
}
```

### 4.3 后端响应（前端会消费的字段）

请后端确认成功响应包含：

```json
{
  "id": "sess_xxx",
  "client_session_id": "uuid",
  "hrv_metrics": { "hr_bpm": 72, "rmssd_ms": 10.5, "sdnn_ms": 8.2, "rr_count": 30 },
  "fatigue_0_100": 55,
  "recommendation": {
    "fatigue_0_100": 55,
    "drink_title": "…",
    "drink_detail": "…",
    "trigger": "…"
  }
}
```

> 如果 rr_ms 不足 30：返回 400（见 §0/§3）。

---

## 5. 评估页 → 服务端计算（`POST /api/v1/hrv/compute`）

### 5.1 前端请求

```json
{
  "rr_ms": [820, 835, 828, 841],
  "tag": "可选",
  "capture_method": "camera_ppg|sim",
  "signal_quality": 0,
  "sample_rate_hz": 15
}
```

### 5.2 后端响应（前端当前消费）

```json
{
  "hrv_metrics": { "hr_bpm": 72, "rmssd_ms": 10.5, "sdnn_ms": 8.2, "rr_count": 30 },
  "fatigue_0_100": 55,
  "drink_title": "…",
  "drink_detail": "…",
  "trigger": "…"
}
```

### 5.3 新增字段（可选，不影响现有联调）

如后端新增了：

- `recommendation.push_plan`（闭环触发/复测计划）
- `debug`（仅 DEBUG_HRV=true 时返回）

请后端确认这些字段为**可选**，前端目前不依赖。

---

## 6. 保存记录（`POST /api/v1/feedback-records`）与幂等

前端会带 `client_record_id` 做幂等：

- 首次成功：201 返回 `{id, recorded_at, created_at}`
- 重复提交：**409**（前端会提示“记录已存在”）

请后端确认 409 的错误体也符合 §0（可简化 message）。

---

## 7. 列表与导出

- 列表：`GET /api/v1/feedback-records?page=1&page_size=100`
  - 返回 `items/total/page/page_size`
- 导出：`GET /api/v1/feedback-records/export`
  - `Content-Type: text/csv; charset=utf-8`
  - UTF-8 BOM（Excel 兼容）

---

## 8. 前端用户门控（避免无效请求打到后端）

前端采集页已做门控：

- `rrMs.length < 30` 或 `ppgQuality0To100 < 65` 时，“去评估页”按钮置灰并提示原因

因此若后端仍收到大量 `TOO_SHORT`，请协助排查：PPG 帧回调不可用/权限/机型差异导致 rr_ms 仍不足。

---

## 9. 后端需要最后确认的“关键点”（请逐条回复 ✅/❌）

1. `hrv-sessions` 与 `hrv/compute` rr_ms 门控一致且为 **>=30**：✅/❌  
2. 两处错误体字段 `error/message/details` 结构固定：✅/❌  
3. `hrv-sessions` 成功响应一定包含 `recommendation.{drink_title,drink_detail,trigger}`：✅/❌  
4. `feedback-records` 幂等冲突返回 **409**（前端按 409 处理）：✅/❌  
5. `export` 返回 CSV 带 BOM 且 content-type 正确：✅/❌  
6. （可选）已支持 `capture_method/signal_quality/sample_rate_hz` 入库/日志：✅/❌  

