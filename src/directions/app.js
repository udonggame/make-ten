(() => {
  'use strict';
  const { Game, DIRECTIONS, validateRounds, totalOf, formatTime, formatScore, sortRecords, qualifies } = DirectionGameCore;
  const $ = id => document.getElementById(id);
  const modal = $('modal');
  const localMode = location.protocol === 'file:';
  const apiPath = '/api/direction-leaderboard';
  const storageKey = 'direction-reaction-best-v1';
  const labels = { north: '북', east: '동', south: '남', west: '서' };
  const keys = { ArrowUp: 'north', ArrowRight: 'east', ArrowDown: 'south', ArrowLeft: 'west' };
  const heldKeys = new Set();
  let game = new Game();
  let records = [];
  let runId = '';
  let version = 0;
  let frame = 0;
  let roundTimer = 0;
  let primaryAction = null;
  let checking = null;
  let saving = null;
  let savedId = '';

  const active = () => ['flashing', 'waiting', 'between'].includes(game.phase);
  function id() { return crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; }
  function renderBoard() {
    for (const direction of DIRECTIONS) {
      const tile = $(direction);
      const cue = game.phase === 'waiting' && direction === game.target;
      const correct = ['between', 'won'].includes(game.phase) && direction === game.target;
      tile.classList.toggle('flash', game.phase === 'flashing' && direction === game.highlight);
      tile.classList.toggle('cue', cue);
      tile.classList.toggle('correct', correct);
      tile.classList.toggle('wrong', game.phase === 'failed' && direction === game.target);
      tile.textContent = cue ? '지금!' : labels[direction];
      tile.disabled = !['flashing', 'waiting'].includes(game.phase);
      tile.setAttribute('aria-label', `${labels[direction]}쪽${cue ? ', 고정 신호' : ''}`);
    }
    $('help').disabled = active();
  }
  function renderResults() {
    $('round').textContent = `${game.round} / 5`;
    $('total-time').textContent = formatTime(game.totalMs);
    $('score').textContent = formatScore(game.totalMs);
    $('round-results').replaceChildren();
    for (let i = 0; i < 5; i++) {
      const item = document.createElement('li');
      const result = game.rounds[i];
      item.className = `round-result${result ? ' completed' : ''}`;
      const round = document.createElement('span'); round.textContent = `${i + 1}회`;
      const time = document.createElement('strong'); time.textContent = result ? formatTime(result.reactionMs) : '—';
      item.append(round, time); $('round-results').append(item);
    }
  }
  function status(label, message, type = '') {
    $('phase-label').textContent = label;
    $('phase-label').className = type;
    $('status').textContent = message;
  }
  function frameLoop() {
    if (game.phase !== 'flashing') return;
    const previous = game.phase;
    if (game.tick(performance.now())) renderBoard();
    if (previous !== game.phase && game.phase === 'waiting') status('지금!', '노란색으로 고정된 칸의 방향키를 누르세요.', 'go');
    if (game.phase === 'flashing') frame = requestAnimationFrame(frameLoop);
  }
  function beginRound() {
    if (!game.begin(performance.now())) return;
    status('신호 대기', '빠르게 바뀌는 불빛을 기다리세요. 아직 누르면 안 됩니다.');
    renderBoard(); renderResults();
    frame = requestAnimationFrame(frameLoop);
  }
  function startGame() {
    version++; cancelAnimationFrame(frame); clearTimeout(roundTimer);
    modal.close();
    game = new Game(); runId = id();
    $('start-controls').hidden = true;
    beginRound();
    $('start').blur?.();
  }
  function showModal({ title, description, kicker = '', icon = '+', fail = false, primary = '', action = null, result = false }) {
    $('modal-title').textContent = title;
    $('modal-description').textContent = description;
    $('modal-kicker').textContent = kicker;
    $('modal-icon').textContent = icon;
    $('modal-icon').classList.toggle('fail', fail);
    $('result').hidden = !result;
    $('result-score').textContent = formatScore(game.totalMs);
    $('result-time').textContent = `5회 합계 ${formatTime(game.totalMs)} × 100`;
    $('name-form').hidden = true;
    $('save-record').disabled = false; $('player-name').disabled = false;
    $('modal-message').textContent = '';
    $('primary').textContent = primary; $('primary').hidden = !primary;
    primaryAction = action;
    if (!modal.open) modal.showModal();
    if (primary) $('primary').focus({ preventScroll: true });
  }
  function showStart() {
    showModal({ title: '고정되는 순간을 잡으세요.', kicker: '동서남북', description: '2초 동안 네 칸이 빠르게 번쩍입니다.\n한 칸이 노란색으로 고정되면 그 방향키를 누르세요.\n일찍 누르거나 틀린 방향을 누르면 Fail입니다.\n5회 반응시간의 합계(초) × 100, 낮을수록 좋습니다.', primary: '게임 시작', action: startGame });
  }
  function choose(direction) {
    if (modal.open) return;
    const result = game.input(direction, performance.now());
    if (result.type === 'ignored') return;
    cancelAnimationFrame(frame);
    renderBoard(); renderResults();
    if (result.type === 'failed') {
      const message = result.reason === 'early' ? '노란색으로 고정되기 전에 눌렀습니다.\n고정 신호를 본 뒤 방향키를 눌러주세요.' : '고정된 칸과 다른 방향을 눌렀습니다.\n다시 도전해볼까요?';
      status('Fail', result.reason === 'early' ? '너무 빨랐어요. 고정 신호를 기다려주세요.' : '방향이 달랐어요.', 'bad');
      showModal({ title: 'Fail', description: message, kicker: '다시 도전해보세요', icon: '!', fail: true, primary: 'Again?', action: startGame });
    } else if (result.type === 'correct') {
      status('정확해요!', `${game.round}회 반응시간 ${formatTime(result.reactionMs)} · 다음 라운드를 준비합니다.`);
      const current = version;
      roundTimer = setTimeout(() => { if (version === current) beginRound(); }, 650);
    } else if (result.type === 'won') {
      status('5회 성공!', `합계 ${formatTime(game.totalMs)}, 점수 ${formatScore(game.totalMs)}점입니다.`);
      void finishGame();
    }
  }
  function validRecord(record) {
    return record && typeof record.id === 'string' && typeof record.name === 'string' && validateRounds(record.rounds) && Number.isSafeInteger(record.totalMs) && totalOf(record.rounds) === record.totalMs && Number.isSafeInteger(record.createdAt);
  }
  async function request(options = {}) {
    const response = await fetch(apiPath, { ...options, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    let data;
    try { data = await response.json(); } catch { throw new Error('기록 서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.'); }
    if (!response.ok) throw new Error(data.error || '기록을 저장하지 못했습니다.');
    return data;
  }
  async function loadRecords() {
    $('refresh').disabled = true;
    try {
      if (localMode) {
        const raw = JSON.parse(localStorage.getItem(storageKey) || '[]');
        records = sortRecords(Array.isArray(raw) ? raw.filter(validRecord) : []);
        $('storage-status').textContent = '이 브라우저에 기록이 저장됩니다.';
      } else {
        const data = await request();
        if (!Array.isArray(data.records)) throw new Error('순위 데이터가 올바르지 않습니다.');
        records = sortRecords(data.records.filter(validRecord));
        $('storage-status').textContent = '전체 방문자의 기록이 저장됩니다.';
      }
      renderRecords(); return records;
    } catch (error) {
      $('storage-status').textContent = '기록 연결 실패 · 새로고침을 눌러주세요.';
      throw error;
    } finally { $('refresh').disabled = false; }
  }
  function renderRecords() {
    $('records').replaceChildren();
    for (let i = 0; i < 10; i++) {
      const record = records[i];
      const row = document.createElement('li'); row.className = `record${record ? '' : ' placeholder'}${record?.id === savedId ? ' just-saved' : ''}`;
      const rank = document.createElement('span'); rank.className = 'rank'; rank.textContent = String(i + 1).padStart(2, '0');
      const name = document.createElement('span'); name.className = 'record-name'; name.textContent = record?.name || '—'; if (record) name.title = record.name;
      const value = document.createElement('span'); value.className = 'record-value'; value.textContent = record ? formatScore(record.totalMs) : '—';
      if (record) { const time = document.createElement('small'); time.textContent = formatTime(record.totalMs); value.append(time); }
      row.append(rank, name, value); $('records').append(row);
    }
  }
  async function finishGame() {
    const current = version, finishedId = runId;
    if (checking === finishedId) return;
    checking = finishedId;
    showModal({ title: '다섯 번 모두 성공!', description: '명예의 전당 기록을 확인하고 있어요.', kicker: '동서남북', icon: '✓', result: true });
    try {
      await loadRecords();
      if (version !== current) return;
      if (qualifies(records, game.totalMs)) {
        const rank = records.filter(record => record.totalMs <= game.totalMs).length + 1;
        $('modal-title').textContent = '명예의 전당 입성!';
        $('modal-kicker').textContent = 'NEW BEST TIME';
        $('modal-description').textContent = `현재 ${rank}위에 해당하는 기록입니다.\n이름을 남겨주세요.`;
        $('name-form').hidden = false;
        $('player-name').value = '';
        try { $('player-name').value = localStorage.getItem('direction-player') || localStorage.getItem('make-ten-player') || ''; } catch {}
        $('player-name').focus({ preventScroll: true });
      } else {
        $('modal-description').textContent = '멋진 도전이었어요.\n더 빠른 기록에 다시 도전해볼까요?';
        $('primary').textContent = 'Again?'; $('primary').hidden = false; primaryAction = startGame;
        $('primary').focus({ preventScroll: true });
      }
    } catch {
      if (version !== current) return;
      $('modal-description').textContent = '순위를 불러오지 못했습니다.\n기록을 확인하려면 다시 시도해주세요.';
      $('primary').textContent = '기록 다시 확인'; $('primary').hidden = false; primaryAction = () => void finishGame();
    } finally { if (checking === finishedId) checking = null; }
  }
  async function saveRecord(event) {
    event.preventDefault();
    if (game.phase !== 'won' || saving === runId) return;
    const name = $('player-name').value.normalize('NFKC').trim().replace(/\s+/g, ' ');
    if (!name || [...name].length > 16 || /[\p{Cc}\p{Cf}]/u.test(name)) { $('modal-message').textContent = '이름을 1~16자로 입력해주세요.'; $('player-name').focus(); return; }
    const current = version, finishedId = runId;
    const record = { id: finishedId, name, rounds: game.rounds.map(round => ({ ...round })), totalMs: game.totalMs, score: game.score, createdAt: Date.now() };
    saving = finishedId;
    $('save-record').disabled = true; $('player-name').disabled = true; $('modal-message').textContent = '기록을 저장하고 있어요…';
    try {
      let ranked;
      if (localMode) {
        await loadRecords();
        ranked = records.some(item => item.id === finishedId) || qualifies(records, record.totalMs);
        if (ranked && !records.some(item => item.id === finishedId)) {
          records = sortRecords([...records, record]); localStorage.setItem(storageKey, JSON.stringify(records));
        }
      } else {
        const data = await request({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: finishedId, name, rounds: record.rounds }) });
        records = sortRecords(data.records.filter(validRecord)); ranked = data.ranked;
      }
      savedId = ranked ? finishedId : ''; renderRecords();
      try { localStorage.setItem('direction-player', name); } catch {}
      if (version !== current) return;
      $('name-form').hidden = true;
      $('modal-title').textContent = ranked ? '기록 등록 완료!' : '도전 완료!';
      $('modal-description').textContent = ranked ? `${name}님의 기록이 저장되었습니다.` : '새로운 기록이 등록되어 TOP 10 순위가 바뀌었어요.';
      $('modal-message').textContent = '';
      $('primary').textContent = 'Again?'; $('primary').hidden = false; primaryAction = startGame;
      $('primary').focus({ preventScroll: true });
    } catch (error) {
      if (version === current) $('modal-message').textContent = error.message || '저장하지 못했습니다. 다시 시도해주세요.';
    } finally {
      if (saving === finishedId) saving = null;
      if (version === current) { $('save-record').disabled = false; $('player-name').disabled = false; }
    }
  }
  for (const direction of DIRECTIONS) {
    $(direction).addEventListener('pointerdown', event => { if (event.button === 0 || event.pointerType !== 'mouse') { event.preventDefault(); choose(direction); } });
    $(direction).addEventListener('click', event => { if (event.detail === 0) choose(direction); });
  }
  document.addEventListener('keydown', event => {
    const direction = keys[event.key];
    if (!direction || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (modal.open || !active()) return;
    event.preventDefault();
    if (event.repeat || heldKeys.has(event.key)) return;
    heldKeys.add(event.key); choose(direction);
  });
  document.addEventListener('keyup', event => heldKeys.delete(event.key));
  window.addEventListener('blur', () => heldKeys.clear());
  window.addEventListener('pagehide', () => { version++; cancelAnimationFrame(frame); clearTimeout(roundTimer); });
  window.addEventListener('storage', event => { if (localMode && event.key === storageKey) void loadRecords().catch(() => {}); });
  $('start').addEventListener('click', showStart);
  $('primary').addEventListener('click', () => primaryAction?.());
  $('help').addEventListener('click', () => { if (!active()) showStart(); });
  $('name-form').addEventListener('submit', saveRecord);
  $('refresh').addEventListener('click', () => void loadRecords().catch(() => {}));
  modal.addEventListener('cancel', event => event.preventDefault());
  renderBoard(); renderResults(); renderRecords();
  void loadRecords().catch(() => {});
})();
