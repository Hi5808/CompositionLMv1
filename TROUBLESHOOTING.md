# Troubleshooting Guide

## Servers Not Starting

If the servers close immediately after starting, follow these steps to see the error messages:

### Method 1: Manual Server Startup

#### Start Backend Manually:
1. Open a new Command Prompt (cmd)
2. Navigate to the project directory:
   ```cmd
   cd c:\Users\hanau\Downloads\notebooklm-local
   ```
3. Activate the virtual environment:
   ```cmd
   venv\Scripts\activate
   ```
4. Start the backend server:
   ```cmd
   uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
   ```
5. **Look for error messages** in the terminal output

#### Start Frontend Manually:
1. Open a new Command Prompt (cmd)
2. Navigate to the frontend directory:
   ```cmd
   cd c:\Users\hanau\Downloads\notebooklm-local\frontend
   ```
3. Start the frontend server:
   ```cmd
   npm run dev
   ```
4. **Look for error messages** in the terminal output

### Method 2: Using the Updated Start Script

1. Run `start.bat` again
2. When the servers start, **keep the terminal windows open**
3. Look for any error messages in the output
4. Take a screenshot or copy the error text

## Common Issues and Solutions

### Issue 1: "ModuleNotFoundError"

**Error:** `ModuleNotFoundError: No module named 'fastapi'` or similar

**Solution:**
```cmd
cd c:\Users\hanau\Downloads\notebooklm-local
venv\Scripts\activate
pip install -r requirements.txt
```

### Issue 2: "TypeError: AsyncClient.__init__() got an unexpected keyword argument 'proxies'"

**Error:** This error occurs when there's a version mismatch between the openai and httpx libraries.

**Solution:**
```cmd
cd c:\Users\hanau\Downloads\notebooklm-local
venv\Scripts\activate
pip install httpx==0.27.2
```

Then restart the backend server.

### Issue 3: "'WindowsPath' object has no attribute 'rsplit'"

**Error:** This error occurs when uploading files and the file extension cannot be extracted.

**Solution:**
This has been fixed in the latest version. If you still see this error, ensure you're using the updated backend code. The fix converts the file path to a string before extracting the extension.

### Issue 2: "Port Already in Use"

**Error:** `Address already in use` or `OSError: [WinError 10048]`

**Solution:**
- Stop any other services running on ports 8000 or 3000
- Or change the port in `.env` file:
  ```env
  FASTAPI_PORT=8001
  FRONTEND_PORT=3001
  ```

### Issue 3: LM Studio Not Connected

**Error:** Frontend shows "LM Studio Offline"

**Solution:**
1. Open LM Studio
2. Load a model
3. Click the server icon (🔌)
4. Click "Start Server"
5. Verify it's running on port 1234

### Issue 4: Frontend Cannot Connect to Backend

**Error:** "Failed to fetch" or connection errors

**Solution:**
1. Verify backend is running on port 8000
2. Check browser console (F12) for errors
3. Verify `next.config.js` has the correct rewrite rule:
   ```js
   destination: 'http://127.0.0.1:8000/api/:path*'
   ```

### Issue 5: Dependencies Not Installed

**Error:** `npm ERR! missing script: dev`

**Solution:**
```cmd
cd c:\Users\hanau\Downloads\notebooklm-local\frontend
npm install
```

## What to Look For

When running servers manually, look for:

1. **Import Errors:** `ModuleNotFoundError` - indicates missing dependencies
2. **Port Errors:** `Address already in use` - indicates another service is using the port
3. **Connection Errors:** `Connection refused` - indicates server isn't running
4. **Compilation Errors:** TypeScript/React errors in the frontend terminal
5. **Configuration Errors:** Missing `.env` file or incorrect settings

## Getting Help

If you see any error messages, please:
1. Copy the exact error text
2. Note which server (backend/frontend) is affected
3. Describe what you were doing when the error occurred

## Quick Test

To verify the installation is correct:

```cmd
cd c:\Users\hanau\Downloads\notebooklm-local
venv\Scripts\activate
python -c "import fastapi, uvicorn, chromadb, sentence_transformers; print('All imports successful!')"
```

If this shows an error, you need to reinstall dependencies.