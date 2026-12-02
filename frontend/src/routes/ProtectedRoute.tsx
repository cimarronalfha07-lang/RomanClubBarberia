import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../services/AuthContext';
import { Button,Card,LoadingSpinner } from '../components/ui';

// Protege rutas del panel. Si requireAdmin, solo deja pasar ADMIN.
export function ProtectedRoute({ children, requireAdmin = false }: { children: ReactNode; requireAdmin?: boolean }) {
  const { user, loading,sessionError,retrySession } = useAuth();

  if (loading) return <div className="flex min-h-screen items-center justify-center bg-ink"><LoadingSpinner /></div>;
  if(sessionError)return <div className="mx-auto min-h-screen max-w-md bg-ink p-5"><Card><p role="alert" className="mb-4 text-sm text-gray-300">{sessionError}</p><Button onClick={retrySession}>Volver a comprobar sesión</Button></Card></div>;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (requireAdmin && user.rol !== 'ADMIN') return <Navigate to="/admin" replace />;

  return <>{children}</>;
}
