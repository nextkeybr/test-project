'use strict';
const $ = (s) => document.querySelector(s);
const S = { agents: {}, order: [], chat: [], files: [], logs: {}, selected: null, lead: null };
const STATUS = { working: '일하는 중', idle: '쉬는 중', waiting: '차례 대기', off: '퇴근' };
const IDLE_LINES = ['커피 맛있다~', '오늘도 화이팅!', '쉬는 중~', '다음 업무 기다리는 중', '하암~', '간식 먹고 싶다', '잠깐 스트레칭!'];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const time = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
const fullName = (a) => `${a.name} ${a.nickname || ''}`.trim();

function avatar(a, work) {
  const img = work && a.workImage ? a.workImage : a.image;
  return img ? `<img src="${esc(img)}" alt="">` : charSVG(a.character || {});
}

async function api(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Office': '1' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (j.error) toast(j.error);
  return j;
}

// ---------- 사무실 장면 ----------
const els = {};
// 직원 수에 맞춰 책상·라운지 자리를 자동 배치 (3열, 줄이 늘면 조금씩 작게)
const REST_SPOTS = [[18.3, 34], [9, 60], [18, 60], [27, 60], [8, 95], [28, 95], [18, 80], [31, 36], [5, 36], [13, 80], [24, 80], [18, 95]];
let LAYOUT = {};
function computeLayout() {
  const n = S.order.length, cols = n <= 6 ? 3 : 4, rows = Math.max(2, Math.ceil(n / cols));
  const scale = cols === 3 ? (rows <= 2 ? 1 : rows === 3 ? 0.8 : 0.66) : (rows <= 2 ? 0.8 : rows === 3 ? 0.7 : 0.58);
  const ys = rows <= 2 ? [50, 86] : Array.from({ length: rows }, (_, i) => 38 + i * (48 / (rows - 1)));
  const xs = cols === 3 ? [47.5, 68.5, 89.5] : [42, 58, 74, 90];
  LAYOUT = { scale };
  S.order.forEach((id, i) => {
    const r = REST_SPOTS[i % REST_SPOTS.length];
    LAYOUT[id] = { desk: { x: xs[i % cols], y: ys[Math.floor(i / cols)] }, rest: { x: r[0], y: r[1] } };
  });
  document.documentElement.style.setProperty('--sc', scale);
  // 직원 목록 높이: 3명씩 한 줄, 3줄까지는 스크롤 없이 다 보이게
  const listCols = n > 9 ? 4 : 3;
  document.documentElement.style.setProperty('--staffCols', listCols);
  const listRows = Math.min(3, Math.ceil(n / listCols));
  document.documentElement.style.setProperty('--staffH', `${50 + listRows * 52 + 10}px`);
}
function setBackground(bg) {
  S.background = bg || null;
  $('#bg').innerHTML = bg ? `<img src="${esc(bg)}" alt="">` : officeRoom();
}
function buildScene(bg) {
  const layer = $('#layer');
  setBackground(bg);
  $('#furniture').innerHTML = officeFurniture();
  computeLayout();
  for (const id of S.order) {
    const a = { ...S.agents[id], ...LAYOUT[id] };
    const chair = document.createElement('div');
    chair.className = 'chair';
    chair.innerHTML = chairSVG();
    const desk = document.createElement('div');
    desk.className = 'desk';
    desk.innerHTML = deskSVG();
    const tag = document.createElement('div');
    tag.className = 'tag';
    const ch = document.createElement('div');
    ch.className = 'char';
    ch.innerHTML = `<div class="bubble"></div><div class="ch-img"></div><div class="prop">${esc(a.prop || '')}</div>`;
    for (const el of [chair, desk, tag, ch]) {
      el.dataset.id = id;
      el.addEventListener('click', () => select(id));
      layer.appendChild(el);
    }
    place(chair, a.desk.x + 3.5 * LAYOUT.scale, a.desk.y - 3.5 * LAYOUT.scale);
    place(desk, a.desk.x, a.desk.y);
    place(tag, a.desk.x, a.desk.y + 6.7 * LAYOUT.scale);
    chair.style.zIndex = Math.round(a.desk.y * 10) - 100;
    desk.style.zIndex = Math.round(a.desk.y * 10) + 40;
    tag.style.zIndex = Math.round(a.desk.y * 10) + 41; // 앞줄 캐릭터의 말풍선보다는 아래
    els[id] = { chair, desk, tag, ch, imgKey: '' };
    updateScene(id, true);
  }
}
function place(el, x, y) { el.style.left = x + '%'; el.style.top = y + '%'; }

function updateScene(id, instant) {
  const e = els[id];
  if (!e || !S.agents[id]) return;
  const a = { ...S.agents[id], ...LAYOUT[id] };
  const atDesk = a.status === 'working';
  const pos = atDesk ? { x: a.desk.x + 3.5 * LAYOUT.scale, y: a.desk.y + 2.5 * LAYOUT.scale } : a.rest;
  e.ch.style.zIndex = Math.round(pos.y * 10); // 아래쪽(앞쪽)에 있는 캐릭터가 위로 보이게
  if (instant) e.ch.style.transition = 'none';
  const moved = e.ch.style.left && (e.ch.style.left !== pos.x + '%' || e.ch.style.top !== pos.y + '%');
  place(e.ch, pos.x, pos.y);
  if (instant) { void e.ch.offsetWidth; e.ch.style.transition = ''; }
  if (moved && !instant) { e.ch.classList.remove('hop'); void e.ch.offsetWidth; e.ch.classList.add('hop'); }
  e.ch.className = `char s-${a.status}${atDesk ? ' at-desk' : ''}${S.selected === id ? ' sel' : ''}${e.ch.classList.contains('hop') ? ' hop' : ''}`;
  e.desk.classList.toggle('on', atDesk);
  e.desk.classList.toggle('sel', S.selected === id);
  const key = `${a.status === 'working'}|${a.image}|${a.workImage}`;
  if (e.imgKey !== key) { e.ch.querySelector('.ch-img').innerHTML = avatar(a, a.status === 'working'); e.imgKey = key; }
  e.tag.innerHTML = `<i class="dot d-${a.status}"></i>${esc(fullName(a))}${a.queue ? ` <small>+${a.queue}</small>` : ''}`;
  const b = e.ch.querySelector('.bubble');
  let text = '';
  if (a.status === 'working') text = a.lastLine || '일하는 중...';
  else if (a.status === 'waiting') text = '차례 기다리는 중';
  b.textContent = text.replace(/^[💬🔧▶]\s*/u, '');
  b.classList.toggle('show', !!text);
}

function idleChatter() {
  const idle = S.order.filter((id) => S.agents[id].status === 'idle');
  if (!idle.length) return;
  const id = idle[Math.floor(Math.random() * idle.length)];
  const b = els[id]?.ch.querySelector('.bubble');
  if (!b || b.classList.contains('show')) return;
  b.textContent = IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)];
  b.classList.add('show');
  setTimeout(() => { if (S.agents[id].status === 'idle') b.classList.remove('show'); }, 3200);
}

// ---------- 직원 목록 ----------
function renderStaff() {
  const on = S.order.filter((id) => !S.agents[id].off).length;
  $('#attend').textContent = `출근 ${on} / ${S.order.length}`;
  $('#staffList').innerHTML = S.order.map((id) => {
    const a = S.agents[id];
    const line = a.status === 'working' ? a.lastLine : a.status === 'waiting' ? `대기 업무 ${a.queue}건` : a.role;
    return `<li title="${esc(a.engineLabel)}" class="staff-item ${S.selected === id ? 'sel' : ''} ${a.off ? 'is-off' : ''}" data-id="${id}">
      <span class="mini">${avatar(a)}</span>
      <div class="si-main">
        <div class="si-top"><b>${esc(fullName(a))}</b> <span class="pill p-${a.status}">${STATUS[a.status]}</span></div>
        <div class="si-line">${esc(line || '')}</div>
      </div></li>`;
  }).join('');
  document.querySelectorAll('.staff-item').forEach((li) => li.addEventListener('click', () => select(li.dataset.id)));
}

// ---------- 채팅 / 파일 ----------
const EXT_KIND = { image: /\.(png|jpe?g|webp|gif|svg|bmp)$/i, video: /\.(mp4|mov|webm|m4v|avi|mkv)$/i, audio: /\.(mp3|wav|m4a|aac|ogg|flac)$/i };
const ICON = { image: '🖼', video: '🎬', audio: '🎵' };
const kindOfName = (f) => Object.keys(EXT_KIND).find((k) => EXT_KIND[k].test(f)) || 'doc';
const fileUrl = (f) => `/files/${f.split('/').map(encodeURIComponent).join('/')}`;
const shortName = (f) => f.split('/').pop();
function fileChip(f) {
  const k = kindOfName(f);
  if (k === 'image' && !/\.heic$/i.test(f)) return `<a class="file thumb" href="${fileUrl(f)}" data-path="${esc(f)}" title="${esc(f)}"><img src="${fileUrl(f)}" alt="" loading="lazy"><span>${esc(shortName(f))}</span></a>`;
  return `<a class="file" href="${fileUrl(f)}" data-path="${esc(f)}" title="${esc(f)}">${ICON[k] || '📄'} ${esc(shortName(f))}</a>`;
}
function helpCard(h) {
  const btn = h.action === 'setup' ? '<button type="button" class="btn sm dark" data-act="setup">🩺 시작 준비 열기</button>'
    : h.action === 'manager' ? '<button type="button" class="btn sm dark" data-act="manager">⚙️ 직원 관리 열기</button>' : '';
  return `<div class="help-card"><b>💡 ${esc(h.title)}</b>${esc(h.fix)}${btn ? '<br>' + btn : ''}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'setup') openSetup();
  if (b.dataset.act === 'manager') openManager();
});
function chatItem(m) {
  if (m.from === 'system') return `<div class="msg sys">${esc(m.text)}</div>`;
  const me = m.from === 'me';
  const a = S.agents[m.from];
  const who = me ? `나 → ${esc(S.agents[m.to] ? S.agents[m.to].name : '')}` : esc(a ? fullName(a) : m.from);
  const av = me ? '<span class="mini me">나</span>' : `<span class="mini">${a ? avatar(a) : ''}</span>`;
  return `<div class="msg ${me ? 'mine' : ''} ${m.ok === false ? 'fail' : ''}">
    ${av}<div class="m-body"><div class="m-h"><b>${who}</b> <span class="muted">${time(m.time)}</span></div>
    <div class="m-text">${esc(m.text)}</div>${(m.files || []).map(fileChip).join('')}${m.help ? helpCard(m.help) : ''}</div></div>`;
}
function renderChat() {
  const box = $('#chatList');
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.innerHTML = S.chat.length ? S.chat.map(chatItem).join('') : '<div class="empty">아직 대화가 없어요.<br>아래 칸에 비서에게 첫 업무를 지시해 보세요!<br><small>예: 다음 주 올릴 쇼츠 아이디어 5개 기획해줘</small></div>';
  if (stick) box.scrollTop = box.scrollHeight;
}
function renderFiles() {
  $('#fileCount').textContent = S.files.length;
  const sorted = [...S.files].sort((a, b) => b.mtime - a.mtime);
  $('#fileList').innerHTML = sorted.length
    ? sorted.map((f) => `<div class="frow">${fileChip(f.path)}<span class="muted small">${new Date(f.mtime).toLocaleString('ko-KR')}</span></div>`).join('')
    : '<div class="empty">아직 결과물이 없어요.<br>직원이 만든 파일이 여기에 모입니다 (AI-Studio/shared 폴더).</div>';
}

// ---------- 하단 터미널 ----------
function select(id) {
  S.selected = id;
  nickEditing(false);
  renderStaff();
  S.order.forEach((x) => updateScene(x));
  renderConsole(true);
}
function renderConsole(scroll) {
  const a = S.agents[S.selected];
  if (!a) return;
  $('#cAvatar').innerHTML = avatar(a);
  $('#cName').textContent = fullName(a);
  $('#cStatus').className = `pill p-${a.status}`;
  $('#cStatus').textContent = STATUS[a.status] + (a.queue ? ` · 대기 ${a.queue}` : '');
  $('#cEngine').textContent = a.engineLabel;
  $('#cToggle').textContent = a.off ? '☀️ 출근' : '🌙 퇴근';
  $('#cStop').disabled = a.status !== 'working';
  $('#cInput').placeholder = `${a.name}에게 직접 지시 (파일은 끌어다 놓기)`;
  if (scroll) {
    const pre = $('#cLog');
    pre.textContent = (S.logs[a.id] || []).join('\n') || `${fullName(a)}의 작업 화면입니다. 업무를 주면 여기에 실시간으로 보여요.`;
    pre.scrollTop = pre.scrollHeight;
  }
}

// ---------- 시작 ----------
async function init() {
  const st = await (await fetch('/api/state')).json();
  S.lead = st.lead;
  S.order = st.agents.map((a) => a.id);
  st.agents.forEach((a) => { S.agents[a.id] = a; });
  S.chat = st.chat; S.files = st.files; S.logs = st.logs;
  S.selected = S.lead;
  if (st.mock) $('#mockBadge').classList.remove('hidden');
  S.ffmpeg = st.ffmpeg;
  S.engines = st.engines || [];
  S.usage = st.usage || {};
  S.projects = st.projects || [];
  S.videoTools = st.videoTools || {};
  S.appIcons = st.appIcons || [];
  setIcon(st.desktopIcon);
  S.charTypes = st.charTypes || [];
  buildScene(st.background);
  renderStaff(); renderChat(); renderFiles(); renderConsole(true); renderUsage();
  setInterval(renderUsage, 60000); // "몇 분 전" 글자 갱신
  setInterval(idleChatter, 4500);

  checkVersion();
  // 처음이거나 로그인이 풀린 AI가 있으면 시작 준비 창을 자동으로 띄움
  if (!st.mock) fetch('/api/setup').then((r) => r.json()).then((su) => {
    if (su.engines.some((e) => e.needed && (!e.installed || e.loggedIn === false))) openSetup(su);
  }).catch(() => {});
  const es = new EventSource('/api/events');
  // 서버가 다시 켜지면(업데이트 등) 화면을 자동으로 새로고침
  let lost = false;
  es.onerror = () => { lost = true; };
  es.onopen = () => { if (lost) location.reload(); };
  es.addEventListener('agent', (ev) => {
    const a = JSON.parse(ev.data);
    S.agents[a.id] = a;
    updateScene(a.id);
    renderStaff();
    if (a.id === S.selected) renderConsole(false);
    if (!$('#mgr').classList.contains('hidden') && !document.activeElement?.closest?.('#mgForm')) renderManager();
  });
  es.addEventListener('log', (ev) => {
    const { id, line } = JSON.parse(ev.data);
    (S.logs[id] = S.logs[id] || []).push(line);
    if (S.logs[id].length > 400) S.logs[id].shift();
    if (id === S.selected) {
      const pre = $('#cLog');
      const stick = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 60;
      if (pre.textContent.endsWith('보여요.')) pre.textContent = '';
      pre.textContent += (pre.textContent ? '\n' : '') + line;
      if (stick) pre.scrollTop = pre.scrollHeight;
    }
  });
  es.addEventListener('chat', (ev) => { S.chat.push(JSON.parse(ev.data)); renderChat(); });
  es.addEventListener('files', (ev) => { S.files = JSON.parse(ev.data); renderFiles(); });
  es.addEventListener('roster', () => location.reload());
  es.addEventListener('project', (ev) => onProject(JSON.parse(ev.data)));
  es.addEventListener('project-removed', (ev) => { S.projects = S.projects.filter((x) => x.id !== JSON.parse(ev.data).id); renderBoard(); });
  es.addEventListener('notify', (ev) => onNotify(JSON.parse(ev.data)));
  es.addEventListener('usage', (ev) => { S.usage = JSON.parse(ev.data); renderUsage(); });
  es.addEventListener('desktop-icon', (ev) => setIcon(JSON.parse(ev.data).name));
  es.addEventListener('setup-log', (ev) => {
    const pre = $('#suLog');
    pre.textContent += (pre.textContent ? '\n' : '') + JSON.parse(ev.data).line;
    pre.scrollTop = pre.scrollHeight;
  });
  es.addEventListener('setup-url', (ev) => {
    const { url } = JSON.parse(ev.data);
    try { if (/^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname)) return; } catch { return; }
    if ($('#suUrls').querySelector('a')) return; // 첫 로그인 주소 하나만
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = '👉 로그인 페이지가 안 열렸다면 여기를 누르세요';
    $('#suUrls').appendChild(a);
  });
  es.addEventListener('background', (ev) => { setBackground(JSON.parse(ev.data).url); });
}

// ---------- 보내기 + 이어서 하기 (지난 결과물 고르기) ----------
const ATT = { chat: [], c: [] };
const CONTINUE_RE = /이어서|이어가|이어 가|이어하|계속 이어|어제\s*(작업|한|만든|하던)|지난번|저번에?\s*(작업|한|만든)/;
const FORM = {
  chat: { input: '#chatInput', chips: '#chatAtt', to: () => S.lead },
  c: { input: '#cInput', chips: '#cAtt', to: () => S.selected },
};
function dayLabel(t) {
  const d = new Date(t), now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  if (diff < 7) return `${diff}일 전`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
function renderAtt(k) {
  const box = $(FORM[k].chips);
  box.classList.toggle('hidden', !ATT[k].length);
  box.innerHTML = ATT[k].map((f, i) => `<span class="att"><span>${ICON[kindOfName(f)] || '📄'} ${esc(shortName(f))}</span><button type="button" data-i="${i}" title="빼기">×</button></span>`).join('');
  box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { ATT[k].splice(+b.dataset.i, 1); renderAtt(k); }));
}
async function submitFrom(k) {
  const input = $(FORM[k].input);
  const t = input.value.trim();
  const to = FORM[k].to();
  if (!t || !to) return;
  const send = async () => {
    input.value = '';
    const attachments = ATT[k];
    ATT[k] = [];
    renderAtt(k);
    await api('/api/message', { text: t, to, attachments });
  };
  if (!ATT[k].length && CONTINUE_RE.test(t) && S.files.length) {
    return openPicker(k, send, '어떤 작업을 이어갈까요? 고르고 "선택 완료"를 누르면 바로 보냅니다.');
  }
  send();
}
$('#chatForm').addEventListener('submit', (e) => { e.preventDefault(); submitFrom('chat'); });
$('#cForm').addEventListener('submit', (e) => { e.preventDefault(); submitFrom('c'); });

let PK = null;
function groupFiles() {
  const groups = new Map();
  for (const f of S.files) {
    const key = f.jobId || `etc-${dayLabel(f.mtime)}`;
    if (!groups.has(key)) groups.set(key, { title: f.request || '기타 파일', time: 0, by: new Set(), files: [] });
    const g = groups.get(key);
    g.files.push(f);
    g.time = Math.max(g.time, f.time || f.mtime);
    if (f.by && S.agents[f.by]) g.by.add(S.agents[f.by].name);
    if (f.by === 'me') g.by.add('나');
  }
  return [...groups.values()].sort((a, b) => b.time - a.time);
}
function openPicker(k, sendAfter, note) {
  PK_LAST = k;
  PK = { k, sendAfter, groups: groupFiles() };
  const chosen = new Set(ATT[k]);
  $('#pkNote').textContent = note || '지난 작업 결과물을 골라 주세요. 여러 개를 고를 수 있어요.';
  $('#pkSkip').classList.toggle('hidden', !sendAfter);
  $('#pkList').innerHTML = (PK.groups.length ? '' : '<div class="empty">아직 결과물이 없어요.<br>아래 "내 컴퓨터에서 올리기"로 파일을 올려 보세요.</div>') + PK.groups.map((g, gi) => `
    <div class="pk-group">
      <label class="pk-gh"><input type="checkbox" class="gcb" data-g="${gi}">
        <div><b>${g.title === '기타 파일' ? '기타 파일' : '“' + esc(g.title) + '”'}</b>
        <small>${dayLabel(g.time)} · ${[...g.by].map(esc).join(', ') || '직원'} · 파일 ${g.files.length}개</small></div></label>
      <div class="pk-files">${g.files.sort((a, b) => a.path.localeCompare(b.path)).map((f) => `
        <label><input type="checkbox" class="fcb" data-g="${gi}" value="${esc(f.path)}" ${chosen.has(f.path) ? 'checked' : ''}>
        <span>${ICON[kindOfName(f.path)] || '📄'} ${esc(f.path.startsWith('uploads/') ? shortName(f.path) : f.path)}</span><small>${f.by === 'me' ? '나' : f.by && S.agents[f.by] ? esc(S.agents[f.by].name) : ''}</small></label>`).join('')}
      </div>
    </div>`).join('');
  const sync = () => {
    PK.groups.forEach((g, gi) => {
      const boxes = [...document.querySelectorAll(`.fcb[data-g="${gi}"]`)];
      const n = boxes.filter((b) => b.checked).length;
      const gcb = document.querySelector(`.gcb[data-g="${gi}"]`);
      gcb.checked = n === boxes.length;
      gcb.indeterminate = n > 0 && n < boxes.length;
    });
    const total = document.querySelectorAll('.fcb:checked').length;
    $('#pkOk').textContent = total ? `선택 완료 (${total}개)${PK.sendAfter ? ' · 보내기' : ''}` : '선택 완료';
  };
  document.querySelectorAll('.gcb').forEach((g) => g.addEventListener('change', () => {
    document.querySelectorAll(`.fcb[data-g="${g.dataset.g}"]`).forEach((b) => { b.checked = g.checked; });
    sync();
  }));
  document.querySelectorAll('.fcb').forEach((b) => b.addEventListener('change', sync));
  sync();
  $('#picker').classList.remove('hidden');
}
function closePicker() { $('#picker').classList.add('hidden'); PK = null; }
document.querySelectorAll('.clip').forEach((b) => b.addEventListener('click', () => openPicker(b.dataset.for)));
$('#pkUpload').addEventListener('click', () => $('#upPick').click());
$('#upPick').addEventListener('change', (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length || !PK) return;
  const { k, sendAfter } = PK;
  // 이미 체크한 결과물도 같이 붙임
  const checked = [...document.querySelectorAll('.fcb:checked')].map((b) => b.value);
  ATT[k] = [...new Set([...ATT[k], ...checked])];
  renderAtt(k);
  closePicker();
  uploadFiles(k, files).then(() => { if (sendAfter) sendAfter(); });
});
$('#pkClose').addEventListener('click', closePicker);
$('#picker').addEventListener('click', (e) => { if (e.target.id === 'picker') closePicker(); });
$('#pkOk').addEventListener('click', () => {
  if (!PK) return;
  const { k, sendAfter } = PK;
  ATT[k] = [...document.querySelectorAll('.fcb:checked')].map((b) => b.value);
  renderAtt(k);
  closePicker();
  if (sendAfter) sendAfter();
});
$('#pkSkip').addEventListener('click', () => {
  if (!PK) return;
  const { sendAfter } = PK;
  closePicker();
  if (sendAfter) sendAfter();
});

$('#cToggle').addEventListener('click', () => S.selected && api(`/api/agent/${S.selected}/toggle`));
$('#cStop').addEventListener('click', () => S.selected && api(`/api/agent/${S.selected}/stop`));
$('#allOn').addEventListener('click', () => api('/api/all', { off: false }));
$('#allOff').addEventListener('click', () => api('/api/all', { off: true }));
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === b));
  $('#chatList').classList.toggle('hidden', b.dataset.tab !== 'chat');
  $('#fileList').classList.toggle('hidden', b.dataset.tab !== 'files');
}));

// ---------- 캐릭터 이미지 바꾸기 ----------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
}
async function uploadImage(id, file, work) {
  if (!file || !/^image\/(png|webp|gif|jpeg)$/.test(file.type)) return toast('png, jpg, webp, gif 이미지만 넣을 수 있어요');
  const r = await fetch(`/api/agent/${id}/image${work ? '?work=1' : ''}`, { method: 'POST', headers: { 'Content-Type': file.type, 'X-Office': '1' }, body: file });
  const j = await r.json();
  if (j.error) return toast(j.error);
  if (els[id]) els[id].imgKey = '';
  toast(`${S.agents[id].name}${work ? ' (일할 때)' : ''} 캐릭터를 바꿨어요 ✨`);
}
let pickTarget = null;
$('#imgPick').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (f && pickTarget) uploadImage(pickTarget.id, f, pickTarget.work);
  e.target.value = '';
});
function closeMenu() { document.querySelector('.img-menu')?.remove(); }
$('#cImg').addEventListener('click', (e) => {
  e.stopPropagation();
  closeMenu();
  const id = S.selected;
  if (!id) return;
  const a = S.agents[id];
  const m = document.createElement('div');
  m.className = 'img-menu';
  const items = [
    ['기본 모습 이미지 고르기', () => { pickTarget = { id, work: false }; $('#imgPick').click(); }],
    ['일할 때 모습 이미지 고르기 (선택)', () => { pickTarget = { id, work: true }; $('#imgPick').click(); }],
  ];
  if (a.image || a.workImage) items.push(['원래 캐릭터로 되돌리기', async () => {
    await fetch(`/api/agent/${id}/image`, { method: 'DELETE', headers: { 'X-Office': '1' } });
    await fetch(`/api/agent/${id}/image?work=1`, { method: 'DELETE', headers: { 'X-Office': '1' } });
    if (els[id]) els[id].imgKey = '';
    toast('원래 캐릭터로 되돌렸어요');
  }]);
  for (const [label, fn] of items) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { closeMenu(); fn(); };
    m.appendChild(b);
  }
  const r = e.target.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 260) + 'px';
  m.style.top = (r.top - 8) + 'px';
  m.style.transform = 'translateY(-100%)';
  document.body.appendChild(m);
});
document.addEventListener('click', closeMenu);

// 이미지 파일을 직원 목록이나 캐릭터, 책상 위에 끌어다 놓으면 바로 바뀜
const CHAR_SEL = '.staff-item, .char, .desk, .chair, .tag';
function attachKeyFor(el) {
  if (el.closest?.('.console')) return 'c';
  return 'chat';
}
let lastDrop = null;
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  const t = e.target.closest?.(CHAR_SEL) || e.target.closest?.('.chat, .console');
  if (lastDrop && lastDrop !== t) lastDrop.classList.remove('drop-on');
  if (t) { t.classList.add('drop-on'); lastDrop = t; }
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget && lastDrop) lastDrop.classList.remove('drop-on'); });
document.addEventListener('drop', (e) => {
  e.preventDefault();
  if (lastDrop) lastDrop.classList.remove('drop-on');
  const files = [...(e.dataTransfer?.files || [])];
  if (!files.length) return;
  if (!$('#picker').classList.contains('hidden')) { closePicker(); return uploadFiles(PK_LAST || 'chat', files); }
  const charEl = e.target.closest?.(CHAR_SEL);
  // 캐릭터·직원 목록 위에 이미지 1장 → 캐릭터 바꾸기
  if (charEl && files.length === 1 && /^image\//.test(files[0].type)) return uploadImage(charEl.dataset.id, files[0], e.shiftKey);
  // 그 밖(채팅, 아래 작업 창, 사무실 바닥) → 업무 자료로 첨부
  uploadFiles(attachKeyFor(e.target), files);
});

// 내 컴퓨터 파일 올리기 → 첨부 목록에 추가
let PK_LAST = 'chat';
function uploadOne(file, onProgress) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('X-Office', '1');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress(Math.round((ev.loaded / ev.total) * 100));
    xhr.upload.onload = () => { if (/\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(file.name)) toast(`🎬 ${file.name}: 장면 분석 중... (긴 영상은 조금 걸려요)`); };
    xhr.onload = () => { let j = {}; try { j = JSON.parse(xhr.responseText); } catch {} resolve(j); };
    xhr.onerror = () => resolve({ error: '올리기 실패 (연결 끊김)' });
    xhr.send(file);
  });
}
async function uploadFiles(k, files) {
  let ok = 0;
  for (const f of files) {
    toast(`올리는 중: ${f.name}`);
    const j = await uploadOne(f, (pct) => toast(`올리는 중: ${f.name} ${pct}%`));
    if (j.error) { toast(`${f.name}: ${j.error}`); await new Promise((r) => setTimeout(r, 1800)); continue; }
    if (j.kind === 'video') {
      toast(j.analyzed ? `🎬 ${f.name}: 장면 모음표를 만들었어요` : j.ffmpeg ? `🎬 ${f.name}: 영상 정보를 읽지 못했어요` : `🎬 ${f.name}: ffmpeg 이 없어 장면 분석은 건너뛰었어요`);
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (!ATT[k].includes(j.path)) ATT[k].push(j.path);
    ok++;
    renderAtt(k);
  }
  if (ok) {
    toast(`${ok}개 첨부했어요. 지시를 적고 보내기를 누르세요 📎`);
    $(FORM[k].input).focus();
  }
}

// ---------- 업데이트 ----------
async function checkVersion() {
  try {
    const v = await (await fetch('/api/version')).json();
    const b = $('#updBtn');
    b.title = `현재 버전 ${v.current}`;
    const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
    if (v.latest && v.current !== 'dev' && newer(v.latest, v.current) && v.canUpdate) {
      b.classList.remove('hidden');
      b.textContent = '✨ 새 버전 업데이트';
    }
  } catch {}
}
$('#updBtn').addEventListener('click', async () => {
  if (!confirm('새 버전으로 업데이트할까요?\n채팅 기록, 결과물, 캐릭터 이미지는 그대로 남아요.')) return;
  const b = $('#updBtn');
  b.disabled = true;
  b.textContent = '업데이트 중...';
  const j = await api('/api/update');
  if (j.error) { b.disabled = false; b.textContent = '✨ 새 버전 업데이트'; return; }
  b.textContent = '다시 여는 중...';
});

// ---------- 이름 바꾸기 ----------
function nickEditing(on) {
  $('#cName').classList.toggle('hidden', on);
  $('#cNickBtn').classList.toggle('hidden', on);
  $('#cNickEdit').classList.toggle('hidden', !on);
}
$('#cNickBtn').addEventListener('click', () => {
  const a = S.agents[S.selected];
  if (!a) return;
  $('#cJob').textContent = a.name;
  $('#cNickInput').value = a.nickname || '';
  nickEditing(true);
  $('#cNickInput').focus();
  $('#cNickInput').select();
});
async function saveNick() {
  const v = $('#cNickInput').value.trim();
  if (!v) return toast('이름을 입력해 주세요');
  const j = await api(`/api/agent/${S.selected}/nickname`, { nickname: v });
  if (!j.error) nickEditing(false);
}
$('#cNickSave').addEventListener('click', saveNick);
$('#cNickCancel').addEventListener('click', () => nickEditing(false));
$('#cNickInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); saveNick(); }
  if (e.key === 'Escape') nickEditing(false);
});

// ---------- 파일 미리보기 (사무실 위에 크게, ✕ 로 닫기) ----------
function mdToHtml(md) {
  const blocks = [];
  let h = esc(md).replace(/```[\w-]*\n([\s\S]*?)```/g, (_, c) => { blocks.push(`<pre><code>${c}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  h = h.replace(/^###### (.*)$/gm, '<h6>$1</h6>').replace(/^##### (.*)$/gm, '<h5>$1</h5>').replace(/^#### (.*)$/gm, '<h4>$1</h4>')
    .replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>').replace(/^\s*\d+\. (.*)$/gm, '<li>$1</li>')
    .replace(/^&gt; (.*)$/gm, '<blockquote>$1</blockquote>')
    .replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  return h.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}
let PV = null;
async function openPreview(path) {
  PV = path;
  const url = fileUrl(path);
  const k = kindOfName(path);
  $('#pvName').textContent = path;
  $('#pvDown').href = url;
  $('#pvDown').setAttribute('download', shortName(path));
  $('#pvBg').classList.toggle('hidden', k !== 'image');
  const body = $('#pvBody');
  body.innerHTML = '<div class="empty">불러오는 중...</div>';
  $('#preview').classList.remove('hidden');
  if (k === 'image') body.innerHTML = `<img src="${url}" alt="">`;
  else if (k === 'video') body.innerHTML = `<video src="${url}" controls autoplay playsinline></video>`;
  else if (k === 'audio') body.innerHTML = `<audio src="${url}" controls autoplay></audio>`;
  else if (/\.(html?|pdf)$/i.test(path)) body.innerHTML = `<iframe src="${url}" sandbox="allow-scripts allow-forms allow-popups"></iframe>`;
  else if (/\.(md|txt|csv|json|srt|vtt|svg|css|js)$/i.test(path)) {
    try {
      const t = await (await fetch(url)).text();
      if (PV !== path) return;
      body.innerHTML = /\.md$/i.test(path) ? `<div class="pv-doc">${mdToHtml(t)}</div>` : `<div class="pv-doc pv-plain">${esc(t)}</div>`;
    } catch { body.innerHTML = '<div class="empty">파일을 열지 못했어요.</div>'; }
  } else body.innerHTML = `<div class="empty">이 파일은 미리보기를 지원하지 않아요.<br>위의 "내려받기"로 열어 주세요.</div>`;
}
function closePreview() {
  PV = null;
  $('#preview').classList.add('hidden');
  $('#pvBody').innerHTML = ''; // 영상·음악 재생 멈춤
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a.file[data-path]');
  if (!a) return;
  e.preventDefault();
  openPreview(a.dataset.path);
});
$('#pvClose').addEventListener('click', closePreview);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && PV) closePreview(); });
$('#pvBg').addEventListener('click', async () => {
  if (!PV) return;
  const j = await api('/api/background', { path: PV });
  if (!j.error) { toast('사무실 배경을 바꿨어요 🏠'); closePreview(); }
});

// ---------- 사무실 배경: 디자이너에게 맡기기 / 되돌리기 ----------
function loadImg(src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
const svgSrc = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
// 지금 사무실 모습(가구 + 책상 + 캐릭터)을 그림 파일로 만들어 레퍼런스로 전달
async function sceneSnapshot() {
  const { W, H } = SCENE;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const room = await loadImg(S.background || svgSrc(officeRoom()));
  if (room) g.drawImage(room, 0, 0, W, H);
  const furn = await loadImg(svgSrc(officeFurniture()));
  if (furn) g.drawImage(furn, 0, 0, W, H);
  const desk = await loadImg(svgSrc(deskSVG()));
  const items = [];
  const sc = LAYOUT.scale || 1;
  for (const id of S.order) {
    const a = { ...S.agents[id], ...LAYOUT[id] };
    items.push({ z: a.desk.y * 10 + 40, draw: () => desk && g.drawImage(desk, (a.desk.x - 9.5 * sc) / 100 * W, a.desk.y / 100 * H - (0.19 * sc * W * 100 / 170) / 2, 0.19 * sc * W, 0.19 * sc * W * 100 / 170) });
    const src = a.image ? a.image : svgSrc(charSVG(a.character || {}));
    const img = await loadImg(src);
    const cw = 0.16 * sc * W, chh = a.image ? cw : cw * 1.2;
    items.push({ z: a.rest.y * 10, draw: () => img && g.drawImage(img, a.rest.x / 100 * W - cw / 2, a.rest.y / 100 * H - chh, cw, chh) });
  }
  items.sort((x, y) => x.z - y.z).forEach((it) => it.draw());
  return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}
function bgMenu(anchor) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'img-menu';
  const items = [['🖌 디자이너에게 새 배경 맡기기 (GPT)', designBackground]];
  if (S.background) items.push(['↩ 기본 배경으로 되돌리기', async () => {
    const r = await fetch('/api/background', { method: 'DELETE', headers: { 'X-Office': '1' } });
    if (r.ok) toast('기본 배경으로 되돌렸어요');
  }]);
  for (const [label, fn] of items) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { closeMenu(); fn(); };
    m.appendChild(b);
  }
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(8, r.right - 290) + 'px';
  m.style.top = (r.bottom + 6) + 'px';
  document.body.appendChild(m);
}
$('#bgBtn').addEventListener('click', (e) => { e.stopPropagation(); bgMenu(e.currentTarget); });
async function designBackground() {
  if (!confirm('디자이너에게 사무실 배경 디자인을 맡길까요?\n지금 사무실 모습과 캐릭터 이미지를 레퍼런스로 같이 보냅니다.')) return;
  toast('지금 사무실 모습을 레퍼런스로 만드는 중...');
  const blob = await sceneSnapshot();
  const j = blob ? await uploadOne(new File([blob], 'office-current-layout.png', { type: 'image/png' }), () => {}) : { error: '레퍼런스 이미지를 만들지 못했어요' };
  if (j.error) return toast(j.error);
  const r = await api('/api/background/design', { snapshot: j.path });
  if (!r.error) toast('디자이너에게 맡겼어요 🎨 완성되면 채팅에 이미지가 올라와요');
}

// ---------- 직원 관리: 추가 / 삭제 / AI 고르기 ----------
function engineOptions(cur) {
  return S.engines.map((e) => `<option value="${e.key}" ${e.key === cur ? 'selected' : ''} ${e.available === false && e.key !== cur ? 'disabled' : ''}>${esc(e.label)}${e.available === false ? ' (설치 안 됨)' : ''}</option>`).join('');
}
function renderManager() {
  $('#mgList').innerHTML = S.order.map((id) => {
    const a = S.agents[id];
    return `<div class="mg-row" data-id="${id}">
      <span class="mini">${avatar(a)}</span>
      <div class="mg-name"><b>${esc(fullName(a))}</b><small>${esc(a.role || '')}</small></div>
      <button type="button" class="btn sm mg-rules" data-rules="${id}">📋 지침</button>
      <select class="mg-engine" title="이 직원이 쓰는 AI">${engineOptions(a.engine)}</select>
      ${a.engine === 'claude' ? `<select class="mg-model" title="Claude 모델 (가벼운 모델일수록 사용량이 덜 들어요)"><option value="" ${!a.model ? 'selected' : ''}>최고 모델</option><option value="sonnet" ${a.model === 'sonnet' ? 'selected' : ''}>Sonnet (절약)</option><option value="haiku" ${a.model === 'haiku' ? 'selected' : ''}>Haiku (최대 절약)</option></select>` : ''}
      ${id === S.lead ? '<span class="muted small mg-lead">팀 리더</span>' : `<button type="button" class="btn sm mg-del" ${a.status === 'working' ? 'disabled title="일하는 중이라 삭제할 수 없어요"' : ''}>삭제</button>`}
    </div>`;
  }).join('');
  $('#mgCount').textContent = `${S.order.length}명`;
  document.querySelectorAll('.mg-rules').forEach((b) => b.addEventListener('click', () => openRules(b.dataset.rules)));
  document.querySelectorAll('.mg-engine').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.closest('.mg-row').dataset.id;
    const j = await api(`/api/agent/${id}/engine`, { engine: sel.value });
    if (!j.error) toast(`${S.agents[id].name} → ${sel.options[sel.selectedIndex].text} 적용 ✅`);
  }));
  document.querySelectorAll('.mg-model').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.closest('.mg-row').dataset.id;
    const j = await api(`/api/agent/${id}/model`, { model: sel.value });
    if (!j.error) toast(`${S.agents[id].name} → ${sel.options[sel.selectedIndex].text} 적용 ✅`);
  }));
  document.querySelectorAll('.mg-del').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('.mg-row').dataset.id;
    if (!confirm(`${fullName(S.agents[id])} 직원을 삭제할까요?\n작업 폴더와 결과물은 지워지지 않아요.`)) return;
    await fetch(`/api/agents/${id}`, { method: 'DELETE', headers: { 'X-Office': '1' } }).then((r) => r.json()).then((j) => j.error && toast(j.error));
  }));
  $('#mgEngine').innerHTML = engineOptions('codex');
  $('#mgAllEngine').innerHTML = engineOptions(S.agents[S.lead]?.engine || 'codex');
  $('#mgType').innerHTML = S.charTypes.map((t) => `<option value="${t}">${{ bunny: '토끼', bear: '곰', cat: '고양이', dog: '강아지', hamster: '햄스터', chick: '병아리' }[t] || t}</option>`).join('');
}
async function openManager() {
  renderManager();
  $('#mgr').classList.remove('hidden');
  // 설치 여부 다시 확인 (방금 설치했을 수도 있으니)
  const j = await api('/api/engines', {});
  if (j.engines) { S.engines = j.engines; renderManager(); }
}
$('#mgBtn').addEventListener('click', openManager);
$('#mgAllBtn').addEventListener('click', async () => {
  const sel = $('#mgAllEngine');
  if (!confirm(`모든 직원의 AI를 ${sel.options[sel.selectedIndex].text}(으)로 바꿀까요?`)) return;
  const j = await api('/api/agents/engine-all', { engine: sel.value });
  if (!j.error) { toast('모든 직원에게 적용했어요 ✅'); renderManager(); }
});
$('#cEngine').addEventListener('click', openManager);
$('#mgClose').addEventListener('click', () => $('#mgr').classList.add('hidden'));
$('#mgr').addEventListener('click', (e) => { if (e.target.id === 'mgr') $('#mgr').classList.add('hidden'); });
$('#mgForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = Object.fromEntries(f.entries());
  const j = await api('/api/agents', body);
  if (!j.error) { toast('새 직원을 뽑았어요 🎉'); e.target.reset(); }
});

// ---------- 시작 준비 (설치·로그인) ----------
function suRow(ic, title, desc, ok, btns) {
  return `<div class="su-row ${ok ? 'ok' : 'todo'}"><span class="su-ic">${ic}</span><div class="su-main"><b>${title}</b><small>${desc}</small></div>${btns || ''}</div>`;
}
function setIcon(name) {
  if (!name) return;
  S.desktopIcon = name;
  $('#favicon').href = `app-icons/${name}.png`;
  renderIconPick();
}
function renderIconPick() {
  const box = $('#iconPick');
  if (!box) return;
  const label = { robot: '비서 로봇', laptop: '노트북', chair: '의자', documents: '서류', calendar: '캘린더' };
  box.innerHTML = (S.appIcons || []).map((n) => `<button type="button" class="${n === S.desktopIcon ? 'on' : ''}" data-icon="${n}" title="${label[n] || n}"><img src="app-icons/${n}.png" alt="${label[n] || n}"></button>`).join('');
  box.querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    const j = await api('/api/desktop-icon', { name: b.dataset.icon });
    if (j.ok) { setIcon(b.dataset.icon); toast(j.warn || '바탕화면 아이콘을 바꿨어요 ✨'); }
  }));
}
function renderSetup(su) {
  renderIconPick();
  const rows = [];
  rows.push(suRow('✅', 'AI 제작소', '설치 완료', true));
  if (su.platform === 'win32' && !su.git) rows.push(suRow('🧰', 'Git (윈도우용 Claude Code에 필요할 수 있음)', 'Claude Code가 "Git이 필요하다"고 하면 설치하세요.', false, `<button class="btn sm" data-su="install:git">Git 설치하기</button>`));
  for (const e of su.engines) {
    const users = S.order.filter((id) => S.agents[id].engine === e.key).map((id) => S.agents[id].name).join(', ');
    const desc = users ? `쓰는 직원: ${esc(users)}` : e.backup ? '선택: 다른 AI가 멈추면 대신 일해요 (없어도 됨)' : '지금 쓰는 직원 없음 (선택)';
    if (!e.installed) rows.push(suRow('⬇️', `${esc(e.label)} — 설치 필요`, desc, false, `<button class="btn sm dark" data-su="install:${e.key}">설치하기</button>`));
    else if (e.loggedIn === false) rows.push(suRow('🔑', `${esc(e.label)} — 로그인 필요`, desc + (e.key === 'claude' ? ' · Claude 유료 구독 계정으로 로그인' : e.key === 'codex' ? ' · ChatGPT 계정으로 로그인' : ''), false, `<button class="btn sm dark" data-su="login:${e.key}">로그인하기</button>`));
    else if (e.key === 'muse') {
      // Muse 는 로그인 상태를 미리 알 수 없어서 로그인 버튼을 항상 보여줌. 감독을 Muse로 바꾸는 버튼도 제공
      const sup = S.agents.supervisor;
      const swap = sup && sup.engine !== 'muse' ? `<button class="btn sm dark" data-muse-sup="1">감독을 Muse로 바꾸기</button>` : '';
      rows.push(suRow('✅', `${esc(e.label)}`, desc + ' · 설치됨 (처음이면 로그인 한 번)', true, `<button class="btn sm" data-su="login:muse">로그인하기</button>${swap}<button class="btn sm" data-su="install:muse" title="최신 버전으로 다시 설치">업데이트</button>`));
    }
    else rows.push(suRow('✅', `${esc(e.label)}`, desc + ' · 준비 완료', true, `<button class="btn sm" data-su="install:${e.key}" title="최신 버전으로 다시 설치">업데이트</button>`));
  }
  rows.push(su.ffmpeg
    ? suRow('✅', 'ffmpeg (선택)', '영상 장면 분석 준비 완료', true)
    : suRow('🎬', 'ffmpeg (선택)', '영상을 올렸을 때 장면을 분석하려면 필요해요. 없어도 사무실은 쓸 수 있어요.', false, `<button class="btn sm" data-su="install:ffmpeg">설치하기</button>`));
  $('#suList').innerHTML = rows.join('');
  const need = su.engines.filter((e) => e.needed && (!e.installed || e.loggedIn === false));
  $('#suSummary').innerHTML = need.length ? `<span style="color:#d6336c">남은 준비 ${need.length}개</span>` : '<span style="color:#2a9a63">모든 준비가 끝났어요 🎉</span>';
  document.querySelectorAll('[data-muse-sup]').forEach((b) => b.addEventListener('click', async () => {
    const j = await api('/api/agent/supervisor/engine', { engine: 'muse' });
    if (j.ok) { toast('감독 눈이 이제 Muse로 검수해요 (Claude 사용량 절약)'); b.remove(); }
  }));
  document.querySelectorAll('[data-su]').forEach((b) => b.addEventListener('click', () => {
    const [kind, what] = b.dataset.su.split(':');
    runSetup(kind, what, b.closest('.su-row').querySelector('b').textContent);
  }));
}
async function openSetup(su) {
  $('#setup').classList.remove('hidden');
  if (!su) { $('#suList').innerHTML = '<div class="empty">확인하는 중...</div>'; su = await (await fetch('/api/setup')).json(); }
  renderSetup(su);
}
async function runSetup(kind, what, title) {
  $('#suLogin').classList.remove('hidden');
  $('#suLoginTitle').textContent = kind === 'login' ? `${title}: 브라우저에서 로그인을 마쳐 주세요` : `${title}: 설치 중... (몇 분 걸릴 수 있어요)`;
  $('#suInputForm').classList.toggle('hidden', kind !== 'login');
  $('#suUrls').innerHTML = '';
  $('#suLog').textContent = '';
  document.querySelectorAll('[data-su]').forEach((b) => { b.disabled = true; });
  const r = await fetch(`/api/setup/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Office': '1' }, body: JSON.stringify({ what }) });
  const j = await r.json().catch(() => ({ error: '응답을 읽지 못했어요' }));
  if (j.error) {
    $('#suLoginTitle').textContent = '⚠️ ' + j.error;
    if (j.help) $('#suUrls').innerHTML = helpCard(j.help);
  } else {
    $('#suLoginTitle').textContent = '✅ 완료!';
    setTimeout(() => $('#suLogin').classList.add('hidden'), 1500);
  }
  openSetup();
}
$('#setupBtn').addEventListener('click', () => openSetup());
$('#suRefresh').addEventListener('click', () => openSetup());
$('#suClose').addEventListener('click', () => $('#setup').classList.add('hidden'));
$('#suDone').addEventListener('click', () => $('#setup').classList.add('hidden'));
$('#suCancel').addEventListener('click', () => fetch('/api/setup/cancel', { method: 'POST', headers: { 'X-Office': '1' } }));
$('#suInputForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#suInput').value.trim();
  if (!v) return;
  $('#suInput').value = '';
  api('/api/setup/input', { text: v });
});

// ---------- AI 남은 사용량 ----------
const ENGINE_NAME = { claude: 'Claude', codex: 'GPT', muse: 'Muse' };
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}시간 전` : `${Math.round(h / 24)}일 전`;
}
function untilText(t) {
  if (!t) return '';
  const m = Math.max(0, Math.round((t - Date.now()) / 60000));
  if (m < 60) return `${m}분 뒤 초기화`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}시간 ${m % 60}분 뒤 초기화` : `${Math.round(h / 24)}일 뒤 초기화`;
}
const level = (left) => (left >= 50 ? 'u-ok' : left >= 20 ? 'u-mid' : 'u-low');
function usedEngines() {
  const set = new Set(S.order.map((id) => S.agents[id].engine));
  return ['claude', 'codex', 'muse'].filter((e) => set.has(e) || S.usage?.[e]);
}
function renderUsage() {
  const bar = $('#usageBar');
  if (!bar) return;
  bar.innerHTML = usedEngines().map((e) => {
    const u = S.usage?.[e];
    if (!u) return `<span class="usage-chip" data-eng="${e}"><b>${ENGINE_NAME[e]}</b><span class="age">남은 양 확인 전</span></span>`;
    // 둘 중 더 적게 남은 쪽을 대표로 표시
    const wins = [['5시간', u.five], ['주간', u.week]].filter(([, w]) => w);
    const [label, w] = wins.sort((a, b) => b[1].used - a[1].used)[0];
    const left = Math.max(0, Math.round(100 - w.used));
    return `<span class="usage-chip" data-eng="${e}" title="자세히 보기"><b>${ENGINE_NAME[e]}</b><span class="meter"><i class="${level(left)}-bg" style="width:${left}%"></i></span><b class="${level(left)}">${left}%</b><span class="age">${label} · ${ago(u.at)}</span></span>`;
  }).join('');
  bar.querySelectorAll('.usage-chip').forEach((c) => c.addEventListener('click', (ev) => { ev.stopPropagation(); usagePop(c.dataset.eng, c); }));
}
function usagePop(e, anchor) {
  document.querySelector('.usage-pop')?.remove();
  const u = S.usage?.[e];
  const row = (name, w) => w ? `<div class="row"><span>${name}</span><b class="${level(100 - w.used)}">${Math.max(0, Math.round(100 - w.used))}% 남음</b></div><div class="row"><span></span><span class="muted small">${untilText(w.resetsAt)}</span></div>` : `<div class="row"><span>${name}</span><span class="muted">정보 없음</span></div>`;
  const m = document.createElement('div');
  m.className = 'usage-pop';
  m.innerHTML = `<h4>${ENGINE_NAME[e]} 남은 사용량</h4>${u ? row('5시간 한도', u.five) + row('주간 한도', u.week) + `<small>${ago(u.at)} 기준</small>` : '<small>아직 정보가 없어요. 직원이 이 AI로 일하면 자동으로 채워져요.</small>'}
    <small>직원이 일하는 동안에는 추가 사용량 없이 자동으로 업데이트돼요.</small>
    <button type="button" class="btn sm" id="usageCheck">지금 확인하기 (아주 짧은 질문 1번, 사용량 조금 듦)</button>`;
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 300) + 'px';
  m.style.top = (r.bottom + 6) + 'px';
  document.body.appendChild(m);
  m.addEventListener('click', (ev) => ev.stopPropagation());
  m.querySelector('#usageCheck').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    ev.target.textContent = '확인 중... (최대 1~2분)';
    const j = await api('/api/usage/check', { engine: e });
    if (j.ok) { toast(`${ENGINE_NAME[e]} 사용량을 확인했어요`); m.remove(); }
    else { ev.target.disabled = false; ev.target.textContent = '다시 시도'; }
  });
}
document.addEventListener('click', () => document.querySelector('.usage-pop')?.remove());

// ---------- 알림 (화면 + 소리 + 윈도우 알림) ----------
function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1175].forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.15, ac.currentTime + i * 0.18); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + i * 0.18 + 0.3);
      o.start(ac.currentTime + i * 0.18); o.stop(ac.currentTime + i * 0.18 + 0.32);
    });
  } catch {}
}
function onNotify(n) {
  toast(`🔔 ${n.title}`);
  beep();
  if ($('#board').classList.contains('hidden')) $('#boardDot').classList.remove('hidden');
  try { if (window.Notification && Notification.permission === 'granted') new Notification('AI 제작소', { body: `${n.title}${n.body ? '\n' + n.body : ''}`, icon: `app-icons/${S.desktopIcon || 'robot'}.png` }); } catch {}
}
// 첫 클릭 때 윈도우 알림 허락 요청
document.addEventListener('click', () => { try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch {} }, { once: true });

// ---------- 제작 보드 ----------
const STATE_ICON = { done: '✓ ', run: '⏳ ', gate: '🔔 ', hold: '⏸ ', todo: '', wait: '' };
let BD = { pid: null, tab: 'scenes', detail: null };
function onProject(p) {
  const i = S.projects.findIndex((x) => x.id === p.id);
  if (i >= 0) S.projects[i] = p; else S.projects.unshift(p);
  if (!BD.pid) BD.pid = p.id;
  if (p.id === BD.pid) loadDetail();
  renderBoard();
}
function showBoard(on) {
  $('#board').classList.toggle('hidden', !on);
  if (on) { $('#boardDot').classList.add('hidden'); if (!BD.pid && S.projects[0]) BD.pid = S.projects[0].id; loadDetail(); renderBoard(); }
}
async function loadDetail() {
  if (!BD.pid) { BD.detail = null; return renderBoard(); }
  try { BD.detail = await (await fetch(`/api/projects/${BD.pid}`)).json(); } catch {}
  renderBoard();
}
const fmtSec = (t) => `${Math.floor(t / 60)}분 ${Math.round(t % 60)}초`;
function renderBoard() {
  if ($('#board').classList.contains('hidden')) return;
  const sel = $('#bdProject');
  sel.innerHTML = S.projects.length ? S.projects.map((p) => `<option value="${p.id}" ${p.id === BD.pid ? 'selected' : ''}>${esc(p.title)}</option>`).join('') : '<option>아직 만든 영상이 없어요</option>';
  const p = S.projects.find((x) => x.id === BD.pid);
  if (!p) {
    $('#bdStages').innerHTML = ''; $('#bdBanner').className = 'bd-banner'; $('#bdBanner').innerHTML = '<b>🎬 첫 영상을 만들어 볼까요?</b><div class="acts"><button class="btn sm dark" data-np>+ 새 영상</button></div>';
    $('#bdBody').innerHTML = '<div class="bd-empty">주제만 적으면 브리프부터 장면표까지 직원들이 만들고, 확인이 필요할 때 불러요.</div>';
    $('#bdBanner [data-np]').onclick = openNewProject;
    return;
  }
  $('#bdStages').innerHTML = p.stages.map((s) => `<span class="stg ${s.todo && s.state === 'wait' ? 'todo' : s.state}" title="${s.todo ? '다음 업데이트에서 이어져요' : ''}">${STATE_ICON[s.state] || ''}${esc(s.name)}</span>`).join('');
  // 상태 안내 + 버튼
  const b = $('#bdBanner');
  const issues = (p.reviewPlan?.issues || []);
  if (p.status === 'gate') {
    b.className = 'bd-banner gate';
    b.innerHTML = `<b>🔔 승인 ① — 대본과 장면표를 확인해 주세요</b>
      ${p.reviewPlan ? `<div class="muted small" style="margin-top:4px">1차 검수: ${p.reviewPlan.pass ? '통과' : '아직 남은 지적이 있어요'}${p.reviewPlan.summary ? ' · ' + esc(p.reviewPlan.summary) : ''}</div>` : ''}
      ${issues.length ? `<ul>${issues.map((x) => `<li>${x.no ? x.no + '번: ' : ''}${esc(x.problem || '')} → ${esc(x.fix || '')}</li>`).join('')}</ul>` : ''}
      <div class="acts"><button class="btn sm dark" data-act="approve">✅ 승인하고 다음 단계로</button><button class="btn sm" data-act="rev-script">✏️ 대본 수정 요청</button><button class="btn sm" data-act="rev-scenes">✏️ 장면표만 수정 요청</button></div>
      <div id="revBox" class="hidden"><textarea id="revMemo" rows="3" placeholder="무엇을 어떻게 고칠지 적어 주세요 (예: 3번 장면은 실사 대신 그래프로)"></textarea><div class="acts"><button class="btn sm dark" data-act="rev-send">수정 요청 보내기</button></div></div>`;
  } else if (['hold', 'paused'].includes(p.status)) {
    b.className = 'bd-banner hold';
    b.innerHTML = `<b>⏸ ${p.status === 'hold' ? '홀드 — 확인이 필요해요' : '멈춤'}</b><div style="margin-top:4px">${esc(p.note || '')}</div><div class="acts"><button class="btn sm dark" data-act="resume">▶ 이어하기</button></div>`;
  } else if (p.status === 'running') {
    b.className = 'bd-banner run';
    b.innerHTML = `<b>⏳ ${esc(p.note || '진행 중')}</b><div class="muted small" style="margin-top:2px">끝나거나 확인이 필요하면 🔔 으로 알려드릴게요.</div>`;
  } else {
    b.className = 'bd-banner';
    b.innerHTML = `<b>✅ ${esc(p.note || '')}</b>`;
  }
  b.querySelectorAll('[data-act]').forEach((x) => x.addEventListener('click', () => boardAct(x.dataset.act)));
  $('#bdTabs').querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.bt === BD.tab));
  renderBoardBody(p);
}
let revTarget = 'script';
async function boardAct(act) {
  const pid = BD.pid;
  if (act === 'approve') { if (confirm('승인할까요? 다음 단계로 넘어가요.')) await api(`/api/projects/${pid}/approve`); }
  if (act === 'rev-script' || act === 'rev-scenes') { revTarget = act === 'rev-script' ? 'script' : 'scenes'; $('#revBox').classList.remove('hidden'); $('#revMemo').focus(); }
  if (act === 'rev-send') { const memo = $('#revMemo').value.trim(); if (!memo) return toast('무엇을 고칠지 적어 주세요'); await api(`/api/projects/${pid}/revise`, { memo, target: revTarget }); }
  if (act === 'resume') await api(`/api/projects/${pid}/resume`);
}
function renderBoardBody(p) {
  const d = BD.detail && BD.detail.id === p.id ? BD.detail : null;
  const body = $('#bdBody');
  const issuesByNo = {};
  for (const x of p.reviewPlan?.issues || []) if (x.no) (issuesByNo[x.no] = issuesByNo[x.no] || []).push(x);
  if (BD.tab === 'scenes') {
    const sc = p.scenes || [];
    if (!sc.length) { body.innerHTML = '<div class="bd-empty">장면표가 아직 없어요. 연출가가 만들면 여기에 보여요.</div>'; return; }
    const total = sc.reduce((t, x) => t + (Number(x.seconds) || 0), 0);
    body.innerHTML = `<div class="sc-sum">장면 ${sc.length}개 · 예상 길이 ${fmtSec(total)} · 🎬 AI 영상 ${sc.filter((x) => x.type === 'ai').length} · 📊 모션그래픽 ${sc.filter((x) => x.type === 'mg').length} · 영상 도구: ${esc(S.videoTools[p.videoTool] || p.videoTool)}</div>
      <table class="sc-table">${sc.map((x) => `<tr>
        <td>${x.no}</td>
        <td style="width:88px"><span class="sc-type ${x.type}">${x.type === 'ai' ? '🎬 AI 영상' : '📊 모션그래픽'}</span><div class="muted small" style="margin-top:4px">${Number(x.seconds) || '?'}초</div></td>
        <td><div class="sc-narr">${esc(x.narration || '')}</div><div class="sc-vis">🖼 ${esc(x.visual || '')}</div>
          ${x.type === 'ai' ? `<details><summary>이미지·영상 프롬프트</summary><code>${esc(x.image_prompt || '')}</code><code>${esc(x.video_prompt || '')}</code></details>` : `<details><summary>모션그래픽 구성</summary><code>${esc(x.mg_spec || '')}</code></details>`}
          ${(x.refs || []).length ? `<div class="muted small" style="margin-top:4px">참고: ${x.refs.map((r) => `<a class="file" href="/pfiles/${p.id}/${esc(r)}" target="_blank">${esc(r.split('/').pop())}</a>`).join(' ')}</div>` : ''}
          ${(issuesByNo[x.no] || []).map((i) => `<div class="sc-issue">⚠ ${esc(i.problem || '')} → ${esc(i.fix || '')}</div>`).join('')}
        </td></tr>`).join('')}</table>`;
    return;
  }
  if (['script', 'brief', 'research'].includes(BD.tab)) {
    const t = d?.files?.[BD.tab] || '';
    let extra = '';
    if (BD.tab === 'research' && d?.researchFiles?.length) extra = `<div class="att-chips" style="border:0;padding:0 0 10px">${d.researchFiles.map((f) => `<a class="file" href="/pfiles/${p.id}/research/${encodeURIComponent(f)}" target="_blank">${ICON[kindOfName(f)] || '📄'} ${esc(f)}</a>`).join('')}</div>`;
    body.innerHTML = t ? `${extra}<div class="pv-doc" style="width:100%">${mdToHtml(t)}</div>` : '<div class="bd-empty">아직 없어요.</div>';
    return;
  }
  if (BD.tab === 'rules') {
    body.innerHTML = `<div class="sc-sum">이번 영상에만 적용되는 지침이에요. 모든 직원이 다음 업무부터 따라요.</div><div id="prRules"></div>`;
    rulesEditor($('#prRules'), p.rules || [], async (list) => { await api(`/api/projects/${p.id}/rules`, { rules: list }); });
    return;
  }
  if (BD.tab === 'log') {
    body.innerHTML = `<div class="bd-log">${(p.log || []).slice().reverse().map((l) => `<div><span>${new Date(l.t).toLocaleString('ko-KR')}</span>${esc(l.text)}</div>`).join('')}</div>`;
  }
}
$('#boardBtn').addEventListener('click', () => showBoard(true));
$('#bdOffice').addEventListener('click', () => showBoard(false));
$('#bdProject').addEventListener('change', (e) => { BD.pid = e.target.value; loadDetail(); });
$('#bdTabs').addEventListener('click', (e) => { const t = e.target.closest('.tab'); if (!t) return; BD.tab = t.dataset.bt; renderBoard(); });
$('#bdNew').addEventListener('click', openNewProject);
// 영상 폴더 파일도 미리보기로
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a.file[href^="/pfiles/"]');
  if (!a) return;
  e.preventDefault();
  const url = a.getAttribute('href');
  const name = decodeURIComponent(url.split('/').pop());
  $('#pvName').textContent = name; $('#pvDown').href = url; $('#pvBg').classList.add('hidden');
  const k = kindOfName(name);
  $('#pvBody').innerHTML = k === 'image' ? `<img src="${url}">` : k === 'video' ? `<video src="${url}" controls autoplay></video>` : `<iframe src="${url}" sandbox></iframe>`;
  $('#preview').classList.remove('hidden');
}, true);

// ---------- 새 영상 ----------
let NP_GUIDES = [];
function openNewProject() { NP_GUIDES = []; $('#npGuideList').innerHTML = ''; $('#npForm').reset(); $('#newProj').classList.remove('hidden'); }
$('#npClose').addEventListener('click', () => $('#newProj').classList.add('hidden'));
$('#npAddGuide').addEventListener('click', () => $('#guidePick').click());
$('#guidePick').addEventListener('change', async (e) => {
  for (const f of [...e.target.files]) {
    toast(`올리는 중: ${f.name}`);
    const j = await uploadOne(f, () => {});
    if (j.error) { toast(j.error); continue; }
    NP_GUIDES.push(j.path);
  }
  e.target.value = '';
  $('#npGuideList').innerHTML = NP_GUIDES.map((g) => `<span class="att"><span>📄 ${esc(shortName(g))}</span></span>`).join('');
});
$('#npForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target).entries());
  const j = await api('/api/projects', { ...f, guides: NP_GUIDES });
  if (j.ok) { $('#newProj').classList.add('hidden'); BD.pid = j.id; BD.tab = 'scenes'; showBoard(true); toast('제작을 시작했어요 🎬'); }
});

// ---------- 지침 카드 편집기 ----------
function rulesEditor(box, list, onSave) {
  let rules = list.map((r) => ({ ...r }));
  let timer = null;
  const save = () => { clearTimeout(timer); timer = setTimeout(() => onSave(rules.filter((r) => r.text.trim())), 400); };
  const draw = () => {
    box.innerHTML = (rules.length ? '' : '<div class="muted small" style="padding:6px">아직 지침이 없어요. 아래에서 추가해 보세요.</div>') + rules.map((r, i) => `<div class="rl-card ${r.on ? '' : 'off'}" data-i="${i}">
      <input type="checkbox" ${r.on ? 'checked' : ''} title="켜기/끄기"><input class="rl-text" value="${esc(r.text)}">
      <button data-mv="-1" title="위로">▲</button><button data-mv="1" title="아래로">▼</button><button data-del title="지우기">🗑</button></div>`).join('')
      + `<form class="rl-add"><input placeholder="새 지침 한 줄 추가" maxlength="600"><button class="btn sm dark">추가</button></form>`;
    box.querySelectorAll('.rl-card').forEach((c) => {
      const i = +c.dataset.i;
      c.querySelector('input[type=checkbox]').onchange = (e) => { rules[i].on = e.target.checked; c.classList.toggle('off', !rules[i].on); save(); };
      c.querySelector('.rl-text').oninput = (e) => { rules[i].text = e.target.value; save(); };
      c.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { const j = i + Number(b.dataset.mv); if (j < 0 || j >= rules.length) return; [rules[i], rules[j]] = [rules[j], rules[i]]; draw(); save(); });
      c.querySelector('[data-del]').onclick = () => { rules.splice(i, 1); draw(); save(); };
    });
    box.querySelector('.rl-add').onsubmit = (e) => {
      e.preventDefault();
      const inp = e.target.querySelector('input');
      const t = inp.value.trim();
      if (!t) return;
      rules.push({ id: 'r' + Date.now().toString(36), text: t, on: true });
      draw(); save();
      box.querySelector('.rl-add input').focus();
    };
  };
  draw();
}
async function openRules(scope) {
  const all = await (await fetch('/api/rules')).json();
  $('#rlTitle').textContent = scope === 'common' ? '📋 모든 직원 공통 지침' : `📋 ${fullName(S.agents[scope])} 지침`;
  $('#rlAdd').classList.add('hidden');
  rulesEditor($('#rlList'), all[scope] || [], async (list) => { await api(`/api/rules/${scope}`, { rules: list }); });
  $('#rulesModal').classList.remove('hidden');
}
$('#rlClose').addEventListener('click', () => $('#rulesModal').classList.add('hidden'));
$('#cRules').addEventListener('click', () => S.selected && openRules(S.selected));
$('#mgCommonRules').addEventListener('click', () => openRules('common'));

init();
