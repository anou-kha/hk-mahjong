import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { installOrnaments } from './ui/art/ornaments';
import { TileDefs } from './ui/tiles/TileFace';
import './ui/theme.css';
import './ui/styles.css';

installOrnaments();

// The tile and effects test page is a separate download.
const TileGallery = lazy(() => import('./ui/TileGallery').then((m) => ({ default: m.TileGallery })));
const page =
  window.location.hash === '#tiles' ? (
    <Suspense>
      <TileGallery />
    </Suspense>
  ) : (
    <App />
  );

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TileDefs />
    {page}
  </StrictMode>,
);
