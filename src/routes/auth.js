const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');
const User = require('../models/User');

const router = express.Router();

function randomSub() {
  return `usr_${crypto.randomBytes(16).toString('hex')}`;
}

/**
 * POST /api/v1/auth/wechat
 * 内测占位：不调用微信接口，任意 code 签发 JWT（生产请替换为 jscode2session）
 */
router.post('/wechat', express.json(), async (req, res) => {
  const { code, appid } = req.body || {};
  if (!code || typeof code !== 'string') {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'code is required',
      details: [{ field: 'code', code: 'required' }],
    });
  }

  const openid = `stub_${code.slice(0, 32)}`;
  let user = await User.findOne({ wechat_openid: openid });
  if (!user) {
    user = await User.create({
      sub: randomSub(),
      wechat_openid: openid,
      appid: typeof appid === 'string' ? appid : null,
    });
  }

  const access_token = jwt.sign({ sub: user.sub, typ: 'access' }, config.jwtSecret, {
    expiresIn: '7d',
  });
  const refresh_token = jwt.sign({ sub: user.sub, typ: 'refresh' }, config.jwtSecret, {
    expiresIn: '30d',
  });

  return res.status(200).json({
    access_token,
    expires_in: 7 * 24 * 3600,
    refresh_token,
    token_type: 'Bearer',
  });
});

module.exports = router;

