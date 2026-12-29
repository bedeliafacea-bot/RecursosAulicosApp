import type { Metadata } from 'next';
import './pantalla-bedelia.css';

export const metadata: Metadata = {
  title: 'Pantalla Bedelía | UAP',
  description: 'Pantalla institucional de Bedelía y Recursos Áulicos de la UAP.',
};

export default function PantallaBedeliaPage() {
  return (
    <main className="pantalla-bedelia">
      <img
        className="pantalla-bedelia__logo"
        src="https://res.cloudinary.com/qnwkebqq/image/upload/v1793893417/logo_con_azul_uap.png"
        alt="Logo de Bedelía y Recursos Áulicos de la Universidad Adventista del Plata"
      />
    </main>
  );
}
