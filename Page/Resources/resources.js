import '../../src/page.css';
import '../../src/theme.js';
import './resources.css';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, PERMISSION } from '../../src/auth.js';

const BUCKET = 'sic-web-files';
const MAX_BYTES = 50 * 1024 * 1024;

const tbody = document.getElementById('res-tbody');
const totalEl = document.getElementById('res-total');
const countEl = document.getElementById('res-count');
const searchInput = document.getElementById('res-search');
const searchClear = document.getElementById('res-search-clear');
const driveFilterSelect = document.getElementById('res-drive-filter');
const downloadErrEl = document.getElementById('res-download-error');
const refreshBtn = document.getElementById('refresh-btn');
const gotoUploadBtn = document.getElementById('goto-upload');
const crumb = document.getElementById('res-crumb');
const crumbName = document.getElementById('crumb-name');
const crumbRoot = document.getElementById('crumb-root');
const crumbFolderDownload = document.getElementById('crumb-folder-download');

const tabBtns = Array.from(document.querySelectorAll('.res-tab'));
const paneDownload = document.getElementById('pane-download');
const paneUpload = document.getElementById('pane-upload');

const folderForm = document.getElementById('folder-form');
const folderNameInput = document.getElementById('folder-name');
const folderVisSelect = document.getElementById('folder-vis');
const folderCreateBtn = document.getElementById('folder-create-btn');
const folderErrEl = document.getElementById('folder-error');
const folderSuccessEl = document.getElementById('folder-success');

const form = document.getElementById('res-form');
const errEl = document.getElementById('res-error');
const successEl = document.getElementById('res-success');
const submitBtn = document.getElementById('res-submit');
const fileInput = document.getElementById('res-file');
const dropzone = document.getElementById('dropzone');
const uploadFile = document.getElementById('upload-file');
const fileNameEl = document.getElementById('res-file-name');
const fileInfo = document.getElementById('res-file-info');
const fileRemove = document.getElementById('res-file-remove');
const titleInput = document.getElementById('res-title');
const folderSelect = document.getElementById('res-folder');
const visSelect = document.getElementById('res-vis');

const linkForm = document.getElementById('link-form');
const linkTitle = document.getElementById('link-title');
const linkFolder = document.getElementById('link-folder');
const linkVis = document.getElementById('link-vis');
const linkRowsEl = document.getElementById('link-rows');
const linkAddRowBtn = document.getElementById('link-add-row');
const linkErrEl = document.getElementById('link-error');
const linkSuccessEl = document.getElementById('link-success');
const linkSubmit = document.getElementById('link-submit');

let currentUser = null;
let currentRole = null;
let allResources = [];
let allFolders = [];
let loading = true;
let loadError = '';
let query = '';
let currentFolderId = null;
let armedDelete = null;

const FILE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4"/></svg>';
const FOLDER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>';
const LINK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/></svg>';

function safeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '';
}

function shortUrl(url) {
  const text = String(url || '');
  return text.length > 72 ? text.slice(0, 72) + '…' : text;
}

const DRIVE_TYPES = [
  { value: '123pan', label: '123云盘' },
  { value: 'lanzou', label: '蓝奏云' },
  { value: 'aliyun', label: '阿里云盘' },
  { value: 'baidu', label: '百度网盘' },
  { value: 'quark', label: '夸克网盘' },
  { value: 'tianyi', label: '天翼云盘' },
  { value: 'other', label: '其他网盘' },
];

function driveLabel(type) {
  return DRIVE_TYPES.find((d) => d.value === type)?.label || '其他网盘';
}

// 统一取一条资料的网盘链接数组（新数据在 links，旧数据只有 link_url）
function resourceLinks(r) {
  let links = Array.isArray(r.links) ? r.links : [];
  if (links.length === 0 && r.link_url) links = [{ type: 'other', url: r.link_url }];
  const out = [];
  for (const item of links) {
    const url = typeof item?.url === 'string' ? item.url.trim() : '';
    if (!url) continue;
    const type = typeof item?.type === 'string' && item.type ? item.type : 'other';
    out.push({ type, url });
  }
  return out;
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function formatSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// r2_key 形如 uploads/2026-12-13/<uuid>-原文件名，取出给人看的文件名
function fileNameFromKey(key) {
  const base = String(key || '').split('/').pop() || '';
  return base.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, '');
}

function resourceFileName(r) {
  return r.file_name || fileNameFromKey(r.r2_key);
}

function folderById(id) {
  return allFolders.find((f) => f.id === id) || null;
}

function showDownloadError(msg) {
  downloadErrEl.textContent = msg;
  downloadErrEl.classList.remove('hidden');
}

function clearDownloadError() {
  downloadErrEl.classList.add('hidden');
}

// 私有桶：下载用短时效签名 URL，浏览器直接取文件。
async function downloadFile(key, title) {
  clearDownloadError();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(key, 60);
  if (error || !data?.signedUrl) {
    showDownloadError('下载失败：' + (error?.message || '无法生成下载链接'));
    return;
  }
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.download = title || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ---------- 文件夹打包下载：浏览器端生成 zip（仅存储不压缩，边打边下） ---------- */

function crc32(bytes) {
  let table = crc32.table;
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
    crc32.table = table;
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function makeZip(entries) {
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((Math.floor(now.getSeconds() / 2)) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = e.data;
    const crc = crc32(data);
    const size = data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);

    offset += local.length + size;
  }

  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...chunks, ...central, eocd], { type: 'application/zip' });
}

function safeZipName(name) {
  return String(name || '').replace(/[\\/]/g, '_').trim() || 'file';
}

async function downloadFolder(folderId, btn) {
  clearDownloadError();
  const folder = folderById(folderId);
  if (!folder) return;
  const files = allResources.filter((r) => r.folder_id === folderId && r.r2_key);
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = files.length ? `打包中 0/${files.length}...` : '打包中...';
  try {
    const folderName = safeZipName(folder.name);
    const entries = [{ name: folderName + '/', data: new Uint8Array(0) }];
    const used = new Set([entries[0].name.toLowerCase()]);
    for (let i = 0; i < files.length; i++) {
      const r = files[i];
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(r.r2_key, 120);
      if (error || !data?.signedUrl) throw new Error(`无法获取「${r.title}」的下载链接`);
      const resp = await fetch(data.signedUrl);
      if (!resp.ok) throw new Error(`下载「${r.title}」失败`);
      const buf = new Uint8Array(await resp.arrayBuffer());

      let fname = safeZipName(resourceFileName(r) || r.title);
      let entryName = folderName + '/' + fname;
      let n = 1;
      while (used.has(entryName.toLowerCase())) {
        const dot = fname.lastIndexOf('.');
        const base = dot > 0 ? fname.slice(0, dot) : fname;
        const ext = dot > 0 ? fname.slice(dot) : '';
        fname = `${base} (${n})${ext}`;
        entryName = folderName + '/' + fname;
        n++;
      }
      used.add(entryName.toLowerCase());
      entries.push({ name: entryName, data: buf });
      btn.textContent = `打包中 ${i + 1}/${files.length}...`;
    }

    const blob = makeZip(entries);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = folderName + '.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (err) {
    showDownloadError('下载文件夹失败：' + (err.message || '请稍后重试'));
  } finally {
    if (btn.isConnected) {
      btn.disabled = false;
      btn.textContent = original;
    }
  }
}

/* ---------- 列表渲染 ---------- */

function visBadge(visibility) {
  return visibility === 'public'
    ? '<span class="vis-badge public">公开</span>'
    : '<span class="vis-badge private">仅自己</span>';
}

function fileRowHtml(r, showFolder) {
  const links = resourceLinks(r);
  const isLink = !r.r2_key && links.length > 0;
  const fileName = r.r2_key ? resourceFileName(r) : '';
  const folder = r.folder_id && showFolder ? folderById(r.folder_id) : null;
  const metaParts = [];
  if (isLink) {
    for (const l of links) {
      const safe = safeHttpUrl(l.url);
      metaParts.push(`<span class="res-name-file res-link-meta"><span class="drive-tag">${escapeHtml(driveLabel(l.type))}</span>${escapeHtml(shortUrl(safe || l.url))}</span>`);
    }
  } else if (fileName) {
    metaParts.push(`<span class="res-name-file">${escapeHtml(fileName)}</span>`);
  }
  if (folder) metaParts.push(`<span class="res-name-file">文件夹：${escapeHtml(folder.name)}</span>`);
  const canDelete = r.owner === currentUser.id || currentRole === 'admin' || currentRole === 'super_admin';
  const icon = isLink ? LINK_ICON : FILE_ICON;
  const iconClass = isLink ? 'res-file-icon link' : 'res-file-icon';
  let actionHtml = '';
  if (isLink) {
    actionHtml = links.map((l) => {
      const safe = safeHttpUrl(l.url);
      const label = `打开${driveLabel(l.type)}`;
      return safe
        ? `<a class="res-btn res-open-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
        : '<span class="res-btn">链接无效</span>';
    }).join('');
  } else {
    actionHtml = `<a class="res-btn res-download" href="#" data-key="${escapeHtml(r.r2_key)}" data-title="${escapeHtml(r.title)}">下载</a>`;
  }
  return `
    <tr class="res-row">
      <td class="col-name">
        <div class="res-name-cell">
          <span class="${iconClass}" aria-hidden="true">${icon}</span>
          <span class="res-name-main">
            <span class="res-name-title">${escapeHtml(r.title)}</span>
            ${metaParts.join('')}
          </span>
        </div>
      </td>
      <td class="col-size">${isLink ? '外链' : formatSize(r.size_bytes)}</td>
      <td class="col-vis">${visBadge(r.visibility)}</td>
      <td class="col-date">${escapeHtml(formatTime(r.created_at))}</td>
      <td class="col-action">
        <div class="res-actions">
          ${actionHtml}
          ${canDelete ? `<button type="button" class="res-btn res-delete" data-id="${escapeHtml(r.id)}">删除</button>` : ''}
        </div>
      </td>
    </tr>`;
}

function folderRowHtml(f) {
  const count = allResources.filter((r) => r.folder_id === f.id).length;
  const canDelete = f.owner === currentUser.id || currentRole === 'admin' || currentRole === 'super_admin';
  return `
    <tr class="res-row res-row-folder">
      <td class="col-name">
        <div class="res-name-cell">
          <span class="res-file-icon folder" aria-hidden="true">${FOLDER_ICON}</span>
          <span class="res-name-main">
            <button type="button" class="res-name-title folder-open" data-id="${escapeHtml(f.id)}">${escapeHtml(f.name)}</button>
          </span>
        </div>
      </td>
      <td class="col-size">${count} 项</td>
      <td class="col-vis">${visBadge(f.visibility)}</td>
      <td class="col-date">${escapeHtml(formatTime(f.created_at))}</td>
      <td class="col-action">
        <div class="res-actions">
          <button type="button" class="res-btn folder-open" data-id="${escapeHtml(f.id)}">打开</button>
          <button type="button" class="res-btn folder-download" data-id="${escapeHtml(f.id)}">下载</button>
          ${canDelete ? `<button type="button" class="res-btn res-delete" data-type="folder" data-id="${escapeHtml(f.id)}" title="删除后文件夹内的文件会回到根目录">删除</button>` : ''}
        </div>
      </td>
    </tr>`;
}

function renderList() {
  if (loading) {
    crumb.classList.add('hidden');
    tbody.innerHTML = '<tr><td colspan="5" class="res-empty loading">加载中...</td></tr>';
    countEl.textContent = '';
    return;
  }
  if (loadError) {
    crumb.classList.add('hidden');
    tbody.innerHTML = `<tr><td colspan="5" class="res-empty">列表加载失败：${escapeHtml(loadError)}</td></tr>`;
    countEl.textContent = '';
    return;
  }

  totalEl.textContent = String(allResources.length);

  const q = query.toLowerCase();
  const driveFilter = driveFilterSelect.value;
  let html = '';
  let countText = '';
  let currentFolder = null;
  let searchMode = false;

  if (q || driveFilter) {
    searchMode = true;
    if (allResources.length === 0) {
      html = '<tr><td colspan="5" class="res-empty">还没有资料，去「上传资料」页上传第一条。</td></tr>';
    } else {
      const items = allResources.filter((r) => {
        const links = resourceLinks(r);
        if (driveFilter && !links.some((l) => l.type === driveFilter)) return false;
        if (!q) return true;
        if (String(r.title || '').toLowerCase().includes(q)) return true;
        if (String(resourceFileName(r) || '').toLowerCase().includes(q)) return true;
        return links.some((l) =>
          l.url.toLowerCase().includes(q) ||
          driveLabel(l.type).toLowerCase().includes(q) ||
          l.type.toLowerCase().includes(q));
      });
      let emptyMsg = '没有找到符合条件的资料。';
      if (q && !driveFilter) emptyMsg = `没有找到匹配「${escapeHtml(query)}」的资料。`;
      html = items.length
        ? items.map((r) => fileRowHtml(r, true)).join('')
        : `<tr><td colspan="5" class="res-empty">${emptyMsg}</td></tr>`;
      countText = `找到 ${items.length} 个匹配资料（共 ${allResources.length} 个）`;
    }
  } else {
    if (currentFolderId) currentFolder = folderById(currentFolderId);
    if (currentFolder) {
      const files = allResources.filter((r) => r.folder_id === currentFolder.id);
      html = files.length
        ? files.map((r) => fileRowHtml(r, false)).join('')
        : '<tr><td colspan="5" class="res-empty">这个文件夹里还没有资料。</td></tr>';
      countText = `共 ${files.length} 个资料`;
    } else {
      currentFolderId = null;
      const rootFiles = allResources.filter((r) => !r.folder_id || !folderById(r.folder_id));
      if (allFolders.length === 0 && rootFiles.length === 0) {
        html = '<tr><td colspan="5" class="res-empty">还没有资料，去「上传资料」页上传第一条。</td></tr>';
      } else {
        html = allFolders.map(folderRowHtml).join('') + rootFiles.map((r) => fileRowHtml(r, false)).join('');
        countText = `共 ${rootFiles.length} 个资料${allFolders.length ? ` · ${allFolders.length} 个文件夹` : ''}`;
      }
    }
  }

  tbody.innerHTML = html;
  countEl.textContent = countText;

  if (!searchMode && currentFolder) {
    crumbName.textContent = currentFolder.name;
    crumb.classList.remove('hidden');
  } else {
    crumb.classList.add('hidden');
  }
  resetArmedDelete();
}

function syncFolderOptions(preferId) {
  const optionsHtml = '<option value="">根目录</option>' +
    allFolders.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}${f.visibility === 'private' ? '（仅自己）' : ''}</option>`).join('');
  const keepFile = preferId !== undefined ? preferId : folderSelect.value;
  const keepLink = preferId !== undefined ? preferId : linkFolder.value;
  folderSelect.innerHTML = optionsHtml;
  linkFolder.innerHTML = optionsHtml;
  if (keepFile && allFolders.some((f) => f.id === keepFile)) folderSelect.value = keepFile;
  if (keepLink && allFolders.some((f) => f.id === keepLink)) linkFolder.value = keepLink;
}

async function loadList() {
  loading = true;
  loadError = '';
  renderList();

  const [resRet, foldRet] = await Promise.all([
    supabase
      .from('resources')
      .select('id, title, r2_key, link_url, links, file_name, size_bytes, visibility, created_at, folder_id, owner')
      .order('created_at', { ascending: false }),
    supabase
      .from('folders')
      .select('id, name, visibility, owner, created_at')
      .order('name', { ascending: true }),
  ]);

  loading = false;
  if (resRet.error || foldRet.error) {
    loadError = resRet.error?.message || foldRet.error?.message;
    renderList();
    return;
  }
  allResources = resRet.data || [];
  allFolders = foldRet.data || [];
  renderList();
  syncFolderOptions();
}

/* ---------- 删除资料（上传者本人 / 管理员） ---------- */

function resetArmedDelete() {
  if (!armedDelete) return;
  clearTimeout(armedDelete.timer);
  const { btn } = armedDelete;
  armedDelete = null;
  if (btn && btn.isConnected) {
    btn.classList.remove('armed');
    btn.textContent = '删除';
    btn.disabled = false;
  }
}

async function deleteResource(r, btn) {
  clearDownloadError();
  btn.disabled = true;
  btn.textContent = '删除中...';
  try {
    if (r.r2_key) {
      const { error: rmErr } = await supabase.storage.from(BUCKET).remove([r.r2_key]);
      if (rmErr) throw new Error('文件删除失败：' + rmErr.message);
    }
    const { error } = await supabase.from('resources').delete().eq('id', r.id);
    if (error) throw new Error(error.message);
    await loadList();
  } catch (err) {
    showDownloadError('删除失败：' + (err.message || '请稍后重试'));
    if (btn.isConnected) {
      btn.disabled = false;
      btn.classList.remove('armed');
      btn.textContent = '删除';
    }
  }
}

async function deleteFolder(id, btn) {
  clearDownloadError();
  btn.disabled = true;
  btn.textContent = '删除中...';
  try {
    const { error } = await supabase.from('folders').delete().eq('id', id);
    if (error) throw new Error(error.message);
    if (currentFolderId === id) currentFolderId = null;
    await loadList();
  } catch (err) {
    showDownloadError('删除文件夹失败：' + (err.message || '请稍后重试'));
    if (btn.isConnected) {
      btn.disabled = false;
      btn.classList.remove('armed');
      btn.textContent = '删除';
    }
  }
}

function handleDeleteClick(btn) {
  const id = btn.dataset.id;
  const type = btn.dataset.type === 'folder' ? 'folder' : 'resource';
  if (!armedDelete || armedDelete.id !== id || armedDelete.type !== type) {
    resetArmedDelete();
    btn.classList.add('armed');
    btn.textContent = '确认删除？';
    armedDelete = { id, type, btn, timer: setTimeout(() => resetArmedDelete(), 4000) };
    return;
  }
  clearTimeout(armedDelete.timer);
  armedDelete = null;
  if (type === 'folder') {
    deleteFolder(id, btn);
  } else {
    const r = allResources.find((x) => x.id === id);
    if (r) deleteResource(r, btn);
  }
}

/* ---------- 子页面切换（下载 / 上传，支持 #upload 直达） ---------- */

function activateTab(tab) {
  const isUpload = tab === 'upload';
  tabBtns.forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  paneDownload.classList.toggle('hidden', isUpload);
  paneUpload.classList.toggle('hidden', !isUpload);
  paneUpload.classList.remove('enter');
  if (isUpload) paneUpload.classList.add('enter');
}

function applyHash() {
  activateTab(location.hash === '#upload' ? 'upload' : 'download');
}

function switchTab(tab) {
  const target = tab === 'upload' ? '#upload' : '#download';
  if (location.hash === target) activateTab(tab);
  else location.hash = target;
}

/* ---------- 上传页 ---------- */

function updateFileInfo() {
  const f = fileInput.files[0];
  if (!f) {
    uploadFile.classList.add('hidden');
    dropzone.classList.remove('has-file');
    fileNameEl.textContent = '';
    fileInfo.textContent = '未选择文件（最大 50MB）';
    return;
  }
  uploadFile.classList.remove('hidden');
  dropzone.classList.add('has-file');
  fileNameEl.textContent = f.name;
  fileInfo.textContent = `${formatSize(f.size)}${f.size > MAX_BYTES ? ' · 超过 50MB，请换小一点的文件' : ''}`;
  if (!titleInput.value.trim()) {
    titleInput.value = f.name.replace(/\.[^.]+$/, '');
  }
}

function clearSuccess() {
  successEl.classList.add('hidden');
}

function clearFile() {
  fileInput.value = '';
  updateFileInfo();
}

function updateLinkRowRemoveButtons() {
  const rows = Array.from(linkRowsEl.querySelectorAll('.link-row'));
  rows.forEach((row) => {
    const btn = row.querySelector('.link-row-remove');
    if (btn) btn.classList.toggle('hidden', rows.length <= 1);
  });
}

function addLinkRow(type = '', url = '') {
  const row = document.createElement('div');
  row.className = 'link-row';
  row.innerHTML = `
    <select class="link-type" aria-label="网盘类型">
      <option value="">选择网盘类型</option>
      ${DRIVE_TYPES.map((d) => `<option value="${escapeHtml(d.value)}">${escapeHtml(d.label)}</option>`).join('')}
    </select>
    <input type="text" class="link-url" placeholder="https://..." autocomplete="off" inputmode="url" spellcheck="false" aria-label="网盘链接">
    <button type="button" class="link-row-remove" aria-label="移除这条链接">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
  `;
  row.querySelector('.link-type').value = type || '';
  row.querySelector('.link-url').value = url || '';
  row.querySelector('.link-row-remove').addEventListener('click', () => {
    row.remove();
    updateLinkRowRemoveButtons();
  });
  linkRowsEl.appendChild(row);
  updateLinkRowRemoveButtons();
  return row;
}

function resetLinkRows() {
  linkRowsEl.innerHTML = '';
  addLinkRow();
}

async function init() {
  const ctx = await requireRole(PERMISSION.VIEW_INTERNAL);
  if (!ctx) return;
  currentRole = ctx.role;
  document.getElementById('role-tag').textContent = ROLE_LABEL[ctx.role] || ctx.role;
  currentUser = ctx.session.user;

  applyHash();
  window.addEventListener('hashchange', applyHash);
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  gotoUploadBtn.addEventListener('click', () => {
    if (currentFolderId && folderById(currentFolderId)) syncFolderOptions(currentFolderId);
    switchTab('upload');
  });

  // 搜索 + 网盘类型筛选（跨文件夹过滤所有能看到的资料）
  searchInput.addEventListener('input', () => {
    query = searchInput.value.trim();
    searchClear.classList.toggle('hidden', query === '');
    renderList();
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    query = '';
    searchClear.classList.add('hidden');
    renderList();
    searchInput.focus();
  });
  driveFilterSelect.insertAdjacentHTML('beforeend',
    DRIVE_TYPES.map((d) => `<option value="${escapeHtml(d.value)}">${escapeHtml(d.label)}</option>`).join(''));
  driveFilterSelect.addEventListener('change', () => renderList());

  // 列表交互（事件委托）
  tbody.addEventListener('click', (e) => {
    const target = e.target.closest('button, a');
    if (!target) return;
    if (target.classList.contains('res-download')) {
      e.preventDefault();
      downloadFile(target.dataset.key, target.dataset.title);
    } else if (target.classList.contains('folder-download')) {
      downloadFolder(target.dataset.id, target);
    } else if (target.classList.contains('folder-open')) {
      clearDownloadError();
      currentFolderId = target.dataset.id;
      renderList();
    } else if (target.classList.contains('res-delete')) {
      handleDeleteClick(target);
    }
  });

  crumbRoot.addEventListener('click', () => {
    clearDownloadError();
    currentFolderId = null;
    renderList();
  });
  crumbFolderDownload.addEventListener('click', () => {
    if (currentFolderId) downloadFolder(currentFolderId, crumbFolderDownload);
  });

  await loadList();
  refreshBtn.addEventListener('click', loadList);

  // 新建文件夹
  folderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    folderErrEl.classList.add('hidden');
    folderSuccessEl.classList.add('hidden');
    const name = folderNameInput.value.trim();
    if (!name) {
      folderErrEl.textContent = '请输入文件夹名称。';
      folderErrEl.classList.remove('hidden');
      folderNameInput.focus();
      return;
    }
    folderCreateBtn.disabled = true;
    folderCreateBtn.textContent = '创建中...';
    try {
      const { data, error } = await supabase
        .from('folders')
        .insert({ name, visibility: folderVisSelect.value, owner: currentUser.id })
        .select('id')
        .single();
      if (error) {
        if (error.code === '23505' || /duplicate|unique/i.test(error.message)) {
          throw new Error('已存在同名文件夹，请换一个名称。');
        }
        throw new Error(error.message || '请稍后重试');
      }
      folderNameInput.value = '';
      await loadList();
      if (data?.id) syncFolderOptions(data.id);
      folderSuccessEl.textContent = `文件夹「${name}」已创建，可在「保存到」里选择。`;
      folderSuccessEl.classList.remove('hidden');
    } catch (err) {
      folderErrEl.textContent = '创建失败：' + (err.message || '请稍后重试');
      folderErrEl.classList.remove('hidden');
    } finally {
      folderCreateBtn.disabled = false;
      folderCreateBtn.textContent = '创建文件夹';
    }
  });

  // 选择文件：点击、键盘、拖拽
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      fileInput.files = files;
      updateFileInfo();
    }
  });
  fileInput.addEventListener('change', () => {
    clearSuccess();
    updateFileInfo();
  });
  fileRemove.addEventListener('click', () => {
    clearSuccess();
    clearFile();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    clearSuccess();
    const file = fileInput.files[0];
    if (!file) {
      errEl.textContent = '请先选择文件。';
      errEl.classList.remove('hidden');
      return;
    }
    if (file.size > MAX_BYTES) {
      errEl.textContent = '文件超过 50MB，请换小一点的文件。';
      errEl.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '上传中...';
    try {
      // 1) 文件本体存进 Supabase Storage 私有桶。
      //    Storage 的路径只允许英文字符（中文会报 Invalid key），所以路径用 ASCII 清洗后的名字，
      //    原始文件名另存到 resources.file_name 用于页面显示。
      const safe = file.name.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').replace(/[^\w.\-]+/g, '_').slice(-120) || 'file';
      const path = `uploads/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safe}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (upErr) throw new Error('上传失败：' + upErr.message);

      // 2) 元数据写进 resources 表（RLS 校验 owner 是自己）。
      const { error } = await supabase.from('resources').insert({
        title: titleInput.value.trim(),
        r2_key: path,
        file_name: file.name,
        size_bytes: file.size,
        visibility: visSelect.value,
        folder_id: folderSelect.value || null,
        owner: currentUser.id,
      });
      if (error) throw new Error('登记失败：' + error.message);

      form.reset();
      clearFile();
      successEl.textContent = '上传成功，已加入资料库，可在「下载资料」页查看。';
      successEl.classList.remove('hidden');
      await loadList();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '上传资料';
    }
  });

  // 添加外链资料（可多条网盘链接）
  resetLinkRows();
  linkAddRowBtn.addEventListener('click', () => {
    const row = addLinkRow();
    row.querySelector('.link-type').focus();
  });

  linkForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    linkErrEl.classList.add('hidden');
    linkSuccessEl.classList.add('hidden');
    const title = linkTitle.value.trim();
    if (!title) {
      linkErrEl.textContent = '请填写标题。';
      linkErrEl.classList.remove('hidden');
      linkTitle.focus();
      return;
    }

    const rows = Array.from(linkRowsEl.querySelectorAll('.link-row'));
    const links = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const typeSelect = row.querySelector('.link-type');
      const urlInput = row.querySelector('.link-url');
      const type = typeSelect.value;
      let url = urlInput.value.trim();
      if (!type && !url) continue;
      if (!type) {
        linkErrEl.textContent = `第 ${i + 1} 条链接请选择网盘类型。`;
        linkErrEl.classList.remove('hidden');
        typeSelect.focus();
        return;
      }
      if (!url) {
        linkErrEl.textContent = `第 ${i + 1} 条链接请填写网址。`;
        linkErrEl.classList.remove('hidden');
        urlInput.focus();
        return;
      }
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      let valid = false;
      try {
        const parsed = new URL(url);
        valid = parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        valid = false;
      }
      if (!valid) {
        linkErrEl.textContent = `第 ${i + 1} 条链接格式不正确，请填写 http:// 或 https:// 开头的网址。`;
        linkErrEl.classList.remove('hidden');
        urlInput.focus();
        return;
      }
      links.push({ type, url });
    }
    if (links.length === 0) {
      linkErrEl.textContent = '请至少填写一个网盘链接。';
      linkErrEl.classList.remove('hidden');
      const firstUrl = linkRowsEl.querySelector('.link-url');
      if (firstUrl) firstUrl.focus();
      return;
    }

    linkSubmit.disabled = true;
    linkSubmit.textContent = '添加中...';
    try {
      const { error } = await supabase.from('resources').insert({
        title,
        links,
        size_bytes: 0,
        visibility: linkVis.value,
        folder_id: linkFolder.value || null,
        owner: currentUser.id,
      });
      if (error) throw new Error(error.message);
      linkForm.reset();
      resetLinkRows();
      linkSuccessEl.textContent = '外链资料已添加，可在「下载资料」页查看。';
      linkSuccessEl.classList.remove('hidden');
      await loadList();
    } catch (err) {
      linkErrEl.textContent = '添加失败：' + (err.message || '请稍后重试');
      linkErrEl.classList.remove('hidden');
    } finally {
      linkSubmit.disabled = false;
      linkSubmit.textContent = '添加外链资料';
    }
  });
}

init();
