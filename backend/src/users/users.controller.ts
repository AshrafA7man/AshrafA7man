import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/auth.decorators';
import { CreateCustomerDto, CreateTechnicianDto, ResetPasswordDto, UpdateUserDto, UserQuery } from './users.dto';
import { UsersService } from './users.service';
import { HOLDER_ROLES } from '../common/team';

@Roles(Role.ADMIN)
@Controller('technicians')
export class TechniciansController {
  constructor(private users: UsersService) {}

  @Post() create(@Body() dto: CreateTechnicianDto) { return this.users.createTechnician(dto); }
  @Get() list(@Query() q: UserQuery) { return this.users.listTechnicians(q); }
  @Get(':id') get(@Param('id', ParseIntPipe) id: number) { return this.users.getTechnician(id); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto) {
    return this.users.update(id, HOLDER_ROLES, dto);
  }
  @Post(':id/reset-password') reset(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    return this.users.resetPassword(id, HOLDER_ROLES, dto.password);
  }
  @Delete(':id') remove(@Param('id', ParseIntPipe) id: number) { return this.users.deleteTechnician(id); }
}

@Roles(Role.ADMIN)
@Controller('customers')
export class CustomersController {
  constructor(private users: UsersService) {}

  @Post() create(@Body() dto: CreateCustomerDto) { return this.users.createCustomer(dto); }
  @Get() list(@Query() q: UserQuery) { return this.users.listCustomers(q); }
  @Get(':id') get(@Param('id', ParseIntPipe) id: number) { return this.users.getCustomer(id); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto) {
    return this.users.update(id, Role.CUSTOMER, dto);
  }
  @Post(':id/reset-password') reset(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    return this.users.resetPassword(id, Role.CUSTOMER, dto.password);
  }
}
