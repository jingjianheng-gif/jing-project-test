// 工资规则单元测试：node tests/payroll.test.js
'use strict';

const assert = require('assert');
const Payroll = require('../renderer/payroll.js');

const settings = {
  monthlySalary: 5000,
  monthlySalaries: { '2026-08': 4000, '2026-09': 5000, '2026-10': 5000, '2026-11': 5000, '2026-12': 5000 },
  socialSecurityMonthly: 530.26,
  socialSecurityStartMonth: '2026-09',
  paidHolidayDaysPerMonth: 4
};
const salaryResolver = (year, month) => {
  const key = `${year}-${String(month).padStart(2, '0')}`;
  return settings.monthlySalaries[key] !== undefined ? settings.monthlySalaries[key] : settings.monthlySalary;
};

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ✓ ' + name);
}
function moneyCase(name, year, month, paidDays, totalDays, salary, gross, insurance, net) {
  test(name, () => {
    const p = Payroll.calcMonthlyPay(paidDays, totalDays, salary, year, month, settings);
    assert.strictEqual(Payroll.formatMoney(p.gross), gross);
    assert.strictEqual(Payroll.formatMoney(p.socialSecurity), insurance);
    assert.strictEqual(Payroll.formatMoney(p.net), net);
  });
}
const recs = (...types) => types.map(type => ({ type, note: '' }));

console.log('天数折算');
test('实际出勤：工作=1天、半天=0.5天、请假/放假=0天', () => {
  assert.strictEqual(Payroll.attendanceDays({ type: 'work' }), 1);
  assert.strictEqual(Payroll.attendanceDays({ type: 'half' }), 0.5);
  assert.strictEqual(Payroll.attendanceDays({ type: 'leave' }), 0);
  assert.strictEqual(Payroll.attendanceDays({ type: 'holiday' }), 0);
  assert.strictEqual(Payroll.attendanceDays(undefined), 0);
});
test('计薪天数：工作1、半天0.5、放假(公休)1、请假0', () => {
  assert.strictEqual(Payroll.paidDaysForMonth(recs('work', 'half', 'holiday', 'leave'), settings), 2.5);
});
test('放假不扣工资：1–4天公休全部计薪', () => {
  assert.strictEqual(Payroll.paidDaysForMonth(recs('holiday', 'holiday', 'holiday', 'holiday'), settings), 4);
});
test('超出每月带薪公休上限的部分不计薪（默认上限4天）', () => {
  assert.strictEqual(Payroll.paidDaysForMonth(recs('holiday', 'holiday', 'holiday', 'holiday', 'holiday'), settings), 4);
  assert.strictEqual(Payroll.paidDaysForMonth(recs('holiday', 'holiday', 'holiday', 'holiday', 'holiday'), { paidHolidayDaysPerMonth: 5 }), 5);
  assert.strictEqual(Payroll.paidDaysForMonth(recs('holiday', 'holiday'), { paidHolidayDaysPerMonth: 0 }), 0);
});
test('未配置带薪公休天数时默认按4天', () => {
  assert.strictEqual(Payroll.getPaidHolidayCap({}), 4);
  assert.strictEqual(Payroll.paidDaysForMonth(recs('holiday', 'holiday', 'holiday', 'holiday', 'holiday'), {}), 4);
});
test('计薪天数显示', () => {
  assert.strictEqual(Payroll.formatDays(29), '29');
  assert.strictEqual(Payroll.formatDays(26.5), '26.5');
});

console.log('社保起扣月份');
test('2026-08（实习期）不扣社保', () => {
  assert.strictEqual(Payroll.getSocialSecurity(2026, 8, settings), 0);
});
test('2026-09 起每月扣 530.26', () => {
  assert.strictEqual(Payroll.getSocialSecurity(2026, 9, settings), 530.26);
  assert.strictEqual(Payroll.getSocialSecurity(2026, 12, settings), 530.26);
  assert.strictEqual(Payroll.getSocialSecurity(2027, 1, settings), 530.26);
});
test('未配置社保或起缴月份时返回 0', () => {
  assert.strictEqual(Payroll.getSocialSecurity(2026, 9, {}), 0);
  assert.strictEqual(Payroll.getSocialSecurity(2026, 9, { socialSecurityMonthly: 0, socialSecurityStartMonth: '2026-09' }), 0);
});

console.log('2026 年 9–12 月核算（放假不扣工资）');
moneyCase('2026-09：工作25 + 带薪公休4 = 计薪29天 → 应发4833.33、社保530.26、实发4303.07', 2026, 9, 29, 30, 5000, '4833.33', '530.26', '4303.07');
moneyCase('2026-09 满勤：工作26 + 公休4 = 计薪30天 → 应发5000.00、实发4469.74', 2026, 9, 30, 30, 5000, '5000.00', '530.26', '4469.74');
moneyCase('2026-10：工作26 + 两个半天1 + 公休3 = 计薪30天 → 应发4838.71、实发4308.45', 2026, 10, 30, 31, 5000, '4838.71', '530.26', '4308.45');
moneyCase('2026-11：工作27 + 公休3 = 计薪30天 → 应发5000.00、实发4469.74', 2026, 11, 30, 30, 5000, '5000.00', '530.26', '4469.74');
moneyCase('2026-12 截至23日：工作21 + 公休2 = 计薪23天 → 应发3709.68、实发3179.42', 2026, 12, 23, 31, 5000, '3709.68', '530.26', '3179.42');
moneyCase('2026-12 整月：工作27 + 公休4 = 计薪31天 → 应发5000.00、实发4469.74', 2026, 12, 31, 31, 5000, '5000.00', '530.26', '4469.74');
moneyCase('2026-08 实习期计薪29天/31天、月薪4000 → 应发3741.94、不扣社保', 2026, 8, 29, 31, 4000, '3741.94', '0.00', '3741.94');
moneyCase('2027-01 使用默认月薪5000、计薪31天并正常扣社保 → 应发5000.00、实发4469.74', 2027, 1, 31, 31, 5000, '5000.00', '530.26', '4469.74');
moneyCase('计薪0天不扣社保', 2026, 9, 0, 30, 5000, '0.00', '0.00', '0.00');

console.log('年度汇总');
function buildYearFixture() {
  const out = {};
  const add = (date, type) => { out[date] = { type, note: '' }; };
  // 2026-08 实习：29天工作 + 2天请假，共31天，月薪4000，不扣社保
  for (let d = 1; d <= 31; d++) add(`2026-08-${String(d).padStart(2, '0')}`, d <= 29 ? 'work' : 'leave');
  // 2026-09：25天工作 + 4天带薪公休 + 1天请假(17日) = 30天；计薪29天
  for (let d = 1; d <= 30; d++) add(`2026-09-${String(d).padStart(2, '0')}`, [6, 12, 21, 25].includes(d) ? 'holiday' : (d === 17 ? 'leave' : 'work'));
  // 2026-10：26天工作 + 2个半天 + 3天带薪公休 = 31天；计薪30天
  for (let d = 1; d <= 31; d++) add(`2026-10-${String(d).padStart(2, '0')}`, [5, 12, 31].includes(d) ? 'holiday' : ([2, 4].includes(d) ? 'half' : 'work'));
  // 2026-11：27天工作 + 3天带薪公休 = 30天；计薪30天
  for (let d = 1; d <= 30; d++) add(`2026-11-${String(d).padStart(2, '0')}`, [15, 21, 26].includes(d) ? 'holiday' : 'work');
  // 2026-12：27天工作 + 4天带薪公休 = 31天；计薪31天
  for (let d = 1; d <= 31; d++) add(`2026-12-${String(d).padStart(2, '0')}`, [7, 21, 30, 31].includes(d) ? 'holiday' : 'work');
  return out;
}
test('2026 年 8–12 月：计薪149天、年应发23413.98、社保2121.04、年实发21292.94', () => {
  const r = Payroll.calcYearPay(buildYearFixture(), 2026, settings, salaryResolver);
  assert.strictEqual(Payroll.formatDays(r.paidDays), '149');
  assert.strictEqual(Payroll.formatMoney(r.annualGross), '23413.98');
  assert.strictEqual(Payroll.formatMoney(r.annualInsurance), '2121.04');
  assert.strictEqual(Payroll.formatMoney(r.annualNet), '21292.94');
});
test('每月带薪公休上限在年度汇总中同样生效：把12月改成5天放假，多出的1天不计薪', () => {
  const recsYear = buildYearFixture();
  recsYear['2026-12-01'] = { type: 'holiday', note: '' }; // 12月已有4天公休，再加1天
  const r = Payroll.calcYearPay(recsYear, 2026, settings, salaryResolver);
  // 12月：26天工作 + 4天计薪公休 = 计薪30天，多出的第5天放假不计薪
  assert.strictEqual(Payroll.formatDays(r.paidDays), '148');
  assert.strictEqual(Payroll.formatMoney(r.annualGross), '23252.69');
  assert.strictEqual(Payroll.formatMoney(r.annualNet), '21131.65');
});
test('只统计本年记录，其他年份不计入', () => {
  const recsYear = Object.assign({}, buildYearFixture(), { '2025-12-01': { type: 'work', note: '' } });
  const r = Payroll.calcYearPay(recsYear, 2026, settings, salaryResolver);
  assert.strictEqual(Payroll.formatMoney(r.annualNet), '21292.94');
});

console.log(`\n全部通过：${passed} 项`);
