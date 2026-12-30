import { useState } from 'react'
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'
import './AuthPage.css'

type Props = { onAuthenticated: () => void }

export default function AuthPage({ onAuthenticated }: Props) {
  const [username, setUsername] = useState('')
  const [authSource, setAuthSource] = useState<'analytics' | 'genieacs'>('analytics')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [mustChange, setMustChange] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setLoading(true)
    setError('')

    try {
      if (!mustChange) {
        const response = await fetch('/analytics/api/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, source: authSource })
        })

        const data = await response.json()
        if (!response.ok) {
          setError(data.error || 'Falha no login.')
          return
        }

        if (data.mustChangePassword) {
          setMustChange(true)
          setPassword('')
          return
        }

        onAuthenticated()
        return
      }

      if (newPassword.length < 8 || !/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
        setError('Use no mínimo 8 caracteres, com maiúscula, minúscula, número e símbolo.')
        return
      }

      if (newPassword !== confirmPassword) {
        setError('As senhas não conferem.')
        return
      }

      const response = await fetch('/analytics/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword })
      })

      const data = await response.json()
      if (!response.ok) {
        setError(data.error || 'Não foi possível alterar a senha.')
        return
      }

      onAuthenticated()
    } catch {
      setError('Falha de comunicação com o servidor.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-screen">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />

      <section className="auth-card">
        <div className="auth-logo"><Activity size={27} /></div>

        <div className="auth-brand">
          <strong>GenieACS</strong>
          <span>ANALYTICS</span>
        </div>

        <div className="auth-divider" />

        <div className="auth-heading">
          <span className="auth-eyebrow">AMBIENTE RESTRITO</span>
          <h1>{mustChange ? 'Defina sua nova senha' : 'Acesso ao painel'}</h1>
          <p>
            {mustChange
              ? 'Por segurança, altere a senha provisória antes de continuar.'
              : 'Entre com suas credenciais individuais para acessar a infraestrutura.'}
          </p>
        </div>

        <form className="auth-form" onSubmit={submit}>
          {!mustChange && <>
            <label htmlFor="auth-source">TIPO DE LOGIN</label>
            <div className="auth-input-wrap auth-source-wrap">
              <select id="auth-source" value={authSource} onChange={e => setAuthSource(e.target.value as 'analytics' | 'genieacs')}>
                <option value="analytics">Analytics · PostgreSQL</option>
                <option value="genieacs">GenieACS</option>
              </select>
            </div>
            <label htmlFor="username">USUÁRIO</label>
            <div className="auth-input-wrap">
              <UserRound size={18} />
              <input id="username" value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Seu usuário" autoComplete="username" required />
            </div>

            <label htmlFor="password">SENHA</label>
            <div className="auth-input-wrap">
              <LockKeyhole size={18} />
              <input id="password" type={showPassword ? 'text' : 'password'}
                value={password} onChange={e => setPassword(e.target.value)}
                placeholder="Sua senha" autoComplete="current-password" required />
              <button type="button" className="auth-visibility"
                onClick={() => setShowPassword(!showPassword)}
                aria-label="Mostrar ou ocultar senha">
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </>}

          {mustChange && <>
            <label htmlFor="new-password">NOVA SENHA</label>
            <div className="auth-input-wrap">
              <LockKeyhole size={18} />
              <input id="new-password" type="password" value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                autoComplete="new-password" minLength={8} required />
            </div>

            <label htmlFor="confirm-password">CONFIRMAR NOVA SENHA</label>
            <div className="auth-input-wrap">
              <LockKeyhole size={18} />
              <input id="confirm-password" type="password" value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                autoComplete="new-password" minLength={8} required />
            </div>
          </>}

          {error && <div className="auth-error">{error}</div>}

          <button className="auth-submit" type="submit" disabled={loading}>
            {loading
              ? 'Aguarde...'
              : mustChange ? 'Salvar nova senha' : 'Acessar painel'}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>

        <div className="auth-security">
          <ShieldCheck size={17} />
          <span>Conexão protegida · Acesso somente leitura</span>
        </div>
      </section>

      <footer className="auth-footer">
        GENIEACS ANALYTICS <span>·</span> INFRASTRUCTURE INTELLIGENCE
      </footer>
    </main>
  )
}
