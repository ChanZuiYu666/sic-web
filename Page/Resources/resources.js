import '../../src/page.css';
import './resources.css';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, PERMISSION } from '../../src/auth.js';

const BUCKET = 'sic-web-files';
const MAX_BYTES = 25 * 1024 * 1024;

const listEl = document.getElementById('res-list');
const form = document.getElementById('res-form');
const errEl = document.getElementById('res-error');
const submitBtn = document.getElementById('res-submit');
const refreshBtn = document.getElementById('refresh-btn');
const fileInput = document.getElementById('res-file');
const fileInfo = document.getElementById('res-file-info');

let currentUser = null;

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

// 私有桶：下载用短时效签名 URL，浏览器直接取文件，不经 Worker。
async function downloadFile(key, title) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(key, 60);
  if (error || !data?.signedUrl) {
    alert('下载失败：' + (error?.message || '无法生成下载链接'));
    return;
  }
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.download = title || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function loadList() {
  listEl.innerHTML = '<p class="res-empty">加载中...</p>';
  const { data, error } = await supabase
    .from('resources')
    .select('id, title, r2_key, size_bytes, visibility, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    listEl.innerHTML = `<p class="res-empty">列表加载失败：${escapeHtml(error.message)}</p>`;
    return;
  }
  if (data.length === 0) {
    listEl.innerHTML = '<p class="res-empty">还没有资料，用右侧表单上传第一条。</p>';
    return;
  }

  listEl.innerHTML = '';
  for (const r of data) {
    const date = new Date(r.created_at).toLocaleDateString('zh-CN');
    const visLabel = r.visibility === 'public' ? '公开' : '内部';
    const visClass = r.visibility === 'public' ? 'public' : 'internal';
    const row = document.createElement('article');
    row.className = 'res-item';
    row.innerHTML = `
      <div class="res-item-main">
        <h3>${escapeHtml(r.title)}</h3>
      </div>
      <div class="res-item-meta">
        <span class="vis-badge ${visClass}">${visLabel}</span>
        <span>${formatSize(r.size_bytes)}</span>
        <span>${escapeHtml(date)}</span>
        <a class="res-download" href="#" data-key="${escapeHtml(r.r2_key)}" data-title="${escapeHtml(r.title)}">下载</a>
      </div>
    `;
    listEl.appendChild(row);
  }

  listEl.querySelectorAll('.res-download').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      downloadFile(a.dataset.key, a.dataset.title);
    });
  });
}

function updateFileInfo() {
  const f = fileInput.files[0];
  if (!f) {
    fileInfo.textContent = '未选择文件（最大 25MB）';
    return;
  }
  fileInfo.textContent = `${f.name} · ${formatSize(f.size)}`;
  if (f.size > MAX_BYTES) fileInfo.textContent += ' · 超过 25MB，请换小一点的文件';
}

async function init() {
  const ctx = await requireRole(PERMISSION.VIEW_INTERNAL);
  if (!ctx) return;
  document.getElementById('role-tag').textContent = ROLE_LABEL[ctx.role] || ctx.role;
  currentUser = ctx.session.user;

  await loadList();
  refreshBtn.addEventListener('click', loadList);
  fileInput.addEventListener('change', updateFileInfo);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    const file = fileInput.files[0];
    if (!file) {
      errEl.textContent = '请先选择文件。';
      errEl.classList.remove('hidden');
      return;
    }
    if (file.size > MAX_BYTES) {
      errEl.textContent = '文件超过 25MB，请换小一点的文件。';
      errEl.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '上传中...';
    try {
      // 1) 文件本体存进 Supabase Storage 私有桶。
      const safe = file.name.replace(/[^\w.\-\u4e00-\u9fa5]+/g, '_').slice(-120) || 'file';
      const path = `uploads/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safe}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (upErr) throw new Error('上传失败：' + upErr.message);

      // 2) 元数据写进 resources 表（RLS 校验 owner 是自己）。
      const { error } = await supabase.from('resources').insert({
        title: document.getElementById('res-title').value.trim(),
        r2_key: path,
        size_bytes: file.size,
        visibility: document.getElementById('res-vis').value,
        owner: currentUser.id,
      });
      if (error) throw new Error('登记失败：' + error.message);

      form.reset();
      updateFileInfo();
      await loadList();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '上传';
    }
  });
}

init();
