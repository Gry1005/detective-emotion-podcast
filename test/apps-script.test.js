// 用模拟的 Google 表格运行真正的 survey.gs，不会访问网络。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '../apps-script/survey.gs'), 'utf8');

function setup({ lockFails = false } = {}) {
  const state = { rows: [], raw: [], released: 0 };
  // 与真实表格一样，开头的 ' 只表示"按文本保存"，读取时不会出现。
  const store = (row) => row.map((v) => (typeof v === 'string' ? v.replace(/^'/, '') : v));
  let sheet = null;
  const createSheet = () => ({
    getLastColumn: () => (state.rows[0] || []).length,
    getRange: () => ({
      getValues: () => [state.rows[0]],
      setValues: ([row]) => { state.raw.push(row); state.rows[0] = store(row); },
    }),
    setFrozenRows() {},
    appendRow: (row) => { state.raw.push(row); state.rows.push(store(row)); },
  });
  const context = vm.createContext({
    console: { error() {} },
    LockService: {
      getScriptLock: () => ({
        waitLock() { if (lockFails) throw new Error('timeout'); },
        releaseLock() { state.released += 1; },
      }),
    },
    SpreadsheetApp: {
      flush() {},
      getActiveSpreadsheet: () => ({
        getSheetByName: () => sheet,
        insertSheet: () => (sheet = createSheet()),
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
  });
  vm.runInContext(code, context);
  state.post = (body) => JSON.parse(context.doPost({
    postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) },
  }).text);
  state.get = () => context.doGet().text;
  return state;
}

describe('apps-script/survey.gs', () => {
  it('第一份答卷会建立表头并保存', () => {
    const s = setup();
    assert.deepStrictEqual(s.post({ answers: { 题一: '甲', 题二: '乙、丙' } }), { ok: true });
    assert.deepStrictEqual([...s.rows[0]], ['提交时间', '题一', '题二']);
    assert.deepStrictEqual([...s.rows[1]].slice(1), ['甲', '乙、丙']);
    assert.ok(!Number.isNaN(new Date(s.rows[1][0]).getTime()));
  });

  it('题目顺序改变时，答案仍写入正确的列', () => {
    const s = setup();
    s.post({ answers: { 题一: '甲', 题二: '乙' } });
    s.post({ answers: { 题二: 'B', 题一: 'A' } });
    assert.deepStrictEqual([...s.rows[2]].slice(1), ['A', 'B']);
  });

  it('新增题目只加新列，不影响旧数据', () => {
    const s = setup();
    s.post({ answers: { 题一: '甲' } });
    s.post({ answers: { 题三: '丙' } });
    assert.deepStrictEqual([...s.rows[0]], ['提交时间', '题一', '题三']);
    assert.strictEqual(s.rows[1][1], '甲');
    assert.deepStrictEqual([...s.rows[2]].slice(1), ['', '丙']);
  });

  it('像公式的内容按文本保存', () => {
    for (const text of ['=1+1', '+1', '-1', '@a']) {
      const s = setup();
      s.post({ answers: { 题一: text, [text]: '甲' } });
      assert.strictEqual(s.raw[0][2], `'${text}`);
      assert.strictEqual(s.raw[1][1], `'${text}`);
    }
  });

  it('拒收空的、过大的和格式错误的提交', () => {
    const s = setup();
    const bad = ['', '不是 JSON', 'null', {}, { answers: null }, { answers: ['甲'] }, { answers: {} },
      { answers: { 题一: '  ' } }, { answers: { 题一: '字'.repeat(20001) } }];
    for (const body of bad) assert.strictEqual(s.post(body).ok, false, JSON.stringify(body).slice(0, 50));
    assert.strictEqual(s.rows.length, 0);
  });

  it('列数过多时拒收，不改动表格', () => {
    const s = setup();
    s.post({ answers: { 题一: '甲' } });
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`q${i}`, 'x']));
    assert.strictEqual(s.post({ answers: many }).ok, false);
    assert.strictEqual(s.rows.length, 2);
    assert.strictEqual(s.rows[0].length, 2);
  });

  it('忽略填写了隐藏字段的机器人', () => {
    const s = setup();
    assert.strictEqual(s.post({ website: 'x', answers: { 题一: '甲' } }).ok, true);
    assert.strictEqual(s.rows.length, 0);
  });

  it('拿不到锁时返回失败，并始终释放锁', () => {
    const s = setup({ lockFails: true });
    assert.strictEqual(s.post({ answers: { 题一: '甲' } }).ok, false);
    assert.strictEqual(s.rows.length, 0);
    assert.strictEqual(s.released, 1);
  });

  it('直接打开网址时显示运行正常', () => {
    assert.match(setup().get(), /运行正常/);
  });
});
