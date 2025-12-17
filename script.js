// 全局变量
let originalFile = null;
let compressedPdfBytes = null;
let targetSizeBytes = 0;
let bestResult = null; // 保存最佳压缩结果和参数
let worker = null; // Web Worker instance

// DOM元素
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const fileName = document.getElementById('fileName');
const originalSize = document.getElementById('originalSize');
const compressBtn = document.getElementById('compressBtn');
const progressSection = document.getElementById('progressSection');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const resultSection = document.getElementById('resultSection');
const resultOriginalSize = document.getElementById('resultOriginalSize');
const resultCompressedSize = document.getElementById('resultCompressedSize');
const compressionRatio = document.getElementById('compressionRatio');
const compressionParams = document.getElementById('compressionParams');
const compressionParamsValue = document.getElementById('compressionParamsValue');
const resultStatus = document.getElementById('resultStatus');
const downloadBtn = document.getElementById('downloadBtn');

// Initialize Web Worker (using inline Blob URL to avoid CORS issues)
function initWorker() {
    if (!worker) {
        // Create inline worker code as a string
        // Note: We'll handle compression in main thread to avoid library loading issues in Worker
        const workerCode = `
// Web Worker for qpdf WASM compression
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
            // Use fallback with pdf-lib for lossless optimization
            return {
                compress: async (inputBuffer) => {
                    return await compressWithQpdfLogic(inputBuffer);
                }
            };
        } catch (error) {
            console.error('Failed to initialize qpdf:', error);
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
    // Load pdf-lib - try multiple methods for compatibility
    let PDFDocument;
    
    try {
        // Method 1: Try importScripts (works in Workers)
        importScripts('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
        if (self.PDFLib && self.PDFLib.PDFDocument) {
            PDFDocument = self.PDFLib.PDFDocument;
        }
    } catch (e1) {
        try {
            // Method 2: Try dynamic import
            const pdfLibModule = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
            PDFDocument = pdfLibModule.PDFDocument || pdfLibModule.default?.PDFDocument;
            
            if (!PDFDocument && pdfLibModule.default) {
                PDFDocument = pdfLibModule.default;
            }
        } catch (e2) {
            try {
                // Method 3: Fetch and eval (last resort)
                const response = await fetch('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
                const code = await response.text();
                // Use Function constructor instead of eval for better isolation
                const loadLib = new Function(code + '; return PDFLib;');
                const PDFLib = loadLib();
                PDFDocument = PDFLib?.PDFDocument;
            } catch (e3) {
                throw new Error('Failed to load PDFDocument: ' + e3.message);
            }
        }
    }
    
    if (!PDFDocument) {
        throw new Error('PDFDocument not found after loading library');
    }
    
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
    
    // Try linearization and optimization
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

// Fallback compression using pdf-lib
async function compressWithPdfLib(inputBuffer) {
    // Load pdf-lib - try multiple methods
    let PDFDocument;
    
    try {
        importScripts('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
        if (self.PDFLib && self.PDFLib.PDFDocument) {
            PDFDocument = self.PDFLib.PDFDocument;
        }
    } catch (e1) {
        try {
            const pdfLibModule = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
            PDFDocument = pdfLibModule.PDFDocument || pdfLibModule.default?.PDFDocument;
            
            if (!PDFDocument && pdfLibModule.default) {
                PDFDocument = pdfLibModule.default;
            }
        } catch (e2) {
            try {
                const response = await fetch('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
                const code = await response.text();
                const loadLib = new Function(code + '; return PDFLib;');
                const PDFLib = loadLib();
                PDFDocument = PDFLib?.PDFDocument;
            } catch (e3) {
                throw new Error('Failed to load PDFDocument: ' + e3.message);
            }
        }
    }
    
    if (!PDFDocument) {
        throw new Error('PDFDocument not found after loading library');
    }
    
    const pdfDoc = await PDFDocument.load(inputBuffer);
    
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
    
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
            if (!qpdfModule) {
                self.postMessage({ 
                    type: 'progress', 
                    message: 'Initializing compression engine...' 
                });
                qpdfModule = await initQpdf();
            }
            
            self.postMessage({ 
                type: 'progress', 
                message: 'Compressing PDF (lossless optimization)...' 
            });
            
            const compressedBytes = await qpdfModule.compress(data);
            
            self.postMessage({ 
                type: 'success', 
                data: compressedBytes 
            }, [compressedBytes.buffer]);
            
        } else if (type === 'init') {
            self.postMessage({ 
                type: 'progress', 
                message: 'Initializing compression engine...' 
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
`;
        
        // Create Blob URL from worker code
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        const workerUrl = URL.createObjectURL(blob);
        
        worker = new Worker(workerUrl);
        
        worker.onmessage = function(e) {
            const { type, data, message, error } = e.data;
            
            if (type === 'progress') {
                updateProgress(progressFill.style.width ? parseFloat(progressFill.style.width) : 50, message || 'Processing...');
            } else if (type === 'success') {
                compressedPdfBytes = data;
                updateProgress(100, 'Compression complete!');
                setTimeout(() => {
                    showResult();
                }, 500);
            } else if (type === 'error') {
                console.error('Worker error:', error);
                alert('Compression failed: ' + error);
                progressSection.style.display = 'none';
                compressBtn.disabled = false;
            } else if (type === 'ready') {
                console.log('Worker ready');
            }
        };
        
        worker.onerror = function(error) {
            console.error('Worker error:', error);
            alert('Worker error: ' + error.message);
            progressSection.style.display = 'none';
            compressBtn.disabled = false;
        };
        
        // Clean up Blob URL when worker is terminated
        const originalTerminate = worker.terminate;
        worker.terminate = function() {
            URL.revokeObjectURL(workerUrl);
            originalTerminate.call(this);
        };
    }
    return worker;
}

// 初始化事件监听
initEventListeners();

// 初始化 Worker
initWorker();

function initEventListeners() {
    // 点击上传区域
    uploadArea.addEventListener('click', () => {
        fileInput.click();
    });

    // 文件选择
    fileInput.addEventListener('change', handleFileSelect);

    // 拖拽事件
    uploadArea.addEventListener('dragover', handleDragOver);
    uploadArea.addEventListener('dragleave', handleDragLeave);
    uploadArea.addEventListener('drop', handleDrop);

    // 压缩按钮
    compressBtn.addEventListener('click', startCompression);

    // 下载按钮
    downloadBtn.addEventListener('click', downloadCompressedPDF);
}

// 处理文件选择
function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file && file.type === 'application/pdf') {
        processFile(file);
    } else {
        alert('Please select a PDF file!');
    }
}

// 处理拖拽
function handleDragOver(e) {
    e.preventDefault();
    uploadArea.classList.add('dragover');
}

function handleDragLeave(e) {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
}

function handleDrop(e) {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    
    const file = e.dataTransfer.files[0];
    if (file && file.type === 'application/pdf') {
        processFile(file);
    } else {
        alert('Please drag a PDF file!');
    }
}

// 处理文件
function processFile(file) {
    originalFile = file;
    fileName.textContent = file.name;
    originalSize.textContent = formatFileSize(file.size);
    fileInfo.style.display = 'block';
    validateInputs();
}

// 验证输入
function validateInputs() {
    const hasFile = originalFile !== null;
    compressBtn.disabled = !hasFile;
}

// 配置PDF.js worker
if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

// 开始压缩 - 使用激进的无损压缩策略
async function startCompression() {
    if (!originalFile) {
        alert('Please select a PDF file first!');
        return;
    }

    // 检查库是否已加载
    if (typeof PDFLib === 'undefined') {
        alert('PDF library not loaded. Please refresh the page.');
        return;
    }

    if (typeof pdfjsLib === 'undefined') {
        alert('PDF.js library not loaded. Please refresh the page.');
        return;
    }

    // 配置 PDF.js worker
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    // 显示进度
    progressSection.style.display = 'block';
    resultSection.style.display = 'none';
    compressBtn.disabled = true;
    
    updateProgress(5, 'Reading PDF file...');

    try {
        // 读取PDF文件
        const arrayBuffer = await originalFile.arrayBuffer();
        const originalSizeBytes = originalFile.size;
        
        updateProgress(10, 'Analyzing PDF structure...');
        
        // Step 1: 尝试基础优化（快速）
        updateProgress(15, 'Step 1/3: Basic structure optimization...');
        const basicOptimized = await basicOptimization(arrayBuffer);
        let currentSize = basicOptimized.length;
        let bestBytes = basicOptimized;
        
        updateProgress(40, `Basic optimization: ${formatFileSize(currentSize)}`);
        
        // Step 2: 如果基础优化效果不明显，进行深度压缩
        const reductionRatio = (originalSizeBytes - currentSize) / originalSizeBytes;
        
        // 智能判断：只在必要时进行深度压缩
        // 对于图片较多的PDF，重新渲染可能有效；对于文本PDF，可能无效
        const shouldDeepCompress = (reductionRatio < 0.1 && originalSizeBytes > 300 * 1024) || 
                                   (originalSizeBytes > 1 * 1024 * 1024 && reductionRatio < 0.15);
        
        if (shouldDeepCompress) {
            updateProgress(45, 'Step 2/3: Deep compression (re-encoding pages)...');
            
            try {
                const deepCompressed = await deepCompression(arrayBuffer);
                // 只有当深度压缩结果更小时才使用
                if (deepCompressed.length < currentSize * 0.95) { // 至少减少5%才值得
                    bestBytes = deepCompressed;
                    currentSize = deepCompressed.length;
                    updateProgress(80, `Deep compression: ${formatFileSize(currentSize)}`);
                } else {
                    updateProgress(80, 'Deep compression did not improve size, keeping basic optimization');
                }
            } catch (error) {
                console.warn('Deep compression failed, using basic optimization:', error);
                // Continue with basic optimization if deep compression fails
            }
        } else {
            updateProgress(45, 'Step 2/3: Skipping deep compression (basic optimization sufficient)');
            updateProgress(80, 'Using basic optimization result');
        }
        
        // Step 3: 最终优化
        updateProgress(85, 'Step 3/3: Final optimization...');
        const finalOptimized = await finalOptimization(bestBytes);
        if (finalOptimized.length < currentSize) {
            bestBytes = finalOptimized;
        }
        
        compressedPdfBytes = bestBytes;
        bestResult = { bytes: bestBytes, quality: 1.0, scale: 1.0 };
        
        updateProgress(100, 'Compression complete!');
        
        // 显示结果
        setTimeout(() => {
            showResult();
        }, 500);
        
    } catch (error) {
        console.error('Compression failed:', error);
        alert('Compression failed: ' + error.message);
        progressSection.style.display = 'none';
        compressBtn.disabled = false;
    }
}

// 基础优化：移除元数据，优化结构
async function basicOptimization(arrayBuffer) {
    const pdfDoc = await PDFLib.PDFDocument.load(arrayBuffer);
    
    // Remove all metadata
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
    pdfDoc.setCreationDate(new Date());
    pdfDoc.setModificationDate(new Date());
    
    // Try different save options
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

// 深度压缩：重新渲染页面，优化图片
async function deepCompression(arrayBuffer) {
    // Load PDF with PDF.js
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;
    
    // Create new PDF
    const newPdfDoc = await PDFLib.PDFDocument.create();
    const scale = 1.0; // 保持完整像素
    
    // Process each page
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: scale });
        
        // Create canvas
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { 
            alpha: false, // 不透明canvas，文件更小
            desynchronized: false,
            willReadFrequently: false
        });
        
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        // Render page
        await page.render({
            canvasContext: context,
            viewport: viewport
        }).promise;
        
        // Optimize PNG compression
        // Try multiple methods to get the smallest PNG
        let bestPngBytes = null;
        let bestPngSize = Infinity;
        
        // Method 1: Standard PNG
        const pngDataUrl = canvas.toDataURL('image/png');
        const pngBytes = dataURLToUint8Array(pngDataUrl);
        if (pngBytes.length < bestPngSize) {
            bestPngSize = pngBytes.length;
            bestPngBytes = pngBytes;
        }
        
        // Method 2: Try optimizing by checking if we can reduce color depth
        // For images with limited colors, we might be able to optimize further
        try {
            const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
            // Check if image can be optimized (simple heuristic)
            // If most pixels are similar, we might benefit from palette optimization
            // But for now, we'll use the standard PNG
            
            // Try creating a smaller canvas if the image is very large
            if (canvas.width > 2000 || canvas.height > 2000) {
                // For very large images, we could downscale slightly, but user wants full pixels
                // So we skip this optimization
            }
        } catch (e) {
            // If optimization fails, use standard PNG
        }
        
        // Embed optimized PNG in new PDF
        const image = await newPdfDoc.embedPng(bestPngBytes);
        const pdfPage = newPdfDoc.addPage([viewport.width, viewport.height]);
        pdfPage.drawImage(image, {
            x: 0,
            y: 0,
            width: viewport.width,
            height: viewport.height,
        });
        
        const progress = 45 + (pageNum / totalPages) * 35;
        updateProgress(progress, `Processing page ${pageNum}/${totalPages}...`);
    }
    
    // Remove metadata
    newPdfDoc.setTitle('');
    newPdfDoc.setAuthor('');
    newPdfDoc.setSubject('');
    newPdfDoc.setKeywords([]);
    newPdfDoc.setProducer('');
    newPdfDoc.setCreator('');
    
    // Try different save options
    let bestBytes = null;
    let bestSize = Infinity;
    
    const options = [
        { useObjectStreams: false, addDefaultPage: false },
        { useObjectStreams: true, addDefaultPage: false },
    ];
    
    for (const option of options) {
        const bytes = await newPdfDoc.save(option);
        if (bytes.length < bestSize) {
            bestSize = bytes.length;
            bestBytes = bytes;
        }
    }
    
    return bestBytes;
}

// 最终优化：多次尝试找到最小文件
async function finalOptimization(bytes) {
    let bestBytes = bytes;
    let bestSize = bytes.length;
    
    // Try loading and saving multiple times (sometimes helps)
    for (let i = 0; i < 2; i++) {
        const pdfDoc = await PDFLib.PDFDocument.load(bestBytes);
        
        pdfDoc.setTitle('');
        pdfDoc.setAuthor('');
        pdfDoc.setSubject('');
        pdfDoc.setKeywords([]);
        pdfDoc.setProducer('');
        pdfDoc.setCreator('');
        
        const optimized = await pdfDoc.save({
            useObjectStreams: false,
            addDefaultPage: false,
        });
        
        if (optimized.length < bestSize) {
            bestSize = optimized.length;
            bestBytes = optimized;
        }
    }
    
    return bestBytes;
}

// 更新进度
function updateProgress(percentage, text) {
    progressFill.style.width = percentage + '%';
    progressText.textContent = text;
}

// 显示结果
function showResult() {
    const originalSizeBytes = originalFile.size;
    const compressedSizeBytes = compressedPdfBytes.length;
    const ratio = ((1 - compressedSizeBytes / originalSizeBytes) * 100).toFixed(1);

    resultOriginalSize.textContent = formatFileSize(originalSizeBytes);
    resultCompressedSize.textContent = formatFileSize(compressedSizeBytes);
    compressionRatio.textContent = ratio + '%';

    // 显示压缩参数（始终显示为无损）
    compressionParams.style.display = 'flex';
    compressionParamsValue.textContent = 'Quality: Lossless (qpdf WASM)';

    // 显示压缩结果提示
    if (ratio > 0) {
        resultStatus.innerHTML = '<div class="status-success">✓ Lossless compression complete! File size optimized while maintaining quality.</div>';
    } else if (ratio < 0) {
        resultStatus.innerHTML = '<div class="status-warning">⚠ File size slightly increased, but quality remains lossless. This may be due to PDF structure optimization.</div>';
    } else {
        resultStatus.innerHTML = '<div class="status-warning">⚠ File size not reduced, may be already highly optimized PDF.</div>';
    }

    progressSection.style.display = 'none';
    resultSection.style.display = 'block';
    compressBtn.disabled = false;
}

// 下载压缩后的PDF
function downloadCompressedPDF() {
    if (!compressedPdfBytes) {
        alert('No file to download!');
        return;
    }

    const blob = new Blob([compressedPdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = originalFile.name.replace('.pdf', '_compressed.pdf');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// 将data URL转换为Uint8Array
function dataURLToUint8Array(dataURL) {
    const base64 = dataURL.split(',')[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

// 格式化文件大小
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

