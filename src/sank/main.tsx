import { createRoot } from 'react-dom/client';
import { SankApp } from './SankApp';
import { installFonts } from '../styles/fonts';
import './sank.css';
import './mac.css';

installFonts();
createRoot(document.getElementById('root')!).render(<SankApp />);
