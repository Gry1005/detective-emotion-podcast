// 检查节目和调查的数据文件，防止写错内容后网站打不开。
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const isUrl = (value) => /^https:\/\//.test(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

function assertUnique(values, what) {
  assert.strictEqual(new Set(values).size, values.length, `${what}有重复：${values.join('、')}`);
}

function assertLocalFile(file) {
  const full = path.join(root, file);
  assert.ok(fs.existsSync(full), `文件不存在：${file}`);
  // Windows 不区分大小写，GitHub Pages 区分。
  assert.ok(fs.readdirSync(path.dirname(full)).includes(path.basename(full)), `文件名大小写不一致：${file}`);
  assert.ok(fs.statSync(full).size < 100 * 1024 * 1024, `文件超过 100 MB：${file}`);
}

describe('data/episodes.json', () => {
  const { show, episodes } = readJson('data/episodes.json');

  it('播客信息完整', () => {
    for (const key of ['title', 'intro', 'footer']) assert.ok(isText(show[key]), `缺少 show.${key}`);
  });

  it('每期必填内容完整，编号不重复', () => {
    for (const ep of episodes) {
      for (const key of ['id', 'title', 'summary']) assert.ok(isText(ep[key]), `第 ${ep.id} 期缺少 ${key}`);
      if (ep.notes !== undefined) assert.ok(Array.isArray(ep.notes), `第 ${ep.id} 期的 notes 应为列表`);
    }
    assertUnique(episodes.map((ep) => ep.id), '节目编号');
  });

  it('日期是有效的 YYYY-MM-DD', () => {
    for (const { id, date } of episodes) {
      const parsed = new Date(`${date}T00:00:00Z`);
      assert.ok(!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date,
        `第 ${id} 期日期无效：${date}`);
    }
  });

  it('引用的音频和封面存在', () => {
    for (const ep of episodes) {
      for (const file of [ep.audio, ep.cover]) if (file && !isUrl(file)) assertLocalFile(file);
    }
  });
});

describe('data/survey.json', () => {
  const survey = readJson('data/survey.json');

  it('标题和接收地址正确', () => {
    assert.ok(isText(survey.title));
    assert.match(survey.endpoint, /^(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)?$/);
  });

  it('题目编号和题目文字不重复', () => {
    assertUnique(survey.questions.map((q) => q.id), '题目编号');
    assertUnique(survey.questions.map((q) => q.text), '题目文字');
  });

  it('题型和选项有效', () => {
    assert.ok(survey.questions.length > 0);
    for (const q of survey.questions) {
      assert.ok(isText(q.id) && isText(q.text), '题目缺少 id 或 text');
      assert.notStrictEqual(q.id, 'website', 'website 是防机器人字段，不能用作题目编号');
      assert.ok(['single', 'multiple', 'text'].includes(q.type), `未知题型：${q.type}`);
      // 网页目前只对单选和文字题检查必答。
      if (q.type === 'multiple') assert.ok(!q.required, `多选题不支持必答：${q.text}`);
      if (q.type !== 'text') {
        assert.ok(Array.isArray(q.options) && q.options.length >= 2, `选项不足：${q.text}`);
        assertUnique(q.options, '选项');
      }
    }
  });
});
