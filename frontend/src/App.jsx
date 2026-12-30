import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminProtectedRoute } from './components/AdminProtectedRoute';
import { Layout } from './components/Layout';
import { AdminLayout } from './components/AdminLayout';

const lazyPage = (loader, exportName) =>
  React.lazy(() => loader().then(mod => ({ default: mod[exportName] })));

const LoginPage = lazyPage(() => import('./pages/LoginPage'), 'LoginPage');
const DashboardPage = lazyPage(() => import('./pages/DashboardPage'), 'DashboardPage');
const InventoryPage = lazyPage(() => import('./pages/InventoryPage'), 'InventoryPage');
const StockRequestsPage = lazyPage(() => import('./pages/StockRequestsPage'), 'StockRequestsPage');
const BeneficiariesPage = lazyPage(() => import('./pages/BeneficiariesPage'), 'BeneficiariesPage');
const DistributionPage = lazyPage(() => import('./pages/DistributionPage'), 'DistributionPage');
const ReportsPage = lazyPage(() => import('./pages/ReportsPage'), 'ReportsPage');
const AlertsPage = lazyPage(() => import('./pages/AlertsPage'), 'AlertsPage');
const AdminPage = lazyPage(() => import('./pages/AdminPage'), 'AdminPage');
const AuditLogPage = lazyPage(() => import('./pages/AuditLogPage'), 'AuditLogPage');

// Enterprise Role Modules
const ZoneExpertPage = lazyPage(() => import('./pages/ZoneExpertPage'), 'ZoneExpertPage');
const WoredaOfficerPage = lazyPage(() => import('./pages/WoredaOfficerPage'), 'WoredaOfficerPage');
const KebeleOfficerPage = lazyPage(() => import('./pages/KebeleOfficerPage'), 'KebeleOfficerPage');
const StorekeeperPage = lazyPage(() => import('./pages/StorekeeperPage'), 'StorekeeperPage');
const StaffDirectoryPage = lazyPage(() => import('./pages/StaffDirectoryPage'), 'StaffDirectoryPage');

const RouteFallback = () => (
  <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.95rem' }}>
    Loading workspace...
  </div>
);

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* 1. Dual-Mode Authentication Gateway (Civil Service vs System Admin) */}
            <Route path="/login" element={<LoginPage />} />

            {/* 2. DEDICATED SYSTEM ADMIN CONSOLE
                   Strictly gated for System Administrators (RBAC & Separation of Duties) */}
            <Route
              path="/admin"
              element={
                <AdminProtectedRoute>
                  <AdminLayout />
                </AdminProtectedRoute>
              }
            >
              <Route index element={<AdminPage />} />
              <Route path="audit-logs" element={<AuditLogPage />} />
            </Route>

            {/* Legacy route alias for audit logs -> redirects to admin console */}
            <Route path="/audit-logs" element={<Navigate to="/admin/audit-logs" replace />} />

            {/* 3. CIVIL SERVICE OPERATIONAL WORKSPACE
                   Tailored for Zone, Woreda, Kebele & Storekeeper Staff */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />

              {/* Governance & Operational Workstations (Strict Separation of Duties) */}
              <Route
                path="zone"
                element={
                  <ProtectedRoute allowedRoles={['zone_officer']}>
                    <ZoneExpertPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="woreda"
                element={
                  <ProtectedRoute allowedRoles={['woreda_officer']}>
                    <WoredaOfficerPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="kebele"
                element={
                  <ProtectedRoute allowedRoles={['kebele_officer']}>
                    <KebeleOfficerPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="store"
                element={
                  <ProtectedRoute allowedRoles={['distributer']}>
                    <StorekeeperPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="staff"
                element={
                  <ProtectedRoute allowedRoles={['distributer']}>
                    <StaffDirectoryPage />
                  </ProtectedRoute>
                }
              />

              {/* Operational Activities */}
              <Route path="beneficiaries" element={<BeneficiariesPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="requests" element={<StockRequestsPage />} />
              <Route path="distribution" element={<DistributionPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="alerts" element={<AlertsPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
