const { contextBridge } = require('electron');

const arg = process.argv.find((a) => a.startsWith('--voltc-port='));
const port = arg ? arg.split('=')[1] : process.env.VOLTC_PORT || '18080';

contextBridge.exposeInMainWorld('voltcDesktop', {
  isDesktop: true,
  wsUrl: `ws://127.0.0.1:${port}/ws/execute`,
  apiUrl: `http://127.0.0.1:${port}/api`,
});
