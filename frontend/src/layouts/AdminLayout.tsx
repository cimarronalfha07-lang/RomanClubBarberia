import {useLogo} from '../services/MarcaContext';
import CampanaNotificaciones from '../components/CampanaNotificaciones';
import EstadoTiempoReal from '../components/EstadoTiempoReal';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Bell,
  CalendarDays,
  Users,
  Scissors,
  UserCog,
  Image as ImageIcon,
  Package,
  Receipt,
  LogOut,
  Home,
  Menu as MenuIcon,
  MessageCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../services/AuthContext';

interface MenuItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const menu: MenuItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/notificaciones', label: 'Notificaciones', icon: Bell },
  { to: '/admin/citas', label: 'Citas', icon: CalendarDays },
  { to: '/admin/clientes', label: 'Clientes', icon: Users },
  {
    to: '/admin/servicios',
    label: 'Servicios',
    icon: Scissors,
    adminOnly: true,
  },
  {
    to: '/admin/empleados',
    label: 'Equipo',
    icon: UserCog,
    adminOnly: true,
  },
  { to: '/admin/galeria', label: 'Galería', icon: ImageIcon, adminOnly: true },
  { to: '/admin/whatsapp', label: 'Mi WhatsApp', icon: MessageCircle },
  { to: '/admin/inventario', label: 'Productos', icon: Package, adminOnly: true },
  { to: '/admin/gastos', label: 'Gastos', icon: Receipt, adminOnly: true },
  { to: '/admin/usuario', label: 'Usuario', icon: UserCog },
];

export default function AdminLayout() {
  const logo=useLogo();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (content.current) content.current.inert = true;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const resize = () => {
      if (window.innerWidth >= 1024) setOpen(false);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('resize', resize);
    return () => {
      document.body.style.overflow = old;
      if (content.current) content.current.inert = false;
      window.removeEventListener('keydown', close);
      window.removeEventListener('resize', resize);
    };
  }, [open]);
  const visibles = menu.filter((m) => !m.adminOnly || user?.rol === 'ADMIN');
  const cerrar = () => {
    logout();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen bg-ink">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 max-w-[calc(100vw-3rem)] transform flex-col lg:max-w-none border-r border-white/10 bg-ink-900 transition-transform duration-300 lg:translate-x-0 ${
          open
            ? 'visible translate-x-0'
            : 'invisible -translate-x-full lg:visible'
        }`}
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-5">
          <img
            src={logo}
            alt="Roman Club"
            className="h-11 w-11 rounded-full ring-1 ring-gold/40"
          />
          <div>
            <p className="font-display font-bold text-white">Roman Club</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-gold">
              Panel
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
            className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-gray-300 hover:bg-white/5 lg:hidden"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navegación (scrollable) */}
        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3">
          {visibles.map((m) => (
            <NavLink
              key={m.to}
              to={m.to}
              end={m.to === '/admin'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-gold/15 text-gold'
                    : 'text-gray-400 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <m.icon className="h-5 w-5" />
              {m.label}
            </NavLink>
          ))}
        </nav>

        {/* Usuario abajo-izquierda + cerrar sesión debajo */}
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-gold-gradient font-bold text-ink-900">
              {user?.nombre?.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {user?.nombre}
              </p>
              <p className="text-[11px] uppercase tracking-wide text-gold">
                {user?.rol === 'ADMIN' ? 'Administrador' : 'Profesional'}
              </p>
            </div>
          </div>
          <button
            onClick={cerrar}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm font-medium text-gray-300 transition hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido */}
      <div ref={content} className="min-w-0 lg:pl-64">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-ink/90 px-3 py-2 sm:px-5 sm:py-3 backdrop-blur">
          <button
            onClick={() => setOpen(!open)}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-white lg:hidden"
            aria-label="Menú"
            aria-expanded={open}
          >
            <MenuIcon className="h-6 w-6" />
          </button>
          <div className="hidden lg:block" />
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <CampanaNotificaciones />
          <Link
            to="/"
            className="flex items-center gap-2 rounded-full border border-gold/40 px-4 py-1.5 text-sm font-semibold text-gold transition hover:bg-gold/10"
          >
            <Home className="h-4 w-4" />
            <span className="hidden min-[360px]:inline">Volver a la web</span>
            <span className="min-[360px]:hidden">Sitio web</span>
          </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1800px] p-3 sm:p-5 xl:p-8">
          <EstadoTiempoReal />
          <Outlet />
        </main>
      </div>

      {open && (
        <button
          type="button"
          aria-label="Cerrar menú lateral"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}
    </div>
  );
}
