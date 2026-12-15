import './Join.css';
import '../../src/theme.js';
import { supabase } from '../../src/supabase.js';

const $ = (id) => document.getElementById(id);
const form = $('join-form');
const fieldErr = $('join-field-error');
const formErr = $('join-form-error');
const successEl = $('join-success');
const submitBtn = $('join-submit');

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideErrors() {
  fieldErr.classList.add('hidden');
  formErr.classList.add('hidden');
}

const fields = [
  { id: 'ap-college', label: '学院' },
  { id: 'ap-major', label: '专业' },
  { id: 'ap-sid', label: '学号' },
  { id: 'ap-name', label: '姓名' },
  { id: 'ap-gender', label: '性别' },
  { id: 'ap-qq', label: 'QQ 号' },
];

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideErrors();
  successEl.classList.add('hidden');

  const payload = {};
  for (const f of fields) {
    const value = $(f.id).value.trim();
    if (!value) {
      showError(fieldErr, `请填写「${f.label}」`);
      $(f.id).focus();
      return;
    }
    payload[f.id] = value;
  }
  if (!/^\d{5,12}$/.test(payload['ap-qq'])) {
    showError(fieldErr, 'QQ 号应为 5–12 位数字');
    $('ap-qq').focus();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = '提交中...';
  try {
    const { error } = await supabase.from('applications').insert({
      college: payload['ap-college'],
      major: payload['ap-major'],
      student_id: payload['ap-sid'],
      name: payload['ap-name'],
      gender: payload['ap-gender'],
      qq: payload['ap-qq'],
    });
    if (error) throw error;
    form.reset();
    successEl.classList.remove('hidden');
    successEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) {
    let msg = err.message || '提交失败，请稍后重试';
    if (msg.includes('duplicate') || msg.includes('unique')) {
      msg = '该学号已报名，请勿重复提交';
    }
    showError(formErr, msg);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '提交报名';
  }
});
