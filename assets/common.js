(function () {
  'use strict';

  var THEME_KEY = 'yoripla-theme';
  var FURIGANA_KEY = 'yoripla-furigana';
  var TEXT_SIZE_KEY = 'yoripla-text-size';
  var PROGRESS_KEY = 'yoripla-context-progress-v6';

  var CHECK_SVG = '<svg class="btn-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 10.5 8 14.5 16 6.5"/></svg>';
  var toastTimer = null;

  /**
   * 要素から <rt> / <rp> を完全に除外したプレーンテキストを取得する。
   * ふりがな ON の状態でもクリップボードへルビが混入しないことを保証する。
   */
  function extractPlainText(el) {
    if (!el) return '';
    var clone = el.cloneNode(true);
    clone.querySelectorAll('rt, rp').forEach(function (node) {
      node.remove();
    });
    return clone.textContent || '';
  }

  function ensureLiveRegion() {
    var live = document.getElementById('copy-live');
    if (!live) {
      live = document.createElement('div');
      live.id = 'copy-live';
      live.className = 'sr-only';
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('aria-atomic', 'true');
      document.body.appendChild(live);
    }
    return live;
  }

  function announce(message) {
    var live = ensureLiveRegion();
    live.textContent = '';
    window.setTimeout(function () {
      live.textContent = message;
    }, 25);
  }

  function hideToast() {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    var toast = document.getElementById('toast');
    if (toast) {
      toast.classList.remove('is-on');
    }
  }

  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      toast.setAttribute('aria-hidden', 'true');
      document.body.appendChild(toast);
    }
    toast.innerHTML = CHECK_SVG + '<span></span>';
    toast.querySelector('span').textContent = message;
    toast.classList.add('is-on');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-on');
      toastTimer = null;
    }, 2400);
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.width = '1px';
    ta.style.height = '1px';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    ta.style.fontSize = '16px';
    document.body.appendChild(ta);
    try {
      ta.focus({ preventScroll: true });
    } catch (e) {
      ta.focus();
    }
    ta.select();
    try {
      ta.setSelectionRange(0, text.length);
    } catch (e) {}
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  // クリックイベント内で同期的に確実にコピーを試し、失敗時のみ Clipboard API を使う
  function copyText(text) {
    if (fallbackCopy(text)) {
      return Promise.resolve(true);
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return false;
      });
    }
    return Promise.resolve(false);
  }

  /* ============================================================
     テーマ切替（ライト / ダーク）
     ============================================================ */
  function initTheme() {
    var btnLight = document.getElementById('theme-light');
    var btnDark = document.getElementById('theme-dark');

    function applyTheme(mode, persist) {
      var isLight = mode !== 'dark';
      document.body.classList.toggle('theme-light', isLight);
      document.documentElement.style.colorScheme = isLight ? 'light' : 'dark';
      if (btnLight) {
        btnLight.classList.toggle('active', isLight);
        btnLight.setAttribute('aria-pressed', String(isLight));
      }
      if (btnDark) {
        btnDark.classList.toggle('active', !isLight);
        btnDark.setAttribute('aria-pressed', String(!isLight));
      }
      if (persist) {
        try {
          localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
        } catch (e) {}
      }
    }

    var saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (e) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light', false);

    if (btnLight) {
      btnLight.addEventListener('click', function () {
        applyTheme('light', true);
      });
    }
    if (btnDark) {
      btnDark.addEventListener('click', function () {
        applyTheme('dark', true);
      });
    }
  }

  /* ============================================================
     ふりがなモード（ON / OFF）
     ============================================================ */
  function initFurigana() {
    var btn = document.getElementById('furigana-toggle');

    function applyFurigana(on, persist) {
      var isOn = Boolean(on);
      document.body.classList.toggle('furigana-on', isOn);
      if (btn) {
        btn.classList.toggle('active', isOn);
        btn.setAttribute('aria-pressed', String(isOn));
        btn.textContent = isOn ? 'ふりがな ON' : 'ふりがな';
      }
      if (persist) {
        try {
          localStorage.setItem(FURIGANA_KEY, isOn ? 'on' : 'off');
        } catch (e) {}
        announce(isOn ? 'ふりがなをオンにしました。' : 'ふりがなをオフにしました。');
      }
    }

    var saved = null;
    try {
      saved = localStorage.getItem(FURIGANA_KEY);
    } catch (e) {}
    applyFurigana(saved === 'on', false);

    if (btn) {
      btn.addEventListener('click', function () {
        applyFurigana(!document.body.classList.contains('furigana-on'), true);
      });
    }
  }

  /* ============================================================
     進捗管理（localStorage: yoripla-context-progress-v5）
     ============================================================ */
  var STEP_IDS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'];
  var progressState = { completed: {}, checks: {} };

  function loadProgress() {
    try {
      var raw = localStorage.getItem(PROGRESS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          progressState.completed = parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {};
          progressState.checks = parsed.checks && typeof parsed.checks === 'object' ? parsed.checks : {};
        }
      }
    } catch (e) {}
  }

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progressState));
    } catch (e) {}
  }

  function getCompletedCount() {
    var count = 0;
    STEP_IDS.forEach(function (id) {
      if (progressState.completed[id]) count++;
    });
    return count;
  }

  function initBaseStepLabels() {
    document.querySelectorAll('.stepnav-link[data-step-id], .intro-index a[data-step-id]').forEach(function (a) {
      if (!a.getAttribute('data-base-label')) {
        var base = a.getAttribute('aria-label');
        if (!base) {
          var numEl = a.querySelector('.intro-index-num');
          var titleEl = a.querySelector('.intro-index-title');
          if (numEl && titleEl) {
            base = extractPlainText(numEl).trim() + ' ' + extractPlainText(titleEl).trim();
          } else {
            base = extractPlainText(a).replace(/✓/g, '').replace(/\s+/g, ' ').trim();
          }
        }
        a.setAttribute('data-base-label', base);
      }
    });
  }

  var stepNavApi = null;

  function syncProgressUI() {
    var count = getCompletedCount();

    document.querySelectorAll('.stepnav-link[data-step-id]').forEach(function (a) {
      var id = a.getAttribute('data-step-id');
      var done = Boolean(progressState.completed[id]);
      a.classList.toggle('is-done', done);
      var base = a.getAttribute('data-base-label');
      if (base) {
        a.setAttribute('aria-label', done ? base + '（完了）' : base);
      }
    });

    document.querySelectorAll('.intro-index a[data-step-id]').forEach(function (a) {
      var id = a.getAttribute('data-step-id');
      var done = Boolean(progressState.completed[id]);
      a.classList.toggle('is-done', done);
      var base = a.getAttribute('data-base-label');
      if (base) {
        a.setAttribute('aria-label', done ? base + '（完了）' : base);
      }
    });

    var navCount = document.getElementById('stepnav-count');
    if (navCount) {
      navCount.innerHTML = count + ' / ' + STEP_IDS.length + ' <ruby>完了<rt>かんりょう</rt></ruby>';
    }

    if (stepNavApi) {
      stepNavApi.refreshNextHighlight();
    }
  }

  function markStepCompleted(stepId, isDone) {
    if (!stepId || STEP_IDS.indexOf(stepId) === -1) return;
    if (isDone === false) {
      delete progressState.completed[stepId];
    } else {
      progressState.completed[stepId] = true;
    }
    saveProgress();
    syncProgressUI();
  }

  /* ============================================================
     1画面1ステップナビゲーション
     ============================================================ */
  function initStepNavigation() {
    var screens = Array.prototype.slice.call(document.querySelectorAll('.screen'));
    if (screens.length < 2) return;

    document.documentElement.classList.add('js-steps');

    var mainEl = document.getElementById('main');
    var navList = document.querySelector('.stepnav-list');
    var navLinks = Array.prototype.slice.call(document.querySelectorAll('.stepnav-link'));
    var progressBar = document.getElementById('stepnav-progress-bar');
    var prevBtn = document.getElementById('btn-prev');
    var nextBtn = document.getElementById('btn-next');
    var posEl = document.getElementById('stepbar-pos');

    var numberedScreens = screens.filter(function (s) {
      return STEP_IDS.indexOf(s.id) !== -1;
    });
    var firstNumIdx = screens.indexOf(numberedScreens[0]);
    var totalNum = numberedScreens.length;
    var currentIdx = -1;

    function indexFromId(id) {
      for (var i = 0; i < screens.length; i++) {
        if (screens[i].id === id) return i;
      }
      return -1;
    }

    function indexFromHash() {
      var hash = decodeURIComponent((window.location.hash || '').replace(/^#/, ''));
      if (hash === 'done') hash = 's9';
      var idx = indexFromId(hash);
      return idx < 0 ? 0 : idx;
    }

    function positionText(i) {
      var id = screens[i].id;
      if (id === 'intro') return 'はじめ';
      if (id === 'done') return '完了';
      return (i - firstNumIdx + 1) + ' / ' + totalNum;
    }

    function positionHtml(i) {
      var id = screens[i].id;
      if (id === 'intro') return 'はじめ';
      if (id === 'done') return '<ruby>完了<rt>かんりょう</rt></ruby>';
      return (i - firstNumIdx + 1) + ' / ' + totalNum;
    }

    function nextButtonHtml(i) {
      var id = screens[i].id;
      if (id === 'intro') return 'ステップ1へ';
      return '<ruby>次<rt>つぎ</rt></ruby>へ';
    }

    function refreshNextHighlight() {
      if (!nextBtn || currentIdx < 0) return;
      var curId = screens[currentIdx].id;
      var ready = Boolean(progressState.completed[curId]);
      nextBtn.classList.toggle('is-ready', ready);
    }

    function show(i, userMove) {
      hideToast();
      currentIdx = i;
      var curScreen = screens[i];
      var curId = curScreen.id;

      screens.forEach(function (sec, idx) {
        sec.classList.toggle('is-current', idx === i);
      });

      navLinks.forEach(function (a) {
        var hrefId = (a.getAttribute('href') || '').replace(/^#/, '');
        var isCurrent = hrefId === curId;
        if (isCurrent) {
          a.setAttribute('aria-current', 'step');
          if (navList) {
            navList.scrollLeft = a.offsetLeft - navList.clientWidth / 2 + a.clientWidth / 2;
          }
        } else {
          a.removeAttribute('aria-current');
        }
      });

      if (progressBar) {
        var pct = 0;
        if (curId === 'done') {
          pct = 100;
        } else if (i >= firstNumIdx) {
          pct = ((i - firstNumIdx + 1) / totalNum) * 100;
        }
        progressBar.style.width = pct + '%';
      }

      if (posEl) {
        posEl.innerHTML = positionHtml(i);
      }

      if (prevBtn) {
        prevBtn.hidden = (i === 0);
      }
      if (nextBtn) {
        nextBtn.hidden = (i >= screens.length - 1);
        var nextLabel = nextBtn.querySelector('.btn-label');
        if (nextLabel) nextLabel.innerHTML = nextButtonHtml(i);
      }

      refreshNextHighlight();

      if (mainEl) {
        mainEl.scrollTop = 0;
      }

      if (userMove) {
        var heading = curScreen.querySelector('h1, h2');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
        var stepDesc = curId === 'intro'
          ? 'はじめの画面です。'
          : (curId === 'done' ? '完了の画面です。' : 'ステップ ' + positionText(i) + ' です。');
        announce(stepDesc);
      }
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        if (currentIdx > 0) {
          window.location.hash = screens[currentIdx - 1].id;
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (currentIdx < screens.length - 1) {
          window.location.hash = screens[currentIdx + 1].id;
        }
      });
    }

    window.addEventListener('hashchange', function () {
      var idx = indexFromHash();
      if (idx !== currentIdx) {
        show(idx, true);
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      var target = event.target;
      var tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;
      if (target && target.closest && target.closest('[role="tablist"]')) return;

      var delta = 0;
      if (event.key === 'ArrowRight') delta = 1;
      else if (event.key === 'ArrowLeft') delta = -1;
      if (!delta) return;

      var next = currentIdx + delta;
      if (next < 0 || next >= screens.length) return;
      event.preventDefault();
      window.location.hash = screens[next].id;
    });

    stepNavApi = {
      refreshNextHighlight: refreshNextHighlight,
      getCurrentStepId: function () {
        return currentIdx >= 0 ? screens[currentIdx].id : '';
      }
    };

    show(indexFromHash(), false);
  }

  /* ============================================================
     コピーボタン（達成色＋チェックSVG＋トースト＋ステップ完了記録）
     ============================================================ */
  function reserveCopyButtonWidth(btn) {
    var probe = btn.cloneNode(true);
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;width:auto;min-width:0;max-width:none;';
    document.body.appendChild(probe);
    var idle = probe.getBoundingClientRect().width;
    probe.classList.add('copied');
    probe.innerHTML = CHECK_SVG + '<span class="btn-label">コピーしました</span>';
    var done = probe.getBoundingClientRect().width;
    probe.remove();
    var px = Math.ceil(Math.max(idle, done));
    if (px > 0) btn.style.minWidth = px + 'px';
  }

  function initCopyButtons() {
    document.querySelectorAll('[data-copy]').forEach(function (btn) {
      reserveCopyButtonWidth(btn);
      var originalHtml = btn.innerHTML;
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-copy');
        var pre = document.querySelector('.prompt-text[data-prompt="' + id + '"]');
        var text = extractPlainText(pre);
        if (!text) return;

        copyText(text).then(function (ok) {
          if (btn._timer) window.clearTimeout(btn._timer);
          if (ok) {
            btn.innerHTML = CHECK_SVG + '<span class="btn-label">コピーしました</span>';
            btn.classList.add('copied');
            showToast('コピーしました。AIの入力欄に貼り付けてください');
            announce('コピーしました。AIの入力欄に貼り付けてください。');

            var stepId = btn.getAttribute('data-complete-step');
            if (!stepId) {
              var sec = btn.closest('.screen');
              if (sec && STEP_IDS.indexOf(sec.id) !== -1) {
                stepId = sec.id;
              }
            }
            if (stepId) {
              markStepCompleted(stepId, true);
            }
          } else {
            btn.innerHTML = '<span class="btn-label"><ruby>手動<rt>しゅどう</rt></ruby>でコピーしてください</span>';
            announce('自動コピーに失敗しました。手動で選択してコピーしてください。');
          }
          btn._timer = window.setTimeout(function () {
            btn.innerHTML = originalHtml;
            btn.classList.remove('copied');
          }, 2200);
        });
      });
    });
  }

  /* ============================================================
     ダウンロードボタン（達成フィードバック＋ステップ完了記録）
     ============================================================ */
  function initDownloadButtons() {
    document.querySelectorAll('a[download]').forEach(function (link) {
      var originalHtml = link.innerHTML;
      link.addEventListener('click', function () {
        if (link._timer) window.clearTimeout(link._timer);
        link.innerHTML = CHECK_SVG + '<span class="btn-label">ダウンロードしました</span>';
        link.classList.add('btn-done');

        var fileName = link.getAttribute('download') || 'ファイル';
        showToast(fileName + ' をダウンロードしました');
        announce(fileName + ' をダウンロードしました。');

        var stepId = link.getAttribute('data-complete-step');
        if (!stepId) {
          var sec = link.closest('.screen');
          if (sec && STEP_IDS.indexOf(sec.id) !== -1) {
            stepId = sec.id;
          }
        }
        if (stepId) {
          markStepCompleted(stepId, true);
        }

        link._timer = window.setTimeout(function () {
          link.innerHTML = originalHtml;
          link.classList.remove('btn-done');
        }, 2600);
      });
    });
  }

  /* ============================================================
     チェックリスト（ステップ6・ステップ7・ステップ10）
     ============================================================ */
  function updateChecklistGroup(group, interactive) {
    var items = Array.prototype.slice.call(document.querySelectorAll('input[data-check-item="' + group + '"]'));
    if (!items.length) return;

    var checked = 0;
    var states = [];
    items.forEach(function (input) {
      var row = input.closest('.check-item, .check-row');
      if (row) row.classList.toggle('checked', input.checked);
      if (input.checked) checked++;
      states.push(input.checked);
    });

    var total = items.length;
    var allDone = checked === total;

    var countEl = document.querySelector('[data-checklist-status="' + group + '"]');
    if (countEl) {
      countEl.textContent = checked + ' / ' + total;
      countEl.classList.toggle('is-all-done', allDone);
    }

    var barEl = document.querySelector('[data-checklist-bar="' + group + '"]');
    if (barEl) {
      barEl.style.width = ((checked / total) * 100) + '%';
    }

    var doneBanner = document.querySelector('[data-checklist-complete="' + group + '"]');
    if (doneBanner) {
      doneBanner.hidden = !allDone;
    }

    var wrap = document.querySelector('[data-checklist-group="' + group + '"]');
    var stepId = wrap ? wrap.getAttribute('data-step') : null;

    if (interactive) {
      progressState.checks[group] = states;
      saveProgress();
      if (stepId) {
        markStepCompleted(stepId, allDone);
      }
      if (allDone && doneBanner) {
        var msg = doneBanner.getAttribute('data-toast') || 'すべて確認できました';
        announce(msg);
      }
    }
  }

  function updateAllChecklists(interactive) {
    var groups = [];
    document.querySelectorAll('input[data-check-item]').forEach(function (input) {
      var g = input.getAttribute('data-check-item');
      if (g && groups.indexOf(g) === -1) groups.push(g);
    });
    groups.forEach(function (g) {
      updateChecklistGroup(g, interactive);
    });
  }

  function initChecklists() {
    var groups = [];
    document.querySelectorAll('input[data-check-item]').forEach(function (input) {
      var g = input.getAttribute('data-check-item');
      if (g && groups.indexOf(g) === -1) groups.push(g);
    });

    groups.forEach(function (g) {
      var saved = progressState.checks[g];
      var items = Array.prototype.slice.call(document.querySelectorAll('input[data-check-item="' + g + '"]'));
      if (Array.isArray(saved)) {
        items.forEach(function (input, idx) {
          if (typeof saved[idx] === 'boolean') {
            input.checked = saved[idx];
          }
        });
      }
      items.forEach(function (input) {
        input.addEventListener('change', function () {
          updateChecklistGroup(g, true);
        });
      });
      updateChecklistGroup(g, false);
    });
  }

  /* ============================================================
     完了画面の3タブ切替（ARIA + 左右キー対応）
     ============================================================ */
  function initDoneTabs() {
    var tablist = document.querySelector('.done-tabs[role="tablist"]');
    if (!tablist) return;

    var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (t) {
      return document.getElementById(t.getAttribute('aria-controls'));
    });

    function activate(index, moveFocus) {
      tabs.forEach(function (tab, i) {
        var active = i === index;
        tab.setAttribute('aria-selected', String(active));
        tab.setAttribute('tabindex', active ? '0' : '-1');
        if (panels[i]) {
          panels[i].hidden = !active;
        }
      });
      if (moveFocus && tabs[index]) {
        tabs[index].focus();
      }
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        activate(i, false);
      });
      tab.addEventListener('keydown', function (event) {
        var next = -1;
        if (event.key === 'ArrowRight') next = (i + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        if (next >= 0) {
          event.preventDefault();
          event.stopPropagation();
          activate(next, true);
        }
      });
    });

    activate(0, false);
  }

  function initTextSize() {
    var buttons = {
      sm: document.getElementById('text-size-sm'),
      md: document.getElementById('text-size-md'),
      lg: document.getElementById('text-size-lg')
    };
    if (!buttons.md) return;

    function applyTextSize(size, persist) {
      if (size !== 'sm' && size !== 'lg') size = 'md';
      document.documentElement.classList.toggle('text-sm', size === 'sm');
      document.documentElement.classList.toggle('text-lg', size === 'lg');
      Object.keys(buttons).forEach(function (key) {
        var btn = buttons[key];
        if (!btn) return;
        var on = key === size;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      if (persist) {
        try {
          localStorage.setItem(TEXT_SIZE_KEY, size);
        } catch (e) {}
        announce(size === 'sm' ? '文字を小さくしました。' : size === 'lg' ? '文字を大きくしました。' : '文字を標準に戻しました。');
      }
    }

    var saved = null;
    try {
      saved = localStorage.getItem(TEXT_SIZE_KEY);
    } catch (e) {}
    applyTextSize(saved, false);

    Object.keys(buttons).forEach(function (key) {
      var btn = buttons[key];
      if (!btn) return;
      btn.addEventListener('click', function () {
        applyTextSize(key, true);
      });
    });
  }

  /* ============================================================
     印刷時はすべての <details> を展開
     ============================================================ */
  function initPrintDetails() {
    window.addEventListener('beforeprint', function () {
      document.querySelectorAll('details').forEach(function (d) {
        d.dataset.wasOpen = d.open ? '1' : '0';
        d.open = true;
      });
    });
    window.addEventListener('afterprint', function () {
      document.querySelectorAll('details').forEach(function (d) {
        if (typeof d.dataset.wasOpen !== 'undefined') {
          d.open = d.dataset.wasOpen === '1';
          delete d.dataset.wasOpen;
        }
      });
    });
  }

  function initAll() {
    loadProgress();
    initBaseStepLabels();
    initTheme();
    initFurigana();
    initTextSize();
    initStepNavigation();
    initCopyButtons();
    initDownloadButtons();
    initChecklists();
    initDoneTabs();
    initPrintDetails();
    syncProgressUI();
  }

  window.YoriplaCommon = {
    extractPlainText: extractPlainText,
    copyText: copyText,
    announce: announce,
    showToast: showToast,
    hideToast: hideToast,
    markStepCompleted: markStepCompleted
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
