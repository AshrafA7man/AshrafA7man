import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { clearSessionCookie, setSessionCookie } from '../common/session';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { ChangePasswordDto, LoginDto, RegisterCustomerDto, UpdateProfileDto } from './auth.dto';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  /**
   * التطبيقات بتاخد التوكن في الرد. لوحة الإدارة (هيدر X-Client: admin-web) بتاخده
   * في كوكي httpOnly ومبيرجعش في الرد، عشان لو حصلت ثغرة XSS ميتسرقش.
   */
  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, req.ip ?? 'unknown');
    if (req.headers['x-client'] === 'admin-web') {
      setSessionCookie(req, res, result.token);
      return { user: result.user };
    }
    return result;
  }

  @Public() @Post('logout') @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    clearSessionCookie(req, res);
    return { ok: true };
  }

  @Public() @Post('register')
  register(@Body() dto: RegisterCustomerDto) {
    return this.auth.registerCustomer(dto);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Patch('me')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @Post('change-password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto);
  }
}
