const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    sub: { type: String, required: true, unique: true },
    wechat_openid: { type: String, default: null },
    appid: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);

