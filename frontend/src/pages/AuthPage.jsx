import Icon from '../components/Icon.jsx';

export default function AuthPage({ onDemoSignIn, onMicrosoftSignIn, configured, busy, error }) {
  return (
    <section className="auth-layout" aria-labelledby="auth-title">
      <div className="auth-story">
        <img src="/images/place-0.jpg" alt="A sunlit place to settle in with a coffee and a laptop" width="600" height="760" />
        <div className="auth-story-copy"><p className="eyebrow">Your next favorite is waiting</p><h2>More than a place.<br />A little possibility.</h2><p>A quiet corner. A good conversation. Make room for the things that matter.</p></div>
      </div>
      <div className="auth-form">
        <p className="eyebrow">Make yourself at home</p>
        <h1 id="auth-title">Good to have<br /><em>you here.</em></h1>
        <p className="intro">Keep your favorite places close and your next plans all in one place.</p>
        <button className="button microsoft-button" type="button" onClick={onMicrosoftSignIn} disabled={!configured || busy} aria-describedby="microsoft-status">
          <svg viewBox="0 0 21 21" width="20" height="20" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z" /><path fill="#7fba00" d="M11 1h9v9h-9z" /><path fill="#00a4ef" d="M1 11h9v9H1z" /><path fill="#ffb900" d="M11 11h9v9h-9z" /></svg>
          {busy ? 'Connecting…' : 'Continue with Microsoft'}
        </button>
        <p id="microsoft-status" className="auth-hint">{configured ? 'Sign in to save your favorites and reservations.' : 'Microsoft sign-in is not configured in this environment.'}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!configured && <><div className="auth-divider"><span>Take a look around</span></div>
        <button className="button button-light demo-login" onClick={onDemoSignIn}>Try the demo account</button>
        <div className="demo-notice"><Icon name="info" /><p><strong>Local demo only.</strong> No Microsoft account is used. Favorites and reservations stay in this tab and reset when you refresh.</p></div></>}
        <a className="text-button auth-back" href="#home">Back to discovering</a>
      </div>
    </section>
  );
}
