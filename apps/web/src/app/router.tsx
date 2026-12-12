import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { Skeleton } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { LandingPage } from '@/pages/LandingPage';
import { AuthPage } from '@/pages/AuthPage';
import { AboutPage } from '@/pages/AboutPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const EditorPage = lazy(() => import('@/pages/EditorPage').then((m) => ({ default: m.EditorPage })));
const Viewer3DPage = lazy(() => import('@/pages/Viewer3DPage').then((m) => ({ default: m.Viewer3DPage })));
const WalkthroughPage = lazy(() => import('@/pages/WalkthroughPage').then((m) => ({ default: m.WalkthroughPage })));
const AnalysisPage = lazy(() => import('@/pages/AnalysisPage').then((m) => ({ default: m.AnalysisPage })));
const ComparePage = lazy(() => import('@/pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const CatalogPage = lazy(() => import('@/pages/CatalogPage').then((m) => ({ default: m.CatalogPage })));
const ReportsPage = lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const GalleryPage = lazy(() => import('@/pages/GalleryPage').then((m) => ({ default: m.GalleryPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('@/pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const SharePage = lazy(() => import('@/pages/SharePage').then((m) => ({ default: m.SharePage })));

function Fallback() {
  return (
    <div className="max-w-5xl w-full mx-auto p-6 space-y-4">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function RequireAuthOrGuest({ children }: { children: ReactNode }) {
  const ready = useAuthStore((s) => s.ready);
  const user = useAuthStore((s) => s.user);
  const guest = useAuthStore((s) => s.guest);
  if (!ready) return <Fallback />;
  if (!user && !guest) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const ready = useAuthStore((s) => s.ready);
  const user = useAuthStore((s) => s.user);
  if (!ready) return <Fallback />;
  if (!user || user.role !== 'admin') return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

export function AppRouter() {
  return (
    <Suspense fallback={<Fallback />}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/reset" element={<AuthPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/share/:token" element={<SharePage />} />
          <Route
            path="/dashboard"
            element={
              <RequireAuthOrGuest>
                <DashboardPage />
              </RequireAuthOrGuest>
            }
          />
          <Route path="/editor" element={<EditorPage />} />
          <Route path="/viewer" element={<Viewer3DPage />} />
          <Route path="/walkthrough" element={<WalkthroughPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route
            path="/settings"
            element={
              <RequireAuthOrGuest>
                <SettingsPage />
              </RequireAuthOrGuest>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <AdminPage />
              </RequireAdmin>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
