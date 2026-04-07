const mongoose = require('mongoose');

const hrvSessionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    client_session_id: { type: String, required: true },
    recorded_at: { type: Date, required: true },
    duration_ms: { type: Number, required: true },
    device_source: { type: String, required: true, enum: ['sim', 'polar', 'watch', 'camera'] },
    tag: { type: String, default: '' },
    note: { type: String, default: '' },
    rr_ms: [{ type: Number }],
    // 可选：用于闭环触发时机
    exercise_ended_at: { type: Date, default: null },

    // 可选：摄像头/穿戴采集元数据（增量兼容）
    capture_method: {
      type: String,
      default: null,
      enum: ['camera_ppg', 'ble_hrm', 'apple_watch', 'sim', null],
    },
    signal_quality: { type: Number, default: null, min: 0, max: 100 },
    sample_rate_hz: { type: Number, default: null, min: 1, max: 240 },
    ppg_meta: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

hrvSessionSchema.index({ userId: 1, client_session_id: 1 }, { unique: true });

module.exports = mongoose.model('HrvSession', hrvSessionSchema);

