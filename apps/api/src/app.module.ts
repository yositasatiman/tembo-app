import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { LangExceptionFilter, LangInterceptor } from './common/i18n';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { ImagesController, ImagesService } from './images/images';
import { AdminSummaryController } from './admin-summary';
import { AdminTopupsController, TopupsController, TopupsService } from './topups/topups';
import { ClientThrottlerGuard } from './common/throttler';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { OtpService } from './auth/otp.service';
import { AuthGuard, RolesGuard } from './common/auth';
import { config } from './config';
import { AdminEventsController, EventsController } from './events/events.controller';
import { EventsService } from './events/events.service';
import { FeedController, FeedService } from './feed/feed';
import { NotificationsController, NotificationsService } from './notifications/notifications';
import { LedgerService } from './ledger/ledger.service';
import { MailService } from './mail/mail.service';
import { PrismaModule } from './prisma/prisma.service';
import { DraftsController, DraftsService, EventDraftsController, TutorDraftsController } from './surveys/drafts';
import { AdminController, FormHookController, SurveysController } from './surveys/surveys.controller';
import { SurveysService } from './surveys/surveys.service';
import { AdminRewardsController, RewardsController, RewardsService } from './rewards/rewards';
import { AdminCoinsController, AdminCoinsService } from './users/admin-coins';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { QuestsController, QuestsService } from './quests/quests';
import { AdminReportsController, ChatController, ChatService } from './chat/chat';
import { AdminTutorController, BookingsController, TutorsController } from './tutors/tutors.controller';
import { TutorsService } from './tutors/tutors.service';
import { SocietyController, SocietyService } from './society/society';
import { OfficialPostersController } from './users/official';
import { PolicyService } from './policy/policy';
import { TodoController, TodoService } from './feed/todo';
import { RemindersController, RemindersService } from './feed/reminders';
import { AdminPolicyController, PolicyController } from './policy/policy.controller';
import { AdminAdsController, AdsController, AdsService } from './ads/ads';

@Controller('health')
class HealthController {
  @Get() health() { return { ok: true }; }
}

@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({ global: true, useFactory: () => ({ secret: config.jwtSecret }) }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
  ],
  controllers: [HealthController, AuthController, UsersController, SurveysController, AdminController, EventsController, AdminEventsController, FeedController, NotificationsController, RewardsController, AdminRewardsController, AdminCoinsController, FormHookController, DraftsController, EventDraftsController, TutorDraftsController, QuestsController, ChatController, AdminReportsController, TutorsController, BookingsController, AdminTutorController, SocietyController, OfficialPostersController, PolicyController, AdminPolicyController, AdsController, AdminAdsController, TodoController, RemindersController, ImagesController, TopupsController, AdminTopupsController, AdminSummaryController],
  providers: [
    { provide: APP_GUARD, useClass: ClientThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: LangInterceptor },
    { provide: APP_FILTER, useClass: LangExceptionFilter },
    AuthGuard, RolesGuard, AuthService, OtpService, UsersService, LedgerService, MailService, SurveysService, EventsService, FeedService, NotificationsService, RewardsService, AdminCoinsService, DraftsService, QuestsService, ChatService, TutorsService, SocietyService, PolicyService, AdsService, TodoService, RemindersService, ImagesService, TopupsService,
  ],
})
export class AppModule {}
