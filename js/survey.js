// 题目和接收地址都在 data/survey.json 中，换调查时不需要改这个文件。
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function renderQuestion(q) {
  if (q.type === 'text') {
    return el('label', { className: 'question' },
      el('span', { className: 'question-text', textContent: q.text }),
      el('textarea', { name: q.id, rows: 4, maxLength: 1000, required: Boolean(q.required) }));
  }
  const multiple = q.type === 'multiple';
  return el('fieldset', { className: 'question' },
    el('legend', { className: 'question-text', textContent: q.text + (q.required ? '（必答）' : '') }),
    ...q.options.map((option) => el('label', { className: 'option' },
      el('input', {
        type: multiple ? 'checkbox' : 'radio',
        name: q.id,
        value: option,
        required: !multiple && Boolean(q.required),
      }), option)));
}

async function init() {
  const main = document.getElementById('survey');
  let survey;
  try {
    const res = await fetch('data/survey.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    survey = await res.json();
  } catch (err) {
    console.error(err);
    main.append(el('p', { className: 'notice', textContent: '调查加载失败，请刷新页面重试。' }));
    return;
  }

  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const button = el('button', { type: 'submit', textContent: '提交' });
  // 真人看不到这个字段；被填写时，接收端会当作机器人忽略。
  const trap = el('input', { name: 'website', tabIndex: -1, autocomplete: 'off', hidden: true });
  const form = el('form', {}, ...survey.questions.map(renderQuestion), trap, button, status);
  main.append(el('h1', { textContent: survey.title }), el('p', { textContent: survey.intro }), form);

  if (!survey.endpoint) {
    button.disabled = true;
    status.textContent = '调查尚未开放提交。';
    return;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const answers = {};
    for (const q of survey.questions) answers[q.text] = data.getAll(q.id).join('、');
    button.disabled = true;
    status.textContent = '正在提交…';
    try {
      // Apps Script 不支持跨域预检请求，所以用 text/plain 发送 JSON。
      const res = await fetch(survey.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ answers, website: data.get('website') }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const result = await res.json();
      if (!result.ok) throw new Error(result.error);
      form.replaceWith(el('p', { className: 'notice', textContent: '已收到，谢谢你的回答！' }));
    } catch (err) {
      console.error(err);
      button.disabled = false;
      status.textContent = '提交失败，你的回答还在，请稍后再试。';
    }
  });
}

init();
