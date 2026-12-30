// 저장소 전체 점검: 허브와 게임 폴더, 공통 틀을 쓰는 게임의 모양과 화면 코드
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { smoke } from './smoke.js';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const folders = readdirSync(new URL('games/', root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const OLD = ['star-dash', 'webcraft']; // common/을 쓰지 않는다
const COMMON = new Set(['best.js', 'menu.js', 'input.js', 'canvas.js', 'random.js', 'stage3d.js', 'search.js']);

test('허브의 링크와 게임 폴더가 하나씩 짝을 이룬다', () => {
  const links = [...read('index.html').matchAll(/<li><a href="\.\/games\/([^"]*)\/"><h3>[^<]+<\/h3><p>[^<]+<\/p><\/a><\/li>/g)].map((m) => m[1]);
  assert.deepEqual([...links].sort(), [...folders].sort());
  assert.equal((read('index.html').match(/<a /g) ?? []).length, links.length, '모양이 다른 링크가 없다');
});

test('game.css는 통째로 레이어 안에 있다. 빌드가 게임의 <style> 뒤에 놓아도 게임이 이긴다', () => {
  assert.match(read('common/game.css').replace(/\/\*[\s\S]*?\*\//g, '').trim(), /^@layer common \{(?:[^{}]*\{[^{}]*\})*\s*\}$/);
});

for (const name of folders.filter((f) => !OLD.includes(f))) {
  test(`${name}: 파일과 메뉴의 모양`, () => {
    const html = read(`games/${name}/index.html`);
    assert.match(html, /<html lang="ko">/);
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1.0">/);
    assert.ok(html.includes('<link rel="stylesheet" href="../../common/game.css">'));
    assert.ok(html.includes('<a href="../../">← 게임 목록</a>'));
    assert.match(html, /<main id="game" inert>/);
    assert.match(html, /<button id="start" type="button" disabled aria-describedby="title message">/);
    assert.match(html, /<button id="restart" type="button" hidden>/);
    assert.match(html, /<button id="pause" type="button" hidden>/);
    for (const id of ['bar', 'hud', 'overlay', 'menu', 'title', 'message']) assert.equal(html.split(`id="${id}"`).length, 2, id);
    for (const [, src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(/^(data:,|\.\.\/\.\.\/(common\/game\.css)?|\.\/src\/main\.js)$/.test(src), src);

    assert.ok(existsSync(new URL(`games/${name}/test/game.test.js`, root)));
    for (const file of readdirSync(new URL(`games/${name}/src/`, root))) {
      const code = read(`games/${name}/src/${file}`);
      for (const [, from] of code.matchAll(/from\s+'([^']+)'/g)) {
        const shared = from.match(/^\.\.\/\.\.\/\.\.\/common\/([\w-]+\.js)$/);
        assert.ok(from === 'three' || from.startsWith('three/addons/') || /^\.\/[\w-]+\.js$/.test(from) || COMMON.has(shared?.[1]), `${file}: ${from}`);
      }
      assert.doesNotMatch(code, /innerHTML|localStorage|console\.|setInterval|AudioContext/, file);
    }
    const rules = read(`games/${name}/src/game.js`);
    assert.doesNotMatch(rules, /\bdocument\b|\bwindow\b|\bDate\b|performance|setTimeout|from 'three/, 'game.js는 화면과 시계를 모른다');
    assert.doesNotMatch(rules.replace(/random = Math\.random/g, ''), /Math\.random/, '난수는 random 인자로만');
  });
  test(`${name}: 화면 코드가 오류 없이 돈다`, () => smoke(new URL(`games/${name}/`, root)));
  test(`${name}: 움직임 줄이기와 세로 화면에서도 돈다`, () => smoke(new URL(`games/${name}/`, root), { calm: true, size: { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 } }));
}
