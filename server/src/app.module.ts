import { Controller, Get, Module } from '@nestjs/common';
import { EventsGateway } from './events/events.gateway';
import { EventsService } from './events/events.service';
import { ZoomModule } from './zoom/zoom.module';

@Controller('api')
export class ApiController {
  @Get('health')
  health() {
    return { ok: true };
  }

  @Get('ice')
  ice() {
    const iceServers: { urls: string; username?: string; credential?: string }[] = [
      { urls: 'stun:stun.l.google.com:19302' },
    ];
    if (process.env.TURN_URL) {
      iceServers.push({
        urls: process.env.TURN_URL,
        username: process.env.TURN_USERNAME,
        credential: process.env.TURN_CREDENTIAL,
      });
    }
    return { iceServers };
  }
}

@Module({
  imports: [ZoomModule],
  controllers: [ApiController],
  providers: [EventsService, EventsGateway],
})
export class AppModule {}
