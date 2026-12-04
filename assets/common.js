(function () {
  'use strict';

  var THEME_KEY = 'yoripla-theme';
  var FURIGANA_KEY = 'yoripla-furigana';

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
    setTimeout(function () {
      live.textContent = message;
    }, 20);
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.width = '1px';
    ta.style.height = '1px';
    ta.style.opacity = '0';
    ta.style.fontSize = '16px';
    ta.style.pointerEvents = 'none';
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

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function initTheme() {
    var btnLight = document.getElementById('theme-light');
    var btnDark = document.getElementById('theme-dark');

    function applyTheme(mode, persist) {
      var isLight = mode !== 'dark';
      document.body.classList.toggle('theme-light', isLight);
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

    var savedTheme = null;
    try {
      savedTheme = localStorage.getItem(THEME_KEY);
    } catch (e) {}
    applyTheme(savedTheme === 'dark' ? 'dark' : 'light', false);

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

  function initFurigana() {
    var btn = document.getElementById('furigana-toggle');

    function applyFurigana(on, persist) {
      var isOn = Boolean(on);
      document.body.classList.toggle('furigana-on', isOn);
      if (btn) {
        btn.classList.toggle('active', isOn);
        btn.setAttribute('aria-pressed', String(isOn));
        btn.textContent = isOn ? 'ふりがな：ON' : 'ふりがな：OFF';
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
        var next = !document.body.classList.contains('furigana-on');
        applyFurigana(next, true);
      });
    }
  }

  function initCopyButtons() {
    document.querySelectorAll('.copy-btn[data-copy]').forEach(function (btn) {
      btn.dataset.originalHtml = btn.innerHTML;
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-copy');
        var pre = document.querySelector('.prompt-text[data-prompt="' + id + '"]');
        var text = extractPlainText(pre);
        copyText(text).then(function (ok) {
          if (btn._timer) clearTimeout(btn._timer);
          if (ok) {
            btn.textContent = 'コピーしました';
            btn.classList.add('copied');
            announce('クリップボードにコピーしました。');
          } else {
            btn.textContent = '手動で選択してコピーしてください';
            announce('自動コピーに失敗しました。手動で選択してコピーしてください。');
          }
          btn._timer = setTimeout(function () {
            btn.innerHTML = btn.dataset.originalHtml;
            btn.classList.remove('copied');
          }, 2000);
        });
      });
    });
  }

  function initChecklists() {
    function updateGroup(group) {
      var items = document.querySelectorAll('input[data-check-item="' + group + '"]');
      var checked = 0;
      items.forEach(function (input) {
        var container = input.closest('label.check-item, .check-row');
        if (container) container.classList.toggle('checked', input.checked);
        if (input.checked) checked++;
      });
      var badge = document.querySelector('[data-checklist-status="' + group + '"]');
      if (badge) {
        var suffix = badge.getAttribute('data-status-suffix') || (group === 'review' ? '確認済み' : '完了');
        badge.textContent = checked + ' / ' + items.length + ' ' + suffix;
        badge.classList.toggle('done', checked === items.length && items.length > 0);
      }
    }

    var groups = [];
    document.querySelectorAll('input[data-check-item]').forEach(function (input) {
      var group = input.getAttribute('data-check-item');
      if (group && groups.indexOf(group) === -1) groups.push(group);
      input.addEventListener('change', function () {
        updateGroup(group);
      });
    });

    function syncAll() {
      groups.forEach(updateGroup);
    }

    syncAll();
    window.addEventListener('pageshow', syncAll);
  }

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
    initTheme();
    initFurigana();
    initCopyButtons();
    initChecklists();
    initPrintDetails();
  }

  window.YoriplaCommon = {
    extractPlainText: extractPlainText,
    copyText: copyText,
    announce: announce
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
