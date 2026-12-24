import { Body, Controller, Get, Module, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { CancelDto, CreateServiceInvoiceDto, InvoiceQuery, PayDto, UpdateServiceInvoiceDto } from './invoices.dto';
import { InvoicesService } from './invoices.service';

@Controller('invoices')
class InvoicesController {
  constructor(private invoices: InvoicesService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: InvoiceQuery) { return this.invoices.list(u, q); }

  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.invoices.get(u, id); }

  @Roles(Role.TECHNICIAN, Role.ADMIN) @Post('service')
  service(@CurrentUser() u: AuthUser, @Body() dto: CreateServiceInvoiceDto) { return this.invoices.createService(u, dto); }

  @Roles(Role.TECHNICIAN, Role.ADMIN) @Post(':id/pay')
  pay(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PayDto) { return this.invoices.pay(u, id, dto); }

  @Roles(Role.ADMIN, Role.TECHNICIAN) @Post(':id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: CancelDto) { return this.invoices.cancel(u, id, dto.reason); }

  @Roles(Role.ADMIN) @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateServiceInvoiceDto) { return this.invoices.updateService(u, id, dto); }
}

@Module({ controllers: [InvoicesController], providers: [InvoicesService], exports: [InvoicesService] })
export class InvoicesModule {}
