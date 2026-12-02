import {useLogo} from '../../services/MarcaContext';
import { Link } from 'react-router-dom';
import type { ConfigSitio } from '../../types';
import { resolveImg } from '../../utils/format';

export default function Hero({ config }: { config: ConfigSitio }) {
  const logo=useLogo();
  const heroSource = config.hero_imagen || '/img/NiggaBarber.webp';
  const heroImg = resolveImg(heroSource, 1280);
  const heroSrcSet = heroSource.startsWith('/uploads/') ? `${resolveImg(heroSource,480)} 480w, ${resolveImg(heroSource,768)} 768w, ${heroImg} 1280w` : heroSource === '/img/NiggaBarber.png' || heroSource === '/img/NiggaBarber.webp' ? '/img/NiggaBarber-480.webp 480w, /img/NiggaBarber.webp 675w' : undefined;
  return (
    <section id="inicio" className="relative flex lg:min-h-[620px] items-center overflow-hidden">
      {/* Fondo */}
      <div className="absolute inset-0">
        <img src={heroImg} srcSet={heroSrcSet} sizes="100vw" width="675" height="846" fetchPriority="high" alt="" aria-hidden="true" className="h-full w-full object-cover opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/65 via-ink/70 to-ink" />
        <div className="absolute inset-0 bg-ink-radial opacity-40" />
      </div>

      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:px-8 pt-28 pb-10 lg:pb-14 lg:grid-cols-2">
        <div className="animate-fade-up">
          <span className="section-eyebrow">{config.slogan || 'Barbería premium · Villavicencio'}</span>
          <h1 className="font-display text-[clamp(2rem,6vw,4.5rem)] font-extrabold leading-[1.1] text-white">
            {config.hero_titulo || 'Roman Club Barbería'} <span className="text-gold-gradient">{config.hero_titulo ? 'Rey' : 'en Villavicencio'}</span>
          </h1>
          <p className="mt-6 max-w-lg text-base text-gray-300 sm:text-lg">
            {config.hero_subtitulo ||
              'Roman Club Barbería en Villavicencio: cortes de cabello, arreglo de barba y manicurismo. Consulta nuestros precios y reserva con tu profesional.'}
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-4">
            <Link to="/reservar" className="btn-gold text-base">{config.cta_principal || 'Reservar cita'}</Link>
            <a href="#contacto" className="btn-outline text-base">Contáctanos</a>
          </div>

          <div className="mt-7 grid grid-cols-3 gap-3 sm:gap-8">
            <Stat value="+5" label="Años de experiencia" />
            <Stat value="1000+" label="Clientes felices" />
            <Stat value="5★" label="Calidad premium" />
          </div>
        </div>

        {/* Tarjeta logo / emblema */}
        <div className="hidden justify-center lg:flex">
          <div className="relative">
            <div className="absolute -inset-6 rounded-full bg-gold/20 blur-3xl" />
            <img src={logo} width="320" height="320" decoding="async" alt="Roman Club Barbería" className="relative h-80 w-80 rounded-full object-cover shadow-gold ring-2 ring-gold/30" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="font-display text-2xl font-bold text-gold sm:text-3xl">{value}</p>
      <p className="text-xs text-gray-400">{label}</p>
    </div>
  );
}
