import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/model.mjs';
const { solveBeam } = globalThis[Symbol.for('beam-reactions.model')];
const base = { L:6,P:12,a:2,w:3 };
const solve = (input = {}) => solveBeam({ ...base,...input });
function close(actual, expected) {
  assert.ok(Math.abs(actual-expected) <= 1e-9*Math.max(1,Math.abs(expected)), `${actual} versus ${expected}`);
}

test('手計算例と集中荷重の両側', () => {
  const b=solve();
  assert.deepEqual([b.RA,b.RB,b.maxMoment,b.maxLocation],[17,13,28,2]);
  assert.deepEqual(b.at(2),{ left:11,right:-1,moment:28 });
  assert.deepEqual(b.segments.map(t=>[t.start,t.end,t.v0,t.v1]),[[0,2,17,11],[2,6,-1,-13]]);
  assert.deepEqual(b.at(0),{ left:null,right:17,moment:0 });
  assert.deepEqual(b.at(6),{ left:-13,right:null,moment:0 });
});

test('等分布荷重のみ、中央集中荷重のみ', () => {
  const u=solve({ L:8,w:2,P:0,a:1 });
  assert.deepEqual([u.RA,u.RB,u.maxMoment,u.maxLocation],[8,8,16,4]);
  assert.equal(u.segments.length,1); assert.equal(u.at(4).left,0);
  const p=solve({ a:3,w:0 });
  assert.deepEqual([p.RA,p.RB,p.maxMoment,p.maxLocation],[6,6,18,3]);
  assert.deepEqual(p.at(3),{ left:6,right:-6,moment:18 });
});

test('支点上の荷重は反力に残り、梁内には跳びを作らない', () => {
  for (const a of [0,6]) {
    for (const w of [0,3]) {
      const b=solve({ a,w });
      assert.deepEqual([b.RA,b.RB],[(a===0?12:0)+3*w,(a===6?12:0)+3*w]);
      assert.deepEqual(b.at(0),{ left:null,right:3*w,moment:0 });
      assert.deepEqual(b.at(6),{ left:w ? -3*w : 0,right:null,moment:0 });
      assert.equal(b.segments.length,1);
      assert.deepEqual([b.maxMoment,b.maxLocation],[4.5*w,w ? 3 : null]);
    }
  }
  const heavy=solve({ P:1e25,a:0,w:2 });
  assert.equal(heavy.at(0).right,6); assert.equal(heavy.at(3).moment,9);
});

test('無載荷では全点が最大値をとる', () => {
  const b=solve({ P:0,w:0 });
  assert.deepEqual([b.RA,b.RB,b.maxMoment,b.maxLocation],[0,0,0,null]);
  assert.deepEqual(b.at(2),{ left:0,right:0,moment:0 });
});

test('支点に近い内点を支点に丸めない', () => {
  for (const a of [1e-16,1-Number.EPSILON/2]) {
    const b=solve({ L:1,P:1,a,w:0 });
    assert.equal(b.segments.length,2); assert.equal(b.maxLocation,a);
    assert.equal(b.maxMoment,a*(1-a));
    assert.equal(b.at(a).left,1-a); assert.equal(b.at(a).right,-a);
    assert.equal(b.at(0).right,1-a); assert.equal(b.at(1).left,-a);
  }
});

test('左右それぞれの区間にある停留点と曲線の中点', () => {
  for (const [a,peak] of [[1,3.75],[7,4.25]]) {
    const b=solve({ L:8,P:4,a,w:2 });
    close(b.maxLocation,peak); close(b.at(peak).left,0);
    close(b.maxMoment,b.RA*peak-peak**2-4*Math.max(0,peak-a));
    for (const t of b.segments) {
      const mid=(t.start+t.end)/2;
      close((t.m0+t.m1)/2+t.bow,b.at(mid).moment);
    }
  }
});

test('つり合い、M の式、荷重点以外で dM/dx = V', () => {
  const b=solve({ L:9,P:14,a:3.7,w:2.4 });
  close(b.RA+b.RB,b.P+b.w*b.L); close(b.RB*b.L,b.P*b.a+b.w*b.L**2/2);
  for (const x of [1,3,4,7.5]) {
    const h=1e-4;
    close(b.at(x).moment,b.RA*x-b.w*x*x/2-b.P*Math.max(0,x-b.a));
    close((b.at(x+h).moment-b.at(x-h).moment)/(2*h),b.at(x).right);
  }
});

test('不正値、演算範囲外、検査断面の範囲外', () => {
  for (const input of [{L:0},{L:-2},{P:-1},{w:-1},{a:-.1},{a:6.01},{L:Infinity},{a:NaN},{P:'12'},{L:1e200,w:1e150},{L:1e200,w:1,P:0},{L:1e-200,a:0,w:1e-200},{L:2,a:1,P:0,w:Number.MIN_VALUE}]) {
    assert.throws(()=>solve(input),RangeError);
  }
  for (const x of [-1,6.01,NaN,Infinity]) assert.throws(()=>solve().at(x),RangeError);
});
