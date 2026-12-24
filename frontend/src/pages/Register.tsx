import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, User, Eye, EyeOff, RefreshCw, CheckCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';

const Register: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailConfirmed, setEmailConfirmed] = useState<boolean | null>(null);
  const [sendingVerify, setSendingVerify] = useState(false);
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await signUp(email, password, username);
      setEmailConfirmed(result?.emailConfirmed ?? false);
      if (result?.emailConfirmed) {
        navigate('/');
      } else {
        toast.success('注册成功，请查收验证邮件');
      }
    } catch (error) {
      console.error('Registration error:', error);
      toast.error('注册失败');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setSendingVerify(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_REACT_APP_API_URL || import.meta.env.REACT_APP_API_URL || '/api'}/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('验证邮件已重发，请查收');
      } else {
        toast.error(data.error || '重发失败');
      }
    } catch {
      toast.error('网络错误');
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="max-w-md w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">{t('register.title')}</h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            {t('login.or')} <Link to="/login" className="font-medium text-primary-600 hover:text-primary-500">
              {t('register.signInLink')}
            </Link>
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-gray-700">{t('register.usernameLabel')}</label>
              <div className="mt-1 relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <User className="h-5 w-5 text-gray-400" />
                </div>
                <input id="username" name="username" type="text" autoComplete="username" required
                  value={username} onChange={e => setUsername(e.target.value)}
                  className="input pl-10" placeholder={t('register.usernamePlaceholder')} />
              </div>
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">{t('register.emailLabel')}</label>
              <div className="mt-1 relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="h-5 w-5 text-gray-400" />
                </div>
                <input id="email" name="email" type="email" autoComplete="email" required
                  value={email} onChange={e => setEmail(e.target.value)}
                  className="input pl-10" placeholder={t('register.emailPlaceholder')} />
              </div>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">{t('register.passwordLabel')}</label>
              <div className="mt-1 relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-5 w-5 text-gray-400" />
                </div>
                <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
                  value={password} onChange={e => setPassword(e.target.value)}
                  className="input pl-10 pr-10" placeholder={t('register.passwordPlaceholder')} />
                <button type="button" className="absolute inset-y-0 right-0 pr-3 flex items-center"
                  onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff className="h-5 w-5 text-gray-400" /> : <Eye className="h-5 w-5 text-gray-400" />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button type="submit" disabled={loading}
              className="btn btn-primary w-full flex justify-center py-3 focus:outline-none focus:ring-2 focus:ring-primary-400">
              {loading ? t('register.creatingAccount') : t('register.createAccount')}
            </button>
          </div>

          {emailConfirmed === false && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-center">
              <CheckCircle className="w-5 h-5 text-blue-600 mx-auto mb-2" />
              <p className="text-sm text-blue-700 mb-3">注册成功！请查收邮件完成邮箱验证。</p>
              <button type="button" onClick={handleResend} disabled={sendingVerify}
                className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-400 rounded">
                <RefreshCw className={`w-4 h-4 ${sendingVerify ? 'animate-spin' : ''}`} />
                {sendingVerify ? '发送中...' : '重发验证邮件'}
              </button>
            </div>
          )}
        </form>

        <div className="text-center text-sm text-gray-600">
          {t('register.termsIntro')}{' '}
          <Link to="/terms" className="text-primary-600 hover:text-primary-500">{t('register.termsOfService')}</Link>{' '}
          {t('register.and')}{' '}
          <Link to="/privacy" className="text-primary-600 hover:text-primary-500">{t('register.privacyPolicy')}</Link>
        </div>
      </motion.div>
    </div>
  );
};

export default Register;
