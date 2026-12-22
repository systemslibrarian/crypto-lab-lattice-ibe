import { defineConfig } from 'vite';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'lattice-ibe-python-kit.zip', prefix: 'lattice-ibe-python-kit' }),
  ],
  base: '/crypto-lab-lattice-ibe/',
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
