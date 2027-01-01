/**
 * app.js — Main Application Logic (v2)
 * SPA router, view rendering, and all study mode logic.
 * Features: 5 quiz directions, kanji section, instructions, timers, difficulty filters
 */

const App = (() => {
  let currentView = null;
  let currentCleanup = null;

  // ─── Constants ──────────────────────────────────────────────

  const DIRECTIONS = [
    { id: 'jp2en', label: 'JP → EN', icon: '日→英', desc: 'Japanese word, pick English meaning' },
    { id: 'en2jp', label: 'EN → JP', icon: '英→日', desc: 'English meaning, pick Japanese word' },
    { id: 'hira2kanji', label: 'ひら→漢', icon: 'ひ→漢', desc: 'Hiragana reading, pick the Kanji' },
    { id: 'kanji2hira', label: '漢→ひら', icon: '漢→ひ', desc: 'Kanji word, pick the Hiragana' },
    { id: 'mix', label: 'Random Mix', icon: '🔀', desc: 'All types mixed randomly' },
  ];

  const DIFFICULTY_LEVELS = [
    { id: 'all', label: '📚 All' },
    { id: 'new', label: '🆕 New' },
    { id: 'learning', label: '📖 Learning' },
    { id: 'reviewing', label: '🔄 Reviewing' },
    { id: 'mastered', label: '⭐ Mastered' },
  ];

  const TIPS = [
    "💡 Practice 20 words daily for best retention",
    "💡 Use SRS review to strengthen weak words",
    "💡 Try different quiz directions to deepen understanding",
    "💡 The Kanji section helps you recognize individual characters",
    "💡 Flashcards are great for initial exposure to new words",
    "💡 Typing practice reinforces spelling and recall",
    "💡 The matching game is a fun way to review vocabulary",
    "💡 Study consistently — even 5 minutes a day helps!",
    "💡 Focus on words you get wrong more often",
    "💡 Mix up your study modes to stay engaged",
  ];

  // ─── Router ────────────────────────────────────────────────

  const THEME_KEY = 'n5vocab_theme';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let themeTransition = null;

  function init() {
    initTheme();
    initInteractionFeedback();
    if (typeof KanjiHelper !== 'undefined') KanjiHelper.init();
    window.addEventListener('hashchange', handleRoute);
    handleRoute();
    Storage.updateStreak();
  }

  // ─── Theme ─────────────────────────────────────────────────

  const isDarkTheme = () => document.documentElement.classList.contains('dark');

  function initTheme() {
    // The inline script in index.html already set the class before first paint
    applyTheme(isDarkTheme());

    const toggleBtn = document.getElementById('theme-toggle');
    toggleBtn?.addEventListener('click', () => {
      const isDark = !isDarkTheme();
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
      switchTheme(isDark, toggleBtn);
    });
  }

  function applyTheme(isDark) {
    document.documentElement.classList.toggle('dark', isDark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#151917' : '#ede9e3');
    const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    const toggleBtn = document.getElementById('theme-toggle');
    toggleBtn?.setAttribute('aria-label', label);
    toggleBtn?.setAttribute('title', label);
    document.dispatchEvent(new CustomEvent('themechange', { detail: { isDark } }));
  }

  // Changes the theme with an ink blot that spreads from the toggle button
  function switchTheme(isDark, originEl) {
    const root = document.documentElement;
    if (reducedMotion.matches) { applyTheme(isDark); return; }

    if (!document.startViewTransition) {
      root.classList.add('theme-fading');
      applyTheme(isDark);
      setTimeout(() => root.classList.remove('theme-fading'), 500);
      return;
    }

    themeTransition?.skipTransition();
    root.classList.add('theme-switching');
    const transition = document.startViewTransition(() => applyTheme(isDark));
    themeTransition = transition;

    transition.ready.then(() => {
      const box = originEl.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const farthestCorner = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const fullSize = farthestCorner / (1 - 0.17); // the blot's deepest dent still covers the corner
      root.animate(
        { clipPath: [inkBlot(x, y, 0), inkBlot(x, y, fullSize * 0.45, 0.9), inkBlot(x, y, fullSize, 1.8)] },
        { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(() => { /* skipped by a newer switch: the theme itself is already applied */ });

    transition.finished.finally(() => {
      if (themeTransition !== transition) return;
      themeTransition = null;
      root.classList.remove('theme-switching');
    }).catch(e => console.warn('Theme switch failed:', e));
  }

  // A circle with an uneven edge. `drift` turns the bumps so the edge moves as it grows.
  function inkBlot(x, y, radius, drift = 0) {
    const points = [];
    for (let i = 0; i < 90; i++) {
      const angle = (i / 90) * Math.PI * 2;
      const wobble = 0.09 * Math.sin(3 * angle + drift) + 0.05 * Math.sin(7 * angle - drift * 2) + 0.03 * Math.sin(12 * angle + drift * 3);
      const r = radius * (1 + wobble);
      points.push(`${(x + Math.cos(angle) * r).toFixed(1)}px ${(y + Math.sin(angle) * r).toFixed(1)}px`);
    }
    return `polygon(${points.join(', ')})`;
  }

  // ─── Interaction Feedback ──────────────────────────────────

  const RIPPLE_TARGETS = '.btn, .filter-chip, .difficulty-chip, .session-btn, .direction-option, .grid-size-option, .quiz-option, .srs-btn, .mode-card, .category-card, .kanji-card, .instructions-toggle, .kanji-accordion-header';

  function initInteractionFeedback() {
    // Capture phase: the ripple starts before a view's own click handler runs
    document.addEventListener('click', e => {
      const target = e.target.closest?.(RIPPLE_TARGETS);
      if (target) addRipple(target, e);
    }, true);

    // Cards built from <div role="button"> answer to Enter and Space like real buttons
    document.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"]')) {
        e.preventDefault();
        if (!e.repeat) e.target.click();
      }
    });
  }

  function addRipple(target, e) {
    if (reducedMotion.matches) return;
    const box = target.getBoundingClientRect();
    // Keyboard clicks have no pointer position, so start from the centre
    const fromPointer = e.clientX !== 0 || e.clientY !== 0;
    const x = fromPointer ? e.clientX - box.left : box.width / 2;
    const y = fromPointer ? e.clientY - box.top : box.height / 2;
    const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));

    const ripple = document.createElement('span');
    ripple.className = 'ink-ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.width = ripple.style.height = `${radius * 2}px`;
    ripple.style.left = `${x - radius}px`;
    ripple.style.top = `${y - radius}px`;
    ripple.addEventListener('animationend', () => ripple.remove());
    target.append(ripple);
  }

  // Restarts a one-shot CSS animation class
  function replay(el, className) {
    if (!el) return;
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  function burstPetals(el, count = 12) {
    if (!el || reducedMotion.matches) return;
    const box = el.getBoundingClientRect();
    const layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const distance = 60 + Math.random() * 70;
      const petal = document.createElement('span');
      petal.className = 'petal';
      petal.style.left = `${box.left + box.width / 2 - 6}px`;
      petal.style.top = `${box.top + box.height / 2 - 6}px`;
      petal.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      petal.style.setProperty('--dy', `${Math.sin(angle) * distance + 30}px`);
      petal.style.setProperty('--spin', `${Math.random() * 540 - 270}deg`);
      layer.append(petal);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 1100);
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = message;
    toast.append(icon, text);
    container.replaceChildren(toast); // newest message wins, so toasts never pile up
    setTimeout(() => toast.classList.add('leaving'), 2600);
    setTimeout(() => toast.remove(), 2850);
  }

  // ─── View Timing ───────────────────────────────────────────

  // Delayed steps ("next question") belong to the view that started them.
  // handleRoute cancels them, so they can't draw over the page you moved to.
  const pendingSteps = new Set();

  function later(fn, ms) {
    const id = setTimeout(() => { pendingSteps.delete(id); fn(); }, ms);
    pendingSteps.add(id);
    return id;
  }

  function cancelPendingSteps() {
    pendingSteps.forEach(clearTimeout);
    pendingSteps.clear();
  }

  // Plays the entrance animation and starts the new page or step from the top
  function playEnter() {
    replay(document.getElementById('app-content'), 'view-enter');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleRoute() {
    const hash = window.location.hash || '#/dashboard';
    const cleanHash = hash.replace('#/', '');
    const [pathPart, queryPart] = cleanHash.split('?');
    const path = pathPart || 'dashboard';

    const queryParams = {};
    if (queryPart) {
      queryPart.split('&').forEach(param => {
        const [key, val] = param.split('=');
        queryParams[key] = decodeURIComponent(val || '');
      });
    }

    cancelPendingSteps();
    if (currentCleanup) {
      currentCleanup();
      currentCleanup = null;
    }

    const activeHref = '#/' + (path === 'kanji-writing' ? 'kanji' : path);
    document.querySelectorAll('.nav-link').forEach(link => {
      const isActive = link.getAttribute('href') === activeHref;
      link.classList.toggle('active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    const app = document.getElementById('app-content');

    // Track mode usage (not for dashboard/categories/kanji browse)
    if (['flashcards', 'quiz', 'typing', 'matching', 'srs', 'kanji-writing'].includes(path)) {
      Storage.setLastMode(path);
      Storage.incrementModeUsage(path);
    }

    switch (path) {
      case 'dashboard': renderDashboard(app); break;
      case 'categories': renderCategories(app); break;
      case 'flashcards': renderFlashcards(app); break;
      case 'quiz': renderQuiz(app); break;
      case 'typing': renderTyping(app); break;
      case 'matching': renderMatching(app); break;
      case 'kanji': renderKanji(app); break;
      case 'kanji-writing': renderKanjiWriting(app, queryParams); break;
      case 'srs': renderSRS(app); break;
      default: renderDashboard(app); break;
    }

    currentView = path;
    playEnter();
  }

  function navigate(path) {
    window.location.hash = '#/' + path;
  }

  // ─── Utility ───────────────────────────────────────────────

  function shuffleArray(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function levenshtein(a, b) {
    const matrix = Array.from({ length: b.length + 1 }, (_, i) =>
      Array.from({ length: a.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
    );
    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        matrix[i][j] = b[i - 1] === a[j - 1]
          ? matrix[i - 1][j - 1]
          : Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
      }
    }
    return matrix[b.length][a.length];
  }

  function fuzzyMatch(input, target) {
    const a = input.toLowerCase().trim();
    const b = target.toLowerCase().trim();
    if (a === b) return true;
    const parts = b.split(/[,;\/]/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (a === trimmed) return true;
      if (trimmed.startsWith('to ') && a === trimmed.substring(3)) return true;
      if (a.startsWith('to ') && a.substring(3) === trimmed) return true;
      if (trimmed.length > 3 && levenshtein(a, trimmed) <= 1) return true;
    }
    return false;
  }

  function getCategoryIcon(category) {
    const icons = {
      verb: '動', 'i-adjective': '形', 'na-adjective': '的',
      noun: '名', adverb: '副', counter: '数',
      time: '時', number: '番', pronoun: '代',
      expression: '話', other: '他'
    };
    return icons[category] || '？';
  }

  function getCategoryDisplayName(category) {
    const names = {
      verb: 'Verbs', 'i-adjective': 'い-Adjectives', 'na-adjective': 'な-Adjectives',
      noun: 'Nouns', adverb: 'Adverbs', counter: 'Counters',
      time: 'Time', number: 'Numbers', pronoun: 'Pronouns',
      expression: 'Expressions', other: 'Other'
    };
    return names[category] || category;
  }

  function getResultMessage(pct) {
    if (pct >= 95) return '🌸 Perfect! You\'re a master! 🌸';
    if (pct >= 80) return '🎯 Excellent work! Keep it up!';
    if (pct >= 60) return '👍 Good progress! Keep studying!';
    if (pct >= 40) return '💪 Getting there! Practice makes perfect!';
    return '📚 Keep studying! You\'ll improve!';
  }

  function getWordsWithKanji() {
    return N5_VOCABULARY.filter(w => w.kanji !== w.reading);
  }

  function getFilteredWords(category, difficulty) {
    let words = (!category || category === 'all') ? N5_VOCABULARY : N5_VOCABULARY.filter(w => w.category === category);
    if (difficulty && difficulty !== 'all') {
      words = words.filter(w => Storage.getWordMasteryLevel(w.id) === difficulty);
    }
    return words;
  }

  function getFilteredWordsForDirection(category, difficulty, direction) {
    let words = getFilteredWords(category, difficulty);
    if (direction === 'hira2kanji' || direction === 'kanji2hira') {
      words = words.filter(w => w.kanji !== w.reading);
    }
    return words;
  }

  function pickDirection(selectedDirection) {
    if (selectedDirection === 'mix') {
      const dirs = ['jp2en', 'en2jp', 'hira2kanji', 'kanji2hira'];
      return dirs[Math.floor(Math.random() * dirs.length)];
    }
    return selectedDirection;
  }

  // ─── Shared UI Components ──────────────────────────────────

  // Line icon from the set in index.html. Kanji study uses its own character.
  function icon(name) {
    return name === 'kanji'
      ? '<span class="icon-glyph" aria-hidden="true">漢</span>'
      : `<svg class="icon" aria-hidden="true"><use href="#icon-${name}" /></svg>`;
  }

  function renderInstructions(title, items, shortcuts) {
    return `
      <div class="instructions-panel">
        <button class="instructions-toggle" aria-expanded="false" onclick="const open = this.classList.toggle('open'); this.setAttribute('aria-expanded', open); this.nextElementSibling.classList.toggle('open', open);">
          <span>ℹ️ ${title}</span>
          <span class="instructions-toggle-icon">▼</span>
        </button>
        <div class="instructions-content">
          <div class="instructions-body">
            <ul>
              ${items.map(i => `<li>${i}</li>`).join('')}
            </ul>
            ${shortcuts ? `<p class="instructions-shortcuts">⌨️ ${shortcuts}</p>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderDirectionSelector(selected) {
    return `
      <div class="setup-section">
        <div class="setup-section-title"><span class="setup-section-icon">🎯</span> Quiz Direction</div>
        <div class="direction-selector">
          ${DIRECTIONS.map(d => `
            <button class="direction-option ${d.id === selected ? 'active' : ''}" aria-pressed="${d.id === selected}" data-direction="${d.id}" title="${d.desc}">
              <span class="direction-option-icon">${d.icon}</span>
              <span class="direction-option-label">${d.label}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderCategoryFilter(selectedCategory) {
    const categories = ['all', ...Object.keys(N5_CATEGORIES)];
    return `
      <div class="setup-section">
        <div class="setup-section-title"><span class="setup-section-icon">📂</span> Category</div>
        <div class="category-filter">
          ${categories.map(cat => `
            <button class="filter-chip ${cat === selectedCategory ? 'active' : ''}" aria-pressed="${cat === selectedCategory}" data-category="${cat}">
              ${cat === 'all' ? '📚 All' : getCategoryIcon(cat) + ' ' + getCategoryDisplayName(cat)}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderDifficultyFilter(selected) {
    return `
      <div class="setup-section">
        <div class="setup-section-title"><span class="setup-section-icon">📊</span> Difficulty</div>
        <div class="difficulty-filter">
          ${DIFFICULTY_LEVELS.map(d => `
            <button class="difficulty-chip ${d.id === selected ? 'active' : ''}" aria-pressed="${d.id === selected}" data-level="${d.id}">${d.label}</button>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderSessionSelector(current) {
    return `
      <div class="setup-section">
        <div class="setup-section-title"><span class="setup-section-icon">🔢</span> Session Size</div>
        <div class="session-selector">
          <span class="session-label">Cards:</span>
          ${[10, 20, 50].map(n => `
            <button class="session-btn ${n === current ? 'active' : ''}" aria-pressed="${n === current}" data-count="${n}">${n}</button>
          `).join('')}
          <button class="session-btn ${current === -1 ? 'active' : ''}" aria-pressed="${current === -1}" data-count="-1">All</button>
        </div>
      </div>
    `;
  }

  function renderTimerSelector(current) {
    return `
      <div class="setup-section">
        <div class="setup-section-title"><span class="setup-section-icon">⏱️</span> Timer</div>
        <div class="session-selector">
          <span class="session-label">Per question:</span>
          ${[0, 10, 15, 30].map(n => `
            <button class="session-btn timer-option ${n === current ? 'active' : ''}" aria-pressed="${n === current}" data-timer="${n}">${n === 0 ? 'Off' : n + 's'}</button>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Marks one option as selected in place. Rebuilding the page here would destroy
  // the clicked button, along with its press animation and keyboard focus.
  function bindOptions(container, selector, onSelect) {
    const options = [...container.querySelectorAll(selector)];
    options.forEach(option => {
      option.addEventListener('click', () => {
        options.forEach(o => {
          o.classList.toggle('active', o === option);
          o.setAttribute('aria-pressed', o === option);
        });
        replay(option, 'just-selected');
        onSelect(option.dataset);
      });
    });
  }

  function bindSetupListeners(container, state) {
    bindOptions(container, '[data-direction]', d => { state.direction = d.direction; });
    bindOptions(container, '.filter-chip', d => { state.category = d.category; });
    bindOptions(container, '.difficulty-chip', d => { state.difficulty = d.level; });
    bindOptions(container, '[data-count]', d => { state.sessionSize = Number.parseInt(d.count); });
    bindOptions(container, '[data-timer]', d => { state.timer = Number.parseInt(d.timer); });
  }

  function celebrateResults(container, pct) {
    playEnter();
    if (pct >= 80) later(() => burstPetals(container.querySelector('.results-pct'), 22), 350);
  }

  // Screen readers only get the side that is facing up, so the answer isn't read out early
  function turnCard(card, isFlipped) {
    card.classList.toggle('flipped', isFlipped);
    card.querySelector('.flashcard-front').setAttribute('aria-hidden', isFlipped);
    card.querySelector('.flashcard-back').setAttribute('aria-hidden', !isFlipped);
  }

  // Confirms a flashcard or SRS answer: stamps the card, lights the chosen button
  // (also when answered from the keyboard), throws the card aside, then continues.
  function throwCard({ button, stamp, stampClass, toLeft }, onDone) {
    const stage = document.querySelector('.flashcard-stage');
    if (stage) {
      const mark = document.createElement('div');
      mark.className = `card-stamp ${stampClass}`;
      mark.textContent = stamp;
      stage.append(mark);
      stage.classList.add(toLeft ? 'fly-left' : 'fly-right');
    }
    document.querySelectorAll('.answer-actions button').forEach(b => { b.disabled = true; });
    button?.classList.add('chosen');
    later(onDone, 560);
  }

  // ═══════════════════════════════════════════════════════════
  // DASHBOARD VIEW
  // ═══════════════════════════════════════════════════════════

  function renderDashboard(container) {
    const streak = Storage.getStreakData();
    const progress = Storage.getOverallProgress();
    const todayStats = Storage.getTodayStats();
    const accuracy = Storage.getOverallAccuracy();
    const srsStats = SRS.getStats();
    const catProgress = Storage.getCategoryProgress();
    const lastMode = Storage.getLastMode();
    const modeUsage = Storage.getModeUsage();

    const learnedPct = progress.total > 0 ? Math.round(((progress.mastered + progress.reviewing + progress.learning) / progress.total) * 100) : 0;
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (learnedPct / 100) * circumference;

    const tip = TIPS[Math.floor((Date.now() / 86400000) % TIPS.length)];

    // Sort modes by usage
    const modes = [
      { id: 'flashcards', name: 'Flashcards', desc: 'Flip cards to reveal meanings' },
      { id: 'quiz', name: 'Multiple Choice', desc: 'Pick the correct answer' },
      { id: 'typing', name: 'Typing Practice', desc: 'Type the answer' },
      { id: 'matching', name: 'Matching Game', desc: 'Match Japanese to English' },
      { id: 'kanji', name: 'Kanji Study', desc: 'Learn individual kanji' },
      { id: 'srs', name: 'Spaced Repetition', desc: 'Smart review scheduling', badge: srsStats.dueCount > 0 ? srsStats.dueCount : null },
    ];
    modes.sort((a, b) => (modeUsage[b.id] || 0) - (modeUsage[a.id] || 0));

    const modeNames = { flashcards: 'Flashcards', quiz: 'Quiz', typing: 'Typing', matching: 'Matching', kanji: 'Kanji', srs: 'SRS Review' };

    container.innerHTML = `
      <div class="dashboard">


        <div class="dashboard-header">
          <h1 class="dashboard-title">
            <span class="title-jp">漢字マスター</span>
            <span class="title-en">Kanji Reviewer</span>
          </h1>
          ${streak.currentStreak > 0 ? `
            <div class="streak-badge" title="Study streak">
              <span class="streak-fire">🔥</span>
              <span class="streak-count">${streak.currentStreak}</span>
              <span class="streak-label">day${streak.currentStreak !== 1 ? 's' : ''}</span>
            </div>
          ` : ''}
        </div>

        <!-- Quick Stats Bar -->
        <div class="quick-stats-bar">
          <div class="quick-stat">
            <span class="quick-stat-value">${progress.total}</span>
            <span class="quick-stat-label">Total Words</span>
          </div>
          <div class="quick-stat">
            <span class="quick-stat-value accent">${progress.mastered + progress.reviewing + progress.learning}</span>
            <span class="quick-stat-label">Learned</span>
          </div>
          <div class="quick-stat">
            <span class="quick-stat-value wisteria">${srsStats.dueCount}</span>
            <span class="quick-stat-label">Due Review</span>
          </div>
          <div class="quick-stat">
            <span class="quick-stat-value gold">${todayStats.reviewed}/20</span>
            <span class="quick-stat-label">Today's Goal</span>
          </div>
        </div>

        <!-- Tip Banner -->
        <div class="tip-banner">
          ${tip}
        </div>

        ${lastMode ? `
          <div class="continue-section">
            <a href="#/${lastMode}" class="btn btn-primary btn-lg continue-btn">
              ▶ Continue ${modeNames[lastMode] || lastMode}
            </a>
          </div>
        ` : ''}

        <div class="dashboard-grid">
          <!-- Progress Ring -->
          <div class="stat-card stat-card-progress">
            <div class="progress-ring-container">
              <svg class="progress-ring" width="140" height="140" viewBox="0 0 140 140">
                <circle class="progress-ring-bg" cx="70" cy="70" r="${radius}" />
                <circle class="progress-ring-fill" cx="70" cy="70" r="${radius}"
                  style="--ring-length: ${circumference}; stroke-dasharray: ${circumference}; stroke-dashoffset: ${offset};" />
              </svg>
              <div class="progress-ring-text">
                <span class="progress-ring-pct">${learnedPct}%</span>
                <span class="progress-ring-label">Learned</span>
              </div>
            </div>
            <div class="progress-stats">
              <div class="progress-stat"><span class="stat-num">${progress.mastered}</span><span class="stat-lbl">Mastered</span></div>
              <div class="progress-stat"><span class="stat-num">${progress.reviewing}</span><span class="stat-lbl">Reviewing</span></div>
              <div class="progress-stat"><span class="stat-num">${progress.learning}</span><span class="stat-lbl">Learning</span></div>
              <div class="progress-stat"><span class="stat-num">${progress.new}</span><span class="stat-lbl">New</span></div>
            </div>
          </div>

          <!-- Today's Stats -->
          <div class="stat-card stat-card-today">
            <h3 class="stat-card-title">Today's Study</h3>
            <div class="today-stats">
              <div class="today-stat"><span class="today-num">${todayStats.reviewed}</span><span class="today-lbl">Reviewed</span></div>
              <div class="today-stat"><span class="today-num">${todayStats.correct}</span><span class="today-lbl">Correct</span></div>
              <div class="today-stat"><span class="today-num">${Storage.getTodayAccuracy()}%</span><span class="today-lbl">Accuracy</span></div>
            </div>
            ${accuracy > 0 ? `
              <div class="overall-accuracy">
                <span class="accuracy-label">Overall Accuracy</span>
                <div class="progress-bar"><div class="progress-bar-fill" style="width: ${accuracy}%"></div></div>
                <span class="accuracy-value">${accuracy}%</span>
              </div>
            ` : ''}
          </div>

          <!-- SRS Status -->
          <div class="stat-card stat-card-srs">
            <h3 class="stat-card-title">Spaced Repetition</h3>
            <div class="srs-status">
              ${srsStats.dueCount > 0 ? `
                <div class="srs-due-badge"><span class="srs-due-num">${srsStats.dueCount}</span><span class="srs-due-label">cards due for review</span></div>
                <a href="#/srs" class="btn btn-primary btn-sm">Review Now</a>
              ` : `
                <div class="srs-caught-up"><span class="srs-emoji">🎉</span><span>You're all caught up!</span></div>
              `}
            </div>
          </div>
        </div>

        <!-- Study Modes -->
        <h2 class="section-title">Study Modes</h2>
        <div class="mode-grid">
          ${modes.map(m => `
            <a href="#/${m.id}" class="mode-card" id="mode-${m.id}">
              <div class="mode-icon">${icon(m.id)}</div>
              <div class="mode-info"><h3>${m.name}</h3><p>${m.desc}</p></div>
              ${m.badge ? `<span class="mode-badge">${m.badge}</span>` : ''}
            </a>
          `).join('')}
          <a href="#/categories" class="mode-card" id="mode-categories">
            <div class="mode-icon">${icon('categories')}</div>
            <div class="mode-info"><h3>Browse Words</h3><p>Explore by category</p></div>
          </a>
        </div>

        <!-- Category Progress -->
        ${Object.keys(catProgress).length > 0 ? `
          <h2 class="section-title">Category Progress</h2>
          <div class="category-progress-list">
            ${Object.entries(catProgress).map(([cat, data]) => {
              const pct = data.total > 0 ? Math.round(((data.mastered + data.reviewing) / data.total) * 100) : 0;
              return `
                <div class="category-progress-item">
                  <div class="cat-prog-header">
                    <span class="cat-prog-icon">${getCategoryIcon(cat)}</span>
                    <span class="cat-prog-name">${getCategoryDisplayName(cat)}</span>
                    <span class="cat-prog-pct">${pct}%</span>
                  </div>
                  <div class="progress-bar"><div class="progress-bar-fill" style="width: ${pct}%; --bar-color: ${N5_CATEGORIES[cat]?.color || 'var(--accent-sakura)'}"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        <!-- Settings / Reset -->
        <div class="settings-section">
          <h3 class="settings-title">⚙️ Settings</h3>
          <div class="danger-zone">
            <p>Reset all progress, streaks, and study data. This action cannot be undone.</p>
            <button class="btn btn-danger btn-sm" id="reset-btn">🗑️ Reset All Progress</button>
          </div>
        </div>
      </div>
    `;

    // Reset handler
    document.getElementById('reset-btn')?.addEventListener('click', () => {
      if (confirm('⚠️ Are you sure? This will erase ALL your progress, streaks, and study data. This cannot be undone.')) {
        Storage.resetAllData();
        // The theme is stored under the same prefix, but it isn't study progress
        localStorage.setItem(THEME_KEY, isDarkTheme() ? 'dark' : 'light');
        renderDashboard(container);
        playEnter();
        showToast('All progress has been reset');
      }
    });
  }

  // ═══════════════════════════════════════════════════════════
  // CATEGORY BROWSER VIEW
  // ═══════════════════════════════════════════════════════════

  function renderCategories(container) {
    const catProgress = Storage.getCategoryProgress();
    const categories = {};
    for (const word of N5_VOCABULARY) {
      if (!categories[word.category]) categories[word.category] = [];
      categories[word.category].push(word);
    }

    container.innerHTML = `
      <div class="categories-view">
        <div class="view-header">
          <h1>${icon('categories')} Browse Vocabulary</h1>
          <p class="view-subtitle">${N5_VOCABULARY.length} words across ${Object.keys(categories).length} categories</p>
        </div>
        <div class="search-bar-container">
          <input type="text" id="word-search" class="search-input" placeholder="Search words..." autocomplete="off" />
        </div>
        <div class="category-grid" id="category-grid">
          ${Object.entries(categories).map(([cat, words]) => {
            const cp = catProgress[cat] || { total: words.length, mastered: 0, reviewing: 0 };
            const pct = cp.total > 0 ? Math.round(((cp.mastered + cp.reviewing) / cp.total) * 100) : 0;
            return `
              <div class="category-card" role="button" tabindex="0" data-category="${cat}">
                <div class="category-card-header">
                  <span class="category-icon" style="--cat-color: ${N5_CATEGORIES[cat]?.color || 'var(--accent-sakura)'}">${getCategoryIcon(cat)}</span>
                  <div><h3>${getCategoryDisplayName(cat)}</h3><span class="category-count">${words.length} words</span></div>
                </div>
                <div class="progress-bar progress-bar-sm"><div class="progress-bar-fill" style="width: ${pct}%; --bar-color: ${N5_CATEGORIES[cat]?.color || 'var(--accent-sakura)'}"></div></div>
                <span class="category-pct">${pct}% mastered</span>
              </div>
            `;
          }).join('')}
        </div>
        <div id="word-list-panel" class="word-list-panel" style="display:none;">
          <button class="btn btn-secondary btn-sm" id="back-to-categories">← Back</button>
          <h2 id="word-list-title"></h2>
          <div class="word-list" id="word-list"></div>
        </div>
      </div>
    `;

    const grid = document.getElementById('category-grid');
    const panel = document.getElementById('word-list-panel');

    grid.addEventListener('click', e => {
      const card = e.target.closest('.category-card');
      if (!card) return;
      showWordList(card.dataset.category, categories[card.dataset.category]);
    });

    document.getElementById('back-to-categories').addEventListener('click', () => {
      panel.style.display = 'none';
      grid.style.display = '';
      document.querySelector('.search-bar-container').style.display = '';
    });

    const searchInput = document.getElementById('word-search');
    searchInput.addEventListener('input', () => {
      const query = searchInput.value.toLowerCase().trim();
      if (query.length === 0) { grid.style.display = ''; panel.style.display = 'none'; return; }
      const results = N5_VOCABULARY.filter(w => w.kanji.includes(query) || w.reading.includes(query) || w.meaning.toLowerCase().includes(query));
      showWordList(`Search: "${searchInput.value}"`, results);
    });

    function showWordList(title, words) {
      grid.style.display = 'none';
      panel.style.display = '';
      document.getElementById('word-list-title').textContent = typeof title === 'string' && !title.startsWith('Search') ? getCategoryDisplayName(title) : title;
      document.getElementById('word-list').innerHTML = words.map(w => {
        const mastery = Storage.getWordMasteryLevel(w.id);
        return `
          <div class="word-item">
            <div class="word-japanese">
              <span class="word-kanji">${w.kanji}</span>
              ${w.kanji !== w.reading ? `<span class="word-reading">${w.reading}</span>` : ''}
            </div>
            <div class="word-meaning">${w.meaning}</div>
            <span class="word-mastery-tag tag tag-${mastery}">${mastery}</span>
          </div>
        `;
      }).join('');
    }
  }

  // ═══════════════════════════════════════════════════════════
  // FLASHCARD MODE
  // ═══════════════════════════════════════════════════════════

  function renderFlashcards(container) {
    let state = { category: 'all', sessionSize: 20, difficulty: 'all' };
    let cards = [], currentIndex = 0, isFlipped = false, actionsShown = false, locked = false, sessionCorrect = 0, sessionTotal = 0;
    let keyHandler = null;

    function startSession() {
      const pool = getFilteredWords(state.category, state.difficulty);
      if (pool.length === 0) { container.innerHTML = emptyState('No words match your filters', 'Try changing category or difficulty.'); return; }
      const count = state.sessionSize === -1 ? pool.length : Math.min(state.sessionSize, pool.length);
      cards = shuffleArray(pool).slice(0, count);
      currentIndex = 0; isFlipped = false; actionsShown = false; sessionCorrect = 0; sessionTotal = 0;
      renderCard();
      playEnter();
    }

    function renderSetup() {
      container.innerHTML = `
        <div class="study-setup">
          <div class="view-header"><h1>${icon('flashcards')} Flashcards</h1><p class="view-subtitle">Flip cards to test your knowledge</p></div>
          ${renderInstructions('How to Play', [
            'A Japanese word is shown on the front of the card',
            'Click or tap the card to flip it and reveal the English meaning',
            'Click again to flip back — you can toggle freely!',
            'Rate yourself: <strong>Know</strong> ✓ or <strong>Don\'t Know</strong> ✕',
            'Swipe right = Know, Swipe left = Don\'t Know (mobile)',
          ], 'Space: Flip | →: Know | ←: Don\'t Know')}
          ${renderCategoryFilter(state.category)}
          ${renderDifficultyFilter(state.difficulty)}
          ${renderSessionSelector(state.sessionSize)}
          <button class="btn btn-primary btn-lg" id="start-btn">Start Studying</button>
        </div>
      `;
      bindSetupListeners(container, state);
      document.getElementById('start-btn').addEventListener('click', startSession);
    }

    function renderCard() {
      if (currentIndex >= cards.length) { renderResults(); return; }
      const word = cards[currentIndex];
      isFlipped = false; actionsShown = false; locked = false;

      container.innerHTML = `
        <div class="flashcard-view">
          <div class="card-counter">${currentIndex + 1} / ${cards.length}</div>
          <div class="flashcard-container">
            <div class="flashcard-stage">
              <div class="flashcard" id="flashcard" role="button" tabindex="0">
                <div class="flashcard-front">
                  <span class="flashcard-reading">${word.kanji !== word.reading ? word.reading : ''}</span>
                  <span class="flashcard-kanji">${word.kanji}</span>
                  <span class="flashcard-hint">Tap to flip</span>
                </div>
                <div class="flashcard-back" aria-hidden="true">
                  <span class="flashcard-meaning">${word.meaning}</span>
                  <span class="tag">${getCategoryDisplayName(word.category)}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="flashcard-actions answer-actions" id="flashcard-actions">
            <button class="btn btn-danger" id="fc-dont-know">✕ Don't Know</button>
            <button class="btn btn-success" id="fc-know">✓ Know</button>
          </div>
          <div class="keyboard-hints"><span>Space: Flip</span> <span>←: Don't Know</span> <span>→: Know</span></div>
        </div>
      `;

      const flashcard = document.getElementById('flashcard');
      flashcard.addEventListener('click', flipCard);

      document.getElementById('fc-know').addEventListener('click', () => answer(true));
      document.getElementById('fc-dont-know').addEventListener('click', () => answer(false));

      let touchStartX = 0;
      flashcard.addEventListener('touchstart', e => { touchStartX = e.changedTouches[0].screenX; }, { passive: true });
      flashcard.addEventListener('touchend', e => {
        const diff = e.changedTouches[0].screenX - touchStartX;
        if (actionsShown && Math.abs(diff) > 50) answer(diff > 0);
      }, { passive: true });
    }

    function flipCard() {
      const flashcard = document.getElementById('flashcard');
      if (!flashcard || locked) return;
      isFlipped = !isFlipped;
      turnCard(flashcard, isFlipped);
      document.getElementById('flashcard-actions').classList.add('shown');
      actionsShown = true;
    }

    function answer(correct) {
      if (locked || !actionsShown || currentIndex >= cards.length) return;
      locked = true;
      Storage.recordAnswer(cards[currentIndex].id, correct);
      Storage.updateStreak();
      if (correct) sessionCorrect++;
      sessionTotal++;
      throwCard({
        button: document.getElementById(correct ? 'fc-know' : 'fc-dont-know'),
        stamp: correct ? '✓ Know' : '✕ Not yet',
        stampClass: correct ? 'stamp-know' : 'stamp-dont-know',
        toLeft: !correct,
      }, () => { currentIndex++; renderCard(); });
    }

    function renderResults() {
      const pct = sessionTotal > 0 ? Math.round((sessionCorrect / sessionTotal) * 100) : 0;
      container.innerHTML = `
        <div class="results-view"><div class="results-card">
          <h2>Session Complete!</h2>
          <div class="results-score"><span class="results-pct">${pct}%</span><span class="results-label">${sessionCorrect} / ${sessionTotal} correct</span></div>
          <div class="results-message">${getResultMessage(pct)}</div>
          <div class="results-actions">
            <button class="btn btn-primary" id="restart-btn">Study Again</button>
            <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
          </div>
        </div></div>
      `;
      celebrateResults(container, pct);
      document.getElementById('restart-btn').addEventListener('click', () => { renderSetup(); playEnter(); });
    }

    keyHandler = (e) => {
      if (currentView !== 'flashcards') return;
      if (e.key === ' ' || e.key === 'Spacebar') {
        // Already handled by a focused card, or meant for a focused button
        if (e.defaultPrevented || e.target.closest?.('button, a')) return;
        if (!document.getElementById('flashcard')) return;
        e.preventDefault();
        if (!e.repeat) flipCard();
      } else if (e.key === 'ArrowRight') { answer(true); }
      else if (e.key === 'ArrowLeft') { answer(false); }
    };
    document.addEventListener('keydown', keyHandler);
    currentCleanup = () => document.removeEventListener('keydown', keyHandler);
    renderSetup();
  }

  // ═══════════════════════════════════════════════════════════
  // MULTIPLE CHOICE QUIZ
  // ═══════════════════════════════════════════════════════════

  function renderQuiz(container) {
    let state = { category: 'all', sessionSize: 20, difficulty: 'all', direction: 'jp2en', timer: 0 };
    let questions = [], currentIndex = 0, score = 0, answered = false;
    let timerInterval = null, timerRemaining = 0;

    function startSession() {
      const dir = state.direction === 'mix' ? 'jp2en' : state.direction;
      const pool = getFilteredWordsForDirection(state.category, state.difficulty, dir);
      if (pool.length < 4) { container.innerHTML = emptyState('Not enough words', 'Need at least 4 words. Try changing filters.'); return; }
      const count = state.sessionSize === -1 ? pool.length : Math.min(state.sessionSize, pool.length);
      questions = shuffleArray(pool).slice(0, count);
      currentIndex = 0; score = 0; answered = false;
      renderQuestion();
      playEnter();
    }

    function renderSetup() {
      container.innerHTML = `
        <div class="study-setup">
          <div class="view-header"><h1>${icon('quiz')} Multiple Choice Quiz</h1><p class="view-subtitle">Pick the correct answer</p></div>
          ${renderInstructions('How to Play', [
            '<strong>JP → EN:</strong> See a Japanese word, pick the English meaning',
            '<strong>EN → JP:</strong> See an English meaning, pick the Japanese word',
            '<strong>ひら → 漢:</strong> See hiragana, pick the matching kanji word',
            '<strong>漢 → ひら:</strong> See a kanji word, pick the correct hiragana reading',
            '<strong>Random Mix:</strong> All types shuffled randomly!',
            'Correct answers glow green, wrong answers shake red',
          ])}
          ${renderDirectionSelector(state.direction)}
          ${renderCategoryFilter(state.category)}
          ${renderDifficultyFilter(state.difficulty)}
          ${renderSessionSelector(state.sessionSize)}
          ${renderTimerSelector(state.timer)}
          <button class="btn btn-primary btn-lg" id="start-btn">Start Quiz</button>
        </div>
      `;
      bindSetupListeners(container, state);
      document.getElementById('start-btn').addEventListener('click', startSession);
    }

    function renderQuestion() {
      if (currentIndex >= questions.length) { renderQuizResults(); return; }
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      answered = false;
      const word = questions[currentIndex];
      const dir = pickDirection(state.direction);

      // Build question and options based on direction
      let questionDisplay, optionField, correctAnswer;
      let pool = (dir === 'hira2kanji' || dir === 'kanji2hira') ? getWordsWithKanji() : N5_VOCABULARY;
      let sameCategory = pool.filter(w => w.category === word.category && w.id !== word.id);
      if (sameCategory.length < 3) sameCategory = pool.filter(w => w.id !== word.id);
      const distractors = shuffleArray(sameCategory).slice(0, 3);

      switch (dir) {
        case 'jp2en':
          questionDisplay = `<span class="quiz-reading">${word.kanji !== word.reading ? word.reading : ''}</span><span class="quiz-word">${word.kanji}</span>`;
          correctAnswer = word.meaning;
          optionField = 'meaning';
          break;
        case 'en2jp':
          questionDisplay = `<span class="quiz-word" style="font-family: var(--font-body)">${word.meaning}</span>`;
          correctAnswer = word.kanji;
          optionField = 'kanji';
          break;
        case 'hira2kanji':
          questionDisplay = `<span class="quiz-word">${word.reading}</span><span class="quiz-reading" style="margin-top: 0.5rem">Pick the kanji</span>`;
          correctAnswer = word.kanji;
          optionField = 'kanji';
          break;
        case 'kanji2hira':
          questionDisplay = `<span class="quiz-word">${word.kanji}</span><span class="quiz-reading" style="margin-top: 0.5rem">Pick the reading</span>`;
          correctAnswer = word.reading;
          optionField = 'reading';
          break;
      }

      const allOptions = shuffleArray([word, ...distractors]);

      container.innerHTML = `
        <div class="quiz-view">
          ${state.timer > 0 ? `<div class="countdown-bar" id="countdown-bar" style="width: 100%"></div>` : ''}
          <div class="quiz-header">
            <div class="card-counter">${currentIndex + 1} / ${questions.length}</div>
            <div class="quiz-score">Score: <span id="quiz-score-value">${score}</span></div>
          </div>
          <div class="quiz-word-container">${questionDisplay}</div>
          <div class="quiz-options" id="quiz-options">
            ${allOptions.map(opt => `
              <button class="quiz-option" data-id="${opt.id}" data-correct="${opt.id === word.id}">
                ${opt[optionField]}
              </button>
            `).join('')}
          </div>
        </div>
      `;

      // Timer
      if (state.timer > 0) {
        timerRemaining = state.timer;
        const bar = document.getElementById('countdown-bar');
        timerInterval = setInterval(() => {
          timerRemaining -= 0.1;
          if (bar) {
            const pct = Math.max(0, (timerRemaining / state.timer) * 100);
            bar.style.width = pct + '%';
            bar.classList.toggle('warning', timerRemaining <= 5 && timerRemaining > 3);
            bar.classList.toggle('danger', timerRemaining <= 3);
          }
          if (timerRemaining <= 0) {
            clearInterval(timerInterval);
            timerInterval = null;
            if (!answered) { handleTimeout(word); }
          }
        }, 100);
      }

      document.querySelectorAll('.quiz-option').forEach(btn => {
        btn.addEventListener('click', () => {
          if (answered) return;
          answered = true;
          if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
          const isCorrect = btn.dataset.correct === 'true';
          Storage.recordAnswer(word.id, isCorrect);
          Storage.updateStreak();
          document.getElementById('quiz-options').classList.add('answered');
          if (isCorrect) {
            score++;
            btn.classList.add('correct');
            const scoreEl = document.getElementById('quiz-score-value');
            scoreEl.textContent = score;
            replay(scoreEl, 'bump');
            burstPetals(btn);
          } else {
            btn.classList.add('wrong');
            document.querySelector('.quiz-option[data-correct="true"]').classList.add('correct');
          }
          later(() => { currentIndex++; renderQuestion(); }, 1200);
        });
      });
    }

    function handleTimeout(word) {
      answered = true;
      Storage.recordAnswer(word.id, false);
      document.getElementById('quiz-options')?.classList.add('answered');
      document.querySelector('.quiz-option[data-correct="true"]')?.classList.add('correct');
      document.querySelectorAll('.quiz-option:not([data-correct="true"])').forEach(b => b.classList.add('wrong'));
      later(() => { currentIndex++; renderQuestion(); }, 1200);
    }

    function renderQuizResults() {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      const pct = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;
      container.innerHTML = `
        <div class="results-view"><div class="results-card">
          <h2>Quiz Complete!</h2>
          <div class="results-score"><span class="results-pct">${pct}%</span><span class="results-label">${score} / ${questions.length} correct</span></div>
          <div class="results-message">${getResultMessage(pct)}</div>
          <div class="results-actions">
            <button class="btn btn-primary" id="restart-btn">Try Again</button>
            <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
          </div>
        </div></div>
      `;
      celebrateResults(container, pct);
      document.getElementById('restart-btn').addEventListener('click', () => { renderSetup(); playEnter(); });
    }

    currentCleanup = () => { if (timerInterval) clearInterval(timerInterval); };
    renderSetup();
  }

  // ═══════════════════════════════════════════════════════════
  // TYPING PRACTICE
  // ═══════════════════════════════════════════════════════════

  function renderTyping(container) {
    let state = { category: 'all', sessionSize: 20, difficulty: 'all', direction: 'jp2en' };
    let words = [], currentIndex = 0, score = 0, streak = 0, bestStreak = 0;

    function startSession() {
      const pool = getFilteredWordsForDirection(state.category, state.difficulty, state.direction === 'mix' ? 'jp2en' : state.direction);
      if (pool.length === 0) { container.innerHTML = emptyState('No words match your filters', 'Try changing category or difficulty.'); return; }
      const count = state.sessionSize === -1 ? pool.length : Math.min(state.sessionSize, pool.length);
      words = shuffleArray(pool).slice(0, count);
      currentIndex = 0; score = 0; streak = 0; bestStreak = 0;
      renderPrompt();
      playEnter();
    }

    function renderSetup() {
      container.innerHTML = `
        <div class="study-setup">
          <div class="view-header"><h1>${icon('typing')} Typing Practice</h1><p class="view-subtitle">Type the correct answer</p></div>
          ${renderInstructions('How to Play', [
            '<strong>JP → EN:</strong> See Japanese, type the English meaning',
            '<strong>EN → JP:</strong> See English, type the hiragana reading',
            '<strong>ひら → 漢:</strong> See hiragana, type the kanji word',
            '<strong>漢 → ひら:</strong> See kanji, type the hiragana reading',
            'Fuzzy matching is enabled — small typos are forgiven!',
            'Case-insensitive, and "to eat" matches "eat" for verbs',
            'Press <kbd>Enter</kbd> to submit, or click <strong>Check</strong>',
          ], 'Enter: Submit | Skip button available')}
          ${renderDirectionSelector(state.direction)}
          ${renderCategoryFilter(state.category)}
          ${renderDifficultyFilter(state.difficulty)}
          ${renderSessionSelector(state.sessionSize)}
          <button class="btn btn-primary btn-lg" id="start-btn">Start Practicing</button>
        </div>
      `;
      bindSetupListeners(container, state);
      document.getElementById('start-btn').addEventListener('click', startSession);
    }

    function renderPrompt() {
      if (currentIndex >= words.length) { renderTypingResults(); return; }
      const word = words[currentIndex];
      const dir = pickDirection(state.direction);

      let promptDisplay, expectedAnswer, placeholder;
      switch (dir) {
        case 'jp2en':
          promptDisplay = `<span class="typing-reading">${word.kanji !== word.reading ? word.reading : ''}</span><span class="typing-kanji">${word.kanji}</span>`;
          expectedAnswer = word.meaning;
          placeholder = 'Type the English meaning...';
          break;
        case 'en2jp':
          promptDisplay = `<span class="typing-kanji" style="font-family: var(--font-body); font-size: 2rem">${word.meaning}</span>`;
          expectedAnswer = word.reading;
          placeholder = 'Type the hiragana reading...';
          break;
        case 'hira2kanji':
          promptDisplay = `<span class="typing-kanji">${word.reading}</span><span class="typing-reading">Type the kanji</span>`;
          expectedAnswer = word.kanji;
          placeholder = 'Type the kanji...';
          break;
        case 'kanji2hira':
          promptDisplay = `<span class="typing-kanji">${word.kanji}</span><span class="typing-reading">Type the reading</span>`;
          expectedAnswer = word.reading;
          placeholder = 'Type the hiragana reading...';
          break;
      }

      container.innerHTML = `
        <div class="typing-view">
          <div class="typing-header">
            <div class="card-counter">${currentIndex + 1} / ${words.length}</div>
            <div class="typing-streak ${streak > 0 ? 'active' : ''}">${streak > 0 ? `🔥 ${streak} streak` : ''}</div>
            <div class="quiz-score">Score: <span id="typing-score-value">${score}</span></div>
          </div>
          <div class="typing-prompt">${promptDisplay}</div>
          <div class="typing-input-container">
            <input type="text" id="typing-input" class="typing-input" placeholder="${placeholder}" autocomplete="off" autofocus />
            <button class="btn btn-primary" id="typing-submit">Check</button>
          </div>
          <div class="typing-feedback" id="typing-feedback" role="status"></div>
          <button class="btn btn-secondary btn-sm" id="typing-skip">Skip →</button>
        </div>
      `;

      const input = document.getElementById('typing-input');
      const feedback = document.getElementById('typing-feedback');
      const submitBtn = document.getElementById('typing-submit');
      const skipBtn = document.getElementById('typing-skip');
      let done = false;

      // Shows the result, locks every control so nothing counts twice, then moves on
      function finish(isCorrect, message, delay) {
        done = true;
        feedback.textContent = message;
        feedback.className = `typing-feedback show ${isCorrect ? 'correct' : 'wrong'}`;
        input.classList.add(isCorrect ? 'correct' : 'wrong');
        input.disabled = submitBtn.disabled = skipBtn.disabled = true;
        later(() => { currentIndex++; renderPrompt(); }, delay);
      }

      function checkAnswer() {
        if (done) return;
        const userAnswer = input.value.trim();
        if (!userAnswer) { replay(input, 'nudge'); input.focus(); return; }
        const isCorrect = fuzzyMatch(userAnswer, expectedAnswer);
        Storage.recordAnswer(word.id, isCorrect);
        Storage.updateStreak();
        if (isCorrect) {
          score++; streak++; bestStreak = Math.max(bestStreak, streak);
          const scoreEl = document.getElementById('typing-score-value');
          scoreEl.textContent = score;
          replay(scoreEl, 'bump');
          burstPetals(input);
        } else {
          streak = 0;
        }
        finish(isCorrect, isCorrect ? '✓ Correct!' : `✕ ${expectedAnswer}`, 1500);
      }

      submitBtn.addEventListener('click', checkAnswer);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
      skipBtn.addEventListener('click', () => {
        if (done) return;
        streak = 0;
        Storage.recordAnswer(word.id, false);
        finish(false, `Skipped: ${expectedAnswer}`, 1200);
      });
      later(() => input.focus(), 100);
    }

    function renderTypingResults() {
      const pct = words.length > 0 ? Math.round((score / words.length) * 100) : 0;
      container.innerHTML = `
        <div class="results-view"><div class="results-card">
          <h2>Practice Complete!</h2>
          <div class="results-score"><span class="results-pct">${pct}%</span><span class="results-label">${score} / ${words.length} correct</span></div>
          <div class="results-extra">Best streak: 🔥 ${bestStreak}</div>
          <div class="results-message">${getResultMessage(pct)}</div>
          <div class="results-actions">
            <button class="btn btn-primary" id="restart-btn">Practice Again</button>
            <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
          </div>
        </div></div>
      `;
      celebrateResults(container, pct);
      document.getElementById('restart-btn').addEventListener('click', () => { renderSetup(); playEnter(); });
    }

    renderSetup();
  }

  // ═══════════════════════════════════════════════════════════
  // MATCHING GAME
  // ═══════════════════════════════════════════════════════════

  function renderMatching(container) {
    let state = { category: 'all', difficulty: 'all', matchType: 'jp2en', gridSize: 'medium' };
    const GRID_SIZES = { small: { pairs: 3, cols: 3 }, medium: { pairs: 6, cols: 4 }, large: { pairs: 8, cols: 4 } };
    let matchCards = [], flippedCards = [], matchedPairs = 0, moves = 0, timerInterval = null, seconds = 0, locked = false, pairCount = 6;

    function startSession() {
      const gs = GRID_SIZES[state.gridSize];
      pairCount = gs.pairs;
      const pool = state.matchType === 'kanji2hira'
        ? getFilteredWords(state.category, state.difficulty).filter(w => w.kanji !== w.reading)
        : getFilteredWords(state.category, state.difficulty);
      if (pool.length < pairCount) { container.innerHTML = emptyState('Not enough words', `Need at least ${pairCount} words. Try changing filters.`); return; }
      const pairs = shuffleArray(pool).slice(0, pairCount);

      matchCards = [];
      pairs.forEach((word, i) => {
        if (state.matchType === 'kanji2hira') {
          matchCards.push({ pairId: i, type: 'jp', display: word.kanji, word, flipped: false, matched: false });
          matchCards.push({ pairId: i, type: 'en', display: word.reading, word, flipped: false, matched: false });
        } else {
          matchCards.push({ pairId: i, type: 'jp', display: word.kanji, word, flipped: false, matched: false });
          matchCards.push({ pairId: i, type: 'en', display: word.meaning, word, flipped: false, matched: false });
        }
      });
      matchCards = shuffleArray(matchCards);
      flippedCards = []; matchedPairs = 0; moves = 0; seconds = 0; locked = false;
      renderBoard();
      startTimer();
      playEnter();
    }

    function startTimer() {
      if (timerInterval) clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        seconds++;
        const el = document.getElementById('match-timer');
        if (el) el.textContent = formatTime(seconds);
      }, 1000);
    }

    function formatTime(s) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

    function renderSetup() {
      const bestSmall = Storage.getBestScore('small');
      const bestMedium = Storage.getBestScore('medium');
      const bestLarge = Storage.getBestScore('large');

      container.innerHTML = `
        <div class="study-setup">
          <div class="view-header"><h1>${icon('matching')} Matching Game</h1><p class="view-subtitle">Match pairs by flipping cards</p></div>
          ${renderInstructions('How to Play', [
            'Flip two cards at a time by clicking/tapping them',
            'If the two cards are a matching pair, they stay revealed',
            'If they don\'t match, they flip back — remember their positions!',
            'Match all pairs to complete the game',
            '<strong>JP ↔ EN:</strong> Match Japanese words to English meanings',
            '<strong>Kanji ↔ Hiragana:</strong> Match kanji to their hiragana readings',
          ])}
          <div class="setup-section">
            <div class="setup-section-title"><span class="setup-section-icon">🎯</span> Match Type</div>
            <div class="direction-selector" style="grid-template-columns: repeat(3, 1fr);">
              <button class="direction-option ${state.matchType === 'jp2en' ? 'active' : ''}" aria-pressed="${state.matchType === 'jp2en'}" data-matchtype="jp2en">
                <span class="direction-option-icon">日↔英</span><span class="direction-option-label">JP ↔ EN</span>
              </button>
              <button class="direction-option ${state.matchType === 'kanji2hira' ? 'active' : ''}" aria-pressed="${state.matchType === 'kanji2hira'}" data-matchtype="kanji2hira">
                <span class="direction-option-icon">漢↔ひ</span><span class="direction-option-label">Kanji ↔ Hira</span>
              </button>
              <button class="direction-option ${state.matchType === 'mix' ? 'active' : ''}" aria-pressed="${state.matchType === 'mix'}" data-matchtype="mix">
                <span class="direction-option-icon">🔀</span><span class="direction-option-label">Random Mix</span>
              </button>
            </div>
          </div>
          <div class="setup-section">
            <div class="setup-section-title"><span class="setup-section-icon">📐</span> Grid Size</div>
            <div class="grid-size-selector">
              ${['small', 'medium', 'large'].map(size => {
                const gs = GRID_SIZES[size];
                const best = Storage.getBestScore(size);
                return `
                  <button class="grid-size-option ${state.gridSize === size ? 'active' : ''}" aria-pressed="${state.gridSize === size}" data-gridsize="${size}">
                    <div class="grid-size-preview ${size}">${Array(gs.pairs * 2).fill('<span class="grid-size-dot"></span>').join('')}</div>
                    <span class="grid-size-label">${size.charAt(0).toUpperCase() + size.slice(1)} (${gs.pairs} pairs)</span>
                    ${best ? `<span class="best-score-badge">🏆 ${best.moves} moves</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
          ${renderCategoryFilter(state.category)}
          ${renderDifficultyFilter(state.difficulty)}
          <button class="btn btn-primary btn-lg" id="start-btn">Start Game</button>
        </div>
      `;

      bindOptions(container, '[data-matchtype]', d => { state.matchType = d.matchtype; });
      bindOptions(container, '[data-gridsize]', d => { state.gridSize = d.gridsize; });
      bindSetupListeners(container, state);
      document.getElementById('start-btn').addEventListener('click', () => {
        if (state.matchType === 'mix') state.matchType = Math.random() > 0.5 ? 'jp2en' : 'kanji2hira';
        startSession();
      });
    }

    function renderBoard() {
      const cols = GRID_SIZES[state.gridSize].cols;
      container.innerHTML = `
        <div class="matching-view">
          <div class="matching-header">
            <div class="match-stat">⏱️ <span class="match-stat-value" id="match-timer">0:00</span></div>
            <div class="match-stat">Moves: <span class="match-stat-value" id="match-moves">${moves}</span></div>
            <div class="match-stat">Pairs: <span class="match-stat-value" id="match-pairs">${matchedPairs}/${pairCount}</span></div>
          </div>
          <div class="matching-grid" id="matching-grid" style="--cols: ${cols}">
            ${matchCards.map((card, i) => `
              <div class="match-card ${card.flipped ? 'flipped' : ''} ${card.matched ? 'matched' : ''}" role="button" tabindex="0" aria-label="Card ${i + 1}, face down" data-index="${i}">
                <div class="match-card-inner">
                  <div class="match-card-front"><span class="match-card-symbol">?</span></div>
                  <div class="match-card-back ${card.type === 'jp' ? 'match-jp' : 'match-en'}">
                    <span class="${card.type === 'jp' ? 'match-kanji' : 'match-meaning'}">${card.display}</span>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;

      document.getElementById('matching-grid').addEventListener('click', e => {
        const cardEl = e.target.closest('.match-card');
        if (!cardEl || locked) return;
        flipCard(Number.parseInt(cardEl.dataset.index), cardEl);
      });
    }

    function flipCard(index, element) {
      const card = matchCards[index];
      if (card.flipped || card.matched) return;
      card.flipped = true;
      element.classList.add('flipped');
      element.setAttribute('aria-label', card.display);
      flippedCards.push({ index, element, card });

      if (flippedCards.length === 2) {
        moves++;
        const movesEl = document.getElementById('match-moves');
        movesEl.textContent = moves;
        replay(movesEl, 'bump');
        locked = true;
        const [a, b] = flippedCards;
        if (a.card.pairId === b.card.pairId && a.card.type !== b.card.type) {
          later(() => {
            a.card.matched = true; b.card.matched = true;
            a.element.classList.add('matched'); b.element.classList.add('matched');
            matchedPairs++;
            const pairsEl = document.getElementById('match-pairs');
            pairsEl.textContent = `${matchedPairs}/${pairCount}`;
            replay(pairsEl, 'bump');
            burstPetals(a.element, 8); burstPetals(b.element, 8);
            Storage.recordAnswer(a.card.word.id, true);
            Storage.updateStreak();
            flippedCards = []; locked = false;
            if (matchedPairs === pairCount) {
              clearInterval(timerInterval);
              const isNewBest = Storage.setBestScore(state.gridSize, { moves, time: seconds });
              later(() => renderMatchResults(isNewBest), 900);
            }
          }, 400);
        } else {
          // Let the second card finish turning, show the miss, then turn both back
          later(() => { a.element.classList.add('mismatch'); b.element.classList.add('mismatch'); }, 420);
          later(() => {
            [a, b].forEach(({ card, element, index }) => {
              card.flipped = false;
              element.classList.remove('flipped', 'mismatch');
              element.setAttribute('aria-label', `Card ${index + 1}, face down`);
            });
            flippedCards = []; locked = false;
          }, 1050);
        }
      }
    }

    function renderMatchResults(isNewBest) {
      container.innerHTML = `
        <div class="results-view"><div class="results-card">
          <h2>🎉 All Matched!</h2>
          <div class="results-score">
            <span class="results-pct">${formatTime(seconds)}</span>
            <span class="results-label">${moves} moves</span>
          </div>
          ${isNewBest ? '<div class="results-extra">🏆 New Personal Best!</div>' : ''}
          <div class="results-message">${moves <= pairCount * 1.5 ? 'Outstanding memory! 🧠' : moves <= pairCount * 2 ? 'Great job! 👏' : 'Keep practicing! 💪'}</div>
          <div class="results-actions">
            <button class="btn btn-primary" id="restart-btn">Play Again</button>
            <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
          </div>
        </div></div>
      `;
      celebrateResults(container, 100);
      document.getElementById('restart-btn').addEventListener('click', () => { renderSetup(); playEnter(); });
    }

    currentCleanup = () => { if (timerInterval) clearInterval(timerInterval); };
    renderSetup();
  }

  // ═══════════════════════════════════════════════════════════
  // KANJI SECTION
  // ═══════════════════════════════════════════════════════════

  function renderKanji(container) {
    if (typeof KanjiHelper === 'undefined') {
      container.innerHTML = emptyState('Kanji module not loaded', 'Please refresh the page.');
      return;
    }

    const kanjiList = KanjiHelper.getKanjiList();
    let currentDetailChar = null;

    function renderBrowse() {
      const KANJI_CATEGORIES = KanjiHelper.KANJI_CATEGORIES;
      
      // Group kanjiList by category
      const grouped = {};
      for (const catId of Object.keys(KANJI_CATEGORIES)) {
        grouped[catId] = [];
      }
      for (const k of kanjiList) {
        const cat = k.category || 'general_other';
        if (grouped[cat]) {
          grouped[cat].push(k);
        } else {
          grouped['general_other'].push(k);
        }
      }

      // Generate HTML for Accordion
      let accordionHtml = '';
      let isFirst = true;

      for (const [catId, catMeta] of Object.entries(KANJI_CATEGORIES)) {
        const catKanji = grouped[catId] || [];
        if (catKanji.length === 0) continue; // Skip empty categories

        accordionHtml += `
          <div class="kanji-accordion-item washi-card">
            <div class="kanji-accordion-header ${isFirst ? 'open' : ''}" role="button" tabindex="0" aria-expanded="${isFirst}" aria-controls="accordion-body-${catId}" data-category="${catId}">
              <span class="kanji-accordion-icon">${catMeta.icon}</span>
              <span class="kanji-accordion-title">${catMeta.name}</span>
              <span class="kanji-accordion-count">${catKanji.length}</span>
              <span class="kanji-accordion-arrow">▼</span>
            </div>
            <div class="kanji-accordion-body kanji-grid" id="accordion-body-${catId}" style="display: ${isFirst ? 'grid' : 'none'};">
              ${catKanji.map(k => {
                const mastery = Storage.getKanjiMasteryLevel(k.character);
                return `<div class="kanji-card ${mastery}" role="button" tabindex="0" data-char="${k.character}" title="${k.meanings.slice(0, 2).join(', ')}">${k.character}</div>`;
              }).join('')}
            </div>
          </div>
        `;
        isFirst = false;
      }

      container.innerHTML = `
        <div class="categories-view">
          <div id="kanji-browse-container">
            <div class="view-header">
              <h1>漢 Kanji Study</h1>
              <p class="view-subtitle">${KanjiHelper.getKanjiCount()} unique kanji characters from N5 vocabulary</p>
            </div>
            ${renderInstructions('About Kanji Study', [
              'Browse all kanji characters found in the N5 vocabulary grouped by category',
              'Click any accordion header to expand or collapse that semantic category',
              'Click any kanji card to see its readings, meanings, and source words',
              'Use the search bar to find specific kanji characters instantly',
            ])}
            <div class="search-bar-container">
              <input type="text" id="kanji-search" class="search-input" placeholder="Search kanji by character, reading, or meaning..." autocomplete="off" />
            </div>

            <!-- Flat Grid for Search Results (hidden by default) -->
            <div class="search-results-container" id="search-results-container" style="display: none;">
              <h2 class="search-results-title">Search Results</h2>
              <div class="kanji-grid" id="search-results-grid"></div>
            </div>

            <!-- Accordion List (shown by default) -->
            <div class="kanji-accordion-list" id="kanji-accordion-list">
              ${accordionHtml}
            </div>
          </div>

          <div id="kanji-detail-panel" style="display:none;"></div>
        </div>
      `;

      // Event listener for clicking kanji cards inside any grid
      document.getElementById('kanji-browse-container').addEventListener('click', e => {
        const card = e.target.closest('.kanji-card');
        if (card) showKanjiDetail(card.dataset.char);
      });

      // Accordion toggle handler
      document.querySelectorAll('.kanji-accordion-header').forEach(header => {
        header.addEventListener('click', () => {
          const catId = header.dataset.category;
          const body = document.getElementById(`accordion-body-${catId}`);
          const isOpen = body.style.display === 'grid';
          body.style.display = isOpen ? 'none' : 'grid';
          header.classList.toggle('open', !isOpen);
          header.setAttribute('aria-expanded', !isOpen);
        });
      });

      // Search handler
      const searchInput = document.getElementById('kanji-search');
      const searchResultsContainer = document.getElementById('search-results-container');
      const searchResultsGrid = document.getElementById('search-results-grid');
      const accordionList = document.getElementById('kanji-accordion-list');

      searchInput.addEventListener('input', e => {
        const query = e.target.value.trim();
        if (query) {
          const results = KanjiHelper.searchKanji(query);
          accordionList.style.display = 'none';
          searchResultsContainer.style.display = 'block';
          
          if (results.length > 0) {
            searchResultsGrid.innerHTML = results.map(k => {
              const mastery = Storage.getKanjiMasteryLevel(k.character);
              return `<div class="kanji-card ${mastery}" role="button" tabindex="0" data-char="${k.character}" title="${k.meanings.slice(0, 2).join(', ')}">${k.character}</div>`;
            }).join('');
          } else {
            searchResultsGrid.innerHTML = '<div class="empty-state-simple">No matching kanji found.</div>';
          }
        } else {
          searchResultsContainer.style.display = 'none';
          accordionList.style.display = '';
        }
      });
    }

    function showKanjiDetail(char) {
      const detail = KanjiHelper.getKanjiDetail(char);
      if (!detail) return;
      currentDetailChar = char;

      const browseContainer = document.getElementById('kanji-browse-container');
      const panel = document.getElementById('kanji-detail-panel');
      const listScroll = window.scrollY;
      browseContainer.style.display = 'none';
      panel.style.display = '';

      const mastery = Storage.getKanjiMasteryLevel(char);
      panel.innerHTML = `
        <div class="kanji-detail">
          <button class="btn btn-secondary btn-sm" id="back-to-kanji">← Back to Kanji List</button>
          <div class="kanji-detail-char">${char}</div>
          <span class="tag tag-${mastery}" style="display: block; text-align: center; margin-bottom: 1rem; width: fit-content; margin-left: auto; margin-right: auto;">${mastery}</span>
          <a href="#/kanji-writing?char=${encodeURIComponent(char)}" class="btn btn-primary" id="practice-writing-btn" style="display: flex; margin: 0 auto 1.5rem; width: fit-content;">${icon('writing')} Practice Writing</a>

          <div class="kanji-detail-section">
            <div class="kanji-detail-section-title">Meanings</div>
            <p style="font-size: 1.1rem; color: var(--text-primary);">${detail.meanings.join(', ')}</p>
          </div>

          <div class="kanji-detail-section">
            <div class="kanji-detail-section-title">Example Words (${detail.words.length})</div>
            ${detail.words.map(w => `
              <div class="kanji-example-word">
                <span class="kanji-example-kanji">${w.kanji}</span>
                <span class="kanji-example-reading">${w.reading}</span>
                <span class="kanji-example-meaning">${w.meaning}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;

      document.getElementById('back-to-kanji').addEventListener('click', () => {
        panel.style.display = 'none';
        browseContainer.style.display = '';
        currentDetailChar = null;
        window.scrollTo({ top: listScroll, behavior: 'instant' });
      });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    renderBrowse();
  }

  // ═══════════════════════════════════════════════════════════
  // KANJI WRITING PRACTICE
  // ═══════════════════════════════════════════════════════════

  function renderKanjiWriting(container, queryParams) {
    if (typeof KanjiHelper === 'undefined') {
      container.innerHTML = emptyState('Kanji module not loaded', 'Please refresh the page.');
      return;
    }

    if (typeof HanziWriter === 'undefined') {
      container.innerHTML = emptyState(
        'Kanji Writing module could not be loaded',
        'This feature requires an active internet connection to load the writing canvas from CDN. Please check your network and refresh the page.'
      );
      return;
    }

    const kanjiList = KanjiHelper.getKanjiList();
    const char = queryParams.char ? queryParams.char.trim() : null;

    let transitionTimer = null;
    let writerInstance = null;
    let guideRun = 0; // goes up whenever a phase starts, so an old guide can't restart it

    const onThemeChange = () => {
      if (!writerInstance) return;
      Object.entries(getWriterColors()).forEach(([name, value]) => writerInstance.updateColor(name, value));
    };
    document.addEventListener('themechange', onThemeChange);

    currentCleanup = () => {
      document.removeEventListener('themechange', onThemeChange);
      guideRun++;
      if (transitionTimer) {
        clearInterval(transitionTimer);
        transitionTimer = null;
      }
      writerInstance = null;
      delete window.currentTestWriter;
      delete window.currentTestChar;
      delete window.currentTestPhase;
      delete window.currentTestNext;
    };

    if (!char) {
      renderSelector();
      return;
    }

    const detail = KanjiHelper.getKanjiDetail(char);
    if (!detail) {
      container.innerHTML = `
        <div class="view-header">
          <a href="#/kanji" class="btn btn-secondary btn-sm">← Back to Kanji List</a>
          <h1 style="margin-top: 1rem;">Kanji Not Found</h1>
          <p>The character "${char}" is not in our N5 Kanji database.</p>
        </div>
      `;
      return;
    }

    renderPractice();

    function renderSelector() {
      container.innerHTML = `
        <div class="kanji-writing-view">
          <div class="view-header">
            <a href="#/kanji" class="btn btn-secondary btn-sm" style="margin-bottom: var(--space-lg);">← Back to Kanji List</a>
            <h1>${icon('writing')} Kanji Writing Practice</h1>
            <p class="view-subtitle">Select a Kanji character to practice drawing</p>
          </div>
          ${renderInstructions('About Kanji Writing', [
            'Practice writing characters using the correct stroke order and direction.',
            'Phase 1: Trace Mode shows a faint outline with numbered guides. The stroke snaps when correct.',
            'Phase 2: Memory Mode hides all guides. You must draw the character from memory.',
            'Complete Phase 2 successfully to improve the Kanji\'s mastery level.'
          ])}
          <div class="kanji-selection-panel washi-card" style="padding: var(--space-xl); margin-top: var(--space-lg);">
            <div class="kanji-grid">
              ${kanjiList.map(k => {
                const mastery = Storage.getKanjiMasteryLevel(k.character);
                return `<a href="#/kanji-writing?char=${encodeURIComponent(k.character)}" class="kanji-card ${mastery}" title="${k.meanings.slice(0,2).join(', ')}">${k.character}</a>`;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    function renderPractice() {
      const mastery = Storage.getKanjiMasteryLevel(char);

      const currentIndex = kanjiList.findIndex(k => k.character === char);
      let nextChar = null;
      if (currentIndex !== -1 && currentIndex < kanjiList.length - 1) {
        nextChar = kanjiList[currentIndex + 1].character;
      }

      container.innerHTML = `
        <div class="kanji-writing-view">
          <div class="view-header">
            <a href="#/kanji" class="btn btn-secondary btn-sm" style="margin-bottom: var(--space-lg);">← Back to Kanji List</a>
            <h1>${icon('writing')} Kanji Writing Practice</h1>
            <p class="view-subtitle">Phase 1: Trace Outline</p>
          </div>

          <div class="kanji-writing-container">
            <div class="kanji-writing-sidebar">
              <div class="kanji-info-card washi-card">
                <div class="kanji-info-char">${char}</div>
                <div class="kanji-info-meta">
                  <span class="tag tag-${mastery}" style="display: inline-block; margin-bottom: var(--space-sm);">${mastery}</span>
                  <div class="kanji-info-readings"><strong>Readings:</strong> ${detail.readings.join(', ')}</div>
                  <div class="kanji-info-meanings"><strong>Meanings:</strong> ${detail.meanings.join(', ')}</div>
                </div>
              </div>

              <div class="kanji-controls-card washi-card">
                <button class="btn btn-secondary btn-block" id="btn-show-guide">📖 Show Guide</button>
                <button class="btn btn-secondary btn-block" id="btn-toggle-outline" aria-pressed="true">👁️ Outline: On</button>
                <button class="btn btn-secondary btn-block" id="btn-reset-canvas">🔄 Reset Canvas</button>
                <button class="btn btn-secondary btn-block" id="btn-skip-phase">➡️ Skip to Memory Mode</button>
                <button class="btn btn-secondary btn-block" id="btn-back-to-trace" style="display: none;">⬅️ Back to Trace Mode</button>
                ${nextChar ? `<a href="#/kanji-writing?char=${encodeURIComponent(nextChar)}" class="btn btn-secondary btn-block" id="btn-next-kanji">Next Kanji ➔</a>` : ''}
              </div>
            </div>

            <div class="kanji-canvas-card washi-card">
              <div class="canvas-phase-indicator" id="canvas-phase-indicator">
                <span class="phase-badge active" id="badge-phase1">Phase 1: Trace Outline</span>
                <span class="phase-badge" id="badge-phase2">Phase 2: Draw from Memory</span>
              </div>

              <div class="kanji-canvas-wrapper" id="kanji-canvas-wrapper">
                <div id="kanji-writer-target"></div>
                
                <div class="canvas-transition-overlay" id="canvas-transition-overlay" style="display: none;">
                  <div class="transition-box">
                    <div class="transition-icon">🌸</div>
                    <div class="transition-title">Trace Complete!</div>
                    <p style="font-size: 0.9rem; color: var(--text-secondary); margin-bottom: var(--space-sm);">Now let's try writing it from memory.</p>
                    <div class="transition-countdown" id="transition-countdown">3</div>
                    <button class="btn btn-primary btn-sm" id="btn-transition-start">Start Now</button>
                  </div>
                </div>

                <div class="canvas-transition-overlay" id="victory-overlay" style="display: none;">
                  <div class="transition-box">
                    <div class="transition-icon">🌸🎉</div>
                    <div class="transition-title">Kanji Mastered!</div>
                    <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: var(--space-sm);">You successfully drew <strong>${char}</strong> from memory!</p>
                    <div class="mastery-update-info" id="mastery-update-info" style="font-size: 0.8rem; margin-bottom: var(--space-sm); color: var(--accent-gold);"></div>
                    <div class="victory-actions">
                      <button class="btn btn-primary btn-sm" id="btn-victory-replay" style="flex: 1; padding: 6px 10px; font-size: 0.8rem;">Practice Again</button>
                      ${nextChar ? `<a href="#/kanji-writing?char=${encodeURIComponent(nextChar)}" class="btn btn-secondary btn-sm" id="btn-victory-next" style="flex: 1; padding: 6px 10px; font-size: 0.8rem; display: inline-flex; align-items: center; justify-content: center;">Next ➔</a>` : ''}
                    </div>
                    <a href="#/kanji" class="victory-back-link">← Back to Kanji List</a>
                  </div>
                </div>
              </div>

              <div class="kanji-writing-feedback" id="writing-feedback" role="status">Loading character data...</div>
            </div>
          </div>
        </div>
      `;

      initWriter();
    }

    function getWriterColors() {
      return isDarkTheme()
        ? { outlineColor: '#4f5a53', strokeColor: '#f5f4ef', drawingColor: '#f5f4ef', highlightColor: '#8cd9a7' }
        : { outlineColor: '#c0b9af', strokeColor: '#262626', drawingColor: '#262626', highlightColor: '#2e7d32' };
    }

    // Colours the canvas edge for a moment after each stroke
    function flashCanvas(className) {
      const wrapper = document.getElementById('kanji-canvas-wrapper');
      if (!wrapper) return;
      wrapper.classList.remove('stroke-ok', 'stroke-miss');
      replay(wrapper, className);
      later(() => wrapper.classList.remove(className), 450);
    }

    function initWriter() {
      const target = document.getElementById('kanji-writer-target');
      if (!target) return;
      target.innerHTML = '';

      // Fit small phones, where the canvas is narrower than 300px
      const size = Math.min(300, document.getElementById('kanji-canvas-wrapper').clientWidth);
      const writer = HanziWriter.create('kanji-writer-target', char, {
        width: size,
        height: size,
        showOutline: true,
        showCharacter: false,
        ...getWriterColors(),
        strokeFadeDuration: 200,
        strokeWidth: 10,
        drawingWidth: 10,
        padding: 25
      });

      writerInstance = writer;
      window.currentTestWriter = writer;
      window.currentTestChar = char;
      window.currentTestPhase = 1;
      
      const kanjiList = KanjiHelper.getKanjiList();
      const currentIndex = kanjiList.findIndex(k => k.character === char);
      if (currentIndex !== -1 && currentIndex < kanjiList.length - 1) {
        window.currentTestNext = kanjiList[currentIndex + 1].character;
      } else {
        window.currentTestNext = null;
      }

      startPhase1();

      if (queryParams.test === 'true') {
        console.log('Test mode enabled. Injecting test script...');
        const existingScript = document.getElementById('test-script-runner');
        if (existingScript) existingScript.remove();
        
        const testScript = document.createElement('script');
        testScript.id = 'test-script-runner';
        testScript.src = 'scratch/test_kanji_writing.js';
        document.body.appendChild(testScript);
      }
    }

    function startPhase1() {
      guideRun++;
      window.currentTestPhase = 1;
      const subtitle = document.querySelector('.kanji-writing-view .view-subtitle');
      if (subtitle) subtitle.textContent = 'Phase 1: Trace Outline';
      
      document.getElementById('badge-phase1').className = 'phase-badge active';
      document.getElementById('badge-phase2').className = 'phase-badge';

      document.getElementById('btn-skip-phase').style.display = '';
      document.getElementById('btn-back-to-trace').style.display = 'none';
      document.getElementById('canvas-transition-overlay').style.display = 'none';
      document.getElementById('victory-overlay').style.display = 'none';

      writerInstance.showOutline();
      
      const feedback = document.getElementById('writing-feedback');
      feedback.textContent = 'Draw each stroke along the guides.';
      feedback.className = 'kanji-writing-feedback';

      writerInstance.quiz({
        showOutline: true,
        onMistake: function(strokeData) {
          feedback.textContent = `❌ Match the stroke direction! (Stroke ${strokeData.strokeNum + 1})`;
          flashCanvas('stroke-miss');
          feedback.className = 'kanji-writing-feedback error';
        },
        onCorrectStroke: function(strokeData) {
          const current = strokeData.strokeNum + 1;
          const total = strokeData.strokeNum + strokeData.strokesRemaining + 1;
          feedback.textContent = `✓ Nice! Correct stroke ${current} of ${total}.`;
          flashCanvas('stroke-ok');
          feedback.className = 'kanji-writing-feedback success';
        },
        onComplete: function() {
          feedback.textContent = '✓ Phase 1 complete!';
          feedback.className = 'kanji-writing-feedback success';
          triggerTransition();
        }
      });

      setupControls(1);
    }

    function triggerTransition() {
      const overlay = document.getElementById('canvas-transition-overlay');
      const countdownText = document.getElementById('transition-countdown');
      overlay.style.display = 'flex';
      
      let countdown = 3;
      countdownText.textContent = countdown;

      if (transitionTimer) clearInterval(transitionTimer);
      transitionTimer = setInterval(() => {
        countdown--;
        replay(countdownText, 'bump');
        if (countdown <= 0) {
          clearInterval(transitionTimer);
          transitionTimer = null;
          startPhase2();
        } else {
          countdownText.textContent = countdown;
        }
      }, 1000);

      document.getElementById('btn-transition-start').onclick = () => {
        if (transitionTimer) clearInterval(transitionTimer);
        transitionTimer = null;
        startPhase2();
      };
    }

    function startPhase2() {
      guideRun++;
      window.currentTestPhase = 2;
      const subtitle = document.querySelector('.kanji-writing-view .view-subtitle');
      if (subtitle) subtitle.textContent = 'Phase 2: Write from Memory';

      document.getElementById('badge-phase1').className = 'phase-badge';
      document.getElementById('badge-phase2').className = 'phase-badge active';

      document.getElementById('btn-skip-phase').style.display = 'none';
      document.getElementById('btn-back-to-trace').style.display = '';
      document.getElementById('canvas-transition-overlay').style.display = 'none';
      document.getElementById('victory-overlay').style.display = 'none';

      writerInstance.hideOutline();

      const feedback = document.getElementById('writing-feedback');
      feedback.textContent = 'Draw the character from memory (guides hidden).';
      feedback.className = 'kanji-writing-feedback';

      writerInstance.quiz({
        showOutline: false,
        onMistake: function(strokeData) {
          feedback.textContent = `❌ Try that stroke again. (Mistakes: ${strokeData.mistakesOnStroke})`;
          flashCanvas('stroke-miss');
          feedback.className = 'kanji-writing-feedback error';
        },
        onCorrectStroke: function(strokeData) {
          const current = strokeData.strokeNum + 1;
          const total = strokeData.strokeNum + strokeData.strokesRemaining + 1;
          feedback.textContent = `✓ Correct! Stroke ${current}/${total}.`;
          flashCanvas('stroke-ok');
          feedback.className = 'kanji-writing-feedback success';
        },
        onComplete: function() {
          feedback.textContent = '🎉 Congratulations! You wrote it correctly!';
          feedback.className = 'kanji-writing-feedback success';
          triggerVictory();
        }
      });

      setupControls(2);
    }

    function triggerVictory() {
      const progress = Storage.updateKanjiProgress(char, true);
      const mastery = Storage.getKanjiMasteryLevel(char);

      const overlay = document.getElementById('victory-overlay');
      overlay.style.display = 'flex';
      later(() => burstPetals(overlay, 22), 200);

      const infoText = document.getElementById('mastery-update-info');
      if (infoText) {
        infoText.innerHTML = `
          Progress updated! Mastery: <strong>${mastery.toUpperCase()}</strong><br/>
          (Correct: ${progress.correct}, Incorrect: ${progress.incorrect})
        `;
      }

      document.getElementById('btn-victory-replay').onclick = () => {
        overlay.style.display = 'none';
        initWriter();
      };
    }

    function setupControls(phase) {
      const showGuideBtn = document.getElementById('btn-show-guide');
      const toggleOutlineBtn = document.getElementById('btn-toggle-outline');
      const resetBtn = document.getElementById('btn-reset-canvas');
      const skipBtn = document.getElementById('btn-skip-phase');
      const backBtn = document.getElementById('btn-back-to-trace');

      const wrapper = document.getElementById('kanji-canvas-wrapper');
      const feedback = document.getElementById('writing-feedback');
      const restartPhase = phase === 1 ? startPhase1 : startPhase2;
      wrapper.classList.remove('playing');

      if (showGuideBtn) {
        showGuideBtn.disabled = false;
        showGuideBtn.classList.remove('busy');
        showGuideBtn.textContent = '📖 Show Guide';
        showGuideBtn.onclick = () => {
          if (!writerInstance) return;
          const run = ++guideRun;
          showGuideBtn.disabled = true;
          showGuideBtn.classList.add('busy');
          showGuideBtn.textContent = '▶ Playing guide…';
          wrapper.classList.add('playing');
          feedback.textContent = 'Watch the stroke order, then draw it yourself.';
          feedback.className = 'kanji-writing-feedback';
          // Playing the guide ends the drawing quiz, so start the phase again afterwards
          writerInstance.animateCharacter({
            onComplete: () => later(() => { if (run === guideRun) restartPhase(); }, 700),
          });
        };
      }

      if (toggleOutlineBtn) {
        let outlineVisible = phase === 1;
        const showState = () => {
          toggleOutlineBtn.textContent = `👁️ Outline: ${outlineVisible ? 'On' : 'Off'}`;
          toggleOutlineBtn.setAttribute('aria-pressed', outlineVisible);
        };
        showState();
        toggleOutlineBtn.onclick = () => {
          outlineVisible = !outlineVisible;
          if (outlineVisible) writerInstance.showOutline();
          else writerInstance.hideOutline();
          showState();
        };
      }

      if (resetBtn) {
        resetBtn.onclick = () => {
          restartPhase();
          showToast('Canvas cleared');
        };
      }

      if (skipBtn) {
        skipBtn.onclick = () => {
          startPhase2();
        };
      }

      if (backBtn) {
        backBtn.onclick = () => {
          startPhase1();
        };
      }
    }
  }

  // ═══════════════════════════════════════════════════════════
  // SPACED REPETITION REVIEW
  // ═══════════════════════════════════════════════════════════

  function renderSRS(container) {
    let dueCards = [], newCards = [], allCards = [], currentIndex = 0, isFlipped = false, actionsShown = false, locked = false;
    let sessionStats = { again: 0, hard: 0, good: 0, easy: 0 };
    let keyHandler = null;

    function loadCards() {
      dueCards = SRS.getDueCards();
      newCards = SRS.getNewCards(5);
      newCards.forEach(w => SRS.introduceWord(w.id));
      allCards = [...dueCards, ...newCards.map(w => ({ ...w, srs: Storage.getWordSRS(w.id) }))];
      allCards = shuffleArray(allCards);
      currentIndex = 0; isFlipped = false; actionsShown = false;
      sessionStats = { again: 0, hard: 0, good: 0, easy: 0 };
    }

    function renderReview() {
      if (allCards.length === 0) { renderEmpty(); return; }
      if (currentIndex >= allCards.length) { renderSRSResults(); return; }

      const word = allCards[currentIndex];
      const nextIntervals = SRS.getNextIntervals(word.id);
      isFlipped = false; actionsShown = false; locked = false;

      container.innerHTML = `
        <div class="srs-view">
          <div class="srs-header">
            <div class="card-counter">${currentIndex + 1} / ${allCards.length}</div>
            <div class="srs-box-info"><span class="tag tag-srs">${SRS.getBoxName(word.srs?.box || 0)}</span></div>
          </div>
          <div class="flashcard-container">
            <div class="flashcard-stage">
              <div class="flashcard" id="srs-card" role="button" tabindex="0">
                <div class="flashcard-front">
                  <span class="flashcard-reading">${word.kanji !== word.reading ? word.reading : ''}</span>
                  <span class="flashcard-kanji">${word.kanji}</span>
                  <span class="flashcard-hint">Tap to reveal</span>
                </div>
                <div class="flashcard-back" aria-hidden="true">
                  <span class="flashcard-meaning">${word.meaning}</span>
                  <span class="tag">${getCategoryDisplayName(word.category)}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="srs-buttons answer-actions" id="srs-buttons">
            <button class="srs-btn srs-again" data-rating="0"><span class="srs-btn-label">Again</span><span class="srs-btn-interval">${nextIntervals.again}</span></button>
            <button class="srs-btn srs-hard" data-rating="1"><span class="srs-btn-label">Hard</span><span class="srs-btn-interval">${nextIntervals.hard}</span></button>
            <button class="srs-btn srs-good" data-rating="2"><span class="srs-btn-label">Good</span><span class="srs-btn-interval">${nextIntervals.good}</span></button>
            <button class="srs-btn srs-easy" data-rating="3"><span class="srs-btn-label">Easy</span><span class="srs-btn-interval">${nextIntervals.easy}</span></button>
          </div>
          <div class="keyboard-hints"><span>Space: Flip</span> <span>1-4: Rate</span></div>
        </div>
      `;

      document.getElementById('srs-card').addEventListener('click', flipCard);
      document.querySelectorAll('.srs-btn').forEach(btn => {
        btn.addEventListener('click', () => rateSRS(Number.parseInt(btn.dataset.rating)));
      });
    }

    function flipCard() {
      const card = document.getElementById('srs-card');
      if (!card || locked) return;
      isFlipped = !isFlipped;
      turnCard(card, isFlipped);
      document.getElementById('srs-buttons').classList.add('shown');
      actionsShown = true;
    }

    function rateSRS(rating) {
      if (locked || !actionsShown || currentIndex >= allCards.length) return;
      locked = true;
      const word = allCards[currentIndex];
      SRS.review(word.id, rating);
      const name = ['again', 'hard', 'good', 'easy'][rating];
      sessionStats[name]++;
      throwCard({
        button: document.querySelector(`.srs-btn[data-rating="${rating}"]`),
        stamp: name[0].toUpperCase() + name.slice(1),
        stampClass: `stamp-${name}`,
        toLeft: name === 'again',
      }, () => { currentIndex++; renderReview(); });
    }

    function renderEmpty() {
      container.innerHTML = `
        <div class="srs-view">
          <div class="empty-state">
            <span class="empty-emoji">🎉</span>
            <h2>You're all caught up!</h2>
            <p>No cards are due for review right now. Come back later or study with other modes.</p>
            <div class="results-actions">
              <a href="#/flashcards" class="btn btn-primary">Study Flashcards</a>
              <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
            </div>
          </div>
        </div>
      `;
    }

    function renderSRSResults() {
      const total = sessionStats.again + sessionStats.hard + sessionStats.good + sessionStats.easy;
      const correctPct = total > 0 ? Math.round(((sessionStats.good + sessionStats.easy) / total) * 100) : 0;
      container.innerHTML = `
        <div class="results-view"><div class="results-card">
          <h2>Review Complete!</h2>
          <div class="results-score"><span class="results-pct">${correctPct}%</span><span class="results-label">${total} cards reviewed</span></div>
          <div class="srs-results-breakdown">
            <div class="srs-result-item"><span class="dot dot-again"></span> Again: ${sessionStats.again}</div>
            <div class="srs-result-item"><span class="dot dot-hard"></span> Hard: ${sessionStats.hard}</div>
            <div class="srs-result-item"><span class="dot dot-good"></span> Good: ${sessionStats.good}</div>
            <div class="srs-result-item"><span class="dot dot-easy"></span> Easy: ${sessionStats.easy}</div>
          </div>
          <div class="results-actions">
            <button class="btn btn-primary" id="srs-restart">Review More</button>
            <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
          </div>
        </div></div>
      `;
      celebrateResults(container, correctPct);
      document.getElementById('srs-restart').addEventListener('click', () => { loadCards(); renderReview(); playEnter(); });
    }

    keyHandler = (e) => {
      if (currentView !== 'srs') return;
      if (e.key === ' ' || e.key === 'Spacebar') {
        // Already handled by a focused card, or meant for a focused button
        if (e.defaultPrevented || e.target.closest?.('button, a')) return;
        if (!document.getElementById('srs-card')) return;
        e.preventDefault();
        if (!e.repeat) flipCard();
      } else if (e.key >= '1' && e.key <= '4') {
        rateSRS(Number.parseInt(e.key) - 1);
      }
    };
    document.addEventListener('keydown', keyHandler);
    currentCleanup = () => document.removeEventListener('keydown', keyHandler);

    loadCards();
    renderReview();
  }

  // ─── Empty State Helper ────────────────────────────────────

  function emptyState(title, desc) {
    return `
      <div class="srs-view">
        <div class="empty-state">
          <span class="empty-emoji">😅</span>
          <h2>${title}</h2>
          <p>${desc}</p>
          <div class="results-actions">
            <a href="#/dashboard" class="btn btn-secondary">Dashboard</a>
          </div>
        </div>
      </div>
    `;
  }

  // ─── Mobile Navigation ────────────────────────────────────

  function initMobileNav() {
    const toggle = document.getElementById('nav-toggle');
    const navLinks = document.getElementById('nav-links');
    if (!toggle || !navLinks) return;

    const isOpen = () => navLinks.classList.contains('open');

    function setOpen(open) {
      navLinks.classList.toggle('open', open);
      toggle.classList.toggle('open', open);
      document.documentElement.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', open);
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) (navLinks.querySelector('.active') || navLinks.querySelector('.nav-link')).focus({ preventScroll: true });
    }

    toggle.addEventListener('click', () => setOpen(!isOpen()));
    document.getElementById('nav-scrim')?.addEventListener('click', () => setOpen(false));
    navLinks.addEventListener('click', e => { if (e.target.closest('.nav-link')) setOpen(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && isOpen()) { setOpen(false); toggle.focus(); }
    });
    // Leaving the small-screen layout must not leave the page scroll-locked
    window.matchMedia('(min-width: 1024px)').addEventListener('change', () => setOpen(false));
  }

  // ─── Public API ────────────────────────────────────────────

  return { init, navigate, initMobileNav };
})();

// Boot the app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
  App.initMobileNav();
});
