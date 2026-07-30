(() => {
  const ACCOUNT = 'chaio_vtuber';
  const PASSWORD = 'chaiocute';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const defaults = {
    name: 'vtuber.喬麥麵',
    handle: '@vtuber-chaio',
    subs: '2.33K',
    videos: '8',
    bio: '<p>我是高中生新人 VTuber，請多指教！🎉</p><p>目前就讀設計科，平常喜歡 <strong>繪圖 🎨／唱歌 🎤／遊戲 🎮／Cover 🎵</strong></p><p>V 皮、周邊、封面、Logo 全部都是自己創作的 💪</p>',
    yt: 'https://www.youtube.com/@vtuber-chaio',
    ig: 'https://www.instagram.com/vtuber_chaio',
    identity: '高中生 · 個人勢台 V · 設計科',
    hobby: '繪圖 · 唱歌 · 遊戲 · Cover',
    avatar: 'https://yt3.googleusercontent.com/40Wg2MUEh6Nw3g-_JwLQpowNMAeF5aYST8g8gGzc-Ssch-TRncnPovZm_6y4xxMJrxoLLHVSrdo=s900-c-k-c0x00ffffff-no-rj',
    banner: 'https://yt3.googleusercontent.com/cYDP4gSuuHXUSz9swBhnOb_7WzHB5IV8KvZDz7YPkWmgZYqAStJM4aAYuYpvJ1apBrQu4eF-=w2120-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj',
    discord: '1483092462565199944'
  };

  let loggedIn = false;
  let cachedData = null;

  // --- API ---
  async function loadData() {
    try {
      const res = await fetch('/api/data');
      const server = await res.json();
      cachedData = { ...defaults, ...server };
    } catch {
      cachedData = { ...defaults };
    }
    return cachedData;
  }

  async function saveData(d) {
    cachedData = d;
    try {
      await fetch('/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d)
      });
    } catch {}
  }

  function renderAll(d) {
    $$('[data-field]').forEach(el => {
      const key = el.dataset.field;
      if (key === 'yt' || key === 'ig') {
        if (key === 'yt') { el.textContent = d.handle; el.href = d.yt; }
        if (key === 'ig') { el.textContent = d.ig.replace('https://www.instagram.com/', '@'); el.href = d.ig; }
        return;
      }
      if (key === 'bio') { el.innerHTML = d.bio; return; }
      el.textContent = d[key] ?? el.textContent;
    });
    const img = $('#avatarImg');
    if (d.avatar) {
      img.src = d.avatar;
      img.alt = d.name;
      img.setAttribute('referrerpolicy', 'no-referrer');
    }
    const banner = $('#bannerImg');
    if (d.banner) {
      const existing = banner.querySelector('.banner-img');
      if (existing) existing.src = d.banner;
      else banner.insertAdjacentHTML('afterbegin', `<img class="banner-img" src="${d.banner}" alt="banner" referrerpolicy="no-referrer">`);
    }
    const dw = $('#discordWidget');
    const dl = $('#discordLink');
    if (d.discord) {
      dw.src = `https://discord.com/widget?id=${d.discord}&theme=dark`;
      dl.href = `https://discord.gg/${d.discord}`;
    }
  }

  // --- inline editing ---
  let editingEl = null;

  async function startEdit(el) {
    if (editingEl) finishEdit();
    editingEl = el;
    const key = el.dataset.field;
    const data = await loadData();

    if (key === 'bio') {
      const textarea = document.createElement('textarea');
      textarea.className = 'inline-editor';
      textarea.value = data.bio;
      textarea.rows = 8;
      el.replaceWith(textarea);
      textarea.focus();
      textarea.addEventListener('blur', () => finishEdit(textarea));
      textarea.addEventListener('keydown', (e) => { if (e.key === 'Escape') finishEdit(textarea); });
      return;
    }

    if (key === 'avatar' || key === 'banner') {
      const input = document.createElement('input');
      input.type = 'url';
      input.className = 'inline-editor';
      input.value = data[key] || '';
      el.replaceWith(input);
      input.focus();
      input.addEventListener('blur', () => finishEdit(input));
      input.addEventListener('keydown', (e) => { if (e.key === 'Escape') finishEdit(input); });
      return;
    }

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-editor';
    input.value = el.textContent.trim();
    el.replaceWith(input);
    input.focus();
    input.addEventListener('blur', () => finishEdit(input));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finishEdit(input); }
      if (e.key === 'Escape') finishEdit(input);
    });
  }

  async function finishEdit(editor) {
    if (!editingEl && !editor) return;
    const el = editor || editingEl;
    if (!el || !el.parentNode) return;
    if (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') { editingEl = null; return; }

    const key = el.dataset?.field || editingEl?.dataset?.field;
    if (!key) { editingEl = null; return; }

    const data = await loadData();
    let newVal = el.value.trim();

    if (key === 'yt' || key === 'ig') {
      if (newVal && !newVal.startsWith('http')) newVal = `https://${newVal}`;
      data[key] = newVal;
      await saveData(data);
      renderAll(data);
      editingEl = null;
      return;
    }

    if (key === 'bio') { data.bio = newVal || defaults.bio; }
    else if (key === 'avatar' || key === 'banner') { data[key] = newVal || defaults[key]; }
    else { data[key] = newVal || defaults[key]; }

    await saveData(data);
    renderAll(data);
    editingEl = null;
  }

  // --- login ---
  const openLoginBtn = $('#openLoginBtn');
  const loginModal = $('#loginModal');
  const loginForm = $('#loginForm');
  const loginError = $('#loginError');

  openLoginBtn.addEventListener('click', () => {
    if (loggedIn) {
      loggedIn = false;
      openLoginBtn.textContent = '✏️ 編輯個人檔案';
      $$('[data-field]').forEach(el => el.classList.remove('editable'));
      return;
    }
    loginModal.classList.remove('hidden');
    loginError.classList.add('hidden');
    loginForm.reset();
  });

  $('#closeLoginBtn').addEventListener('click', () => loginModal.classList.add('hidden'));
  loginModal.addEventListener('click', (e) => { if (e.target === loginModal) loginModal.classList.add('hidden'); });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = $('#loginUser').value.trim();
    const pass = $('#loginPass').value.trim();
    if (user === ACCOUNT && pass === PASSWORD) {
      loggedIn = true;
      loginModal.classList.add('hidden');
      openLoginBtn.textContent = '🔓 登出';
      $$('[data-field]').forEach(el => el.classList.add('editable'));
    } else {
      loginError.classList.remove('hidden');
    }
  });

  document.addEventListener('click', (e) => {
    const target = e.target.closest('.editable');
    if (!target) return;
    if (target.tagName === 'A') e.preventDefault();
    startEdit(target);
  });

  // --- polling sync (跨電腦) ---
  async function poll() {
    try {
      const res = await fetch('/api/data');
      const server = await res.json();
      const merged = { ...defaults, ...server };
      if (JSON.stringify(merged) !== JSON.stringify(cachedData)) {
        if (editingEl) finishEdit();
        cachedData = merged;
        renderAll(merged);
      }
    } catch {}
  }

  // --- init ---
  (async () => {
    const data = await loadData();
    renderAll(data);
    setInterval(poll, 3000);
  })();
})();
