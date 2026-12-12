// SIC Web API Worker —— GitHub Release 附件版
// 职责：校验 Supabase JWT、在 Worker 侧独立复验 profiles 权限、代理 GitHub 仓库附件上传下载。
// 设计：文件本体存 GitHub 私有仓库 sic-web-files 的 Release 附件；令牌只在 Worker 用，绝不进前端。
//   上传：Worker 收文件 → 带 PAT 转传 GitHub uploads API → 返回 asset 标识（gh:<id>）。
//   下载：Worker 带 PAT 向 GitHub 换取短时效签名直链 → 302 跳过去（文件流不经过 Worker）。
// 前端隐藏与 RLS 都不算最终防线，权限在这里独立复验。

const enc = (s) => new TextEncoder().encode(s);
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });

// ---------- CORS ----------
function cors(extra = {}) {
  return {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    ...extra,
  };
}

function originHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.SITE_URL || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!allowed.length) return { 'Access-Control-Allow-Origin': origin || '*', Vary: 'Origin' };
  if (allowed.includes(origin)) return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  return { 'Access-Control-Allow-Origin': allowed[0] };
}

// ---------- 验身份：把 JWT 交给 Supabase 自己验，兼容任何签名方式（HS256/ECC 等） ----------
function bearer(request) {
  const h = request.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

// 调 Supabase Auth 的 /auth/v1/user：令牌有效返回用户 id，无效返回非 2xx。
async function verifyWithSupabase(env, token) {
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!r.ok) return null;
  const user = await r.json();
  return user && user.id ? user.id : null;
}

// ---------- 从 profiles 独立复验身份（service_role 绕过 RLS，自己判定） ----------
async function fetchProfile(env, userId) {
  const url = `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,role,is_member&limit=1`;
  const r = await fetch(url, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  if (!r.ok) return null;
  const rows = await r.json();
  return rows[0] || null;
}

// 返回 { userId, profile } 或 null。requireMember=true 时必须是有效成员。
async function authenticate(request, env, requireMember = true) {
  const token = bearer(request);
  if (!token) return null;
  const userId = await verifyWithSupabase(env, token);
  if (!userId) return null;
  const profile = await fetchProfile(env, userId);
  if (!profile) return null;
  if (requireMember && profile.is_member !== true) return null;
  return { userId, profile };
}

// ---------- 元数据查询（service_role 读，Worker 自己按 visibility 过滤） ----------
async function fetchResources(env, { visibility, key } = {}) {
  let url = `${env.SUPABASE_URL}/rest/v1/resources?select=id,title,r2_key,size_bytes,visibility,created_at&order=created_at.desc&limit=200`;
  if (visibility) url += `&visibility=eq.${encodeURIComponent(visibility)}`;
  if (key) url += `&r2_key=eq.${encodeURIComponent(key)}`;
  const r = await fetch(url, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  if (!r.ok) return null;
  return r.json();
}

// ---------- GitHub 辅助 ----------
function repoParts(env) {
  const full = (env.GITHUB_REPO || 'ChanZuiYu666/sic-web-files').trim();
  const [owner, repo] = full.split('/');
  if (!owner || !repo) throw new Error('GITHUB_REPO 格式应为 owner/repo');
  return { owner, repo };
}

function ghHeaders(env, extra = {}) {
  return {
    'User-Agent': 'sic-web-worker',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
    ...extra,
  };
}

// 找到（或首次创建）专门挂资料的 Release，所有附件都放它下面。
async function ensureRelease(env) {
  const { owner, repo } = repoParts(env);
  const tag = env.GITHUB_RELEASE_TAG || 'sic-web-files';
  const base = `https://api.github.com/repos/${owner}/${repo}`;

  let r = await fetch(`${base}/releases/tags/${encodeURIComponent(tag)}`, { headers: ghHeaders(env) });
  if (r.ok) return (await r.json()).id;
  if (r.status !== 404) throw new Error(`查询 Release 失败：${r.status}`);

  r = await fetch(`${base}/releases`, {
    method: 'POST',
    headers: ghHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      tag_name: tag,
      name: 'SIC Web 资料库',
      body: '由 Worker 自动托管的项目文件附件，请勿手动删除。',
      draft: false,
      prerelease: false,
    }),
  });
  if (!r.ok) throw new Error(`创建 Release 失败：${r.status}`);
  return (await r.json()).id;
}

// ---------- 接口 ----------
async function handleUpload(request, env, url) {
  const auth = await authenticate(request, env, true);
  if (!auth) return json({ error: '需要成员权限' }, 403, cors());
  if (!env.GITHUB_TOKEN) return json({ error: '未配置 GitHub 令牌' }, 500, cors());

  const filename = (url.searchParams.get('filename') || 'file').trim();
  const safe = filename.replace(/[^\w.\-\u4e00-\u9fa5]+/g, '_').slice(-120) || 'file';
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) return json({ error: '文件为空' }, 400, cors());
  if (bytes.byteLength > 25 * 1024 * 1024) return json({ error: '单文件上限 25MB' }, 413, cors());

  try {
    const releaseId = await ensureRelease(env);
    const { owner, repo } = repoParts(env);
    const assetName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safe}`;
    const up = await fetch(
      `https://uploads.github.com/repos/${owner}/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(assetName)}`,
      {
        method: 'POST',
        headers: ghHeaders(env, { 'Content-Type': 'application/octet-stream' }),
        body: bytes,
      }
    );
    if (!up.ok) {
      console.error('asset upload failed:', up.status, await up.text());
      return json({ error: `上传失败（GitHub ${up.status}）` }, 502, cors());
    }
    const asset = await up.json();
    // r2_key 字段沿用旧列名存 asset 标识，避免改数据库；格式 gh:<asset_id>。
    return json({ key: `gh:${asset.id}`, name: asset.name, size: asset.size }, 200, cors());
  } catch (e) {
    console.error('upload error:', e.message);
    return json({ error: `上传出错：${e.message}` }, 500, cors());
  }
}

async function handleDownload(request, env, url) {
  const key = url.searchParams.get('key') || '';
  const m = /^gh:(\d+)$/.exec(key);
  if (!m) return json({ error: 'key 格式无效' }, 400, cors());

  const rows = await fetchResources(env, { key });
  const meta = rows && rows[0];
  if (!meta) return json({ error: '资源不存在' }, 404, cors());

  // 公开资源匿名可下；内部资源必须验 JWT + 成员身份。
  const token = bearer(request);
  if (meta.visibility === 'internal') {
    const auth = token ? await authenticate(request, env, false) : null;
    if (!auth) return json({ error: '需要登录且为成员' }, 403, cors());
  }
  if (!env.GITHUB_TOKEN) return json({ error: '未配置 GitHub 令牌' }, 500, cors());

  try {
    const { owner, repo } = repoParts(env);
    // 带令牌请求 asset，GitHub 返回 302 到约 1 分钟有效的签名直链。
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/assets/${m[1]}`, {
      headers: ghHeaders(env, { Accept: 'application/octet-stream' }),
      redirect: 'manual',
    });
    const location = r.headers.get('Location');
    if ((r.status === 302 || r.status === 307) && location) {
      return new Response(null, { status: 302, headers: cors({ Location: location, 'Cache-Control': 'no-store' }) });
    }
    if (r.ok) {
      // 某些情况下 GitHub 直接给文件流，原样转发。
      return new Response(r.body, { headers: cors({ 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' }) });
    }
    console.error('asset resolve failed:', r.status);
    return json({ error: `文件不可用（GitHub ${r.status}）` }, 502, cors());
  } catch (e) {
    console.error('download error:', e.message);
    return json({ error: `下载出错：${e.message}` }, 500, cors());
  }
}

async function handleRepos(request, env, url) {
  const repo = url.searchParams.get('repo');
  const path = (url.searchParams.get('path') || '').replace(/^\/+/, '');
  if (!repo || !/^[\w.\-]+\/[\w.\-]+$/.test(repo) || path.includes('..')) {
    return json({ error: 'repo/path 参数无效' }, 400, cors());
  }
  const allowed = (env.ALLOWED_REPOS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes(repo)) return json({ error: '仓库不在白名单' }, 403, cors());

  let upstream;
  try {
    upstream = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, { headers: ghHeaders(env) });
  } catch {
    return json({ error: '上游不可达' }, 502, cors());
  }
  if (upstream.status === 403 || upstream.status === 429) {
    return json({ error: '上游限流，请稍后' }, 429, cors({ 'Retry-After': upstream.headers.get('Retry-After') || '60' }));
  }
  if (!upstream.ok) return json({ error: '上游错误' }, 502, cors());
  return json(await upstream.json(), 200, cors({ 'Cache-Control': 'public, max-age=300' }));
}

async function handleResources(request, env, url) {
  const auth = await authenticate(request, env, false);
  const visibility = url.searchParams.get('visibility');
  if (visibility && !['public', 'internal'].includes(visibility)) {
    return json({ error: 'visibility 无效' }, 400, cors());
  }
  if (visibility === 'internal' && !auth) return json({ error: '需要成员权限' }, 403, cors());

  const rows = await fetchResources(env, { visibility: visibility || undefined });
  if (!rows) return json({ error: '元数据服务不可用' }, 500, cors());
  const result = auth ? rows : rows.filter((r) => r.visibility === 'public');
  return json(result, 200, cors({ 'Cache-Control': 'public, max-age=60' }));
}

// ---------- 路由 ----------
export default {
  async fetch(request, env) {
    const h = originHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(h) });

    const url = new URL(request.url);
    let res;
    try {
      if (url.pathname === '/api/download' && request.method === 'GET') res = await handleDownload(request, env, url);
      else if (url.pathname === '/api/upload' && request.method === 'POST') res = await handleUpload(request, env, url);
      else if (url.pathname === '/api/repos' && request.method === 'GET') res = await handleRepos(request, env, url);
      else if (url.pathname === '/api/resources' && request.method === 'GET') res = await handleResources(request, env, url);
      else res = json({ error: 'Not found' }, 404, cors());
    } catch (e) {
      console.error('unhandled:', e);
      res = json({ error: '服务内部错误' }, 500, cors());
    }
    for (const [k, v] of Object.entries(h)) res.headers.set(k, v);
    return res;
  },
};
