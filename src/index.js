const config = require('./config');
const { app, connectDb } = require('./app');

function listenOnPort(port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '0.0.0.0');
    server.once('listening', () => resolve(server));
    server.once('error', (err) => reject(err));
  });
}

async function main() {
  try {
    await connectDb();
  } catch (e) {
    console.error('MongoDB connect failed:', e.message);
    process.exit(1);
  }

  const startPort = config.port;
  const maxAttempts = Math.max(1, Number(process.env.PORT_ATTEMPTS) || 20);
  let lastErr;
  for (let i = 0; i < maxAttempts; i += 1) {
    const port = startPort + i;
    try {
      await listenOnPort(port);
      if (i > 0) {
        console.warn(
          `Port ${startPort} was in use; bound to ${port} instead. Set PORT=${port} or stop the other process.`
        );
      }
      console.log(`HRV API listening on http://0.0.0.0:${port}`);
      return;
    } catch (err) {
      lastErr = err;
      if (err.code !== 'EADDRINUSE') {
        console.error(err);
        process.exit(1);
      }
      if (i === 0) console.warn(`Port ${port} already in use (EADDRINUSE). Trying ${port + 1}…`);
    }
  }
  console.error(`No free port from ${startPort} to ${startPort + maxAttempts - 1}. Last error:`, lastErr?.message);
  process.exit(1);
}

main();

