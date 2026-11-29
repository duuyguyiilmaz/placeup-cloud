export default function AuthPage({ onMicrosoftSignIn, configured, busy, error }) {
  return <section className="auth-form surface" aria-labelledby="auth-title">
    <h1 id="auth-title">Sign in</h1>
    <p className="intro">Use your Microsoft account to manage reservations and photos.</p>
    <button className="button microsoft-button" type="button" onClick={onMicrosoftSignIn} disabled={!configured || busy} aria-describedby="microsoft-status">
      <svg viewBox="0 0 21 21" width="20" height="20" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z" /><path fill="#7fba00" d="M11 1h9v9h-9z" /><path fill="#00a4ef" d="M1 11h9v9H1z" /><path fill="#ffb900" d="M11 11h9v9h-9z" /></svg>
      {busy ? 'Connecting...' : 'Continue with Microsoft'}
    </button>
    <p id="microsoft-status" className="auth-hint">{configured ? 'Use an account in the project’s Microsoft directory.' : 'Microsoft sign-in is not configured in this environment.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <a className="text-button auth-back" href="#places">Back to places</a>
  </section>;
}
