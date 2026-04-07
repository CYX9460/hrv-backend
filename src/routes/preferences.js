const express = require('express');
const UserPreference = require('../models/UserPreference');
const { sendError } = require('../lib/errors');

const router = express.Router();
const DEVICE_SOURCES = new Set(['sim', 'polar', 'watch']);

router.get('/preferences', async (req, res) => {
  let pref = await UserPreference.findOne({ userId: req.userId }).lean();
  if (!pref) {
    pref = { default_duration_ms: 30000, default_device_source: 'sim' };
  }
  return res.json({
    default_duration_ms: pref.default_duration_ms,
    default_device_source: pref.default_device_source,
  });
});

router.put('/preferences', express.json(), async (req, res) => {
  const b = req.body || {};
  const patch = {};

  if (b.default_duration_ms != null) {
    const v = Number(b.default_duration_ms);
    if (!Number.isFinite(v) || v < 1000 || v > 600000) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'default_duration_ms out of range', [
        { field: 'default_duration_ms', code: 'out_of_range' },
      ]);
    }
    patch.default_duration_ms = Math.round(v);
  }
  if (b.default_device_source != null) {
    if (!DEVICE_SOURCES.has(b.default_device_source)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'default_device_source invalid', [
        { field: 'default_device_source', code: 'invalid' },
      ]);
    }
    patch.default_device_source = b.default_device_source;
  }

  if (Object.keys(patch).length === 0) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'No valid fields to update', []);
  }

  const pref = await UserPreference.findOneAndUpdate(
    { userId: req.userId },
    { $set: patch, $setOnInsert: { userId: req.userId } },
    { new: true, upsert: true }
  );

  return res.json({
    default_duration_ms: pref.default_duration_ms,
    default_device_source: pref.default_device_source,
  });
});

module.exports = router;

