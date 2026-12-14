import { scannerManifest } from '../scanner-manifest.ts';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'node:path';
export default defineConfig({plugins:[react()],resolve:{alias:{'@':path.resolve(__dirname,'../src')}},define:{'__ML_ASSETS__':scannerManifest,'import.meta.env.VITE_ENABLE_ACCOUNTS':'"true"','import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:5189"','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'"test-public-key"'},server:{host:'127.0.0.1',port:5189,strictPort:true}});
