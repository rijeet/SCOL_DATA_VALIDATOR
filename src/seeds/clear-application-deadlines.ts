/**
 * One-time cleanup: deadlines are no longer collected.
 * Clears every catalog intake deadline (NULL) and every staging row's
 * applicationDeadline value (''). The columns themselves are kept.
 *
 *   npm run clear:deadlines            # apply
 *   npm run clear:deadlines -- --dry   # count only
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../AppModule.module';
import { AppDbContext } from '@infra/db/typeorm/AppDbContext';

async function bootstrap() {
  const dry = process.argv.includes('--dry');
  const app = await NestFactory.createApplicationContext(AppModule);
  const db = app.get(AppDbContext);

  await db.transaction(async (manager) => {
    const [catalog] = (await manager.query(
      `SELECT count(*)::int AS n FROM "UniCourseIntakes" WHERE "applicationDeadline" IS NOT NULL`,
    )) as { n: number }[];
    const [staging] = (await manager.query(
      `SELECT count(*)::int AS n FROM "DataEntryCourseRows"
        WHERE coalesce("fields"->>'applicationDeadline', '') <> ''`,
    )) as { n: number }[];
    console.log(
      `Deadlines found: catalog intakes=${catalog.n}, staging rows=${staging.n}`,
    );
    if (dry) {
      console.log('Dry run: nothing changed.');
      return;
    }
    await manager.query(
      `UPDATE "UniCourseIntakes" SET "applicationDeadline" = NULL
        WHERE "applicationDeadline" IS NOT NULL`,
    );
    await manager.query(
      `UPDATE "DataEntryCourseRows"
          SET "fields" = jsonb_set("fields", '{applicationDeadline}', '""'::jsonb)
        WHERE coalesce("fields"->>'applicationDeadline', '') <> ''`,
    );
    console.log('Cleared. Refresh the Dashboard to rebuild its snapshot.');
  });

  await app.close();
}

void bootstrap();
