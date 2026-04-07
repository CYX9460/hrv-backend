const mongoose = require('mongoose');

const userPreferenceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true },
    default_duration_ms: { type: Number, default: 30000 },
    default_device_source: { type: String, enum: ['sim', 'polar', 'watch'], default: 'sim' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('UserPreference', userPreferenceSchema);

