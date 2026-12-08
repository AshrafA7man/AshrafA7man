import { Body, Controller, Delete, Get, Module, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { WorkshopInvoiceDto } from '../invoices/invoices.dto';
import { InvoicesModule } from '../invoices/invoices.module';
import {
  AcceptWorkshopDto, AdminWorkshopDto, DepositDto, DepositQuery, LocationDto, RequestWorkshopDto,
  UpdateLocationDto, UpdateWorkshopDto, WorkshopNoteDto, WorkshopQuery, WorkshopReasonDto, WorkshopStatusDto,
} from './workshop.dto';
import { WorkshopService } from './workshop.service';

/** أماكن الصيانة (معرض قنا، معرض قوص، مركز الخدمة...) */
@Controller('service-locations')
class LocationsController {
  constructor(private s: WorkshopService) {}

  /** العميل بيشوف المفتوح بس، والمدير يقدر يطلب الكل بـ ?all=true */
  @Get() list(@CurrentUser() u: AuthUser, @Query('all') all?: string) { return this.s.locations(u, all === 'true'); }
  @Roles(Role.ADMIN) @Post() create(@Body() dto: LocationDto) { return this.s.createLocation(dto); }
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLocationDto) { return this.s.updateLocation(id, dto); }
  @Roles(Role.ADMIN) @Delete(':id') remove(@Param('id', ParseIntPipe) id: number) { return this.s.removeLocation(id); }
}

/** الصيانة الداخلية: العميل بيسلّم الماكينة في مكان صيانة */
@Controller('workshop')
class WorkshopController {
  constructor(private s: WorkshopService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: WorkshopQuery) { return this.s.list(u, q); }

  @Roles(Role.ADMIN) @Get('deposits')
  deposits(@Query() q: DepositQuery) { return this.s.deposits(q); }

  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.s.get(u, id); }

  @Roles(Role.CUSTOMER) @Post()
  request(@CurrentUser() u: AuthUser, @Body() dto: RequestWorkshopDto) { return this.s.request(u, dto); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post('admin')
  adminCreate(@CurrentUser() u: AuthUser, @Body() dto: AdminWorkshopDto) { return this.s.adminCreate(u, dto); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateWorkshopDto) { return this.s.update(u, id, dto); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post(':id/accept')
  accept(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: AcceptWorkshopDto) { return this.s.accept(u, id, dto); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post(':id/reject')
  reject(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: WorkshopReasonDto) { return this.s.reject(u, id, dto.reason); }

  @Roles(Role.ADMIN, Role.TECHNICIAN, Role.SUPERVISOR) @Post(':id/status')
  status(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: WorkshopStatusDto) { return this.s.setStatus(u, id, dto); }

  @Roles(Role.ADMIN, Role.CUSTOMER) @Post(':id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: WorkshopReasonDto) { return this.s.cancel(u, id, dto.reason); }

  @Post(':id/notes')
  note(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: WorkshopNoteDto) { return this.s.addNote(u, id, dto.note); }

  @Roles(Role.ADMIN) @Post(':id/invoice')
  invoice(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: WorkshopInvoiceDto) { return this.s.createInvoice(u, id, dto); }

  // ---------- العربون ----------
  @Roles(Role.ADMIN, Role.CUSTOMER) @Post(':id/deposits')
  addDeposit(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: DepositDto) { return this.s.addDeposit(u, id, dto); }

  @Roles(Role.ADMIN) @Post('deposits/:depositId/approve')
  approveDeposit(@CurrentUser() u: AuthUser, @Param('depositId', ParseIntPipe) id: number) { return this.s.approveDeposit(u, id); }

  @Roles(Role.ADMIN) @Post('deposits/:depositId/reject')
  rejectDeposit(@CurrentUser() u: AuthUser, @Param('depositId', ParseIntPipe) id: number, @Body() dto: WorkshopReasonDto) { return this.s.rejectDeposit(u, id, dto.reason); }

  @Roles(Role.ADMIN) @Post('deposits/:depositId/refund')
  refundDeposit(@CurrentUser() u: AuthUser, @Param('depositId', ParseIntPipe) id: number, @Body() dto: WorkshopReasonDto) { return this.s.refundDeposit(u, id, dto.reason); }
}

@Module({ imports: [InvoicesModule], controllers: [LocationsController, WorkshopController], providers: [WorkshopService] })
export class WorkshopModule {}
