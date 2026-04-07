# HRV 小程序 · 后端接口（新版：含摄像头/穿戴采集 + 推荐闭环）

> 目标：替换“演示逻辑”，做成真实小程序的数据闭环。  
> 本文是**前端对接用**接口文件：包含采集（手机摄像头/穿戴）→ 计算 → 触发（推送/引导）→ 30 分钟复测 → 数据沉淀。

## 0. Base URL

- **线上**：`https://ystqkwemjalk.sealosbja.site`
- **本地**：`http://127.0.0.1:3000`（或后端实际端口）

统一前缀：`/api/v1`

## 1. 认证

### 1.1 小程序登录换 Token

- **POST** `/api/v1/auth/wechat`
- **body**

```json
{ "code": "wx.login() 返回的 code", "appid": "可选" }
```

- **200**

```json
{ "access_token": "...", "expires_in": 604800, "refresh_token": "...", "token_type": "Bearer" }
```

### 1.2 业务接口鉴权

除登录与健康检查外，均需 Header：

```http
Authorization: Bearer <access_token>
```

## 2. 设备与采集：统一抽象

采集的核心目标：服务端最终得到 **RR 间期序列 `rr_ms[]`**（单位 ms），用以计算 HRV、疲劳指数与推荐。

### 2.1 `device_source`

| 值 | 含义 |
|---|---|
| `camera` | 手机摄像头 PPG（小程序端计算 RR） |
| `polar` | Polar H10 / BLE 心率带（优先 RR 或 beat-to-beat） |
| `watch` | Apple Watch / HealthKit 等（由 App/中间层同步） |
| `sim` | 模拟（测试） |

> 说明：**后端无法直接“调用摄像头/蓝牙”**，只能接收客户端采集结果（PPG 原始/特征 or RR）。

### 2.2 采集会话 `capture_session`

用于“采集→评估→闭环复测”的主线数据结构。建议前端每次采集生成 `client_session_id`（uuid）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `client_session_id` | string | 是 | 客户端 uuid（幂等） |
| `recorded_at` | string | 否 | ISO8601，不传则用当前时间 |
| `duration_ms` | number | 是 | 采集时长 |
| `device_source` | string | 是 | 见 2.1 |
| `rr_ms` | number[] | 是* | *推荐必传；若走 PPG 原始流，可先传 `ppg_frames` 见 2.4 |
| `tag` | string | 否 | 场景标签，如“运动后10分钟” |
| `note` | string | 否 | 备注 |
| `exercise_ended_at` | string | 否 | ISO8601，运动结束时间（用于“运动后 X 分钟触发”） |

## 3. 采集接口（手机摄像头 / 穿戴设备）

你可以二选一：

- **方案 A（推荐 MVP）**：前端负责把 PPG/BLE 数据转成 RR（`rr_ms[]`），后端只做计算与闭环。  
- **方案 B（增强）**：前端上传 PPG 原始特征，后端做 RR 提取（算法成本更高，且需更复杂的质量控制）。

### 3.1 上传采集会话（RR 已在端上算好）

- **POST** `/api/v1/hrv-sessions`
- **body**（见 2.2）

```json
{
  "client_session_id": "660e8400-e29b-41d4-a716-446655440001",
  "recorded_at": "2026-04-07T08:29:00.000Z",
  "duration_ms": 30000,
  "device_source": "camera",
  "exercise_ended_at": "2026-04-07T08:20:00.000Z",
  "rr_ms": [820, 835, 828, 841],
  "tag": "运动后10分钟",
  "note": ""
}
```

- **201**（会返回计算结果 + 闭环计划）

```json
{
  "id": "sess_yyy",
  "client_session_id": "660e8400-e29b-41d4-a716-446655440001",
  "hrv_metrics": { "hr_bpm": 72, "rmssd_ms": 12.2, "sdnn_ms": 7.8, "rr_count": 4 },
  "fatigue_0_100": 92,
  "recommendation": {
    "fatigue_0_100": 92,
    "drink_title": "建议补水",
    "drink_detail": "建议饮用：250–350ml 温水或电解质饮料，少量多次。",
    "trigger": "疲劳指数≥65（当前：92）；基于 RMSSD（当前 12.2 ms）",
    "push_plan": {
      "should_push": true,
      "push_at": "2026-04-07T08:30:00.000Z",
      "reason": "疲劳指数阈值：65；当前：92；运动后触发延迟：10min",
      "binaural_beats": {
        "enabled": true,
        "preset": "relax_focus",
        "start_at": "2026-04-07T08:30:00.000Z",
        "duration_sec": 240,
        "note": "建议配合声光/呼吸引导 3–5 分钟，随后按饮用建议补水；30 分钟后复测以对齐吸收窗口。"
      },
      "follow_up": {
        "suggested_at": "2026-04-07T09:00:00.000Z",
        "window_min": 30,
        "items": ["hrv_retest", "self_fatigue_1_10", "sleep_1_10"]
      }
    }
  }
}
```

### 3.2 实时/分片上传（可选，适合摄像头/长采集）

> 可选增强：当采集时长较长，或希望实时给出“质量/是否继续采集”的反馈时使用。

- **POST** `/api/v1/capture-sessions/init`
- **POST** `/api/v1/capture-sessions/:id/chunks`（上传 RR chunk 或 PPG 特征 chunk）
- **POST** `/api/v1/capture-sessions/:id/finish`（结束并返回结果）

（若你确定要上此方案，我再按你们前端采集实现细节把 chunk 格式定死。）

### 3.3 BLE 穿戴（Polar H10）对接建议（前端侧）

后端接口仍是 **3.1**。前端只需把 BLE 采到的 beat-to-beat / RR 组装成 `rr_ms[]` 上传即可。

### 3.4 摄像头 PPG 对接建议（前端侧）

后端接口仍是 **3.1**。前端建议输出：

- `rr_ms[]`（端上峰值检测/IBI 推断）
- `quality_score`（可选：0–1 或 0–100）
- 采集条件（是否开闪光灯、fps、手指遮挡等）作为 `note/tag` 或扩展字段

## 4. 计算接口（不存会话，仅计算）

用于“即时评估页”直接算结果。

- **POST** `/api/v1/hrv/compute`
- **body**

```json
{
  "rr_ms": [820, 835, 828, 841],
  "exercise_ended_at": "2026-04-07T08:20:00.000Z",
  "tag": "运动后10分钟"
}
```

- **200**

```json
{
  "hrv_metrics": { "hr_bpm": 72, "rmssd_ms": 12.2, "sdnn_ms": 7.8, "rr_count": 4 },
  "fatigue_0_100": 92,
  "drink_title": "建议补水",
  "drink_detail": "建议饮用：250–350ml 温水或电解质饮料，少量多次。",
  "trigger": "疲劳指数≥65（当前：92）；基于 RMSSD（当前 12.2 ms）",
  "recommendation": { "...同上 recommendation 全量..." : "..." }
}
```

## 5. 推送与闭环（AI 闭环核心）

### 5.1 推送触发规则（服务端输出）

后端在 `recommendation.push_plan` 中输出完整链路：

- **是否触发**：`should_push`
- **触发时机**：`push_at`
  - 若提供 `exercise_ended_at`：`exercise_ended_at + X分钟`（默认 X=10）
  - 否则：当前时间（或由前端自行延迟）
- **引导建议**：`binaural_beats`
  - `preset`：预设名（前端映射到音频/声光引导）
  - `duration_sec`：建议 3–5 分钟
  - `start_at`：与 `push_at` 同步
- **复测建议**：`follow_up.suggested_at = push_at + 30min`
  - 对齐茶氨酸吸收窗口（默认 30min）

### 5.2 小程序订阅消息（建议新增接口）

为实现“疲劳指数超过阈值后推送”，建议前端在小程序内提交订阅状态/模板 id：

- **POST** `/api/v1/push/subscribe`

```json
{
  "template_id": "TEMPLATE_ID",
  "scene": "drink_recommendation",
  "accept": true
}
```

> 服务端可在 `push_at` 触发时通过云函数/服务发送订阅消息（具体实现取决于你们部署形态）。

（如你们要服务端真正“定时触发”，建议再加：`POST /api/v1/push/schedules` 创建定时任务。）

## 6. 内测反馈记录（保持原逻辑）

### 6.1 保存一条内测反馈

- **POST** `/api/v1/feedback-records`

```json
{
  "recorded_at": "2026-04-07T08:30:00.000Z",
  "tag": "运动后10分钟",
  "note": "晚上睡眠不足",
  "device_source": "camera",
  "hr_bpm": 72,
  "rmssd_ms": 34,
  "sdnn_ms": 33,
  "fatigue_0_100": 55,
  "self_fatigue_1_10": 7,
  "sleep_1_10": 6,
  "drink_title": "建议补水",
  "drink_detail": "建议饮用：250-350ml……",
  "trigger": "疲劳指数≥65（当前：55）",
  "client_record_id": "550e8400-e29b-41d4-a716-446655440000",
  "exercise_ended_at": "2026-04-07T08:20:00.000Z",
  "beverage_taken_at": "2026-04-07T08:31:00.000Z",
  "app_version": "1.2.3"
}
```

其它：`GET /api/v1/feedback-records`、`GET /api/v1/feedback-records/export` 同原接口。

## 7. 用户偏好（可选）

- **GET** `/api/v1/me/preferences`
- **PUT** `/api/v1/me/preferences`

```json
{ "default_duration_ms": 30000, "default_device_source": "camera" }
```

## 8. 错误体约定

```json
{
  "error": "VALIDATION_ERROR",
  "message": "xxx",
  "details": [{ "field": "rr_ms", "code": "too_short" }]
}
```



