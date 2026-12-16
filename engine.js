// Game rules: dates, review schedule, streak, numbers and grading. No screen code here.
(function () {
  const GAPS = [1, 3, 7];

  const newState = () => ({
    v: 1, points: 0, streak: { count: 0, last: null }, mistakes: {}, seen: {},
    done: [], skipped: [], lastLessonDay: null, placement: null, draft: null,
    reports: [], casePassed: false, caseBest: null
  });

  const pad = n => String(n).padStart(2, '0');
  const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function addDays(day, n) {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }

  function recordAnswer(s, id, correct, day) {
    const m = s.mistakes[id];
    if (!correct) { s.mistakes[id] = { stage: 0, due: addDays(day, GAPS[0]) }; return 'scheduled'; }
    s.points += 10;
    if (!m || m.due > day) return 'ok';
    m.stage += 1;
    if (m.stage >= GAPS.length) { delete s.mistakes[id]; s.points += 20; return 'cleared'; }
    m.due = addDays(day, GAPS[m.stage]);
    return 'advanced';
  }

  const dueList = (s, day) => Object.keys(s.mistakes)
    .filter(id => s.mistakes[id].due <= day)
    .sort((a, b) => s.mistakes[a].due.localeCompare(s.mistakes[b].due));

  function completeSession(s, day) {
    if (s.streak.last === day) return;
    s.streak.count = s.streak.last === addDays(day, -1) ? s.streak.count + 1 : 1;
    s.streak.last = day;
  }
  const currentStreak = (s, day) =>
    s.streak.last === day || s.streak.last === addDays(day, -1) ? s.streak.count : 0;

  // Small calculator for question templates: + - * / ( ) and variable names.
  function evalExpr(expr, vars) {
    const tok = String(expr).match(/\d+(\.\d+)?|[A-Za-z_]\w*|[-+*/()]/g) || [];
    let i = 0;
    const atom = () => {
      const t = tok[i++];
      if (t === '(') { const v = sum(); i++; return v; }
      if (t === '-') return -atom();
      if (/^\d/.test(t)) return Number(t);
      if (vars && t in vars) return vars[t];
      throw new Error('unknown value ' + t + ' in ' + expr);
    };
    const product = () => {
      let v = atom();
      while (tok[i] === '*' || tok[i] === '/') v = tok[i++] === '*' ? v * atom() : v / atom();
      return v;
    };
    const sum = () => {
      let v = product();
      while (tok[i] === '+' || tok[i] === '-') v = tok[i++] === '+' ? v + product() : v - product();
      return v;
    };
    return Math.round(sum() * 1e6) / 1e6;
  }

  const format = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

  function rollVars(spec, rng = Math.random) {
    const out = {};
    for (const [name, [min, max, step]] of Object.entries(spec || {})) {
      out[name] = min + step * Math.floor(rng() * (Math.floor((max - min) / step) + 1));
    }
    return out;
  }

  // Turns a written question into one with concrete numbers.
  function instantiate(raw, rng = Math.random, shared) {
    const vars = Object.assign({}, shared, rollVars(raw.vars, rng));
    const fill = x => {
      if (typeof x === 'string') return x.replace(/\{([^{}]+)\}/g, (_, e) => format(evalExpr(e, vars)));
      if (Array.isArray(x)) return x.map(fill);
      return x;
    };
    const q = {};
    for (const [k, v] of Object.entries(raw)) if (k !== 'vars') q[k] = fill(v);
    if (q.t === 'num') q.a = evalExpr(raw.a, vars);
    if (q.t === 'je') q.l = raw.l.map(([acc, side, amt]) => [acc, side, evalExpr(amt, vars)]);
    q.values = vars;
    return q;
  }

  function parseNumber(text) {
    const clean = String(text)
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/٫/g, '.').replace(/[,\s٬،]/g, '').replace(/[()]/g, '');
    return clean === '' ? NaN : Number(clean);
  }

  // Picks the version seen least, and never the one shown last time.
  function pickVariant(s, skill, rng = Math.random) {
    const hist = s.seen[skill.id] || [];
    const count = i => hist.filter(h => h === i).length;
    let pool = skill.variants.map((_, i) => i);
    if (pool.length > 1) pool = pool.filter(i => i !== hist[hist.length - 1]);
    const least = Math.min(...pool.map(count));
    pool = pool.filter(i => count(i) === least);
    return pool[Math.floor(rng() * pool.length)];
  }
  function noteVariant(s, id, i) {
    s.seen[id] = (s.seen[id] || []).concat(i).slice(-12);
  }

  // Response shapes: mc = chosen original index; num = number; match/sort = mistakes count / choices;
  // je = lines [account, side, amount]; flag = chosen row indexes.
  function grade(q, r) {
    if (r === null || r === undefined) return false;
    if (q.t === 'mc') return r === 0;
    if (q.t === 'num') return Math.abs(r - q.a) < 0.005;
    if (q.t === 'match') return r === 0;
    if (q.t === 'sort') return q.i.every((item, i) => r[i] === item[2]);
    if (q.t === 'flag') return q.r.every((row, i) => !!row[2] === r.includes(i));
    if (q.t === 'je') {
      const net = lines => lines.reduce((m, [a, side, v]) => {
        const k = a + '|' + side; m[k] = (m[k] || 0) + v; return m;
      }, {});
      const want = net(q.l), got = net(r);
      const keys = new Set([...Object.keys(want), ...Object.keys(got)]);
      return [...keys].every(k => Math.abs((want[k] || 0) - (got[k] || 0)) < 0.005);
    }
    return false;
  }

  async function loadContent(getJson) {
    const [accounts, terms, placement, w1, w2, w3, w4, kase] = await Promise.all(
      ['accounts', 'terms', 'placement', 'week1', 'week2', 'week3', 'week4', 'case']
        .map(n => getJson('content/' + n + '.json')));
    return { accounts, terms, placement, lessons: [...w1, ...w2, ...w3, ...w4], kase };
  }

  window.Engine = {
    GAPS, newState, today, addDays, recordAnswer, dueList, completeSession, currentStreak,
    evalExpr, format, rollVars, instantiate, parseNumber, pickVariant, noteVariant, grade, loadContent
  };
})();
