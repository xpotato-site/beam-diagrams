{
  const { solveBeam, fields } = globalThis[Symbol.for('beam-reactions.model')];
  const el = id => document.getElementById(id);
  const defaults = { L: 6, P: 12, a: 2, w: 3 };
  const ids = { L: 'span', P: 'point-load', a: 'position', w: 'distributed' };
  const results = ['reaction-a', 'reaction-b', 'max-moment', 'max-location', 'probe-x', 'probe-shear-left', 'probe-shear-right', 'probe-moment'];
  const probe = el('probe');
  let beam = null;
  let x = 0;
  let followsLoad = true;

  function fmt(n) {
    if (!n) return '0';
    if (Math.abs(n) >= 1e6 || Math.abs(n) < .001) {
      const [mantissa, exponent] = n.toExponential(4).split('e');
      return `${Number(mantissa)}e${Number(exponent)}`;
    }
    return String(Number(n.toPrecision(6)));
  }
  function distance(v) {
    const s = fmt(v);
    return v !== beam.L && s === fmt(beam.L) ? String(v) : s;
  }
  function show(id, value, unit = '') {
    const node = el(id);
    node.textContent = typeof value === 'number' ? `${fmt(value)} ${unit}`.trim() : value;
    node.title = typeof value === 'number' ? `${value} ${unit}`.trim() : value;
  }
  function invalid(error) {
    beam = null;
    for (const id of results) show(id, '—');
    if (error.field) el(ids[error.field]).setAttribute('aria-invalid', 'true');
    el('status').className = 'bad';
    el('status').textContent = error.message;
    probe.disabled = el('at-load').disabled = true;
    probe.max = '0'; probe.value = '0'; probe.setAttribute('aria-valuetext', '計算不可');
    for (const id of ['fbd', 'shear', 'moment']) el(id).replaceChildren();
    el('plots').hidden = true; el('plot-empty').hidden = false;
  }

  const ns = 'http://www.w3.org/2000/svg';
  function svgNode(parent, tag, attrs, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }
  function line(s, x1, y1, x2, y2, cls) { svgNode(s, 'line', { x1, y1, x2, y2, class: cls }); }
  function path(s, d, cls) { svgNode(s, 'path', { d, class: cls }); }
  function label(s, x, y, value, anchor = 'middle') { svgNode(s, 'text', { x, y, 'text-anchor': anchor }, value); }
  function canvas(id, width, title, desc) {
    const s = el(id);
    s.replaceChildren(); s.setAttribute('viewBox', `0 0 ${width} ${s.getAttribute('height')}`);
    svgNode(s, 'title', { id: `${id}-title` }, title);
    svgNode(s, 'desc', { id: `${id}-desc` }, desc);
    return s;
  }
  function arrow(s, px, from, to, head, cls, solid = false) {
    const base = to - Math.sign(to - from) * head;
    line(s, px, from, px, solid ? base : to, cls);
    const d = `M ${px-head*.58} ${base} L ${px} ${to} L ${px+head*.58} ${base}`;
    if (solid) svgNode(s, 'path', { d: d+' Z', fill: 'var(--load)' });
    else path(s, d, cls);
  }
  function freeBody(g) {
    const { L, P, a, w, RA, RB } = beam;
    const { width, left, right, px } = g;
    const s = canvas('fbd', width, '梁の自由物体図', `左端 A はピン、右端 B はローラー。P=${P} kN、a=${a} m、全長の w=${w} kN/m。上向き反力は A が ${RA} kN、B が ${RB} kN。梁の下の破線は検査断面 x=${distance(x)} m。`);
    if (w > 0) {
      line(s, left, 38, right, 38, 'distributed');
      const count = Math.max(3, Math.floor((right-left)/27));
      for (let i=0; i<=count; i++) arrow(s, left+(right-left)*i/count, 38, 59, 5, 'distributed');
    }
    if (P > 0) {
      const p = px(a); arrow(s, p, 17, 62, 10, 'point', true);
      label(s, p, 12, 'P');
    }
    line(s, left, 64, right, 64, 'beam');
    for (const [p, roller, force, name] of [[left,false,RA,'A'],[right,true,RB,'B']]) {
      path(s, `M ${p} 66 l -9 13 h 18 Z`, 'support');
      if (roller) for (const offset of [-5,5]) svgNode(s, 'circle', { cx: p+offset, cy: 83, r: 3, class: 'support' });
      const floor = roller ? 88 : 82;
      line(s, p-12, floor, p+12, floor, 'support');
      for (const offset of [-7,0,7]) line(s, p+offset, floor, p+offset-4, floor+4, 'support');
      if (force > 0) arrow(s, p, 112, floor+7, 6, 'reaction');
      label(s, roller ? p+8 : p-8, 126, name, roller ? 'start' : 'end');
    }
    const sectionX = px(x);
    const nearSupport = Math.min(sectionX-left, right-sectionX) < 17;
    // At a support, start below the reaction arrow so both symbols stay legible.
    line(s, sectionX, nearSupport ? 115 : 67, sectionX, 126, 'guide-line');
    line(s, sectionX-4, 126, sectionX+4, 126, 'section-cap');
  }
  function axes(s, g, base, top, bottom, textY) {
    const { left, right, px } = g;
    line(s, left, top, left, bottom, 'axis'); line(s, left, base, right, base, 'axis');
    line(s, px(x), top, px(x), bottom, 'guide-line');
    label(s, left-5, base+4, '0', 'end');
    for (const u of [0, beam.L]) {
      const p = px(u); line(s, p, bottom, p, bottom+4, 'tick');
      label(s, p, textY, fmt(u), u === 0 ? 'start' : 'end');
    }
    if (beam.P > 0 && beam.a > 0 && beam.a < beam.L) {
      const p = px(beam.a), text = `a=${distance(beam.a)}`;
      line(s, p, bottom, p, bottom+4, 'tick');
      const room = text.length*3.5+7;
      if (p-left > room+8 && right-p > room+fmt(beam.L).length*7) label(s, p, textY, text);
    }
  }
  function draw() {
    if (!beam) return;
    const { L, segments, maxMoment, maxLocation } = beam;
    const scale = Math.max(...segments.flatMap(t => [Math.abs(t.v0),Math.abs(t.v1)]));
    const width = Math.max(160, el('plots').clientWidth);
    const left = Math.max(24, 7*Math.max(fmt(-scale).length,fmt(maxMoment).length)+8), right = width-17;
    const px = u => left+(u/L)*(right-left);
    const g = { width, left, right, px };
    freeBody(g);
    const v = canvas('shear', width, 'せん断力図', '各区間は直線です。梁内の集中荷重点では線を分け、直前の値を左側欄、直後の値を右側欄で読みます。破線は検査断面です。');
    axes(v,g,48,9,87,106);
    const vy = val => scale ? 48-34*(val/scale) : 48;
    if (scale) { label(v,left-5,18,fmt(scale),'end'); label(v,left-5,86,fmt(-scale),'end'); }
    let vd = '';
    for (const t of segments) vd += `M ${px(t.start)} ${vy(t.v0)} L ${px(t.end)} ${vy(t.v1)} `;
    path(v,vd,'curve');
    let jump = '';
    if (beam.P > 0 && x === beam.a && x > 0 && x < L) {
      const limits = beam.at(x);
      const before = vy(limits.left), after = vy(limits.right);
      jump = 'compact';
      if (Math.abs(after-before) >= 14) {
        const p = px(x);
        svgNode(v, 'rect', { x:p-4, y:before-4, width:8, height:8, class:'limit-mark' });
        path(v, `M ${p} ${after-6} l 5 9 h -10 Z`, 'limit-mark');
        jump = 'pair';
      }
    }
    el('plots').dataset.jump = jump;
    const m = canvas('moment', width, '曲げモーメント図', `両支点でゼロ。最大 ${fmt(maxMoment)} kN·m、${maxLocation === null ? '全区間で同じ値' : `白丸は最大位置 x=${distance(maxLocation)} m`}。破線は検査断面です。`);
    axes(m,g,80,9,80,100);
    const my = ratio => 80-64*ratio;
    if (maxMoment) label(m,left-5,20,fmt(maxMoment),'end');
    let md = `M ${left} 80`;
    for (const t of segments) {
      const p0=px(t.start), p1=px(t.end);
      if (!maxMoment) { md += ` L ${p1} 80`; continue; }
      const y0=t.m0/maxMoment, y1=t.m1/maxMoment;
      const control=(y0+y1)/2+2*(t.bow/maxMoment);
      md += ` Q ${(p0+p1)/2} ${my(control)} ${p1} ${my(y1)}`;
    }
    path(m,md,'curve');
    el('peak-key').hidden = maxLocation === null;
    if (maxLocation !== null) svgNode(m,'circle',{ cx:px(maxLocation), cy:my(1), r:3.5, class:'peak-dot' });
  }

  function inspect(next, follow) {
    try {
      const values = beam.at(next);
      x = next; followsLoad = follow;
      probe.value = String(x); probe.setAttribute('aria-valuetext', `${x} m`);
      const { P, a, L } = beam;
      const shownX = distance(x);
      const sameLabel = P !== 0 && a > 0 && a < L && x !== a && shownX === distance(a);
      const readout = el('probe-x');
      readout.textContent = sameLabel ? `${x} m（a の${x < a ? '左' : '右'}）` : `${shownX} m`;
      readout.style.overflowWrap = sameLabel ? 'anywhere' : '';
      readout.title = `${x} m`;
      show('probe-shear-left', values.left ?? '梁外', 'kN');
      show('probe-shear-right', values.right ?? '梁外', 'kN');
      show('probe-moment', values.moment, 'kN·m');
      draw();
    } catch (error) { invalid(error); }
  }
  function update() {
    for (const id of Object.values(ids)) el(id).removeAttribute('aria-invalid');
    try {
      const data = {};
      for (const [key,id] of Object.entries(ids)) {
        const input = el(id), n = input.valueAsNumber;
        if (!Number.isFinite(n) || (n === 0 && /[1-9]/.test(input.value.toLowerCase().split('e')[0]))) {
          throw Object.assign(new RangeError(`${fields[key]} に表現できる数値を入力してください。`), { field:key });
        }
        data[key] = n;
      }
      beam = solveBeam(data);
      probe.max = String(beam.L); probe.disabled = el('at-load').disabled = false;
      el('status').className = ''; el('status').textContent = '計算済み';
      show('reaction-a',beam.RA,'kN'); show('reaction-b',beam.RB,'kN');
      show('max-moment',beam.maxMoment,'kN·m');
      show('max-location',beam.maxLocation === null ? '全区間' : `${distance(beam.maxLocation)} m`);
      if (beam.maxLocation !== null) el('max-location').title = `${beam.maxLocation} m`;
      el('plot-empty').hidden = true; el('plots').hidden = false;
      inspect(followsLoad ? beam.a : Math.min(x,beam.L), followsLoad);
    } catch (error) { invalid(error); }
  }
  for (const id of Object.values(ids)) el(id).addEventListener('input', update);
  el('reset').addEventListener('click', () => {
    for (const [key,id] of Object.entries(ids)) el(id).value = String(defaults[key]);
    followsLoad = true; update();
  });
  el('at-load').addEventListener('click', () => inspect(beam.a,true));
  probe.addEventListener('input', () => inspect(probe.valueAsNumber,false));
  probe.addEventListener('keydown', event => {
    const steps = { ArrowLeft:-1, ArrowDown:-1, ArrowRight:1, ArrowUp:1, PageDown:-10, PageUp:10 };
    if (!(event.key in steps) && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const fraction = Math.min(1,Math.max(0,x/beam.L+(steps[event.key] || 0)/100));
    inspect(event.key === 'Home' ? 0 : event.key === 'End' ? beam.L : fraction*beam.L,false);
  });
  new ResizeObserver(draw).observe(el('plots'));
  update();
}
