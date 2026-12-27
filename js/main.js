// 节目内容都在 data/episodes.json 中，更新节目时不需要改这个文件。
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function renderList(list, episodes) {
  if (!episodes.length) {
    list.replaceWith(el('p', { textContent: '第一期节目正在准备中。' }));
    return;
  }
  for (const ep of [...episodes].sort((a, b) => b.date.localeCompare(a.date))) {
    list.append(el('li', {},
      el('a', { href: `episode.html?id=${encodeURIComponent(ep.id)}` },
        el('span', { className: 'number', textContent: ep.id }),
        el('span', { className: 'body' },
          el('strong', { textContent: ep.title }),
          el('span', { textContent: ep.summary })),
        el('time', { dateTime: ep.date, textContent: ep.date }))));
  }
}

function renderEpisode(main, episodes, show) {
  const id = new URLSearchParams(location.search).get('id');
  const ep = episodes.find((item) => item.id === id);
  if (!ep) {
    main.append(el('div', { className: 'episode-body' },
      el('h1', { textContent: '没有找到这期节目' }),
      el('p', { textContent: '链接可能有误，请从全部节目中选择。' })));
    return;
  }
  document.title = `${ep.title} | ${show.title}`;
  main.append(
    el('header', { className: 'episode-head' },
      el('img', { src: ep.cover || 'images/cover.svg', alt: '', width: 400, height: 400 }),
      el('div', {},
        el('time', { dateTime: ep.date, textContent: `第 ${ep.id} 期，${ep.date}` }),
        el('h1', { textContent: ep.title }),
        el('p', { textContent: ep.summary }))),
    el('div', { className: 'episode-body' },
      ep.audio
        ? el('audio', { controls: true, preload: 'metadata', src: ep.audio })
        : el('p', { className: 'notice', textContent: '本期音频尚未上线。' }),
      ...(ep.notes || []).map((text) => el('p', { textContent: text }))));
}

// 首页的调查入口显示当前调查的标题；读取失败时保留网页里原有的文字。
async function showSurveyTitle() {
  const target = document.getElementById('survey-title');
  if (!target) return;
  try {
    const res = await fetch('data/survey.json');
    const { title } = await res.json();
    if (title) target.textContent = title;
  } catch (err) {
    console.error(err);
  }
}

async function init() {
  const list = document.getElementById('episodes');
  const main = document.getElementById('episode');
  try {
    const res = await fetch('data/episodes.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { show, episodes } = await res.json();
    document.getElementById('show-footer').textContent = show.footer;
    if (list) {
      document.title = show.title;
      document.getElementById('show-title').textContent = show.title;
      document.getElementById('show-intro').textContent = show.intro;
      renderList(list, episodes);
    } else {
      renderEpisode(main, episodes, show);
    }
  } catch (err) {
    console.error(err);
    (main || list.parentElement).append(
      el('p', { className: 'notice', textContent: '节目信息加载失败，请刷新页面重试。' }));
  }
}

init();
showSurveyTitle();
