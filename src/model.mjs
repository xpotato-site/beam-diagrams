{
  const fields = Object.freeze({ L:'支間 L', P:'集中荷重 P', a:'載荷位置 a', w:'等分布荷重 w' });
  function rangeError() { throw new RangeError('この条件では計算精度または数値範囲を超えます。入力の大きさを変更してください。'); }
  function finite(n) { if (!Number.isFinite(n)) rangeError(); return n === 0 ? 0 : n; }
  function product(u,v) {
    const n = finite(u*v);
    if (!n && u !== 0 && v !== 0) rangeError();
    return n;
  }
  function reject(field, message) { throw Object.assign(new RangeError(message), { field }); }

  function solveBeam({ L, P, a, w }) {
    for (const [key,n] of Object.entries({ L,P,a,w })) {
      if (!Number.isFinite(n)) reject(key,`${fields[key]} に有限の数値を入力してください。`);
    }
    if (L <= 0) reject('L','支間 L は 0 m より大きくしてください。');
    if (P < 0) reject('P','集中荷重 P は 0 kN 以上にしてください。');
    if (a < 0 || a > L) reject('a','載荷位置 a は 0 m から支間 L までの範囲です。');
    if (w < 0) reject('w','等分布荷重 w は 0 kN/m 以上にしてください。');
    const center=L/2, totalW=product(w,L), halfW=product(totalW,.5);
    if (center*2 !== L) rangeError();
    finite(P+totalW);
    // Compute each lever arm directly, including L-a for a load close to B.
    function share(d) {
      if (!d || !P) return 0;
      if (d === L) return P;
      const ratio=d/L;
      if (ratio >= 2.2250738585072014e-308) return product(P,ratio);
      const rate=P/L;
      if (Number.isFinite(rate) && rate > 0) return product(rate,d);
      const n=finite((P*d)/L);
      if (!n) rangeError();
      return n;
    }
    const pointA=share(L-a), pointB=share(a);
    const RA=finite(pointA+halfW), RB=finite(pointB+halfW);
    function moment(x) {
      if (x === 0 || x === L) return 0;
      const d=L-x;
      const point=x <= a ? product(pointA,x) : product(pointB,d);
      // w*x*(L-x)/2, with the longer lever multiplied first.
      const distributed=product(product(w,Math.max(x,d))*.5,Math.min(x,d));
      return finite(point+distributed);
    }
    function shear(x,before) {
      return finite(product(w,center-x)+(before ? pointA : -pointB));
    }
    function at(x) {
      if (!Number.isFinite(x) || x < 0 || x > L) throw new RangeError('検査断面 x が梁の範囲外です。');
      return { left:x === 0 ? null : shear(x,x <= a), right:x === L ? null : shear(x,x < a), moment:moment(x) };
    }
    const inside=P > 0 && a > 0 && a < L;
    const cuts=inside ? [0,a,L] : [0,L];
    const segments=cuts.slice(1).map((end,i) => {
      const start=cuts[i], first=at(start), last=at(end), d=end-start;
      // Vertical distance between the parabola and its chord at mid-interval.
      return { start,end,v0:first.right,v1:last.left,m0:first.moment,m1:last.moment,bow:finite((w*d*.5)*(d*.25)) };
    });
    if (inside && segments[0].v1 <= segments[1].v0) rangeError();
    const candidates=[0,a,L];
    if (w > 0) {
      // Equivalent to RA/w and (RA-P)/w. An overflowing offset is outside its interval.
      const before=center+pointA/w, after=center-pointB/w;
      if (before >= 0 && before <= a) candidates.push(before);
      if (after >= a && after <= L) candidates.push(after);
    }
    let maxMoment=0, maxLocation=null;
    if (w > 0 || inside) {
      for (const x of candidates) {
        const m=moment(x);
        if (m >= maxMoment) { maxMoment=m; maxLocation=x; }
      }
      if (!maxMoment) rangeError();
    }
    return { L,P,a,w,RA,RB,maxMoment,maxLocation,segments,at };
  }
  // Shared by the ES module entry, the file-URL loader and the Node tests.
  globalThis[Symbol.for('beam-reactions.model')] = Object.freeze({ solveBeam,fields });
}
