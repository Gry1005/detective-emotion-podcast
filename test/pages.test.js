// 在模拟浏览器中运行真实页面。所有请求都由测试拦截，不会写入真实表格。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createHash, webcrypto } = require('crypto');
const { TextEncoder } = require('util');
const { JSDOM } = require('jsdom');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(url, fetch) {
  const { window } = new JSDOM(read(url.split('?')[0]), {
    url: `https://example.test/site/${url}`,
    runScripts: 'outside-only',
  });
  window.console.error = () => {};
  window.fetch = fetch;
  // jsdom 没有这两个浏览器功能。
  Object.defineProperty(window, 'crypto', { value: webcrypto });
  window.TextEncoder = TextEncoder;
  window.HTMLCanvasElement.prototype.getContext = () => null; // 模拟浏览器没有画布
  for (const script of window.document.querySelectorAll('script[src]')) {
    window.eval(read(script.getAttribute('src')));
  }
  await settle();
  return window;
}

const show = { title: '测试播客', intro: '简介', footer: '页脚' };
const episode = (id, date, extra) => ({ id, date, title: `标题${id}`, summary: '摘要', audio: '', ...extra });
const withEpisodes = (...episodes) => async () => json({ show, episodes });

describe('首页', () => {
  it('按日期从新到旧列出节目，链接正确', async () => {
    const { document } = await open('index.html',
      withEpisodes(episode('01', '2026-01-01'), episode('02', '2026-02-01')));
    const links = [...document.querySelectorAll('#episodes a')].map((a) => a.getAttribute('href'));
    assert.deepStrictEqual(links, ['episode.html?id=02', 'episode.html?id=01']);
    assert.strictEqual(document.querySelector('h1').textContent, '测试播客');
  });

  it('同一天的节目，期号大的排在前面', async () => {
    const { document } = await open('index.html',
      withEpisodes(episode('01', '2026-01-01'), episode('02', '2026-01-01')));
    const links = [...document.querySelectorAll('#episodes a')].map((a) => a.getAttribute('href'));
    assert.deepStrictEqual(links, ['episode.html?id=02', 'episode.html?id=01']);
  });

  it('列出全部调查，读取失败时保留原有入口', async () => {
    const episodes = withEpisodes();
    const surveys = [{ id: 'a', title: '甲', theme: 'hot' }, { id: 'b', title: '乙', subtitle: '副标题', theme: 'wine' }];
    const ok = await open('index.html', async (url) => (url === 'data/surveys.json' ? json({ surveys }) : episodes()));
    const links = [...ok.document.querySelectorAll('#surveys a')];
    assert.deepStrictEqual(links.map((a) => a.getAttribute('href')), ['survey.html?id=a', 'survey.html?id=b']);
    assert.match(links[1].textContent, /乙副标题/);
    const failed = await open('index.html', async (url) => (url === 'data/surveys.json' ? json({}, 404) : episodes()));
    assert.strictEqual(failed.document.querySelectorAll('#surveys a[href="survey.html"]').length, 1);
  });

  it('没有节目时显示提示', async () => {
    const { document } = await open('index.html', withEpisodes());
    assert.match(document.querySelector('main').textContent, /正在准备中/);
  });

  it('数据加载失败时显示提示', async () => {
    for (const fetch of [async () => json({}, 404), async () => { throw new Error('offline'); }]) {
      const { document } = await open('index.html', fetch);
      assert.match(document.querySelector('main').textContent, /加载失败/);
    }
  });
});

describe('单集页', () => {
  it('有音频时显示播放器', async () => {
    const { document } = await open('episode.html?id=01',
      withEpisodes(episode('01', '2026-01-01', { audio: 'audio/ep01.mp3', notes: ['第一段'] })));
    assert.strictEqual(document.querySelector('audio').getAttribute('src'), 'audio/ep01.mp3');
    assert.match(document.querySelector('main').textContent, /第一段/);
    assert.strictEqual(document.title, '标题01 | 测试播客');
  });

  it('有 B 站视频时显示播放器和链接，不提示音频未上线', async () => {
    const { document } = await open('episode.html?id=01',
      withEpisodes(episode('01', '2026-01-01', { video: 'BV1xx411c7mD' })));
    assert.strictEqual(document.querySelector('iframe').getAttribute('src'),
      'https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&autoplay=0');
    assert.ok(document.querySelector('a[href="https://www.bilibili.com/video/BV1xx411c7mD/"]'));
    assert.strictEqual(document.querySelector('audio'), null);
    assert.doesNotMatch(document.querySelector('main').textContent, /尚未上线/);
  });

  it('视频和音频都有时都显示', async () => {
    const { document } = await open('episode.html?id=01',
      withEpisodes(episode('01', '2026-01-01', { video: 'BV1xx411c7mD', audio: 'audio/ep01.mp3' })));
    assert.ok(document.querySelector('iframe'));
    assert.ok(document.querySelector('audio'));
  });

  it('没有音频时显示提示', async () => {
    const { document } = await open('episode.html?id=01', withEpisodes(episode('01', '2026-01-01')));
    assert.strictEqual(document.querySelector('audio'), null);
    assert.match(document.querySelector('main').textContent, /音频尚未上线/);
  });

  it('编号不存在时显示提示', async () => {
    const { document } = await open('episode.html?id=99', withEpisodes(episode('01', '2026-01-01')));
    assert.match(document.querySelector('main').textContent, /没有找到这期节目/);
  });

  it('标题中的 HTML 只按文字显示', async () => {
    const { document } = await open('episode.html?id=01',
      withEpisodes(episode('01', '2026-01-01', { title: '<b id="x">粗体</b>' })));
    assert.strictEqual(document.getElementById('x'), null);
  });
});

describe('调查页', () => {
  const survey = {
    id: 'test',
    theme: 'hot',
    motif: 'cell',
    title: '调查',
    intro: '说明',
    endpoint: 'https://example.test/submit',
    questions: [
      { id: 'a', type: 'single', required: true, text: '单选题', options: ['甲', '乙'] },
      { id: 'b', type: 'multiple', text: '多选题', options: ['丙', '丁', '戊'] },
      { id: 'c', type: 'text', text: '文字题' },
    ],
  };

  async function openSurvey(submit, data = survey, query = '') {
    const posts = [];
    const window = await open(`survey.html${query}`, async (url, options) => {
      if (url === 'data/surveys.json') return json({ endpoint: data.endpoint, surveys: data.surveys || [data] });
      posts.push({ url, ...options });
      return submit();
    });
    const form = window.document.querySelector('form');
    return { document: window.document, form, posts };
  }

  async function enter(document, key) {
    const gate = document.querySelector('.gate');
    gate.elements.pass.value = key;
    gate.requestSubmit();
    await settle();
  }

  function fill(form) {
    form.querySelector('[value="乙"]').checked = true;
    form.querySelector('[value="丙"]').checked = true;
    form.querySelector('[value="戊"]').checked = true;
    form.elements.c.value = '留言';
  }

  it('提交正确的答案并显示成功', async () => {
    const { document, form, posts } = await openSurvey(async () => json({ ok: true }));
    fill(form);
    form.requestSubmit();
    await settle();
    assert.strictEqual(posts.length, 1);
    assert.strictEqual(posts[0].url, survey.endpoint);
    // 其他类型会触发 Apps Script 不支持的预检请求。
    assert.match(posts[0].headers['Content-Type'], /^text\/plain/);
    assert.deepStrictEqual(JSON.parse(posts[0].body), {
      answers: { 单选题: '乙', 多选题: '丙、戊', 文字题: '留言', 调查: '调查' },
      website: '',
    });
    assert.match(document.querySelector('main').textContent, /已收到/);
  });

  it('必答题没填时不提交', async () => {
    const { form, posts } = await openSurvey(async () => json({ ok: true }));
    form.requestSubmit();
    await settle();
    assert.strictEqual(posts.length, 0);
  });

  it('提交期间不能重复提交', async () => {
    const { form, posts } = await openSurvey(() => new Promise(() => {}));
    fill(form);
    form.requestSubmit();
    await settle();
    assert.strictEqual(posts.length, 1);
    assert.strictEqual(form.querySelector('button').disabled, true);
  });

  it('提交失败时保留回答，并可以重试', async () => {
    const failures = [
      async () => { throw new Error('offline'); },
      async () => json({}, 500),
      async () => json({ ok: false, error: 'server error' }),
      async () => ({ ok: true, status: 200, json: async () => JSON.parse('<html>') }),
    ];
    for (const failure of failures) {
      let submit = failure;
      const { document, form } = await openSurvey(() => submit());
      fill(form);
      form.requestSubmit();
      await settle();
      assert.match(form.textContent, /提交失败/);
      assert.strictEqual(form.elements.c.value, '留言');
      submit = async () => json({ ok: true });
      form.requestSubmit(form.querySelector('button'));
      await settle();
      assert.match(document.querySelector('main').textContent, /已收到/);
    }
  });

  describe('可重复的题组', () => {
    const grouped = {
      ...survey,
      questions: [{
        id: 'g', type: 'group', itemName: '个本', max: 5,
        uniqueBy: 'name',
        fields: [
          { id: 'name', type: 'short', required: true, max: 50, text: '剧本名' },
          { id: 'why', type: 'text', required: true, text: '理由' },
        ],
      }],
    };
    const button = (form, text) => [...form.querySelectorAll('button')].find((b) => b.textContent === text);
    const inputs = (form, name) => [...form.querySelectorAll(`[name="${name}"]`)];

    it('最多填写 5 组，只有一组时不能删除', async () => {
      const { form } = await openSurvey(null, grouped);
      assert.strictEqual(form.querySelector('.remove').hidden, true);
      const add = button(form, '再加一个本');
      for (let i = 0; i < 4; i += 1) add.click();
      assert.strictEqual(inputs(form, 'name').length, 5);
      assert.strictEqual(add.hidden, true);
      form.querySelector('.remove').click();
      assert.strictEqual(add.hidden, false);
      assert.deepStrictEqual([...form.querySelectorAll('legend')].map((l) => l.textContent),
        ['第 1 个本', '第 2 个本', '第 3 个本', '第 4 个本']);
    });

    it('删除中间一组后，其余答案仍然对应，且列始终齐全', async () => {
      const { form, posts } = await openSurvey(async () => json({ ok: true }), grouped);
      const add = button(form, '再加一个本');
      add.click();
      add.click();
      inputs(form, 'name').forEach((input, i) => { input.value = `本${i}`; });
      inputs(form, 'why').forEach((input, i) => { input.value = `因${i}`; });
      form.querySelectorAll('.remove')[1].click();
      form.requestSubmit();
      await settle();
      assert.deepStrictEqual(Object.entries(JSON.parse(posts[0].body).answers), [
        ['剧本名 1', '本0'], ['理由 1', '因0'], ['剧本名 2', '本2'], ['理由 2', '因2'],
        ['剧本名 3', ''], ['理由 3', ''], ['剧本名 4', ''], ['理由 4', ''], ['剧本名 5', ''], ['理由 5', ''], ['调查', '调查'],
      ]);
    });

    it('有一栏没填时不提交', async () => {
      const { form, posts } = await openSurvey(async () => json({ ok: true }), grouped);
      inputs(form, 'name')[0].value = '本';
      form.requestSubmit();
      await settle();
      assert.strictEqual(posts.length, 0);
    });
  });

  describe('多个调查', () => {
    const all = { ...JSON.parse(read('data/surveys.json')), endpoint: 'https://example.test/submit' };
    // 真实暗号不写进测试，换成测试用的。
    for (const s of all.surveys) {
      if (s.passHash !== undefined) Object.assign(s, { passHash: sha256(`${s.id}:keya`), passLength: 4 });
    }

    for (const item of all.surveys) {
      it(`《${item.title}》可以填满并提交，列名不与其他调查混淆`, async () => {
        const { document, posts } = await openSurvey(async () => json({ ok: true }), all, `?id=${item.id}`);
        if (item.passHash !== undefined) await enter(document, 'key-A');
        const form = document.querySelector('form');
        assert.strictEqual(document.querySelector('h1').textContent, item.title);
        assert.strictEqual(document.body.dataset.theme, item.theme);
        for (const add of form.querySelectorAll('.add')) while (!add.hidden) add.click();
        assert.strictEqual(document.querySelectorAll('.shut').length, 5);
        form.querySelectorAll('input[type="text"], textarea').forEach((c, i) => { c.value = `测试内容第${i}条`; });
        form.requestSubmit();
        await settle();
        assert.strictEqual(posts.length, 1);
        const body = JSON.parse(posts[0].body);
        assert.strictEqual(body.answers.调查, item.title.replace(/\u200b/g, ''));
        assert.ok(`${item.columnPrefix || ''}剧本名 5` in body.answers);
        // 暗号去掉标点后单独成一列，公开的调查没有这一列。
        assert.strictEqual(body.answers.暗号, item.passHash === undefined ? undefined : 'keya');
        assert.ok(Object.values(body.answers).every(Boolean));
      });
    }

    it('每个调查一打开就写明对应的评选范围', async () => {
      const qinggan = '2026年情感本评选范围：《青白》至《鹿哨高歌的夜晚》。';
      const tuili = '2026年推理本评选范围：《撕裂2：愚者的无冕之作》至《小人得志》（不含《零的幻想》）。';
      for (const [id, range] of [['zuolao', qinggan], ['qinggan', qinggan], ['tuili', tuili]]) {
        const { document } = await openSurvey(null, all, `?id=${id}`);
        const lines = document.querySelector('.survey-head').textContent.split('\n');
        assert.deepStrictEqual(lines.filter((line) => line.includes('评选范围')), [range], id);
        assert.doesNotMatch(document.querySelector('.survey-head').textContent, /玩过的都算/);
      }
    });

    it('两个 Best10 的暗号页显示各自的提示', async () => {
      for (const [id, hint] of [
        ['tuili', '提示：地雷，王不见王，箭，兔子，罐装可可'],
        ['qinggan', '提示：柯南，撞击，于连，枪，69，阴谋'],
      ]) {
        const { document } = await openSurvey(null, all, `?id=${id}`);
        assert.strictEqual(document.querySelector('.pass-hint').textContent, hint, id);
      }
    });

    describe('推理本评审', () => {
      async function openTuili() {
        const page = await openSurvey(async () => json({ ok: true }), all, '?id=tuili');
        await enter(page.document, 'key-A');
        page.form = page.document.querySelector('form');
        const put = (name, values) => page.form.querySelectorAll(`[name="${name}"]`).forEach((c, i) => { c.value = values[i]; });
        page.put = put;
        put('script', ['甲本']);
        put('reason', ['诡计很精彩']);
        put('worstScript', ['乙本']);
        put('worstReason', ['逻辑说不通']);
        put('nickname', ['花花']);
        page.submit = async () => { page.form.requestSubmit(); await settle(); };
        return page;
      }

      it('Top5 最多 5 个，金牢奖最多 3 个，页首只跟随 Top5', async () => {
        const { form, document } = await openTuili();
        const [top, worst] = form.querySelectorAll('.add');
        for (let i = 0; i < 9; i += 1) worst.click();
        assert.strictEqual(form.querySelectorAll('[name="worstScript"]').length, 3);
        assert.strictEqual(document.querySelectorAll('.shut').length, 1);
        for (let i = 0; i < 9; i += 1) top.click();
        assert.strictEqual(form.querySelectorAll('[name="script"]').length, 5);
        assert.strictEqual(document.querySelectorAll('.shut').length, 5);
      });

      it('只填必填项就能提交，每一栏写入正确的列', async () => {
        const { posts, submit } = await openTuili();
        await submit();
        const { answers } = JSON.parse(posts[0].body);
        assert.deepStrictEqual(Object.keys(answers), [
          '昵称',
          ...[1, 2, 3, 4, 5].flatMap((i) => [`推理本剧本名 ${i}`, `推理本推荐理由 ${i}`]),
          ...[1, 2, 3].flatMap((i) => [`推理本金牢奖 ${i}`, `推理本金牢奖理由 ${i}`]),
          '推理本特别提名', '推理本评论', '调查', '暗号']);
        assert.strictEqual(answers['推理本推荐理由 1'], '诡计很精彩');
        assert.strictEqual(answers['推理本金牢奖理由 1'], '逻辑说不通');
        assert.strictEqual(answers['推理本剧本名 1'], '甲本');
        assert.strictEqual(answers['推理本金牢奖 1'], '乙本');
        assert.strictEqual(answers.昵称, '花花');
        assert.strictEqual(answers.推理本特别提名, '');
      });

      it('特别提名最多 10 个，合并成一列，跳过空的；评论可以只有表情', async () => {
        const { posts, put, submit, form, document } = await openTuili();
        const add = form.querySelectorAll('.add')[2];
        for (let i = 0; i < 15; i += 1) add.click();
        assert.strictEqual(form.querySelectorAll('[name="mentionScript"]').length, 10);
        assert.strictEqual(document.querySelectorAll('.shut').length, 1); // 不算进页首的领奖台
        const names = Array.from({ length: 10 }, (_, i) => (i === 1 ? '' : `本${i}`));
        put('mentionScript', names);
        put('mentionReason', names.map((name) => name && '氛围很好\n值得一玩'));
        put('comment', ['❤️']);
        await submit();
        const { answers } = JSON.parse(posts[0].body);
        assert.strictEqual(answers.推理本特别提名,
          names.filter(Boolean).map((name) => `${name}：氛围很好 值得一玩`).join('\n'));
        assert.strictEqual(answers.推理本评论, '❤️');
      });

      it('特别提名标明可以不填', async () => {
        const { form } = await openTuili();
        assert.match(form.textContent, /最多10个，可以不填/);
        assert.strictEqual(form.querySelector('[name="mentionScript"]').getAttribute('aria-required'), null);
      });

      it('特别提名自己不能重复', async () => {
        const { posts, put, submit, form } = await openTuili();
        form.querySelectorAll('.add')[2].click();
        put('mentionScript', ['丙本', '《丙 本》']);
        put('mentionReason', ['氛围很好啊', '氛围很好啊']);
        await submit();
        assert.strictEqual(posts.length, 0);
        assert.match(form.textContent, /已经写过了/);
      });

      const bad = [
        ['昵称太长', 'nickname', '字'.repeat(21), /昵称最多 20 个字/],
        ['昵称只有表情', 'nickname', '😂', /昵称不能只有符号或表情/],
        ['Top5 剧本名太长', 'script', '字'.repeat(51), /剧本名最多 50 个字/],
        ['Top5 剧本名只有符号', 'script', '？？', /剧本名不能只有符号或表情/],
        ['Top5 理由太短', 'reason', '好玩', /理由至少写 5 个字/],
        ['Top5 理由太长', 'reason', '字'.repeat(501), /理由最多 500 个字/],
        ['金牢奖理由太短', 'worstReason', '难玩', /理由至少写 5 个字/],
        ['金牢奖理由含手机号', 'worstReason', '找我 13800138000', /手机号或邮箱/],
        ['评论含邮箱', 'comment', '联系 a@example.com', /手机号或邮箱/],
        ['评论太长', 'comment', '字'.repeat(2001), /评论最多 2000 个字/],
        ['特别提名和 Top5 重复', 'mentionScript', '《甲本》', /已经写过了/, { mentionReason: '氛围很好啊' }],
        ['特别提名和金牢奖重复', 'mentionScript', '乙本', /已经写过了/, { mentionReason: '氛围很好啊' }],
        ['特别提名剧本名太长', 'mentionScript', '字'.repeat(51), /剧本名最多 50 个字/, { mentionReason: '氛围很好啊' }],
        ['特别提名剧本名只有符号', 'mentionScript', '、、', /不能只有符号或表情/, { mentionReason: '氛围很好啊' }],
        ['特别提名只写理由', 'mentionScript', '', /请填写剧本名/, { mentionReason: '氛围很好啊' }],
        ['特别提名只写剧本名', 'mentionReason', '', /请填写理由/, { mentionScript: '丙本' }],
        ['特别提名理由太短', 'mentionReason', '好玩', /理由至少写 5 个字/, { mentionScript: '丙本' }],
        ['特别提名理由太长', 'mentionReason', '字'.repeat(201), /理由最多 200 个字/, { mentionScript: '丙本' }],
      ];
      for (const [label, name, value, message, others = {}] of bad) {
        it(`${label}时提示并阻止提交`, async () => {
          const { posts, put, submit, document } = await openTuili();
          put(name, [value]);
          for (const [other, text] of Object.entries(others)) put(other, [text]);
          await submit();
          assert.strictEqual(posts.length, 0);
          assert.strictEqual(document.activeElement.name, name);
          const errors = [...document.querySelectorAll('.error')].map((e) => e.textContent).filter(Boolean);
          assert.strictEqual(errors.length, 1);
          assert.match(errors[0], message);
        });
      }

      it('同一个本不能同时进 Top5 和金牢奖', async () => {
        const { posts, put, submit, document } = await openTuili();
        put('worstScript', ['《甲本》']);
        await submit();
        assert.strictEqual(posts.length, 0);
        assert.strictEqual(document.activeElement.name, 'worstScript');
        assert.match(document.querySelector('form').textContent, /已经写过了/);
      });

      for (const [name, label] of [['nickname', '昵称'], ['script', 'Top5 剧本名'], ['reason', 'Top5 理由'],
        ['worstScript', '金牢奖剧本名'], ['worstReason', '金牢奖理由']]) {
        it(`${label}没填时不能提交`, async () => {
          const { posts, put, submit, document } = await openTuili();
          put(name, [' ']);
          await submit();
          assert.strictEqual(posts.length, 0);
          assert.strictEqual(document.activeElement.name, name);
        });
      }
    });

    describe('情感本评审', () => {
      async function submitQinggan(changes = {}, adds = 0, mentionAdds = 0) {
        const page = await openSurvey(async () => json({ ok: true }), all, '?id=qinggan');
        await enter(page.document, 'key-A');
        const form = page.document.querySelector('form');
        for (let i = 0; i < adds; i += 1) form.querySelector('.add').click();
        for (let i = 0; i < mentionAdds; i += 1) form.querySelectorAll('.add')[1].click();
        const values = { nickname: ['花花'], script: ['甲本', '乙本', '丙本', '丁本', '戊本'], remark: [], comment: [], ...changes };
        for (const [name, list] of Object.entries(values)) {
          form.querySelectorAll(`[name="${name}"]`).forEach((c, i) => { c.value = list[i] || ''; });
        }
        form.requestSubmit();
        await settle();
        return { ...page, form };
      }

      it('评论都不填也能提交，每一栏写入正确的列', async () => {
        const { posts } = await submitQinggan();
        const { answers } = JSON.parse(posts[0].body);
        assert.deepStrictEqual(Object.keys(answers), ['昵称',
          ...[1, 2, 3, 4, 5].flatMap((i) => [`情感本剧本名 ${i}`, `情感本推荐理由 ${i}`]), '情感本特别提名', '情感本评论', '调查', '暗号']);
        assert.strictEqual(answers['情感本剧本名 1'], '甲本');
        assert.strictEqual(answers.情感本特别提名, '');
      });

      it('最多填 5 个，按顺序保存名次和评论', async () => {
        const { posts, form } = await submitQinggan({ remark: ['哭了', '', '好'], comment: ['新年快乐'] }, 9);
        assert.strictEqual(form.querySelectorAll('[name="script"]').length, 5);
        const { answers } = JSON.parse(posts[0].body);
        assert.strictEqual(answers['情感本剧本名 5'], '戊本');
        assert.strictEqual(answers['情感本推荐理由 1'], '哭了');
        assert.strictEqual(answers['情感本推荐理由 2'], '');
        assert.strictEqual(answers['情感本推荐理由 3'], '好');
        assert.strictEqual(answers.情感本评论, '新年快乐');
      });

      for (const [label, name, values, message, focus = name] of [
        ['昵称漏填', 'nickname', [' '], /请填写昵称/],
        ['剧本名漏填', 'script', [''], /请填写剧本名/],
        ['剧本名只有符号', 'script', ['！！'], /不能只有符号或表情/],
        ['剧本名太长', 'script', ['字'.repeat(51)], /最多 50 个字/],
        ['单个评论太长', 'remark', ['字'.repeat(501)], /最多 500 个字/],
        ['单个评论含手机号', 'remark', ['13800138000'], /手机号或邮箱/],
        ['特别提名只写评论', 'mentionRemark', ['好哭'], /请填写剧本名/, 'mentionScript'],
        ['特别提名只有符号', 'mentionScript', ['！！'], /不能只有符号或表情/],
        ['特别提名剧本名太长', 'mentionScript', ['字'.repeat(51)], /最多 50 个字/],
        ['特别提名评论太长', 'mentionRemark', ['字'.repeat(501)], /最多 500 个字/, 'mentionScript'],
        ['特别提名和 Top5 重复', 'mentionScript', ['《甲本》'], /已经写过了/],
        ['总评论太长', 'comment', ['字'.repeat(2001)], /最多 2000 个字/],
        ['总评论含邮箱', 'comment', ['a@example.com'], /手机号或邮箱/],
      ]) {
        it(`${label}时提示并阻止提交`, async () => {
          const { posts, document, form } = await submitQinggan({ [name]: values });
          assert.strictEqual(posts.length, 0);
          assert.strictEqual(document.activeElement.name, focus);
          assert.match(form.textContent, message);
        });
      }

      it('特别提名最多 5 个，合并成一列，每行一个，跳过空的', async () => {
        const { posts, form } = await submitQinggan({
          mentionScript: ['子本', '', '寅本', '卯本', '辰本'], mentionRemark: ['好哭\n推荐', '', '', '不错'],
        }, 0, 9);
        assert.strictEqual(form.querySelectorAll('[name="mentionScript"]').length, 5);
        const { answers } = JSON.parse(posts[0].body);
        assert.strictEqual(answers.情感本特别提名, '子本：好哭 推荐\n寅本\n卯本：不错\n辰本');
        assert.strictEqual(answers['情感本剧本名 2'], '');
      });

      it('特别提名标明可以不填，也不算进页首的领奖台', async () => {
        const { document, form } = await submitQinggan({ nickname: [''] }, 0, 4);
        assert.match(form.textContent, /最多5个，可以不填/);
        assert.strictEqual(form.querySelector('[name="mentionScript"]').getAttribute('aria-required'), null);
        assert.strictEqual(document.querySelectorAll('.shut').length, 1);
      });

      it('特别提名里同一个本不能写两次', async () => {
        const { posts, form } = await submitQinggan({ mentionScript: ['子本', '《子本》'] }, 0, 1);
        assert.strictEqual(posts.length, 0);
        assert.match(form.textContent, /已经写过了/);
      });

      it('同一个本不能写两次', async () => {
        const { posts, form } = await submitQinggan({ script: ['甲本', '《甲本》'] }, 1);
        assert.strictEqual(posts.length, 0);
        assert.match(form.textContent, /已经写过了/);
      });
    });

    it('旧链接不带编号时打开第一个调查', async () => {
      const { document } = await openSurvey(null, all);
      assert.strictEqual(document.querySelector('h1').textContent, all.surveys[0].title);
    });

    it('编号不存在时提示，并给出返回链接', async () => {
      const { document, form } = await openSurvey(null, all, '?id=none');
      assert.strictEqual(form, null);
      assert.match(document.querySelector('main').textContent, /没有找到这个调查/);
      assert.ok(document.querySelector('main a[href="./#surveys"]'));
    });
  });

  describe('暗号', () => {
    const locked = { ...survey, passHash: sha256('test:月亮不睡觉'), passLength: 5 };
    const cells = (document) => [...document.querySelectorAll('.char')].map((c) => c.textContent);
    const event = (document, type, props) => Object.assign(new document.defaultView.Event(type, { bubbles: true }), props);
    const text = (document) => document.querySelector('main').textContent;

    it('暗号正确前不显示题目，也不发送请求', async () => {
      const { document, posts } = await openSurvey(null, locked);
      assert.doesNotMatch(text(document), /单选题/);
      await enter(document, '月亮不睡觉');
      assert.strictEqual(document.querySelector('.gate'), null);
      assert.match(text(document), /单选题/);
      assert.strictEqual(posts.length, 0);
    });

    it('核对时忽略空格和标点', async () => {
      for (const pass of ['“月亮，不睡觉”', ' 月亮 不睡觉。 ']) {
        const { document } = await openSurvey(null, locked);
        await enter(document, pass);
        assert.match(text(document), /单选题/, pass);
      }
    });

    it('暗号为空或不对时提示，并可以重试', async () => {
      const { document } = await openSurvey(null, locked);
      for (const [pass, message] of [['  ', /请填写暗号/], ['。。。', /请填写暗号/], ['月亮睡觉', /还差 1 个字/], ['月亮要睡觉', /暗号不对/]]) {
        await enter(document, pass);
        assert.match(document.querySelector('.gate').textContent, message, pass);
        assert.doesNotMatch(text(document), /单选题/);
      }
      await enter(document, '月亮不睡觉');
      assert.match(text(document), /单选题/);
    });

    it('格子数就是字数，输入几个字就填几格', async () => {
      const { document } = await openSurvey(null, locked);
      const input = document.querySelector('.gate').elements.pass;
      assert.deepStrictEqual(cells(document), ['', '', '', '', '']);
      assert.match(document.querySelector('.gate').textContent, /一共 5 个字/);
      input.value = '月';
      input.dispatchEvent(event(document, 'input'));
      assert.deepStrictEqual(cells(document), ['月', '', '', '', '']);
      input.value = '月亮不';
      input.dispatchEvent(event(document, 'input'));
      assert.deepStrictEqual(cells(document), ['月', '亮', '不', '', '']);
      input.value = '月亮';
      input.dispatchEvent(event(document, 'input'));
      assert.deepStrictEqual(cells(document), ['月', '亮', '', '', '']);
    });

    it('有提示时显示提示，没有时不显示', async () => {
      const withHint = await openSurvey(null, { ...locked, passHint: '夜空，失眠' });
      assert.strictEqual(withHint.document.querySelector('.pass-hint').textContent, '提示：夜空，失眠');
      const without = await openSurvey(null, locked);
      assert.strictEqual(without.document.querySelector('.pass-hint'), null);
    });

    it('粘贴整句时去掉标点，多出的字不接受', async () => {
      const { document } = await openSurvey(null, locked);
      const input = document.querySelector('.gate').elements.pass;
      input.value = '“月亮，不睡觉。”啊啊';
      input.dispatchEvent(event(document, 'input'));
      assert.deepStrictEqual(cells(document), ['月', '亮', '不', '睡', '觉']);
      assert.strictEqual(input.value, '月亮不睡觉');
    });

    it('用拼音输入时，选定文字后才填格子', async () => {
      const { document } = await openSurvey(null, locked);
      const input = document.querySelector('.gate').elements.pass;
      input.value = 'yue liang';
      input.dispatchEvent(event(document, 'compositionupdate', { data: 'yue liang' }));
      input.dispatchEvent(event(document, 'input', { isComposing: true }));
      assert.deepStrictEqual(cells(document), ['yue liang', '', '', '', '']);
      assert.strictEqual(input.value, 'yue liang'); // 不能打断输入法
      assert.strictEqual(document.querySelectorAll('.filled').length, 0);
      input.value = '月亮';
      input.dispatchEvent(event(document, 'compositionend', { data: '月亮' }));
      await settle();
      assert.deepStrictEqual(cells(document), ['月', '亮', '', '', '']);
    });

    it('连按两次只进入一次', async () => {
      const { document } = await openSurvey(null, locked);
      const gate = document.querySelector('.gate');
      gate.elements.pass.value = '月亮不睡觉';
      gate.requestSubmit();
      gate.requestSubmit();
      await settle();
      assert.strictEqual(document.querySelectorAll('form').length, 1);
    });

    it('还没设置暗号的调查不开放', async () => {
      const { document, form } = await openSurvey(null, { ...survey, passHash: '' });
      assert.strictEqual(form, null);
      assert.match(text(document), /还没有开放/);
    });
  });

  describe('正式问卷的输入检查', () => {
    const real = { ...JSON.parse(read('data/surveys.json')).surveys.find((s) => s.id === 'zuolao'), endpoint: 'https://example.test/submit' };
    const valid = { nickname: '小明', script: '某某本', role: '女一', reason: '全程没有我的剧情' };

    async function submitWith(changes) {
      const page = await openSurvey(async () => json({ ok: true }), real);
      for (const [name, value] of Object.entries({ ...valid, ...changes })) {
        page.form.querySelector(`[name="${name}"]`).value = value;
      }
      page.form.requestSubmit();
      await settle();
      page.errors = [...page.form.querySelectorAll('.error')].map((e) => e.textContent).filter(Boolean);
      return page;
    }

    it('正确的内容去掉首尾空格后提交', async () => {
      const { posts } = await submitWith({ nickname: '  小明 ', script: ' 某某本 ' });
      const { answers } = JSON.parse(posts[0].body);
      assert.deepStrictEqual(Object.entries(answers).slice(0, 4),
        [['昵称', '小明'], ['剧本名 1', '某某本'], ['角色 1', '女一'], ['理由 1', '全程没有我的剧情']]);
      assert.strictEqual(Object.keys(answers).length, 17);
    });

    const cases = [
      ['昵称为空', { nickname: '' }, '请填写昵称'],
      ['剧本名只有空格', { script: '   ' }, '请填写剧本名'],
      ['角色为空', { role: '' }, '请填写角色'],
      ['理由为空', { reason: '' }, '请填写理由'],
      ['只有符号', { script: '？？？' }, '剧本名不能只有符号或表情'],
      ['只有表情', { nickname: '😂😂' }, '昵称不能只有符号或表情'],
      ['理由太短', { reason: '无聊' }, '理由至少写 5 个字'],
      ['昵称太长', { nickname: '字'.repeat(21) }, '昵称最多 20 个字'],
      ['理由太长', { reason: '字'.repeat(501) }, '理由最多 500 个字'],
      ['含手机号', { reason: '联系我13800138000吧' }, '请不要填写手机号或邮箱'],
      ['含带分隔的手机号', { reason: '联系我 138-0013-8000 吧' }, '请不要填写手机号或邮箱'],
      ['含邮箱', { nickname: 'a@example.com' }, '请不要填写手机号或邮箱'],
    ];
    for (const [name, changes, message] of cases) {
      it(`${name}时提示并阻止提交`, async () => {
        const { posts, errors, document } = await submitWith(changes);
        assert.strictEqual(posts.length, 0);
        assert.deepStrictEqual(errors, [message]);
        assert.strictEqual(document.activeElement.name, Object.keys(changes)[0]);
        assert.strictEqual(document.activeElement.getAttribute('aria-invalid'), 'true');
      });
    }

    it('刚好达到字数上下限时可以提交', async () => {
      for (const reason of ['一二三四五', '字'.repeat(500)]) {
        const { posts } = await submitWith({ nickname: '字'.repeat(20), reason });
        assert.strictEqual(posts.length, 1);
      }
    });

    it('全部为空时逐项提示，并定位到第一处', async () => {
      const { errors, document, form } = await submitWith({ nickname: '', script: '', role: '', reason: '' });
      assert.strictEqual(errors.length, 4);
      assert.strictEqual(document.activeElement.name, 'nickname');
      assert.match(form.querySelector('.status').textContent, /有 4 处/);
    });

    it('修改后清除提示，并可以提交', async () => {
      const { form, posts, document } = await submitWith({ nickname: '' });
      const input = form.elements.nickname;
      input.value = '小红';
      input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
      assert.strictEqual(input.hasAttribute('aria-invalid'), false);
      form.requestSubmit();
      await settle();
      assert.strictEqual(posts.length, 1);
    });

    it('同一个本不能写两次，忽略书名号和空格', async () => {
      const { form, posts, document } = await openSurvey(async () => json({ ok: true }), real);
      form.querySelector('.add').click();
      form.elements.nickname.value = '小明';
      form.querySelectorAll('[name="script"]').forEach((c, i) => { c.value = ['某某本', '《某某 本》'][i]; });
      form.querySelectorAll('[name="role"]').forEach((c) => { c.value = '女一'; });
      form.querySelectorAll('[name="reason"]').forEach((c) => { c.value = '全程没有我的剧情'; });
      form.requestSubmit();
      await settle();
      assert.strictEqual(posts.length, 0);
      assert.strictEqual(document.activeElement, form.querySelectorAll('[name="script"]')[1]);
      assert.match(form.textContent, /已经写过了/);
    });
  });

  it('没有接收地址时不能提交', async () => {
    const { form } = await openSurvey(null, { ...survey, endpoint: '' });
    assert.strictEqual(form.querySelector('button').disabled, true);
    assert.match(form.textContent, /尚未开放/);
  });

  it('题目加载失败时显示提示', async () => {
    const { document } = await open('survey.html', async () => json({}, 404));
    assert.match(document.querySelector('main').textContent, /加载失败/);
  });
});
