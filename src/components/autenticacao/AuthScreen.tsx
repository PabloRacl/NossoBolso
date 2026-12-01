import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  LogIn,
  UserPlus,
  KeyRound,
  CloudSun,
  Coins,
  Zap,
  X,
} from 'lucide-react';
import { useAppStore } from '../../estado/useAppStore';
import { authService } from '../../servicos/authService';
import { isSupabaseConfigured, getSupabaseProvidersDashboardUrl } from '../../servicos/supabase';
import { getErrorMessage } from '../../utilidades/errorUtils';
import { BioCyberLogo } from '../estrutura/BioCyberLogo';
import { FallingLeavesAnimation, WeatherMode } from './FallingLeavesAnimation';
import { AuthLiveDashboard } from './AuthLiveDashboard';
import { UserProfile } from '../../tipos';
import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';
import { VerifyCodeForm } from './VerifyCodeForm';
import { ForgotPasswordForm } from './ForgotPasswordForm';
import { ResetPasswordForm } from './ResetPasswordForm';
import { SocialLoginModal } from './SocialLoginModal';

export const AuthScreen: React.FC = () => {
  const { setUser, authMode, setAuthMode, oauthError, setOauthError } = useAppStore();

  const [weatherMode, setWeatherMode] = useState<WeatherMode>('leaves');
  const [isIntroPhase, setIsIntroPhase] = useState(!oauthError);
  const [isDesktop, setIsDesktop] = useState(false);

  const [registeredEmail, setRegisteredEmail] = useState('');
  const [simulatedToken, setSimulatedToken] = useState<string | null>(null);

  // Social Login Popup State
  const [socialModalProvider, setSocialModalProvider] = useState<'google' | 'facebook' | 'linkedin' | 'twitter' | null>(null);
  const [socialLoading, setSocialLoading] = useState<'google' | 'facebook' | 'linkedin' | 'twitter' | null>(null);
  const [socialConnectingStep, setSocialConnectingStep] = useState<string>('');
  const [error, setError] = useState<string | null>(oauthError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkedinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincroniza erros vindos de retorno OAuth (ex: Google cancelado ou redirect não autorizado)
  useEffect(() => {
    if (oauthError) {
      setError(oauthError);
      setIsIntroPhase(false);
    }
  }, [oauthError]);

  // Garante que o overlay de conexão social não fique preso ao usar o botão Voltar (bfcache)
  useEffect(() => {
    const handlePageShow = () => {
      setSocialLoading(null);
      setSocialConnectingStep('');
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      if (linkedinTimerRef.current) clearTimeout(linkedinTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const checkDesktop = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    checkDesktop();
    window.addEventListener('resize', checkDesktop);
    return () => window.removeEventListener('resize', checkDesktop);
  }, []);

  // Transição automática suave
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsIntroPhase(false);
    }, 2500);

    return () => clearTimeout(timer);
  }, []);

  // Transição Suave Universal para o Sistema
  const transitionToSystem = (authenticatedUser: UserProfile, msg?: string) => {
    setSuccessMessage(msg || `Bem-vindo ao NossoBolso, ${authenticatedUser.name.split(' ')[0]}!`);
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => {
      setUser(authenticatedUser);
    }, 1100);
  };

  const handleGuestLogin = () => {
    const guestUser: UserProfile = {
      id: 'usr_guest',
      name: 'Convidado (Demonstração)',
      email: 'convidado@nossobolso.app',
      avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=guest',
      provider: 'credentials',
      role: 'guest',
      isEmailVerified: true,
      createdAt: new Date().toISOString(),
    };
    transitionToSystem(guestUser, 'Modo Convidado ativado! Carregando dados de demonstração...');
  };

  const handleOAuthRealLogin = async (provider: 'google' | 'twitter' | 'linkedin') => {
    setSocialLoading(provider);
    setError(null);
    setOauthError(null);

    const providerNames: Record<string, string> = {
      google: 'Google',
      twitter: 'X (Twitter)',
      linkedin: 'LinkedIn',
    };
    const pName = providerNames[provider] || provider;
    setSocialConnectingStep(`Iniciando canal seguro com ${pName}...`);

    try {
      if (provider === 'google' || provider === 'twitter') {
        if (!isSupabaseConfigured) {
          setError(
            `Login oficial com ${pName} indisponível neste ambiente: configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas Environment Variables da Vercel (ou no arquivo .env local) e faça um novo deploy.`
          );
          setSocialLoading(null);
          return;
        }

        const res =
          provider === 'google'
            ? await authService.loginWithGoogleReal()
            : await authService.loginWithTwitterReal();

        if (res.error) {
          // Exibe o erro real do OAuth/Supabase sem jamais abrir modal simulado
          setError(res.error);
          setSocialLoading(null);
          return;
        }

        // Mantém o overlay enquanto o navegador redireciona para a tela oficial do provedor
        setSocialConnectingStep(`Redirecionando para a tela oficial do ${pName}...`);
        return;
      }

      // LinkedIn (sem OIDC configurado no Supabase) usa fluxo local
      setSocialConnectingStep('Preparando tela de autorização...');
      if (linkedinTimerRef.current) clearTimeout(linkedinTimerRef.current);
      linkedinTimerRef.current = setTimeout(() => {
        setSocialModalProvider('linkedin');
        setSocialLoading(null);
      }, 400);
    } catch (err: unknown) {
      setError(getErrorMessage(err, `Não foi possível iniciar o login com ${pName}.`));
      setSocialLoading(null);
    }
  };

  const executeSocialLogin = async (emailToUse: string, nameToUse: string) => {
    if (!socialModalProvider) return;
    const provider = socialModalProvider;
    setSocialLoading(provider);
    setError(null);

    try {
      const user = await authService.loginSocial({
        provider,
        email: emailToUse,
        name: nameToUse,
      });
      setSocialModalProvider(null);
      transitionToSystem(user, `Conectado com sucesso via ${provider}!`);
    } catch (err: unknown) {
      setSocialModalProvider(null);
      setError(getErrorMessage(err, `Falha na conexão com ${provider}. Tente novamente.`));
    } finally {
      setSocialLoading(null);
    }
  };

  const tabs = [
    { id: 'login', label: 'Entrar', icon: LogIn },
    { id: 'register', label: 'Cadastrar', icon: UserPlus },
    { id: 'forgot', label: 'Recuperar', icon: KeyRound },
  ] as const;

  return (
    <div className="min-h-screen w-full bg-[#05070E] text-white flex items-center justify-center p-4 sm:p-8 relative overflow-hidden select-none">
      {/* Interactive Canvas Background */}
      <FallingLeavesAnimation mode={weatherMode} />

      {/* Ambient Glows */}
      <div className="absolute top-1/4 -left-20 w-[450px] h-[450px] bg-emerald-500/15 rounded-full blur-[120px] pointer-events-none animate-pulse" />
      <div className="absolute bottom-1/4 -right-20 w-[450px] h-[450px] bg-teal-500/15 rounded-full blur-[120px] pointer-events-none animate-pulse" />

      {/* Weather Mode Switcher */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-30 flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl shadow-2xl">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 hidden sm:inline">Clima:</span>
        <button
          onClick={() => setWeatherMode('leaves')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
            weatherMode === 'leaves'
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-lg shadow-emerald-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
          title="Brisa de Folhas & Dinheiro"
        >
          <CloudSun className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Brisa</span>
        </button>
        <button
          onClick={() => setWeatherMode('gold_rain')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
            weatherMode === 'gold_rain'
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
          title="Chuva de Ouro & Moedas"
        >
          <Coins className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Chuva de Ouro</span>
        </button>
        <button
          onClick={() => setWeatherMode('storm')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
            weatherMode === 'storm'
              ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40 shadow-lg shadow-purple-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
          title="Tempestade Cyber"
        >
          <Zap className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Tempestade</span>
        </button>
      </div>

      {/* Main Container */}
      <div className="relative w-full max-w-6xl xl:max-w-7xl mx-auto grid grid-cols-1 grid-rows-1 lg:flex lg:flex-row items-center justify-center lg:justify-between gap-8 lg:gap-12 z-10 py-6 px-4 perspective-book preserve-3d">
        {/* Coluna 1: Vitrine & Live Preview */}
        <motion.div
          animate={{
            x: isDesktop ? (isIntroPhase ? 260 : 0) : 0,
            rotateY: !isDesktop ? (isIntroPhase ? 0 : -95) : 0,
            opacity: !isDesktop ? (isIntroPhase ? 1 : 0) : 1,
            scale: !isDesktop ? (isIntroPhase ? 1 : 0.94) : 1,
          }}
          transition={{ duration: 1.4, ease: [0.35, 0.05, 0.25, 1] }}
          className={`col-start-1 row-start-1 lg:col-auto lg:row-auto w-full max-w-md mx-auto lg:w-[480px] xl:w-[520px] shrink-0 origin-left preserve-3d ${
            !isDesktop && !isIntroPhase ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          {/* Sombra da dobra no mobile conforme vira para a esquerda */}
          {!isDesktop && (
            <motion.div
              animate={{ opacity: isIntroPhase ? 0 : 0.85 }}
              transition={{ duration: 1.2, ease: 'easeIn' }}
              className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent pointer-events-none rounded-3xl z-30"
            />
          )}
          <AuthLiveDashboard />
        </motion.div>

        {/* Coluna 2: Card de Autenticação */}
        <motion.div
          animate={{
            opacity: isIntroPhase ? 0 : 1,
            rotateY: isDesktop ? (isIntroPhase ? -75 : 0) : 0,
            scale: isIntroPhase ? 0.92 : 1,
            filter: isIntroPhase ? 'brightness(0.4) blur(10px)' : 'brightness(1) blur(0px)',
            y: isIntroPhase ? 20 : 0,
          }}
          transition={{
            duration: 1.4,
            delay: isIntroPhase ? 0 : 0.2,
            ease: [0.35, 0.05, 0.25, 1],
          }}
          className={`col-start-1 row-start-1 lg:col-auto lg:row-auto relative w-full max-w-md mx-auto lg:w-[440px] shrink-0 origin-left preserve-3d ${
            isIntroPhase ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          {/* Brilho Ambiente de Fundo */}
          <motion.div
            animate={{
              opacity: isIntroPhase ? 0 : 0.45,
              scale: isIntroPhase ? 0.6 : 1.15,
            }}
            transition={{ duration: 1.4, delay: isIntroPhase ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="absolute -inset-6 bg-gradient-to-tr from-emerald-500/25 via-teal-500/20 to-cyan-500/25 rounded-[40px] blur-[90px] pointer-events-none"
          />

          <div className="relative bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-[0_0_70px_rgba(16,185,129,0.15)] backdrop-blur-2xl overflow-hidden group hover:border-emerald-500/40 transition-all book-spine-crease">
            {/* Vinco de Sombra da Lombada */}
            <div className="absolute left-0 inset-y-0 w-6 bg-gradient-to-r from-black/50 via-black/15 to-transparent pointer-events-none rounded-l-3xl z-20" />

            {/* Sombra Dinâmica da Folha Virando */}
            <motion.div
              animate={{ opacity: isIntroPhase ? 0.95 : 0 }}
              transition={{ duration: 2.0, delay: isDesktop ? 0.1 : 0, ease: 'easeOut' }}
              className="absolute inset-0 bg-gradient-to-r from-black/90 via-slate-950/60 to-transparent pointer-events-none rounded-3xl z-20"
            />

            {/* Brilho Especular Passando pela Página */}
            <motion.div
              animate={{
                opacity: isIntroPhase ? 0 : [0, 0.45, 0],
                x: isIntroPhase ? '-100%' : '100%',
              }}
              transition={{ duration: 2.2, delay: 0.35, ease: 'easeInOut' }}
              className="absolute inset-0 bg-gradient-to-r from-transparent via-emerald-400/25 to-transparent pointer-events-none rounded-3xl z-20"
            />

            {/* Top Glow Bar */}
            <motion.div
              animate={{ opacity: isIntroPhase ? 0 : 1, width: isIntroPhase ? '0%' : '100%' }}
              transition={{ duration: 1.1, delay: isIntroPhase ? 0 : 0.4, ease: 'easeOut' }}
              className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500 shadow-[0_0_20px_rgba(16,185,129,0.7)]"
            />

            {/* Header */}
            <div className="text-center mb-6">
              <div className="flex justify-center mb-3">
                <BioCyberLogo size="lg" />
              </div>
              <h2 className="text-2xl font-black text-white tracking-tight">NossoBolso</h2>
              <p className="text-xs text-slate-400 mt-1 font-medium">Acesse sua conta para visualizar seu painel financeiro</p>
            </div>

            {/* Tab Switcher */}
            <div className="relative flex border border-slate-800/80 bg-slate-950/80 p-1.5 rounded-2xl gap-1 mb-6 backdrop-blur-xl">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = authMode === tab.id || (authMode === 'reset_password' && tab.id === 'forgot');

                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setAuthMode(tab.id);
                      setError(null);
                      setSuccessMessage(null);
                    }}
                    className={`relative flex-1 py-2.5 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 z-10 ${
                      isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeAuthTabScreen"
                        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                        className="absolute inset-0 bg-gradient-to-r from-emerald-600 to-teal-600 rounded-xl shadow-lg shadow-emerald-500/30 border border-emerald-400/40"
                      />
                    )}
                    <Icon className={`w-3.5 h-3.5 relative z-10 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Animated Alerts */}
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.95 }}
                  className="mb-4 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium backdrop-blur-md space-y-2 relative"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-rose-400">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setOauthError(null);
                      }}
                      className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/60 transition-colors shrink-0"
                      title="Fechar aviso"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {error.includes('painel do Supabase') && (
                    <div className="pt-1.5 border-t border-rose-500/20 text-[11px] text-slate-300">
                      Ative o provedor em{' '}
                      <a
                        href={getSupabaseProvidersDashboardUrl()}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-400 underline font-bold"
                      >
                        Authentication &gt; Providers
                      </a>{' '}
                      no painel do Supabase.
                    </div>
                  )}
                  {error.includes('Já existe uma conta') && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('login');
                          setError(null);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/30 font-bold transition-all flex items-center gap-1.5"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Fazer Login</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('forgot');
                          setError(null);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white font-semibold transition-colors"
                      >
                        Recuperar Senha
                      </button>
                    </div>
                  )}
                </motion.div>
              )}

              {successMessage && !['verify', 'reset_password'].includes(authMode) && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.95 }}
                  className="mb-4 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-emerald-400 text-xs font-semibold backdrop-blur-md"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Modular Forms Rendered Conditionality */}
            <AnimatePresence mode="wait">
              {authMode === 'login' && (
                <LoginForm
                  onSuccess={transitionToSystem}
                  onError={setError}
                  onForgotPassword={() => {
                    setAuthMode('forgot');
                    setError(null);
                  }}
                  onSocialLogin={handleOAuthRealLogin}
                  onGuestLogin={handleGuestLogin}
                  socialLoading={socialLoading}
                  onUnverifiedEmail={(emailTarget) => {
                    setRegisteredEmail(emailTarget);
                    setSuccessMessage(`Por favor, insira o código de verificação enviado para ${emailTarget}`);
                    setAuthMode('verify');
                  }}
                />
              )}

              {authMode === 'register' && (
                <RegisterForm
                  onSuccess={(newUser, emailRegistered) => {
                    if (newUser.isEmailVerified) {
                      transitionToSystem(newUser, 'Conta criada com sucesso! Acessando seu painel financeiro...');
                      return;
                    }
                    setRegisteredEmail(emailRegistered);
                    setSimulatedToken(newUser.verificationToken || '849201');
                    setSuccessMessage(`🎉 Cadastro efetuado com sucesso! Código enviado para ${emailRegistered}`);
                    setAuthMode('verify');
                  }}
                  onError={setError}
                  onSwitchToLogin={() => {
                    setAuthMode('login');
                    setError(null);
                  }}
                />
              )}

              {authMode === 'verify' && (
                <VerifyCodeForm
                  email={registeredEmail}
                  simulatedToken={simulatedToken}
                  onSuccess={(verifiedUser) => {
                    transitionToSystem(verifiedUser, 'E-mail verificado com sucesso! Acessando seu painel...');
                  }}
                  onError={setError}
                  onResendSuccess={(newCode, msg) => {
                    setSimulatedToken(newCode);
                    setSuccessMessage(msg);
                  }}
                  onChangeEmail={() => setAuthMode('register')}
                />
              )}

              {authMode === 'forgot' && (
                <ForgotPasswordForm
                  initialEmail={registeredEmail}
                  onSuccess={(token, emailTarget) => {
                    setRegisteredEmail(emailTarget);
                    setSimulatedToken(token);
                    setSuccessMessage(`🔑 Código de redefinição enviado com sucesso para ${emailTarget}`);
                    setAuthMode('reset_password');
                  }}
                  onError={setError}
                  onBackToLogin={() => {
                    setAuthMode('login');
                    setError(null);
                  }}
                />
              )}

              {authMode === 'reset_password' && (
                <ResetPasswordForm
                  email={registeredEmail}
                  simulatedToken={simulatedToken}
                  onSuccess={(updatedUser) => {
                    transitionToSystem(updatedUser, 'Senha redefinida com sucesso! Acessando seu painel...');
                  }}
                  onError={setError}
                  onBackToLogin={() => {
                    setAuthMode('login');
                    setError(null);
                  }}
                />
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      {/* Social Login Popups */}
      <SocialLoginModal
        provider={socialModalProvider}
        onClose={() => setSocialModalProvider(null)}
        onExecute={executeSocialLogin}
        loading={socialLoading !== null}
        connectingProvider={socialLoading}
        connectingStep={socialConnectingStep}
      />
    </div>
  );
};
