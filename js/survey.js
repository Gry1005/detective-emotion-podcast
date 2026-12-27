// 题目和接收地址都在 data/surveys.json 中，换调查时不需要改这个文件。
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const definitions = new WeakMap(); // 输入框 -> 它在 surveys.json 中的定义
let errorCount = 0;

// 文字输入框和它的错误提示。type 为 text 时是多行。
function textControl(field) {
  const limit = field.max || (field.type === 'text' ? 1000 : 100);
  const props = { name: field.id, maxLength: limit, autocomplete: 'off' };
  const control = field.type === 'text'
    ? el('textarea', { ...props, rows: 4 })
    : el('input', { ...props, type: 'text' });
  definitions.set(control, field);
  if (field.required) control.setAttribute('aria-required', 'true');
  return [control, errorSlot(control)];
}

function errorSlot(control) {
  const slot = el('span', { className: 'error', id: `error-${errorCount += 1}` });
  control.setAttribute('aria-describedby', slot.id);
  return slot;
}

function showError(control, message) {
  document.getElementById(control.getAttribute('aria-describedby')).textContent = message;
  if (message) control.setAttribute('aria-invalid', 'true');
  else control.removeAttribute('aria-invalid');
}

// 有问题时返回提示文字，没有问题时返回空字符串。
function checkText(value, field) {
  const text = value.trim();
  if (!text) return field.required ? `请填写${field.text}` : '';
  if (field.required && !/[\p{L}\p{N}]/u.test(text)) return `${field.text}不能只有符号或表情`;
  if (field.min && [...text].length < field.min) return `${field.text}至少写 ${field.min} 个字`;
  if (field.max && text.length > field.max) return `${field.text}最多 ${field.max} 个字`;
  if (/(^|\D)1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/.test(text) || /[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) {
    return '请不要填写手机号或邮箱';
  }
  return '';
}

// 比较剧本名时忽略空格、书名号和大小写。
function scriptKey(name) {
  return name.replace(/[\s《》]/g, '').toLowerCase();
}

// 检查每行写一个本的输入框。seen 是前面各题已经写过的本。
function checkLines(value, field, seen) {
  for (const line of value.split('\n').map((text) => text.trim()).filter(Boolean)) {
    if (!/[\p{L}\p{N}]/u.test(line)) return `“${line}”不像剧本名`;
    if (line.length > field.lineMax) return `请每行只写一个本，每行最多 ${field.lineMax} 个字`;
    const key = scriptKey(line);
    if (seen.has(key)) return `“${line}”已经写过了`;
    seen.add(key);
  }
  return '';
}

// 选填题组里整组留空的不检查；只要写了一栏，就按正常规则检查。
function isBlankOptional(control) {
  const item = control.closest('.group-item[data-optional]');
  return Boolean(item) && [...item.querySelectorAll('input, textarea')].every((c) => !c.value.trim());
}

// 检查整张表单，在每一处问题旁显示提示，返回有问题的输入框。
function validate(form, questions) {
  const invalid = [];
  const report = (control, message) => {
    showError(control, message);
    if (message) invalid.push(control);
  };
  for (const control of form.querySelectorAll('input[type="text"], textarea')) {
    report(control, isBlankOptional(control) ? '' : checkText(control.value, definitions.get(control)));
  }
  const seen = new Set(); // 同一份答卷的各个题组之间也不能重复
  for (const q of questions) {
    if (q.type === 'single' && q.required) {
      const options = [...form.querySelectorAll(`[name="${q.id}"]`)];
      report(options[0], options.some((option) => option.checked) ? '' : '请选择一项');
    }
    if (q.lineMax) {
      const control = form.querySelector(`[name="${q.id}"]`);
      if (!invalid.includes(control)) report(control, checkLines(control.value, q, seen));
    }
    if (q.uniqueBy) {
      for (const control of form.querySelectorAll(`[name="${q.uniqueBy}"]`)) {
        const key = scriptKey(control.value);
        if (key && seen.has(key) && !invalid.includes(control)) {
          report(control, `这个${definitions.get(control).text}已经写过了`);
        }
        seen.add(key);
      }
    }
  }
  return invalid.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
}

function hint(field) {
  if (field.min) return `${field.text}（${field.min} 到 ${field.max} 字）`;
  if (!field.required) return `${field.text}（选填）`;
  return field.text;
}

// 可重复填写的一组栏目，例如"剧本名 + 角色 + 理由"，最多 q.max 组。
function renderGroup(q, bars) {
  const items = el('div');
  const add = el('button', { type: 'button', className: 'secondary add', textContent: q.addText || `再加一${q.itemName}` });

  function refresh() {
    [...items.children].forEach((item, i) => {
      item.querySelector('legend').textContent = `第 ${i + 1} ${q.itemName}`;
      item.querySelector('.remove').hidden = items.children.length === 1;
    });
    add.hidden = items.children.length >= q.max;
    if (bars) [...bars.children].forEach((bar, i) => bar.classList.toggle('shut', i < items.children.length));
  }

  function addItem() {
    if (items.children.length >= q.max) return null;
    const remove = el('button', { type: 'button', className: 'secondary remove', textContent: '删除' });
    const item = el('fieldset', { className: 'question group-item' },
      el('legend', { className: 'question-text' }),
      ...q.fields.map((field) => el('label', { className: 'field' },
        el('span', { className: 'label', textContent: hint(field) }), ...textControl(field))),
      remove);
    if (q.optional) {
      item.dataset.optional = '';
      item.querySelectorAll('[aria-required]').forEach((control) => control.removeAttribute('aria-required'));
    }
    remove.addEventListener('click', () => {
      item.remove();
      refresh();
      add.focus();
    });
    items.append(item);
    refresh();
    return item;
  }

  add.addEventListener('click', () => {
    const item = addItem();
    if (item) item.querySelector('input, textarea').focus();
  });
  // 每填一组，页首就多一根柱子：坐牢调查是栏杆，排名调查是领奖台。
  if (bars) bars.replaceChildren(...Array.from({ length: q.max }, () => el('i')));
  addItem();
  return el('section', { className: 'group' },
    ...(q.title ? [el('h2', { textContent: q.title })] : []),
    ...(q.note ? [el('p', { className: 'note', textContent: q.note })] : []),
    items, add);
}

// 返回 { 列名: 答案 }。没填的组也会列出，这样表格的列始终齐全、顺序固定。
function collectAnswers(survey, data) {
  const answers = {};
  for (const q of survey.questions) {
    if (q.type !== 'group') {
      answers[q.column || q.text] = data.getAll(q.id).map((value) => value.trim()).join('、');
      continue;
    }
    // 设了 column 的题组合并成一列，每行一组，节省表格的列。
    if (q.column) {
      const values = q.fields.map((field) => data.getAll(field.id).map((value) => value.trim().replace(/\s+/g, ' ')));
      answers[q.column] = values[0].map((_, i) => values.map((list) => list[i]).filter(Boolean).join('：'))
        .filter(Boolean).join('\n');
      continue;
    }
    for (let i = 0; i < q.max; i += 1) {
      for (const field of q.fields) {
        answers[`${survey.columnPrefix || ''}${field.column || field.text} ${i + 1}`] = (data.getAll(field.id)[i] || '').trim();
      }
    }
  }
  answers.调查 = survey.title.replace(/\u200b/g, '');
  return answers;
}

function renderQuestion(q, bars) {
  if (q.type === 'group') return renderGroup(q, bars);
  if (q.type === 'text' || q.type === 'short') {
    const note = (q.note || '') + (q.required ? '' : '（选填）');
    return el('label', { className: 'question single-field' },
      el('span', { className: 'question-text', textContent: q.min ? hint(q) : q.text }),
      el('span', { className: 'field' },
        ...(note ? [el('span', { className: 'note', textContent: note })] : []), ...textControl(q)));
  }
  const options = q.options.map((option) => el('input', {
    type: q.type === 'multiple' ? 'checkbox' : 'radio',
    name: q.id,
    value: option,
  }));
  return el('fieldset', { className: 'question' },
    el('legend', { className: 'question-text', textContent: q.text + (q.required ? '（必答）' : '') }),
    ...options.map((input) => el('label', { className: 'option' }, input, input.value)),
    errorSlot(options[0]));
}

async function send(endpoint, body) {
  // Apps Script 不支持跨域预检请求，所以用 text/plain 发送 JSON。
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const result = await res.json();
  if (!result.ok) throw new Error(result.error);
}

// 核对暗号时忽略空格、标点和大小写。
function plainPass(text) {
  return text.replace(/[\p{P}\p{S}\s]/gu, '').toLowerCase();
}

async function hashPass(id, text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${id}:${plainPass(text)}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// 一格一个字的暗号输入框。真正的输入框只有一个，透明地盖在格子上，
// 这样中文输入法、粘贴和手机键盘都能正常使用。
function passInput(length) {
  const cells = Array.from({ length }, () => el('span', { className: 'char' }));
  const row = el('span', { className: 'chars' }, ...cells);
  row.setAttribute('aria-hidden', 'true');
  const input = el('input', { type: 'text', name: 'pass', autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', `暗号，一共 ${length} 个字`);
  let done = []; // 已经确定的字
  let typing = ''; // 输入法里还没选定的拼音

  function show() {
    cells.forEach((cell, i) => {
      const current = i === done.length;
      cell.textContent = done[i] || (current ? typing : '');
      cell.classList.toggle('filled', i < done.length);
      cell.classList.toggle('typing', current && typing !== '');
      cell.classList.toggle('current', i === Math.min(done.length, length - 1));
    });
  }

  function accept() {
    typing = '';
    done = [...plainPass(input.value)].slice(0, length);
    if (input.value !== done.join('')) input.value = done.join('');
    show();
  }

  input.addEventListener('compositionupdate', (event) => {
    typing = event.data;
    show();
  });
  // 有些浏览器在 compositionend 之后才写入文字，所以稍等一下再读取。
  input.addEventListener('compositionend', () => setTimeout(accept));
  input.addEventListener('input', (event) => {
    if (!event.isComposing) accept();
  });
  // 光标始终在最后，和格子的顺序一致。
  const toEnd = () => input.setSelectionRange(input.value.length, input.value.length);
  input.addEventListener('click', toEnd);
  input.addEventListener('focus', toEnd);
  show();
  return [input, el('span', { className: 'pass' }, row, input)];
}

// 需要暗号的调查先显示这一步。网页里只有暗号的摘要，没有原文。
// 这只能挡住普通访客，懂技术的人可以绕过，所以不要用它保护机密内容。
function renderGate(main, survey, onPass) {
  if (!survey.passHash) {
    main.append(el('p', { className: 'notice', textContent: '这个调查还没有开放。' }));
    return;
  }
  const [control, box] = passInput(survey.passLength);
  const slot = errorSlot(control);
  const gate = el('form', { className: 'gate', noValidate: true },
    el('label', { className: 'question single-field' },
      el('span', { className: 'question-text', textContent: '暗号' }),
      el('span', { className: 'field' },
        ...(survey.passHint ? [el('span', { className: 'pass-hint', textContent: `提示：${survey.passHint}` })] : []),
        el('span', { className: 'note', textContent: `一共 ${survey.passLength} 个字，不用写标点。` }), box, slot)),
    el('div', { className: 'actions' }, el('button', { type: 'submit', textContent: '进入调查' })));
  control.addEventListener('input', () => showError(control, ''));
  gate.addEventListener('submit', async (event) => {
    event.preventDefault();
    let message = '';
    const count = [...plainPass(control.value)].length;
    if (!count) {
      message = '请填写暗号';
    } else if (count < survey.passLength) {
      message = `还差 ${survey.passLength - count} 个字`;
    } else {
      try {
        if (await hashPass(survey.id, control.value) !== survey.passHash) message = '暗号不对，请检查后再试';
      } catch (err) {
        console.error(err);
        message = '无法核对暗号，请换一个浏览器再试';
      }
    }
    if (!gate.isConnected) return; // 连按两次时，第一次已经进入
    if (message) {
      showError(control, message);
      control.focus();
      return;
    }
    gate.remove();
    onPass(plainPass(control.value));
    main.querySelector('form input').focus();
  });
  main.append(gate);
}

function renderSurvey(main, survey, endpoint, bars, pass) {
  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const button = el('button', { type: 'submit', textContent: '提交' });
  // 真人看不到这个字段；被填写时，接收端会当作机器人忽略。
  const trap = el('input', { name: 'website', tabIndex: -1, autocomplete: 'off', hidden: true });
  const firstGroup = survey.questions.find((q) => q.type === 'group');
  const form = el('form', { noValidate: true }, 
    // 页首的柱子只跟随第一个题组。
    ...survey.questions.map((q) => renderQuestion(q, q === firstGroup ? bars : null)), trap,
    ...(survey.closing ? [el('p', { className: 'closing', textContent: survey.closing })] : []),
    el('div', { className: 'actions' }, button), status);
  main.append(form);

  if (!endpoint) {
    button.disabled = true;
    status.textContent = '调查尚未开放提交。';
    return;
  }

  // 修改后先清除旧提示，离开输入框时再检查已填的内容。
  form.addEventListener('input', ({ target }) => {
    const first = target.type === 'radio' ? form.querySelector(`[name="${target.name}"]`) : target;
    if (first.hasAttribute('aria-describedby')) showError(first, '');
  });
  form.addEventListener('focusout', ({ target }) => {
    const field = definitions.get(target);
    if (field && target.value.trim()) showError(target, checkText(target.value, field));
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const invalid = validate(form, survey.questions);
    if (invalid.length) {
      status.textContent = `有 ${invalid.length} 处需要修改，请看红色提示。`;
      invalid[0].focus();
      return;
    }
    const data = new FormData(form);
    const answers = collectAnswers(survey, data);
    // 绕过暗号页的人不知道原文，计票时可以按这一列找出假票。
    if (pass) answers.暗号 = pass;
    button.disabled = true;
    status.textContent = '正在提交…';
    try {
      await send(endpoint, { answers, website: data.get('website') });
      const thanks = el('p', { className: 'thanks', tabIndex: -1, textContent: '已收到，谢谢你的回答！' });
      form.replaceWith(thanks);
      thanks.focus();
    } catch (err) {
      console.error(err);
      button.disabled = false;
      status.textContent = '提交失败，你的回答还在，请稍后再试。';
    }
  });
}

async function init() {
  const main = document.getElementById('survey');
  let endpoint;
  let survey;
  try {
    const res = await fetch('data/surveys.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    endpoint = data.endpoint;
    // 不带 id 的旧链接打开第一个调查。
    const id = new URLSearchParams(location.search).get('id');
    survey = id === null ? data.surveys[0] : data.surveys.find((item) => item.id === id);
  } catch (err) {
    console.error(err);
    main.append(el('p', { className: 'notice', textContent: '调查加载失败，请刷新页面重试。' }));
    return;
  }

  if (!survey) {
    main.append(el('p', { className: 'notice' }, '没有找到这个调查。',
      el('a', { href: './#surveys', textContent: '查看全部调查' })));
    return;
  }
  document.body.dataset.theme = survey.theme;

  document.title = `${survey.title} | 天马杂谈`;
  const bars = el('div', { className: survey.motif });
  bars.setAttribute('aria-hidden', 'true');
  main.append(
    el('header', { className: 'survey-head' },
      el('div', {}, el('h1', { textContent: survey.title }),
        ...(survey.subtitle ? [el('p', { className: 'subtitle', textContent: survey.subtitle })] : []),
        el('p', { textContent: survey.intro })), bars));

  if (survey.passHash !== undefined) {
    renderGate(main, survey, (pass) => renderSurvey(main, survey, endpoint, bars, pass));
  } else {
    renderSurvey(main, survey, endpoint, bars);
  }
}

init();
