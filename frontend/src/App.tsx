import { lazy, Suspense } from 'react';
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage'));
const FinancePage = lazy(() => import('./pages/admin/FinancePage'));
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from './routes/ProtectedRoute';

// Público
import PublicLayout from './layouts/PublicLayout';
import HomePage from './pages/public/HomePage';
const BookingPage = lazy(() => import('./pages/public/BookingPage'));

// Admin
const LoginPage = lazy(() => import('./pages/admin/LoginPage'));
const AdminLayout = lazy(() => import('./layouts/AdminLayout'));
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'));
const AppointmentsPage = lazy(() => import('./pages/admin/AppointmentsPage'));
const ClientsPage = lazy(() => import('./pages/admin/ClientsPage'));
const ServicesPage = lazy(() => import('./pages/admin/ServicesPage'));
const EmployeesPage = lazy(() => import('./pages/admin/EmployeesPage'));
const GalleryPage = lazy(() => import('./pages/admin/GalleryPage'));
const InventoryPage = lazy(() => import('./pages/admin/InventoryPage'));
const ProfilePage = lazy(() => import('./pages/admin/ProfilePage'));
const WhatsappPage = lazy(() => import('./pages/admin/WhatsappPage'));
const NotificationsPage = lazy(() => import('./pages/admin/NotificationsPage'));

export default function App() {
  return (
    <Suspense fallback={<div role="status" className="flex min-h-[50vh] items-center justify-center text-sm text-gold">Cargando…</div>}>
    <Routes>
      {/* ---- Landing pública ---- */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
      </Route>

      {/* ---- Reserva de citas (página dedicada) ---- */}
      <Route path="/reservar" element={<BookingPage />} />

      {/* ---- Login ---- */}
      <Route path="/admin/login" element={<LoginPage />} />

      {/* ---- Panel administrativo ---- */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="citas" element={<AppointmentsPage />} />
        <Route path="notificaciones" element={<NotificationsPage />} />
        <Route path="clientes" element={<ClientsPage />} />
        <Route path="reportes" element={<ProtectedRoute requireAdmin><ReportsPage /></ProtectedRoute>} />
        <Route path="caja" element={<Navigate to="/admin/citas" replace />} />
        <Route path="gastos" element={<ProtectedRoute requireAdmin><FinancePage vista="gastos" /></ProtectedRoute>} />
        <Route path="negocio" element={<Navigate to="/admin" replace />} />
        {/* Solo ADMIN */}
        <Route path="servicios" element={<ProtectedRoute requireAdmin><ServicesPage /></ProtectedRoute>} />
        <Route path="empleados" element={<ProtectedRoute requireAdmin><EmployeesPage /></ProtectedRoute>} />
        <Route path="galeria" element={<ProtectedRoute requireAdmin><GalleryPage /></ProtectedRoute>} />
        <Route path="whatsapp" element={<WhatsappPage />} />
        <Route path="usuario" element={<ProfilePage />} />
        <Route path="inventario" element={<ProtectedRoute requireAdmin><InventoryPage /></ProtectedRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
