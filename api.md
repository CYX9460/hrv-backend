# HRV 小程序 · 后端接口说明（供后端开发）

这是一个基于note js的后端项目，我的数据库连接方式为：mongodb://root:3003TN59mc29Kyae@test-db-mongodb.ns-9m6y651y.svc:27017

> **现状**：当前仓库内前端**未接入任何 HTTP 接口**，采集会话与内测记录均使用 `uni.setStorageSync` 本地存储（见 `src/utils/store.ts`）。  
> 本文档按现有数据结构与业务闭环，约定**推荐**的后端 REST 设计，后端实现后前端可把「保存 / 拉取列表 / 导出」改为请求这些接口。

**建议基础路径前缀**：`/api/v1`（可按团队规范调整）

**建议数据格式**：`application/json; charset=utf-8`

**建议认证**：小程序使用微信 `code` 换 `session` / JWT；请求头示例：  
`Authorization: Bearer <access_token>`

---

## 一、核心数据模型（与前端类型对齐）

### 1.1 设备来源 `device_source`

| 值 | 说明 |
|----|------|
| `sim` | 模拟数据（演示） |
| `polar` | Polar H10（或同类 BLE） |
| `watch` | Apple Watch / HealthKit 等 |

前端展示文案可映射为：`模拟` / `Polar H10` / `Apple Watch`。

### 1.2 HRV 指标 `hrv_metrics`（与 `src/utils/hrv.ts` 中 `HrvMetrics` 一致）

| 字段 | 类型 | 说明 |
|------|------|------|
| `hr_bpm` | number \| null | 由 RR 估算的心率（bpm） |
| `rmssd_ms` | number \| null | RMSSD（毫秒） |
| `sdnn_ms` | number \| null | SDNN（毫秒） |
| `rr_count` | integer | 有效 RR 点个数 |

### 1.3 疲劳与推荐 `recommendation`（与 `buildRecommendation` 输出一致）

| 字段 | 类型 | 说明 |
|------|------|------|
| `fatigue_0_100` | integer | 疲劳指数 0–100 |
| `drink_title` | string | 建议饮用标题 |
| `drink_detail` | string | 建议饮用详情 |
| `trigger` | string | 触发原因说明（可审计） |

> 说明：当前疲劳与推荐逻辑**在前端计算**；若迁到服务端，请求体仍应带原始 `rr_ms[]` 或服务端从设备侧拉取，由服务端计算后回写上述字段。

### 1.4 内测反馈记录 `feedback_record`（与 `LogItem` 对齐）

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `recorded_at` | string (ISO8601) | 是 | 记录时间，建议使用 UTC 或带时区 |
| `tag` | string | 否 | 场景标签 |
| `note` | string | 否 | 备注 |
| `device_source` | string | 是 | 见 1.1 |
| `hr_bpm` | number | 是* | *无有效数据时与后端约定是否允许 null |
| `rmssd_ms` | number | 是* | |
| `sdnn_ms` | number | 是* | |
| `fatigue_0_100` | integer | 是 | |
| `self_fatigue_1_10` | integer \| null | 否 | 主观疲劳 1–10 |
| `sleep_1_10` | integer \| null | 否 | 睡眠质量 1–10 |
| `drink_title` | string | 是 | |
| `drink_detail` | string | 是 | |
| `trigger` | string | 是 | |

可选扩展（内测与科研常用）：  
`beverage_taken_at`（饮用时间）、`exercise_ended_at`（运动结束时间）、`client_id`（幂等）、`app_version`。

### 1.5 采集会话（可选独立存储，便于审计原始 RR）

若需服务端留存原始波形，可增加：

| 字段 | 类型 | 说明 |
|------|------|------|
| `duration_ms` | integer | 采集时长，如 30000 |
| `rr_ms` | number[] | RR 间期序列（毫秒） |
| `device_source` | string | 见 1.1 |
| `tag` | string | 场景标签 |
| `note` | string | 备注 |
| `client_session_id` | string (uuid) | 客户端生成，用于幂等与关联反馈记录 |

---

## 二、推荐接口清单

### 2.1 提交一条内测反馈记录（主流程）

用户在前端「评估」页点击「保存为记录」时调用。

- **方法 / 路径**：`POST /api/v1/feedback-records`
- **请求体示例**：

```json
{
  "recorded_at": "2026-04-07T08:30:00.000Z",
  "tag": "运动后10分钟",
  "note": "晚上睡眠不足",
  "device_source": "sim",
  "hr_bpm": 72,
  "rmssd_ms": 34,
  "sdnn_ms": 33,
  "fatigue_0_100": 55,
  "self_fatigue_1_10": 7,
  "sleep_1_10": 6,
  "drink_title": "建议饮用（触发）",
  "drink_detail": "建议饮用：250-350ml……",
  "trigger": "疲劳指数≥65（当前：55）",
  "client_record_id": "550e8400-e29b-41d4-a716-446655440000"
}
```

- **成功响应** `201`：

```json
{
  "id": "srv_xxx",
  "recorded_at": "2026-04-07T08:30:00.000Z",
  "created_at": "2026-04-07T08:30:01.000Z"
}
```

- **错误示例**：`400` 参数校验；`401` 未授权；`409` `client_record_id` 重复（若启用幂等）。

---

### 2.2 分页查询内测记录（替代本地列表）

- **方法 / 路径**：`GET /api/v1/feedback-records`
- **Query 参数**（建议）：

| 参数 | 类型 | 说明 |
|------|------|------|
| `page` | integer | 默认 1 |
| `page_size` | integer | 默认 20，最大 100 |
| `from` | string (ISO8601) | 可选，起始时间 |
| `to` | string (ISO8601) | 可选，结束时间 |
| `device_source` | string | 可选，筛选设备 |

- **成功响应** `200`：

```json
{
  "items": [
    {
      "id": "srv_xxx",
      "recorded_at": "2026-04-07T08:30:00.000Z",
      "tag": "运动后10分钟",
      "note": "",
      "device_source": "sim",
      "hr_bpm": 72,
      "rmssd_ms": 34,
      "sdnn_ms": 33,
      "fatigue_0_100": 55,
      "self_fatigue_1_10": 7,
      "sleep_1_10": 6,
      "drink_title": "建议饮用（触发）",
      "drink_detail": "……",
      "trigger": "……"
    }
  ],
  "total": 128,
  "page": 1,
  "page_size": 20
}
```

---

### 2.3 导出内测数据（CSV，可选由后端生成）

前端当前可在本地拼 CSV；若需统一由服务端导出（带签名 URL、权限审计）：

- **方法 / 路径**：`GET /api/v1/feedback-records/export`
- **Query**：与列表筛选相同，可加 `format=csv`
- **响应**：`200`，`Content-Type: text/csv; charset=utf-8`，或返回 `302` 到临时下载链接。

**建议 CSV 列顺序**（与前端 `src/pages/log/index.vue` 中导出列一致）：

`time, tag, note, device, hr_bpm, rmssd_ms, sdnn_ms, fatigue_0_100, self_fatigue_1_10, sleep_1_10, drink_title, drink_detail, trigger`

---

### 2.4 上传原始采集会话（可选，用于「技术验证 / BP」原始 RR 存档）

在采集结束或「一键填充」生成数据后调用；与 2.1 可二选一或并存（先用 `session_id` 关联再提交反馈）。

- **方法 / 路径**：`POST /api/v1/hrv-sessions`
- **请求体示例**：

```json
{
  "client_session_id": "660e8400-e29b-41d4-a716-446655440001",
  "recorded_at": "2026-04-07T08:29:00.000Z",
  "duration_ms": 30000,
  "device_source": "sim",
  "tag": "运动后10分钟",
  "note": "",
  "rr_ms": [820, 835, 828, 841]
}
```

- **成功响应** `201`：

```json
{
  "id": "sess_yyy",
  "client_session_id": "660e8400-e29b-41d4-a716-446655440001"
}
```

若疲劳由**服务端**计算，可在响应中增加 `hrv_metrics`、`fatigue_0_100`、`recommendation` 等字段，前端再展示。

---

### 2.5 服务端计算疲劳与推荐（可选，算法上移）

- **方法 / 路径**：`POST /api/v1/hrv/compute`
- **请求体**：至少包含 `rr_ms`；可选 `tag`、`hr_bpm`（若客户端已算）
- **响应体**：返回 `hrv_metrics` + `fatigue_0_100` + `drink_title` / `drink_detail` / `trigger`

便于后续替换为模型服务而不发版小程序。

---

### 2.6 用户偏好（可选，对应设置页的 `durationMs` / `device`）

当前存在本地 `SessionState`：

- **方法 / 路径**：`GET /api/v1/me/preferences`  
- **方法 / 路径**：`PUT /api/v1/me/preferences`

**请求体示例**：

```json
{
  "default_duration_ms": 30000,
  "default_device_source": "sim"
}
```

---

## 三、鉴权与用户绑定（小程序常见做法）

| 步骤 | 说明 |
|------|------|
| 1 | 小程序 `wx.login` 取 `code` |
| 2 | `POST /api/v1/auth/wechat` body：`{ "code": "...", "appid": "..." }` |
| 3 | 返回 `access_token`、`expires_in`、`refresh_token`（按需） |
| 4 | 后续接口带 `Authorization: Bearer ...` |

具体路径与字段以你们账号体系为准；若仅内测可暂用设备指纹 + 匿名 `user_id`。

---

## 四、错误响应约定（建议统一）

```json
{
  "error": "VALIDATION_ERROR",
  "message": "fatigue_0_100 must be between 0 and 100",
  "details": [{ "field": "fatigue_0_100", "code": "out_of_range" }]
}
```

HTTP 状态建议：`400` 参数错误、`401` 未登录、`403` 无权限、`404` 资源不存在、`409` 冲突、`500` 服务器错误。

---

## 五、与当前前端文件的对应关系

| 前端文件 | 本地结构 | 对应接口 |
|----------|-----------|----------|
| `src/utils/store.ts` | `SessionState` | `PUT preferences` + `POST hrv-sessions`（可选） |
| `src/utils/store.ts` | `LogItem` | `POST feedback-records`、`GET feedback-records` |
| `src/pages/log/index.vue` | CSV 导出 | `GET feedback-records/export`（可选） |
| `src/utils/hrv.ts` | 指标与疲劳算法 | `POST hrv/compute`（若算法上移） |

---

## 六、复制给后端的「最小必做」清单（MVP）

1. `POST /api/v1/feedback-records` — 保存一条内测记录（字段见 1.4）  
2. `GET /api/v1/feedback-records` — 分页拉取（用于替换本地列表）  
3. （可选）微信登录换 token 的 `POST /api/v1/auth/wechat`  
4. （可选）`POST /api/v1/hrv-sessions` — 存档 RR 原始数据  

---

**文档版本**：与仓库前端数据结构同步（`store.ts` / `hrv.ts`）。若后端字段命名采用 snake_case，与上表保持一致即可直接联调。
