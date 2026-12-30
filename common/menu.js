// 시작·일시정지·끝 메뉴와 키 입력. 게임은 menu.playing일 때만 진행한다.
const $ = (id) => document.getElementById(id);
const REFLEX = 400; // 판이 끝난 직후의 누름은 게임을 하던 손이므로 무시한다 (ms)

// start(): 새 판(또는 다음 단계). 부를 때 메뉴는 이미 닫혀 있다
// pause(): 멈추기 직전. 기록을 저장하고 메뉴에 보일 글을 돌려준다
// resume(): 이어서 하기 직후. 초점을 판으로 되돌릴 때 쓴다
// key(code, repeat): 진행 중에 키를 누를 때마다
// auto: 창을 떠나면 멈춘다. 턴제는 false
export function createMenu({ start, pause = () => '', resume = () => {}, key = () => {}, auto = true }) {
  const overlay = $('overlay'), game = $('game'), startButton = $('start'), restartButton = $('restart'), pauseButton = $('pause');
  const keys = new Set(); // 누르고 있는 키의 code
  let state = 'ready', openedAt = 0, session = 0;
  let early = false; // 마지막 누름이 끝나기 전이나 직후에 시작됐다

  function open(next, title, message, label) {
    state = next;
    openedAt = performance.now();
    keys.clear(); // 창을 바꾸면 keyup이 오지 않는다
    $('title').textContent = title;
    $('message').textContent = message;
    startButton.textContent = label;
    restartButton.hidden = next !== 'paused';
    pauseButton.hidden = true;
    overlay.hidden = false;
    game.inert = true; // 메뉴 뒤의 판에 초점과 클릭이 가지 않게
    startButton.focus();
  }
  function play(callback) {
    state = 'playing';
    session++;
    document.activeElement?.blur(); // 감춘 시작 버튼에 초점이 남으면 Space가 게임에 오지 않는다
    overlay.hidden = true;
    game.inert = false;
    pauseButton.hidden = false;
    callback();
  }
  function stop() {
    if (state === 'playing') open('paused', pauseButton.textContent, pause(), '계속하기');
  }
  function press(code, repeat) {
    keys.add(code);
    key(code, repeat);
  }

  startButton.addEventListener('click', () => play(state === 'paused' ? resume : start));
  restartButton.addEventListener('click', () => play(start));
  pauseButton.addEventListener('click', stop);
  // 버튼과 목록 링크보다 먼저 듣는다
  overlay.addEventListener('click', (e) => {
    const ignore = state === 'over' && (early || performance.now() - openedAt < REFLEX);
    early = false;
    if (ignore) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (ignore || !e.target.closest('button, a, label, input, select')) startButton.focus(); // 빈 곳을 눌러도 Enter가 듣게
  }, true);
  const mark = () => { early = state === 'playing' || performance.now() - openedAt < REFLEX; };
  window.addEventListener('pointerdown', mark, true);

  if (auto) {
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop); // 뒤로 가기로 복원돼도 멈춘 상태다
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  }

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // 브라우저 단축키
    const action = e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter';
    if (!e.repeat) mark();
    if (action && e.repeat) e.preventDefault(); // 누르고 있던 키가 버튼을 다시 누르지 않게
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.repeat) return;
      if (state === 'playing') stop();
      else if (state === 'paused') play(resume);
      return;
    }
    if (state !== 'playing') return;
    if (action && e.target.closest?.('button, a')) return; // 초점이 있는 버튼의 click에 맡긴다
    if (action || e.code.startsWith('Arrow')) e.preventDefault(); // 스크롤 막기
    press(e.code, e.repeat);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.key === 'Meta') keys.clear(); // macOS는 Meta를 누른 동안 뗀 키의 keyup을 주지 않는다
  });

  // 화면 버튼 <button data-key="ArrowLeft">은 그 키를 누르고 있는 것과 같다
  game.addEventListener('pointerdown', (e) => {
    const button = e.target.closest('[data-key]');
    if (!button || state !== 'playing' || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    button.addEventListener('lostpointercapture', () => keys.delete(button.dataset.key), { once: true });
    press(button.dataset.key, false);
  });
  game.addEventListener('click', (e) => { // 키보드나 보조 기술로 누름. 손가락과 마우스는 위에서 처리했다
    const button = e.target.closest('[data-key]');
    if (!button || state !== 'playing' || e.detail !== 0) return;
    press(button.dataset.key, false);
    keys.delete(button.dataset.key);
  });
  // 마우스로 누른 버튼에 초점이 남으면 Space가 그 버튼을 다시 누른다
  game.addEventListener('mousedown', (e) => { if (e.target.closest('[data-key], #pause')) e.preventDefault(); });
  game.addEventListener('contextmenu', (e) => e.preventDefault()); // 길게 누르기

  startButton.textContent = '시작';
  startButton.disabled = false;
  startButton.focus();

  return {
    keys,
    get playing() { return state === 'playing'; },
    get session() { return session; }, // 메뉴를 닫을 때마다 바뀐다
    end(title, message, label = '다시 시작') { open('over', title, message, label); },
  };
}
