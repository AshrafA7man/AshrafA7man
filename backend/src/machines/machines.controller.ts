import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import {
  AdminCreateMachineDto, ApproveMachineDto, MachineLocationDto, MachineQuery, NewMachineDto, RejectMachineDto, UpdateMachineDto,
} from './machine.dto';
import { MachinesService } from './machines.service';
import { NewReadingDto } from './reading.dto';

@Controller('machines')
export class MachinesController {
  constructor(private machines: MachinesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: MachineQuery) {
    return this.machines.list(user, q);
  }

  @Roles(Role.ADMIN, Role.TECHNICIAN)
  @Get('by-serial/:serial')
  bySerial(@Param('serial') serial: string) {
    return this.machines.bySerial(serial);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.machines.get(user, id);
  }

  /** العميل يضيف ماكينة */
  @Roles(Role.CUSTOMER)
  @Post()
  add(@CurrentUser() user: AuthUser, @Body() dto: NewMachineDto) {
    return this.machines.customerAdd(user, dto);
  }

  @Roles(Role.ADMIN)
  @Post('admin')
  adminCreate(@Body() dto: AdminCreateMachineDto) {
    return this.machines.adminCreate(dto);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMachineDto) {
    return this.machines.update(id, dto);
  }

  /** تحديد موقع الماكينة على الخريطة (العميل صاحبها، المدير، أو الفني المتعيّن على بلاغ عليها) */
  @Put(':id/location')
  setLocation(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: MachineLocationDto) {
    return this.machines.setLocation(user, id, dto);
  }

  @Roles(Role.ADMIN, Role.CUSTOMER)
  @Delete(':id/location')
  clearLocation(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.machines.setLocation(user, id, null);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.machines.remove(id);
  }

  @Roles(Role.ADMIN)
  @Post(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number, @Body() dto: ApproveMachineDto) {
    return this.machines.approve(id, dto);
  }

  @Roles(Role.ADMIN)
  @Post(':id/reject')
  reject(@Param('id', ParseIntPipe) id: number, @Body() dto: RejectMachineDto) {
    return this.machines.reject(id, dto.reason);
  }

  @Get(':id/readings')
  readings(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.machines.readings(user, id);
  }

  @Post(':id/readings')
  addReading(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: NewReadingDto) {
    return this.machines.addReading(user, id, dto);
  }
}
