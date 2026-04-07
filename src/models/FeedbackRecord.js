const mongoose = require('mongoose');

const feedbackRecordSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    recorded_at: { type: Date, required: true, index: true },
    tag: { type: String, default: '' },
    note: { type: String, default: '' },
    device_source: { type: String, required: true, enum: ['sim', 'polar', 'watch', 'camera'] },
    hr_bpm: { type: Number, default: null },
    rmssd_ms: { type: Number, default: null },
    sdnn_ms: { type: Number, default: null },
    fatigue_0_100: { type: Number, required: true, min: 0, max: 100 },
    self_fatigue_1_10: { type: Number, default: null, min: 1, max: 10 },
    sleep_1_10: { type: Number, default: null, min: 1, max: 10 },
    drink_title: { type: String, required: true },
    drink_detail: { type: String, required: true },
    trigger: { type: String, required: true },
    client_record_id: { type: String, default: null },

    // 可选扩展（内测数据闭环）
    beverage_taken_at: { type: Date, default: null },
    exercise_ended_at: { type: Date, default: null },
    app_version: { type: String, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

feedbackRecordSchema.index({ userId: 1, recorded_at: -1 });
feedbackRecordSchema.index(
  { userId: 1, client_record_id: 1 },
  // 仅对“字符串类型”的 client_record_id 做唯一约束；null/缺失不参与唯一索引（兼容未启用幂等的旧客户端）
  { unique: true, partialFilterExpression: { client_record_id: { $type: 'string' } } }
);

function feedbackToApi(doc) {
  const o = doc && doc.toObject ? doc.toObject() : doc;
  return {
    id: String(o._id),
    recorded_at: new Date(o.recorded_at).toISOString(),
    tag: o.tag,
    note: o.note,
    device_source: o.device_source,
    hr_bpm: o.hr_bpm,
    rmssd_ms: o.rmssd_ms,
    sdnn_ms: o.sdnn_ms,
    fatigue_0_100: o.fatigue_0_100,
    self_fatigue_1_10: o.self_fatigue_1_10,
    sleep_1_10: o.sleep_1_10,
    drink_title: o.drink_title,
    drink_detail: o.drink_detail,
    trigger: o.trigger,
  };
}

module.exports = {
  FeedbackRecord: mongoose.model('FeedbackRecord', feedbackRecordSchema),
  feedbackToApi,
};

