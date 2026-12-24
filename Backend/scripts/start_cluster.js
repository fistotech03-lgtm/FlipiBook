#!/usr/bin/env node
/**
 * Signal-safe Backend Cluster Supervisor (PID 1 in container).
 * Launches the API Gateway and all 12 microservices directly with Node,
 * propagates SIGTERM/SIGINT cleanly to every child process, and drains
 * within STOP_GRACE_MS before exiting.
 */

const path = require('path');
const { spawn } = require('child_process');
const { createChildEnvironment } = require('./emailEnvironment');

const childEnvironment = createChildEnvironment();
const nodeArgs = process.argv.includes('--watch') ? ['--watch'] : [];

const backendRoot = path.resolve(__dirname, '..');
const STOP_GRACE_MS = Math.max(5000, Number(process.env.STOP_GRACE_MS) || 25000);

const SERVICES = [
  { name: 'EMAIL', entry: 'services/email-service/src/server.js' },
  { name: 'GATEWAY', entry: 'api-gateway/src/server.js' },
  { name: 'AUTH', entry: 'services/auth-service/src/server.js' },
  { name: 'FLIPBOOK', entry: 'services/myflipibook-service/src/server.js' },
  { name: 'PAGE_ED', entry: 'services/page-editor-service/src/server.js' },
  { name: 'PDF_ED', entry: 'services/pdf-editor-service/src/server.js' },
  { name: 'CUSTOM_ED', entry: 'services/customized-editor-service/src/server.js' },
  { name: 'THREED_ED', entry: 'services/threed-editor-service/src/server.js' },
  { name: 'PAYMENT', entry: 'services/payment-services/src/server.js' },
  { name: 'APP', entry: 'services/app-service/src/server.js' },
  { name: 'ADMIN_USER', entry: 'services/admin-user-service/src/server.js' },
  { name: 'NOTIF', entry: 'services/notification-service/src/server.js' },
  { name: 'COMM', entry: 'services/communication-services/src/server.js' }
];

const children = new Map();
let isShuttingDown = false;

function startChild(svc) {
  if (isShuttingDown) return;
  const child = spawn(process.execPath, [...nodeArgs, path.join(backendRoot, svc.entry)], {
    cwd: backendRoot,
    env: childEnvironment(svc.name),
    stdio: 'inherit'
  });

  children.set(svc.name, child);

  child.on('exit', (code, signal) => {
    children.delete(svc.name);
    if (isShuttingDown) return;
    console.error(`[Cluster] Service ${svc.name} exited unexpectedly (code=${code}, signal=${signal}). Restarting in 2s...`);
    setTimeout(() => startChild(svc), 2000).unref?.();
  });
}

for (const svc of SERVICES) {
  startChild(svc);
}

async function shutdownCluster(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[Cluster] Received ${signal}. Forwarding SIGTERM to ${children.size} services...`);

  for (const [name, child] of children.entries()) {
    try {
      child.kill('SIGTERM');
    } catch (err) {
      console.warn(`[Cluster] Failed signaling ${name}:`, err.message);
    }
  }

  const deadline = Date.now() + STOP_GRACE_MS;
  while (children.size > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
  }

  if (children.size > 0) {
    console.warn(`[Cluster] Grace timeout exceeded; force-killing ${children.size} remaining service(s).`);
    for (const child of children.values()) {
      try {
        child.kill('SIGKILL');
      } catch (_) {}
    }
  }

  console.log('[Cluster] Shutdown complete.');
  process.exit(0);
}

process.on('SIGTERM', () => shutdownCluster('SIGTERM'));
process.on('SIGINT', () => shutdownCluster('SIGINT'));
