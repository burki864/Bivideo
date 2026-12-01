import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  Film,
  Heart,
  Loader2,
  MessageCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { useAppConfig } from '../../hooks/useAppConfig';
import { normalizeUsername, useUsernameCheck } from '../../hooks/useUsernameCheck';
import { translateAuthErrorTr } from '../../utils/formatters';
import { SupabaseSetupModal } from '../setup/SupabaseSetupModal';

function formatDummyEmail(username: string): string {
  const clean = normalizeUsername(username);
  return `${clean}@app.local`;
}

export function AuthView() {
  const { apkDownloadUrl } = useAppConfig();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [usernameInput, setUsernameInput] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);

  const usernameCheck = useUsernameCheck(mode === 'register' ? usernameInput : '');

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg('Supabase ortam değişkenleri henüz yapılandırılmamış.');
      return;
    }

    const cleanUsername = normalizeUsername(usernameInput);
    if (!cleanUsername) {
      setErrorMsg('Lütfen kullanıcı adınızı girin.');
      return;
    }

    if (mode === 'register') {
      if (usernameCheck.status === 'taken') {
        setErrorMsg('Bu kullanıcı adı alınmış. Lütfen farklı bir kullanıcı adı seçin.');
        return;
      }
      if (usernameCheck.status !== 'available') {
        setErrorMsg(
          usernameCheck.message || 'Devam etmek için geçerli ve uygun bir kullanıcı adı girin.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const dummyEmail = formatDummyEmail(cleanUsername);

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: dummyEmail,
          password,
        });
        if (error) {
          const msg = error.message.toLowerCase();
          if (msg.includes('invalid login credentials')) {
            setErrorMsg('Kullanıcı adı veya şifre hatalı.');
          } else {
            setErrorMsg(translateAuthErrorTr(error.message));
          }
        }
      } else {
        const { data: available, error: rpcErr } = await supabase.rpc(
          'check_username_available',
          {
            requested_username: cleanUsername,
          }
        );

        if (!rpcErr && available === false) {
          setErrorMsg('Bu kullanıcı adı alınmış');
          setSubmitting(false);
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email: dummyEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
            },
          },
        });

        if (error) {
          if (error.message.toLowerCase().includes('already registered')) {
            setErrorMsg('Bu kullanıcı adı alınmış.');
          } else {
            setErrorMsg(translateAuthErrorTr(error.message));
          }
        } else if (data.user && !data.session) {
          // Otomatik oturum açmayı dene
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: dummyEmail,
            password,
          });
          if (signInErr) {
            setErrorMsg('Hesabınız oluşturuldu. Şimdi kullanıcı adınız ve şifrenizle giriş yapabilirsiniz.');
            setMode('login');
          }
        }
      }
    } catch {
      setErrorMsg('İşlem sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  };

  const registerDisabled =
    submitting ||
    password.length < 6 ||
    usernameCheck.status !== 'available';

  return (
    <div className="min-h-screen w-full bg-zinc-50 dark:bg-[#09090b] text-zinc-950 dark:text-zinc-50 flex flex-col">
      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Sol Editorial Vitrin */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="hidden lg:flex lg:col-span-6 flex-col justify-between rounded-3xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-900 text-zinc-50 p-10 relative overflow-hidden"
        >
          <div className="relative z-10 flex items-center justify-between">
            <span className="font-display text-2xl font-bold tracking-tight">Bivideo</span>
            <span className="text-xs text-zinc-400">Görsel Sosyal Ağ</span>
          </div>

          <div className="relative z-10 my-auto py-8 space-y-6">
            <h1 className="font-display text-4xl xl:text-[42px] font-bold tracking-tight leading-[1.12] [text-wrap:balance]">
              Anlarını yüksek çözünürlükle paylaş, anında bağlan.
            </h1>
            <p className="text-zinc-300 text-base leading-relaxed max-w-md">
              Fotoğraflar, dikey ve yatay videolar, 24 saatlik hikayeler ve gerçek zamanlı birebir sohbet deneyimi tek bir akışta.
            </p>

            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-4 space-y-2 hover:bg-white/[0.08] transition-colors">
                <Film className="w-5 h-5 text-rose-400" />
                <p className="text-sm font-medium">Akıllı Video</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Kaydırmada otomatik oynatma ve ses kontrolü.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-4 space-y-2 hover:bg-white/[0.08] transition-colors">
                <MessageCircle className="w-5 h-5 text-amber-400" />
                <p className="text-sm font-medium">Canlı Mesaj</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Okundu bilgisi ve anlık çevrimiçi durumu.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-4 space-y-2 hover:bg-white/[0.08] transition-colors">
                <Heart className="w-5 h-5 text-rose-400" />
                <p className="text-sm font-medium">Anlık Bildirim</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Beğeni, iç içe yorum ve yeni takipçi uyarıları.
                </p>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between pt-6 border-t border-white/[0.08] text-xs text-zinc-400">
            <span>Supabase Auth · Realtime · Storage</span>
            <button
              type="button"
              onClick={() => setSqlModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-zinc-200 hover:text-white transition-colors"
            >
              <Database className="w-3.5 h-3.5" />
              SQL Şemasını Görüntüle
            </button>
          </div>
        </motion.div>

        {/* Sağ Kimlik Doğrulama Formu */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 flex flex-col justify-center"
        >
          <div className="w-full max-w-md mx-auto space-y-6">
            <div className="flex items-center justify-between lg:hidden pb-2">
              <span className="font-display text-2xl font-bold tracking-tight">Bivideo</span>
              <button
                type="button"
                onClick={() => setSqlModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <Database className="w-3.5 h-3.5" />
                SQL Şeması
              </button>
            </div>

            {!isSupabaseConfigured && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs leading-relaxed">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Supabase Bağlantısı Bekleniyor
                    </p>
                    <p className="text-zinc-700 dark:text-zinc-300">
                      Gerçek kimlik doğrulama, veritabanı, gerçek zamanlı mesajlaşma ve medya yükleme için{' '}
                      <code className="font-mono">VITE_SUPABASE_URL</code> ve{' '}
                      <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> değişkenlerini tanımlayın.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSqlModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
                >
                  <Database className="w-3.5 h-3.5" />
                  Supabase SQL Şemasını ve Kurulum Adımlarını Aç
                </button>
              </div>
            )}

            <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 backdrop-blur-xl p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  {mode === 'login' ? 'Tekrar Hoş Geldin' : 'Yeni Hesap Oluştur'}
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {mode === 'login'
                    ? 'Kullanıcı adın ve şifrenle giriş yap.'
                    : 'Kullanıcı adını ve şifreni belirleyerek hemen katıl.'}
                </p>
              </div>

              {/* Mod Değiştirici */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-2.5 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Giriş Yap
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`py-2.5 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Kayıt Ol
                </button>
              </div>

              <AnimatePresence mode="wait">
                {errorMsg && (
                  <motion.div
                    key="error-banner"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs leading-relaxed"
                  >
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-username"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Kullanıcı Adı
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-400 select-none">
                      @
                    </span>
                    <input
                      id="auth-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={usernameInput}
                      onChange={(e) =>
                        setUsernameInput(e.target.value.replace(/^@+/, '').toLowerCase())
                      }
                      placeholder="kullanici_adi"
                      className="w-full pl-8 pr-10 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition-colors"
                    />
                    {mode === 'register' && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        {usernameCheck.status === 'checking' && (
                          <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                        )}
                        {usernameCheck.status === 'available' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        )}
                        {(usernameCheck.status === 'taken' ||
                          usernameCheck.status === 'invalid' ||
                          usernameCheck.status === 'error') && (
                          <XCircle className="w-4 h-4 text-rose-500" />
                        )}
                      </div>
                    )}
                  </div>
                  {mode === 'register' && usernameCheck.message && (
                    <p
                      className={`text-xs ${
                        usernameCheck.status === 'available'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : usernameCheck.status === 'checking'
                          ? 'text-zinc-500 dark:text-zinc-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {usernameCheck.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Şifre
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="En az 6 karakter"
                      className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    mode === 'login'
                      ? submitting || !usernameInput.trim() || !password
                      : registerDisabled
                  }
                  className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{mode === 'login' ? 'Giriş yapılıyor...' : 'Hesap oluşturuluyor...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{mode === 'login' ? 'Giriş Yap' : 'Hesap Oluştur'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="flex items-center justify-center gap-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">
                <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>Benzersiz kullanıcı adı veritabanı düzeyinde korunur</span>
              </div>
            </div>

            {apkDownloadUrl && (
              <a
                href={apkDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 px-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Bivideo Android APK İndir</span>
              </a>
            )}
          </div>
        </motion.div>
      </div>

      <SupabaseSetupModal open={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
    </div>
  );
}
