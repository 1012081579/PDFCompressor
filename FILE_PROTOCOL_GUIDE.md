# File Protocol (file://) Usage Guide

This application is designed to work with the `file://` protocol, allowing you to open `index.html` directly in your browser without a web server.

## How It Works

1. **Inline Web Worker**: The Worker code is embedded directly in the main script using a Blob URL, avoiding CORS issues with separate Worker files.

2. **CDN Dependencies**: All libraries (pdf-lib) are loaded from CDN using HTTPS URLs, which work even when the HTML file is opened via `file://`.

3. **Dynamic Imports**: The Worker uses dynamic `import()` statements to load pdf-lib from CDN, which is supported in modern browsers.

## Browser Compatibility

- ✅ **Chrome/Edge**: Full support
- ✅ **Firefox**: Full support  
- ✅ **Safari**: Full support (macOS 10.13+, iOS 11+)

## Usage

1. Simply double-click `index.html` to open it in your browser
2. Or drag the HTML file into your browser window
3. No server setup required!

## Troubleshooting

### If compression fails:

1. **Check browser console** (F12) for errors
2. **Ensure internet connection** - CDN libraries need to be downloaded
3. **Try a different browser** if issues persist
4. **Check browser settings** - ensure JavaScript is enabled

### Alternative: Use Local Server (Optional)

If you encounter issues, you can use a local server:

```bash
# Python 3
python -m http.server 8000

# Node.js (with http-server)
npx http-server

# Then open: http://localhost:8000
```

## Technical Details

- **Worker**: Created using `Blob` and `URL.createObjectURL()` to avoid file:// CORS restrictions
- **Libraries**: Loaded from jsDelivr CDN via HTTPS
- **No Build Step**: Pure HTML + JavaScript, no compilation needed

