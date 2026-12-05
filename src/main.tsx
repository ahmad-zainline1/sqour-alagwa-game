import {lazy, Suspense, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {startAnalytics} from './utils/analytics';

// The hidden Admin Dashboard (docs/adr/0003): a separate chunk, fetched only when #/admin is opened
const AdminApp = lazy(() => import('./admin/AdminApp'));

const isAdminHash = () => window.location.hash.startsWith('#/admin');

function Root() {
  const [admin, setAdmin] = useState(isAdminHash);

  useEffect(() => {
    const onHash = () => setAdmin(isAdminHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Admin visits are not Player Sessions: statistics start only once the game itself is shown
  useEffect(() => {
    if (!admin) startAnalytics();
  }, [admin]);

  if (admin) {
    return (
      <Suspense fallback={<div className="min-h-dvh bg-[#0B1320]" />}>
        <AdminApp />
      </Suspense>
    );
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(<Root />);
