import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { TileGallery } from './ui/TileGallery';
import './ui/styles.css';

const page = window.location.hash === '#tiles' ? <TileGallery /> : <App />;

createRoot(document.getElementById('root')!).render(<StrictMode>{page}</StrictMode>);
