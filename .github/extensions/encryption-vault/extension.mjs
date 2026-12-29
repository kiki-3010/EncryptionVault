import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, CanvasError, joinSession } from '@github/copilot-sdk/extension';
import declaration from './extension.json' with { type: 'json' };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.join(__dirname, 'assets');
const liveInstances = new Map();

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

async function serveAsset(request, response) {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/api/status') {
    let server;
    for (const candidate of liveInstances.values()) {
      const address = candidate.address();
      if (address && address.port === request.socket.localPort) {
        server = candidate;
        break;
      }
    }
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(JSON.stringify({ resetNonce: server?.resetNonce || 0 }));
    return;
  }
  const route = url.pathname === '/' ? '/index.html' : url.pathname;
  const requestedPath = path.normalize(route).replace(/^[/\\]+/, '');
  const filePath = path.resolve(assetsDir, requestedPath);

  if (filePath !== assetsDir && !filePath.startsWith(`${assetsDir}${path.sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}

function createServer(instanceId) {
  const server = http.createServer((request, response) => {
    void serveAsset(request, response);
  });
  server.resetNonce = 0;
  server.listen(0, '127.0.0.1');
  return new Promise((resolve, reject) => {
    server.once('listening', () => {
      const address = server.address();
      liveInstances.set(instanceId, server);
      resolve(`http://127.0.0.1:${address.port}/`);
    });
    server.once('error', reject);
  });
}

const actionHandlers = {
  reset_game: async ({ instanceId }) => {
    const server = liveInstances.get(instanceId);
    if (!server) throw new CanvasError('CANVAS_NOT_OPEN', 'Open the Encryption Vault first.');
    server.resetNonce += 1;
    return { reset: true, resetNonce: server.resetNonce };
  },
  get_status: async ({ instanceId }) => {
    const server = liveInstances.get(instanceId);
    if (!server) throw new CanvasError('CANVAS_NOT_OPEN', 'Open the Encryption Vault first.');
    return { ready: true };
  },
};

const canvas = declaration.canvases.map((entry) => createCanvas({
  ...entry,
  actions: entry.actions?.map((action) => ({
    ...action,
    handler: actionHandlers[action.name],
  })),
  open: async ({ instanceId }) => {
    const existing = liveInstances.get(instanceId);
    if (existing?.listening) {
      const address = existing.address();
      return `http://127.0.0.1:${address.port}/`;
    }
    return createServer(instanceId);
  },
  onClose: async ({ instanceId }) => {
    const server = liveInstances.get(instanceId);
    if (server) {
      liveInstances.delete(instanceId);
      await new Promise((resolve) => server.close(resolve));
    }
  },
}));

await joinSession({ canvases: canvas });
