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

  it('B 站视频只填 BV 号，不重复', () => {
    const videos = episodes.map((ep) => ep.video).filter((video) => video !== undefined);
    for (const video of videos) assert.match(video, /^BV[0-9A-Za-z]{10}$/);
    assertUnique(videos, '视频');
  });

  it('引用的音频和封面存在', () => {
    for (const ep of episodes) {
      for (const file of [ep.audio, ep.cover]) if (file && !isUrl(file)) assertLocalFile(file);
    }
  });
});

const { endpoint, surveys } = readJson('data/surveys.json');

describe('data/surveys.json', () => {
  it('接收地址正确', () => {
    assert.match(endpoint, /^(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)?$/);
  });

  it('编号和列名前缀不重复', () => {
    assert.ok(surveys.length > 0);
    assertUnique(surveys.map((s) => s.id), '调查编号');
    assertUnique(surveys.map((s) => s.columnPrefix || ''), '列名前缀');
    for (const s of surveys) assert.match(s.id, /^[a-z0-9-]+$/);
  });

  it('暗号只以摘要形式保存', () => {
    for (const s of surveys) {
      if (s.passHash !== undefined) {
        assert.match(s.passHash, /^([0-9a-f]{64})?$/, s.title);
        if (s.passHash) assert.ok(Number.isInteger(s.passLength) && s.passLength > 0, '缺少暗号字数');
      }
      for (const name of Object.keys(s)) assert.doesNotMatch(name, /^(pass|password|key|secret|暗号)$/i);
    }
  });

  it('所有调查的列加起来不超过接收脚本的上限', () => {
    const columns = new Set(['提交时间', '调查', '暗号']);
    for (const s of surveys) {
      for (const q of s.questions) {
        if (q.type !== 'group' || q.column) columns.add(q.column || q.text);
        else for (let i = 1; i <= q.max; i += 1) for (const field of q.fields) columns.add(`${s.columnPrefix || ''}${field.column || field.text} ${i}`);
      }
    }
    // 表格里可能还留有旧列：最初 4 道示例题，以及推理本第一版的 5 列推荐理由。
    assert.ok(columns.size + 9 <= 60, `共 ${columns.size} 列`);
  });
});

for (const survey of surveys) describe(`调查：${survey.title}`, () => {
  it('标题、说明和样式有效', () => {
    assert.ok(isText(survey.title) && isText(survey.intro));
    assert.ok(['hot', 'wine', 'pink'].includes(survey.theme));
    assert.ok(['cell', 'podium'].includes(survey.motif));
  });

  it('题目编号和题目文字不重复', () => {
    const all = survey.questions.flatMap((q) => (q.type === 'group' ? q.fields : [q]));
    assertUnique(all.map((q) => q.id), '题目编号');
    // 设了 column 的题组合并成一列。
    const columns = survey.questions.flatMap((q) => (q.type === 'group' && !q.column ? q.fields : [q]));
    assertUnique(columns.map((q) => q.column || q.text), '列名');
  });

  it('字数限制合理，防重复的栏目存在', () => {
    for (const q of survey.questions) {
      for (const field of q.fields || [q]) {
        if (field.min !== undefined) assert.ok(field.min >= 1 && field.max >= field.min, `字数限制有误：${field.text}`);
        if (field.max !== undefined) assert.ok(Number.isInteger(field.max) && field.max > 0);
      }
      if (q.uniqueBy) assert.ok(q.fields.some((field) => field.id === q.uniqueBy), 'uniqueBy 不是已有的栏目');
    }
  });

  it('全部填满也不超过接收脚本的大小上限', () => {
    const longest = (field) => field.text.length + (field.max || 1000) * 2 + 20;
    const total = survey.questions.reduce((sum, q) => sum + (q.type === 'group'
      ? q.max * q.fields.reduce((n, field) => n + longest(field), 0)
      : longest(q)), 0);
    assert.ok(total < 20000, `最长约 ${total} 字符`);
  });

  it('题型和选项有效', () => {
    assert.ok(survey.questions.length > 0);
    for (const q of survey.questions) {
      if (q.type === 'group') {
        assert.ok(isText(q.itemName), '可重复题组缺少 itemName');
        assert.ok(Number.isInteger(q.max) && q.max >= 1, '题组的 max 应为正整数');
        assert.ok(q.max * q.fields.length < 60, '题组的列数超过接收脚本的上限');
        for (const field of q.fields) {
          assert.ok(isText(field.id) && isText(field.text) && field.id !== 'website');
          assert.ok(['short', 'text'].includes(field.type), `未知栏目类型：${field.type}`);
        }
        continue;
      }
      assert.ok(isText(q.id) && isText(q.text), '题目缺少 id 或 text');
      assert.notStrictEqual(q.id, 'website', 'website 是防机器人字段，不能用作题目编号');
      assert.ok(['single', 'multiple', 'short', 'text'].includes(q.type), `未知题型：${q.type}`);
      // 网页目前只对单选和文字题检查必答。
      if (q.type === 'multiple') assert.ok(!q.required, `多选题不支持必答：${q.text}`);
      if (['single', 'multiple'].includes(q.type)) {
        assert.ok(Array.isArray(q.options) && q.options.length >= 2, `选项不足：${q.text}`);
        assertUnique(q.options, '选项');
      }
    }
  });
});
