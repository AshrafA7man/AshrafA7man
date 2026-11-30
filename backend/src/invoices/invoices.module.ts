import { Body, Controller, Get, Module, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import {
  CancelDto, CreateRentalInvoiceDto, CreateServiceInvoiceDto, InvoiceQuery, PayDto, RentalPreviewQuery,
} from './invoices.dto';
import { InvoicesService } from './invoices.service';

@Controller('invoices')
class InvoicesController {
  constructor(private invoices: InvoicesService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: InvoiceQuery) { return this.invoices.list(u, q); }

  @Roles(Role.ADMIN) @Get('rental-preview')
  preview(@Query() q: RentalPreviewQuery) { return this.invoices.rentalPreview(q); }

  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.invoices.get(u, id); }

  @Roles(Role.TECHNICIAN, Role.ADMIN) @Post('service')
  service(@CurrentUser() u: AuthUser, @Body() dto: CreateServiceInvoiceDto) { return this.invoices.createService(u, dto); }

  @Roles(Role.ADMIN) @Post('rental')
  rental(@CurrentUser() u: AuthUser, @Body() dto: CreateRentalInvoiceDto) { return this.invoices.createRental(u, dto); }

  @Roles(Role.TECHNICIAN, Role.ADMIN) @Post(':id/pay')
  pay(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PayDto) { return this.invoices.pay(u, id, dto); }

  @Roles(Role.ADMIN, Role.TECHNICIAN) @Post(':id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: CancelDto) { return this.invoices.cancel(u, id, dto.reason); }
}

@Module({ controllers: [InvoicesController], providers: [InvoicesService] })
export class InvoicesModule {}
