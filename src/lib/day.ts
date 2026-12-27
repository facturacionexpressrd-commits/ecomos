// El día del negocio va de medianoche a medianoche en hora de RD (UTC-4 todo el año). El servidor y la
// base trabajan en UTC: cortar el día ahí lo cerraba a las 8:00 p. m. y pasaba las ventas de la noche
// al día siguiente. Hay dos tipos de fecha y no se mezclan:
//  - instante: cuándo pasó algo (placedAt).
//  - día de calendario: un día sin hora, guardado a medianoche UTC (DailyFinancialMetric.date,
//    MetaSpendDaily.date, AdSpendDaily.date).
// Las columnas de día se filtran con calendarDay(); las de instante, con dayStart(calendarDay()).

const RD_OFFSET_MS = 4 * 60 * 60 * 1000;

/** Día de RD en que cae un instante, como "YYYY-MM-DD". */
export const dayKey = (instant: Date): string => new Date(instant.getTime() - RD_OFFSET_MS).toISOString().slice(0, 10);

/** Día de calendario de RD en que cae un instante, movido `offset` días. */
export function calendarDay(instant: Date, offset = 0): Date {
  const day = new Date(`${dayKey(instant)}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day;
}

/** Instante en que empieza un día de calendario: su medianoche en RD. */
export const dayStart = (day: Date): Date => new Date(day.getTime() + RD_OFFSET_MS);
