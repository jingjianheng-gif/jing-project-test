// ===== 工资计算（纯函数，可单独用 Node 测试） =====
// 规则：
//   - 工作：计薪 1 天
//   - 半天（请假半天）：计薪 0.5 天
//   - 放假（公休/休班）：不扣工资，计薪 1 天；每月最多计薪 paidHolidayDaysPerMonth 天（默认 4 天）
//   - 请假（整天）：不计薪
//   - 应发 = 月薪 × 计薪天数 ÷ 当月自然天数，最后四舍五入到分
//   - 实发 = 应发 − 当月社保（仅在配置的起缴月份及之后扣）
// 注：attendanceDays 是实际出勤折算，仅用于出勤统计；工资使用 paidDaysForMonth 计薪天数。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Payroll = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_PAID_HOLIDAYS = 4;

  // 金额四舍五入到分（避免浮点误差，例如 1.005）
  function roundMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    const sign = n < 0 ? -1 : 1;
    return sign * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  }

  function formatMoney(value) {
    return roundMoney(value).toFixed(2);
  }

  // 天数显示：25 -> "25"，26.5 -> "26.5"
  function formatDays(value) {
    return String(roundMoney(value));
  }

  // 单条记录折算的“实际出勤”天数（仅统计用；放假不算实际出勤）
  function attendanceDays(record) {
    if (!record) return 0;
    if (record.type === 'work') return 1;
    if (record.type === 'half') return 0.5;
    return 0;
  }

  // 每月带薪放假（公休）上限，默认 4 天
  function getPaidHolidayCap(settings) {
    const s = settings || {};
    if (s.paidHolidayDaysPerMonth === undefined || s.paidHolidayDaysPerMonth === null || s.paidHolidayDaysPerMonth === '') {
      return DEFAULT_PAID_HOLIDAYS;
    }
    const n = Number(s.paidHolidayDaysPerMonth);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  // 某个月的计薪天数：工作 1、半天 0.5、带薪放假 1（不超过每月上限）、请假 0
  function paidDaysForMonth(monthRecords, settings) {
    const cap = getPaidHolidayCap(settings);
    let paid = 0;
    let paidHolidays = 0;
    for (const record of monthRecords || []) {
      if (!record) continue;
      if (record.type === 'work') {
        paid += 1;
      } else if (record.type === 'half') {
        paid += 0.5;
      } else if (record.type === 'holiday') {
        if (paidHolidays < cap) {
          paid += 1;
          paidHolidays += 1;
        }
      }
      // type === 'leave' 或未知类型：不计薪
    }
    return roundMoney(paid);
  }

  // 某年某月应扣社保：起缴月份之前（实习期）为 0
  function getSocialSecurity(year, month, settings) {
    const s = settings || {};
    const amount = Number(s.socialSecurityMonthly);
    const start = s.socialSecurityStartMonth;
    if (!start || !Number.isFinite(amount) || amount <= 0) return 0;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    return key >= start ? roundMoney(amount) : 0;
  }

  // 单月工资：paidDays 为计薪天数（含带薪放假）
  function calcMonthlyPay(paidDays, totalDays, salary, year, month, settings) {
    const days = Number(paidDays) || 0;
    const total = Number(totalDays) || 0;
    const base = Number(salary) || 0;
    const gross = total > 0 ? roundMoney(base * days / total) : 0;
    const socialSecurity = days > 0 ? getSocialSecurity(year, month, settings) : 0;
    const net = roundMoney(gross - socialSecurity);
    return { salary: base, paidDays: days, gross: gross, socialSecurity: socialSecurity, net: net };
  }

  // 年度汇总：累加有记录月份的计薪天数、应发、社保、实发
  function calcYearPay(records, year, settings, salaryResolver) {
    const monthStats = {};
    for (const [date, record] of Object.entries(records || {})) {
      if (!date.startsWith(`${year}-`)) continue;
      const m = date.substring(0, 7);
      if (!monthStats[m]) {
        const monthNum = parseInt(m.slice(5, 7), 10);
        monthStats[m] = {
          records: [],
          totalDays: new Date(year, monthNum, 0).getDate()
        };
      }
      monthStats[m].records.push(record);
    }

    let annualGross = 0;
    let annualInsurance = 0;
    let annualNet = 0;
    let paidDays = 0;
    const months = Object.keys(monthStats).sort();
    for (const key of months) {
      const info = monthStats[key];
      const monthNum = parseInt(key.slice(5, 7), 10);
      const salary = typeof salaryResolver === 'function' ? salaryResolver(year, monthNum) : 0;
      const monthPaidDays = paidDaysForMonth(info.records, settings);
      const pay = calcMonthlyPay(monthPaidDays, info.totalDays, salary, year, monthNum, settings);
      paidDays += monthPaidDays;
      annualGross += pay.gross;
      annualInsurance += pay.socialSecurity;
      annualNet += pay.net;
    }
    return {
      paidDays: roundMoney(paidDays),
      annualGross: roundMoney(annualGross),
      annualInsurance: roundMoney(annualInsurance),
      annualNet: roundMoney(annualNet)
    };
  }

  return {
    roundMoney: roundMoney,
    formatMoney: formatMoney,
    formatDays: formatDays,
    attendanceDays: attendanceDays,
    getPaidHolidayCap: getPaidHolidayCap,
    paidDaysForMonth: paidDaysForMonth,
    getSocialSecurity: getSocialSecurity,
    calcMonthlyPay: calcMonthlyPay,
    calcYearPay: calcYearPay
  };
});
