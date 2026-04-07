const express = require('express');
const { sendError } = require('../lib/errors');
const { computeFromRr } = require('../lib/hrvCompute');
const config = require('../config');
const { cleanRrMs, validationErrorForRr } = require('../lib/rrQuality');

const router = express.Router();

/**
 * POST /api/v1/hrv/compute
 * body: { rr_ms: number[], tag?: string, exercise_ended_at?: string, capture_method?: string, signal_quality?: number, sample_rate_hz?: number }
 */
router.post('/compute', express.json({ limit: '2mb' }), (req, res) => {
  // 允许前端传元数据（不参与计算，仅用于诊断/日志；不破坏兼容）
  // capture_method: camera_ppg | ble_hrm | apple_watch | sim
  // signal_quality: 0-100
  // sample_rate_hz: number
  const cleaned = cleanRrMs(req.body ? req.body.rr_ms : null, { outlierMethod: 'mad' });
  const rr_ms = cleaned.rr_ms;
  if (rr_ms.length < config.rrMinCountCompute) {
    const { error, message, details } = validationErrorForRr(config.rrMinCountCompute, rr_ms.length);
    return sendError(res, 400, error, message, details);
  }

  const { hrv_metrics, recommendation } = computeFromRr(rr_ms, {
    tag: typeof req.body.tag === 'string' ? req.body.tag : undefined,
    exercise_ended_at: req.body.exercise_ended_at,
  });

  // 保持旧字段（fatigue_0_100/drink_* / trigger）不变；新增 recommendation.push_plan（可选）
  const body = {
    hrv_metrics,
    fatigue_0_100: recommendation.fatigue_0_100,
    drink_title: recommendation.drink_title,
    drink_detail: recommendation.drink_detail,
    trigger: recommendation.trigger,
    recommendation,
  };
  if (config.debugHrv) body.debug = cleaned.debug;
  return res.json(body);
});

module.exports = router;

