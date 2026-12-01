import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory fallback for signing admin session tokens (never persisted to disk)
const SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

interface ClaimedHash {
  salt: string;
  hash: string;
}

// In-memory first-run admin credential if ADMIN_PASSCODE env var is not yet configured
let claimedAdminCredential: ClaimedHash | null = null;
let lastNotifiedGithubId: string | null = null;

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getOneSignalConfig(): { appId: string; restApiKey: string } {
  return {
    appId: (process.env.ONESIGNAL_APP_ID || '').trim(),
    restApiKey: (process.env.ONESIGNAL_REST_API_KEY || '').trim(),
  };
}

function getSupabaseServerConfig(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} {
  return {
    url: (process.env.VITE_SUPABASE_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/$/, ''),
    anonKey: (process.env.VITE_SUPABASE_ANON_KEY || '').trim().replace(/^["']|["']$/g, ''),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^["']|["']$/g, ''),
  };
}

// Runtime fallbacks so Admin Blue Tick & APK link work immediately even before SUPABASE_SERVICE_ROLE_KEY is added
let runtimeApkUrl: string | null = null;
const verifiedOverrides = new Map<string, boolean>();

function constantTimeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!verifyAdminToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Yönetici oturumu geçersiz veya süresi dolmuş.' });
    return;
  }
  next();
}

function sanitizeHttpUrl(rawUrl: unknown, fallbackOrigin?: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const resolved =
      trimmed.startsWith('/') && fallbackOrigin
        ? new URL(trimmed, fallbackOrigin)
        : new URL(trimmed);

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function getAppBaseUrl(req: Request): string {
  const configured = sanitizeHttpUrl(process.env.APP_URL);
  if (configured && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0] || req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0] || req.get('host');
  if (host) {
    return `${proto}://${host}`;
  }
  return `http://localhost:${PORT}`;
}

interface OneSignalSendParams {
  title: string;
  message: string;
  url?: string | null;
  bigPicture?: string | null;
  externalUserIds?: string[];
}

async function sendOneSignalNotification(params: OneSignalSendParams): Promise<{
  ok: boolean;
  status: number;
  data?: { id?: string; recipients?: number; errors?: unknown };
  error?: string;
}> {
  const { appId, restApiKey } = getOneSignalConfig();
  if (!appId || !restApiKey) {
    return {
      ok: false,
      status: 503,
      error:
        'ONESIGNAL_APP_ID veya ONESIGNAL_REST_API_KEY sunucu ortam değişkenleri tanımlı değil.',
    };
  }

  const body: Record<string, unknown> = {
    app_id: appId,
    headings: { en: params.title, tr: params.title },
    contents: { en: params.message, tr: params.message },
  };

  if (params.externalUserIds && params.externalUserIds.length > 0) {
    body.include_aliases = { external_id: params.externalUserIds };
    body.target_channel = 'push';
  } else {
    body.included_segments = ['Total Subscriptions'];
  }

  if (params.url) {
    body.url = params.url;
  }
  if (params.bigPicture) {
    body.big_picture = params.bigPicture;
    body.chrome_web_image = params.bigPicture;
  }

  try {
    const response = await fetch('https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: {
        Authorization: `Key ${restApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const json = (await response.json().catch(() => ({}))) as {
      id?: string;
      recipients?: number;
      errors?: unknown;
    };

    if (!response.ok) {
      const errDetail = Array.isArray(json.errors)
        ? json.errors.join(', ')
        : typeof json.errors === 'object' && json.errors !== null
        ? JSON.stringify(json.errors)
        : `OneSignal API hatası (${response.status})`;
      return { ok: false, status: response.status, error: errDetail, data: json };
    }

    return { ok: true, status: 200, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'OneSignal sunucusuna ulaşılamadı.',
    };
  }
}

function validateGithubRepo(repo: unknown): string | null {
  if (typeof repo !== 'string') return null;
  const trimmed = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/$/, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

interface GithubUpdateInfo {
  repo: string;
  id: string;
  kind: 'release' | 'commit';
  versionTag: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  author: string;
}

async function fetchLatestGithubUpdate(repo: string): Promise<GithubUpdateInfo> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Bivideo-Release-Watcher',
  };
  const ghToken = (process.env.GITHUB_TOKEN || '').trim();
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`;
  }

  // 1. Önce en güncel Release kontrolü
  const relRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers,
  });

  if (relRes.ok) {
    const rel = (await relRes.json()) as {
      id: number;
      tag_name: string;
      name: string | null;
      body: string | null;
      html_url: string;
      published_at: string;
      author?: { login?: string };
    };
    return {
      repo,
      id: `release-${rel.id}-${rel.tag_name}`,
      kind: 'release',
      versionTag: rel.tag_name,
      title: rel.name || `Sürüm ${rel.tag_name}`,
      summary: (rel.body || 'Yeni sürüm yayınlandı.').slice(0, 220),
      url: rel.html_url,
      publishedAt: rel.published_at,
      author: rel.author?.login || repo.split('/')[0],
    };
  }

  // 2. Release yoksa son commit kontrolü
  const commitRes = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=1`, {
    headers,
  });

  if (!commitRes.ok) {
    throw new Error(`GitHub deposu okunamadı (${commitRes.status}).`);
  }

  const commits = (await commitRes.json()) as Array<{
    sha: string;
    html_url: string;
    commit: {
      message: string;
      author?: { name?: string; date?: string };
    };
  }>;

  const latest = commits[0];
  if (!latest) {
    throw new Error('Depoda henüz commit veya sürüm bulunamadı.');
  }

  const shortSha = latest.sha.slice(0, 7);
  const firstLine = latest.commit.message.split('\n')[0] || 'Yeni güncelleme';

  return {
    repo,
    id: `commit-${latest.sha}`,
    kind: 'commit',
    versionTag: shortSha,
    title: firstLine.slice(0, 90),
    summary: latest.commit.message.slice(0, 220),
    url: latest.html_url,
    publishedAt: latest.commit.author?.date || new Date().toISOString(),
    author: latest.commit.author?.name || repo.split('/')[0],
  };
}

async function verifySupabaseJwt(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  const supaUrl = (process.env.VITE_SUPABASE_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/$/, '');
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!supaUrl || !anonKey || !jwt) return null;

  try {
    const r = await fetch(`${supaUrl}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${jwt}`,
        apikey: anonKey,
      },
    });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string };
    return u.id || null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  // --------------------------------------------------------------------------
  // YÖNETİCİ DURUM, İLK KURULUM, GİRİŞ & ŞİFRE DEĞİŞTİRME ROTALARI
  // --------------------------------------------------------------------------
  app.get('/api/admin/status', (req, res) => {
    const envPass = getEnvPasscode();
    const { appId, restApiKey } = getOneSignalConfig();
    const { serviceRoleKey } = getSupabaseServerConfig();
    const envApk = sanitizeHttpUrl(process.env.APK_DOWNLOAD_URL) || '';
    res.json({
      envConfigured: Boolean(envPass),
      claimed: Boolean(envPass || claimedAdminCredential),
      authenticated: verifyAdminToken(req.headers.authorization),
      oneSignalConfigured: Boolean(appId && restApiKey),
      serviceRoleConfigured: Boolean(serviceRoleKey),
      githubRepo: (process.env.GITHUB_REPO || '').trim(),
      apkDownloadUrl: runtimeApkUrl !== null ? runtimeApkUrl : envApk,
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    if (getEnvPasscode()) {
      res.status(409).json({
        error: 'Yönetici şifresi ortam değişkeni (ADMIN_PASSCODE) üzerinden zaten tanımlı.',
      });
      return;
    }
    if (claimedAdminCredential) {
      res.status(409).json({ error: 'Yönetici şifresi daha önce belirlenmiş.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Yönetici şifresi en az 6 karakter olmalıdır.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
    claimedAdminCredential = { salt, hash: derived };

    res.json({ token: signAdminToken() });
  });

  app.post('/api/admin/login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Lütfen yönetici şifresini girin.' });
      return;
    }

    const envPass = getEnvPasscode();
    if (envPass) {
      if (!constantTimeCompareStrings(passcode, envPass)) {
        res.status(401).json({ error: 'Yönetici şifresi hatalı.' });
        return;
      }
      res.json({ token: signAdminToken() });
      return;
    }

    if (!claimedAdminCredential) {
      res.status(400).json({ error: 'Henüz yönetici şifresi oluşturulmamış.' });
      return;
    }

    const candidate = crypto.scryptSync(passcode, claimedAdminCredential.salt, 64);
    const stored = Buffer.from(claimedAdminCredential.hash, 'hex');
    if (candidate.length !== stored.length || !crypto.timingSafeEqual(candidate, stored)) {
      res.status(401).json({ error: 'Yönetici şifresi hatalı.' });
      return;
    }

    res.json({ token: signAdminToken() });
  });

  app.post('/api/admin/change-passcode', requireAdmin, (req, res) => {
    if (getEnvPasscode()) {
      res.status(409).json({
        error: 'ADMIN_PASSCODE ortam değişkeni aktifken şifre yalnızca sunucu Secrets panelinden güncellenir.',
      });
      return;
    }
    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
    if (newPasscode.length < 6) {
      res.status(400).json({ error: 'Yeni yönetici şifresi en az 6 karakter olmalıdır.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(newPasscode, salt, 64).toString('hex');
    claimedAdminCredential = { salt, hash: derived };
    res.json({ ok: true, token: signAdminToken() });
  });

  // --------------------------------------------------------------------------
  // GENEL UYGULAMA AYARLARI (APK İndirme Linki & Mavi Tik Senkronizasyonu)
  // --------------------------------------------------------------------------
  app.get('/api/app-config', async (_req, res) => {
    const { url, anonKey, serviceRoleKey } = getSupabaseServerConfig();
    const envApk = sanitizeHttpUrl(process.env.APK_DOWNLOAD_URL) || '';
    let dbApk = '';
    const mergedVerified: Record<string, boolean> = {};

    if (url && (serviceRoleKey || anonKey)) {
      const apiKey = serviceRoleKey || anonKey;
      try {
        const [settingsRes, verifiedRes] = await Promise.all([
          fetch(`${url}/rest/v1/app_settings?key=eq.apk_download_url&select=value`, {
            headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}` },
          }),
          fetch(`${url}/rest/v1/profiles?is_verified=eq.true&select=id`, {
            headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}` },
          }),
        ]);

        if (settingsRes.ok) {
          const rows = (await settingsRes.json().catch(() => [])) as Array<{ value?: string }>;
          const safeDbUrl = sanitizeHttpUrl(rows[0]?.value);
          if (safeDbUrl) dbApk = safeDbUrl;
        }
        if (verifiedRes.ok) {
          const profs = (await verifiedRes.json().catch(() => [])) as Array<{ id: string }>;
          for (const p of profs) {
            if (p.id) mergedVerified[p.id] = true;
          }
        }
      } catch {
        // DB fallback to runtime values
      }
    }

    for (const [uid, val] of verifiedOverrides.entries()) {
      mergedVerified[uid] = val;
    }

    const apkDownloadUrl =
      runtimeApkUrl !== null ? runtimeApkUrl : dbApk || envApk;

    res.json({
      apkDownloadUrl,
      verifiedOverrides: mergedVerified,
    });
  });

  app.post('/api/admin/apk-link', requireAdmin, async (req, res) => {
    const rawUrl = typeof req.body?.apkUrl === 'string' ? req.body.apkUrl.trim() : '';
    let finalUrl = '';
    if (rawUrl) {
      const safe = sanitizeHttpUrl(rawUrl);
      if (!safe) {
        res.status(400).json({ error: 'Geçerli bir http:// veya https:// APK indirme bağlantısı girin.' });
        return;
      }
      finalUrl = safe;
    }

    runtimeApkUrl = finalUrl;
    let persistedToDb = false;

    const { url, serviceRoleKey } = getSupabaseServerConfig();
    if (url && serviceRoleKey) {
      try {
        const upsertRes = await fetch(`${url}/rest/v1/app_settings?on_conflict=key`, {
          method: 'POST',
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: 'apk_download_url',
            value: finalUrl,
            updated_at: new Date().toISOString(),
          }),
        });
        persistedToDb = upsertRes.ok;
      } catch {
        persistedToDb = false;
      }
    }

    res.json({
      ok: true,
      apkDownloadUrl: finalUrl,
      persistedToDb,
    });
  });

  // --------------------------------------------------------------------------
  // YÖNETİCİ KULLANICI ARAMA & MAVİ TİK (ONAYLI HESAP) YÖNETİMİ
  // --------------------------------------------------------------------------
  app.get('/api/admin/users', requireAdmin, async (req, res) => {
    const { url, anonKey, serviceRoleKey } = getSupabaseServerConfig();
    if (!url || (!serviceRoleKey && !anonKey)) {
      res.status(503).json({ error: 'Supabase bağlantısı yapılandırılmamış.' });
      return;
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^@/, '') : '';
    const cleaned = rawQ.replace(/[,()%*\\]/g, '');
    const apiKey = serviceRoleKey || anonKey;

    const baseSelect =
      'select=id,username,full_name,avatar_url,followers_count,is_verified&order=followers_count.desc&limit=30';
    const filterPart = cleaned
      ? `&or=(username.ilike.*${encodeURIComponent(cleaned)}*,full_name.ilike.*${encodeURIComponent(cleaned)}*)`
      : '';

    try {
      const r = await fetch(`${url}/rest/v1/profiles?${baseSelect}${filterPart}`, {
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
        },
      });

      if (!r.ok) {
        // Eğer SQL şemasında is_verified sütunu henüz yoksa fallback sorgu dene
        const fallbackRes = await fetch(
          `${url}/rest/v1/profiles?select=id,username,full_name,avatar_url,followers_count&order=followers_count.desc&limit=30${filterPart}`,
          {
            headers: {
              apikey: apiKey,
              Authorization: `Bearer ${apiKey}`,
            },
          }
        );
        if (!fallbackRes.ok) {
          res.status(502).json({ error: 'Kullanıcı listesi Supabase üzerinden alınamadı.' });
          return;
        }
        const fallbackRows = (await fallbackRes.json()) as Array<{
          id: string;
          username: string;
          full_name: string;
          avatar_url: string | null;
          followers_count: number;
        }>;
        res.json({
          users: fallbackRows.map((u) => ({
            ...u,
            is_verified: verifiedOverrides.get(u.id) ?? false,
          })),
          serviceRoleConfigured: Boolean(serviceRoleKey),
        });
        return;
      }

      const rows = (await r.json()) as Array<{
        id: string;
        username: string;
        full_name: string;
        avatar_url: string | null;
        followers_count: number;
        is_verified?: boolean;
      }>;

      res.json({
        users: rows.map((u) => ({
          ...u,
          is_verified: verifiedOverrides.has(u.id)
            ? Boolean(verifiedOverrides.get(u.id))
            : Boolean(u.is_verified),
        })),
        serviceRoleConfigured: Boolean(serviceRoleKey),
      });
    } catch {
      res.status(502).json({ error: 'Kullanıcılar sorgulanırken bağlantı hatası oluştu.' });
    }
  });

  app.post('/api/admin/verify-user', requireAdmin, async (req, res) => {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const verified = Boolean(req.body?.verified);

    if (!userId || !/^[0-9a-f-]{10,}$/i.test(userId)) {
      res.status(400).json({ error: 'Geçersiz kullanıcı kimliği.' });
      return;
    }

    verifiedOverrides.set(userId, verified);
    let persistedToDb = false;

    const { url, serviceRoleKey } = getSupabaseServerConfig();
    if (url && serviceRoleKey) {
      try {
        const patchRes = await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ is_verified: verified }),
        });
        persistedToDb = patchRes.ok;
      } catch {
        persistedToDb = false;
      }
    }

    res.json({
      ok: true,
      userId,
      is_verified: verified,
      persistedToDb,
    });
  });

  // --------------------------------------------------------------------------
  // ONESIGNAL TOPLU BİLDİRİM GÖNDERME ENDPOINT'İ (/api/send-notification)
  // --------------------------------------------------------------------------
  app.post('/api/send-notification', requireAdmin, async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const rawBigPicture =
      typeof req.body?.bigPicture === 'string' ? req.body.bigPicture.trim() : '';

    if (!title || title.length > 120) {
      res.status(400).json({ error: 'Bildirim başlığı zorunludur (en fazla 120 karakter).' });
      return;
    }
    if (!message || message.length > 500) {
      res.status(400).json({ error: 'Bildirim mesajı zorunludur (en fazla 500 karakter).' });
      return;
    }

    const baseUrl = getAppBaseUrl(req);
    let targetUrl = baseUrl;
    if (rawUrl) {
      const safe = sanitizeHttpUrl(rawUrl, baseUrl);
      if (!safe) {
        res.status(400).json({ error: 'Geçersiz yönlendirme URL adresi.' });
        return;
      }
      targetUrl = safe;
    }

    let safeBigPicture: string | null = null;
    if (rawBigPicture) {
      safeBigPicture = sanitizeHttpUrl(rawBigPicture);
      if (!safeBigPicture) {
        res.status(400).json({ error: 'Görsel URL yalnızca http:// veya https:// olabilir.' });
        return;
      }
    }

    const result = await sendOneSignalNotification({
      title,
      message,
      url: targetUrl,
      bigPicture: safeBigPicture,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      ok: true,
      id: result.data?.id || null,
      recipients: result.data?.recipients ?? null,
    });
  });

  // --------------------------------------------------------------------------
  // HEDEF KULLANICI BİLDİRİMİ (Mesaj, Arama, Takip, Takip İsteği)
  // --------------------------------------------------------------------------
  app.post('/api/push-event', async (req, res) => {
    const callerId = await verifySupabaseJwt(req.headers.authorization);
    if (!callerId) {
      res.status(401).json({ error: 'Kimlik doğrulaması gerekli.' });
      return;
    }

    const targetIdsRaw = Array.isArray(req.body?.targetUserIds) ? req.body.targetUserIds : [];
    const targetUserIds = targetIdsRaw
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0 && id !== callerId)
      .slice(0, 50);

    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const message =
      typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 260) : '';

    if (targetUserIds.length === 0 || !title || !message) {
      res.json({ ok: true, skipped: true });
      return;
    }

    const { appId, restApiKey } = getOneSignalConfig();
    if (!appId || !restApiKey) {
      res.json({ ok: true, skipped: true });
      return;
    }

    const baseUrl = getAppBaseUrl(req);
    const result = await sendOneSignalNotification({
      title,
      message,
      url: baseUrl,
      externalUserIds: targetUserIds,
    });

    res.json({ ok: result.ok, recipients: result.data?.recipients ?? 0 });
  });

  // --------------------------------------------------------------------------
  // GITHUB YENİ SÜRÜM / DEĞİŞİKLİK KONTROLÜ & OTOMATİK BİLDİRİM
  // --------------------------------------------------------------------------
  app.get('/api/github/latest-update', async (req, res) => {
    const isAdmin = verifyAdminToken(req.headers.authorization);
    const requestedRepo = isAdmin ? req.query.repo : undefined;
    const repo =
      validateGithubRepo(requestedRepo) || validateGithubRepo(process.env.GITHUB_REPO);

    if (!repo) {
      res.json({ configured: false, update: null });
      return;
    }

    try {
      const update = await fetchLatestGithubUpdate(repo);
      res.json({
        configured: true,
        update,
        lastNotifiedId: isAdmin ? lastNotifiedGithubId : undefined,
        hasUnnotifiedChange: lastNotifiedGithubId !== update.id,
      });
    } catch (err) {
      res.status(502).json({
        configured: true,
        error: err instanceof Error ? err.message : 'GitHub kontrol edilemedi.',
      });
    }
  });

  app.post('/api/github/notify-update', requireAdmin, async (req, res) => {
    const repo =
      validateGithubRepo(req.body?.repo) || validateGithubRepo(process.env.GITHUB_REPO);
    if (!repo) {
      res.status(400).json({ error: 'Geçerli bir GitHub deposu belirtin (örn. kullanici/repo).' });
      return;
    }

    try {
      const update = await fetchLatestGithubUpdate(repo);
      const customTitle =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 120)
          : `🚀 Yeni Sürüm Yayında (${update.versionTag})`;
      const customMessage =
        typeof req.body?.message === 'string' && req.body.message.trim()
          ? req.body.message.trim().slice(0, 500)
          : `${update.title} — Güncellemeyi görmek için dokun!`;

      const result = await sendOneSignalNotification({
        title: customTitle,
        message: customMessage,
        url: getAppBaseUrl(req),
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      lastNotifiedGithubId = update.id;
      res.json({
        ok: true,
        update,
        recipients: result.data?.recipients ?? null,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Sürüm bildirimi gönderilemedi.',
      });
    }
  });

  // GitHub Webhook (Depoda yeni release veya push olduğunda otomatik OneSignal bildirimi)
  app.post('/api/webhooks/github', async (req: RawBodyRequest, res) => {
    const webhookSecret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      res.status(503).json({
        error: 'GITHUB_WEBHOOK_SECRET ortam değişkeni tanımlı olmadığı için webhook kapalı.',
      });
      return;
    }

    const sigHeader = req.headers['x-hub-signature-256'];
    if (typeof sigHeader !== 'string' || !sigHeader.startsWith('sha256=') || !req.rawBody) {
      res.status(401).json({ error: 'Geçersiz GitHub webhook imzası.' });
      return;
    }

    const expected =
      'sha256=' +
      crypto.createHmac('sha256', webhookSecret).update(req.rawBody).digest('hex');

    const sigBuf = Buffer.from(sigHeader);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'GitHub webhook imza doğrulaması başarısız.' });
      return;
    }

    const event = req.headers['x-github-event'];
    const baseUrl = getAppBaseUrl(req);

    if (event === 'release' && req.body?.action === 'published' && req.body?.release) {
      const tag = String(req.body.release.tag_name || 'Yeni');
      const name = String(req.body.release.name || `Sürüm ${tag}`);
      lastNotifiedGithubId = `release-${req.body.release.id}-${tag}`;

      const result = await sendOneSignalNotification({
        title: `🚀 Bivideo ${tag} Yayında!`,
        message: `${name} — Yeni özellikler ve iyileştirmeler için hemen göz at.`,
        url: baseUrl,
      });
      res.json({ ok: result.ok, event: 'release' });
      return;
    }

    if (event === 'push' && req.body?.head_commit) {
      const sha = String(req.body.head_commit.id || '').slice(0, 7);
      const commitMsg = String(req.body.head_commit.message || 'Yeni güncelleme').split('\n')[0];
      lastNotifiedGithubId = `commit-${req.body.head_commit.id}`;

      const result = await sendOneSignalNotification({
        title: `✨ Bivideo Güncellendi (${sha})`,
        message: commitMsg.slice(0, 240),
        url: baseUrl,
      });
      res.json({ ok: result.ok, event: 'push' });
      return;
    }

    res.json({ ok: true, ignored: true });
  });

  // --------------------------------------------------------------------------
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC DOSYALARI
  // --------------------------------------------------------------------------
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build bulunamadı. Önce npm run build çalıştırın.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bivideo sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  });
}

startServer();
