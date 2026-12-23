// node test/window-bounds.test.js : 저장된 창 위치가 지금 모니터 안에 있는지
const assert = require('assert');
const { fitBounds, defaultBounds } = require('../src/window-bounds.js');

const main = { x: 0, y: 0, width: 1920, height: 1040 };
const right = { x: 1920, y: 0, width: 1920, height: 1080 };

// 화면 안에 있으면 그대로
const b = { x: 2500, y: 100, width: 380, height: 560 };
assert.deepStrictEqual(fitBounds(b, [main, right], main), b);
// 두 번째 모니터를 뺐으면 주 모니터 오른쪽 위로, 크기는 그대로
assert.deepStrictEqual(fitBounds({ ...b, width: 500 }, [main], main), { x: 1400, y: 20, width: 500, height: 560 });
// 가장자리에 살짝 걸쳐 둔 것은 그대로 두고, 잡을 수 없을 만큼만 남으면 되돌림
assert.strictEqual(fitBounds({ ...b, x: 1720 }, [main], main).x, 1720);
assert.strictEqual(fitBounds({ ...b, x: 1900 }, [main], main).x, 1520);
// 위 막대가 화면 위로 넘어가면 끌 수 없으므로 되돌림
assert.strictEqual(fitBounds({ ...b, x: 100, y: -300 }, [main], main).y, 20);
// 더 작은 모니터에서는 화면 안에 들어오게 줄임
const small = { x: 0, y: 0, width: 1280, height: 680 };
assert.deepStrictEqual(fitBounds({ x: 3000, y: 0, width: 400, height: 1000 }, [small], small), { x: 860, y: 20, width: 400, height: 640 });
// 저장된 위치가 없거나 이상하면 처음 위치
assert.deepStrictEqual(fitBounds(undefined, [main], main), defaultBounds(main));
assert.deepStrictEqual(fitBounds({ x: null, y: 1, width: 380, height: 560 }, [main], main), defaultBounds(main));
assert.deepStrictEqual(defaultBounds(main), { x: 1520, y: 20, width: 380, height: 560 });
console.log('window-bounds ok');
