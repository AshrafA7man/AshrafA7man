import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { AssignDto, CreateTicketDto, QuickTicketDto, NoteDto, ReasonDto, RouteDto, TicketQuery, UpdateTicketDto } from './tickets.dto';
import { TicketsService } from './tickets.service';

@Controller('tickets')
export class TicketsController {
  constructor(private tickets: TicketsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: TicketQuery) { return this.tickets.list(u, q); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.tickets.get(u, id); }
  @Roles(Role.ADMIN, Role.SUPERVISOR, Role.TECHNICIAN) @Post('quick') quick(@CurrentUser() u: AuthUser, @Body() dto: QuickTicketDto) { return this.tickets.quickCreate(u, dto); }

  @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CreateTicketDto) { return this.tickets.create(u, dto); }

  @Roles(Role.ADMIN) @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTicketDto) {
    return this.tickets.update(u, id, dto);
  }

  @Roles(Role.ADMIN) @Post(':id/route')
  route(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: RouteDto) {
    return this.tickets.route(u, id, dto.supervisorId ?? null);
  }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post(':id/assign')
  assign(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: AssignDto) {
    return this.tickets.assign(u, id, dto);
  }

  @Roles(Role.TECHNICIAN) @Post(':id/start')
  start(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: NoteDto) {
    return this.tickets.start(u, id, dto.note);
  }

  @Roles(Role.TECHNICIAN) @Post(':id/complete')
  complete(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: NoteDto) {
    return this.tickets.complete(u, id, dto.note);
  }

  @Roles(Role.CUSTOMER) @Post(':id/confirm')
  confirm(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: NoteDto) {
    return this.tickets.confirm(u, id, dto.note);
  }

  @Roles(Role.CUSTOMER) @Post(':id/reopen')
  reopen(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ReasonDto) {
    return this.tickets.reopen(u, id, dto.reason);
  }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post(':id/close')
  close(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ReasonDto) {
    return this.tickets.close(u, id, dto.reason);
  }

  @Roles(Role.ADMIN, Role.CUSTOMER, Role.SUPERVISOR) @Post(':id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ReasonDto) {
    return this.tickets.cancel(u, id, dto.reason);
  }

  @Roles(Role.ADMIN) @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.tickets.remove(id);
  }

  @Post(':id/notes')
  note(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ReasonDto) {
    return this.tickets.addNote(u, id, dto.reason);
  }
}
