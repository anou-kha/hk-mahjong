import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { TileGallery } from './ui/TileGallery';
import { installOrnaments } from './ui/art/ornaments';
import { TileDefs } from './ui/tiles/TileFace';
import './ui/theme.css';
import './ui/styles.css';

installOrnaments();

const page = window.location.hash === '#tiles' ? <TileGallery /> : <App />;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TileDefs />
    {page}
  </StrictMode>,
);
