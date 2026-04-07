const express = require('express');
const { FeedbackRecord, feedbackToApi } = require('../models/FeedbackRecord');
const { sendError } = require('../lib/errors');

const router = express.Router();
const DEVICE_SOURCES = new Set(['sim', 'polar', 'watch', 'camera']);

function parsePage(q) {
  let page = parseInt(q.page, 10);
  let page_size = parseInt(q.page_size, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(page_size) || page_size < 1) page_size = 20;
  if (page_size > 100) page_size = 100;
  return { page, page_size };
}

function validateFeedbackBody(body) {
  const details = [];
  if (!body || typeof body !== 'object') {
    return { ok: false, details: [{ field: '_', code: 'invalid_body' }] };
  }
  if (!body.recorded_at) details.push({ field: 'recorded_at', code: 'required' });
  if (!body.device_source || !DEVICE_SOURCES.has(body.device_source)) {
    details.push({ field: 'device_source', code: 'invalid', message: 'must be sim|polar|watch|camera' });
  }
  const fatigue = body.fatigue_0_100;
  if (typeof fatigue !== 'number' || fatigue < 0 || fatigue > 100 || !Number.isInteger(fatigue)) {
    details.push({ field: 'fatigue_0_100', code: 'out_of_range' });
  }
  for (const k of ['drink_title', 'drink_detail', 'trigger']) {
    if (body[k] == null || typeof body[k] !== 'string') details.push({ field: k, code: 'required' });
  }
  if (body.self_fatigue_1_10 != null) {
    const v = body.self_fatigue_1_10;
    if (!Number.isInteger(v) || v < 1 || v > 10) details.push({ field: 'self_fatigue_1_10', code: 'out_of_range' });
  }
  if (body.sleep_1_10 != null) {
    const v = body.sleep_1_10;
    if (!Number.isInteger(v) || v < 1 || v > 10) details.push({ field: 'sleep_1_10', code: 'out_of_range' });
  }
  return { ok: details.length === 0, details };
}

function csvEscape(v) {
  if (v == null) return '';
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

router.post('/', express.json({ limit: '1mb' }), async (req, res) => {
  const { ok, details } = validateFeedbackBody(req.body);
  if (!ok) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request body', details);

  let recorded_at;
  try {
    recorded_at = new Date(req.body.recorded_at);
    if (Number.isNaN(recorded_at.getTime())) throw new Error('bad');
  } catch {
    return sendError(res, 400, 'VALIDATION_ERROR', 'recorded_at must be ISO8601 date', [
      { field: 'recorded_at', code: 'invalid' },
    ]);
  }

  const doc = {
    userId: req.userId,
    recorded_at,
    tag: typeof req.body.tag === 'string' ? req.body.tag : '',
    note: typeof req.body.note === 'string' ? req.body.note : '',
    device_source: req.body.device_source,
    hr_bpm: req.body.hr_bpm == null ? null : Number(req.body.hr_bpm),
    rmssd_ms: req.body.rmssd_ms == null ? null : Number(req.body.rmssd_ms),
    sdnn_ms: req.body.sdnn_ms == null ? null : Number(req.body.sdnn_ms),
    fatigue_0_100: req.body.fatigue_0_100,
    self_fatigue_1_10: req.body.self_fatigue_1_10 ?? null,
    sleep_1_10: req.body.sleep_1_10 ?? null,
    drink_title: req.body.drink_title,
    drink_detail: req.body.drink_detail,
    trigger: req.body.trigger,
    client_record_id: typeof req.body.client_record_id === 'string' ? req.body.client_record_id : null,
    beverage_taken_at: req.body.beverage_taken_at ? new Date(req.body.beverage_taken_at) : null,
    exercise_ended_at: req.body.exercise_ended_at ? new Date(req.body.exercise_ended_at) : null,
    app_version: typeof req.body.app_version === 'string' ? req.body.app_version : null,
  };

  // 幂等：若 client_record_id 存在，先做一次查询兜底（避免索引未建/历史脏数据导致的重复写入）
  if (doc.client_record_id) {
    const exists = await FeedbackRecord.findOne({
      userId: req.userId,
      client_record_id: doc.client_record_id,
    })
      .select({ _id: 1 })
      .lean();
    if (exists) {
      return sendError(res, 409, 'CONFLICT', 'client_record_id already exists for this user', [
        { field: 'client_record_id', code: 'duplicate' },
      ]);
    }
  }

  try {
    const created = await FeedbackRecord.create(doc);
    return res.status(201).json({
      id: String(created._id),
      recorded_at: created.recorded_at.toISOString(),
      created_at: created.created_at.toISOString(),
    });
  } catch (err) {
    if (err.code === 11000) {
      return sendError(res, 409, 'CONFLICT', 'client_record_id already exists for this user', [
        { field: 'client_record_id', code: 'duplicate' },
      ]);
    }
    throw err;
  }
});

router.get('/', async (req, res) => {
  const { page, page_size } = parsePage(req.query);
  const filter = { userId: req.userId };
  if (req.query.device_source && DEVICE_SOURCES.has(req.query.device_source)) {
    filter.device_source = req.query.device_source;
  }
  if (req.query.from) {
    const t = new Date(req.query.from);
    if (!Number.isNaN(t.getTime())) filter.recorded_at = { ...filter.recorded_at, $gte: t };
  }
  if (req.query.to) {
    const t = new Date(req.query.to);
    if (!Number.isNaN(t.getTime())) filter.recorded_at = { ...filter.recorded_at, $lte: t };
  }

  const skip = (page - 1) * page_size;
  const [items, total] = await Promise.all([
    FeedbackRecord.find(filter).sort({ recorded_at: -1 }).skip(skip).limit(page_size).lean(),
    FeedbackRecord.countDocuments(filter),
  ]);

  return res.json({
    items: items.map((x) => feedbackToApi(x)),
    total,
    page,
    page_size,
  });
});

router.get('/export', async (req, res) => {
  const filter = { userId: req.userId };
  if (req.query.device_source && DEVICE_SOURCES.has(req.query.device_source)) {
    filter.device_source = req.query.device_source;
  }
  if (req.query.from) {
    const t = new Date(req.query.from);
    if (!Number.isNaN(t.getTime())) filter.recorded_at = { ...filter.recorded_at, $gte: t };
  }
  if (req.query.to) {
    const t = new Date(req.query.to);
    if (!Number.isNaN(t.getTime())) filter.recorded_at = { ...filter.recorded_at, $lte: t };
  }

  const rows = await FeedbackRecord.find(filter).sort({ recorded_at: -1 }).lean();
  const header =
    'time, tag, note, device, hr_bpm, rmssd_ms, sdnn_ms, fatigue_0_100, self_fatigue_1_10, sleep_1_10, drink_title, drink_detail, trigger';
  const lines = [header];
  const deviceLabel = { sim: '模拟', polar: 'Polar H10', watch: 'Apple Watch', camera: '手机摄像头PPG' };
  for (const r of rows) {
    lines.push(
      [
        csvEscape(new Date(r.recorded_at).toISOString()),
        csvEscape(r.tag),
        csvEscape(r.note),
        csvEscape(deviceLabel[r.device_source] || r.device_source),
        csvEscape(r.hr_bpm),
        csvEscape(r.rmssd_ms),
        csvEscape(r.sdnn_ms),
        csvEscape(r.fatigue_0_100),
        csvEscape(r.self_fatigue_1_10),
        csvEscape(r.sleep_1_10),
        csvEscape(r.drink_title),
        csvEscape(r.drink_detail),
        csvEscape(r.trigger),
      ].join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename=\"feedback-records.csv\"');
  return res.status(200).send('\ufeff' + lines.join('\r\n'));
});

module.exports = router;

