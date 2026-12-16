// Screens. Game rules live in engine.js, questions live in content/.
(function () {
  const E = window.Engine;
  const KEY = 'sidra-ledger-v1';
  const root = document.getElementById('app');
  let C, S, skills, session = null;

  const RANKS = [['Manager', 'مدير'], ['Senior Manager', 'مدير أول'], ['Director', 'مدير إدارة'],
    ['GM of Financial Audit', 'مدير عام المراجعة المالية'], ['Audit Committee member', 'عضو لجنة المراجعة']];
  const AREAS = { classify: ['Classifying accounts', 'تصنيف الحسابات'], drcr: ['Debit and credit', 'المدين والدائن'],
    statements: ['Financial statements', 'القوائم المالية'], ratios: ['Ratios', 'النسب المالية'] };
  const SKIP_WEEK = { classify: 1, drcr: 2 };
  const TERMS_ID = 'terms';

  // ---------- small helpers ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false)
      el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const bi = (en, ar, cls) => h('span', { class: 'bi ' + (cls || '') },
    h('span', { class: 'en', lang: 'en', dir: 'ltr' }, en), h('span', { class: 'ar', lang: 'ar', dir: 'rtl' }, ar));
  const b = (pair, cls) => bi(pair[0], pair[1], cls);
  const button = (en, ar, onclick, cls) => h('button', { type: 'button', class: cls || '', onclick }, bi(en, ar));
  const card = (...kids) => h('section', { class: 'card' }, ...kids);
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const day = () => E.today();

  function show(...kids) { root.replaceChildren(...kids.flat().filter(Boolean)); window.scrollTo(0, 0); }
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return Object.assign(E.newState(), s); } catch (e) { /* start fresh */ }
    return E.newState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { alert('Could not save progress. تعذر حفظ التقدم.'); }
  }
  const header = (en, ar) => h('header', {}, button('‹ Home', 'الرئيسية', home, 'link'), h('h1', {}, bi(en, ar)));
  const rank = () => S.casePassed ? 1 : 0;

  const lessonById = id => C.lessons.find(l => l.id === id);
  const nextLesson = () => C.lessons.find(l => !S.done.includes(l.id) && !S.skipped.includes(l.id));
  const lessonsFinished = () => !nextLesson();

  function termsSkill() {
    const pick = () => shuffle(C.terms).slice(0, 4).map(t => [t[0], t[1]]);
    return { id: TERMS_ID, variants: [0, 1, 2].map(() => ({ t: 'match', q: ['Match each term with its Arabic.', 'طابق كل مصطلح مع مقابله العربي.'], p: pick() })) };
  }
  const getSkill = id => id === TERMS_ID ? termsSkill() : skills[id];

  // ---------- question screen ----------
  // Renders one question; calls done(correct) when the person presses Next.
  function askQuestion(q, opts) {
    const box = h('div', { class: 'question' });
    const answerArea = h('div', { class: 'answers' });
    let answered = false;

    function finish(response, reveal) {
      if (answered) return;
      answered = true;
      const correct = E.grade(q, response);
      answerArea.querySelectorAll('button, input, select').forEach(x => { x.disabled = true; });
      const note = opts.record(correct);
      if (opts.silent) { opts.next(correct); return; }
      const fb = card(
        h('h2', { class: correct ? 'good' : 'bad' }, correct ? bi('Correct', 'صحيح') : bi('Not this time', 'ليس هذه المرة')),
        !correct && reveal ? h('div', { class: 'reveal' }, reveal()) : null,
        q.why ? b(q.why) : null,
        q.aud ? h('div', { class: 'aud' }, bi('Auditor\'s angle', 'زاوية المراجع', 'tag'), b(q.aud)) : null,
        q.unsure ? h('div', { class: 'unsure' }, bi('⚠ Check this', '⚠ نقطة للتحقق', 'tag'), b(q.unsure)) : null,
        q.ref ? h('p', { class: 'ref' }, 'Reference: ' + q.ref) : null,
        note ? b(note, 'sched') : null);
      const next = button('Next', 'التالي', () => opts.next(correct), 'primary');
      box.append(fb, next, reportControl(q, opts.id));
      fb.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const RENDER = {
      mc() {
        shuffle(q.o.map((o, i) => i)).forEach(i => {
          const btn = h('button', { type: 'button', class: 'option' }, b(q.o[i]));
          btn.addEventListener('click', () => {
            btn.classList.add(i === 0 ? 'good' : 'bad');
            finish(i, () => [bi('Right answer:', 'الإجابة الصحيحة:', 'tag'), b(q.o[0])]);
          });
          answerArea.append(btn);
        });
        if (opts.dontKnow) answerArea.append(button('I don\'t know', 'لا أعرف', () => finish(null), 'option quiet'));
      },
      num() {
        const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Your answer', placeholder: 'Number · الرقم' });
        const check = () => { const n = E.parseNumber(input.value); if (!Number.isNaN(n)) finish(n, () => [bi('Right answer:', 'الإجابة الصحيحة:', 'tag'), h('strong', {}, E.format(q.a))]); };
        input.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
        answerArea.append(input, button('Check', 'تحقق', check, 'primary'));
        if (opts.dontKnow) answerArea.append(button('I don\'t know', 'لا أعرف', () => finish(null), 'option quiet'));
      },
      match() {
        let picked = null, wrong = 0, left = q.p.length;
        const cell = (i, side) => {
          const btn = h('button', { type: 'button', class: 'option', lang: side ? 'ar' : 'en', dir: side ? 'rtl' : 'ltr' }, q.p[i][side]);
          btn.addEventListener('click', () => {
            if (!side) { if (picked) picked.btn.classList.remove('picked'); picked = { i, btn }; btn.classList.add('picked'); return; }
            if (!picked) return;
            if (picked.i === i) {
              [picked.btn, btn].forEach(x => { x.classList.remove('picked'); x.classList.add('good'); x.disabled = true; });
              picked = null;
              if (--left === 0) finish(wrong, () => bi('Some pairs needed a second try.', 'بعض الأزواج احتاجت محاولة ثانية.'));
            } else { wrong++; btn.classList.add('bad'); setTimeout(() => btn.classList.remove('bad'), 600); }
          });
          return btn;
        };
        answerArea.append(h('div', { class: 'match' },
          h('div', {}, shuffle(q.p.map((_, i) => i)).map(i => cell(i, 0))),
          h('div', {}, shuffle(q.p.map((_, i) => i)).map(i => cell(i, 1)))));
      },
      sort() {
        const choice = q.i.map(() => null);
        const check = button('Check', 'تحقق', () => finish(choice, () => q.i.map(it => h('p', {}, bi(it[0] + ' → ' + q.b[it[2]][0], it[1] + ' ← ' + q.b[it[2]][1])))), 'primary');
        check.disabled = true;
        shuffle(q.i.map((_, i) => i)).forEach(i => {
          const row = h('div', { class: 'row' }, b(q.i[i]));
          const chips = h('div', { class: 'chips' }, q.b.map((bk, k) => {
            const chip = h('button', { type: 'button', class: 'chip' }, b(bk));
            chip.addEventListener('click', () => {
              choice[i] = k;
              chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('picked', c === chip));
              check.disabled = choice.includes(null);
            });
            return chip;
          }));
          row.append(chips);
          answerArea.append(row);
        });
        answerArea.append(check);
      },
      flag() {
        const chosen = new Set();
        shuffle(q.r.map((_, i) => i)).forEach(i => {
          const btn = h('button', { type: 'button', class: 'option', 'aria-pressed': 'false' }, b(q.r[i]));
          btn.addEventListener('click', () => {
            chosen.has(i) ? chosen.delete(i) : chosen.add(i);
            btn.classList.toggle('picked', chosen.has(i));
            btn.setAttribute('aria-pressed', String(chosen.has(i)));
          });
          answerArea.append(btn);
        });
        answerArea.append(button('Check', 'تحقق', () => {
          if (chosen.size) finish([...chosen], () => [bi('Should be flagged:', 'البنود المطلوب تحديدها:', 'tag'), ...q.r.filter(r => r[2]).map(r => h('p', {}, b(r)))]);
        }, 'primary'));
      },
      je() {
        const names = shuffle([...new Set([...q.l.map(l => l[0]), ...(q.ch || [])])]);
        const lines = h('div', {});
        const addLine = () => {
          const select = h('select', { 'aria-label': 'Account' }, h('option', { value: '' }, 'Account · الحساب'),
            names.map(a => h('option', { value: a }, C.accounts[a][0] + ' · ' + C.accounts[a][1])));
          const dr = h('button', { type: 'button', class: 'chip' }, bi('Debit', 'مدين'));
          const cr = h('button', { type: 'button', class: 'chip' }, bi('Credit', 'دائن'));
          const row = h('div', { class: 'row line' }, select, h('div', { class: 'chips' }, dr, cr),
            h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Amount · المبلغ', 'aria-label': 'Amount' }));
          [[dr, 'D'], [cr, 'C']].forEach(([btn, side]) => btn.addEventListener('click', () => {
            row.dataset.side = side; dr.classList.toggle('picked', side === 'D'); cr.classList.toggle('picked', side === 'C');
          }));
          lines.append(row);
        };
        addLine(); addLine();
        const message = h('p', { class: 'bad', 'aria-live': 'polite' });
        answerArea.append(lines, button('+ Add a line', 'أضف سطرًا', addLine, 'link'), message,
          button('Check', 'تحقق', () => {
            const out = []; let incomplete = false;
            lines.querySelectorAll('.line').forEach(row => {
              const acc = row.querySelector('select').value, text = row.querySelector('input').value, side = row.dataset.side;
              if (!acc && !text && !side) return;
              const amount = E.parseNumber(text);
              if (!acc || !side || Number.isNaN(amount)) incomplete = true; else out.push([acc, side, amount]);
            });
            if (incomplete || !out.length) { message.textContent = 'Each line needs an account, a side and an amount. أكمل الحساب والطرف والمبلغ.'; return; }
            message.textContent = '';
            finish(out, () => [bi('Right entry:', 'القيد الصحيح:', 'tag'), ...q.l.map(([a, s, v]) =>
              h('p', {}, bi((s === 'D' ? 'Debit ' : 'Credit ') + C.accounts[a][0] + ' ' + E.format(v), (s === 'D' ? 'مدين: ' : 'دائن: ') + C.accounts[a][1] + ' ' + E.format(v))))]);
          }, 'primary'));
      }
    };

    box.append(card(b(q.q, 'prompt')), answerArea);
    RENDER[q.t]();
    return box;
  }

  function reportControl(q, id) {
    const wrap = h('div', { class: 'report' });
    wrap.append(button('⚑ Report this question', 'أبلغ عن هذا السؤال', () => {
      const text = h('textarea', { rows: '3', placeholder: 'What is wrong? · ما الخطأ؟' });
      wrap.replaceChildren(text, button('Save report', 'احفظ البلاغ', () => {
        S.reports.push({ date: day(), id: id || '', question: q.q[0], note: text.value.trim() });
        save();
        wrap.replaceChildren(bi('Saved. Find it under Settings.', 'حُفظ البلاغ. تجده في الإعدادات.'));
      }));
    }, 'link'));
    return wrap;
  }

  // ---------- placement test ----------
  function placement() {
    if (!S.draft) { S.draft = { i: 0, right: [] }; save(); }
    const i = S.draft.i;
    if (i >= C.placement.length) return finishPlacement();
    const raw = C.placement[i];
    const q = E.instantiate(raw);
    show(
      h('header', {}, button('‹ Stop', 'إيقاف', welcome, 'link'), h('h1', {}, bi(`Question ${i + 1} of 20`, `السؤال ${i + 1} من 20`))),
      h('progress', { max: '20', value: String(i) }),
      askQuestion(q, { id: 'placement-' + i, silent: true, dontKnow: true, record: c => { S.draft.right[i] = c; }, next: () => { S.draft.i = i + 1; save(); placement(); } }),
      reportControl(q, 'placement-' + i));
  }

  function finishPlacement() {
    const scores = { classify: 0, drcr: 0, statements: 0, ratios: 0 };
    C.placement.forEach((q, i) => { if (S.draft.right[i]) scores[q.area]++; });
    S.placement = { date: day(), scores };
    S.draft = null; save();
    results();
  }

  function skipToggle(area) {
    const week = SKIP_WEEK[area];
    if (!week || S.placement.scores[area] < 5) return null;
    const ids = C.lessons.filter(l => l.week === week).map(l => l.id);
    const on = () => ids.every(id => S.skipped.includes(id) || S.done.includes(id));
    const wrap = h('div', {});
    const draw = () => wrap.replaceChildren(on()
      ? button(`Week ${week} skipped. Tap to study it`, `تم تخطي الأسبوع ${week}. اضغط لدراسته`, () => { S.skipped = S.skipped.filter(id => !ids.includes(id)); save(); draw(); }, 'chip picked')
      : button(`You've mastered this. Skip week ${week}`, `أتقنت هذا. تخطَّ الأسبوع ${week}`, () => { S.skipped = [...new Set([...S.skipped, ...ids])]; save(); draw(); }, 'chip'));
    draw();
    return wrap;
  }

  function results() {
    show(header('Your starting point', 'نقطة انطلاقك'),
      Object.entries(S.placement.scores).map(([area, n]) => card(b(AREAS[area], 'tag'),
        h('p', { class: 'big' }, n + ' / 5'), h('progress', { max: '5', value: String(n) }),
        n <= 2 ? bi('We build this from the ground up.', 'سنبنيها من الأساس.') : n < 5 ? bi('A base to build on. Gaps remain.', 'أساس جيد وتبقى ثغرات.') : bi('Solid.', 'متين.'),
        skipToggle(area))),
      card(bi('Statements and ratios are taught in Levels 2 and 3. These scores are your baseline.', 'القوائم والنسب تُدرَّس في المستويين 2 و3، وهذه درجتك المرجعية.')),
      button('Go to my game', 'إلى لعبتي', home, 'primary'));
  }

  // ---------- daily session ----------
  function startSession(withLesson) {
    const lesson = withLesson ? nextLesson() : null;
    session = { lesson, elapsed: 0, phase: 'review', phaseStart: 0, review: E.dueList(S, day()), asked: {}, answered: 0, right: 0, startPoints: S.points, mistakes: [] };
    session.timer = setInterval(() => {
      if (document.visibilityState === 'visible') session.elapsed++;
      const clock = document.getElementById('clock');
      if (clock) clock.textContent = mmss(session.elapsed);
    }, 1000);
    step();
  }
  const mmss = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  function stopSession() { if (session) clearInterval(session.timer); session = null; }

  function sessionHeader(en, ar) {
    return h('header', {}, button('✕ Leave', 'خروج', () => {
      if (confirm('Leave now? This session will not count.\nالخروج الآن؟ لن تُحتسب هذه الجلسة.')) { stopSession(); home(); }
    }, 'link'), h('span', { id: 'clock', class: 'clock' }, mmss(session.elapsed)), h('h1', {}, bi(en, ar)));
  }

  function toPhase(phase) { session.phase = phase; session.phaseStart = session.elapsed; step(); }

  // Practice mixes today's ideas, a term match, then earlier ideas seen least.
  function nextPracticeId() {
    const count = id => session.asked[id] || 0;
    const today = session.lesson ? session.lesson.skills.map(k => k.id) : [];
    const earlier = C.lessons.filter(l => S.done.includes(l.id) && (!session.lesson || l.id !== session.lesson.id))
      .flatMap(l => l.skills.map(k => k.id)).filter(id => !S.mistakes[id]);
    // Ideas whose versions all carry numbers can repeat more often: the figures change each time.
    const todayCap = id => skills[id].variants.every(v => v.vars) ? 6 : 3;
    const least = (ids, cap) => shuffle(ids.filter(id => count(id) < cap(id)))
      .sort((a, c) => count(a) - count(c) || (S.seen[a] || []).length - (S.seen[c] || []).length)[0];
    const fromToday = () => least(today, todayCap), fromEarlier = () => least(earlier, () => 2);
    const termsLeft = count(TERMS_ID) < 4 && !S.mistakes[TERMS_ID];
    const n = session.practiceCount = (session.practiceCount || 0) + 1;
    if (n % 4 === 0 && termsLeft) return TERMS_ID;
    const fresh = today.find(id => !count(id));
    if (fresh) return fresh;
    return (n % 2 ? fromToday() : fromEarlier()) || fromToday() || fromEarlier() || (termsLeft ? TERMS_ID : null);
  }

  function step() {
    const s = session;
    if (s.phase === 'review') {
      if (!s.review.length || s.elapsed - s.phaseStart >= 180) return toPhase(s.lesson ? 'lesson' : 'practice');
      return ask(s.review.shift(), 'Past mistakes', 'أخطاء سابقة', true);
    }
    if (s.phase === 'lesson') {
      const l = s.lesson;
      return show(sessionHeader('Today\'s lesson', 'درس اليوم'), card(h('h2', {}, b(l.title))), lessonBody(l),
        button('Practise it', 'لنتدرب', () => toPhase('practice'), 'primary'));
    }
    const budget = Math.max(300, 480 - s.phaseStart);
    const id = s.elapsed - s.phaseStart >= budget ? null : nextPracticeId();
    if (!id) return summary();
    ask(id, 'Practice', 'التدريب', false);
  }

  const lessonBody = l => [
    card(bi('Think of it like this', 'تخيلها هكذا', 'tag'), b(l.analogy)),
    card(bi('The rule', 'القاعدة', 'tag'), b(l.rule)),
    card(bi('Example', 'مثال', 'tag'), b(l.example), h('p', { class: 'ref' }, 'Reference: ' + l.ref))];

  function ask(id, en, ar, isReview) {
    const skill = getSkill(id);
    if (!skill) { delete S.mistakes[id]; save(); return step(); }
    const variant = E.pickVariant(S, skill);
    const q = E.instantiate(skill.variants[variant]);
    if (!q.ref) q.ref = skill.ref || (C.lessons.find(l => l.skills.includes(skill)) || {}).ref;
    session.asked[id] = (session.asked[id] || 0) + 1;
    show(sessionHeader(en, ar), askQuestion(q, {
      id: id + '#' + variant,
      record(correct) {
        E.noteVariant(S, id, variant);
        const outcome = E.recordAnswer(S, id, correct, day());
        session.answered++; if (correct) session.right++;
        save();
        const due = S.mistakes[id] && S.mistakes[id].due;
        if (outcome === 'scheduled') return [`This idea comes back on ${due}, in a new form.`, `تعود هذه الفكرة يوم ${due} بصيغة جديدة.`];
        if (outcome === 'advanced') return [`Good. Next check on ${due}.`, `أحسنت. المراجعة القادمة يوم ${due}.`];
        if (outcome === 'cleared') return ['Three in a row. This mistake is cleared.', 'ثلاث مرات متتالية. أُغلق هذا الخطأ.'];
        return null;
      },
      next: step
    }));
  }

  function summary() {
    const s = session;
    if (s.lesson && !S.done.includes(s.lesson.id)) { S.done.push(s.lesson.id); S.lastLessonDay = day(); }
    E.completeSession(S, day()); save();
    const gained = S.points - s.startPoints;
    stopSession();
    show(header('Session done', 'انتهت الجلسة'),
      card(h('p', { class: 'big' }, `${s.right} / ${s.answered}`), bi('correct answers', 'إجابات صحيحة'),
        h('p', {}, `+${gained} points · نقطة`), h('p', {}, `🔥 ${E.currentStreak(S, day())} day streak · سلسلة الأيام`), bi(mmss(s.elapsed) + ' minutes', 'دقيقة')),
      button('See what comes back', 'ما الذي سيعود', comingBack),
      button('Home', 'الرئيسية', home, 'primary'));
  }

  // ---------- home and other screens ----------
  function welcome() {
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
    show(h('h1', { class: 'title' }, bi('Sidra Ledger', 'دفتر السدرة')),
      card(bi('Sidra Co. is a made-up Saudi company. You will learn accounting by running its books.', 'السدرة شركة سعودية متخيلة، وستتعلم المحاسبة من خلال دفاترها.')),
      iphone && !standalone ? card(bi('First: add this to your Home Screen', 'أولًا: أضف اللعبة إلى الشاشة الرئيسية', 'tag'),
        bi('Tap Share, then "Add to Home Screen". Open it from the new icon. Progress made here in Safari does not move with it.', 'اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتحها من الأيقونة. التقدم هنا في سفاري لا ينتقل معها.')) : null,
      card(bi('Start with 20 questions. No score is bad. Tap "I don\'t know" instead of guessing.', 'ابدأ بعشرين سؤالًا. لا توجد درجة سيئة، واختر «لا أعرف» بدل التخمين.')),
      button(S.draft && S.draft.i ? 'Continue the test' : 'Start the placement test', S.draft && S.draft.i ? 'أكمل الاختبار' : 'ابدأ اختبار تحديد المستوى', placement, 'primary'),
      button('Restore a backup', 'استعادة نسخة احتياطية', settings, 'link'));
  }

  function home() {
    stopSession();
    if (!S.placement) return welcome();
    const due = E.dueList(S, day()).length;
    const next = nextLesson();
    const doneToday = S.lastLessonDay === day();
    const studied = C.lessons.filter(l => S.done.includes(l.id) || S.skipped.includes(l.id)).length;
    show(h('h1', { class: 'title' }, bi('Sidra Ledger', 'دفتر السدرة')),
      card(bi('Your rank', 'رتبتك', 'tag'), h('p', { class: 'big' }, b(RANKS[rank()])),
        h('ol', { class: 'ladder' }, RANKS.map((r, i) => h('li', { class: i === rank() ? 'here' : i < rank() ? 'past' : '' }, b(r)))),
        h('div', { class: 'stats' },
          h('div', {}, h('strong', {}, '★ ' + S.points), bi('points', 'النقاط')),
          h('div', {}, h('strong', {}, '🔥 ' + E.currentStreak(S, day())), bi('day streak', 'أيام متتالية')),
          h('div', {}, h('strong', {}, studied + '/27'), bi('lessons', 'الدروس')))),
      card(bi(`Mistakes due today: ${due}`, `أخطاء مستحقة اليوم: ${due}`),
        next && !doneToday ? [b(next.title, 'tag'), button('Start today\'s 10 minutes', 'ابدأ دقائق اليوم العشر', () => startSession(true), 'primary')]
          : [doneToday ? bi('Today\'s lesson is done. Well earned.', 'أنهيت درس اليوم.') : bi('All lessons studied.', 'أنهيت كل الدروس.'),
            button('Review and practise', 'مراجعة وتدريب', () => startSession(false), 'primary'),
            next ? button('Start the next lesson now', 'ابدأ الدرس التالي الآن', () => startSession(true)) : null]),
      button('🔁 Coming back', 'أخطاء ستعود', comingBack),
      button('📚 Lessons', 'الدروس', lessons),
      button('🔍 Detective case', 'قضية المحقق', detective),
      button('🔤 Words', 'المصطلحات', words),
      button('⚙ Backup and settings', 'النسخ الاحتياطي والإعدادات', settings),
      button('Placement scores', 'درجات تحديد المستوى', results, 'link'));
  }

  function comingBack() {
    const list = Object.entries(S.mistakes).sort((a, c) => a[1].due.localeCompare(c[1].due));
    const label = id => {
      if (id === TERMS_ID) return ['Term matching', 'مطابقة المصطلحات'];
      const l = C.lessons.find(x => x.skills.some(k => k.id === id));
      return l ? l.title : [id, id];
    };
    const example = id => id === TERMS_ID || !skills[id] ? null : E.instantiate(skills[id].variants[(S.seen[id] || [0]).slice(-1)[0]]).q;
    const sample = id => { const q = example(id); return q ? b(q, 'ref') : null; };
    show(header('Coming back', 'أخطاء ستعود'),
      card(bi('A mistake returns after 1, 3 and 7 days, in a new form. Answer all three and it is cleared.', 'يعود الخطأ بعد يوم ثم 3 ثم 7 أيام بصيغة جديدة. أجب الثلاثة فيُغلق.')),
      list.length ? list.map(([id, m]) => card(b(label(id), 'tag'), sample(id),
        h('p', {}, m.due <= day() ? 'Due now · مستحق الآن' : `Returns ${m.due} · يعود`), h('p', { class: 'ref' }, `Check ${m.stage + 1} of 3 · المراجعة ${m.stage + 1} من 3`)))
        : card(bi('Nothing waiting. Mistakes from your sessions appear here.', 'لا شيء بانتظارك. تظهر هنا أخطاء جلساتك.')));
  }

  function lessons() {
    const names = [['Week 1 · Equation and account types', 'الأسبوع 1 · المعادلة وأنواع الحسابات'], ['Week 2 · Debit, credit, ledger, trial balance', 'الأسبوع 2 · القيود والأستاذ وميزان المراجعة'],
      ['Week 3 · Accruals and prepayments', 'الأسبوع 3 · الاستحقاقات والمقدمات'], ['Week 4 · Depreciation', 'الأسبوع 4 · الاستهلاك']];
    show(header('Lessons', 'الدروس'), names.map((n, w) => card(b(n, 'tag'),
      C.lessons.filter(l => l.week === w + 1).map(l => h('button', { type: 'button', class: 'option', onclick: () => readLesson(l) },
        bi(`${S.done.includes(l.id) ? '✓ ' : S.skipped.includes(l.id) ? '↷ ' : ''}Day ${l.day} · ${l.title[0]}`, `اليوم ${l.day} · ${l.title[1]}`))))));
  }
  function readLesson(l) {
    show(header('Lesson ' + l.day, 'الدرس ' + l.day), card(h('h2', {}, b(l.title))), lessonBody(l), button('Back to lessons', 'العودة للدروس', lessons));
  }

  function words() {
    show(header('Words', 'المصطلحات'),
      card(bi('✓ = checked against SOCPA\'s IFRS glossary. The others are common Saudi usage, not yet checked.', '✓ = مطابق لقائمة مصطلحات الهيئة للمعايير الدولية. البقية استعمال شائع لم يُتحقق منه بعد.')),
      card(C.terms.map(t => h('div', { class: 'word' }, bi((t[2] ? '✓ ' : '') + t[0], t[1])))));
  }

  // ---------- detective case ----------
  function detective() {
    const k = C.kase;
    const counts = lessonsFinished();
    show(header('Detective case', 'قضية المحقق'), card(h('h2', {}, b(k.title)), b(k.story)),
      card(counts ? bi('Pass with 80% (4 of 5) to be promoted.', 'اجتزها بنسبة 80% (4 من 5) لتترقى.')
        : bi('You have lessons left. You can try it now, but it only counts for promotion after them.', 'ما زالت لديك دروس. يمكنك التجربة الآن، لكن الترقية بعد إنهائها.'),
        S.caseBest !== null ? bi(`Best so far: ${S.caseBest}%`, `أفضل نتيجة: ${S.caseBest}%`) : null),
      button('Open the books', 'افتح الدفاتر', () => playCase(E.rollVars(k.vars), 0, 0, counts), 'primary'));
  }
  function playCase(vars, i, right, counts) {
    const k = C.kase;
    const books = E.instantiate({ books: k.books }, Math.random, vars).books;
    if (i >= k.questions.length) {
      const pct = Math.round(right / k.questions.length * 100);
      const passed = pct >= 80;
      S.caseBest = Math.max(S.caseBest || 0, pct);
      const promoted = passed && counts && !S.casePassed;
      if (promoted) { S.casePassed = true; S.points += 100; }
      save();
      return show(header('Case closed', 'أُغلقت القضية'), card(h('p', { class: 'big' }, pct + '%'),
        promoted ? bi('Promoted to Senior Manager.', 'ترقيت إلى مدير أول.') : passed ? bi('Passed.', 'اجتزت.') : bi('Below 80%. Review and try again with new numbers.', 'أقل من 80%. راجع وأعد المحاولة بأرقام جديدة.')),
        button('Home', 'الرئيسية', home, 'primary'));
    }
    const q = E.instantiate(k.questions[i], Math.random, vars);
    let ok = false;
    show(header(`Case · ${i + 1} of ${k.questions.length}`, `القضية · ${i + 1} من ${k.questions.length}`),
      card(bi('The books', 'الدفاتر', 'tag'), books.map(x => h('div', { class: 'entry' }, b(x)))),
      askQuestion(q, { id: 'case-' + i, record: c => { ok = c; return null; }, next: () => playCase(vars, i + 1, right + (ok ? 1 : 0), counts) }));
  }

  // ---------- backup and settings ----------
  async function backup() {
    const file = new File([JSON.stringify(S)], `sidra-backup-${day()}.json`, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { /* closed the share sheet */ }
      return;
    }
    const a = h('a', { href: URL.createObjectURL(file), download: file.name });
    document.body.append(a); a.click(); a.remove();
  }
  async function restore(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
    if (!data || data.v !== 1 || !data.mistakes || !data.streak) return alert('That file is not a backup from this game.\nهذا الملف ليس نسخة احتياطية من اللعبة.');
    if (!confirm('Replace the progress on this phone with the backup?\nاستبدال التقدم الحالي بالنسخة الاحتياطية؟')) return;
    S = Object.assign(E.newState(), data); save(); home();
  }
  function settings() {
    const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: e => e.target.files[0] && restore(e.target.files[0]) });
    const reports = S.reports.map(r => `${r.date} [${r.id}] ${r.question}\n  → ${r.note || '(no note)'}`).join('\n\n');
    show(header('Backup and settings', 'النسخ الاحتياطي والإعدادات'),
      card(bi('Your progress lives only on this phone. Back it up every week: choose "Save to Files".', 'تقدمك محفوظ في هذا الجوال فقط. انسخه أسبوعيًا واختر «حفظ في الملفات».'),
        button('Back up my progress', 'انسخ تقدمي', backup, 'primary'),
        button('Restore from a backup', 'استعد من نسخة', () => picker.click()), picker),
      card(bi(`Reported questions: ${S.reports.length}`, `الأسئلة المبلغ عنها: ${S.reports.length}`, 'tag'),
        S.reports.length ? [h('pre', { class: 'ref' }, reports), button('Copy reports', 'انسخ البلاغات', async () => {
          try { await navigator.clipboard.writeText(reports); alert('Copied. Paste it in our chat.\nتم النسخ. الصقه في المحادثة.'); }
          catch (e) { alert('Press and hold the text to copy it.\nاضغط مطولًا على النص لنسخه.'); }
        })] : null),
      card(button('Erase all progress', 'امسح كل التقدم', () => {
        if (confirm('Erase everything on this phone? This cannot be undone.\nمسح كل شيء؟ لا يمكن التراجع.')) { S = E.newState(); save(); welcome(); }
      }, 'link')));
  }

  // ---------- start ----------
  (async function () {
    try {
      C = await E.loadContent(p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); }));
    } catch (e) {
      return show(card(bi('Could not load the questions. Connect to the internet and open again.', 'تعذر تحميل الأسئلة. اتصل بالإنترنت وأعد الفتح.')));
    }
    skills = Object.fromEntries(C.lessons.flatMap(l => l.skills).map(k => [k.id, k]));
    S = load();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    home();
  })();
})();
