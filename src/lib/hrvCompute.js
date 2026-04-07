/**
 * 服务端 HRV 指标计算 + 「饮用推荐闭环」触发链（可替换为模型服务）
 *
 * 说明：
 * - HRV：RMSSD/SDNN 为标准时域指标；hr_bpm 由 RR 均值估算。
 * - 闭环：返回是否应触发推送、建议触发时间（运动后 X 分钟）、以及与 30 分钟吸收窗口对齐的 Binaural 引导建议。
 *
 * 不改变现有接口：只在 compute / session 响应中“新增可选字段”，旧前端可忽略。
 */

const config = require('../config');

function toFinitePosNumArray(rr_ms) {
  return Array.isArray(rr_ms)
    ? rr_ms.map(Number).filter((x) => Number.isFinite(x) && x > 0)
    : [];
}

function computeHrvMetrics(rr_ms) {
  const arr = toFinitePosNumArray(rr_ms);
  const rr_count = arr.length;
  if (rr_count < 2) {
    return { hr_bpm: null, rmssd_ms: null, sdnn_ms: null, rr_count };
  }
  const meanRr = arr.reduce((a, b) => a + b, 0) / rr_count;
  const hr_bpm = Math.round(60000 / meanRr);

  let sumSqDiff = 0;
  for (let i = 1; i < rr_count; i += 1) {
    const d = arr[i] - arr[i - 1];
    sumSqDiff += d * d;
  }
  const rmssd_ms = Math.sqrt(sumSqDiff / (rr_count - 1));
  const variance = arr.reduce((s, x) => s + (x - meanRr) ** 2, 0) / rr_count;
  const sdnn_ms = Math.sqrt(variance);

  const round1 = (n) => Math.round(n * 10) / 10;
  return {
    hr_bpm,
    rmssd_ms: round1(rmssd_ms),
    sdnn_ms: round1(sdnn_ms),
    rr_count,
  };
}

/**
 * 将 HRV 指标映射为疲劳指数（启发式；后续可换模型）。
 * 输出 0-100 整数：越高越疲劳。
 */
function estimateFatigue0To100(hrv) {
  const { rmssd_ms, sdnn_ms } = hrv;
  if (rmssd_ms != null && Number.isFinite(rmssd_ms)) {
    // 粗略：RMSSD 高 → 疲劳低；RMSSD 低 → 疲劳高
    if (rmssd_ms >= 45) return Math.max(0, Math.min(100, Math.round(100 - rmssd_ms * 1.2)));
    if (rmssd_ms >= 30) return Math.round(35 + (45 - rmssd_ms) * 2);
    return Math.min(100, Math.round(65 + (30 - rmssd_ms) * 1.5));
  }
  if (sdnn_ms != null && Number.isFinite(sdnn_ms)) {
    return Math.max(0, Math.min(100, Math.round(100 - sdnn_ms)));
  }
  return 50;
}

function buildDrinkCopy(fatigue_0_100) {
  const needDrink = fatigue_0_100 >= config.fatiguePushThreshold;
  const drink_title = needDrink ? '建议补水' : '状态尚可';
  const drink_detail = needDrink
    ? '建议饮用：250–350ml 温水或电解质饮料，少量多次。'
    : '当前疲劳指数不高，可按日常习惯饮水。';
  return { needDrink, drink_title, drink_detail };
}

/**
 * 生成推送/引导时机建议。
 *
 * 输入可选字段（不强依赖前端立刻上传）：
 * - exercise_ended_at: ISO8601 string | Date | null
 * - now: ISO8601 string | Date | null（测试用；默认当前时间）
 *
 * 输出：
 * - push: 是否建议触发推送 + 触发时间点
 * - binaural_beats: 声音引导建议（节拍/时长/开始时机）
 * - follow_up: 建议在茶氨酸吸收窗口后进行一次复测/自评
 */
function buildTriggerPlan({ fatigue_0_100, exercise_ended_at, now }) {
  const nowDt = now ? new Date(now) : new Date();
  const exDt = exercise_ended_at ? new Date(exercise_ended_at) : null;
  const exValid = exDt && !Number.isNaN(exDt.getTime());

  const delayMs = config.postExerciseDelayMin * 60 * 1000;
  const absorbMs = config.theanineAbsorbMin * 60 * 1000;

  const canTriggerAfter = exValid ? new Date(exDt.getTime() + delayMs) : null;
  const should_push = fatigue_0_100 >= config.fatiguePushThreshold;

  // 推送时机：若有运动结束时间，则运动后 X 分钟；否则立即（由前端/业务决定是否提示）
  const push_at = should_push
    ? (canTriggerAfter ? canTriggerAfter.toISOString() : nowDt.toISOString())
    : null;

  // Binaural 引导：与“饮用后 30 分钟吸收窗口”对齐
  // - 如果推送发生在运动后 X 分钟：建议立即开始 3-5 分钟引导（呼吸/放松）以降低交感；
  // - 并在 30 分钟后做一次复测/自评，形成闭环数据点。
  const binaural_beats = should_push
    ? {
        enabled: true,
        // 这里仅输出“建议参数”，具体音频播放在小程序端实现
        preset: 'relax_focus',
        start_at: push_at,
        duration_sec: 240,
        note:
          '建议配合声光/呼吸引导 3–5 分钟，随后按饮用建议补水；30 分钟后复测以对齐吸收窗口。',
      }
    : { enabled: false };

  const follow_up = should_push
    ? {
        // 复测/自评时机：push_at + 30min
        suggested_at: push_at ? new Date(new Date(push_at).getTime() + absorbMs).toISOString() : null,
        window_min: config.theanineAbsorbMin,
        items: ['hrv_retest', 'self_fatigue_1_10', 'sleep_1_10'],
      }
    : null;

  const reasonParts = [];
  reasonParts.push(`疲劳指数阈值：${config.fatiguePushThreshold}`);
  reasonParts.push(`当前：${fatigue_0_100}`);
  if (exValid) reasonParts.push(`运动后触发延迟：${config.postExerciseDelayMin}min`);

  return {
    should_push,
    push_at,
    reason: reasonParts.join('；'),
    binaural_beats,
    follow_up,
  };
}

function buildRecommendation(hrv, context = {}) {
  const fatigue_0_100 = estimateFatigue0To100(hrv);
  const { drink_title, drink_detail } = buildDrinkCopy(fatigue_0_100);

  const triggerBase =
    hrv.rmssd_ms != null
      ? `基于 RMSSD（当前 ${hrv.rmssd_ms} ms）`
      : hrv.sdnn_ms != null
        ? `基于 SDNN（当前 ${hrv.sdnn_ms} ms）`
        : '默认评估';

  const plan = buildTriggerPlan({
    fatigue_0_100,
    exercise_ended_at: context.exercise_ended_at,
    now: context.now,
  });

  return {
    fatigue_0_100,
    drink_title,
    drink_detail,
    trigger:
      fatigue_0_100 >= config.fatiguePushThreshold
        ? `疲劳指数≥${config.fatiguePushThreshold}（当前：${fatigue_0_100}）；${triggerBase}`
        : `${triggerBase}（疲劳指数：${fatigue_0_100}）`,

    // 新增：闭环计划（前端可忽略，不破坏既有对接）
    push_plan: plan,
  };
}

function computeFromRr(rr_ms, context = {}) {
  const hrv_metrics = computeHrvMetrics(rr_ms);
  const rec = buildRecommendation(hrv_metrics, context);
  return { hrv_metrics, recommendation: rec };
}

module.exports = {
  computeHrvMetrics,
  estimateFatigue0To100,
  buildRecommendation,
  computeFromRr,
};

