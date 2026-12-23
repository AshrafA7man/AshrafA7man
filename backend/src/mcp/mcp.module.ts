import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.service';
import { McpController } from './mcp.controller';
import { OAuthController } from './oauth.controller';
import { OAuthService } from './oauth.service';

@Module({
  imports: [PrismaModule],
  controllers: [OAuthController, McpController],
  providers: [OAuthService],
})
export class McpModule {}
