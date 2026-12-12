import {createRoot} from 'react-dom/client';
import {AuthProvider} from '../src/contexts/AuthContext';
import Agent03FarmerOffers from '../src/components/Agent03FarmerOffers';
import {ready} from '../src/mobile/runtime';
void ready.then(()=>createRoot(document.getElementById('root')!).render(<AuthProvider><Agent03FarmerOffers/></AuthProvider>));
