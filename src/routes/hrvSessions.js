const express = require('express');
const HrvSession = require('../models/HrvSession');
const { sendError } = require('../lib/errors');
const { computeFromRr } = require('../lib/hrvCompute');
const config = require('../config');
const { cleanRrMs, validationErrorForRr } = require('../lib/rrQuality');

const router = express.Router();
const DEVICE_SOURCES = new Set(['sim', 'polar', 'watch', 'camera']);
const CAPTURE_METHODS = new Set(['camera_ppg', 'ble_hrm', 'apple_watch', 'sim']);

router.post('/', express.json({ limit: '2mb' }), async (req, res) => {
  const b = req.body || {};
  if (!b.client_session_id || typeof b.client_session_id !== 'string') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'client_session_id is required', [
      { field: 'client_session_id', code: 'required' },
    ]);
  }
  if (!b.device_source || !DEVICE_SOURCES.has(b.device_source)) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'device_source invalid', [
      { field: 'device_source', code: 'invalid' },
    ]);
  }

  let recorded_at;
  try {
    recorded_at = b.recorded_at ? new Date(b.recorded_at) : new Date();
    if (Number.isNaN(recorded_at.getTime())) throw new Error('bad');
  } catch {
    return sendError(res, 400, 'VALIDATION_ERROR', 'recorded_at invalid', [
      { field: 'recorded_at', code: 'invalid' },
    ]);
  }

  const duration_ms = Number(b.duration_ms);
  if (!Number.isFinite(duration_ms) || duration_ms < 0) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'duration_ms invalid', [
      { field: 'duration_ms', code: 'invalid' },
    ]);
  }

  const rrInput = b.rr_ms;
  const cleaned = cleanRrMs(rrInput, { outlierMethod: 'mad' });
  const rr_ms = cleaned.rr_ms;
  if (rr_ms.length < config.rrMinCountSessionCompute) {
    const { error, message, details } = validationErrorForRr(config.rrMinCountSessionCompute, rr_ms.length);
    return sendError(res, 400, error, message, details);
  }

  const exercise_ended_at = b.exercise_ended_at ? new Date(b.exercise_ended_at) : null;
  const exValid = exercise_ended_at && !Number.isNaN(exercise_ended_at.getTime());

  const capture_method =
    typeof b.capture_method === 'string' && CAPTURE_METHODS.has(b.capture_method) ? b.capture_method : null;
  const signal_quality =
    b.signal_quality == null ? null : Number.isFinite(Number(b.signal_quality)) ? Number(b.signal_quality) : null;
  const sample_rate_hz =
    b.sample_rate_hz == null ? null : Number.isFinite(Number(b.sample_rate_hz)) ? Number(b.sample_rate_hz) : null;
  const ppg_meta = b.ppg_meta && typeof b.ppg_meta === 'object' ? b.ppg_meta : null;

  try {
    const created = await HrvSession.create({
      userId: req.userId,
      client_session_id: b.client_session_id,
      recorded_at,
      duration_ms,
      device_source: b.device_source,
      tag: typeof b.tag === 'string' ? b.tag : '',
      note: typeof b.note === 'string' ? b.note : '',
      rr_ms,
      exercise_ended_at: exValid ? exercise_ended_at : null,

      capture_method,
      signal_quality,
      sample_rate_hz,
      ppg_meta,
    });

    const { hrv_metrics, recommendation } = computeFromRr(rr_ms, {
      exercise_ended_at: exValid ? exercise_ended_at.toISOString() : null,
    });

    const body = {
      id: String(created._id),
      client_session_id: created.client_session_id,
      hrv_metrics,
      fatigue_0_100: recommendation.fatigue_0_100,
      recommendation,
    };
    if (config.debugHrv) body.debug = cleaned.debug;
    return res.status(201).json(body);
  } catch (err) {
    if (err.code === 11000) {
      return sendError(res, 409, 'CONFLICT', 'client_session_id already exists', [
        { field: 'client_session_id', code: 'duplicate' },
      ]);
    }
    throw err;
  }
});

module.exports = router;

