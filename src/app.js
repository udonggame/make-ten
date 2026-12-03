(() => {
  'use strict';
  const { Game, sortRecords, qualifies, formatTime } = MakeTenCore;
  const $ = id => document.getElementById(id);
  const localMode = location.protocol === 'file:';
  const storageKey = 'make-ten-best-times-v1';
  const api = '/api/leaderboard';
  const modal = $('modal');
  let game = null;
  let startedAt = 0;
  let elapsedMs = 0;
  let runId = '';
  let records = [];
  let lastSavedId = '';
  let frame = 0;
  let modalAction = null;
  let secondaryAction = null;
  let soundEnabled = false;
  let audio = null;
  let saving = null;
  let rankingBusy = null;
  let screenVersion = 0;
  try { soundEnabled = localStorage.getItem('make-ten-sound') === 'on'; } catch {}

  const cells = Array.from({ length: 25 }, (_, index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.index = index;
    cell.addEventListener('click', () => select(index));
    cell.addEventListener('keydown', event => {
      const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 };
      if (!(event.key in offsets)) return;
      event.preventDefault();
      const next = index + offsets[event.key];
      if (next >= 0 && next < 25) cells[next].focus();
    });
    $('board').append(cell);
    return cell;
  });

  function newSeed() {
    if (globalThis.crypto?.getRandomValues) return crypto.getRandomValues(new Uint32Array(1))[0];
    return Math.floor(Math.random() * 4294967296);
  }
  function newId() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${newSeed().toString(36)}`;
  }
  function updateSoundButton() {
    $('sound').textContent = soundEnabled ? '소리 켬' : '소리 끔';
    $('sound').setAttribute('aria-pressed', String(soundEnabled));
  }
  function playSound(kind) {
    if (!soundEnabled) return;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      void audio.resume();
      const tones = kind === 'won' ? [523, 659, 784, 1047] : kind === 'matched' ? [659, 880] : kind === 'failed' ? [220, 165] : [440];
      tones.forEach((frequency, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const time = audio.currentTime + i * .09;
        osc.type = 'sine'; osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(.06, time + .008);
        gain.gain.exponentialRampToValueAtTime(.001, time + .15);
        osc.connect(gain); gain.connect(audio.destination);
        osc.start(time); osc.stop(time + .17);
      });
    } catch {}
  }
  function renderBoard() {
    for (let i = 0; i < 25; i++) {
      const selected = game.selected.includes(i);
      cells[i].textContent = game.board[i];
      cells[i].classList.toggle('selected', selected);
      cells[i].classList.toggle('failed', game.status === 'failed' && selected);
      cells[i].setAttribute('aria-pressed', String(selected));
      cells[i].setAttribute('aria-label', `${Math.floor(i / 5) + 1}행 ${i % 5 + 1}열, 숫자 ${game.board[i]}${selected ? ', 선택됨' : ''}`);
      cells[i].disabled = game.status !== 'playing';
    }
    $('board').classList.toggle('inactive', game.status === 'ready');
    $('score').textContent = game.score;
    $('round-label').textContent = `${game.score / 10} / 10 성공`;
    $('sum').textContent = game.sum;
    $('selection-note').textContent = game.selected.length ? game.selected.map(i => game.board[i]).join(' + ') : '숫자를 골라주세요';
    [...$('progress').children].forEach((segment, i) => segment.classList.toggle('filled', i < game.score / 10));
  }
  function tick() {
    if (game?.status !== 'playing') return;
    $('timer').textContent = formatTime(performance.now() - startedAt);
    frame = requestAnimationFrame(tick);
  }
  function startGame() {
    screenVersion++;
    cancelAnimationFrame(frame);
    modal.close();
    $('board-start-panel').hidden = true;
    game = new Game(newSeed());
    runId = newId(); elapsedMs = 0;
    $('timer').textContent = formatTime(0);
    $('game-status').textContent = '숫자를 골라 합계를 정확히 10으로 만드세요.';
    renderBoard();
    startedAt = performance.now();
    tick();
    cells[0].focus({ preventScroll: true });
  }
  function showHome({ focus = true } = {}) {
    screenVersion++;
    cancelAnimationFrame(frame);
    modal.close();
    game = new Game(newSeed());
    game.status = 'ready';
    startedAt = 0; elapsedMs = 0; runId = '';
    $('timer').textContent = formatTime(0);
    $('game-status').textContent = '시작 버튼을 누르면 시간이 흐릅니다.';
    cells.forEach(cell => cell.classList.remove('replaced'));
    $('score').classList.remove('flash-score');
    renderBoard();
    $('board-start-panel').hidden = false;
    void loadRecords().catch(() => {});
    if (focus) $('board-start').focus({ preventScroll: true });
  }
  function showStartDialog() {
    showModal({ kicker: 'READY TO MAKE TEN?', title: '10을 만들어볼까요?', description: '여러 숫자를 골라 합계를 정확히 10으로 만드세요.\n10번 성공하면 게임이 끝납니다.', primary: '게임 시작', action: startGame, footnote: '1부터 9까지 · 5 × 5 숫자판 · 목표 100점' });
  }
  function goToMain() {
    screenVersion++;
    cancelAnimationFrame(frame);
    modal.close();
    location.assign(new URL('../index.html', location.href).href);
  }
  function select(index) {
    if (modal.open || game?.status !== 'playing') return;
    const clickedAt = performance.now();
    const result = game.select(index);
    if (result.type === 'ignored') return;
    renderBoard();
    playSound(result.type);
    if (result.type === 'selected') {
      $('game-status').textContent = `현재 합계 ${game.sum}. ${10 - game.sum}을 더하면 10입니다.`;
    } else if (result.type === 'matched' || result.type === 'won') {
      result.indices.forEach(i => {
        cells[i].classList.remove('replaced');
        void cells[i].offsetWidth;
        cells[i].classList.add('replaced');
      });
      $('score').classList.remove('flash-score');
      void $('score').offsetWidth;
      $('score').classList.add('flash-score');
      $('game-status').textContent = `정확히 10! ${game.score}점입니다.`;
      if (result.type === 'won') {
        elapsedMs = Math.max(1, Math.floor(clickedAt - startedAt));
        cancelAnimationFrame(frame);
        $('timer').textContent = formatTime(elapsedMs);
        celebrate();
        void finishGame();
      }
    } else if (result.type === 'failed') {
      elapsedMs = Math.floor(clickedAt - startedAt);
      cancelAnimationFrame(frame);
      $('timer').textContent = formatTime(elapsedMs);
      $('game-status').textContent = `합계 ${result.sum}. 10을 넘었습니다.`;
      showModal({ icon: '!', fail: true, kicker: '조금 아깝네요!', title: 'Fail', description: `선택한 숫자의 합계가 ${result.sum}입니다.\n10을 넘으면 게임이 끝납니다.`, primary: 'Again?', action: startGame });
    }
  }
  function showModal({ icon = '10', fail = false, kicker = '', title, description = '', primary = '', action = null, secondary = '메인 화면', onSecondary = goToMain, result = false, footnote = '' }) {
    $('modal-icon').textContent = icon;
    $('modal-icon').classList.toggle('fail', fail);
    $('modal-kicker').textContent = kicker;
    $('modal-title').textContent = title;
    $('modal-description').textContent = description;
    $('result').hidden = !result;
    $('result-time').textContent = formatTime(elapsedMs);
    $('name-form').hidden = true;
    $('save-record').disabled = false;
    $('player-name').disabled = false;
    $('modal-message').textContent = '';
    $('primary').textContent = primary;
    $('primary').hidden = !primary;
    $('primary').disabled = false;
    $('secondary').textContent = secondary;
    $('secondary').hidden = !secondary;
    $('secondary').disabled = false;
    $('modal-footnote').textContent = footnote;
    $('modal-footnote').hidden = !footnote;
    modalAction = action; secondaryAction = onSecondary;
    if (!modal.open) modal.showModal();
    if (primary) $('primary').focus({ preventScroll: true });
  }
  async function fetchJSON(options = {}) {
    const response = await fetch(api, { ...options, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    let data;
    try { data = await response.json(); } catch { throw new Error('기록 서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.'); }
    if (!response.ok) throw new Error(data.error || '기록을 저장하지 못했습니다. 다시 시도해주세요.');
    return data;
  }
  function validRecord(record) {
    return record && typeof record.id === 'string' && typeof record.name === 'string' && Number.isSafeInteger(record.elapsedMs) && record.elapsedMs > 0 && Number.isSafeInteger(record.createdAt);
  }
  async function loadRecords() {
    $('refresh').disabled = true;
    try {
      if (localMode) {
        const raw = JSON.parse(localStorage.getItem(storageKey) || '[]');
        records = sortRecords(Array.isArray(raw) ? raw.filter(validRecord) : []);
        $('storage-status').textContent = '이 브라우저에 기록이 저장됩니다.';
      } else {
        const data = await fetchJSON();
        if (!Array.isArray(data.records)) throw new Error('순위 데이터가 올바르지 않습니다.');
        records = sortRecords(data.records.filter(validRecord));
        $('storage-status').textContent = '전체 방문자의 기록이 저장됩니다.';
      }
      renderRecords();
      return records;
    } catch (error) {
      $('storage-status').textContent = localMode ? '브라우저의 저장소 접근을 허용해주세요.' : '기록 연결 실패 · 새로고침을 눌러주세요.';
      throw error;
    } finally { $('refresh').disabled = false; }
  }
  function renderRecords() {
    $('records').replaceChildren();
    for (let i = 0; i < 10; i++) {
      const record = records[i];
      const row = document.createElement('li');
      row.className = `record${record ? '' : ' empty'}${record?.id === lastSavedId ? ' just-saved' : ''}`;
      const rank = document.createElement('span'); rank.className = 'rank'; rank.textContent = String(i + 1).padStart(2, '0');
      const name = document.createElement('span'); name.className = 'record-name'; name.textContent = record?.name || '—';
      if (record) name.title = record.name;
      const time = document.createElement('span'); time.className = 'record-time'; time.textContent = record ? formatTime(record.elapsedMs) : '—';
      row.append(rank, name, time); $('records').append(row);
    }
  }
  async function finishGame() {
    const finishedRun = runId;
    const version = screenVersion;
    if (rankingBusy === finishedRun) return;
    rankingBusy = finishedRun;
    showModal({ icon: '✓', kicker: '목표 달성!', title: '100점, 성공!', description: '명예의 전당 기록을 확인하고 있어요.', result: true });
    try {
      await loadRecords();
      if (screenVersion !== version) return;
      if (qualifies(records, elapsedMs)) {
        const rank = records.filter(r => r.elapsedMs <= elapsedMs).length + 1;
        $('modal-kicker').textContent = 'NEW BEST TIME';
        $('modal-title').textContent = '명예의 전당 입성!';
        $('modal-description').textContent = `현재 ${rank}위에 해당하는 기록입니다.\n이름을 남겨주세요.`;
        $('name-form').hidden = false;
        $('player-name').value = '';
        try { $('player-name').value = localStorage.getItem('make-ten-player') || ''; } catch {}
        $('player-name').focus({ preventScroll: true });
      } else {
        $('modal-description').textContent = '멋진 도전이었어요.\nTOP 10에 다시 도전해볼까요?';
        $('primary').textContent = 'Again?'; $('primary').hidden = false;
        modalAction = startGame;
        $('primary').focus({ preventScroll: true });
      }
    } catch {
      if (screenVersion !== version) return;
      $('modal-description').textContent = '순위를 불러오지 못했습니다.\n기록을 확인하려면 다시 시도해주세요.';
      $('primary').textContent = '기록 다시 확인'; $('primary').hidden = false;
      modalAction = () => void finishGame();
    } finally { if (rankingBusy === finishedRun) rankingBusy = null; }
  }
  async function saveRecord(event) {
    event.preventDefault();
    if (saving === runId || game?.status !== 'won') return;
    const version = screenVersion;
    const finishedRun = runId;
    const finishedGame = game;
    const finishedTime = elapsedMs;
    const name = $('player-name').value.normalize('NFKC').trim().replace(/\s+/g, ' ');
    if (!name || [...name].length > 16 || /[\p{Cc}\p{Cf}]/u.test(name)) {
      $('modal-message').textContent = '이름을 1~16자로 입력해주세요.';
      $('player-name').focus(); return;
    }
    saving = finishedRun; $('save-record').disabled = true; $('player-name').disabled = true;
    $('modal-message').textContent = '기록을 저장하고 있어요…';
    try {
      const record = { id: finishedRun, name, elapsedMs: finishedTime, createdAt: Date.now() };
      let ranked;
      if (localMode) {
        await loadRecords();
        ranked = records.some(r => r.id === finishedRun) || qualifies(records, finishedTime);
        if (ranked && !records.some(r => r.id === finishedRun)) {
          records = sortRecords([...records, record]);
          localStorage.setItem(storageKey, JSON.stringify(records));
        }
      } else {
        const data = await fetchJSON({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: finishedRun, name, elapsedMs: finishedTime, seed: finishedGame.seed, moves: finishedGame.moves }) });
        records = sortRecords(data.records.filter(validRecord)); ranked = data.ranked;
      }
      lastSavedId = ranked ? finishedRun : '';
      renderRecords();
      try { localStorage.setItem('make-ten-player', name); } catch {}
      if (screenVersion !== version) return;
      $('name-form').hidden = true;
      $('modal-title').textContent = ranked ? '기록 등록 완료!' : '도전 완료!';
      $('modal-description').textContent = ranked ? `${name}님의 기록이 저장되었습니다.` : '새로운 기록이 등록되어 TOP 10 순위가 바뀌었어요.\n다시 도전해볼까요?';
      $('modal-message').textContent = '';
      $('primary').textContent = 'Again?'; $('primary').hidden = false;
      modalAction = startGame;
      $('primary').focus({ preventScroll: true });
    } catch (error) {
      if (screenVersion !== version) return;
      $('modal-message').textContent = error.message || '기록을 저장하지 못했습니다. 다시 시도해주세요.';
    } finally {
      if (saving === finishedRun) saving = null;
      if (screenVersion === version) { $('save-record').disabled = false; $('player-name').disabled = false; }
    }
  }
  function celebrate() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < 32; i++) {
      const particle = document.createElement('i'); particle.className = 'confetti';
      particle.style.left = `${Math.random() * 100}%`;
      particle.style.background = ['#6447f5', '#22c49b', '#f5bd42', '#f382b3'][i % 4];
      particle.style.animationDelay = `${Math.random() * .45}s`;
      document.body.append(particle); setTimeout(() => particle.remove(), 3200);
    }
  }
  $('primary').addEventListener('click', () => modalAction?.());
  $('board-start').addEventListener('click', showStartDialog);
  $('home-link').addEventListener('click', event => { event.preventDefault(); goToMain(); });
  $('header-home').addEventListener('click', event => { event.preventDefault(); goToMain(); });
  $('secondary').addEventListener('click', () => secondaryAction?.());
  $('name-form').addEventListener('submit', saveRecord);
  $('refresh').addEventListener('click', () => void loadRecords().catch(() => {}));
  $('sound').addEventListener('click', () => {
    soundEnabled = !soundEnabled; updateSoundButton();
    try { localStorage.setItem('make-ten-sound', soundEnabled ? 'on' : 'off'); } catch {}
    if (soundEnabled) playSound('matched');
  });
  $('help').addEventListener('click', () => {
    const playing = game?.status === 'playing';
    showModal({ title: '게임 방법', description: '① 숫자를 차례로 눌러 합계 10을 만드세요.\n② 합계가 10이면 선택한 칸이 바뀌고 10점 획득!\n③ 100점에 도달하면 걸린 시간으로 순위에 도전!\n④ 합계가 10을 넘으면 즉시 Fail입니다.', primary: playing ? '게임 계속하기' : '게임 시작', action: playing ? () => modal.close() : startGame, footnote: playing ? '설명을 보는 동안에도 시간은 계속 흐릅니다.' : '선택한 칸을 다시 눌러도 중복으로 더해지지 않습니다.' });
  });
  modal.addEventListener('cancel', event => event.preventDefault());
  window.addEventListener('storage', event => {
    if (localMode && event.key === storageKey) void loadRecords().catch(() => {});
  });
  updateSoundButton(); renderRecords();
  showHome({ focus: false });
})();
