import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let svg2pdfEsEntry;
try {
    svg2pdfEsEntry = require.resolve('svg2pdf.js/dist/svg2pdf.es.js');
} catch {
    svg2pdfEsEntry = null;
}

export default defineConfig({
    output: 'static',
    integrations: [react()],
    vite: {
        plugins: [{
            name: 'ignore-svg2pdf-missing-sourcemap',
            configureServer(server) {
                const origWarn = server.config.logger.warn;
                server.config.logger.warn = (msg, options) => {
                    if (
                        typeof msg === 'string' &&
                        msg.includes('svg2pdf.es.js') &&
                        msg.includes('points to missing source files')
                    ) {
                        return;
                    }
                    origWarn(msg, options);
                };
            },
        },],
        resolve: {
            alias: svg2pdfEsEntry ? { 'svg2pdf.js': svg2pdfEsEntry } : {},
        },
        optimizeDeps: {
            include: ['jspdf', 'font-family-papandreou'],
            needsInterop: ['font-family-papandreou'],
        },
        ssr: {
            external: ['jspdf', 'svg2pdf.js', 'font-family-papandreou'],
        },
    },
});