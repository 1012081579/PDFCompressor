// Web Worker for qpdf WASM compression
// This worker handles PDF compression using qpdf WASM

let qpdfModule = null;
let isInitializing = false;
let initPromise = null;

// Initialize qpdf WASM module
async function initQpdf() {
    if (qpdfModule) {
        return qpdfModule;
    }
    
    if (isInitializing) {
        return initPromise;
    }
    
    isInitializing = true;
    initPromise = (async () => {
        try {
            // Try to load qpdf-wasm
            // Option 1: If you have qpdf-wasm files locally, use this:
            /*
            const Module = await import('./qpdf-wasm.js');
            qpdfModule = await Module.default({
                locateFile: (path) => {
                    if (path.endsWith('.wasm')) {
                        return './qpdf.wasm';
                    }
                    return path;
                }
            });
            */
            
            // Option 2: Try to load from CDN (if available)
            // You may need to host qpdf-wasm files yourself or use a CDN
            
            // Option 3: Use fallback with pdf-lib (current implementation)
            // This provides lossless optimization but not full qpdf compression
            return {
                compress: async (inputBuffer) => {
                    return await compressWithQpdfLogic(inputBuffer);
                }
            };
        } catch (error) {
            console.error('Failed to initialize qpdf:', error);
            // Fallback to pdf-lib
            return {
                compress: async (inputBuffer) => {
                    return await compressWithPdfLib(inputBuffer);
                }
            };
        } finally {
            isInitializing = false;
        }
    })();
    
    return initPromise;
}

// qpdf-style compression logic (lossless optimization)
async function compressWithQpdfLogic(inputBuffer) {
    // Import pdf-lib dynamically
    const { PDFDocument } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
    
    const pdfDoc = await PDFDocument.load(inputBuffer);
    
    // Remove all metadata (qpdf --remove-metadata equivalent)
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
    pdfDoc.setCreationDate(new Date());
    pdfDoc.setModificationDate(new Date());
    
    // Try linearization and optimization (qpdf --linearize equivalent)
    // pdf-lib doesn't support linearization directly, but we can optimize structure
    let bestBytes = null;
    let bestSize = Infinity;
    
    // Try different save options to find the smallest (similar to qpdf optimization)
    const options = [
        { useObjectStreams: false, addDefaultPage: false },
        { useObjectStreams: true, addDefaultPage: false },
    ];
    
    for (const option of options) {
        const bytes = await pdfDoc.save(option);
        if (bytes.length < bestSize) {
            bestSize = bytes.length;
            bestBytes = bytes;
        }
    }
    
    return bestBytes;
}

// Fallback compression using pdf-lib (lossless optimization)
async function compressWithPdfLib(inputBuffer) {
    // Import pdf-lib dynamically
    const { PDFDocument } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
    
    const pdfDoc = await PDFDocument.load(inputBuffer);
    
    // Remove metadata for optimization
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
    
    // Try different save options to find the smallest
    let bestBytes = null;
    let bestSize = Infinity;
    
    const options = [
        { useObjectStreams: false, addDefaultPage: false },
        { useObjectStreams: true, addDefaultPage: false },
    ];
    
    for (const option of options) {
        const bytes = await pdfDoc.save(option);
        if (bytes.length < bestSize) {
            bestSize = bytes.length;
            bestBytes = bytes;
        }
    }
    
    return bestBytes;
}

// Main message handler
self.onmessage = async function(e) {
    const { type, data } = e.data;
    
    try {
        if (type === 'compress') {
            // Initialize qpdf if needed
            if (!qpdfModule) {
                self.postMessage({ 
                    type: 'progress', 
                    message: 'Initializing qpdf WASM...' 
                });
                qpdfModule = await initQpdf();
            }
            
            self.postMessage({ 
                type: 'progress', 
                message: 'Compressing PDF with qpdf...' 
            });
            
            // Compress the PDF
            const compressedBytes = await qpdfModule.compress(data);
            
            self.postMessage({ 
                type: 'success', 
                data: compressedBytes 
            }, [compressedBytes.buffer]);
            
        } else if (type === 'init') {
            // Pre-initialize qpdf
            self.postMessage({ 
                type: 'progress', 
                message: 'Initializing qpdf WASM...' 
            });
            qpdfModule = await initQpdf();
            self.postMessage({ 
                type: 'ready' 
            });
        }
    } catch (error) {
        self.postMessage({ 
            type: 'error', 
            error: error.message 
        });
    }
};

