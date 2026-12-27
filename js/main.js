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
  for (const ep of [...episodes].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))) {
    list.append(el('li', {},
      el('a', { href: `episode.html?id=${encodeURIComponent(ep.id)}` },
        el('span', { className: 'number', textContent: ep.id }),
        el('span', { className: 'body' },
          el('strong', { textContent: ep.title }),
          el('span', { textContent: ep.summary })),
        el('time', { dateTime: ep.date, textContent: ep.date }))));
  }
}

// 一期可以有 B 站视频、音频，或两者都有。
function renderMedia(ep) {
  const media = [];
  if (ep.video) {
    const id = encodeURIComponent(ep.video);
    media.push(
      el('iframe', { className: 'video', title: `${ep.title}（视频）`, allowFullscreen: true,
        src: `https://player.bilibili.com/player.html?bvid=${id}&autoplay=0` }),
      el('p', {}, el('a', { href: `https://www.bilibili.com/video/${id}/`, textContent: '在 B 站观看' })));
  }
  if (ep.audio) media.push(el('audio', { controls: true, preload: 'metadata', src: ep.audio }));
  return media.length ? media : [el('p', { className: 'notice', textContent: '本期音频尚未上线。' })];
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
      ...renderMedia(ep),
      ...(ep.notes || []).map((text) => el('p', { textContent: text }))));
}

// 首页的调查入口；读取失败时保留网页里原有的链接。
async function showSurveys() {
  const box = document.getElementById('surveys');
  if (!box) return;
  try {
    const res = await fetch('data/surveys.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { surveys } = await res.json();
    box.replaceChildren(...surveys.map((survey) => {
      const link = el('a', { className: 'callout', href: `survey.html?id=${encodeURIComponent(survey.id)}` },
        el('strong', { textContent: survey.title }),
        el('span', { className: 'subtitle', textContent: survey.subtitle || '听众调查' }),
        el('span', { className: 'go', textContent: survey.passHash !== undefined ? '凭暗号投票' : '说说你的' }));
      link.dataset.theme = survey.theme;
      return link;
    }));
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
showSurveys();
