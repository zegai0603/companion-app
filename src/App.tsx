import React, { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth'; // Import User as FirebaseUser to avoid conflict with User component from lucide-react
import { auth } from './firebaseConfig';
import { SophosMark } from './components/SophosIcons';
import { useT } from './lib/i18n';

import { dashboardPreviewData, emptyDashboardPreviewData } from './dev/dashboardPreview';

const Dashboard = lazy(() => import('./components/Dashboard'));
const SignIn = lazy(() => import('./components/auth/SignIn'));
const SignUp = lazy(() => import('./components/auth/SignUp'));
const AuthLayout = lazy(() => import('./components/auth/AuthLayout'));

/** Calm splash while auth resolves and route chunks load. */
const AppLoading: React.FC = () => {
  const t = useT();
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background text-foreground"
    >
      <SophosMark className="h-10 w-10 animate-pulse text-primary" />
      <p className="text-lg font-semibold">
        Sophos
      </p>
      <span className="sr-only">{t("Loading")}</span>
    </div>
  );
};

function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return <AppLoading />;
  }

  return (
    <Router>
      <Suspense fallback={<AppLoading />}>
      <Routes>
        {/* Protected Route for Dashboard */}
        <Route
          path="/dashboard"
          element={user ? <Dashboard /> : <Navigate to="/signin" replace />}
        />

        {import.meta.env.DEV && (
          <>
            <Route
              path="/preview/dashboard"
              element={<Dashboard previewData={dashboardPreviewData} />}
            />
            <Route
              path="/preview/dashboard-empty"
              element={<Dashboard previewData={emptyDashboardPreviewData} />}
            />
          </>
        )}

        {/* Auth Routes */}
        <Route path="/" element={<AuthLayout />}>
          {/* Default to /signin if user is not logged in and tries to access / or a non-existent path */}
          <Route index element={user ? <Navigate to="/dashboard" replace /> : <SignIn />} />
          <Route path="signin" element={user ? <Navigate to="/dashboard" replace /> : <SignIn />} />
          <Route path="signup" element={user ? <Navigate to="/dashboard" replace /> : <SignUp />} />
        </Route>

        {/* Fallback for any unmatched routes - redirects to signin or dashboard */}
        <Route path="*" element={user ? <Navigate to="/dashboard" replace /> : <Navigate to="/signin" replace />} />
      </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
