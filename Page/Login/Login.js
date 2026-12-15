import '../../src/theme.js';
import { supabase } from '../../src/supabase.js';

const form = document.getElementById('login-form');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const emailError = document.getElementById('email-error');
const passwordError = document.getElementById('password-error');
const formError = document.getElementById('form-error');
const btn = document.getElementById('submit-btn');
const label = document.getElementById('submit-label');

function show(el, input, message) {
  if (message) {
    el.textContent = message;
    el.classList.remove('hidden');
    input?.classList.add('invalid');
  } else {
    el.classList.add('hidden');
    input?.classList.remove('invalid');
  }
}

emailInput.addEventListener('input', () => show(emailError, emailInput, ''));
passwordInput.addEventListener('input', () => show(passwordError, passwordInput, ''));

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  const emailMsg = !email ? '请输入邮箱地址' : !/^\S+@\S+\.\S+$/.test(email) ? '邮箱格式不正确，请检查 @ 符号前后' : '';
  const passwordMsg = !password ? '请输入密码' : '';
  show(emailError, emailInput, emailMsg);
  show(passwordError, passwordInput, passwordMsg);
  show(formError, null, '');

  if (emailMsg || passwordMsg) return;

  btn.disabled = true;
  label.textContent = '登录中...';

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  btn.disabled = false;
  label.textContent = '登录';

  if (error) {
    const msg = error.message.includes('Invalid login')
      ? '邮箱或密码不正确，请重试'
      : '登录失败：' + error.message;
    show(formError, null, msg);
    return;
  }
  location.href = import.meta.env.BASE_URL || '/';
});
