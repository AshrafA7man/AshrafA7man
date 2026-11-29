import { Module } from '@nestjs/common';
import { CustomersController, TechniciansController } from './users.controller';
import { UsersService } from './users.service';

@Module({ controllers: [TechniciansController, CustomersController], providers: [UsersService], exports: [UsersService] })
export class UsersModule {}
