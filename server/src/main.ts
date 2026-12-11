import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: { origin: true }, rawBody: true });
  const publicDir = join(__dirname, '..', '..', '..', 'public');
  app.useStaticAssets(publicDir);
  // SPA fallback: registered before init so it runs before Nest's 404 handler; skips API and socket paths.
  app.use((req: any, res: any, next: () => void) => {
    const index = join(publicDir, 'index.html');
    if (req.method !== 'GET' || req.path.startsWith('/socket.io') || req.path.startsWith('/api') || req.path === '/zoom' || req.path.startsWith('/zoom/') || !existsSync(index)) {
      return next();
    }
    res.sendFile(index);
  });
  await app.init();
  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`speed-meet server listening on ${port}`);
}
bootstrap();
