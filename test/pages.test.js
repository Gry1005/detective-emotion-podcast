// 在模拟浏览器中运行真实页面。所有请求都由测试拦截，不会写入真实表格。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(url, fetch) {
  const { window } = new JSDOM(read(url.split('?')[0]), {
    url: `https://example.test/site/${url}`,
    runScripts: 'outside-only',
  });
  window.console.error = () => {};
  window.fetch = fetch;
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
    assert.ok(document.querySelector('a[href="survey.html"]'));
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
    title: '调查',
    intro: '说明',
    endpoint: 'https://example.test/submit',
    questions: [
      { id: 'a', type: 'single', required: true, text: '单选题', options: ['甲', '乙'] },
      { id: 'b', type: 'multiple', text: '多选题', options: ['丙', '丁', '戊'] },
      { id: 'c', type: 'text', text: '文字题' },
    ],
  };

  async function openSurvey(submit, data = survey) {
    const posts = [];
    const window = await open('survey.html', async (url, options) => {
      if (url === 'data/survey.json') return json(data);
      posts.push({ url, ...options });
      return submit();
    });
    const form = window.document.querySelector('form');
    return { document: window.document, form, posts };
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
      answers: { 单选题: '乙', 多选题: '丙、戊', 文字题: '留言' },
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
