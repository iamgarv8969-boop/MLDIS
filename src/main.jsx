import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

class FrontendErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Keep the diagnostic in DevTools while giving users a recoverable screen.
    console.error('MLDIS frontend rendering error:', error, info?.componentStack || '');
  }

  render() {
    if (this.state.hasError) {
      return (
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#f4f7fb', fontFamily: 'system-ui, sans-serif', color: '#1b2e47' }}>
          <section style={{ maxWidth: 460, padding: 28, border: '1px solid #e3eaf2', borderRadius: 16, background: '#fff', boxShadow: '0 14px 45px rgba(24,47,81,.08)' }}>
            <h1 style={{ marginTop: 0, fontSize: 22 }}>MLDIS encountered a display error</h1>
            <p style={{ color: '#64758b', lineHeight: 1.6 }}>The page could not be rendered. Reload the application. If the problem returns, open the browser Developer Tools Console and share the first red error message.</p>
            <button type="button" onClick={() => window.location.reload()} style={{ border: 0, borderRadius: 8, padding: '10px 14px', background: '#167fa3', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Reload application</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element in index.html');

createRoot(rootElement).render(
  <React.StrictMode>
    <FrontendErrorBoundary>
      <App />
    </FrontendErrorBoundary>
  </React.StrictMode>,
);
