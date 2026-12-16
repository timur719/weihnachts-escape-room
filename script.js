/* Weihnachts-Escape-Room: game logic, answer checks, snow, the gingerbread house and the final scene. */
(() => {
  'use strict';
  document.documentElement.classList.add('js');

  /* ================================================================ helpers */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STORE_KEY = 'weihnachts-escape-room-v1';
  const AUTOSTART_KEY = 'weihnachts-escape-room-autostart';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  /** German text, umlauts folded, punctuation removed, lower case. */
  function norm(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/ё/g, 'е')
      .replace(/[„“”"'‚‘’«».,!?;:()\[\]\-–—…/]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  /** Same folding, but case kept (needed to tell nouns from participles). */
  function foldKeepCase(word) {
    return word.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss');
  }
  function tokens(text) {
    return String(text || '').split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean).map(foldKeepCase);
  }
  const hasCyrillic = (t) => /[а-яё]/i.test(t);

  /* ================================================================ grammar heuristics */
  const AUX = new Set(['habe', 'hast', 'hat', 'haben', 'habt', 'bin', 'bist', 'ist', 'sind', 'seid']);
  const NOT_PARTICIPLE = new Set(['gegen', 'geben', 'gehen', 'gelten', 'genauen', 'gerecht', 'gesamten', 'gewinnen', 'geschehen', 'genuegen']);
  const SEP_PREFIX = '(?:ab|an|auf|aus|bei|ein|mit|nach|vor|weg|zu|zurueck|los|her|hin|fern|fest|teil|heim|um|vorbei|dabei|hinaus|heraus|herein|hinein|zusammen|kennen|spazieren|statt|fertig|wieder|weiter|frei|kaputt)';
  const RE_GE = /^ge[a-z]{2,}(?:t|en)$/;
  const RE_SEP = new RegExp('^' + SEP_PREFIX + 'ge[a-z]{2,}(?:t|en)$');
  const RE_IERT = /^[a-z]{3,}iert$/;
  const RE_INSEP = /^(?:be|ver|er|ent|zer|emp|miss|ueber|unter|hinter|wider)[a-z]{2,}(?:t|en)$/;

  function isParticiple(word) {
    if (!/^[a-z]/.test(word)) return false; // nouns are capitalised
    const w = word.toLowerCase();
    if (w.length < 5 || NOT_PARTICIPLE.has(w)) return false;
    return RE_GE.test(w) || RE_SEP.test(w) || RE_IERT.test(w) || RE_INSEP.test(w);
  }
  /** A sentence counts as Perfekt when it has a form of haben/sein and a participle. */
  function sentenceIsPerfekt(sentence) {
    const toks = tokens(sentence);
    const lower = toks.map((t) => t.toLowerCase());
    const hasAux = lower.some((t) => AUX.has(t));
    if (!hasAux) return false;
    // A capitalised first word can still be a participle only in rare cases; check the rest as written.
    return toks.some((t, i) => isParticiple(i === 0 ? t : t));
  }
  function isPerfektQuestion(text) {
    const t = String(text || '').trim();
    if (!t.endsWith('?')) return false;
    if (hasCyrillic(t)) return false;
    if (tokens(t).length < 3) return false;
    return sentenceIsPerfekt(t);
  }

  function splitSentences(text) {
    const matches = String(text || '').match(/[^.!?…]+[.!?…]+/g) || [];
    return matches.map((s) => s.trim()).filter((s) => tokens(s).length >= 2);
  }

  const ADJECTIVES = new Set(('schoen kalt warm gross klein alt jung neu gut schlecht dunkel hell lang kurz laut leise still ruhig gluecklich traurig lustig ' +
    'froehlich muede hungrig rot gruen blau weiss schwarz gelb golden silbern bunt gemuetlich herrlich wunderbar wunderschoen toll super spannend ' +
    'langweilig interessant lecker suess heiss frisch hart weich stark schwach schnell langsam nett freundlich lieb boese klug dumm leer voll hoch ' +
    'tief weit nah spaet frueh sicher gefaehrlich geheim geheimnisvoll magisch festlich feierlich besonder wichtig richtig falsch gruselig seltsam ' +
    'komisch merkwuerdig aufgeregt nervoes aengstlich mutig stolz satt nass trocken glitzernd funkelnd strahlend leuchtend wild sanft zauberhaft ' +
    'eisig frostig winterlich herzlich schrecklich furchtbar perfekt riesig winzig huebsch teuer billig krank gesund reich arm fremd bekannt ' +
    'beruehmt einsam fantastisch phantastisch unglaublich bequem sauber schmutzig duester klar echt neugierig ueberrascht wach kuehl glatt rosa ' +
    'lila braun grau prima cool schick mild fein zart knusprig dick duenn schwer leicht frei offen fertig bereit froh zufrieden enttaeuscht ' +
    'wuetend verrueckt ehrlich farbig gefroren verschneit beleuchtet laengst gemeinsam bitter scharf weise lebendig himmlisch traumhaft ' +
    'friedlich kalte neue alte grosse kleine schoene letzte naechste erste ganze halbe ' +
    'dunkl teur saur hoh naeh groess aelt jueng kaelt waerm laeng kuerz staerk schwaech haert aerm besser best rund schlimm ' +
    'eiskalt riesengross allein kaputt elegant sympathisch romantisch nervig traumhaft wunderbar sauer edel edl lecker gruselig').split(/\s+/));
  const ADJ_ENDINGS = ['', 'e', 'en', 'er', 'es', 'em', 'ere', 'eren', 'erer', 'eres', 'erem', 'ste', 'sten', 'ster', 'stes', 'stem', 'este', 'esten', 'ester', 'estes', 'estem'];
  const ADJ_SUFFIX = /(?:ig|lich|isch|bar|sam|los|haft|voll|end)(?:e|en|er|es|em)?$/;
  const NOT_ADJ = new Set(['zwischen', 'wenig', 'wenige', 'wenigen', 'zwanzig', 'dreissig', 'vierzig', 'fuenfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig',
    'endlich', 'ploetzlich', 'eigentlich', 'hoffentlich', 'natuerlich', 'wirklich', 'tausend', 'waehrend', 'irgend', 'ziemlich', 'moeglich']);

  function adjectiveStem(word) {
    const w = word.toLowerCase();
    if (NOT_ADJ.has(w)) return null;
    for (const end of ADJ_ENDINGS) {
      if (end && !w.endsWith(end)) continue;
      const stem = end ? w.slice(0, -end.length) : w;
      if (ADJECTIVES.has(stem)) return stem;
    }
    if (/^[a-z]/.test(word) && w.length >= 5 && ADJ_SUFFIX.test(w)) return w.replace(/(?:e|en|er|es|em)$/, '');
    return null;
  }
  function countAdjectives(text) {
    const found = new Set();
    for (const t of tokens(text)) {
      const stem = adjectiveStem(t);
      if (stem) found.add(stem);
    }
    return found.size;
  }

  const FORBIDDEN = [
    { key: 'weihnachten', label: 'Weihnachten' },
    { key: 'geschenk', label: 'Geschenk' },
    { key: 'schnee', label: 'Schnee' },
  ];

  function analyseStory(text) {
    const sentences = splitSentences(text);
    const n = norm(text);
    const words = new Set(n.split(' '));
    const forbiddenFound = FORBIDDEN.filter((f) => n.includes(f.key)).map((f) => f.label);
    const adjectives = countAdjectives(text);
    return {
      sentences: sentences.length,
      forbiddenFound,
      perfekt: sentences.some(sentenceIsPerfekt) || (sentences.length === 0 && sentenceIsPerfekt(text)),
      weil: words.has('weil'),
      obwohl: words.has('obwohl'),
      adjectives,
    };
  }

  /* ================================================================ state */
  const LEVEL_PARTS = {
    1: ['1a', '1b', '1c', '1d-zak', '1d-anna', '1d-lisa', '1d-paul'],
    2: ['2-1', '2-2', '2-3', '2-4', '2-5'],
    3: ['3a', '3b'],
    4: ['4a', '4b'],
    5: ['5-1', '5-2', '5-3', '5-4a', '5-4b'],
    6: ['6'],
  };
  const ALL_PARTS = Object.values(LEVEL_PARTS).flat();

  const freshState = () => ({
    status: 'idle', // idle | playing | won | lost
    level: 1,
    completed: 0,
    startedAt: 0,
    finishedAt: 0,
    solved: {},
    wrong: {},
    mistakes: {},
    levelPoints: {},
    inputs: {},
  });
  let S = freshState();

  let demo = false;
  function save() {
    if (demo) return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* storage may be blocked on file:// in some browsers */ }
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? Object.assign(freshState(), data) : null;
    } catch (e) { return null; }
  }
  function clearSave() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  }
  const score = () => Object.values(S.levelPoints).reduce((a, b) => a + b, 0);

  /* ================================================================ snow */
  class Snow {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.base = opts.base;
      this.target = opts.base;
      this.scale = opts.scale || 1;
      this.speed = opts.speed || 1;
      this.flakes = [];
      this.burstUntil = 0;
      this.color = cssVar('--color-flake') || 'rgb(242 246 252)';
      this.resize();
      for (let i = 0; i < this.target; i++) this.flakes.push(this.make(true));
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = this.canvas.clientWidth || 1;
      const h = this.canvas.clientHeight || 1;
      const grew = (this.w || 0) < 10 && w >= 10;
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (grew && this.flakes) this.flakes.forEach((f) => { f.x = Math.random() * w; f.y = Math.random() * h; });
    }
    make(anywhere) {
      const big = Math.random() < 0.18;
      const r = (big ? 2.6 + Math.random() * 2.6 : 0.8 + Math.random() * 1.8) * this.scale;
      return {
        x: Math.random() * this.w,
        y: anywhere ? Math.random() * this.h : -10 - Math.random() * 60,
        r,
        vy: (18 + r * 9 + Math.random() * 16) * this.speed,
        sway: 10 + Math.random() * 26,
        phase: Math.random() * Math.PI * 2,
        freq: 0.4 + Math.random() * 0.9,
        alpha: 0.45 + Math.random() * 0.5,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 1.2,
        crystal: big,
      };
    }
    setBase(n) { this.base = n; if (performance.now() > this.burstUntil) this.target = n; }
    burst(count, ms) {
      this.target = count;
      this.burstUntil = performance.now() + ms;
      const extra = Math.max(0, Math.floor((count - this.flakes.length) * 0.35));
      for (let i = 0; i < extra; i++) this.flakes.push(this.make(false));
    }
    step(dt, now) {
      if (this.burstUntil && now > this.burstUntil) { this.target = this.base; this.burstUntil = 0; }
      if (this.flakes.length < this.target && Math.random() < 0.9) {
        const add = Math.min(6, this.target - this.flakes.length);
        for (let i = 0; i < add; i++) this.flakes.push(this.make(false));
      }
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.fillStyle = this.color;
      ctx.strokeStyle = this.color;
      const t = now / 1000;
      for (let i = this.flakes.length - 1; i >= 0; i--) {
        const f = this.flakes[i];
        f.y += f.vy * dt;
        f.rot += f.vr * dt;
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;
        if (f.y - f.r > this.h) {
          if (this.flakes.length > this.target) { this.flakes.splice(i, 1); continue; }
          Object.assign(f, this.make(false));
          continue;
        }
        ctx.globalAlpha = f.alpha;
        if (f.crystal) {
          ctx.lineWidth = Math.max(1, f.r * 0.35);
          ctx.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = f.rot + (k * Math.PI) / 3;
            const dx = Math.cos(a) * f.r * 1.6;
            const dy = Math.sin(a) * f.r * 1.6;
            ctx.moveTo(x - dx, f.y - dy);
            ctx.lineTo(x + dx, f.y + dy);
          }
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
    drawStatic() {
      this.step(0, 0);
    }
  }

  let snowMain = null;
  let snowHouse = null;
  let snowLast = 0;
  function snowLoop(now) {
    const dt = snowLast ? Math.min(0.05, (now - snowLast) / 1000) : 0.016;
    snowLast = now;
    if (snowMain) snowMain.step(dt, now);
    if (snowHouse && !$('#screen-game').hidden) snowHouse.step(dt, now);
    requestAnimationFrame(snowLoop);
  }
  function initSnow() {
    snowMain = new Snow($('#snow'), { base: 110 });
    snowHouse = new Snow($('#house-snow'), { base: 14, scale: 0.8, speed: 0.6 });
    window.addEventListener('resize', () => { snowMain.resize(); snowHouse.resize(); if (reduceMotion.matches) { snowMain.drawStatic(); snowHouse.drawStatic(); } });
    if (reduceMotion.matches) { snowMain.drawStatic(); return; }
    requestAnimationFrame(snowLoop);
  }
  function snowBurst(big) {
    if (!snowMain || reduceMotion.matches) return;
    snowMain.burst(big ? 650 : 420, big ? 1e9 : 4200);
    if (snowHouse) { snowHouse.resize(); snowHouse.burst(140, 4200); }
  }

  /* ================================================================ screens */
  const screens = {
    start: $('#screen-start'),
    game: $('#screen-game'),
    final: $('#screen-final'),
  };
  function showScreen(name) {
    for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
    document.body.classList.toggle('is-start', name === 'start');
    document.body.classList.toggle('is-playing', name === 'game');
    document.body.classList.toggle('is-final', name === 'final');
    window.scrollTo(0, 0);
  }

  /* ================================================================ HUD, house, progress */
  const HOUSE_CAPTIONS = [
    'Noch ganz schlicht. Löst das erste Rätsel.',
    'Die Fenster leuchten.',
    'Zuckerguss auf Dach und Fenstern.',
    'Bonbons und Gummidrops sind dazugekommen.',
    'Eine Lichterkette funkelt unter dem Dach.',
    'Zuckerstangen und ein Türkranz schmücken die Tür.',
    'Der Stern leuchtet. Das Haus ist fertig!',
  ];
  const SUCCESS_TEXTS = [
    '',
    'Im Lebkuchenhaus gehen die Lichter an.',
    'Das Dach bekommt weißen Zuckerguss.',
    'Bonbons und Gummidrops landen auf dem Dach.',
    'Eine Lichterkette funkelt jetzt am Haus.',
    'Zuckerstangen und ein Kranz für die Tür!',
    'Der Stern auf dem Dach leuchtet. Das Lebkuchenhaus ist fertig!',
  ];

  function setHouseStage(stage) {
    const house = $('#house');
    for (let i = 1; i <= 6; i++) house.classList.toggle('st-' + i, i <= stage);
    $('#house-caption').textContent = HOUSE_CAPTIONS[stage];
  }

  function renderHud() {
    $$('.track-dot').forEach((dot) => {
      const n = Number(dot.dataset.dot);
      dot.classList.toggle('is-done', n <= S.completed);
      dot.classList.toggle('is-current', n === S.level && n > S.completed);
      dot.setAttribute('aria-current', n === S.level && n > S.completed ? 'step' : 'false');
    });
    const pct = Math.round((S.completed / 6) * 100);
    $('#progress-fill').style.transform = 'scaleX(' + pct / 100 + ')';
    $('#progress').setAttribute('aria-valuenow', String(pct));
    $('#progress-text').textContent = pct + ' %';
    $('#hud-score').textContent = String(score());
  }

  function bump(el) {
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }

  /* ================================================================ levels: UI */
  function levelEl(n) { return $('#level-' + n); }

  function showLevel(n, animate) {
    $$('.level').forEach((el) => { el.hidden = Number(el.dataset.level) !== n; });
    const el = levelEl(n);
    if (!el) return;
    if (animate && !reduceMotion.matches) {
      el.classList.remove('is-entering');
      void el.offsetWidth;
      el.classList.add('is-entering');
      const dot = $('.track-dot[data-dot="' + n + '"]');
      if (dot) {
        dot.classList.remove('is-unlocking');
        void dot.offsetWidth;
        dot.classList.add('is-unlocking');
      }
    }
    if (n === 6) updateStoryChecklist();
  }

  function taskFor(part) {
    if (part.startsWith('1d-')) return $('.task[data-part="1d"]');
    if (part === '5-4a' || part === '5-4b') return $('.task[data-part="5-4"]');
    return $('.task[data-part="' + part + '"]');
  }

  function lockTask(task) {
    task.classList.remove('is-wrong');
    task.classList.add('is-solved');
    $$('input, textarea', task).forEach((inp) => {
      if (inp.type === 'radio') inp.disabled = true;
      else inp.readOnly = true;
    });
    $$('.task-hint', task).forEach((h) => { h.hidden = true; });
    $$('button[data-sentence-check]', task).forEach((b) => { b.disabled = true; });
  }

  function markWrong(task) {
    task.classList.remove('is-solved');
    task.classList.add('is-wrong');
    const hint = $('.task-hint', task);
    if (hint) hint.hidden = false;
  }

  function shake(el) {
    if (reduceMotion.matches) return;
    el.classList.remove('is-shaking');
    void el.offsetWidth;
    el.classList.add('is-shaking');
  }

  const WRONG_LINES = [
    'Leider nicht ganz. Versucht es noch einmal!',
    'Fast! Schaut euch die markierten Aufgaben noch einmal an.',
    'Noch nicht richtig. Der Tipp hilft euch weiter.',
  ];
  let wrongLineIndex = 0;
  function nextWrongLine() {
    const line = WRONG_LINES[wrongLineIndex % WRONG_LINES.length];
    wrongLineIndex++;
    return line;
  }

  function setFeedback(el, text, good) {
    if (!el) return;
    el.textContent = '';
    el.classList.toggle('is-good', !!good);
    el.classList.toggle('is-bad', good === false);
    // Re-insert on the next frame so screen readers and the CSS entrance both fire.
    requestAnimationFrame(() => { el.textContent = text; });
  }

  /** Records results for a set of parts. Returns true when every part is solved. */
  function record(level, results) {
    let anyWrong = false;
    for (const [part, ok] of Object.entries(results)) {
      if (S.solved[part]) continue;
      if (ok) S.solved[part] = true;
      else { S.wrong[part] = true; anyWrong = true; }
    }
    if (anyWrong) S.mistakes[level] = (S.mistakes[level] || 0) + 1;
    save();
    return LEVEL_PARTS[level].every((p) => S.solved[p]);
  }

  /* ================================================================ level checks */
  const val = (id) => ($('#' + id) ? $('#' + id).value : '');
  const radio = (name) => { const r = $('input[name="' + name + '"]:checked'); return r ? r.value : ''; };

  // Level 1
  function checkTranslation1(text) {
    const t = String(text || '').toLowerCase().replace(/ё/g, 'е');
    if (!hasCyrillic(t)) return false;
    return /подар/.test(t) && /дом/.test(t) && /вчера/.test(t) && /(лж|лга|лгу|лге|врет|врут|вру|обман|неправд)/.test(t);
  }
  function checkLevel1() {
    const results = {
      '1a': checkTranslation1(val('in-1a')),
      '1b': radio('q1b') === 'ort',
      '1c': radio('q1c') === 'zak',
    };
    for (const who of ['zak', 'anna', 'lisa', 'paul']) {
      const input = $('#in-1d-' + who);
      const ok = isPerfektQuestion(input.value);
      results['1d-' + who] = ok;
      if (!S.solved['1d-' + who]) {
        input.classList.toggle('is-valid', ok);
        input.classList.toggle('is-invalid', !ok);
      }
    }
    applyPartResults(1, results);
  }

  // Level 2
  const SENTENCES = {
    1: { correct: false, accept: ['wenn ich reich waere wuerde ich viele geschenke kaufen', 'waere ich reich wuerde ich viele geschenke kaufen', 'ich wuerde viele geschenke kaufen wenn ich reich waere',
      'wenn ich reich waere kaufte ich viele geschenke', 'waere ich reich kaufte ich viele geschenke', 'ich kaufte viele geschenke wenn ich reich waere', 'wenn ich reich waere dann wuerde ich viele geschenke kaufen'] },
    2: { correct: true },
    3: { correct: false, accept: ['obwohl es kalt war gingen wir spazieren', 'obwohl es kalt war sind wir spazieren gegangen', 'wir gingen spazieren obwohl es kalt war', 'wir sind spazieren gegangen obwohl es kalt war', 'wir gingen trotzdem spazieren obwohl es kalt war',
      'obwohl es kalt war gingen wir trotzdem spazieren', 'obwohl es kalt war sind wir trotzdem spazieren gegangen'] },
    4: { correct: true },
    5: { correct: false, accept: ['ich freue mich weil weihnachten bald kommt', 'weil weihnachten bald kommt freue ich mich', 'ich freue mich weil bald weihnachten kommt',
      'weil bald weihnachten kommt freue ich mich', 'ich freue mich denn weihnachten kommt bald', 'ich freue mich denn bald kommt weihnachten', 'ich freue mich weil weihnachten bald kommen wird'] },
  };
  function sentenceAnswerOk(i, choice, text) {
    const conf = SENTENCES[i];
    if (conf.correct) return choice === 'ok';
    return choice === 'fix' && conf.accept.includes(norm(text));
  }
  const CODE_WORD = 'STERN';

  function revealLetter(i, animate) {
    const slot = $('.code-slot[data-slot-letter="' + (i - 1) + '"]');
    if (!slot || slot.classList.contains('is-revealed')) return;
    slot.textContent = CODE_WORD[i - 1];
    if (!animate) slot.style.animation = 'none';
    slot.classList.add('is-revealed');
  }

  function checkSentence(i) {
    if (S.solved['2-' + i]) return;
    const li = $('.sentence[data-sentence="' + i + '"]');
    const fb = $('.feedback-inline', li);
    const choice = radio('s' + i);
    if (!choice) {
      setFeedback(fb, 'Wählt zuerst: richtig oder mit Fehler?', false);
      return;
    }
    const conf = SENTENCES[i];
    const ok = sentenceAnswerOk(i, choice, val('in-s' + i));

    const done = record(2, { ['2-' + i]: ok });
    if (ok) {
      lockTask(li);
      li.classList.remove('is-wrong');
      setFeedback(fb, conf.correct ? 'Richtig, dieser Satz war fehlerfrei!' : 'Richtig korrigiert!', true);
      revealLetter(i, true);
      if (done) finishLevel2();
    } else {
      markWrong(li);
      shake(li);
      setFeedback(fb, conf.correct || choice === 'ok' ? 'Leider falsch. Lest den Satz noch einmal genau.' : 'Die Korrektur stimmt noch nicht.', false);
    }
  }
  function finishLevel2() {
    const lock = $('.code-lock');
    lock.classList.add('is-open');
    $('#code-result').hidden = false;
    setTimeout(() => completeLevel(2), reduceMotion.matches ? 300 : 1400);
  }

  // Level 3
  const L3_KEYWORDS = ['niemand', 'keiner', 'werkstatt', 'mitternacht', 'weihnachtsmann', 'falsch', 'gelogen', 'luegt', 'stimmt', 'wahrheit', 'nicht', 'leer', 'kein', 'niemanden', 'luege', 'luegner', 'falsche', 'unwahr', 'weil', 'denn'];
  function checkLevel3() {
    applyPartResults(3, { '3a': radio('elf') === '1', '3b': explanation3Ok(val('in-3b')) });
  }
  function explanation3Ok(text) {
    const n = norm(text);
    const w = n.split(' ').filter(Boolean);
    return !hasCyrillic(text) && w.length >= 4 && L3_KEYWORDS.some((k) => n.includes(k));
  }

  // Level 4
  function checkLevel4() {
    applyPartResults(4, { '4a': decode4Ok(val('in-4a')), '4b': german4Ok(val('in-4b')) });
  }
  function decode4Ok(text) {
    const a = norm(text).replace(/there s /, 'theres ');
    return a === 'there is a secret under the tree' || a === 'theres a secret under the tree';
  }
  function german4Ok(text) {
    const b = norm(text);
    return !hasCyrillic(text) && /geheimnis/.test(b) && /unter(?:m| dem| einem) (?:weihnachts|tannen|christ)?baum/.test(b);
  }

  // Level 5
  const TENSE_ANSWERS = {
    1: ['ich habe ein geschenk gekauft'],
    2: ['wir feierten weihnachten'],
    3: ['der weihnachtsmann hat geschenke gebracht', 'der weihnachtsmann hat die geschenke gebracht'],
  };
  function tense5Ok(i, text) { return TENSE_ANSWERS[i].includes(norm(text)); }
  function russian5Ok(text) {
    const ru = String(text || '').toLowerCase().replace(/ё/g, 'е');
    return /берлин/.test(ru) && /(^|[^а-я])бы([^а-я]|$)/.test(ru) && /(поехал|съездил|отправил|уехал|ехал|поеду|направил|съездила|полетел)/.test(ru);
  }
  function form5Ok(text) {
    const form = String(text || '').toLowerCase();
    const n = norm(form);
    return /(konjunktiv|конъюнктив|конюнктив|сослагательн|ирреал|нереальн|условн|кондиционал)/.test(form)
      || /(irreal|konjunktiv|conjunctiv|subjunctive|konditional|conditional)/.test(n)
      || (/wuerde/.test(n) && /infinitiv/.test(n))
      || /wuerde form/.test(n);
  }
  function checkLevel5() {
    applyPartResults(5, {
      '5-1': tense5Ok(1, val('in-5-1')),
      '5-2': tense5Ok(2, val('in-5-2')),
      '5-3': tense5Ok(3, val('in-5-3')),
      '5-4a': russian5Ok(val('in-5-4a')),
      '5-4b': form5Ok(val('in-5-4b')),
    });
  }

  // Level 6
  function updateStoryChecklist(strict) {
    const text = val('in-6');
    const a = analyseStory(text);
    const empty = !text.trim();
    const rules = {
      sentences: a.sentences >= 8,
      forbidden: a.forbiddenFound.length === 0,
      perfekt: a.perfekt,
      weil: a.weil,
      obwohl: a.obwohl,
      adjectives: a.adjectives >= 3,
    };
    for (const [key, ok] of Object.entries(rules)) {
      const li = $('.rules-live [data-rule="' + key + '"]');
      li.classList.toggle('is-ok', ok && !empty);
      li.classList.toggle('is-bad', !ok && (strict || (key === 'forbidden' && !ok)));
    }
    $('[data-count="sentences"]').textContent = Math.min(a.sentences, 99) + ' von 8';
    $('[data-count="adjectives"]').textContent = Math.min(a.adjectives, 99) + ' von 3';
    $('[data-count="forbidden"]').textContent = a.forbiddenFound.length ? 'gefunden: ' + a.forbiddenFound.join(', ') : '';
    return !empty && Object.values(rules).every(Boolean);
  }
  function checkLevel6() {
    const ok = updateStoryChecklist(true);
    applyPartResults(6, { 6: ok });
  }

  /** Shared result handling for levels with one check button. */
  function applyPartResults(level, results) {
    const done = record(level, results);
    const card = levelEl(level);
    const tasks = new Map();
    for (const [part, ok] of Object.entries(results)) {
      const task = taskFor(part);
      if (!task) continue;
      const prev = tasks.get(task);
      tasks.set(task, prev === undefined ? ok || !!S.solved[part] : prev && (ok || !!S.solved[part]));
    }
    let wrongCount = 0;
    tasks.forEach((ok, task) => {
      if (ok) lockTask(task);
      else { markWrong(task); wrongCount++; }
    });
    // Level 1 questions: lock the ones that are right already.
    if (level === 1) {
      for (const who of ['zak', 'anna', 'lisa', 'paul']) {
        if (S.solved['1d-' + who]) $('#in-1d-' + who).readOnly = true;
      }
    }
    const fb = $('.level-actions .feedback', card);
    if (done) {
      setFeedback(fb, 'Alles richtig!', true);
      $('.level-actions .btn', card).disabled = true;
      completeLevel(level);
    } else {
      shake(card);
      const total = tasks.size;
      const right = total - wrongCount;
      const line = total > 1 ? right + ' von ' + total + ' Aufgaben stimmen. ' + nextWrongLine() : nextWrongLine();
      setFeedback(fb, line, false);
    }
  }

  /* ================================================================ level completion */
  function completeLevel(n) {
    if (S.completed >= n) return;
    const pts = Math.max(50, 100 - 10 * (S.mistakes[n] || 0));
    S.levelPoints[n] = pts;
    S.completed = n;
    S.level = n + 1;
    if (n === 6) S.finishedAt = Date.now();
    save();

    // Celebration
    setHouseStage(n);
    const panel = $('.house-panel');
    panel.classList.remove('is-celebrating');
    void panel.offsetWidth;
    panel.classList.add('is-celebrating');
    snowBurst(false);
    renderHud();
    bump($('#hud-score'));
    if (window.matchMedia('(max-width: 60rem)').matches) window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });

    $('#success-text').textContent = SUCCESS_TEXTS[n];
    $('#success-points').textContent = '+' + pts + ' Punkte';
    $('#btn-next').textContent = n < 6 ? 'Weiter zu Rätsel ' + (n + 1) : 'Zum Finale';
    const dlg = $('#success-dialog');
    setTimeout(() => { if (!dlg.open) dlg.showModal(); }, reduceMotion.matches ? 0 : 650);
  }

  function goNext() {
    if (S.level > 6) { startFinale(); return; }
    renderHud();
    showLevel(S.level, true);
    const card = levelEl(S.level);
    if (card) {
      const top = card.getBoundingClientRect().top + window.scrollY - 140;
      window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      const first = $('input:not([disabled]), textarea:not([readonly])', card);
      if (first) setTimeout(() => first.focus({ preventScroll: true }), 500);
    }
  }

  /* ================================================================ restore UI from state */
  function restoreInputs() {
    for (const [key, value] of Object.entries(S.inputs)) {
      if (key.startsWith('r:')) {
        const r = $('input[name="' + key.slice(2) + '"][value="' + CSS.escape(value) + '"]');
        if (r) r.checked = true;
      } else if (key.startsWith('v:')) {
        const el = $('#' + CSS.escape(key.slice(2)));
        if (el) el.value = value;
      }
    }
    for (let i = 1; i <= 5; i++) {
      $('.sentence[data-sentence="' + i + '"] .sentence-fix').hidden = radio('s' + i) !== 'fix';
    }
  }
  function restoreSolved() {
    for (const part of ALL_PARTS) {
      if (!S.solved[part]) continue;
      if (part.startsWith('1d-')) { $('#in-' + part).readOnly = true; $('#in-' + part).classList.add('is-valid'); continue; }
      if (part.startsWith('2-')) { lockTask($('.sentence[data-sentence="' + part.slice(2) + '"]')); revealLetter(Number(part.slice(2)), false); continue; }
      if (part === '5-4a' || part === '5-4b') continue;
      const task = taskFor(part);
      if (task) lockTask(task);
    }
    if (['1d-zak', '1d-anna', '1d-lisa', '1d-paul'].every((p) => S.solved[p])) lockTask($('.task[data-part="1d"]'));
    if (S.solved['5-4a'] && S.solved['5-4b']) lockTask($('.task[data-part="5-4"]'));
    if (LEVEL_PARTS[2].every((p) => S.solved[p])) { $('.code-lock').classList.add('is-open'); $('#code-result').hidden = false; }
    for (let n = 1; n <= S.completed; n++) {
      const btn = $('.level-actions .btn', levelEl(n));
      if (btn) btn.disabled = true;
    }
  }

  /* ================================================================ game flow */
  function enterGame() {
    showScreen('game');
    restoreInputs();
    restoreSolved();
    setHouseStage(S.completed);
    renderHud();
    if (snowMain) snowMain.setBase(60);
    if (snowHouse) snowHouse.resize();
    if (S.level > 6) { startFinale(); return; }
    showLevel(S.level, true);
  }

  function newGame() {
    S = freshState();
    S.status = 'playing';
    S.startedAt = Date.now();
    save();
    enterGame();
  }

  function restartViaReload(autostart) {
    clearSave();
    try { if (autostart) sessionStorage.setItem(AUTOSTART_KEY, '1'); } catch (e) { /* ignore */ }
    window.location.reload();
  }

  /* ================================================================ final scene */
  let finaleStarted = false;
  let skipping = false;

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    if (parent) parent.appendChild(node);
    return node;
  }

  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

  function tween(ms, fn, ease) {
    const e = ease || easeInOut;
    return new Promise((resolve) => {
      if (skipping || ms <= 0) { fn(1); resolve(); return; }
      const t0 = performance.now();
      const frame = (now) => {
        if (skipping) { fn(1); resolve(); return; }
        const p = clamp((now - t0) / ms, 0, 1);
        fn(e(p), p);
        if (p < 1) requestAnimationFrame(frame); else resolve();
      };
      requestAnimationFrame(frame);
    });
  }
  const wait = (ms) => (skipping ? Promise.resolve() : new Promise((resolve) => {
    const t0 = performance.now();
    const check = (now) => { if (skipping || now - t0 >= ms) resolve(); else requestAnimationFrame(check); };
    requestAnimationFrame(check);
  }));

  function buildFinale() {
    const svg = $('#final-svg');
    // Village behind
    const villageG = $('#final-village');
    villageG.setAttribute('transform', 'translate(-200 100)');
    villageG.setAttribute('class', 'final-village');
    $$('.village-svg > *').forEach((n) => villageG.appendChild(n.cloneNode(true)));
    const ref = el('g', { id: 'final-ref' }, svg);
    svg.insertBefore(ref, svg.firstChild);

    // The finished gingerbread house, under a bite mask
    const wrap = $('#final-house-wrap');
    const defs = el('defs', {}, wrap);
    const mask = el('mask', { id: 'bite-mask', maskUnits: 'userSpaceOnUse', x: -80, y: -80, width: 480, height: 460 }, defs);
    el('rect', { x: -80, y: -80, width: 480, height: 460, class: 'mask-on' }, mask);
    const bites = el('g', { class: 'bites' }, mask);
    const mover = el('g', { class: 'final-house-mover' }, wrap);
    const inner = el('g', { class: 'house st-1 st-2 st-3 st-4 st-5 st-6', mask: 'url(#bite-mask)' }, mover);
    $$('#house > *').forEach((n) => inner.appendChild(n.cloneNode(true)));

    // Santa
    const santaWrap = $('#final-santa-wrap');
    const santaMover = el('g', { class: 'final-santa' }, santaWrap);
    const bob = el('g', {}, santaMover);
    bob.appendChild($('.hero-santa .santa').cloneNode(true));

    return { svg, ref, wrap, mover, inner, bites, santaMover, bob };
  }

  function fitFinale() {
    const svg = $('#final-svg');
    const wide = window.innerWidth / Math.max(1, window.innerHeight) >= 1.25;
    svg.setAttribute('preserveAspectRatio', wide ? 'xMidYMax slice' : 'xMidYMax meet');
  }

  function startFinale() {
    if (finaleStarted) return;
    finaleStarted = true;
    if (!S.finishedAt) S.finishedAt = Date.now();
    S.status = 'won';
    save();
    showScreen('final');
    fitFinale();
    window.addEventListener('resize', fitFinale);
    if (snowMain) snowMain.burst(reduceMotion.matches ? 0 : 650, 1e9);
    skipping = reduceMotion.matches;
    runFinale().catch(() => showResult());
  }

  async function runFinale() {
    const F = buildFinale();
    const santa = F.santaMover.querySelector('.santa');
    const part = (sel) => santa.querySelector(sel);
    const P = {
      legBack: part('.santa-leg-back'), legFront: part('.santa-leg-front'), upper: part('.santa-upper'),
      head: part('.santa-head'), arm: part('.santa-arm'), armBack: part('.santa-arm-back'),
      jaw: part('.santa-jaw'), mouth: part('.santa-mouth'), eye: part('.santa-eye-g'), cheek: part('.santa-cheek'),
      bitePoint: part('.santa-bite-point'),
    };
    const GROUND = 648;
    const SCALE = 1.1;
    const HOUSE = { x: 600, y: 303, s: 1.25 };
    const pose = { x: -260, bend: 0, leg: 0, arm: 0, jaw: 0, mouth: 0, eye: 1, cheek: 1, head: 0, bob: 0, belly: 1 };

    function render() {
      F.santaMover.setAttribute('transform', 'translate(' + pose.x.toFixed(2) + ' ' + GROUND + ') scale(' + SCALE + ')');
      F.bob.setAttribute('transform', 'translate(0 ' + pose.bob.toFixed(2) + ')');
      P.legBack.setAttribute('transform', 'rotate(' + (-pose.leg).toFixed(2) + ' -20 -100)');
      P.legFront.setAttribute('transform', 'rotate(' + pose.leg.toFixed(2) + ' 20 -100)');
      P.upper.setAttribute('transform', 'rotate(' + pose.bend.toFixed(2) + ' 0 -100) translate(0 -100) scale(' + pose.belly.toFixed(3) + ' ' + (2 - pose.belly).toFixed(3) + ') translate(0 100)');
      P.arm.setAttribute('transform', 'rotate(' + pose.arm.toFixed(2) + ' 30 -210)');
      P.armBack.setAttribute('transform', 'rotate(' + (-pose.arm * 0.6).toFixed(2) + ' -30 -205)');
      P.head.setAttribute('transform', 'rotate(' + pose.head.toFixed(2) + ' 20 -230)');
      P.jaw.setAttribute('transform', 'translate(0 ' + (pose.jaw * 12).toFixed(2) + ')');
      P.mouth.setAttribute('transform', 'translate(50 -232) scale(1 ' + (0.25 + pose.mouth * 1.1).toFixed(3) + ') translate(-50 232)');
      P.eye.setAttribute('transform', 'translate(36 -262) scale(1 ' + pose.eye.toFixed(3) + ') translate(-36 262)');
      P.cheek.setAttribute('transform', 'translate(44 -246) scale(' + pose.cheek.toFixed(3) + ') translate(-44 246)');
    }

    function sceneMatrixOf(node) {
      return F.ref.getCTM().inverse().multiply(node.getCTM());
    }
    function mouthScene() {
      const m = sceneMatrixOf(P.bitePoint);
      return { x: m.a * 62 + m.c * -232 + m.e, y: m.b * 62 + m.d * -232 + m.f };
    }
    function toHouseLocal(pt) {
      const m = F.inner.getCTM().inverse().multiply(F.ref.getCTM());
      return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f };
    }
    function houseScene(lx, ly) { return { x: HOUSE.x + lx * HOUSE.s, y: HOUSE.y + ly * HOUSE.s }; }

    /** Finds the bend and the standing point that put the mouth on a target. */
    function solveFor(target) {
      const saved = { x: pose.x, bend: pose.bend, jaw: pose.jaw, mouth: pose.mouth, belly: pose.belly, bob: pose.bob };
      pose.x = 0; pose.jaw = 0; pose.mouth = 0; pose.belly = 1; pose.bob = 0;
      let best = { bend: 0, dx: 0, err: Infinity };
      for (let b = 0; b <= 82; b += 2) {
        pose.bend = b;
        render();
        const m = mouthScene();
        const err = Math.abs(m.y - target.y);
        if (err < best.err) best = { bend: b, dx: m.x, err };
      }
      Object.assign(pose, saved);
      render();
      return { bend: best.bend, x: target.x - best.dx };
    }

    // Speech bubbles
    function bubble(text, x, y, ms, align) {
      const g = el('g', { class: 'bubble', opacity: 0 }, $('#final-bubbles'));
      const rect = el('rect', { class: 'bubble-rect', rx: 18 }, g);
      const tail = el('path', { class: 'bubble-rect' }, g);
      const t = el('text', { class: 'bubble-text' }, g);
      text.split('\n').forEach((line, i) => {
        const span = el('tspan', { x: 0, dy: i === 0 ? 0 : 32 }, t);
        span.textContent = line;
      });
      const bb = t.getBBox();
      const pad = 16;
      const w = bb.width + pad * 2;
      const h = bb.height + pad * 1.4;
      let left = align === 'right' ? x - w : x - 30;
      left = clamp(left, 8, 1192 - w);
      const top = y - h;
      rect.setAttribute('x', left); rect.setAttribute('y', top); rect.setAttribute('width', w); rect.setAttribute('height', h);
      $$('tspan', t).forEach((s) => s.setAttribute('x', left + pad));
      t.setAttribute('y', top + pad + 22 - 4);
      const tx = clamp(x, left + 20, left + w - 20);
      tail.setAttribute('d', 'M' + (tx - 12) + ' ' + (top + h - 2) + 'L' + tx + ' ' + (top + h + 18) + 'L' + (tx + 12) + ' ' + (top + h - 2) + 'z');
      tween(220, (p) => { g.setAttribute('opacity', p); g.setAttribute('transform', 'translate(0 ' + ((1 - p) * 10).toFixed(1) + ')'); }, easeOut);
      setTimeout(() => {
        tween(260, (p) => g.setAttribute('opacity', 1 - p)).then(() => g.remove());
      }, skipping ? 0 : ms);
    }
    function santaSays(text, ms) {
      const m = mouthScene();
      bubble(text, m.x - 10, m.y - 120, ms || 1400, 'left');
    }

    // Crumbs
    const crumbs = [];
    let crumbRaf = 0;
    function spawnCrumbs(pt, n) {
      if (skipping) return;
      for (let i = 0; i < n; i++) {
        const size = 3 + Math.random() * 6;
        const node = el('rect', { class: Math.random() < 0.5 ? 'crumb' : 'crumb-dark', width: size, height: size * (0.7 + Math.random() * 0.6), rx: 1.5 }, $('#final-crumbs'));
        crumbs.push({ node, x: pt.x, y: pt.y, vx: (Math.random() - 0.3) * 260, vy: -120 - Math.random() * 220, rot: Math.random() * 360, vr: (Math.random() - 0.5) * 720, life: 0 });
      }
      if (!crumbRaf) {
        let last = performance.now();
        const loop = (now) => {
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          for (let i = crumbs.length - 1; i >= 0; i--) {
            const c = crumbs[i];
            c.life += dt;
            if (c.y < GROUND - 2) {
              c.vy += 900 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
            } else { c.y = GROUND - 2; c.vx = 0; }
            const fade = c.life > 2.2 ? Math.max(0, 1 - (c.life - 2.2)) : 1;
            c.node.setAttribute('transform', 'translate(' + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ') rotate(' + c.rot.toFixed(0) + ')');
            c.node.setAttribute('opacity', fade.toFixed(2));
            if (fade <= 0) { c.node.remove(); crumbs.splice(i, 1); }
          }
          crumbRaf = crumbs.length ? requestAnimationFrame(loop) : 0;
        };
        crumbRaf = requestAnimationFrame(loop);
      }
    }

    function addBite(scenePt) {
      const p = toHouseLocal(scenePt);
      const r = 30;
      el('circle', { cx: p.x, cy: p.y, r, class: 'mask-off' }, F.bites);
      el('circle', { cx: p.x + 18, cy: p.y - 16, r: r * 0.62, class: 'mask-off' }, F.bites);
      el('circle', { cx: p.x + 16, cy: p.y + 18, r: r * 0.6, class: 'mask-off' }, F.bites);
      el('circle', { cx: p.x - 8, cy: p.y + 24, r: r * 0.5, class: 'mask-off' }, F.bites);
      el('circle', { cx: p.x - 10, cy: p.y - 22, r: r * 0.5, class: 'mask-off' }, F.bites);
    }

    async function walkTo(x, speed) {
      const from = pose.x;
      const dist = Math.abs(x - from);
      if (dist < 4) { pose.x = x; render(); return; }
      const ms = (dist / (speed || 260)) * 1000;
      const dir = Math.sign(x - from);
      await tween(ms, (e, p) => {
        pose.x = lerp(from, x, p);
        const phase = (Math.abs(pose.x - from) / 70) * Math.PI;
        pose.leg = Math.sin(phase) * 22 * dir;
        pose.arm = Math.sin(phase) * 18;
        pose.bob = -Math.abs(Math.sin(phase)) * 7;
        render();
      }, (t) => t);
      pose.leg = 0; pose.arm = 0; pose.bob = 0; render();
    }

    async function chew(ms, cheeks) {
      const startEye = pose.eye;
      await tween(ms, (e, p) => {
        const s = Math.sin(p * Math.PI * 2 * (ms / 260));
        pose.jaw = 0.35 + 0.35 * s;
        pose.mouth = 0.05 + 0.08 * Math.max(0, s);
        pose.cheek = 1 + (cheeks || 0.35) * (0.6 + 0.4 * Math.abs(s));
        pose.eye = 0.18;
        pose.head = 3 * s;
        pose.bob = 2 * s;
        render();
      }, (t) => t);
      pose.jaw = 0; pose.mouth = 0; pose.cheek = 1; pose.eye = startEye; pose.head = 0; pose.bob = 0; render();
    }

    // -------- the timeline --------
    render();
    F.mover.setAttribute('transform', 'translate(' + HOUSE.x + ' ' + HOUSE.y + ') scale(' + HOUSE.s + ')');
    F.mover.setAttribute('opacity', '0');

    await wait(900);
    // 1. The house rises out of the snow
    await tween(1100, (e) => {
      const s = HOUSE.s * (0.55 + 0.45 * e);
      const cx = HOUSE.x + 160 * HOUSE.s;
      const by = HOUSE.y + 276 * HOUSE.s;
      F.mover.setAttribute('transform', 'translate(' + (cx - 160 * s).toFixed(2) + ' ' + (by - 276 * s).toFixed(2) + ') scale(' + s.toFixed(4) + ')');
      F.mover.setAttribute('opacity', clamp(e * 1.6, 0, 1).toFixed(2));
    }, easeBack);
    await wait(500);

    // 2. Santa walks in from the left edge
    const bitesLocal = [[36, 160], [74, 128], [100, 186], [118, 92], [160, 52], [205, 90]];
    const targets = bitesLocal.map(([x, y]) => houseScene(x, y));
    const first = solveFor(targets[0]);
    await walkTo(first.x - 40, 230);
    await wait(250);

    // 3. He notices the house
    pose.eye = 1.35; render();
    santaSays('Oh! Ein Lebkuchenhaus!', 1500);
    await tween(400, (e) => { pose.head = -6 * e; render(); });
    await wait(1300);
    await tween(300, (e) => { pose.head = -6 + 6 * e; pose.eye = 1.35 - 0.35 * e; render(); });

    // 4. Six bites
    const bubbleLines = ['Mampf!', 'Mmmh!', 'Knusper!', 'Lecker!', 'Mampf, mampf!', 'Hmmm …'];
    for (let i = 0; i < targets.length; i++) {
      const sol = solveFor(targets[i]);
      if (Math.abs(sol.x - pose.x) > 4) await walkTo(sol.x, 200);
      // bend down, mouth wide open
      const fromBend = pose.bend;
      await tween(520, (e) => {
        pose.bend = lerp(fromBend, sol.bend, e);
        pose.mouth = e; pose.jaw = e; pose.eye = 1 + 0.2 * e;
        render();
      });
      await wait(120);
      // chomp
      await tween(110, (e) => { pose.mouth = 1 - e; pose.jaw = 1 - e; render(); }, (t) => t);
      const at = mouthScene();
      addBite(at);
      spawnCrumbs(at, 14);
      if (!skipping) {
        const base = F.mover.getAttribute('transform');
        tween(260, (e, p) => { F.mover.setAttribute('transform', base + ' translate(' + (Math.sin(p * 30) * 3 * (1 - p)).toFixed(2) + ' 0)'); }, (t) => t)
          .then(() => F.mover.setAttribute('transform', base));
      }
      // straighten a little and chew
      const bent = pose.bend;
      await tween(380, (e) => { pose.bend = lerp(bent, bent * 0.25, e); render(); });
      santaSays(bubbleLines[i], 1000);
      await chew(1000, 0.3 + i * 0.05);

      if (i === 0) {
        bubble('Knusper, knusper, Knäuschen,\nwer knuspert an meinem Häuschen?', 1180, 280, 2600, 'right');
        await wait(2000);
        santaSays('Mmpf … der Weihnachtsmann!', 1700);
        await wait(1500);
      }
    }

    // 5. The last big gulp: the rest of the house disappears
    const rest = solveFor(houseScene(170, 210));
    await walkTo(Math.min(rest.x, pose.x + 60), 200);
    const fromBend = pose.bend;
    await tween(500, (e) => { pose.bend = lerp(fromBend, 34, e); pose.mouth = e * 1.2; pose.jaw = e * 1.2; render(); });
    const mouth = mouthScene();
    const startT = F.mover.getAttribute('transform');
    await tween(900, (e) => {
      const s = HOUSE.s * (1 - 0.92 * e);
      const cx = lerp(HOUSE.x + 160 * HOUSE.s, mouth.x, e);
      const cy = lerp(HOUSE.y + 160 * HOUSE.s, mouth.y, e);
      F.mover.setAttribute('transform', 'translate(' + (cx - 160 * s).toFixed(2) + ' ' + (cy - 160 * s).toFixed(2) + ') scale(' + s.toFixed(4) + ')');
      F.mover.setAttribute('opacity', (1 - Math.pow(e, 3)).toFixed(2));
    }, (t) => t * t);
    void startT;
    spawnCrumbs(mouth, 26);
    await tween(140, (e) => { pose.mouth = 1.2 - 1.2 * e; pose.jaw = 1.2 - 1.2 * e; render(); });
    await tween(500, (e) => { pose.bend = 34 * (1 - e); render(); });
    await chew(1400, 0.6);

    // 6. A happy belly and a hiccup
    santaSays('Hohoho! Das war lecker!', 1800);
    await tween(1400, (e, p) => {
      pose.belly = 1 + 0.06 * Math.sin(p * Math.PI * 6);
      pose.arm = -40 + 20 * Math.sin(p * Math.PI * 6);
      pose.eye = 0.2;
      render();
    }, (t) => t);
    pose.belly = 1; pose.arm = 0; pose.eye = 1; render();
    await wait(300);
    santaSays('Hicks!', 900);
    await tween(420, (e, p) => { pose.bob = -40 * Math.sin(p * Math.PI); pose.eye = 1.4; render(); }, (t) => t);
    pose.bob = 0; pose.eye = 1; render();
    await wait(900);
    showResult();
  }

  function showResult() {
    const result = $('#final-result');
    if (!result.hidden) return;
    $('#btn-skip').hidden = true;
    const firstTry = ALL_PARTS.filter((p) => S.solved[p] && !S.wrong[p]).length;
    const solvedCount = ALL_PARTS.filter((p) => S.solved[p]).length;
    $('#res-score').textContent = String(score());
    $('#res-time').textContent = formatTime((S.finishedAt || Date.now()) - S.startedAt);
    $('#res-correct').textContent = solvedCount + ' von ' + ALL_PARTS.length;
    $('#res-note').textContent = 'Beim ersten Versuch richtig: ' + firstTry + ' von ' + ALL_PARTS.length + ' Antworten.';
    result.hidden = false;
    screens.final.classList.add('has-result');
    $('#btn-again').focus({ preventScroll: true });
    clearSave();
  }

  /* ================================================================ wiring */
  function wire() {
    $('#btn-start').addEventListener('click', () => {
      if (S.status === 'playing') enterGame();
      else newGame();
    });
    $('#btn-new').addEventListener('click', () => restartViaReload(true));
    $('#btn-rules').addEventListener('click', () => $('#rules-dialog').showModal());
    $('#btn-again').addEventListener('click', () => restartViaReload(false));
    $('#btn-skip').addEventListener('click', () => { skipping = true; });

    const success = $('#success-dialog');
    $('#btn-next').addEventListener('click', () => success.close('next'));
    success.addEventListener('close', () => goNext());

    document.addEventListener('click', (e) => {
      const check = e.target.closest('[data-check]');
      if (check) {
        const n = Number(check.dataset.check);
        ({ 1: checkLevel1, 3: checkLevel3, 4: checkLevel4, 5: checkLevel5, 6: checkLevel6 })[n]();
        return;
      }
      const sc = e.target.closest('[data-sentence-check]');
      if (sc) checkSentence(Number(sc.dataset.sentenceCheck));
    });

    // Enter in a one-line field runs the level's check
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'radio') return;
      const sentence = e.target.closest('.sentence');
      if (sentence) { e.preventDefault(); checkSentence(Number(sentence.dataset.sentence)); return; }
      const level = e.target.closest('.level');
      if (level) {
        const btn = $('[data-check]', level);
        if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
      }
    });

    // Save inputs; show the correction field in level 2
    document.addEventListener('input', onInput);
    document.addEventListener('change', onInput);
    function onInput(e) {
      const t = e.target;
      if (!t.matches || !t.matches('[data-save]')) return;
      if (t.type === 'radio') S.inputs['r:' + t.name] = t.value;
      else S.inputs['v:' + t.id] = t.value;
      if (t.classList.contains('is-invalid')) t.classList.remove('is-invalid');
      if (/^s[1-5]$/.test(t.name)) {
        const li = t.closest('.sentence');
        const fix = $('.sentence-fix', li);
        fix.hidden = t.value !== 'fix';
        const input = $('input[type="text"]', fix);
        if (t.value === 'fix' && !input.value) {
          input.value = $('.sentence-text', li).textContent.trim();
          S.inputs['v:' + input.id] = input.value;
        }
        if (t.value === 'fix') input.focus();
      }
      if (t.id === 'in-6') updateStoryChecklist(false);
      if (S.status === 'playing') save();
    }

    // Level 4 helper
    const grid = $('#alphabet-grid');
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let i = 0; i < 26; i++) {
      const cell = document.createElement('span');
      cell.className = 'alpha-cell';
      const from = document.createElement('span'); from.className = 'from'; from.textContent = A[i];
      const to = document.createElement('span'); to.className = 'to'; to.textContent = A[(i + 25) % 26];
      cell.append(from, to);
      grid.appendChild(cell);
    }
    $('#btn-alphabet').addEventListener('click', (e) => {
      const box = $('#alphabet');
      box.hidden = !box.hidden;
      e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
      e.currentTarget.textContent = box.hidden ? 'Entschlüsselungshilfe zeigen' : 'Entschlüsselungshilfe ausblenden';
    });

  }

  /* ================================================================ boot */
  function boot() {
    initSnow();
    wire();
    // Demo: index.html#finale jumps straight to Santa eating the finished house (nothing is saved).
    // Demo: index.html#level1 … #level6 opens that riddle directly (earlier ones count as solved, nothing is saved).
    const lv = /^#level([1-6])$/.exec(window.location.hash);
    if (lv) {
      const n = Number(lv[1]);
      demo = true;
      S = freshState();
      S.status = 'playing';
      S.completed = n - 1;
      S.level = n;
      S.startedAt = Date.now();
      for (let k = 1; k < n; k++) { LEVEL_PARTS[k].forEach((part) => { S.solved[part] = true; }); S.levelPoints[k] = 100; }
      enterGame();
      return;
    }
    if (window.location.hash === '#finale') {
      demo = true;
      S = freshState();
      S.status = 'playing';
      S.completed = 6;
      S.level = 7;
      S.startedAt = Date.now() - 8 * 60 * 1000;
      S.finishedAt = Date.now();
      ALL_PARTS.forEach((part) => { S.solved[part] = true; });
      for (let n = 1; n <= 6; n++) S.levelPoints[n] = 100;
      enterGame();
      return;
    }
    const saved = load();
    if (saved && saved.status === 'playing') {
      if (saved.level > 6) { S = saved; enterGame(); return; }
      S = saved;
      $('#btn-start').textContent = 'SPIEL FORTSETZEN';
      $('#start-resume').hidden = false;
    } else if (saved) {
      clearSave();
    }
    let auto = false;
    try { auto = sessionStorage.getItem(AUTOSTART_KEY) === '1'; sessionStorage.removeItem(AUTOSTART_KEY); } catch (e) { /* ignore */ }
    if (auto) newGame();
  }

  // Expose the checkers for the self-test page only.
  window.__escapeRoomTest = { norm, isPerfektQuestion, analyseStory, countAdjectives, splitSentences, checkTranslation1, sentenceAnswerOk, explanation3Ok, decode4Ok, german4Ok, tense5Ok, russian5Ok, form5Ok };

  boot();
})();
