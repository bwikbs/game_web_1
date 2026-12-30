// Web Audio로 합성하는 소리 (오디오 파일 없음).
// 소리마다 노드를 새로 만들지 않는다. 처음에 만든 노드를 계속 울려 두고 음량과 높이만 바꾸므로 쌓이지 않는다.
const KEY = 'star-dash-muted-v1';

export function createSynth(ctx) {
  const master = ctx.createGain(), limit = ctx.createWaveShaper();
  master.gain.value = 0;
  limit.curve = new Float32Array([-0.9, 0, 0.9]); // 0.9배 하고, 잡음이 우연히 크게 겹쳐도 0.9를 넘지 않게 자른다
  master.connect(limit).connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // 음원들 → 저역 필터 → 음량(0에서 시작)
  function voice(...sources) {
    const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    filter.type = 'lowpass';
    gain.gain.value = 0;
    filter.connect(gain).connect(master);
    for (const source of sources) {
      source.connect(filter);
      source.start();
    }
    return { gain: gain.gain, cutoff: filter.frequency };
  }
  function tone(type, frequency) {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    return node;
  }
  function hiss() {
    const node = ctx.createBufferSource();
    node.buffer = noise;
    node.loop = true;
    return node;
  }
  const low = tone('sawtooth', 70), high = tone('sawtooth', 105.6), bell = tone('sine', 1320), thump = tone('sine', 40);
  const engine = voice(low, high), wind = voice(hiss()), star = voice(bell), blast = voice(hiss()), boom = voice(thump);
  star.cutoff.value = 6000;
  boom.cutoff.value = 300;

  // 바로 바꾸면 딱딱거리므로 seconds에 걸쳐 다가간다
  const glide = (param, value, seconds, delay = 0) => param.setTargetAtTime(value, ctx.currentTime + delay, seconds);
  function hit(param, peak, decay) {
    param.cancelScheduledValues(ctx.currentTime);
    glide(param, peak, 0.006);
    glide(param, 0, decay, 0.04);
  }

  return {
    mute: (muted) => glide(master.gain, muted ? 0 : 0.6, 0.02),
    // 새 판이나 재개: 앞서 울리던 폭발과 별 소리를 끊는다
    reset() {
      for (const { gain } of [star, blast, boom]) {
        gain.cancelScheduledValues(ctx.currentTime);
        glide(gain, 0, 0.02);
      }
    },
    // fast: 0(처음 속도)~1(최고 속도), push: 0~1(상하좌우로 움직이는 빠르기)
    fly(fast, push) {
      glide(low.frequency, 70 + 34 * fast + 7 * push, 0.1);
      glide(high.frequency, 105.6 + 51 * fast + 10 * push, 0.1);
      glide(engine.cutoff, 320 + 300 * fast + 160 * push, 0.1);
      glide(engine.gain, 0.1, 0.15);
      glide(wind.cutoff, 400 + 500 * fast + 400 * push, 0.1);
      glide(wind.gain, 0.06 + 0.05 * fast + 0.05 * push, 0.15);
    },
    star() {
      bell.frequency.cancelScheduledValues(ctx.currentTime);
      bell.frequency.setValueAtTime(990, ctx.currentTime);
      bell.frequency.setValueAtTime(1480, ctx.currentTime + 0.07);
      hit(star.gain, 0.17, 0.11);
    },
    crash() {
      glide(engine.gain, 0, 0.05);
      glide(wind.gain, 0, 0.05);
      // 작은 스피커는 낮은 음을 거의 내지 못하므로 200~1500Hz의 잡음이 주가 되게 한다
      hit(blast.gain, 2, 0.34);
      blast.cutoff.setValueAtTime(1500, ctx.currentTime);
      glide(blast.cutoff, 700, 0.3);
      hit(boom.gain, 0.25, 0.3);
      thump.frequency.setValueAtTime(140, ctx.currentTime);
      glide(thump.frequency, 45, 0.2);
    },
  };
}

let ctx, synth, muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* 저장소가 막힌 브라우저 */ }
export const isMuted = () => muted;

export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* 이번 방문 동안만 기억한다 */ }
  play('mute', muted);
}

// 버튼이나 키를 누른 순간에 불러야 브라우저가 소리를 허락한다. 소리를 못 내도 게임은 계속된다
export function startSound() {
  try {
    ctx ??= new AudioContext();
    synth ??= createSynth(ctx);
    synth.reset();
    synth.mute(muted);
    ctx.resume().catch(() => {});
  } catch { /* Web Audio가 없거나 막힌 환경 */ }
}

// 소리를 모두 그 자리에서 멈춘다. 아직 켜지는 중(resume 대기)이어도 뒤에 부른 이것이 이긴다
export async function stopSound() {
  try { await ctx?.suspend(); } catch { /* 이미 닫혔다 */ }
}

// 소리에서 난 예외가 게임을 멈추지 않게 한다
function play(name, ...args) {
  try { synth?.[name](...args); } catch { /* 이 소리만 빠진다 */ }
}
export const flySound = (fast, push) => play('fly', fast, push);
export const starSound = () => play('star');
export const crashSound = () => play('crash');
