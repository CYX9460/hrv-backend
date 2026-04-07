const config = require('../config');

function median(nums) {
  if (!nums.length) return null;
  const a = [...nums].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  if (a.length % 2 === 1) return a[mid];
  return (a[mid - 1] + a[mid]) / 2;
}

function mad(nums, med) {
  if (!nums.length) return null;
  const abs = nums.map((x) => Math.abs(x - med));
  return median(abs);
}

/**
 * RR 清洗与质量诊断（两处接口复用）
 *
 * - 删除 NaN/Infinity
 * - 删除超范围（默认 300~2000ms）
 * - 可选：MAD 离群剔除（轻量、稳健）
 */
function cleanRrMs(input, opts = {}) {
  const {
    minMs = config.rrMinMs,
    maxMs = config.rrMaxMs,
    outlierMethod = 'mad', // 'none' | 'mad'
    madZ = 3.5,
  } = opts;

  const raw = Array.isArray(input) ? input.map(Number) : [];
  const finite = raw.filter((x) => Number.isFinite(x));
  const inRange = finite.filter((x) => x >= minMs && x <= maxMs);

  let cleaned = inRange;
  let removed_outliers = 0;

  if (outlierMethod === 'mad' && inRange.length >= 10) {
    const med = median(inRange);
    const m = mad(inRange, med);
    if (med != null && m != null && m > 0) {
      // modified z-score: 0.6745 * (x - median) / MAD
      const kept = [];
      for (const x of inRange) {
        const mz = (0.6745 * (x - med)) / m;
        if (Math.abs(mz) <= madZ) kept.push(x);
        else removed_outliers += 1;
      }
      cleaned = kept;
    }
  }

  return {
    rr_ms: cleaned,
    debug: {
      rr_input_count: Array.isArray(input) ? input.length : 0,
      rr_finite_count: finite.length,
      rr_in_range_count: inRange.length,
      rr_valid_count: cleaned.length,
      rr_removed_outliers: removed_outliers,
      range_ms: { min: minMs, max: maxMs },
      outlier_method: outlierMethod,
    },
  };
}

function validationErrorForRr(min, got) {
  return {
    error: 'VALIDATION_ERROR',
    message: `rr_ms 无效或点数不足（至少 ${min} 个）`,
    details: [{ field: 'rr_ms', code: 'TOO_SHORT', min, got }],
  };
}

module.exports = { cleanRrMs, validationErrorForRr };

