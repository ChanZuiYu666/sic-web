// 主题切换：默认浅色，可手动切深色，选择记在浏览器里。
// 必须在页面最早执行，避免深色模式先闪一下白。

const KEY = 'sic-web-theme';

export function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

export function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(KEY, next); } catch { /* 隐私模式下忽略 */ }
  updateButtons();
  return next;
}

function updateButtons() {
  const dark = getTheme() === 'dark';
  document.querySelectorAll('.theme-toggle').forEach((btn) => {
    btn.setAttribute('aria-label', dark ? '切换到浅色模式' : '切换到深色模式');
    btn.title = dark ? '切换到浅色模式' : '切换到深色模式';
    // 月亮=可切到深色，太阳=可切回浅色；当前是深色时显示太阳
    btn.innerHTML = dark
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  });
}

// 立即应用（读本地存储），尽早执行以防闪烁
let saved = 'light';
try { saved = localStorage.getItem(KEY) || 'light'; } catch { /* ignore */ }
applyTheme(saved);

// DOM 就绪后自动绑定所有切换按钮，页面只需 import 本模块即可
export function initThemeToggles() {
  updateButtons();
  document.querySelectorAll('.theme-toggle').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      toggleTheme();
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initThemeToggles);
} else {
  initThemeToggles();
}
