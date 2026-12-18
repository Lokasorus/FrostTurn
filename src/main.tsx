import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Grower } from './Grower';
import './styles.css';

const shareToken = new URLSearchParams(location.hash.slice(1)).get('grower');
createRoot(document.getElementById('root')!).render(shareToken === null ? <App /> : <Grower shareToken={shareToken} />);
