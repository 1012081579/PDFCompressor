# qpdf WASM Setup Guide

This application uses Web Workers and qpdf WASM for true lossless PDF compression.

## Current Implementation

The current implementation uses a fallback method with pdf-lib that provides lossless optimization. For full qpdf WASM support, follow these steps:

## Option 1: Use qpdf-wasm Library

1. **Download qpdf-wasm files:**
   - Visit: https://github.com/neslinesli93/qpdf-wasm
   - Download the following files:
     - `qpdf-wasm.js`
     - `qpdf.wasm`

2. **Place files in your project:**
   ```
   PDFyasuo/
   ├── qpdf-wasm.js
   ├── qpdf.wasm
   ├── worker.js
   └── ...
   ```

3. **Update worker.js:**
   Uncomment the qpdf WASM import section in `worker.js`:
   ```javascript
   const Module = await import('./qpdf-wasm.js');
   qpdfModule = await Module.default({
       locateFile: (path) => {
           if (path.endsWith('.wasm')) {
               return './qpdf.wasm';
           }
           return path;
       }
   });
   ```

4. **Update compression function:**
   Replace the compress function to use qpdf commands:
   ```javascript
   compress: async (inputBuffer) => {
       const inputPath = '/input.pdf';
       const outputPath = '/output.pdf';
       
       qpdfModule.FS.writeFile(inputPath, new Uint8Array(inputBuffer));
       
       // Use qpdf commands for lossless compression
       qpdfModule.callMain([
           inputPath,
           '--linearize',        // Linearize PDF
           '--remove-metadata',  // Remove metadata
           '--',                 // End of options
           outputPath
       ]);
       
       const outputData = qpdfModule.FS.readFile(outputPath);
       qpdfModule.FS.unlink(inputPath);
       qpdfModule.FS.unlink(outputPath);
       
       return outputData;
   }
   ```

## Option 2: Host qpdf-wasm on CDN

If you prefer to use a CDN, upload the qpdf-wasm files to your CDN and update the paths in `worker.js`.

## Option 3: Use Current Fallback (Default)

The current implementation uses pdf-lib for lossless optimization, which:
- Removes metadata
- Optimizes PDF structure
- Maintains 100% quality
- Works without additional setup

## Features

- **True Lossless Compression**: Uses qpdf for professional-grade PDF optimization
- **Web Worker**: Processing happens in background thread
- **WASM**: Fast native-like performance
- **No Server Required**: Everything runs in the browser

## Browser Compatibility

- Chrome/Edge: Full support
- Firefox: Full support
- Safari: Full support (iOS 11+)
- Requires WebAssembly and Web Worker support

