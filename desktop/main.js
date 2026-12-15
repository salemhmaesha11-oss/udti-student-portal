const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const localPort = 3210;
const localUrl = `http://127.0.0.1:${localPort}/attendance`;
let serverProcess = null;
let mainWindow = null;

app.setName('UDTI Local');

const parseEnvFile = (filePath) => {
  if (!fs.existsSync(filePath)) return {};
  return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).reduce((result, line) => {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) return result;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    result[match[1]] = value;
    return result;
  }, {});
};

const getDesktopEnvironment = () => {
  const appRoot = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const userConfig = path.join(app.getPath('userData'), 'desktop.env');
  const projectConfig = path.join(appRoot, '.env.local');
  return {
    ...process.env,
    ...(app.isPackaged ? parseEnvFile(userConfig) : parseEnvFile(projectConfig)),
    NODE_ENV: app.isPackaged ? 'production' : 'development',
    PORT: String(localPort),
  };
};

const startNextServer = () => {
  const appRoot = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const nextBin = app.isPackaged
    ? path.join(appRoot, 'node_modules', 'next', 'dist', 'bin', 'next')
    : require.resolve('next/dist/bin/next');
  const args = [nextBin, app.isPackaged ? 'start' : 'dev', '-H', '127.0.0.1', '-p', String(localPort)];
  serverProcess = spawn(process.execPath, args, {
    cwd: appRoot,
    env: {
      ...getDesktopEnvironment(),
      ELECTRON_RUN_AS_NODE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  serverProcess.stdout.on('data', (chunk) => console.log(chunk.toString().trim()));
  serverProcess.stderr.on('data', (chunk) => console.error(chunk.toString().trim()));
};

const waitForServer = async () => {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const ready = await new Promise((resolve) => {
      const request = http.get(localUrl, (response) => {
        response.resume();
        resolve(response.statusCode && response.statusCode < 500);
      });
      request.on('error', () => resolve(false));
      request.setTimeout(1000, () => {
        request.destroy();
        resolve(false);
      });
    });
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('تعذر تشغيل خادم الموقع المحلي.');
};

const createWindow = async () => {
  await app.whenReady();
  startNextServer();
  try {
    await waitForServer();
  } catch (error) {
    dialog.showErrorBox('تعذر تشغيل التطبيق المحلي', error instanceof Error ? error.message : 'تعذر تشغيل خادم الموقع.');
    app.quit();
    return;
  }
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  await mainWindow.loadURL(localUrl);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
};

const stopNextServer = () => {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(serverProcess.pid), '/t', '/f'], { windowsHide: true });
  } else {
    serverProcess.kill('SIGTERM');
  }
};

app.on('before-quit', stopNextServer);
app.on('window-all-closed', () => app.quit());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});

void createWindow();
